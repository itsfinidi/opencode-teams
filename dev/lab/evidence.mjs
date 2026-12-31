// What a check saw. It is written to a private folder that is never committed, and only with
// made-up data. The verdict's words are the ones the maintainer's notes use.
import { mkdirSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { isDeepStrictEqual } from "node:util"

const FOLDER = fileURLToPath(new URL("../../notas.local/evidencias/", import.meta.url))

/**
 * Starts the evidence of `name` and removes the one of an earlier run, so a run that could not
 * finish leaves none.
 */
export function evidence(name, folder = FOLDER) {
  const file = join(folder, `${name}.json`)
  rmSync(file, { force: true })
  const checks = []
  const note = (what, expected, observed, limit) => {
    const ok = isDeepStrictEqual(observed, expected)
    checks.push({ check: what, expected, observed, ok, ...(limit ? { limit } : {}) })
    console.log(`${ok ? "ok  " : limit ? "LIMIT" : "FAIL"} ${what}${ok ? "" : `: expected ${JSON.stringify(expected)}, there was ${JSON.stringify(observed)}`}`)
    return ok
  }
  return {
    file,
    /** Notes what was expected and what was seen. A difference is a result, not an error. */
    check: (what, expected, observed) => note(what, expected, observed, false),
    /** Like check(), for something the handover can do without: a difference makes the verdict partial. */
    limit: (what, expected, observed) => note(what, expected, observed, true),
    /** Writes the file. Call it once everything has been seen and the computers are gone. */
    save(facts) {
      if (!checks.length) throw new Error("Nothing was checked")
      const met = checks.every((each) => each.ok)
      const partly = checks.every((each) => each.ok || each.limit)
      mkdirSync(folder, { recursive: true })
      writeFileSync(file, `${JSON.stringify({ test: name, date: new Date().toISOString(), ...facts, checks, verdict: met ? "cumple" : partly ? "cumple en parte" : "no cumple" }, null, 2)}\n`)
      console.log(`\nverdict: ${met ? "met" : partly ? "partly met" : "not met"} (${checks.filter((each) => each.ok).length} of ${checks.length})`)
      return met
    },
  }
}
