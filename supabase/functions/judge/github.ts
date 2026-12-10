// Read a small, labeled sample of actual source, never GitHub's repository HTML.
export async function githubRepositoryEvidence(
  url: URL,
  read: (url: URL, limit: number) => Promise<string>,
  authenticated = false,
): Promise<string | null> {
  if (url.hostname !== "github.com") return null
  const parts = url.pathname.replace(/\/$/, "").split("/").slice(1)
  if (parts.length !== 2) return null // Blob links retain the existing raw-file path.
  const [owner, name] = parts
  const repo = name.replace(/\.git$/, "")
  if (!/^[a-z\d-]+$/i.test(owner) || !/^[\w.-]+$/.test(repo)) {
    throw new Error("Invalid GitHub repository URL")
  }
  const api = `https://api.github.com/repos/${owner}/${repo}`
  // OAuth fixes the shared-IP quota, but must not expand this public court to private repos.
  if (authenticated) {
    const repository = JSON.parse(await read(new URL(api), 50_000))
    if (repository.private !== false) throw new Error("Only public repositories can appear in court")
  }
  const tree = JSON.parse(await read(new URL(`${api}/git/trees/HEAD?recursive=1`), 1_000_000))
  if (!Array.isArray(tree.tree)) throw new Error("Could not read the repository source tree")
  const files = tree.tree.filter((file: { type?: string; mode?: string; path?: string; size?: number; sha?: string }) =>
    file.type === "blob" && file.mode !== "120000" && typeof file.path === "string" &&
    typeof file.sha === "string" && /^[a-f\d]{40}$/.test(file.sha) &&
    typeof file.size === "number" && file.size > 0 && file.size <= 200_000 &&
    /\.(?:tsx?|jsx?|py|go|rs|java|rb|php|cs|cpp|c|h|swift|kt|vue|svelte|sql|sh|css|html)$/i.test(file.path) &&
    !/(^|\/)(node_modules|vendor|dist|build|coverage|\.next|generated)(\/|$)|\.min\.|\.d\.ts$/i.test(file.path)
  ) as { path: string; sha: string }[]
  const score = (path: string) =>
    (/\b(src|app|lib|server|functions|components)\//.test(path) ? 2 : 0) +
    (/(^|\/)(index|main|page|server|app|handler)\./i.test(path) ? 1 : 0) -
    (/test|spec|\/auth\//i.test(path) ? 3 : 0)
  files.sort((a, b) => score(b.path) - score(a.path) || a.path.localeCompare(b.path))
  const samples = await Promise.all(files.slice(0, 4).map(async (file) => {
    try {
      const blob = JSON.parse(await read(new URL(`${api}/git/blobs/${file.sha}`), 400_000))
      if (blob.encoding !== "base64" || typeof blob.content !== "string") return ""
      const bytes = Uint8Array.from(atob(blob.content.replace(/\s/g, "")), (char) => char.charCodeAt(0))
      const code = new TextDecoder("utf-8", { fatal: true }).decode(bytes)
      if (!code.trim() || code.includes("\0")) return ""
      const excerpt = code.length > 1_800 ? `${code.slice(0, 900)}\n[...middle omitted...]\n${code.slice(-900)}` : code
      return `\n\n--- ${file.path} (excerpt) ---\n${excerpt}`
    } catch {
      return ""
    }
  }))
  if (!samples.some(Boolean)) throw new Error("No readable source files found. Paste code or a GitHub file URL instead.")
  // UTF-16 excerpt/total boundaries can split an emoji; PostgreSQL rejects lone surrogates.
  return `Public repository ${owner}/${repo}. Representative source excerpts only; not a complete repository audit.${samples.join("")}`.slice(0, 8_000).toWellFormed()
}
