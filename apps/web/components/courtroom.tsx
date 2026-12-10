"use client"

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react"
import type { User } from "@supabase/supabase-js"
import Image from "next/image"
import { createClient } from "@/lib/supabase/client"
import type { CaseCategory, CaseRow, Json } from "@/lib/supabase/database.types"
import { submitCase } from "@/lib/courtroom"
import { isPublicEvidenceImageUrl, withCourtroomBeat } from "@/lib/theatre"
import { Verdict } from "@/components/verdict"
import { RepoPicker } from "@/components/repo-picker"
import styles from "./courtroom.module.css"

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
  const [activePanel, setActivePanel] = useState<
    "welcome" | "evidence" | "hall" | null
  >("welcome")
  const [defendantName, setDefendantName] = useState("")
  const [evidenceText, setEvidenceText] = useState("")
  const [sourceUrl, setSourceUrl] = useState("")
  const [image, setImage] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [judging, setJudging] = useState(false)
  const submitting = useRef(false)
  const evidenceError = useRef<HTMLParagraphElement>(null)
  const [error, setError] = useState("")
  const [result, setResult] = useState<Record<string, Json> | null>(null)
  const [cases, setCases] = useState<CaseRow[]>([])
  const [hallLoading, setHallLoading] = useState(true)
  const [hallError, setHallError] = useState("")
  const [live, setLive] = useState(false)
  const loadSequence = useRef(0)

  function openPanel(panel: typeof activePanel) {
    // An evidence rejection belongs to that attempt, not another courtroom station.
    setError("")
    setActivePanel(panel)
  }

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
      setJudging(true)
      setActivePanel(null)
      const data = await withCourtroomBeat(
        submitCase(
          supabase,
          {
            category,
            defendant_name: defendantName,
            ...(category === "design"
              ? { evidence_image_base64: evidenceImage }
              : { evidence_text: evidenceText, source_url: sourceUrl }),
          },
          category === "design" ? (image ?? undefined) : undefined
        )
      )
      setResult(data)
      void loadCases()
    } catch (error) {
      setActivePanel("evidence")
      setError(
        error instanceof Error
          ? error.message
          : "The court is unavailable. Please try again."
      )
      requestAnimationFrame(() => {
        evidenceError.current?.focus()
        evidenceError.current?.scrollIntoView({ block: "nearest" })
      })
    } finally {
      submitting.current = false
      setBusy(false)
      setJudging(false)
    }
  }

  return (
    <main className={styles.courtroom}>
      <div className={styles.page}>
        <header className={styles.masthead}>
          <button
            type="button"
            className={styles.wordmark}
            disabled={busy}
            onClick={() => openPanel("welcome")}
          >
            AI SLOP COURTROOM<span>A court of questionable jurisdiction.</span>
          </button>
          <section className={styles.account} aria-label="GitHub account">
            {!authReady ? (
              <p>Checking sign-in…</p>
            ) : user ? (
              <>
                <p className={styles.identity}>
                  {user.user_metadata.user_name ||
                    user.email ||
                    "GitHub defendant"}
                </p>
                <button
                  className={styles.quietButton}
                  type="button"
                  onClick={signOut}
                  disabled={busy}
                >
                  Sign out
                </button>
              </>
            ) : (
              <button
                className={styles.loginButton}
                type="button"
                onClick={signIn}
                disabled={busy}
              >
                Sign in with GitHub <span aria-hidden="true">↗</span>
              </button>
            )}
          </section>
        </header>
        <section className={styles.hero} aria-label="The courtroom">
          <div className={styles.courtScene} aria-hidden="true">
            <span className={styles.sceneLabel}>COURT IS IN SESSION</span>
            <Image
              className={styles.sceneJudge}
              src="/court/judge-bench.webp"
              alt=""
              width={900}
              height={514}
              preload
              unoptimized
            />
            <Image
              className={styles.sceneGallery}
              src="/court/gallery.webp"
              alt=""
              width={680}
              height={614}
              unoptimized
            />
            <Image
              className={styles.sceneBoard}
              src="/court/evidence-board.webp"
              alt=""
              width={278}
              height={380}
              unoptimized
            />
            <span className={styles.judgeName}>
              THE HONORABLE JUDGE NULL
              <br />
              <small>Zero tolerance. Questionable jurisdiction.</small>
            </span>
          </div>
        </section>
        <nav className={styles.worldControls} aria-label="Courtroom stations">
          <button
            type="button"
            disabled={busy}
            onClick={() => openPanel("hall")}
          >
            Hall of Shame
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              openPanel(result ? null : user ? "evidence" : "welcome")
            }
          >
            {result ? "Read last verdict" : "Approach the bench"}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => openPanel("evidence")}
          >
            Evidence board
          </button>
        </nav>
        {activePanel === "welcome" && (
          <section
            className={styles.welcomeDialogue}
            aria-labelledby="main-heading"
          >
            <p className={styles.eyebrow}>The honorable Judge Null presiding</p>
            <h1 id="main-heading">AI SLOP COURTROOM</h1>
            <p>
              Innocent until proven generated. Bring your code, design, or text
              to the stand.
            </p>
            {user ? (
              <button
                className={styles.submitButton}
                type="button"
                onClick={() => openPanel("evidence")}
              >
                Choose your evidence <span aria-hidden="true">→</span>
              </button>
            ) : (
              <button
                className={styles.submitButton}
                type="button"
                disabled={!authReady || busy}
                onClick={signIn}
              >
                {authReady
                  ? "Sign in with GitHub to begin"
                  : "Opening the courtroom…"}
                <span aria-hidden="true">→</span>
              </button>
            )}
            <button
              className={styles.quietButton}
              type="button"
              onClick={() => openPanel("hall")}
            >
              Just here to watch? Visit the Hall of Shame
            </button>
          </section>
        )}
        {error && activePanel !== "evidence" && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
        <div className={styles.trialGrid}>
          <form
            id="evidence-form"
            className={styles.evidenceForm}
            onSubmit={faceJudge}
            aria-label="Submit evidence"
            hidden={activePanel !== "evidence"}
          >
            <button
              className={styles.panelClose}
              type="button"
              disabled={busy}
              onClick={() => openPanel("welcome")}
              aria-label="Close evidence board"
            >
              Back to court ×
            </button>
            {error && (
              <p
                className={`${styles.error} ${styles.panelError}`}
                role="alert"
                ref={evidenceError}
                tabIndex={-1}
              >
                {error}
              </p>
            )}
            <fieldset disabled={busy || !authReady || !user}>
              <legend>
                <span className={styles.eyebrow}>Exhibit A</span>Enter the
                evidence
              </legend>
              <div className={styles.formRow}>
                <p className={styles.field}>
                  <label htmlFor="defendant">Defendant name</label>
                  <input
                    id="defendant"
                    value={defendantName}
                    onChange={(event) => setDefendantName(event.target.value)}
                    placeholder="Anonymous Coder"
                    maxLength={100}
                  />
                </p>
                <p className={styles.field}>
                  <label htmlFor="category">Category</label>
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
              </div>
              {category === "design" ? (
                <p className={styles.field}>
                  <label htmlFor="screenshot">
                    Design screenshot (PNG, JPEG, WebP, GIF; up to 5 MB)
                  </label>
                  <input
                    id="screenshot"
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    required
                    onChange={(event) =>
                      setImage(event.target.files?.[0] ?? null)
                    }
                  />
                </p>
              ) : (
                <>
                  {category === "code" && (
                    <RepoPicker
                      username={
                        user?.user_metadata.user_name ||
                        user?.user_metadata.preferred_username
                      }
                      value={sourceUrl}
                      onSelect={setSourceUrl}
                    />
                  )}
                  <p className={styles.field}>
                    <label htmlFor="source">
                      Public repository, file, or website URL
                    </label>
                    <input
                      id="source"
                      type="url"
                      value={sourceUrl}
                      onChange={(event) => setSourceUrl(event.target.value)}
                      placeholder="https://github.com/owner/repository"
                    />
                  </p>
                  <p className={styles.field}>
                    <label htmlFor="evidence">
                      Or paste {category === "code" ? "code" : "text"} evidence
                    </label>
                    <textarea
                      id="evidence"
                      rows={8}
                      cols={60}
                      value={evidenceText}
                      placeholder={
                        category === "code"
                          ? "// Your code has the right to remain silent.\n// Unfortunately, you pasted it here."
                          : "Paste the words you would like entered into evidence…"
                      }
                      onChange={(event) => setEvidenceText(event.target.value)}
                    />
                  </p>
                </>
              )}
              <p className={styles.formNote}>
                Evidence and verdicts are public. Do not submit secrets or
                private information.
              </p>
              <button
                className={styles.submitButton}
                type="submit"
                disabled={!authReady || !user || busy}
              >
                {judging ? "Court is in session…" : "Face the Judge"}
                <span aria-hidden="true">↗</span>
              </button>
              {authReady && !user && (
                <p className={styles.signInNote}>
                  Sign in with GitHub above to take the stand.
                  <br />
                  The gallery is open to everyone.
                </p>
              )}
            </fieldset>
          </form>
          <div
            className={styles.bench}
            aria-busy={judging}
            hidden={activePanel !== null || (!judging && !result)}
          >
            {!judging && (
              <button
                className={styles.panelClose}
                type="button"
                onClick={() => openPanel("welcome")}
              >
                Back to court ×
              </button>
            )}
            {judging ? (
              <section
                className={styles.allRise}
                role="status"
                aria-label="All rise. The judge is reviewing your evidence."
              >
                <Image
                  className={styles.judgeReaction}
                  src="/court/judge-order.webp"
                  alt=""
                  width={500}
                  height={323}
                  unoptimized
                />
                <p className={styles.eyebrow}>Silence in the courtroom</p>
                <h2>ALL RISE.</h2>
                <p>
                  The judge is examining the evidence.
                  <br />
                  Your excuses have been entered into the shredder.
                </p>
                <span className={styles.loadingRule} aria-hidden="true" />
              </section>
            ) : result ? (
              <Verdict key={String(result.id)} result={result} />
            ) : (
              <section className={styles.emptyBench}>
                <Image
                  className={styles.judgePortrait}
                  src="/court/judge-neutral.webp"
                  alt=""
                  width={400}
                  height={392}
                  unoptimized
                />
                <p className={styles.eyebrow}>The bench is waiting</p>
                <h2>
                  Innocent until
                  <br />
                  proven generated.
                </h2>
                <p>
                  Code. Design. Text.
                  <br />
                  Nobody is above the linter.
                </p>
                <p className={styles.benchFootnote}>
                  No lawyers. No appeals. No actual legal authority.
                </p>
              </section>
            )}
          </div>
        </div>
        <section
          className={styles.hall}
          aria-labelledby="hall-heading"
          hidden={activePanel !== "hall"}
        >
          <button
            className={styles.panelClose}
            type="button"
            onClick={() => openPanel("welcome")}
          >
            Back to court ×
          </button>
          <div className={styles.hallHeader}>
            <div>
              <p className={styles.eyebrow}>A matter of public record</p>
              <h2 id="hall-heading">
                Hall of Shame<span>.</span>
              </h2>
            </div>
            <div className={styles.hallControls}>
              <p className={styles.liveStatus}>
                <span data-live={live} aria-hidden="true" />
                {live ? "Live updates connected" : "Live updates reconnecting"}
              </p>
              <button
                className={styles.quietButton}
                type="button"
                onClick={() => void loadCases()}
                aria-label="Refresh Hall of Shame"
              >
                Refresh ↻
              </button>
            </div>
          </div>
          <p className={styles.hallNote}>
            Ranked by imaginary fine. Top 100 cases. Permanent reputational
            damage not included.
          </p>
          {hallLoading && (
            <p className={styles.hallEmpty} role="status">
              Unsealing the court records…
            </p>
          )}
          {hallError && (
            <p className={styles.error} role="alert">
              {hallError}
            </p>
          )}
          {!hallLoading && !hallError && cases.length === 0 && (
            <div className={styles.hallEmpty}>
              <strong>The docket is suspiciously clean.</strong>
              <p>
                No cases yet. Your code could make history. Or a cautionary
                tale.
              </p>
            </div>
          )}
          {cases.length > 0 && (
            <div className={styles.leaderboardLabels} aria-hidden="true">
              <span>Rank</span>
              <span>Defendant &amp; court record</span>
              <span>Fine</span>
            </div>
          )}
          <ol className={styles.leaderboard}>
            {cases.map((item, index) => (
              <li key={item.id} className={styles.leaderboardRow}>
                <span className={styles.rank} aria-label={`Rank ${index + 1}`}>
                  {String(index + 1).padStart(2, "0")}
                </span>
                <article className={styles.caseRecord}>
                  {item.category === "design" &&
                    item.evidence_image_url &&
                    isPublicEvidenceImageUrl(
                      item.evidence_image_url,
                      process.env.NEXT_PUBLIC_SUPABASE_URL
                    ) && (
                      // Only this project's evidence bucket is trusted to load in visitors' browsers.
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        className={styles.thumbnail}
                        src={item.evidence_image_url}
                        alt={`Design evidence submitted by ${item.defendant_name}`}
                        loading="lazy"
                      />
                    )}
                  <div className={styles.caseCopy}>
                    <div className={styles.caseTitle}>
                      <h3>{item.defendant_name}</h3>
                      <span className={styles.category}>{item.category}</span>
                    </div>
                    <p className={styles.oneLiner}>{item.one_liner}</p>
                    <details className={styles.caseDetails}>
                      <summary>
                        {item.verdict || "Case record"} · Read the charges
                      </summary>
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
                    </details>
                  </div>
                </article>
                <strong className={styles.rowFine}>
                  ${item.fine_usd.toLocaleString("en-US")}
                </strong>
              </li>
            ))}
          </ol>
        </section>
        <footer className={styles.footer}>
          <span>AI SLOP COURTROOM</span>
          <p>
            This is satire, not a code audit or legal advice. The judge can be
            wrong. The fine is fictional.
          </p>
        </footer>
      </div>
    </main>
  )
}
