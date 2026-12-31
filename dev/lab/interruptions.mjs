// The handover is cut at the worst moments, repeated, and done with something new on both sides:
// node dev/lab/interruptions.mjs
//
// OpenCode is killed at a point the lab's plugin names, and opened again as a person does. Each story
// has two new computers. Ends with 0 if it could see what happens, whatever the verdict, and with 1
// if it could not.
import { randomUUID } from "node:crypto"
import { readdirSync, readFileSync } from "node:fs"
import { release, type } from "node:os"
import { join } from "node:path"
import { leftovers, sameVersion, until, withComputers } from "./computers.mjs"
import { evidence } from "./evidence.mjs"
import { install, notesOf, uninstall } from "./installed.mjs"
import { times } from "./provider.mjs"
import { findPython, terminalOf } from "./terminal.mjs"
import { fingerprint, incoming, marked, markOf, withNewIDs } from "./versions.mjs"

const report = evidence("interruptions")
const older = leftovers()
const python = findPython()
const sleep = (ms) => new Promise((done) => setTimeout(done, ms))
const IMPORT = "/api/experimental/session/import"
const TITLE = "Made-up returns"
const OTHER = `${TITLE} (other version)`
const FIRST = "The return period is 17 days. marker-almond"
/** Said twice on purpose, with the same words. */
const TWICE = "Yes, that is right. marker-basil"
/** Turns of the long conversation, so that importing it takes a while. */
const TURNS = 1000
const FILLING = "Words to fill it."

const cuts = []
let facts
let writtenByTheUser = 0

