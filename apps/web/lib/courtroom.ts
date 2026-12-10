import type { SupabaseClient } from "@supabase/supabase-js"
import type { CaseCategory, Database, Json } from "./supabase/database.types"

export interface EvidenceInput {
  category: CaseCategory
  defendant_name: string
  evidence_text?: string
  source_url?: string
  evidence_image_base64?: string
  evidence_image_url?: string
}

export function buildJudgeRequest(input: EvidenceInput, priorCount: number) {
  const source = input.source_url?.trim()
  if (source) {
    let url: URL
    try {
      url = new URL(source)
    } catch {
      throw new Error("Enter a full public URL, including https://.")
    }
    if (!["http:", "https:"].includes(url.protocol)) {
      throw new Error("Evidence URLs must use http:// or https://.")
    }
  }
  if (input.category === "design" && !input.evidence_image_base64) {
    throw new Error("Choose a design screenshot first.")
  }
  if (input.category !== "design" && !source && !input.evidence_text?.trim()) {
    throw new Error("Paste some evidence or enter a public URL first.")
  }
  return {
    category: input.category,
    defendant_name: input.defendant_name.trim() || "Anonymous Coder",
    prior_count: priorCount,
    ...(source ? { source_url: source } : {}),
    ...(input.evidence_text?.trim()
      ? { evidence_text: input.evidence_text.trim() }
      : {}),
    ...(input.category === "design"
      ? {
          evidence_image_base64: input.evidence_image_base64,
          ...(input.evidence_image_url
            ? { evidence_image_url: input.evidence_image_url }
            : {}),
        }
      : {}),
  }
}

// Keep the browser's raw JSON view public-only, even if an older function leaks notes.
export function publicJudgeResult(data: unknown): Record<string, Json> {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("The judge returned an invalid response. Please try again.")
  }
  const result = data as Record<string, Json>
  if (typeof result.id !== "string" || !result.id) {
    throw new Error(
      "The judge did not confirm a saved case. Refresh the Hall of Shame before retrying."
    )
  }
  if (!["GUILTY", "CASE DISMISSED"].includes(String(result.verdict))) {
    throw new Error("The judge returned an invalid verdict.")
  }
  const fields = [
    "id",
    "defendant_name",
    "category",
    "source_url",
    "evidence_text",
    "evidence_image_url",
    "charges",
    "verdict",
    "sentence",
    "fine_usd",
    "one_liner",
    "created_at",
  ]
  const publicResult: Record<string, Json> = Object.fromEntries(
    fields
      .filter((field) => field in result)
      .map((field) => [field, result[field]!])
  )
  // Precedent is a separate object; never forward unknown/private keys inside it.
  if (
    result.precedent &&
    typeof result.precedent === "object" &&
    !Array.isArray(result.precedent)
  ) {
    const precedent = result.precedent
    publicResult.precedent = Object.fromEntries(
      ["id", "defendant_name", "charges", "similarity_score"]
        .filter((field) => precedent[field] !== undefined)
        .map((field) => [field, precedent[field]!])
    )
  } else if (result.precedent === null) {
    publicResult.precedent = null
  }
  return publicResult
}

export async function submitCase(
  supabase: SupabaseClient<Database>,
  input: EvidenceInput,
  designImage?: File
) {
  // Validate locally before making any requests, then re-check the actual identity.
  buildJudgeRequest(input, 0)
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()
  if (authError || !user)
    throw new Error("Sign in with GitHub before facing the judge.")

  const { count, error: countError } = await supabase
    .from("cases")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
  if (countError)
    throw new Error(`Could not check your prior cases: ${countError.message}`)

  const imageUrl =
    input.category === "design" && designImage
      ? await uploadDesignEvidence(supabase, designImage, user.id)
      : undefined
  // GitHub's anonymous quota is shared by every request from the Edge IP.
  // Forward this user's OAuth token only to our judge, never save it as evidence.
  let githubAccessToken: string | undefined
  const source = input.source_url ? new URL(input.source_url.trim()) : null
  if (
    source?.hostname === "github.com" &&
    source.pathname.split("/").filter(Boolean).length === 2
  ) {
    const {
      data: { session },
    } = await supabase.auth.getSession()
    githubAccessToken = session?.provider_token ?? undefined
    if (!githubAccessToken)
      throw new Error(
        "Reconnect GitHub by signing out and back in, then retry this repository. Your GitHub API connection has expired."
      )
  }
  const { data, error } = await supabase.functions.invoke("judge", {
    body: {
      ...buildJudgeRequest(
        { ...input, ...(imageUrl ? { evidence_image_url: imageUrl } : {}) },
        count ?? 0
      ),
      ...(githubAccessToken ? { github_access_token: githubAccessToken } : {}),
    },
  })
  if (error) {
    let message = error.message
    if (error.context instanceof Response) {
      const body = await error.context.json().catch(() => null)
      if (typeof body?.error === "string") message = body.error
    }
    throw new Error(`The court could not reach a verdict: ${message}`)
  }
  // The judge is the only writer: cases intentionally has no client INSERT policy.
  return publicJudgeResult(data)
}

export async function uploadDesignEvidence(
  supabase: SupabaseClient<Database>,
  image: File,
  userId: string
) {
  const extensions: Record<string, string> = {
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/webp": "webp",
    "image/gif": "gif",
  }
  const extension = extensions[image.type]
  if (!extension || !image.size || image.size > 5 * 1024 * 1024) {
    throw new Error("Choose a PNG, JPEG, WebP, or GIF screenshot under 5 MB.")
  }
  const path = `${userId}/${crypto.randomUUID()}.${extension}`
  const bucket = supabase.storage.from("evidence")
  const { error } = await bucket.upload(path, image, {
    contentType: image.type,
    upsert: false,
  })
  if (error)
    throw new Error(`Could not upload your screenshot: ${error.message}`)
  return bucket.getPublicUrl(path).data.publicUrl
}
