import { deepStrictEqual, match, ok, rejects, strictEqual } from "node:assert"
import { CHARGES } from "../_shared/charges.ts"
import { fetchEvidence } from "./evidence.ts"
import { handleJudge } from "./index.ts"

const env = {
  OPENROUTER_API_KEY: "test-key",
  OPENROUTER_MODEL: "",
  SUPABASE_URL: "https://court.example",
  SUPABASE_SERVICE_ROLE_KEY: "test-service-key",
}

async function withMockFetch(fetchMock: typeof fetch, test: () => Promise<void>) {
  const originalFetch = globalThis.fetch
  const originalEnv = Object.keys(env).map((key) => [key, Deno.env.get(key)] as const)
  for (const [key, value] of Object.entries(env)) Deno.env.set(key, value)
  globalThis.fetch = fetchMock
  try {
    await test()
  } finally {
    globalThis.fetch = originalFetch
    for (const [key, value] of originalEnv) {
      if (value === undefined) Deno.env.delete(key)
      else Deno.env.set(key, value)
    }
  }
}

function request(body: unknown, authorization?: string) {
  return new Request("https://court.example/functions/v1/judge", {
    method: "POST",
    headers: authorization ? { Authorization: authorization } : {},
    body: JSON.stringify(body),
  })
}

const publicVerdict = {
  charges: [CHARGES.code[0]],
  verdict: "GUILTY",
  sentence: "You duct-taped a race. Go synchronize a flock of pigeons.",
  fine_usd: 42,
  one_liner: "The timeout is now your parole officer.",
}
const privateNote = { severity_score: 5, internal_note: "The race is reproducible." }

Deno.test("repository fetches use per-user OAuth only on the fixed GitHub API host", async () => {
  let githubCalls = 0
  const token = "test-provider-token"
  await withMockFetch(async (input, init) => {
    const url = new URL(input.toString())
    strictEqual(url.origin, "https://api.github.com")
    strictEqual(new Headers(init?.headers).get("authorization"), `Bearer ${token}`)
    strictEqual(init?.redirect, "error")
    githubCalls++
    if (url.pathname.endsWith("/repo")) return Response.json({ private: false })
    if (url.pathname.includes("/trees/")) return Response.json({ tree: [{ path: "src/index.ts", sha: "a".repeat(40), type: "blob", size: 20 }] })
    return Response.json({ encoding: "base64", content: btoa("const actualSource = 1") })
  }, async () => {
    const evidence = await fetchEvidence("https://github.com/owner/repo", token)
    match(evidence, /actualSource = 1/)
    strictEqual(evidence.includes(token), false)
  })
  strictEqual(githubCalls, 3)
  await withMockFetch(async () => Response.json({ private: true }), async () => {
    await rejects(fetchEvidence("https://github.com/owner/repo", token), /Only public repositories/)
  })
})

function toolResponse(verdict: unknown) {
  return Response.json({
    choices: [{ message: { tool_calls: [{
      function: { name: "deliver_verdict", arguments: JSON.stringify(verdict) },
    }] } }],
  })
}

Deno.test("judge forces a tool, matches cleaned charges, and keeps judge notes private", async () => {
  const calls: string[] = []
  const evidence = "x".repeat(8_100)
  const precedent = { defendant_name: "Previous Defendant", charges: publicVerdict.charges }
  await withMockFetch(async (input, init) => {
    const url = new URL(input.toString())
    calls.push(url.pathname)
    const authorization = new Headers(init?.headers).get("authorization")
    if (url.pathname === "/auth/v1/user") {
      strictEqual(authorization, "Bearer verified-token")
      return Response.json({ id: "verified-user" })
    }
    const payload = JSON.parse(String(init?.body))
    if (url.hostname === "openrouter.ai") {
      strictEqual(authorization, "Bearer test-key")
      strictEqual(payload.model, "mistralai/ministral-3b-2512")
      strictEqual(payload.max_tokens, 500)
      deepStrictEqual(payload.tool_choice, {
        type: "function",
        function: { name: "deliver_verdict" },
      })
      match(payload.messages[0].content, /code charge list/)
      ok(CHARGES.code.every((charge) => payload.messages[0].content.includes(charge)))
      ok(!payload.messages[0].content.includes(CHARGES.design[0]))
      strictEqual(payload.messages[1].content, evidence.slice(0, 8_000))
      return toolResponse({
        ...publicVerdict,
        ...privateNote,
        charges: [CHARGES.design[0], "invented", CHARGES.code[0], CHARGES.code[0]],
      })
    }
    strictEqual(authorization, "Bearer test-service-key")
    switch (url.pathname) {
      case "/rest/v1/rpc/find_precedent_case":
        deepStrictEqual(payload, { p_category: "code", p_charges_text: JSON.stringify(publicVerdict.charges) })
        return Response.json([{ ...precedent, id: "previous-case", similarity_score: 1 }])
      case "/rest/v1/cases":
        deepStrictEqual(payload, {
          ...publicVerdict,
          user_id: "verified-user",
          defendant_name: "Defendant",
          category: "code",
          source_url: null,
          evidence_text: evidence,
          evidence_image_url: null,
        })
        return Response.json({ id: "new-case" })
      case "/rest/v1/judge_notes":
        deepStrictEqual(payload, { ...privateNote, case_id: "new-case" })
        return new Response(null, { status: 201 })
      default:
        throw new Error(`Unexpected request: ${url}`)
    }
  }, async () => {
    const response = await handleJudge(request({
      category: "code",
      evidence_text: evidence,
      prior_count: 1,
      defendant_name: "Defendant",
      user_id: "untrusted-user",
    }, "Bearer verified-token"))
    strictEqual(response.status, 200)
    deepStrictEqual(await response.json(), { ...publicVerdict, id: "new-case", precedent })
    deepStrictEqual(calls, [
      "/auth/v1/user",
      "/api/v1/chat/completions",
      "/rest/v1/rpc/find_precedent_case",
      "/rest/v1/cases",
      "/rest/v1/judge_notes",
    ])
  })
})