async function story(name, body) {
  console.log(`\n${name}`)
  const { ignored } = await withComputers({ A: { project: "work/shop" }, B: { project: "projects/laptop/shop" } }, async ({ A, B }, exchange) => {
    const version = sameVersion({ A: await A.version(), B: await B.version() })
    facts ??= { opencode: version, system: `${type()} ${release()} ${process.arch}`, node: process.version, client: "the terminal, opened and closed; the messages are sent to its server through the HTTP API" }
    const terminals = { A: terminalOf(A, python), B: terminalOf(B, python) }
    for (const each of [A, B]) install(each, exchange)
    const check = (what, ...rest) => report.check(`${name}: ${what}`, ...rest)
    const count = (computer, what) => notesOf(computer).filter((note) => note.what === what).length
    const files = () => readdirSync(exchange).sort()
    const exported = (computer, id) => computer.api("GET", `/api/experimental/session/${id}/export`)
    /** What the person said. The filling is only in the fingerprint, so that the evidence stays short. */
    const texts = (session) => session.messages.filter((message) => message.type === "user" && message.text !== FILLING).map((message) => message.text)

    /**
     * Every version of the conversation that is in a computer, marked or not: the ones that say what was
     * said first. By title, so that two active ones can be told apart.
     */
    async function versions(computer, archived = false) {
      const found = []
      for (const info of await computer.api("GET", `/api/session?limit=100&archived=${archived}`)) {
        const session = await exported(computer, info.id)
        if (texts(session).includes(FIRST)) found.push({ id: info.id, title: info.title, arriving: Boolean(markOf(info)?.arriving), marked: Boolean(markOf(info)), said: texts(session), whole: fingerprint(session) })
      }
      return found.sort((a, b) => a.title.localeCompare(b.title) || a.said.length - b.said.length)
    }

    const lab = {
      A, B, exchange, check, count, files, exported, versions,
      /** Opens the terminal and waits until the plugin has done all it had to. Returns what it wrote down. */
      async open(computer) {
        const past = notesOf(computer).length
        await terminals[computer.name].open()
        const fresh = () => notesOf(computer).slice(past)
        await until(`${computer.name} opens and asks to receive`, () => fresh().some((note) => note.what === "checked" && note.why === terminals[computer.name].why), 60)
        const { pid, url } = computer.running()
        if (!computer.pids().includes(pid) || Number(new URL(url).port) !== computer.ports.server) throw new Error(`${computer.name}: the server that answers is not its own: ${pid} at ${url}`)
        check(`${computer.name} opens and nothing fails`, [], fresh().filter((note) => note.what === "failed" || note.what === "cut"))
        return fresh()
      },
      list: async (computer) => (await terminals[computer.name].list()).filter((line) => line.includes(TITLE)),
      /** Closes the terminal, and turns the computer off unless `on`. */
      async close(computer, on = false) {
        await terminals[computer.name].close()
        if (!on) await computer.stop()
      },
      /** Opens twice more, with the server on and with all off: nothing may change. The computer stays open. */
      async again(computer) {
        const before = { versions: await versions(computer), archived: (await versions(computer, true)).length, files: files() }
        const past = notesOf(computer).length
        for (const on of [true, false]) {
          await lab.close(computer, on)
          await lab.open(computer)
        }
        check(`opening ${computer.name} twice more makes no copy, no delivery and no notice`, { ...before, notices: [] }, { versions: await versions(computer), archived: (await versions(computer, true)).length, files: files(), notices: notesOf(computer).slice(past).filter((note) => !["loaded", "checked"].includes(note.what)) })
      },
      /** Creates the marked conversation. `messages` are put before what is said. */
      async create(messages = []) {
        let { id } = await A.createSession(TITLE)
        if (messages.length) {
          const long = withNewIDs({ info: (await exported(A, id)).info, messages })
          await A.api("PATCH", `/api/session/${id}`, { archived: true })
          await A.api("POST", IMPORT, { ...long, location: { directory: A.project } })
          id = long.info.id
        }
        await A.api("PATCH", `/api/session/${id}`, { metadata: marked({}, { conversation: randomUUID(), session: id }) })
        return id
      },
      /** Writes in a version and waits for the plugin to deliver it. Returns what the model got. */
      async write(computer, id, text) {
        const past = notesOf(computer).length
        const outcome = await computer.say(id, text)
        if (outcome !== "succeeded") throw new Error(`${name}: ${computer.name} does not answer: ${outcome}`)
        await until(`${computer.name} delivers`, () => notesOf(computer).slice(past).some((note) => note.what === "delivered" && note.session === id))
        return computer.model.requests.filter((request) => request.kind === "conversation").at(-1)
      },
      /** Turns a computer on with a cut set, does `work` in it and waits until it is dead. */
      async cut(computer, point, work) {
        const past = notesOf(computer).length
        computer.env.TEAMS_LAB_CUT = point
        try {
          await computer.start()
          // The plugin loads when something is asked about its folder. The cut can come before the reply.
          await computer.request("GET", `/api/permission/request?location%5Bdirectory%5D=${encodeURIComponent(computer.project)}`).catch(() => {})
          await work?.().catch(() => {})
          await until(`${computer.name} is cut`, () => computer.pids().length === 0, 30)
        } finally {
          delete computer.env.TEAMS_LAB_CUT
        }
        const fresh = notesOf(computer).slice(past)
        check(`${computer.name} is cut ${point.split(":")[0]}`, [point.split(":")[0]], fresh.filter((note) => note.what === "cut").map((note) => note.point))
        // With `work`, the plugin had already looked at the folder when it loaded, before the cut.
        const success = ["delivered", "received", "diverged", ...(work ? [] : ["checked"])]
        check("a cut is not written down as a success", [], fresh.filter((note) => success.includes(note.what)))
      },
      /** What a computer that is off has inside. It is turned on without the plugin, so that nothing gets fixed. */
      async look(computer, read) {
        uninstall(computer)
        await computer.start()
        const seen = await read()
        await computer.stop()
        install(computer, exchange)
        return seen
      },
      /** The only active version is `wanted`, and the earlier ones are archived and as they were. */
      async one(computer, wanted, earlier) {
        const active = await versions(computer)
        check(`${computer.name} has one active version, up to date and settled`, [{ said: wanted.said, whole: wanted.whole, title: TITLE, arriving: false }], active.map(({ said, whole, title, arriving }) => ({ said, whole, title, arriving })))
        if (earlier) {
          const all = await versions(computer, true)
          check(`${computer.name} keeps the earlier one, archived, unmarked and as it was`, [{ whole: earlier.whole, marked: false }], all.filter((each) => each.id === earlier.id).map(({ whole, marked }) => ({ whole, marked })))
        }
        return active[0]
      },
      /** A conversation that both have, up to date, with the same words said twice in A. Both end closed. */
      async shared(messages) {
        await lab.open(A)
        const id = await lab.create(messages)
        for (const text of [FIRST, TWICE, TWICE]) await lab.write(A, id, text)
        const [inA] = await versions(A)
        await lab.close(A)
        await lab.open(B)
        const inB = await lab.one(B, inA)
        await lab.close(B)
        return { inA, inB }
      },
      /** Opens a computer, writes in the only version it has and closes it. Returns that version. */
      async visit(computer, text) {
        await lab.open(computer)
        await lab.write(computer, (await versions(computer))[0].id, text)
        const [now] = await versions(computer)
        await lab.close(computer)
        return now
      },
    }
    try {
      await body(lab)
      check("every answer that was set was used", [0, 0], [A.model.pending(), B.model.pending()])
    } finally {
      for (const each of Object.values(terminals)) await each.close().catch(() => {})
    }
  })
  writtenByTheUser += ignored.length
}

