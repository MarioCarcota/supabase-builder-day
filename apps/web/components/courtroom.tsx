"use client"

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react"
import type { User } from "@supabase/supabase-js"
import { createClient } from "@/lib/supabase/client"
import type { CaseCategory, CaseRow, Json } from "@/lib/supabase/database.types"
import { submitCase } from "@/lib/courtroom"

function readImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () =>
      reject(new Error("Could not read the screenshot. Choose it again."))
    reader.readAsDataURL(file)
  })
}

export function Courtroom() {
  const [supabase] = useState(createClient)
  const [user, setUser] = useState<User | null>(null)
  const [authReady, setAuthReady] = useState(false)
  const [category, setCategory] = useState<CaseCategory>("code")
  const [defendantName, setDefendantName] = useState("")
  const [evidenceText, setEvidenceText] = useState("")
  const [sourceUrl, setSourceUrl] = useState("")
  const [image, setImage] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const submitting = useRef(false)
  const [error, setError] = useState("")
  const [result, setResult] = useState<Record<string, Json> | null>(null)
  const [cases, setCases] = useState<CaseRow[]>([])
  const [hallLoading, setHallLoading] = useState(true)
  const [hallError, setHallError] = useState("")
  const [live, setLive] = useState(false)
  const loadSequence = useRef(0)

  const loadCases = useCallback(async () => {
    const sequence = ++loadSequence.current
    try {
      const { data, error } = await supabase
        .from("cases")
        .select("*")
        .order("fine_usd", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(100)
      if (sequence !== loadSequence.current) return
      if (error) throw error
      setCases(data ?? [])
      setHallError("")
    } catch {
      if (sequence === loadSequence.current)
        setHallError(
          "The Hall of Shame could not be loaded. Please refresh it."
        )
    } finally {
      if (sequence === loadSequence.current) setHallLoading(false)
    }
  }, [supabase])

  useEffect(() => {
    let active = true
    supabase.auth
      .getUser()
      .then(({ data: { user } }) => {
        if (active) {
          setUser(user)
          setAuthReady(true)
        }
      })
      .catch(() => {
        if (active) setAuthReady(true)
      })
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null)
      setAuthReady(true)
    })
    if (new URLSearchParams(window.location.search).has("auth_error")) {
      setError("GitHub sign-in did not complete. Please try again.")
      window.history.replaceState(null, "", "/")
    }
    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [supabase])

  useEffect(() => {
    void loadCases()
    const channel = supabase
      .channel("hall-of-shame")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "cases" },
        () => {
          void loadCases()
        }
      )
      .subscribe((status) => {
        setLive(status === "SUBSCRIBED")
        // Re-fetch after subscribing/reconnecting so no cases are missed in the gap.
        if (status === "SUBSCRIBED") void loadCases()
      })
    return () => {
      loadSequence.current++
      void supabase.removeChannel(channel)
    }
  }, [supabase, loadCases])

  async function signIn() {
    setError("")
    setBusy(true)
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "github",
        options: { redirectTo: `${window.location.origin}/auth/callback` },
      })
      if (error) throw error
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "GitHub sign-in is unavailable."
      )
    } finally {
      setBusy(false)
    }
  }

  async function signOut() {
    setError("")
    const { error } = await supabase.auth.signOut()
    if (error) setError(error.message)
    else setUser(null)
  }

  async function faceJudge(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting.current) return
    submitting.current = true
    setBusy(true)
    setError("")
    setResult(null)
    try {
      if (
        category === "design" &&
        image &&
        (!["image/png", "image/jpeg", "image/webp", "image/gif"].includes(
          image.type
        ) ||
          image.size > 5 * 1024 * 1024)
      ) {
        throw new Error(
          "Choose a PNG, JPEG, WebP, or GIF screenshot under 5 MB."
        )
      }
      const evidenceImage =
        category === "design" && image ? await readImage(image) : undefined
      const data = await submitCase(supabase, {
        category,
        defendant_name: defendantName,
        ...(category === "design"
          ? { evidence_image_base64: evidenceImage }
          : { evidence_text: evidenceText, source_url: sourceUrl }),
      })
      setResult(data)
      await loadCases()
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "The court is unavailable. Please try again."
      )
    } finally {
      submitting.current = false
      setBusy(false)
    }
  }

  return (
    <main>
      <h1>AI Slop Courtroom</h1>
      <p>Submit the evidence. Let the judge roast the slop.</p>
      <section aria-label="GitHub account">
        {!authReady ? (
          <p>Checking sign-in…</p>
        ) : user ? (
          <>
            <p>
              Signed in as{" "}
              {user.user_metadata.user_name || user.email || "GitHub defendant"}
              .
            </p>
            <button type="button" onClick={signOut} disabled={busy}>
              Sign out
            </button>
          </>
        ) : (
          <button type="button" onClick={signIn} disabled={busy}>
            Sign in with github
          </button>
        )}
      </section>
      {error && <p role="alert">{error}</p>}
      <form onSubmit={faceJudge} aria-label="Submit evidence">
        <fieldset disabled={busy || !authReady || !user}>
          <legend>Put your work on trial</legend>
          <p>
            <label htmlFor="defendant">Defendant name</label>
            <br />
            <input
              id="defendant"
              value={defendantName}
              onChange={(event) => setDefendantName(event.target.value)}
              placeholder="Anonymous Coder"
              maxLength={100}
            />
          </p>
          <p>
            <label htmlFor="category">Category</label>
            <br />
            <select
              id="category"
              value={category}
              onChange={(event) =>
                setCategory(event.target.value as CaseCategory)
              }
            >
              <option value="code">Code</option>
              <option value="design">Design</option>
              <option value="text">Text</option>
            </select>
          </p>
          {category === "design" ? (
            <p>
              <label htmlFor="screenshot">
                Design screenshot (PNG, JPEG, WebP, GIF; up to 5 MB)
              </label>
              <br />
              <input
                id="screenshot"
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                required
                onChange={(event) => setImage(event.target.files?.[0] ?? null)}
              />
            </p>
          ) : (
            <>
              <p>
                <label htmlFor="source">
                  Public repository, file, or website URL
                </label>
                <br />
                <input
                  id="source"
                  type="url"
                  value={sourceUrl}
                  onChange={(event) => setSourceUrl(event.target.value)}
                  placeholder="https://github.com/owner/repository"
                />
              </p>
              <p>
                <label htmlFor="evidence">
                  Or paste {category === "code" ? "code" : "text"} evidence
                </label>
                <br />
                <textarea
                  id="evidence"
                  rows={8}
                  cols={60}
                  value={evidenceText}
                  onChange={(event) => setEvidenceText(event.target.value)}
                />
              </p>
            </>
          )}
          <p>
            Evidence and verdicts are public. Do not submit secrets or private
            information.
          </p>
          <button type="submit" disabled={!authReady || !user || busy}>
            {busy ? "The judge is reviewing…" : "Face the Judge"}
          </button>
          {authReady && !user && (
            <p>
              Sign in with GitHub to face the judge. The gallery is open to
              everyone.
            </p>
          )}
        </fieldset>
      </form>
      {result && (
        <section aria-labelledby="result-heading" aria-live="polite">
          <h2 id="result-heading">The court&apos;s verdict</h2>
          <pre>{JSON.stringify(result, null, 2)}</pre>
        </section>
      )}
      <section aria-labelledby="hall-heading">
        <h2 id="hall-heading">Hall of Shame</h2>
        <p>
          {live
            ? "Live updates connected."
            : "Live updates reconnecting. You can refresh the list below."}{" "}
          Highest fines first; top 100 cases.
        </p>
        <button type="button" onClick={() => void loadCases()}>
          Refresh Hall of Shame
        </button>
        {hallLoading && <p role="status">Loading the court records…</p>}
        {hallError && <p role="alert">{hallError}</p>}
        {!hallLoading && !hallError && cases.length === 0 && (
          <p>No convictions yet. The docket is suspiciously clean.</p>
        )}
        <ol>
          {cases.map((item) => (
            <li key={item.id}>
              <article>
                <h3>
                  {item.defendant_name} — $
                  {item.fine_usd.toLocaleString("en-US")}
                </h3>
                <p>
                  {item.category}: {item.verdict}
                </p>
                <p>{item.one_liner}</p>
                <p>
                  Charges:{" "}
                  {Array.isArray(item.charges)
                    ? item.charges
                        .map((charge) =>
                          typeof charge === "string"
                            ? charge
                            : JSON.stringify(charge)
                        )
                        .join("; ")
                    : JSON.stringify(item.charges)}
                </p>
                <p>Sentence: {item.sentence}</p>
              </article>
            </li>
          ))}
        </ol>
      </section>
    </main>
  )
}
