// What the lab's plugin does by itself, with a made-up OpenCode in memory.
import assert from "node:assert/strict"
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import { createRelay } from "../dev/lab/plugin/relay.mjs"
import { markOf } from "../dev/lab/versions.mjs"

const PROJECT = "project-one"

/** The part of OpenCode's API the relay uses. Like the real one, it refuses an id it already has. */
function computer(name) {
  const sessions = new Map()
  const calls = []
  let count = 0
  const say = (id, text) => sessions.get(id).messages.push({ id: `msg_${name}${++count}`, type: "user", text, time: { created: count } })
  const copy = (value) => structuredClone(value)
  async function api(method, path, body) {
    calls.push(`${method} ${path}`)
    const url = new URL(path, "http://lab")
    if (path.startsWith("/api/session?")) {
      const wanted = url.searchParams.get("archived") === "true"
      const all = [...sessions.values()].map((each) => each.info).filter((info) => Boolean(info.time.archived) === wanted)
      const from = Number(url.searchParams.get("cursor") ?? 0)
      // Two at a time, so more than one page is needed.
      return { data: copy(all.slice(from, from + 2)), cursor: { next: from + 2 < all.length ? String(from + 2) : undefined } }
    }
    if (path === "/api/experimental/session/import") {
      if (sessions.has(body.info.id)) throw new Error("409")
      const { location, ...session } = copy(body)
      sessions.set(body.info.id, { ...session, info: { ...session.info, location, projectID: PROJECT, time: { created: ++count } } })
      if (computer.loses) sessions.get(body.info.id).messages.pop()
      return { data: copy(sessions.get(body.info.id).info) }
    }
    const [, id] = /\/session\/([^/]+)/.exec(path)
    const session = sessions.get(id)
    if (method === "PATCH") {
      const { archived, ...rest } = copy(body)
      Object.assign(session.info, rest)
      if (archived) session.info.time.archived = ++count
      return {}
    }
    return { data: copy(path.endsWith("/export") ? session : session.info) }
  }
  return {
    api, calls, sessions, say,
    create(id, metadata) {
      sessions.set(id, { info: { id, projectID: PROJECT, location: { directory: `/${name}` }, time: { created: ++count }, ...(metadata ? { metadata } : {}) }, messages: [] })
      return id
    },
    active: () => [...sessions.values()].filter((each) => !each.info.time.archived).map((each) => each.info.id),
  }
}

function lab(t) {
  const exchange = mkdtempSync(join(tmpdir(), "teams-relay-"))
  t.after(() => rmSync(exchange, { recursive: true }))
  const made = (name, project = PROJECT) => {
    const each = computer(name)
    const notes = []
    const open = (cut) => createRelay({ api: each.api, exchange, directory: `/${name}`, project, note: (what, facts) => notes.push({ what, ...facts }), cut })
    return {
      ...each, notes, relay: open(),
      /** OpenCode opened again: nothing is remembered but what is in its sessions and in the folder. */
      reopen: () => open().receive("load"),
      /** Does `work` with a relay that stops for good at `point`, as if the computer had gone off. */
      cutAt: (point, work) => new Promise((resolve, reject) => {
        const relay = open((at) => at === point && (resolve(), new Promise(() => {})))
        work(relay).then(() => reject(new Error(`It never got to ${point}`)), reject)
      }),
    }
  }
  return { exchange, made, files: () => readdirSync(exchange) }
}
const mark = (id) => ({ teams: { conversation: `conversation-of-${id}`, session: id } })
const texts = (computer, id) => computer.sessions.get(id).messages.map((message) => message.text)

test("a session without a mark is not even exported", async (t) => {
  const { made, files } = lab(t)
  const A = made("a")
  A.create("ses_private")
  A.create("ses_fork", mark("ses_other"))
  for (const id of ["ses_private", "ses_fork"]) {
    A.say(id, "Not for others")
    await A.relay.deliver(id)
  }
  assert.deepEqual(files(), [])
  assert.deepEqual(A.calls.filter((call) => call.includes("export")), [])
})

test("a conversation goes there and back, and each computer has one active version", async (t) => {
  const { made, files } = lab(t)
  const [A, B] = [made("a"), made("b")]
  A.create("ses_one", mark("ses_one"))
  A.say("ses_one", "17 days")
  await A.relay.deliver("ses_one")
  await A.relay.deliver("ses_one")
  assert.equal(files().length, 1, "nothing new, nothing to deliver")

  assert.equal(await B.relay.receive("load"), 1)
  const [inB] = B.active()
  assert.deepEqual(texts(B, inB), ["17 days"])
  assert.equal(B.sessions.get(inB).info.location.directory, "/b")
  B.say(inB, "21 days")
  await B.relay.deliver(inB)

  assert.equal(await A.relay.receive("load"), 1)
  const [backInA] = A.active()
  assert.deepEqual(A.active(), [backInA])
  assert.deepEqual(texts(A, backInA), ["17 days", "21 days"])
  assert.deepEqual(texts(A, "ses_one"), ["17 days"])
  assert.equal(markOf(A.sessions.get("ses_one").info), undefined)
  assert.equal(A.notes.at(-1).what, "checked")
})