for (const point of ["before renaming", "before marking"]) {
  await story(`delivery cut ${point}`, async ({ A, B, check, count, files, shared, cut, look, versions, open, close, again, one, write }) => {
    const { inA, inB } = await shared()
    const before = files()
    await cut(A, point, () => A.say(inA.id, "Refunds go to the same card. marker-cedar"))
    const fresh = files().filter((name) => !before.includes(name)).map((name) => name.replace(/^.*\./, "."))
    check("what the cut left in the folder", point === "before renaming" ? [".part"] : [".json"], fresh)
    const [wanted] = await look(A, () => versions(A))
    cuts.push({ point, left: fresh })

    if (point === "before renaming") {
      const seen = await open(B)
      check("B does not read half a delivery: it stays as it was", { received: 0, version: inB.id }, { received: seen.filter((note) => note.what === "received").length, version: (await versions(B))[0].id })
      await close(B)
    }
    const asked = A.model.requests.length
    await open(A)
    check("opening A finishes the delivery, once", { delivered: 1, half: [], files: before.length + 1 }, { delivered: count(A, "delivered") - 3, half: files().filter((name) => name.endsWith(".part")), files: files().length })
    check("and asks the model nothing", asked, A.model.requests.length)
    await one(A, wanted)
    await again(A)
    await close(A)
    await open(B)
    const now = await one(B, wanted, inB)
    await again(B)
    const request = await write(B, now.id, "What have we decided?")
    check("the model gets each thing once, and twice what was said twice", { first: 1, twice: 2, cut: 1 }, { first: times(request, "marker-almond"), twice: times(request, "marker-basil"), cut: times(request, "marker-cedar") })
    check("nobody thinks both moved on", [0, 0], [count(A, "diverged"), count(B, "diverged")])
  })
}

await story("reception cut before archiving", async ({ A, B, check, count, shared, visit, cut, look, versions, open, again, one, write }) => {
  const { inA } = await shared()
  const wanted = await visit(B, TWICE)
  await cut(A, "before archiving")
  const left = await look(A, () => versions(A))
  check("the cut leaves both versions active, and the new one says it is still arriving", [{ whole: inA.whole, arriving: false }, { whole: wanted.whole, arriving: true }], left.map(({ whole, arriving }) => ({ whole, arriving })))
  cuts.push({ point: "before archiving", left: `${left.length} active` })
  await open(A)
  check("opening A finishes it, with the copy that was there", { received: 1, copy: left.find((each) => each.arriving)?.id }, { received: count(A, "received"), copy: (await versions(A))[0].id })
  const now = await one(A, wanted, inA)
  await again(A)
  const request = await write(A, now.id, "What have we decided?")
  check("what was said twice in A and once more in B, with the same words, is there three times", { messages: 3, model: 3 }, { messages: wanted.said.filter((text) => text === TWICE).length, model: times(request, "marker-basil") })
  check("nobody thinks both moved on", [0, 0], [count(A, "diverged"), count(B, "diverged")])
})

