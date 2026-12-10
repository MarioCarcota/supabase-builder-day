export const COURTROOM_BEAT_MS = 1800

// Public case rows are untrusted: never load submitter-controlled tracking hosts.
export function isPublicEvidenceImageUrl(
  value: string,
  projectUrl?: string
): boolean {
  try {
    const image = new URL(value)
    const project = new URL(projectUrl ?? "")
    return (
      ["https:", "http:"].includes(image.protocol) &&
      image.origin === project.origin &&
      image.pathname.startsWith("/storage/v1/object/public/evidence/")
    )
  } catch {
    return false
  }
}

// Start the clock alongside the request: fast verdicts still get their court entrance.
export async function withCourtroomBeat<T>(verdict: Promise<T>): Promise<T> {
  const [result] = await Promise.all([
    verdict,
    new Promise<void>((resolve) => setTimeout(resolve, COURTROOM_BEAT_MS)),
  ])
  return result
}

export function fineAtProgress(amount: number, progress: number): number {
  const clamped = Math.min(1, Math.max(0, progress))
  return Math.round(amount * (1 - (1 - clamped) ** 3))
}