test("opening again, or with what it sent itself, receives nothing", async (t) => {
  const { made } = lab(t)
  const [A, B] = [made("a"), made("b")]
  A.create("ses_one", mark("ses_one"))
  A.say("ses_one", "17 days")
  await A.relay.deliver("ses_one")
  assert.equal(await A.relay.receive("load"), 0)
  assert.deepEqual(await Promise.all([B.relay.receive("load"), B.relay.receive("terminal")]), [1, 0])
  assert.equal(B.sessions.size, 1)
})

test("a session with a pending undo waits, and leaves when it is settled", async (t) => {
  const { made, files } = lab(t)
  const A = made("a")
  A.create("ses_one", mark("ses_one"))
  A.say("ses_one", "17 days")
  A.sessions.get("ses_one").info.revert = { messageID: "msg_a2" }
  await A.relay.deliver("ses_one")
  assert.deepEqual(files(), [])
  assert.equal(A.notes.at(-1).what, "withheld")
  delete A.sessions.get("ses_one").info.revert
  await A.relay.deliver("ses_one")
  assert.equal(files().length, 1)
})

const conversations = (computer) => computer.active().map((id) => texts(computer, id).join(" · ")).sort()
const noted = (computer, what) => computer.notes.filter((note) => note.what === what).length

/** A conversation that is in both, with something new from B that A has not received. */
async function continued(t) {
  const { made, files, exchange } = lab(t)
  const [A, B] = [made("a"), made("b")]
  A.create("ses_one", mark("ses_one"))
  A.sessions.get("ses_one").info.title = "Returns"
  A.say("ses_one", "17 days")
  await A.relay.deliver("ses_one")
  await B.relay.receive("load")
  const [inB] = B.active()
  B.say(inB, "21 days")
  await B.relay.deliver(inB)
  return { A, B, inB, files, exchange }
}

for (const point of ["before renaming", "before marking"]) {
  test(`a delivery cut ${point} is finished when it opens again, and leaves one version`, async (t) => {
    const { made, files } = lab(t)
    const [A, B] = [made("a"), made("b")]
    A.create("ses_one", mark("ses_one"))
    A.say("ses_one", "17 days")
    await A.cutAt(point, (relay) => relay.deliver("ses_one"))
    assert.equal(noted(A, "delivered"), 0, "a cut is not a success")
    A.say("ses_one", "Written before it could finish")
    for (let i = 0; i < 2; i++) assert.equal(await A.reopen(), 0)
    assert.deepEqual(files().filter((name) => !name.endsWith(".json")), [])
    assert.equal(await B.relay.receive("load"), 1)
    assert.deepEqual(conversations(B), ["17 days · Written before it could finish"])
    assert.deepEqual([noted(A, "diverged"), noted(B, "diverged")], [0, 0])
  })
}

test("a delivery that was cut, and that the other computer went on with, is received", async (t) => {
  const { made } = lab(t)
  const [A, B] = [made("a"), made("b")]
  A.create("ses_one", mark("ses_one"))
  A.say("ses_one", "17 days")
  await A.cutAt("before marking", (relay) => relay.deliver("ses_one"))
  await B.relay.receive("load")
  B.say(B.active()[0], "21 days")
  await B.relay.deliver(B.active()[0])
  assert.equal(await A.reopen(), 1)
  assert.deepEqual(conversations(A), ["17 days · 21 days"])
})

for (const point of ["importing", "before archiving", "before settling"]) {
  test(`a reception cut ${point} is finished when it opens again, and leaves one version`, async (t) => {
    const { A } = await continued(t)
    await A.cutAt(point, (relay) => relay.receive("load"))
    assert.equal(noted(A, "received"), point === "before settling" ? 1 : 0, "it is only told once it is checked and the earlier one is archived")
    for (let i = 0; i < 2; i++) await A.reopen()
    assert.deepEqual(conversations(A), ["17 days · 21 days"])
    assert.deepEqual(texts(A, "ses_one"), ["17 days"])
    assert.equal(noted(A, "diverged"), 0)
    assert.equal(A.sessions.size, 2)
  })
}

test("half a copy that a cut left is archived, and received again", async (t) => {
  const { A } = await continued(t)
  computer.loses = true
  t.after(() => delete computer.loses)
  await A.cutAt("before archiving", (relay) => relay.receive("load")).catch(() => {}) // it sees by itself that it is not complete
  await A.cutAt("importing", (relay) => relay.receive("load"))
  delete computer.loses
  assert.equal(await A.reopen(), 1)
  assert.deepEqual(conversations(A), ["17 days · 21 days"])
  assert.equal([...A.sessions.values()].filter((each) => each.info.title === "Returns (incomplete copy)" && each.info.time.archived).length, 2)
})