await story("reception cut while importing", async ({ A, B, check, count, exported, shared, visit, cut, look, versions, open, close, again, one }) => {
  // A long conversation: one made-up turn many times.
  await A.start()
  const { id } = await A.createSession("Made-up filling")
  await A.say(id, FILLING)
  const turn = (await exported(A, id)).messages.filter((message) => ["user", "assistant", "idle"].includes(message.type))
  const filling = Array.from({ length: TURNS }, () => withNewIDs({ info: { id }, messages: turn }).messages).flat()
  await A.stop()
  let { inA } = await shared(filling)
  // How long it takes, with a copy that is put away.
  const took = await look(A, async () => {
    const copy = withNewIDs(await exported(A, inA.id))
    copy.info.metadata = {}
    const at = Date.now()
    await A.api("POST", IMPORT, { ...copy, location: { directory: A.project } })
    const milliseconds = Date.now() - at
    await A.api("PATCH", `/api/session/${copy.info.id}`, { archived: true })
    return milliseconds
  })
  const messages = filling.length
  let received = 0
  for (const [i, part] of [0, 0.3, 0.6, 0.9, 1.2, 5].entries()) {
    const wanted = await visit(B, `Change ${i + 1}. marker-round-${i + 1}`)
    await cut(A, `importing:${Math.round(took * part)}`)
    const left = await look(A, () => versions(A))
    const copy = left.find((each) => each.arriving)
    const found = !copy ? "nothing" : copy.whole === wanted.whole ? "all of it" : "a part"
    cuts.push({ point: "importing", afterMilliseconds: Math.round(took * part), importTakes: took, messages, left: found })
    check(`cut ${i + 1}: the earlier version is still active and as it was`, [inA.whole], left.filter((each) => !each.arriving).map((each) => each.whole))
    await open(A)
    check(`cut ${i + 1}: opening A receives it, once`, ++received, count(A, "received"))
    inA = await one(A, wanted, inA)
    if (i === 0) await again(A)
    await close(A)
  }
  check("the cuts found it with nothing imported and with all of it", { nothing: true, all: true }, { nothing: cuts.some((each) => each.left === "nothing"), all: cuts.some((each) => each.left === "all of it") })
  check("nobody thinks both moved on", [0, 0], [count(A, "diverged"), count(B, "diverged")])
})

await story("half a copy, put there by hand", async ({ A, B, exchange, check, count, exported, shared, visit, look, versions, open, again, one }) => {
  // OpenCode did not leave one in any cut. If it did, this is what the plugin would find.
  const { inA } = await shared()
  const wanted = await visit(B, "Make it 21 days. marker-daisy")
  await look(A, async () => {
    const arrived = readdirSync(exchange).map((name) => JSON.parse(readFileSync(join(exchange, name), "utf8"))).find((each) => each.fingerprint === wanted.whole)
    const copy = incoming(arrived, await exported(A, inA.id))
    copy.info.metadata.teams.arriving = { aside: false, replaces: inA.id }
    await A.api("POST", IMPORT, { ...copy, messages: copy.messages.slice(0, -2), location: { directory: A.project } })
  })
  await open(A)
  await one(A, wanted, inA)
  check("the half is archived, with its name", [`${TITLE} (incomplete copy)`], (await versions(A, true)).filter((each) => each.id !== inA.id).map((each) => each.title))
  check("it is written down as not received, and then as received", [1, 1], [count(A, "not received"), count(A, "received")])
  await again(A)
})

/** Both have something new: each computer must end with the two versions, active and whole. */
async function both({ check, count, versions, open, again, list }, computer, own, other) {
  await open(computer)
  const active = await versions(computer)
  check(`${computer.name} has both versions active and whole, its own as it was and the other with its own title`, [{ id: own.id, title: TITLE, whole: own.whole, said: own.said }, { title: OTHER, whole: other.whole, said: other.said }], active.map(({ id, title, whole, said }) => ({ ...(title === TITLE ? { id } : {}), title, whole, said })))
  check(`${computer.name} archives none`, [], (await versions(computer, true)).filter((each) => each.whole === own.whole || each.whole === other.whole))
  check(`${computer.name} writes one notice down`, 1, count(computer, "diverged"))
  await again(computer)
  const lines = await list(computer)
  check(`${computer.name}: its list shows both, and which is the other one`, { all: 2, other: 1 }, { all: lines.length, other: lines.filter((line) => line.includes("(other version)")).length })
  return active
}

