import assert from "node:assert/strict"
import test from "node:test"
import {
  COURTROOM_BEAT_MS,
  fineAtProgress,
  withCourtroomBeat,
} from "./theatre.ts"

test("a fast verdict stays behind ALL RISE for the full minimum beat", async (context) => {
  context.mock.timers.enable({ apis: ["setTimeout"] })
  let revealed = false
  const pending = withCourtroomBeat(Promise.resolve("GUILTY")).then(
    (verdict) => {
      revealed = true
      return verdict
    }
  )
  context.mock.timers.tick(COURTROOM_BEAT_MS - 1)
  await Promise.resolve()
  assert.equal(revealed, false)
  context.mock.timers.tick(1)
  assert.equal(await pending, "GUILTY")
})

test("a slow judge is not replaced by an early reveal", async (context) => {
  context.mock.timers.enable({ apis: ["setTimeout"] })
  let release
  const judge = new Promise((resolve) => {
    release = resolve
  })
  let revealed = false
  const pending = withCourtroomBeat(judge).then((verdict) => {
    revealed = true
    return verdict
  })
  context.mock.timers.tick(COURTROOM_BEAT_MS + 100)
  await Promise.resolve()
  assert.equal(revealed, false)
  release("CASE DISMISSED")
  assert.equal(await pending, "CASE DISMISSED")
})

test("judge errors remain errors, not theatrical convictions", async (context) => {
  context.mock.timers.enable({ apis: ["setTimeout"] })
  await assert.rejects(
    withCourtroomBeat(Promise.reject(new Error("court unavailable"))),
    /court unavailable/
  )
})

test("fine counter starts at zero, increases, and ends at the exact fine", () => {
  const values = [0, 0.1, 0.5, 0.9, 1].map((progress) =>
    fineAtProgress(12345, progress)
  )
  assert.equal(values[0], 0)
  assert.equal(values.at(-1), 12345)
  assert.deepEqual(
    values,
    [...values].sort((a, b) => a - b)
  )
  assert.equal(fineAtProgress(0, 0.5), 0)
  assert.equal(fineAtProgress(10, 2), 10)
})
