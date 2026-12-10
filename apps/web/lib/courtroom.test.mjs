import assert from "node:assert/strict"
import test from "node:test"
import {
  buildJudgeRequest,
  publicJudgeResult,
  submitCase,
  uploadDesignEvidence,
} from "./courtroom.ts"

const input = {
  category: "code",
  defendant_name: "  Slop Inc  ",
  evidence_text: " const slop = true ",
}
const verdict = {
  id: "saved-case",
  charges: ["Crime"],
  verdict: "GUILTY",
  sentence: "Refactor.",
  fine_usd: 300,
  one_liner: "Guilty as generated.",
}

test("normalizes evidence and preserves the exact prior count", () => {
  assert.deepEqual(buildJudgeRequest(input, 4), {
    category: "code",
    defendant_name: "Slop Inc",
    evidence_text: "const slop = true",
    prior_count: 4,
  })
  assert.equal(
    buildJudgeRequest(
      {
        category: "text",
        defendant_name: "",
        source_url: " https://example.com ",
      },
      0
    ).defendant_name,
    "Anonymous Coder"
  )
})

test("rejects missing evidence, unsafe URL schemes, and a missing design image", () => {
  assert.throws(
    () => buildJudgeRequest({ ...input, evidence_text: "" }, 0),
    /Paste some evidence/
  )
  assert.throws(
    () => buildJudgeRequest({ ...input, source_url: "javascript:alert(1)" }, 0),
    /http/
  )
  assert.throws(
    () => buildJudgeRequest({ ...input, category: "design" }, 0),
    /screenshot/
  )
  assert.equal(
    buildJudgeRequest(
      {
        ...input,
        category: "design",
        evidence_image_base64: "data:image/png;base64,AAAA",
      },
      2
    ).evidence_image_base64,
    "data:image/png;base64,AAAA"
  )
})

test("only exposes public verdict and precedent fields, and requires a saved case", () => {
  assert.deepEqual(
    publicJudgeResult({
      ...verdict,
      severity_score: 8,
      internal_note: "secret",
      precedent: {
        id: "old",
        defendant_name: "Old Slop",
        charges: ["Crime"],
        internal_note: "private",
      },
    }),
    {
      ...verdict,
      precedent: { id: "old", defendant_name: "Old Slop", charges: ["Crime"] },
    }
  )
  assert.throws(() => publicJudgeResult({ verdict: "GUILTY" }), /saved case/)
})

function fakeSupabase({
  user = { id: "real-user" },
  countError = null,
  invokeError = null,
} = {}) {
  const calls = []
  const client = {
    auth: { getUser: async () => ({ data: { user }, error: null }) },
    from: (table) => ({
      select: (columns, options) => ({
        eq: async (key, value) => {
          calls.push({ table, columns, options, key, value })
          return { count: 3, error: countError }
        },
      }),
    }),
    functions: {
      invoke: async (name, options) => {
        calls.push({ name, ...options })
        return { data: verdict, error: invokeError }
      },
    },
  }
  return { client, calls }
}

test("counts only the authenticated user before invoking judge, without a client insert", async () => {
  const { client, calls } = fakeSupabase()
  assert.deepEqual(await submitCase(client, input), verdict)
  assert.deepEqual(calls[0], {
    table: "cases",
    columns: "id",
    options: { count: "exact", head: true },
    key: "user_id",
    value: "real-user",
  })
  assert.equal(calls[1].name, "judge")
  assert.equal(calls[1].body.prior_count, 3)
})

test("does not invoke the judge when signed out or the prior count fails", async () => {
  const signedOut = fakeSupabase({ user: null })
  await assert.rejects(
    submitCase(signedOut.client, input),
    /Sign in with GitHub/
  )
  assert.deepEqual(signedOut.calls, [])
  const unavailable = fakeSupabase({
    countError: { message: "migration missing" },
  })
  await assert.rejects(
    submitCase(unavailable.client, input),
    /migration missing/
  )
  assert.equal(unavailable.calls.length, 1)
})

test("surfaces a judge function error without creating a local conviction", async () => {
  const { client } = fakeSupabase({
    invokeError: { message: "function unavailable" },
  })
  await assert.rejects(submitCase(client, input), /function unavailable/)
})

test("design uploads use a user-owned random path and pass both URL and base64 to the judge", async () => {
  const { client, calls } = fakeSupabase()
  let uploadedPath
  const publicUrl =
    "https://court.supabase.co/storage/v1/object/public/evidence/real-user/image.png"
  client.storage = {
    from: (bucket) => {
      assert.equal(bucket, "evidence")
      return {
        upload: async (path, image, options) => {
          uploadedPath = path
          assert.match(path, /^real-user\/[a-f0-9-]+\.png$/)
          assert.equal(path.includes("private-filename"), false)
          assert.equal(image.type, "image/png")
          assert.equal(options.upsert, false)
          return { error: null }
        },
        getPublicUrl: (path) => {
          assert.equal(path, uploadedPath)
          return { data: { publicUrl } }
        },
      }
    },
  }
  await submitCase(
    client,
    {
      ...input,
      category: "design",
      evidence_image_base64: "data:image/png;base64,AAAA",
    },
    new File(["png"], "private-filename.png", { type: "image/png" })
  )
  assert.equal(calls[1].body.evidence_image_url, publicUrl)
  assert.equal(
    calls[1].body.evidence_image_base64,
    "data:image/png;base64,AAAA"
  )
})

test("upload validation and storage failures prevent a judge request", async () => {
  const { client, calls } = fakeSupabase()
  await assert.rejects(
    uploadDesignEvidence(
      client,
      new File(["x"], "file.svg", { type: "image/svg+xml" }),
      "real-user"
    ),
    /screenshot/
  )
  client.storage = {
    from: () => ({
      upload: async () => ({ error: { message: "Storage unavailable" } }),
    }),
  }
  await assert.rejects(
    submitCase(
      client,
      { ...input, category: "design", evidence_image_base64: "AAAA" },
      new File(["x"], "file.png", { type: "image/png" })
    ),
    /Storage unavailable/
  )
  assert.equal(calls.length, 1)
})

test("repository trials use the user's GitHub provider token without exposing it in the verdict", async () => {
  const { client, calls } = fakeSupabase()
  client.auth.getSession = async () => ({
    data: { session: { provider_token: "test-provider-token" } },
  })
  const result = await submitCase(client, {
    ...input,
    source_url: "https://github.com/owner/repo",
  })
  assert.equal(calls[1].body.github_access_token, "test-provider-token")
  assert.equal(result.github_access_token, undefined)
  client.auth.getSession = async () => ({ data: { session: {} } })
  await assert.rejects(
    submitCase(client, {
      ...input,
      source_url: "https://github.com/owner/repo",
    }),
    /Reconnect GitHub/
  )
  assert.equal(calls.filter((call) => call.name === "judge").length, 1)
})
