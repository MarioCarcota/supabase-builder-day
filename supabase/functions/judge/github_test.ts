import { match, rejects, strictEqual } from "node:assert"
import { githubRepositoryEvidence } from "./github.ts"

Deno.test("repository roots and .git URLs use source blobs, not GitHub HTML", async () => {
  for (const suffix of ["repo", "repo/", "repo.git"]) {
    const urls: string[] = []
    const result = await githubRepositoryEvidence(new URL(`https://github.com/owner/${suffix}`), async (url) => {
      urls.push(url.href)
      if (url.pathname.includes("/trees/")) return JSON.stringify({ tree: [
        { path: "README.md", type: "blob", size: 10, sha: "a".repeat(40) },
        { path: "node_modules/index.ts", type: "blob", size: 10, sha: "b".repeat(40) },
        { path: "src/index.ts", type: "blob", size: 20, sha: "c".repeat(40) },
      ] })
      return JSON.stringify({ encoding: "base64", content: btoa("export const actualSource = true") })
    })
    match(result!, /src\/index.ts/)
    match(result!, /actualSource = true/)
    strictEqual(urls.length, 2)
    strictEqual(urls.every((url) => url.startsWith("https://api.github.com/repos/owner/repo/")), true)
  }
})

Deno.test("file URLs and non-GitHub hosts retain the existing fetch path", async () => {
  for (const input of ["https://github.com/o/r/blob/main/src/app.ts", "https://example.com/o/r", "https://github.com.evil.test/o/r"]) {
    strictEqual(await githubRepositoryEvidence(new URL(input), () => { throw new Error("Must not fetch") }), null)
  }
})

Deno.test("a repository without source fails clearly rather than judging a README or page", async () => {
  await rejects(githubRepositoryEvidence(new URL("https://github.com/o/r"), async () => JSON.stringify({ tree: [] })), /No readable source files/)
})

Deno.test("source sampling is capped at four files and 8000 characters", async () => {
  let blobs = 0
  const result = await githubRepositoryEvidence(new URL("https://github.com/o/r"), async (url) => {
    if (url.pathname.includes("/trees/")) return JSON.stringify({ tree: Array.from({ length: 20 }, (_, index) => ({
      path: `src/file${index}.ts`, type: "blob", size: 10_000, sha: index.toString(16).padStart(40, "0"),
    })) })
    blobs++
    return JSON.stringify({ encoding: "base64", content: btoa("x".repeat(10_000)) })
  })
  strictEqual(blobs, 4)
  strictEqual(result!.length <= 8_000, true)
})