test("a copy that a cut left is finished even if a newer version has come since", async (t) => {
  const { A, B, inB } = await continued(t)
  await A.cutAt("before archiving", (relay) => relay.receive("load"))
  B.say(inB, "Not 21: 30 days")
  await B.relay.deliver(inB)
  await A.reopen()
  assert.deepEqual(conversations(A), ["17 days · 21 days · Not 21: 30 days"])
  assert.equal(noted(A, "diverged"), 0)
})

test("if both moved on, both stay active and whole in each computer, and it is told once", async (t) => {
  const { A, B, inB } = await continued(t)
  A.say("ses_one", "14 days")
  for (let i = 0; i < 3; i++) assert.equal(await A.reopen(), 0)
  assert.deepEqual(conversations(A), ["17 days · 14 days", "17 days · 21 days"])
  assert.deepEqual(A.active().map((id) => A.sessions.get(id).info.title), ["Returns", "Returns (other version)"])
  assert.equal(noted(A, "diverged"), 1)
  for (let i = 0; i < 3; i++) await B.reopen()
  assert.deepEqual(conversations(B), ["17 days · 14 days", "17 days · 21 days"])
  assert.deepEqual(B.active().map((id) => B.sessions.get(id).info.title), ["Returns", "Returns (other version)"])
  assert.equal(noted(B, "diverged"), 1)

  // From there each one goes on by itself, and keeps the title it has in each computer.
  B.say(inB, "Said in B's")
  await B.relay.deliver(inB)
  assert.equal(await A.reopen(), 1)
  assert.deepEqual(conversations(A), ["17 days · 14 days", "17 days · 21 days · Said in B's"])
  assert.deepEqual(A.active().map((id) => A.sessions.get(id).info.title), ["Returns", "Returns (other version)"])
  const other = A.active()[1]
  A.say(other, "Said in A")
  await A.relay.deliver(other)
  assert.equal(await B.reopen(), 1)
  assert.deepEqual(conversations(B), ["17 days · 14 days", "17 days · 21 days · Said in B's · Said in A"])
  assert.deepEqual(B.active().map((id) => B.sessions.get(id).info.title).sort(), ["Returns", "Returns (other version)"])
  assert.deepEqual([noted(A, "diverged"), noted(B, "diverged")], [1, 1])
})

for (const point of ["importing", "before settling"]) {
  test(`both moved on and the reception is cut ${point}: no more copies, and none is archived`, async (t) => {
    const { A } = await continued(t)
    A.say("ses_one", "14 days")
    await A.cutAt(point, (relay) => relay.receive("load"))
    for (let i = 0; i < 2; i++) await A.reopen()
    assert.deepEqual(conversations(A), ["17 days · 14 days", "17 days · 21 days"])
    assert.ok(noted(A, "diverged") >= 1, "better told twice than never")
    assert.equal(A.sessions.size, 2)
  })
}

test("the earlier version is not archived if something was written in it after a cut", async (t) => {
  const { A } = await continued(t)
  await A.cutAt("before archiving", (relay) => relay.receive("load"))
  A.say("ses_one", "14 days")
  for (let i = 0; i < 2; i++) await A.reopen()
  assert.deepEqual(conversations(A), ["17 days · 14 days", "17 days · 21 days"])
  assert.deepEqual(A.active().map((id) => A.sessions.get(id).info.title), ["Returns", "Returns (other version)"])
  assert.equal(noted(A, "diverged"), 1)
})

test("a copy that is not complete never takes the place of the earlier version", async (t) => {
  const { made } = lab(t)
  const [A, B] = [made("a"), made("b")]
  A.create("ses_one", mark("ses_one"))
  A.say("ses_one", "17 days")
  await A.relay.deliver("ses_one")
  await B.relay.receive("load")
  const [inB] = B.active()
  B.say(inB, "21 days")
  await B.relay.deliver(inB)
  computer.loses = true
  t.after(() => delete computer.loses)
  assert.equal(await A.relay.receive("load"), 0)
  assert.deepEqual(A.active(), ["ses_one"])
  assert.equal(A.sessions.size, 2)
  assert.equal(A.notes.find((each) => each.what === "not received").why, "incomplete copy")
})

test("what is of another project stays in the exchange folder", async (t) => {
  const { made } = lab(t)
  const [A, B] = [made("a"), made("b", "project-two")]
  A.create("ses_one", mark("ses_one"))
  A.say("ses_one", "17 days")
  await A.relay.deliver("ses_one")
  assert.equal(await B.relay.receive("load"), 0)
  assert.equal(B.sessions.size, 0)
})

test("one that fails is noted, and the next one still works", async (t) => {
  const { made, files, exchange } = lab(t)
  const A = made("a")
  await A.relay.deliver("ses_missing")
  assert.equal(A.notes.at(-1).what, "failed")
  A.create("ses_one", { other: 1, ...mark("ses_one") })
  A.say("ses_one", "17 days")
  await A.relay.deliver("ses_one")
  assert.match(files().join(), /^[0-9a-f-]{36}\.json$/)
  assert.equal("teams" in JSON.parse(readFileSync(join(exchange, files()[0]), "utf8")).session.info.metadata, false)
})
