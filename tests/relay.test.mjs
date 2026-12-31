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
    return { ...each, notes, relay: createRelay({ api: each.api, exchange, directory: `/${name}`, project, note: (what, facts) => notes.push({ what, ...facts }) }) }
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

test("a session that moved on here is left alone", async (t) => {
  const { made } = lab(t)
  const [A, B] = [made("a"), made("b")]
  A.create("ses_one", mark("ses_one"))
  A.say("ses_one", "17 days")
  await A.relay.deliver("ses_one")
  await B.relay.receive("load")
  const [inB] = B.active()
  B.say(inB, "21 days")
  await B.relay.deliver(inB)
  A.say("ses_one", "30 days")
  assert.equal(await A.relay.receive("load"), 0)
  assert.deepEqual(A.active(), ["ses_one"])
  assert.equal(A.notes.find((each) => each.what === "not received").why, "both moved on")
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