for (const [name, cutToo] of [["both moved on", false], ["both moved on, and the reception is cut", true]]) {
  await story(name, async (lab) => {
    const { A, B, check, count, shared, cut, look, versions, open, close, write } = lab
    const { inA, inB } = await shared()
    // Both open at the same time: each one writes without having received the other's.
    await open(A)
    await open(B)
    await write(A, inA.id, "Make it 14 days. marker-elder")
    await write(B, inB.id, "Make it 21 days. marker-fern")
    const [ofA] = await versions(A)
    const [ofB] = await versions(B)
    await close(A)
    await close(B)
    if (cutToo) {
      await cut(A, "before archiving")
      cuts.push({ point: "before archiving, both moved on", left: `${(await look(A, () => versions(A))).length} active` })
    }
    const asked = A.model.requests.length
    const inBothA = await both(lab, A, ofA, ofB)
    check("receiving asks A's model nothing", asked, A.model.requests.length)

    // Each version goes on by itself, and the other computer keeps two.
    const request = await write(A, inBothA[1].id, "Go on with this one. marker-ginger")
    check("in the version that came from B, the model gets B's decision and not A's", { B: 1, A: 0 }, { B: times(request, "marker-fern"), A: times(request, "marker-elder") })
    const own = await write(A, inBothA[0].id, "Go on with mine. marker-heather")
    check("in its own version, it gets A's and not B's", { B: 0, A: 1 }, { B: times(own, "marker-fern"), A: times(own, "marker-elder") })
    const [mine, theirs] = await versions(A)
    await close(A)
    await open(B)
    const now = await versions(B)
    check("B ends with the same two versions, and only one of them is called the other one", { whole: [mine.whole, theirs.whole].sort(), titles: [TITLE, OTHER] }, { whole: now.map((each) => each.whole).sort(), titles: now.map((each) => each.title) })
    check("in B the one that was its own is still the one without a surname", theirs.whole, now.find((each) => each.title === TITLE)?.whole)
    check("B writes one notice down", 1, count(B, "diverged"))
    await lab.again(B)
  })
}

await story("A is closed with an answer halfway and B goes on", async (lab) => {
  const { A, B, check, count, shared, visit, versions, open } = lab
  const { inA } = await shared()
  await open(A)
  A.model.answer({ text: "Half of", hold: true, rest: " the answer." })
  const from = A.model.requests.length
  await A.api("POST", `/api/session/${inA.id}/prompt`, { text: "Tell me more. marker-iris" })
  await until("the answer is halfway", () => A.model.requests.length > from)
  await sleep(1000)
  await lab.close(A)
  const ofB = await visit(B, "Make it 21 days. marker-jasmine")
  const asked = A.model.requests.length
  await open(A)
  await until("A ends the answer by itself", async () => A.model.requests.length > asked && count(A, "delivered") >= 4 && (await A.api("GET", `/api/session/${inA.id}/message?limit=1&order=desc`))[0]?.type === "idle")
  await sleep(1500) // its delivery
  const active = await versions(A)
  check("A has both versions active: B's is whole, and its own has the question", { titles: [TITLE, OTHER], other: ofB.whole, question: true }, { titles: active.map((each) => each.title), other: active[1]?.whole, question: active[0].said.includes("Tell me more. marker-iris") })
  check("A writes one notice down", 1, count(A, "diverged"))
  facts.relaunch = { requestsWhenOpened: A.model.requests.length - asked }
  await lab.again(A)
})

report.check("nothing of the lab is left on the disk", [], leftovers().filter((folder) => !older.includes(folder)))
console.log(`\nOpenCode ${facts.opencode} · ${facts.system} · Node ${facts.node}`)
console.log("What each cut left, before opening again:")
for (const cut of cuts) console.log(`   ${JSON.stringify(cut)}`)
console.log(`When A is opened again after closing it with an answer halfway: ${JSON.stringify(facts.relaunch)}`)
report.save({ ...facts, cuts, realFolders: { changed: 0, writtenByTheUsersOwnOpenCode: writtenByTheUser } })
