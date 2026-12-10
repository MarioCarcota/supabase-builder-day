export const COURTROOM_BEAT_MS = 1800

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
