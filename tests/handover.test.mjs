// What the relay does by itself over each destination, with a made-up OpenCode in memory.
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { createHash, randomUUID } from "node:crypto"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { test } from "node:test"
import { folder } from "../src/destinations/folder.mjs"
import { git } from "../src/destinations/git.mjs"
import { createRelay } from "../src/relay.mjs"
import { markOf } from "../src/versions.mjs"

Object.assign(process.env, { GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null" })
const PROJECT = "project-one"

/** The part of OpenCode's API the relay uses. Like the real one, it refuses an id it already has and a session that is not complete. */
function computer(name) {
  const sessions = new Map()
  const calls = []
  let count = 0
  const copy = (value) => structuredClone(value)
  /** `before` is told of each request, to change something just then. */
  const has = { loses: false, before: () => {} }
  async function api(method, path, body) {
    has.before(path)
    calls.push(`${method} ${path}`)
    const url = new URL(path, "http://lab")
    if (path.startsWith("/api/session?")) {
      const wanted = url.searchParams.get("archived") === "true"
      const all = [...sessions.values()].map((each) => each.info).filter((info) => Boolean(info.time.archived) === wanted)
      const from = Number(url.searchParams.get("cursor") ?? 0)
      // Two at a time, so more than one page is needed. The last one is empty and has a cursor too.
      return { data: copy(all.slice(from, from + 2)), cursor: { next: String(from + 2) } }
    }
    if (path === "/api/experimental/session/import") {
      const { location, ...session } = copy(body)
      for (const field of ["id", "projectID", "cost", "tokens", "time", "location"]) if (!(field in session.info)) throw new Error(`400 ${field}`)
      if (sessions.has(session.info.id) || session.messages.some(({ id }) => [...sessions.values()].some((each) => each.messages.some((message) => message.id === id)))) throw new Error("409")
      sessions.set(session.info.id, { ...session, info: { ...session.info, location, projectID: PROJECT } })
      if (has.loses) sessions.get(session.info.id).messages.pop()
      return { data: copy(sessions.get(session.info.id).info) }
    }
    const [, id] = /\/session\/([^/]+)/.exec(path)
    const session = sessions.get(id)
    if (!session) throw new Error("404")
    if (method === "PATCH") {
      const { archived, ...rest } = copy(body)
      Object.assign(session.info, rest)
      if (archived) session.info.time.archived = ++count
      return {}
    }
    return { data: copy(path.endsWith("/export") ? session : session.info) }
  }
  return {
    api, calls, sessions, has,
    say: (id, text) => sessions.get(id).messages.push({ id: `msg_${name}${++count}`, type: "user", text, time: { created: count } }),
    create(id, metadata, more) {
      sessions.set(id, { info: { id, projectID: PROJECT, title: "Returns", cost: 0, tokens: {}, location: { directory: `/${name}` }, time: { created: ++count, updated: count }, ...(metadata ? { metadata } : {}), ...more }, messages: [] })
      return id
    },
    active: () => [...sessions.values()].filter((each) => !each.info.time.archived).map((each) => each.info.id),
  }
}

function put(file, content) {
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, content)
}

/** Where things are stored: how to start a place, to open it in a computer and to change a file in it behind Teams. */
const places = {
  folder: (root) => ({
    open: () => folder(root),
    start: () => mkdirSync(root),
    change(name, content) {
      if (content === undefined) rmSync(join(root, name))
      else put(join(root, name), content)
    },
  }),
  git: (root) => {
    const run = (...args) => execFileSync("git", ["-c", "user.name=Eve", "-c", "user.email=eve@example.com", ...args], { stdio: ["ignore", "pipe", "pipe"] })
    return {
      open: (local) => git(root, local),
      start: () => run("init", "-q", "--bare", "--initial-branch=main", root),
      change(name, content) {
        const work = `${root}-${randomUUID()}`
        run("clone", "-q", root, work)
        if (content === undefined) rmSync(join(work, name))
        else put(join(work, name), content)
        run("-C", work, "add", "-A")
        run("-C", work, "commit", "-q", "-m", "Change")
        run("-C", work, "push", "-q", "origin", "HEAD:main")
      },
    }
  },
}

async function lab(t, what) {
  const root = mkdtempSync(join(tmpdir(), "teams-relay-"))
  t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }))
  let count = 0
  async function space(kind = "personal") {
    const path = join(root, `space-${++count}`)
    const place = places[what](path)
    place.start()
    const open = (local) => place.open(join(root, local))
    const mine = open(`start-${count}`)
    const { space: id } = await mine.create(kind)
    const number = count
    return { id, number, open, change: place.change, async names(prefix = "conversations/") {
      await mine.refresh()
      return mine.list(prefix)
    }, async read(name) {
      await mine.refresh()
      return JSON.parse(await mine.read(name))
    } }
  }
  const main = await space()
  /** A computer with these spaces. `down` has the ones it cannot reach, and `asked` what it asked of each; `on.asking` is told before. */
  function made(name, { person = "Ada", project = PROJECT, spaces = [main] } = {}) {
    const each = computer(name)
    const notes = []
    const down = new Set()
    const asked = []
    const on = { asking: () => {} }
    const reached = (one) => {
      const destination = one.open(`${name}-${one.number}`)
      return Object.fromEntries(Object.entries(destination).map(([work, doing]) => [work, async (...rest) => {
        asked.push({ one, work, name: rest[0] })
        on.asking(work, ...rest)
        if (down.has(one)) throw Object.assign(new Error("No connection"), { code: "offline" })
        return doing(...rest)
      }]))
    }
    const open = (cut) => createRelay({ api: each.api, destinations: spaces.map(reached), person, device: name, opencode: "2.7.0", directory: `/${name}`, project, note: (what, facts) => notes.push({ what, ...facts }), cut })
    return {
      ...each, notes, down, asked, on, relay: open(),
      /** A relay that does `work` at `point` and goes on. */
      meanwhile: (point, work) => open((at) => at === point && work()),
      /** OpenCode opened again: nothing is remembered but what is in its sessions and in the spaces. */
      reopen: () => open().receive("load"),
      /** Does `work` with a relay that stops for good at `point`, as if the computer had gone off. */
      cutAt: (point, work) => new Promise((resolve, reject) => {
        const relay = open((at) => at === point && (resolve(), new Promise(() => {})))
        work(relay).then(() => reject(new Error(`It never got to ${point}`)), reject)
      }),
    }
  }
  return { main, space, made, versions: async (from = main) => (await from.names()).filter((name) => name.includes("/versions/")) }
}

