"use client"

import { useEffect, useState } from "react"
import styles from "./courtroom.module.css"

export function RepoPicker({
  username,
  value,
  onSelect,
}: {
  username?: string
  value: string
  onSelect: (url: string) => void
}) {
  const [repos, setRepos] = useState<{ name: string; html_url: string }[]>([])
  const [status, setStatus] = useState("Loading your public repositories…")
  useEffect(() => {
    if (!username) return
    const controller = new AbortController()
    fetch(
      `https://api.github.com/users/${encodeURIComponent(username)}/repos?sort=updated&per_page=100&type=owner`,
      {
        signal: controller.signal,
        headers: { Accept: "application/vnd.github+json" },
      }
    )
      .then(async (response) => {
        if (!response.ok) throw new Error("GitHub unavailable")
        const data: unknown = await response.json()
        if (!Array.isArray(data)) throw new Error("Invalid repository list")
        setRepos(
          data.filter(
            (repo): repo is { name: string; html_url: string } =>
              typeof repo?.name === "string" &&
              typeof repo?.html_url === "string" &&
              repo.html_url.startsWith("https://github.com/")
          )
        )
        setStatus(
          data.length
            ? "Your 100 most recently updated public repositories. Or paste any URL below."
            : "No public repositories found. Paste a URL below instead."
        )
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setStatus(
            "Could not load GitHub repositories. Paste a public URL below instead."
          )
      })
    return () => controller.abort()
  }, [username])
  if (!username) return null
  return (
    <div className={styles.field}>
      <label htmlFor="repository">Choose from your GitHub profile</label>
      <select
        id="repository"
        value={repos.some((repo) => repo.html_url === value) ? value : ""}
        onChange={(event) => onSelect(event.target.value)}
      >
        <option value="">Paste a URL instead…</option>
        {repos.map((repo) => (
          <option key={repo.html_url} value={repo.html_url}>
            {repo.name}
          </option>
        ))}
      </select>
      <p className={styles.repoNote} role="status">
        {status}
      </p>
    </div>
  )
}
