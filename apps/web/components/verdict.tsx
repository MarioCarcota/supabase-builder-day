"use client"

import { useEffect, useState, type CSSProperties } from "react"
import Image from "next/image"
import type { Json } from "@/lib/supabase/database.types"
import { fineAtProgress } from "@/lib/theatre"
import styles from "./courtroom.module.css"

function CountingFine({ amount }: { amount: number }) {
  const [count, setCount] = useState(0)
  useEffect(() => {
    let frame = 0
    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches
    if (reduceMotion) return
    const startsAt = performance.now() + 850
    function tick(now: number) {
      const progress = Math.max(0, (now - startsAt) / 1250)
      setCount(fineAtProgress(amount, progress))
      if (progress < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [amount])
  return (
    <>
      <span className={styles.animatedFine} aria-hidden="true">
        ${count.toLocaleString("en-US")}
      </span>
      <span className={styles.staticFine} aria-hidden="true">
        ${amount.toLocaleString("en-US")}
      </span>
      <span className={styles.srOnly}>${amount.toLocaleString("en-US")}</span>
    </>
  )
}

export function Verdict({ result }: { result: Record<string, Json> }) {
  const dismissed = result.verdict === "CASE DISMISSED"
  const charges = Array.isArray(result.charges)
    ? result.charges.filter(
        (charge): charge is string => typeof charge === "string"
      )
    : []
  const amount =
    !dismissed &&
    typeof result.fine_usd === "number" &&
    Number.isFinite(result.fine_usd)
      ? Math.max(0, result.fine_usd)
      : 0
  const precedent =
    result.precedent &&
    typeof result.precedent === "object" &&
    !Array.isArray(result.precedent)
      ? result.precedent
      : null
  return (
    <section className={styles.verdict} aria-labelledby="verdict-heading">
      <div className={styles.verdictTop}>
        <p className={styles.eyebrow}>The court has reached a verdict</p>
        <p className={styles.caseNumber}>
          Case {String(result.id).slice(0, 8)}
        </p>
      </div>
      <Image
        className={styles.verdictReaction}
        src={
          dismissed ? "/court/judge-dismissed.webp" : "/court/judge-guilty.webp"
        }
        alt=""
        width={500}
        height={400}
        unoptimized
      />
      <h2 id="verdict-heading" className={styles.srOnly}>
        {dismissed ? "Case dismissed" : "Guilty"}
      </h2>
      <p className={styles.resultSummary} role="status">
        {String(result.one_liner ?? "The court has spoken.")}
      </p>
      <h3 className={styles.eyebrow}>
        {dismissed ? "Charges considered" : "The indictment"}
      </h3>
      <ol className={styles.charges}>
        {charges.map((charge, index) => (
          <li
            key={`${index}-${charge}`}
            style={{ "--charge-order": index } as CSSProperties}
          >
            <span className={styles.chargeNumber} aria-hidden="true">
              {String(index + 1).padStart(2, "0")}
            </span>
            <span>{charge}</span>
          </li>
        ))}
      </ol>
      <div
        className={`${styles.stamp} ${dismissed ? styles.dismissed : ""}`}
        aria-hidden="true"
      >
        {dismissed ? (
          <>
            CASE
            <br />
            DISMISSED
          </>
        ) : (
          "GUILTY"
        )}
      </div>
      <div className={styles.sentence}>
        <h3 className={styles.eyebrow}>
          {dismissed ? "The ruling" : "Your sentence"}
        </h3>
        <p>{String(result.sentence ?? "")}</p>
      </div>
      <div className={styles.fine}>
        <div>
          <p className={styles.eyebrow}>Fine assessed</p>
          <p className={styles.fineNote}>Imaginary dollars. Very real shame.</p>
        </div>
        <strong>
          <CountingFine amount={amount} />
        </strong>
      </div>
      {precedent && typeof precedent.defendant_name === "string" && (
        <p className={styles.precedent}>
          <strong>The court remembers:</strong> {precedent.defendant_name} stood
          here before you.
        </p>
      )}
    </section>
  )
}