const mark = (id, { id: space }, conversation = randomUUID()) => ({ teams: { space, conversation, session: id } })
const texts = (computer, id) => computer.sessions.get(id).messages.map((message) => message.text)
const conversations = (computer) => computer.active().map((id) => texts(computer, id).join(" · ")).sort()
const titles = (computer) => computer.active().map((id) => computer.sessions.get(id).info.title).sort()
const noted = (computer, what) => computer.notes.filter((note) => note.what === what).length
const markIn = (computer, id) => markOf(computer.sessions.get(id).info)
const withText = (computer, text) => computer.active().find((id) => texts(computer, id).includes(text))

for (const what of Object.keys(places)) {
  const check = (name, body) => test(`${what}: ${name}`, async (t) => body(await lab(t, what), t))

  /** A conversation that is in both, with something new from B that A has not received. */
  async function continued({ made, main }, options) {
    const [A, B] = [made("a", options), made("b", options)]
    A.create("ses_one", mark("ses_one", main))
    A.say("ses_one", "17 days")
    await A.relay.deliver("ses_one")
    await B.relay.receive("load")
    const [inB] = B.active()
    B.say(inB, "21 days")
    await B.relay.deliver(inB)
    return { A, B, inB }
  }

  check("a session without a mark is not even exported", async ({ made, main, versions }) => {
    const A = made("a")
    A.create("ses_private")
    A.create("ses_fork", mark("ses_other", main))
    A.create("ses_stopped", { teams: { ...mark("ses_stopped", main).teams, stopped: true } })
    for (const id of ["ses_private", "ses_fork", "ses_stopped"]) {
      A.say(id, "Not for others")
      await A.relay.deliver(id)
    }
    await A.reopen()
    assert.deepEqual(await versions(), [])
    assert.deepEqual(A.calls.filter((call) => call.includes("export")), [])
  })

  check("a conversation goes there and back, and each computer has one active version", async ({ made, main, versions }) => {
    const [A, B] = [made("a"), made("b")]
    A.create("ses_one", { ...mark("ses_one", main), other: 1 })
    A.say("ses_one", "17 days")
    await Promise.all([A.relay.deliver("ses_one"), A.relay.deliver("ses_one")])
    await A.relay.deliver("ses_one")
    assert.equal((await versions()).length, 1, "nothing new, nothing to deliver")

    assert.equal(await B.relay.receive("load"), 1)
    const [inB] = B.active()
    assert.deepEqual(texts(B, inB), ["17 days"])
    const { location, projectID, title, metadata } = B.sessions.get(inB).info
    assert.deepEqual([location, projectID, title, metadata.other], [{ directory: "/b" }, PROJECT, "Returns", 1])
    B.say(inB, "21 days")
    await B.relay.deliver(inB)

    assert.equal(await A.relay.receive("load"), 1)
    const [backInA] = A.active()
    assert.deepEqual(conversations(A), ["17 days · 21 days"])
    assert.deepEqual(texts(A, "ses_one"), ["17 days"])
    assert.equal(markIn(A, "ses_one"), undefined)
    assert.deepEqual(Object.keys(markIn(A, backInA)).sort(), ["conversation", "fingerprint", "local", "session", "space", "version"])
    assert.equal(A.notes.at(-1).what, "checked")
    const second = await main.read((await versions()).find((name) => name.includes(markIn(A, backInA).version)))
    assert.deepEqual([second.author, second.keeps, second.adds.length], [{ person: "Ada", device: "b" }, 1, 1])
  })

  check("opening again, or with what it sent itself, receives nothing", async ({ made, main }) => {
    const [A, B] = [made("a"), made("b")]
    A.create("ses_one", mark("ses_one", main))
    A.say("ses_one", "17 days")
    await A.relay.deliver("ses_one")
    assert.equal(await A.relay.receive("load"), 0)
    assert.deepEqual(await Promise.all([B.relay.receive("load"), B.relay.receive("terminal")]), [1, 0])
    assert.equal(noted(B, "failed"), 0)
    assert.equal(B.sessions.size, 1)
  })

  check("a session with a pending undo waits, and leaves when it is settled", async ({ made, main, versions }) => {
    const A = made("a")
    A.create("ses_one", mark("ses_one", main), { revert: { messageID: "msg_a2" } })
    A.say("ses_one", "17 days")
    await A.relay.deliver("ses_one")
    assert.deepEqual(await versions(), [])
    assert.equal(A.notes.at(-1).what, "withheld")
    delete A.sessions.get("ses_one").info.revert
    await A.relay.deliver("ses_one")
    assert.equal((await versions()).length, 1)
  })

  for (const point of ["before publishing", "before marking"]) {
    check(`a delivery cut ${point} is finished when it opens again, and leaves one version`, async ({ made, main, versions }) => {
      const [A, B] = [made("a"), made("b")]
      A.create("ses_one", mark("ses_one", main))
      A.say("ses_one", "17 days")
      await A.cutAt(point, (relay) => relay.deliver("ses_one"))
      assert.equal(noted(A, "delivered"), 0, "a cut is not a success")
      assert.ok(markIn(A, "ses_one").pending)
      A.say("ses_one", "Written before it could finish")
      for (let i = 0; i < 2; i++) assert.equal(await A.reopen(), 0)
      assert.equal(markIn(A, "ses_one").pending, undefined)
      assert.equal(noted(A, "delivered"), (await versions()).length, "each one is told once")
      assert.equal((await versions()).length, point === "before marking" ? 2 : 1)
      assert.equal(await B.relay.receive("load"), 1)
      assert.deepEqual(conversations(B), ["17 days · Written before it could finish"])
      assert.deepEqual([noted(A, "diverged"), noted(B, "diverged"), A.sessions.size], [0, 0, 1])
    })
  }

  check("a delivery that was cut, and that the other computer went on with, is received", async ({ made, main }) => {
    const [A, B] = [made("a"), made("b")]
    A.create("ses_one", mark("ses_one", main))
    A.say("ses_one", "17 days")
    await A.cutAt("before marking", (relay) => relay.deliver("ses_one"))
    await B.relay.receive("load")
    B.say(B.active()[0], "21 days")
    await B.relay.deliver(B.active()[0])
    assert.equal(await A.reopen(), 1)
    assert.deepEqual(conversations(A), ["17 days · 21 days"])
  })

  for (const point of ["importing", "before archiving", "before settling"]) {
    check(`a reception cut ${point} is finished when it opens again, and leaves one version`, async (place) => {
      const { A } = await continued(place)
      await A.cutAt(point, (relay) => relay.receive("load"))
      assert.equal(noted(A, "received"), point === "before settling" ? 1 : 0, "it is only told once it is checked and the earlier one is archived")
      if (point !== "importing") A.down.add(place.main) // What is left to do needs no connection.
      for (let i = 0; i < 2; i++) await A.reopen()
      assert.deepEqual(conversations(A), ["17 days · 21 days"])
      assert.deepEqual(texts(A, "ses_one"), ["17 days"])
      assert.deepEqual([noted(A, "diverged"), A.sessions.size], [0, 2])
      assert.equal(markIn(A, A.active()[0]).arriving, undefined)
    })
  }

  check("half a copy that a cut left is archived, and received again", async (place) => {
    const { A } = await continued(place)
    A.has.loses = true
    await A.cutAt("before archiving", (relay) => relay.receive("load"))
    A.has.loses = false
    assert.equal(await A.reopen(), 1)
    assert.deepEqual(conversations(A), ["17 days · 21 days"])
    const half = [...A.sessions.values()].filter((each) => each.info.title === "Returns (incomplete copy)" && each.info.time.archived)
    assert.deepEqual(half.map((each) => markOf(each.info)), [undefined])
  })

  check("a copy that is not complete never takes the place of the earlier version", async (place) => {
    const { A } = await continued(place)
    A.has.loses = true
    assert.equal(await A.relay.receive("load"), 0)
    assert.deepEqual(A.active(), ["ses_one"])
    assert.equal(A.notes.find((each) => each.what === "not received").why, "incomplete copy")
  })

  check("a copy that a cut left is finished even if a newer version has come since", async (place) => {
    const { A, B, inB } = await continued(place)
    await A.cutAt("before archiving", (relay) => relay.receive("load"))
    B.say(inB, "Not 21: 30 days")
    await B.relay.deliver(inB)
    await A.reopen()
    assert.deepEqual(conversations(A), ["17 days · 21 days · Not 21: 30 days"])
    assert.equal(noted(A, "diverged"), 0)
  })

  check("a copy that a cut left is finished if the one it replaces was deleted", async (place) => {
    const { A } = await continued(place)
    await A.cutAt("before archiving", (relay) => relay.receive("load"))
    A.sessions.delete("ses_one")
    await A.reopen()
    assert.deepEqual(conversations(A), ["17 days · 21 days"])
    assert.equal(markIn(A, A.active()[0]).arriving, undefined)
  })

  check("if both moved on, both stay active and whole in each computer, and it is told once", async (place) => {
    const { A, B, inB } = await continued(place)
    A.say("ses_one", "14 days")
    for (let i = 0; i < 3; i++) assert.equal(await A.reopen(), 0)
    assert.deepEqual(conversations(A), ["17 days · 14 days", "17 days · 21 days"])
    assert.deepEqual(titles(A), ["Returns", "Returns (b)"])
    assert.equal(noted(A, "diverged"), 1)
    for (let i = 0; i < 3; i++) await B.reopen()
    assert.deepEqual(conversations(B), ["17 days · 14 days", "17 days · 21 days"])
    assert.deepEqual(titles(B), ["Returns", "Returns (a)"])
    assert.equal(noted(B, "diverged"), 1)

    // From there each one goes on by itself, and keeps the title it has in each computer.
    B.say(inB, "Said in B's")
    await B.relay.deliver(inB)
    assert.equal(await A.reopen(), 1)
    const other = withText(A, "Said in B's")
    assert.equal(A.sessions.get(other).info.title, "Returns (b)")
    A.say(other, "Said in A")
    await A.relay.deliver(other)
    assert.equal(await B.reopen(), 1)
    assert.deepEqual(conversations(B), ["17 days · 14 days", "17 days · 21 days · Said in B's · Said in A"])
    assert.deepEqual(titles(B), ["Returns", "Returns (a)"])
    assert.equal(B.sessions.get(withText(B, "Said in A")).info.title, "Returns")
    assert.deepEqual([noted(A, "diverged"), noted(B, "diverged")], [1, 1])
  })

  for (const point of ["importing", "before settling"]) {
    check(`both moved on and the reception is cut ${point}: no more copies, and none is archived`, async (place) => {
      const { A } = await continued(place)
      A.say("ses_one", "14 days")
      await A.cutAt(point, (relay) => relay.receive("load"))
      for (let i = 0; i < 2; i++) await A.reopen()
      assert.deepEqual(conversations(A), ["17 days · 14 days", "17 days · 21 days"])
      assert.deepEqual(titles(A), ["Returns", "Returns (b)"])
      assert.ok(noted(A, "diverged") >= 1, "better told twice than never")
      assert.equal(A.sessions.size, 2)
    })
  }

  check("the earlier version is not archived if something was written in it after a cut", async (place) => {
    const { A } = await continued(place)
    await A.cutAt("before archiving", (relay) => relay.receive("load"))
    A.say("ses_one", "14 days")
    for (let i = 0; i < 2; i++) await A.reopen()
    assert.deepEqual(conversations(A), ["17 days · 14 days", "17 days · 21 days"])
    assert.deepEqual(titles(A), ["Returns", "Returns (b)"])
    assert.equal(noted(A, "diverged"), 1)
  })

  check("what is of another project is not received", async ({ made, main }) => {
    const [A, B] = [made("a"), made("b", { project: "project-two" })]
    A.create("ses_one", mark("ses_one", main))
    A.say("ses_one", "17 days")
    await A.relay.deliver("ses_one")
    assert.equal(await B.relay.receive("load"), 0)
    assert.equal(B.sessions.size, 0)
  })

  check("one that fails is noted, and the next one still works", async ({ made, main, versions }) => {
    const A = made("a")
    await A.relay.deliver("ses_missing")
    assert.equal(A.notes.at(-1).what, "failed")
    A.create("ses_one", mark("ses_one", main))
    A.say("ses_one", "17 days")
    await A.relay.deliver("ses_one")
    assert.equal((await versions()).length, 1)
  })

  check("permissions are the ones of this computer", async (place) => {
    const { A, B, inB } = await continued(place)
    const rule = (effect) => [{ action: "shell", resource: "*", effect }]
    assert.equal("permissions" in B.sessions.get(inB).info, false)
    A.sessions.get("ses_one").info.permissions = rule("deny")
    B.sessions.get(inB).info.permissions = rule("allow")
    B.say(inB, "More")
    await B.relay.deliver(inB)
    await A.relay.receive("load")
    assert.deepEqual(A.sessions.get(A.active()[0]).info.permissions, rule("deny"))
  })

  // What is new over the lab.

  check("two people go on from the same version, and a third one gets both, each with its author", async ({ made, space, versions }) => {
    const shared = await space("shared")
    const options = (person) => ({ person, spaces: [shared] })
    const [A, B, C] = [made("a", options("Ada")), made("b", options("Bea")), made("c", options("Cleo"))]
    A.create("ses_one", mark("ses_one", shared))
    A.say("ses_one", "An analysis")
    await A.relay.deliver("ses_one")
    for (const each of [B, C]) await each.relay.receive("load")
    for (const [each, text] of [[A, "The design"], [B, "The database"]]) {
      const [id] = each.active()
      each.say(id, text)
      await each.relay.deliver(id)
    }
    assert.equal((await versions(shared)).length, 3)
    for (let i = 0; i < 2; i++) await C.reopen()
    assert.deepEqual(conversations(C), ["An analysis · The database", "An analysis · The design"])
    const [first, second] = [["Ada", "The design"], ["Bea", "The database"]].map(([person, text]) => ({ person, ...C.sessions.get(withText(C, text)).info }))
    // The one that takes the place of the session it had keeps its title; the other one says whose it is.
    const aside = [first, second].filter((each) => each.title !== "Returns")
    assert.deepEqual(aside.map((each) => each.title), [`Returns (${aside[0].person})`])
    const lowest = [first, second].sort((one, other) => (one.metadata.teams.version < other.metadata.teams.version ? -1 : 1))[0]
    assert.equal(lowest.title, "Returns", "the same one in every computer")
    assert.deepEqual([C.sessions.size, noted(C, "diverged")], [3, 1])
  })

  check("between two continuations, the one of the same person takes the place of the session", async ({ made, space }) => {
    const shared = await space("shared")
    const [A, B] = [made("a", { person: "Ada", spaces: [shared] }), made("b", { person: "Bea", spaces: [shared] })]
    const others = ["c", "d", "e", "f"].map((name) => made(name, { person: name, spaces: [shared] }))
    A.create("ses_one", mark("ses_one", shared))
    A.say("ses_one", "An analysis")
    await A.relay.deliver("ses_one")
    const B2 = made("b2", { person: "Bea", spaces: [shared] })
    for (const each of [B, B2, ...others]) await each.relay.receive("load")
    for (const each of [...others, B]) {
      each.say(each.active()[0], `Said in ${each.notes.length && each.sessions.values().next().value.info.location.directory}`)
      await each.relay.deliver(each.active()[0])
    }
    await B2.reopen()
    assert.equal(B2.sessions.get(withText(B2, "Said in /b")).info.title, "Returns")
    assert.deepEqual(titles(B2), ["Returns", "Returns (c)", "Returns (d)", "Returns (e)", "Returns (f)"])
  })

  check("names do not pile up in a title, and a title somebody changes travels", async (place) => {
    const { A, B, inB } = await continued(place)
    A.say("ses_one", "14 days")
    await A.reopen()
    await B.reopen()
    for (let i = 0; i < 3; i++) {
      for (const each of [A, B]) {
        const id = withText(each, "21 days")
        each.say(id, `Round ${i}`)
        await each.relay.deliver(id)
        await (each === A ? B : A).reopen()
      }
    }
    assert.deepEqual([titles(A), titles(B)], [["Returns", "Returns (b)"], ["Returns", "Returns (a)"]])
    const mine = withText(A, "21 days")
    A.sessions.get(mine).info.title = "Refunds"
    await A.relay.deliver(mine)
    assert.equal(noted(A, "delivered"), 5, "a title alone is not delivered")
    A.say(mine, "With another title")
    await A.relay.deliver(mine)
    await B.reopen()
    assert.equal(B.sessions.get(withText(B, "21 days")).info.title, "Refunds")
  })

  check("the name somebody gives cannot break a title", async ({ made, space }) => {
    const shared = await space("shared")
    const [A, B] = [made("a", { spaces: [shared] }), made("b", { person: `Eve\n\u202E\u0007${"x".repeat(500)}`, spaces: [shared] })]
    A.create("ses_one", mark("ses_one", shared))
    A.say("ses_one", "17 days")
    await A.relay.deliver("ses_one")
    await B.relay.receive("load")
    B.say(B.active()[0], "21 days")
    await B.relay.deliver(B.active()[0])
    A.say("ses_one", "14 days")
    await A.reopen()
    assert.match(titles(A)[1], /^Returns \(Eve x{1,40}\)$/)
  })

  check("what is stopped is not delivered, nor is what goes on from it received", async (place) => {
    const { A, B, inB } = await continued(place)
    A.sessions.get("ses_one").info.metadata.teams.stopped = true
    A.say("ses_one", "Only here")
    assert.equal(await A.reopen(), 0)
    assert.deepEqual(conversations(A), ["17 days · Only here"])
    assert.equal(noted(A, "delivered"), 1)
    delete A.sessions.get("ses_one").info.metadata.teams.stopped
    await A.reopen()
    assert.deepEqual(conversations(A), ["17 days · 21 days", "17 days · Only here"])

    // With one of the two stopped, the other one goes on.
    A.sessions.get("ses_one").info.metadata.teams.stopped = true
    B.say(inB, "Still")
    await B.relay.deliver(inB)
    assert.equal(await A.reopen(), 1)
    assert.deepEqual(conversations(A), ["17 days · 21 days · Still", "17 days · Only here"])
  })

  check("one archived by hand does not come back until there is something newer, and is not archived in the other", async (place) => {
    const { A, B, inB } = await continued(place)
    await A.reopen()
    const [id] = A.active()
    A.say(id, "And then archived")
    A.sessions.get(id).info.time.archived = 99
    for (let i = 0; i < 2; i++) assert.equal(await A.reopen(), 0)
    assert.deepEqual(A.active(), [])
    assert.ok(markIn(A, id))
    assert.equal(await B.reopen(), 1)
    assert.deepEqual(conversations(B), ["17 days · 21 days · And then archived"])
    const [now] = B.active()
    assert.notEqual(now, inB)
    B.say(now, "Something newer")
    await B.relay.deliver(now)
    assert.equal(await A.reopen(), 1)
    assert.deepEqual(conversations(A), ["17 days · 21 days · And then archived · Something newer"])
  })

  for (const [how, damage] of [
    ["has a message that is missing", (names) => [names.find((name) => name.includes("/messages/")), undefined]],
    ["has a message that was altered", (names) => [names.find((name) => name.includes("/messages/")), "{}"]],
  ]) {
    check(`a conversation that ${how} stops, and the others go on`, async (place) => {
      const { A, B } = await continued(place)
      const { conversation } = markIn(A, "ses_one")
      await place.main.change(...damage(await place.main.names(`conversations/${conversation}/`)))
      const before = await place.versions()
      B.create("ses_two", mark("ses_two", place.main))
      B.say("ses_two", "Another conversation")
      await B.relay.deliver("ses_two")
      A.say("ses_one", "Written here")
      for (let i = 0; i < 2; i++) assert.equal(await A.reopen(), i ? 0 : 1)
      assert.deepEqual(conversations(A), ["17 days · Written here", "Another conversation"])
      assert.equal(noted(A, "damaged") >= 2, true)
      assert.equal((await place.versions()).length, before.length + 1, "nothing was added to the damaged one")
    })
  }

  check("if the version a computer has is no longer there, it does not go back to an earlier one", async (place) => {
    const { A, B, inB } = await continued(place)
    const { version } = markIn(B, inB)
    const name = (await place.versions()).find((each) => each.includes(version))
    for (const content of ["not a version", undefined]) {
      await place.main.change(name, content)
      B.say(inB, "More")
      assert.equal(await B.reopen(), 0)
      assert.deepEqual(B.active(), [inB])
      assert.deepEqual(B.notes.slice(-3).map((each) => each.what), ["damaged", "waiting", "checked"])
    }
    assert.equal((await place.versions()).length, 1)
    assert.equal(await A.reopen(), 0)
  })

  check("with a version of a newer Teams, nothing is read or written in that space, and the others go on", async (place) => {
    const other = await place.space()
    const { A } = await continued(place, { spaces: [place.main, other] })
    const [name] = await place.versions()
    const newer = { ...(await place.main.read(name)), format: 2 }
    await place.main.change(name, JSON.stringify(newer))
    A.say("ses_one", "Written here")
    A.create("ses_two", mark("ses_two", other))
    A.say("ses_two", "Another")
    for (const each of [() => A.relay.deliver("ses_one"), () => A.reopen()]) await each()
    assert.equal((await place.versions()).length, 2)
    assert.equal((await place.versions(other)).length, 1)
    assert.deepEqual(conversations(A), ["17 days · Written here", "Another"])
    assert.ok(A.notes.some((note) => note.what === "failed" && note.code === "unsupported"))
  })

  check("a space that cannot be reached does not stop the others, and nothing is told as delivered", async (place) => {
    const other = await place.space()
    const A = place.made("a", { spaces: [place.main, other] })
    for (const [id, where] of [["ses_one", place.main], ["ses_two", other]]) {
      A.create(id, mark(id, where))
      A.say(id, `In ${id}`)
    }
    A.down.add(place.main)
    await A.reopen()
    for (const id of ["ses_one", "ses_two"]) await A.relay.deliver(id)
    assert.deepEqual([(await place.versions()).length, (await place.versions(other)).length], [0, 1])
    assert.deepEqual(A.notes.filter((note) => note.what === "delivered").map((note) => note.session), ["ses_two"])
    assert.ok(A.notes.some((note) => note.what === "waiting" && note.session === "ses_one"))
    A.down.clear()
    await A.relay.deliver("ses_one")
    assert.equal((await place.versions()).length, 1, "without opening again")
  })

  check("opening without connection leaves as it is a delivery nobody knows if it arrived", async ({ made, main, versions }) => {
    const A = made("a")
    A.create("ses_one", mark("ses_one", main))
    A.say("ses_one", "17 days")
    await A.cutAt("before marking", (relay) => relay.deliver("ses_one"))
    const { pending } = markIn(A, "ses_one")
    A.down.add(main)
    A.say("ses_one", "21 days")
    await A.reopen()
    await A.relay.deliver("ses_one")
    assert.deepEqual(markIn(A, "ses_one").pending, pending)
    assert.equal(noted(A, "delivered"), 0)
    A.down.clear()
    await A.reopen()
    assert.equal((await versions()).length, 2)
    assert.equal(markIn(A, "ses_one").pending, undefined)
  })

  check("what other plugins note, or a mark that is taken away, while it is delivered is not undone", async ({ made, main }) => {
    for (const change of [(metadata) => (metadata.other = "new"), (metadata) => delete metadata.teams]) {
      const A = made("a")
      A.create("ses_one", mark("ses_one", main))
      A.say("ses_one", "17 days")
      const publishing = A.cutAt("before marking", async (relay) => relay.deliver("ses_one"))
      await publishing
      const { metadata } = A.sessions.get("ses_one").info
      change(metadata)
      const expected = structuredClone(metadata)
      await A.reopen()
      const now = A.sessions.get("ses_one").info.metadata
      assert.equal(now.other, expected.other)
      assert.equal("teams" in now, "teams" in expected)
    }
  })

  // What is easy to miss.

  check("every marked session of this folder is delivered when it opens, and none of another folder", async ({ made, main, versions }) => {
    const A = made("a")
    for (const id of ["ses_1", "ses_2", "ses_3", "ses_4", "ses_5"]) A.create(id, mark(id, main))
    A.create("ses_elsewhere", mark("ses_elsewhere", main), { location: { directory: "/other" } })
    A.create("ses_empty", mark("ses_empty", main))
    for (const id of A.sessions.keys()) if (id !== "ses_empty") A.say(id, id)
    await A.reopen()
    await A.relay.deliver("ses_elsewhere")
    assert.deepEqual(A.notes.filter((note) => note.what === "delivered").map((note) => note.session).sort(), ["ses_1", "ses_2", "ses_3", "ses_4", "ses_5"])
    assert.equal((await versions()).length, 5)
    assert.equal(A.calls.some((call) => call.includes("ses_elsewhere/export")), false)
  })

  check("a session of another folder neither keeps a conversation away nor is archived", async (place) => {
    const { A } = await continued(place)
    A.sessions.get("ses_one").info.location.directory = "/other"
    assert.equal(await A.reopen(), 1)
    assert.deepEqual(conversations(A), ["17 days", "17 days · 21 days"])
    assert.ok(markIn(A, "ses_one"))
  })

  check("what somebody does while it is delivered stays", async ({ made, main, versions }) => {
    for (const change of [(info) => delete info.metadata.teams, (info) => delete info.metadata]) {
      const A = made("a")
      A.create("ses_one", mark("ses_one", main))
      A.say("ses_one", "17 days")
      const { info } = A.sessions.get("ses_one")
      await A.meanwhile("before publishing", () => change(info)).deliver("ses_one")
      assert.equal(info.metadata?.teams, undefined)
      assert.equal(noted(A, "failed"), 0)
    }
    const before = (await versions()).length
    const A = made("a")
    A.create("ses_one", mark("ses_one", main))
    A.say("ses_one", "17 days")
    A.has.before = (path) => path.endsWith("/export") && delete A.sessions.get("ses_one").info.metadata.teams
    await A.relay.deliver("ses_one")
    assert.deepEqual([(await versions()).length, A.notes], [before, []])
  })

  for (const [how, change] of [["unmarked", (info) => delete info.metadata.teams], ["stopped", (info) => (info.metadata.teams.stopped = true)]]) {
    check(`one that is ${how} just before it leaves does not leave`, async ({ made, main, versions }) => {
      // While the space is being looked at, and once the session has been read for the last time.
      for (const when of ["asking", "read"]) {
        const A = made("a")
        A.create("ses_one", mark("ses_one", main))
        A.say("ses_one", "17 days")
        const { info } = A.sessions.get("ses_one")
        let exports = 0
        if (when === "asking") A.on.asking = (work) => work === "list" && change(info)
        else A.has.before = (path) => (path.endsWith("/export") ? exports++ : exports === 2 && change(info))
        await A.relay.deliver("ses_one")
        assert.equal(info.metadata.teams?.stopped, how === "stopped" ? true : undefined, "it stays as the person left it")
        assert.equal("teams" in info.metadata, how === "stopped")
        assert.deepEqual([await versions(), A.notes, info.metadata.teams?.pending], [[], [], undefined])
      }
    })
  }

  check("an undo that starts while the space is looked at is waited for", async ({ made, main, versions }) => {
    const A = made("a")
    A.create("ses_one", mark("ses_one", main))
    A.say("ses_one", "17 days")
    A.on.asking = (work) => work === "list" && (A.sessions.get("ses_one").info.revert = { messageID: "msg_a2" })
    await A.relay.deliver("ses_one")
    assert.deepEqual([await versions(), A.notes.map((note) => note.what)], [[], ["withheld"]])
  })

  check("without anything new, or with an undo pending, the space is not asked", async ({ made, main }) => {
    const A = made("a")
    A.create("ses_one", mark("ses_one", main))
    A.say("ses_one", "17 days")
    await A.relay.deliver("ses_one")
    A.asked.length = 0
    await A.relay.deliver("ses_one")
    A.say("ses_one", "21 days")
    A.sessions.get("ses_one").info.revert = { messageID: "msg_a2" }
    await A.relay.deliver("ses_one")
    assert.deepEqual(A.asked, [])
  })

  check("a version is read once, and a space that answers is not asked because another does not", async (place) => {
    const other = await place.space()
    const A = place.made("a", { spaces: [place.main, other] })
    A.create("ses_one", mark("ses_one", place.main))
    A.say("ses_one", "17 days")
    await A.relay.deliver("ses_one")
    await A.relay.receive("load")
    A.asked.length = 0
    await A.relay.receive("load")
    assert.deepEqual(A.asked.filter((each) => each.work === "read"), [])
    A.down.add(place.main)
    const B = place.made("b", { spaces: [place.main, other] })
    B.down.add(place.main)
    await B.relay.receive("load")
    B.asked.length = 0
    B.create("ses_two", mark("ses_two", place.main))
    B.say("ses_two", "21 days")
    await B.relay.deliver("ses_two")
    assert.deepEqual(B.asked.map((each) => each.one === other), [false])
  })

  for (const point of ["before publishing", "before marking"]) {
    check(`a delivery cut ${point} with an undo after it says only what arrived`, async ({ made, main, versions }) => {
      const A = made("a")
      A.create("ses_one", mark("ses_one", main))
      A.say("ses_one", "17 days")
      await A.cutAt(point, (relay) => relay.deliver("ses_one"))
      const { info } = A.sessions.get("ses_one")
      const { version } = info.metadata.teams.pending
      info.revert = { messageID: "msg_a2" }
      await A.reopen()
      const arrived = point === "before marking"
      assert.deepEqual([info.metadata.teams.version, info.metadata.teams.pending], [arrived ? version : undefined, undefined])
      assert.deepEqual([noted(A, "delivered"), noted(A, "failed")], [Number(arrived), 0])
      delete info.revert
      await A.reopen()
      assert.deepEqual([(await versions()).length, noted(A, "delivered")], [1, 1])
    })
  }

  check("a copy that is still arriving is not delivered, and what is written in it stays", async (place) => {
    const { A } = await continued(place)
    await A.cutAt("before archiving", (relay) => relay.receive("load"))
    const id = withText(A, "21 days")
    A.say(id, "Written at once")
    await A.relay.deliver(id)
    assert.equal((await place.versions()).length, 2)
    await A.reopen()
    assert.deepEqual(conversations(A), ["17 days · 21 days · Written at once"])
    assert.deepEqual([noted(A, "not received"), (await place.versions()).length], [0, 3])
  })

  check("what was delivered several times takes the place of the earlier version", async (place) => {
    const { A, B, inB } = await continued(place)
    for (const text of ["30 days", "45 days"]) {
      B.say(inB, text)
      await B.relay.deliver(inB)
    }
    assert.equal(await A.reopen(), 1)
    assert.deepEqual(conversations(A), ["17 days · 21 days · 30 days · 45 days"])
    assert.deepEqual([titles(A), noted(A, "diverged")], [["Returns"], 0])
  })

  check("versions that say they continue each other do not block it", async (place) => {
    const { B, inB } = await continued(place)
    const name = (await place.versions()).find((each) => each.includes(markIn(B, inB).version))
    const last = await place.main.read(name)
    const [one, other] = [randomUUID(), randomUUID()]
    const fingerprint = createHash("sha256").update("[]").digest("hex")
    for (const [version, parent] of [[one, other], [other, one]]) {
      await place.main.change(`conversations/${last.conversation}/versions/${version.slice(0, 2)}/${version}.json`, JSON.stringify({ ...last, version, parents: [parent], keeps: 0, adds: [], fingerprint }))
    }
    await place.main.change(name, JSON.stringify({ ...last, parents: [...last.parents, one] }))
    const C = place.made("c")
    assert.equal(await C.relay.receive("load"), 1)
    assert.deepEqual(conversations(C), ["17 days · 21 days"])
  })

  check("with all of a conversation stopped nothing of it is received, nor what goes on from one that is stopped", async (place) => {
    const { A, B, inB } = await continued(place)
    A.say("ses_one", "14 days")
    await A.relay.deliver("ses_one")
    A.sessions.get("ses_one").info.metadata.teams.stopped = true
    assert.equal(await A.reopen(), 0)
    assert.deepEqual(conversations(A), ["17 days · 14 days"])

    delete A.sessions.get("ses_one").info.metadata.teams.stopped
    await A.reopen()
    A.sessions.get(withText(A, "21 days")).info.metadata.teams.stopped = true
    B.say(inB, "Still")
    await B.relay.deliver(inB)
    assert.equal(await A.reopen(), 0)
    assert.deepEqual(conversations(A), ["17 days · 14 days", "17 days · 21 days"])
  })

  check("one stopped while it is being read is not received", async (place) => {
    const { A } = await continued(place)
    A.on.asking = (work, name) => work === "read" && name.includes("/messages/") && (A.sessions.get("ses_one").info.metadata.teams.stopped = true)
    assert.equal(await A.reopen(), 0)
    assert.deepEqual(conversations(A), ["17 days"])
  })

  check("one without a title, or with a name that cannot be read, also has a name next to the other", async ({ made, space }) => {
    const shared = await space("shared")
    const [A, B] = [made("a", { spaces: [shared] }), made("b", { person: "\u202E\n", spaces: [shared] })]
    A.create("ses_one", mark("ses_one", shared))
    delete A.sessions.get("ses_one").info.title
    A.say("ses_one", "17 days")
    await A.relay.deliver("ses_one")
    await B.relay.receive("load")
    const [inB] = B.active()
    A.say("ses_one", "14 days")
    for (const text of ["21 days", "30 days"]) {
      B.say(inB, text)
      await B.relay.deliver(inB)
      await A.reopen()
      assert.equal(A.sessions.get(withText(A, text)).info.title, "Untitled (other version)")
    }
    assert.equal(noted(A, "failed"), 0)
  })

  check("a name somebody took away from a title does not come back", async (place) => {
    const { A, B } = await continued(place)
    A.say("ses_one", "14 days")
    await A.reopen()
    const id = withText(A, "21 days")
    A.sessions.get(id).info.title = "Refunds"
    A.say(id, "With another title")
    await A.relay.deliver(id)
    await B.reopen()
    const there = withText(B, "With another title")
    B.say(there, "Good title")
    await B.relay.deliver(there)
    await A.reopen()
    assert.deepEqual(titles(A), ["Refunds", "Returns"])
  })

  check("one that already had a name after its title does not get another", async (place) => {
    const { A, B, inB } = await continued(place)
    A.say("ses_one", "14 days")
    await A.reopen()
    B.say(inB, "30 days")
    await B.relay.deliver(inB)
    const had = withText(A, "21 days")
    await A.cutAt("before archiving", (relay) => relay.receive("load"))
    A.say(had, "Written after the cut")
    await A.reopen()
    assert.deepEqual(titles(A), ["Returns", "Returns (b)", "Returns (b)"])
  })

  check("in a shared space, what other plugins note stays in each computer", async (place) => {
    const shared = await place.space("shared")
    const [A, B] = [place.made("a", { spaces: [shared] }), place.made("b", { person: "Bea", spaces: [shared] })]
    A.create("ses_one", { ...mark("ses_one", shared), other: "only Ada's" })
    A.say("ses_one", "17 days")
    await A.relay.deliver("ses_one")
    assert.equal("metadata" in (await shared.read((await place.versions(shared))[0])).info, false)
    await B.relay.receive("load")
    const [inB] = B.active()
    assert.equal("other" in B.sessions.get(inB).info.metadata, false)
    B.say(inB, "21 days")
    await B.relay.deliver(inB)
    await A.reopen()
    assert.equal(A.sessions.get(withText(A, "21 days")).info.metadata.other, "only Ada's")
  })

  check("the same conversation in two spaces is not taken as damaged", async (place) => {
    const other = await place.space()
    const A = place.made("a", { spaces: [place.main, other] })
    const conversation = randomUUID()
    for (const [id, where] of [["ses_one", place.main], ["ses_two", other]]) {
      A.create(id, mark(id, where, conversation))
      A.say(id, id)
      await A.relay.deliver(id)
    }
    await A.reopen()
    assert.deepEqual([noted(A, "damaged"), A.sessions.size], [0, 2])
  })

  check("something missing is seen when delivering and when opening, and once it is back everything goes on", async (place) => {
    const { B, inB } = await continued(place)
    for (const [i, part] of ["/messages/", "/versions/"].entries()) {
      const name = (await place.main.names()).find((each) => each.includes(part) && (i === 0 || each.includes(markIn(B, inB).version)))
      const content = JSON.stringify(await place.main.read(name))
      const before = noted(B, "damaged")
      await place.main.change(name, undefined)
      B.say(inB, `More ${i}`)
      const again = place.made("b")
      for (const [id, session] of B.sessions) again.sessions.set(id, session)
      await again.relay.deliver(inB)
      assert.deepEqual(again.notes.map((note) => note.what), ["damaged"])
      await B.relay.receive("load")
      assert.equal(noted(B, "damaged"), before + 1)
      await place.main.change(name, content)
      const delivered = noted(B, "delivered")
      await B.relay.receive("load")
      assert.deepEqual([noted(B, "delivered"), noted(B, "damaged")], [delivered + 1, before + 1])
    }
  })

  check("something missing is told also if there is nothing to deliver or receive", async (place) => {
    const { B } = await continued(place)
    await place.main.change((await place.main.names()).find((name) => name.includes("/messages/")), undefined)
    await B.reopen()
    assert.equal(noted(B, "damaged"), 1)
  })

  check("with two continuations and one of them damaged, neither is received", async (place) => {
    const { A, B, inB } = await continued(place)
    const C = place.made("c")
    A.say("ses_one", "14 days")
    await A.relay.deliver("ses_one")
    const last = [markIn(A, "ses_one").version, markIn(B, inB).version]
    for (const version of last) {
      const { adds, conversation } = await place.main.read((await place.versions()).find((name) => name.includes(version)))
      const name = (await place.main.names(`conversations/${conversation}/messages/`)).find((each) => each.includes(adds[0]))
      const content = JSON.stringify(await place.main.read(name))
      await place.main.change(name, undefined)
      assert.equal(await C.reopen(), 0)
      assert.deepEqual([C.sessions.size, noted(C, "failed")], [0, 0])
      await place.main.change(name, content)
    }
    await C.reopen()
    assert.equal(C.active().length, 2)
  })

  check("losing the connection while reading is not taken as damage", async (place) => {
    const { A } = await continued(place)
    A.on.asking = (work, name) => work === "read" && name.includes("/messages/") && A.down.add(place.main)
    assert.equal(await A.reopen(), 0)
    assert.equal(noted(A, "damaged"), 0)
    assert.ok(A.notes.some((note) => note.what === "failed" && note.code === "offline"))
    Object.assign(A.on, { asking: () => {} }).asking()
    A.down.clear()
    assert.equal(await A.reopen(), 1)
  })

  check("a place where there is no space is told as one that cannot be reached", async ({ made, main }) => {
    const A = made("a")
    await main.change("teams.json", undefined)
    A.create("ses_one", mark("ses_one", main))
    A.say("ses_one", "17 days")
    await A.reopen()
    assert.deepEqual(A.notes.map((note) => note.what), ["unreachable", "waiting", "checked"])
    assert.equal(A.notes[0].code, "offline")
  })
}