Deno.test("judge submits an OpenRouter image part and does not save an invented charge", async () => {
  const calls: string[] = []
  await withMockFetch(async (input, init) => {
    const url = new URL(input.toString())
    calls.push(url.pathname)
    if (url.pathname === "/auth/v1/user") return Response.json({ id: "verified-user" })
    const payload = JSON.parse(String(init?.body))
    strictEqual(payload.model, "provider/test-model")
    deepStrictEqual(payload.messages[1].content, [
      { type: "text", text: "Judge the design shown in this exhibit." },
      { type: "image_url", image_url: { url: "data:image/png;base64,iVBORw0KGgo=" } },
    ])
    return toolResponse({ ...publicVerdict, ...privateNote, charges: [CHARGES.code[0]] })
  }, async () => {
    Deno.env.set("OPENROUTER_MODEL", "provider/test-model")
    const response = await handleJudge(request({
      category: "design",
      evidence_image_base64: "iVBORw0KGgo=",
    }, "Bearer verified-token"))
    strictEqual(response.status, 502)
    deepStrictEqual(await response.json(), { error: "OpenRouter returned no valid charges for this category" })
    deepStrictEqual(calls, ["/auth/v1/user", "/api/v1/chat/completions"])
  })
})

Deno.test("judge saves and returns a zero fine when a case is dismissed", async () => {
  await withMockFetch(async (input, init) => {
    const url = new URL(input.toString())
    if (url.pathname === "/auth/v1/user") return Response.json({ id: "verified-user" })
    if (url.hostname === "openrouter.ai") {
      return toolResponse({ ...publicVerdict, ...privateNote, verdict: "CASE DISMISSED" })
    }
    if (url.pathname === "/rest/v1/cases") {
      const payload = JSON.parse(String(init?.body))
      strictEqual(payload.verdict, "CASE DISMISSED")
      strictEqual(payload.fine_usd, 0)
      return Response.json({ id: "dismissed-case" })
    }
    if (url.pathname === "/rest/v1/judge_notes") return new Response(null, { status: 201 })
    throw new Error(`Unexpected request: ${url}`)
  }, async () => {
    const response = await handleJudge(request({ category: "code", evidence_text: "Evidence" }, "Bearer verified-token"))
    strictEqual(response.status, 200)
    const verdict = await response.json()
    strictEqual(verdict.verdict, "CASE DISMISSED")
    strictEqual(verdict.fine_usd, 0)
  })
})

Deno.test("judge rejects signed-out callers before making any upstream request", async () => {
  const calls: string[] = []
  await withMockFetch(async (input) => {
    const url = new URL(input.toString())
    calls.push(url.pathname)
    throw new Error(`Unexpected request: ${url}`)
  }, async () => {
    for (const [token, apiKey] of [[null, null], ["legacy.anon.key", "legacy.anon.key"], ["sb_publishable_example", null]]) {
      const submission = request({ category: "code", evidence_text: "Evidence" }, token ? `Bearer ${token}` : undefined)
      if (apiKey) submission.headers.set("apikey", apiKey)
      const response = await handleJudge(submission)
      strictEqual(response.status, 401)
      deepStrictEqual(await response.json(), { error: "Sign in with GitHub to face the judge" })
    }
    deepStrictEqual(calls, [])
  })
})

Deno.test("judge rejects invalid and anonymous user JWTs", async () => {
  const calls: string[] = []
  await withMockFetch(async (input, init) => {
    const url = new URL(input.toString())
    calls.push(url.pathname)
    if (new Headers(init?.headers).get("Authorization") === "Bearer anonymous.user.jwt") {
      return Response.json({ id: "anonymous-user", is_anonymous: true })
    }
    return Response.json({ message: "Invalid JWT" }, { status: 401 })
  }, async () => {
    for (const token of ["invalid.user.jwt", "anonymous.user.jwt"]) {
      const submission = request({ category: "code", evidence_text: "Evidence" }, `Bearer ${token}`)
      submission.headers.set("apikey", "sb_publishable_example")
      const response = await handleJudge(submission)
      strictEqual(response.status, 401)
      deepStrictEqual(await response.json(), { error: "Sign in with GitHub to face the judge" })
    }
    deepStrictEqual(calls, ["/auth/v1/user", "/auth/v1/user"])
  })
})

Deno.test("judge supports browser preflight and reports a missing key", async () => {
  await withMockFetch(async (input) => {
    strictEqual(new URL(input.toString()).pathname, "/auth/v1/user")
    return Response.json({ id: "verified-user" })
  }, async () => {
    Deno.env.delete("OPENROUTER_API_KEY")
    const preflight = await handleJudge(new Request(env.SUPABASE_URL, { method: "OPTIONS" }))
    strictEqual(preflight.status, 200)
    strictEqual(preflight.headers.get("Access-Control-Allow-Origin"), "*")
    const response = await handleJudge(request({ category: "text", evidence_text: "Evidence" }, "Bearer verified-token"))
    strictEqual(response.status, 500)
    deepStrictEqual(await response.json(), { error: "OPENROUTER_API_KEY is not configured" })
  })
})

Deno.test("source evidence rejects private addresses and non-HTTP URLs", async () => {
  for (const url of ["http://127.0.0.1/evidence", "http://[::1]/", "http://169.254.169.254/", "file:///tmp/file"]) {
    await rejects(fetchEvidence(url), /Expected a public HTTP\(S\) URL/)
  }
})
