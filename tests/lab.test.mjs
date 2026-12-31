// The lab's safeguards, without running OpenCode.
import assert from "node:assert/strict"
import { mkdtempSync, readFileSync, rmSync, existsSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { test } from "node:test"
import { assertApart, isInside, profileEnv, sameVersion } from "../dev/lab/computers.mjs"
import { evidence } from "../dev/lab/evidence.mjs"
import { compareRealFolders, realFolders } from "../dev/lab/real-folders.mjs"

const root = resolve("/lab/a")
const home = resolve("/home/someone")
const real = [home, ...realFolders({}, home)]

test("a profile takes nothing that leads to the real one", () => {
  const env = profileEnv(root, { HOME: home, XDG_DATA_HOME: join(home, "data"), OPENCODE_CONFIG: join(home, "x.json"), OPENCODE_PASSWORD: "made-up", DBUS_SESSION_BUS_ADDRESS: "unix:path=/x", TERM: "xterm" })
  assert.doesNotThrow(() => assertApart(env, root, real))
  assert.equal(env.TERM, "xterm")
  for (const name of ["OPENCODE_CONFIG", "OPENCODE_PASSWORD", "DBUS_SESSION_BUS_ADDRESS"]) assert.equal(env[name], undefined)
})

test("a profile that leaves its folder is refused", () => {
  const env = profileEnv(root, {})
  assert.throws(() => assertApart({ ...env, XDG_DATA_HOME: resolve("/lab/ab") }, root, real), /outside the profile/)
  assert.throws(() => assertApart({ ...env, XDG_STATE_HOME: undefined }, root, real), /not set/)
  assert.throws(() => assertApart({ ...env, EXTRA: join(home, ".config") }, root, real), /real folder/)
})

test("a folder with a longer name is not inside", () => {
  assert.equal(isInside(root, join(root, "x")), true)
  assert.equal(isInside(root, root), true)
  assert.equal(isInside(root, `${root}b`), false)
  assert.equal(isInside(root, resolve("/lab")), false)
})

test("different versions are refused", () => {
  assert.equal(sameVersion({ A: "2.7.0", B: "2.7.0" }), "2.7.0")
  assert.throws(() => sameVersion({ A: "2.7.0", B: "2.6.9" }), /same OpenCode/)
  assert.throws(() => sameVersion({ A: "", B: "" }), /same OpenCode/)
})

test("only what the user's own OpenCode writes is let through", () => {
  const data = resolve("/data")
  const at = (path) => join(data, path)
  const before = { [at("opencode/opencode.db")]: "1", [at("opencode/snapshot/old")]: "1", [at("opencode/auth.json")]: "1" }
  const after = { [at("opencode/opencode.db")]: "2", [at("opencode/snapshot/old")]: "1", [at("opencode/snapshot/old/x")]: "1", [at("opencode/snapshot/new")]: "1", [at("opencode/snapshot/new/x")]: "1", [resolve("/config/opencode/opencode.json")]: "1" }
  const { changed, ignored } = compareRealFolders(before, after, data)
  assert.deepEqual(ignored, [`${at("opencode/opencode.db")} (modified)`, `${at("opencode/snapshot/old/x")} (added)`].sort())
  assert.deepEqual(changed, [`${at("opencode/auth.json")} (removed)`, `${at("opencode/snapshot/new")} (added)`, `${at("opencode/snapshot/new/x")} (added)`, `${resolve("/config/opencode/opencode.json")} (added)`].sort())
})

test("a difference is a verdict, and a run that did not finish leaves no evidence", (t) => {
  t.mock.method(console, "log", () => {})
  const folder = mkdtempSync(join(tmpdir(), "teams-evidence-"))
  t.after(() => rmSync(folder, { recursive: true }))
  const first = evidence("sample", folder)
  first.check("same", [1], [1])
  first.check("different", 404, 200)
  assert.equal(first.save({ opencode: "2.7.0" }), false)
  const saved = JSON.parse(readFileSync(first.file, "utf8"))
  assert.equal(saved.verdict, "no cumple")
  assert.deepEqual(saved.checks[1], { check: "different", expected: 404, observed: 200, ok: false })
  evidence("sample", folder)
  assert.equal(existsSync(first.file), false)
})

test("a verdict is partial only if all that fails is a limit", (t) => {
  t.mock.method(console, "log", () => {})
  const folder = mkdtempSync(join(tmpdir(), "teams-evidence-"))
  t.after(() => rmSync(folder, { recursive: true }))
  const verdict = (...checks) => {
    const report = evidence("sample", folder)
    for (const check of checks) report[check[0]]("something", 1, check[1])
    report.save({})
    return JSON.parse(readFileSync(report.file, "utf8")).verdict
  }
  assert.equal(verdict(["check", 1], ["limit", 1]), "cumple")
  assert.equal(verdict(["check", 1], ["limit", 2]), "cumple en parte")
  assert.equal(verdict(["check", 2], ["limit", 2]), "no cumple")
})
