// What is kept of the conversations that are hard to move: compacted, with attachments, with a model
// the other computer does not have, with a child session and with an answer that was cut:
// node dev/lab/fidelity.mjs
//
// Ends with 0 if it could see what happens, whatever the verdict, and with 1 if it could not.
import { createHash, randomBytes, randomUUID } from "node:crypto"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { release, type } from "node:os"
import { join } from "node:path"
import { isDeepStrictEqual } from "node:util"
import { crc32, deflateSync } from "node:zlib"
import { relayOf } from "./by-hand.mjs"
import { leftovers, sameVersion, until, withComputers } from "./computers.mjs"
import { evidence } from "./evidence.mjs"
import { times } from "./provider.mjs"
import { marked, markOf, placesOf, withNewIDs } from "./versions.mjs"

const report = evidence("fidelity")
const older = leftovers()
const sleep = (ms) => new Promise((done) => setTimeout(done, ms))
const IMPORT = "/api/experimental/session/import"
const WAYS = ["kept", "summarised", "omitted", "fails"]

/** A picture of noise, so it does not shrink: `side` by `side`, three bytes each point. */
function picture(side) {
  const chunk = (name, data) => {
    const body = Buffer.concat([Buffer.from(name), data])
    const [size, check] = [Buffer.alloc(4), Buffer.alloc(4)]
    size.writeUInt32BE(data.length)
    check.writeUInt32BE(crc32(body))
    return Buffer.concat([size, body, check])
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(side, 0)
  header.writeUInt32BE(side, 4)
  header.set([8, 2], 8)
  const lines = Buffer.concat(Array.from({ length: side }, () => Buffer.concat([Buffer.alloc(1), randomBytes(side * 3)])))
  return Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), chunk("IHDR", header), chunk("IDAT", deflateSync(lines)), chunk("IEND", Buffer.alloc(0))])
}

const table = {}
let facts
let writtenByTheUser = 0

/** Runs one variant in two new computers. `body` gets what it needs to move a session and to look at it. */
async function variant(name, before, body) {
  console.log(`\n${name}`)
  const rows = (table[name] = [])
  /** One line of the table: what, how it arrives, and what was seen. */
  const fate = (what, way, seen) => {
    if (!WAYS.includes(way)) throw new Error(`${name}: "${what}" has no known end: ${way}`)
    rows.push({ what, way, ...(seen === undefined ? {} : { seen }) })
  }
  const { ignored } = await withComputers({ A: { project: "work/shop" }, B: { project: "projects/laptop/shop" } }, async ({ A, B }, exchange) => {
    const version = sameVersion({ A: await A.version(), B: await B.version() })
    facts ??= { opencode: version, system: `${type()} ${release()} ${process.arch}`, node: process.version, client: "none: the background server and its HTTP API, with the rules of the lab's plugin" }
    await before?.({ A, B })
    await A.start()
    await B.start()
    const notes = { A: [], B: [] }
    let project
    const relay = (computer) => relayOf(computer, { exchange, project, notes: notes[computer.name] })
    const last = (computer) => computer.model.requests.filter((request) => request.kind === "conversation").at(-1)
    const said = (request) => request?.body.messages.filter((message) => message.role !== "system")
    const lab = {
      A, B, fate, last, said, notes, relay,
      check: (what, ...rest) => report.check(`${name}: ${what}`, ...rest),
      limit: (what, ...rest) => report.limit(`${name}: ${what}`, ...rest),
      exported: (computer, id) => computer.api("GET", `/api/experimental/session/${id}/export`),
      async create(title) {
        const session = await A.createSession(title)
        project = session.projectID
        await A.api("PATCH", `/api/session/${session.id}`, { metadata: marked({}, { conversation: randomUUID(), session: session.id }) })
        return session.id
      },
      /** A delivers and B receives. Returns the session in B and what was sent. */
      async move(id) {
        await relay(A).deliver(id)
        const note = notes.A.at(-1)
        if (note?.what !== "delivered" || note.session !== id) throw new Error(`${name}: A does not deliver: ${JSON.stringify(note)}`)
        await relay(B).receive("the check asks")
        const received = notes.B.find((each) => each.what === "received" && each.version === note.version)
        if (!received) throw new Error(`${name}: B does not receive: ${JSON.stringify(notes.B)}`)
        return { inB: received.session, sent: JSON.parse(readFileSync(join(exchange, `${note.version}.json`), "utf8")).session }
      },
      /** Asks the same in both and compares all that each model gets, but the instructions of each computer. */
      async compare(idInA, idInB, question = "Where were we?") {
        const outcomes = { A: await A.say(idInA, question), B: await B.say(idInB, question) }
        lab.check("both answer the next question", { A: "succeeded", B: "succeeded" }, outcomes)
        const [a, b] = [said(last(A)), said(last(B))]
        const same = isDeepStrictEqual(a, b)
        lab.check("B's model gets the same as A's", true, same)
        return { same, request: last(B) }
      },
    }
    await body(lab)
    lab.check("every answer that was set was used", [0, 0], [A.model.pending(), B.model.pending()])
  })
  writtenByTheUser += ignored.length
}

await variant("compacted", null, async ({ A, B, fate, check, create, move, compare, exported }) => {
  const id = await create("Made-up returns")
  await A.say(id, "The return period is 17 days. marker-almond")
  A.model.answer({ text: `A long answer. ${"Made-up words to fill it. ".repeat(40)}` })
  await A.say(id, "Tell me more. marker-basil")
  A.model.summary = "## Objective\n- marker-summary: the return period is 17 days.\n\n## Next Move\n1. Carry on."
  await A.api("POST", `/api/session/${id}/compact`, {})
  const compaction = await until("the compaction ends", async () => (await exported(A, id)).messages.find((message) => message.type === "compaction" && message.status !== "running"))
  check("OpenCode accepts the summary", "completed", compaction.status)
  await A.say(id, "Refunds go to the same card. marker-cedar")
  const { inB } = await move(id)
  const asked = B.model.requests.length
  const { request } = await compare(id, inB)
  const { messages } = await exported(B, inB)
  const visible = (text) => placesOf(text, messages).length > 0
  fate("messages from before the summary, in the conversation", visible("marker-almond") ? "kept" : "omitted")
  fate("the first decision, for the model", times(request, "marker-almond") ? "kept" : times(request, "marker-summary") ? "summarised" : "omitted", "as in A: it gets the summary")
  fate("the last question before the summary, for the model", times(request, "marker-basil") ? "kept" : "summarised")
  fate("what was said after the summary, for the model", times(request, "marker-cedar") === 1 ? "kept" : "omitted")
  check("B does not ask for the summary again", ["conversation"], B.model.requests.slice(asked).map((each) => each.kind))
})

await variant("with attachments", null, async ({ A, B, fate, check, create, compare, move, exported }) => {
  const id = await create("Made-up catalogue")
  writeFileSync(join(A.project, "clients.txt"), "Made-up clients. marker-daisy\n")
  const [small, large] = [picture(8), picture(800)]
  const data = (mime, bytes) => `data:${mime};base64,${Buffer.from(bytes).toString("base64")}`
  await A.api("POST", `/api/session/${id}/prompt`, {
    text: "Look at these.",
    files: [
      { uri: data("text/plain", "marker-elder"), name: "note.txt" },
      { uri: `file://${join(A.project, "clients.txt")}` },
      { uri: data("image/png", small), name: "small.png" },
      { uri: data("image/png", large), name: "large.png" },
    ],
  })
  await until("A answers", async () => (await A.api("GET", `/api/session/${id}/message?limit=1&order=desc`))[0]?.type === "idle")
  const { inB, sent } = await move(id)
  const { request } = await compare(id, inB)
  const files = (session) => session.messages.find((message) => message.files).files
  const arrived = files(await exported(B, inB))
  /** The evidence keeps what each one is, not the pictures. */
  const brief = (all) => all.map(({ data, ...file }) => ({ ...file, sha256: createHash("sha256").update(data).digest("hex") }))
  check("the attachments are the same in B, byte by byte", brief(files(await exported(A, id))), brief(arrived))
  fate("pasted text", times(request, "marker-elder") === 1 ? "kept" : "omitted")
  fate("what a file attached by its path said", times(request, "marker-daisy") === 1 ? "kept" : "omitted", "as it was when it was attached")
  fate("that file, in B's project", existsSync(join(B.project, "clients.txt")) ? "kept" : "omitted", `the message still names A's path: ${placesOf(A.root, arrived).length > 0}`)
  const reaches = (bytes) => times(request, bytes.toString("base64")) === 1
  fate("a small picture", reaches(small) ? "kept" : "omitted", `${small.length} bytes`)
  // OpenCode shrinks a large picture when it is attached: what can travel is what A kept.
  const kept = Buffer.from(files(await exported(A, id))[3].data, "base64")
  fate("a large picture", !reaches(kept) ? "omitted" : kept.equals(large) ? "kept" : "summarised", `A had already shrunk it from ${large.length} to ${kept.length} bytes; the whole delivery has ${Buffer.byteLength(JSON.stringify(sent))}`)
})

const special = ({ A }) => {
  const file = join(A.env.XDG_CONFIG_HOME, "opencode/opencode.json")
  const config = JSON.parse(readFileSync(file, "utf8"))
  config.providers.lab.models.special = { name: "Special", limit: { context: 200000, output: 8000 } }
  writeFileSync(file, JSON.stringify(config))
}
await variant("with a model B does not have", special, async ({ A, B, fate, check, create, move, exported, last, said }) => {
  const id = await create("Made-up returns")
  await A.api("POST", `/api/session/${id}/model`, { model: { providerID: "lab", id: "special" } })
  await A.say(id, "The return period is 17 days. marker-fern")
  check("A uses its own model", "special", last(A).body.model)
  const { inB } = await move(id)
  const { info } = await exported(B, inB)
  fate("the conversation", placesOf("marker-fern", (await exported(B, inB)).messages).length ? "kept" : "omitted")
  fate("the chosen model", info.model?.id === "special" ? "kept" : "omitted", "B still names a model it does not have")
  const asked = B.model.requests.length
  const outcome = await B.say(inB, "How long is it?")
  const error = (await exported(B, inB)).messages.at(-1).error
  check("B does not use another one on its own", asked, B.model.requests.length)
  fate("answering as it arrives", outcome === "succeeded" ? "kept" : "fails", error?.message)
  await B.api("POST", `/api/session/${inB}/model`, { model: { providerID: "lab", id: "echo" } })
  check("with another model, B answers", "succeeded", await B.say(inB, "And now?"))
  check("and that model gets all that was said, also the question that failed", ["The return period is 17 days. marker-fern", "Noted.", "How long is it?", "And now?"], said(last(B)).map((message) => message.content))
  fate("answering after choosing another model", last(B).body.model === "echo" ? "kept" : "fails")
  fate("the change of model, when it goes back to A", (await exported(B, inB)).info.model?.id === "echo" ? "kept" : "omitted", "A would go on with the one chosen in B")
})

await variant("with a child session", null, async ({ A, B, fate, check, create, move, compare, exported, said, last }) => {
  const id = await create("Made-up mother")
  A.model.answer({ text: "I will delegate.", tool: ["subagent", { agent: "general", description: "Made-up search", prompt: "Look for it. marker-ginger" }] })
  // The child and the mother ask at the same time: none of the answers says whose it is.
  await A.say(id, "Find the supplier.")
  const [child] = await until("the child ends", async () => ((all) => all[0]?.outcome && all)(await A.api("GET", `/api/session?parentID=${id}`)))
  await until("the mother is told", async () => (await exported(A, id)).messages.some((message) => message.type === "synthetic"))
  await until("the mother ends", async () => (await exported(A, id)).messages.at(-1).type === "idle")
  const ofA = await exported(A, child.id)

  const { inB } = await move(id)
  const children = async () => (await B.api("GET", `/api/session?parentID=${inB}`)).map((info) => info.id)
  fate("the child, when only the mother is marked", (await children()).length ? "kept" : "omitted")
  await compare(id, inB)
  const told = JSON.stringify(said(last(B)))
  fate("what the child answered to the mother, for the model", told.includes('kind=\\"subagent\\"') || told.includes('kind=\\\\\\"subagent') ? "kept" : "omitted")
  fate("what was asked of the child, for the model", told.includes("marker-ginger") ? "kept" : "omitted")

  /** The model goes on with the child it knows, by the id that is written in the messages. */
  const goOn = async () => {
    B.model.answer({ text: "I will ask it.", tool: ["subagent", { agent: "general", description: "Made-up search", prompt: "Go on.", sessionID: child.id }] })
    await B.say(inB, "Ask it to go on.")
    const call = (await exported(B, inB)).messages.flatMap((message) => (Array.isArray(message.content) ? message.content : [])).findLast((part) => part.type === "tool")
    return { status: call.state.status, says: call.state.error?.message }
  }
  const alone = await goOn()
  fate("going on with that child, if it did not travel", alone.status === "completed" ? "kept" : "fails", alone.says)

  const put = (session) => B.request("POST", IMPORT, { ...session, location: { directory: B.project } })
  const orphan = withNewIDs(ofA)
  check("OpenCode refuses a child whose mother is not there", 404, (await put(orphan)).status)
  const adopted = withNewIDs(ofA)
  adopted.info.parentID = inB
  check("it takes it with its new mother", { status: 200, children: [adopted.info.id] }, { status: (await put(adopted)).status, children: await children() })
  const messages = (session) => session.messages.map(({ type, text, content }) => ({ type, text, content }))
  fate("the child, imported after its mother with new ids", isDeepStrictEqual(messages(await exported(B, adopted.info.id)), messages(ofA)) ? "kept" : "omitted")
  const renamed = await goOn()
  fate("going on with it, by the id the model knows", renamed.status === "completed" ? "kept" : "fails", renamed.says)
  check("it also takes it with the id it had", 200, (await put({ ...ofA, info: { ...ofA.info, parentID: inB } })).status)
  const named = await goOn()
  fate("going on with it, imported with the id it had", named.status === "completed" ? "kept" : "fails", named.says ?? "but A has that id already: going back would be refused")
  await sleep(1500) // the child answers in the background
})

await variant("with an answer that was cut", null, async ({ A, B, fate, check, limit, create, move, compare, exported, relay, notes, said, last }) => {
  const half = async (id, question) => {
    A.model.answer({ text: "Half of", hold: true, rest: " the answer." })
    const from = A.model.requests.length
    await A.api("POST", `/api/session/${id}/prompt`, { text: question })
    await until("the answer is halfway", () => A.model.requests.length > from)
    await sleep(1000)
  }
  const has = (session, text) => placesOf(text, session.messages).length > 0

  // Stopped by the person.
  const stopped = await create("Made-up stop")
  await half(stopped, "Tell me. marker-heather")
  await A.api("POST", `/api/session/${stopped}/interrupt`)
  await until("it stops", async () => (await exported(A, stopped)).messages.at(-1).type === "idle")
  const { inB: stoppedInB } = await move(stopped)
  fate("stopped by the person: the half that was said", has(await exported(B, stoppedInB), "Half of") ? "kept" : "omitted")
  await compare(stopped, stoppedInB)
  fate("stopped by the person: that half, for the model", JSON.stringify(said(last(B))).includes("Half of") ? "kept" : "omitted")

  // It leaves while the model is still answering.
  const going = await create("Made-up cut")
  await A.say(going, "The return period is 17 days. marker-iris")
  await half(going, "Tell me more. marker-jasmine")
  const { inB, sent } = await move(going)
  fate("still answering: the question", has(sent, "marker-jasmine") ? "kept" : "omitted")
  fate("still answering: the half that was said", has(sent, "Half of") ? "kept" : "omitted")
  const askedB = B.model.requests.length
  await B.stop()
  await B.start()
  await B.api("GET", `/api/session/${inB}/message?limit=100`)
  await sleep(4000)
  check("B does not go on by itself with the question that has no answer, not even after turning it off and on", askedB, B.model.requests.length)
  check("B answers when someone writes", "succeeded", await B.say(inB, "Go on, here."))
  check("and its model gets the question that had no answer", 1, times(last(B), "marker-jasmine"))
  await relay(B).deliver(inB)

  // A is closed with the answer halfway, and opened again. Once well closed and once killed.
  const reopened = async (id) => {
    const from = A.model.requests.length
    await A.start()
    await sleep(4000)
    const onlyOn = A.model.requests.length - from
    await A.api("GET", `/api/session/${id}/message?limit=100`)
    await sleep(3000)
    return { requests: A.model.requests.length - from, onlyByTurningItOn: onlyOn }
  }
  await A.stop()
  const relaunched = await reopened(going)
  limit("A does not go on by itself when it is opened again after closing it halfway", 0, relaunched.requests)
  const after = await exported(A, going)
  const notice = after.messages.find((message) => message.metadata?.notice === "restart")?.text
  fate("closed halfway: the half that was said, in A", has(after, "Half of") ? "kept" : "omitted")
  // B went on meanwhile, so A should only have to receive.
  await relay(A).receive("the check asks")
  const apart = notes.A.find((note) => note.what === "diverged")
  limit("what B went on with takes the place of A's version", undefined, apart?.why)
  fate("closed halfway in A and gone on in B: the handover back", apart ? "fails" : "kept", apart && `${apart.why}: A had asked the model by itself, and both versions are kept`)

  const alone = await create("Made-up restart")
  await A.say(alone, "Refunds go to the same card. marker-kale")
  await half(alone, "Tell me more. marker-lotus")
  process.kill(A.running().pid, "SIGKILL")
  await until("A is dead", () => A.pids().length === 0)
  const killed = await reopened(alone)
  limit("nor after it was killed halfway", 0, killed.requests)
  const { inB: aloneInB } = await move(alone)
  await compare(alone, aloneInB)
  fate("closed halfway and delivered after opening again: all of it, for the model", times(last(B), "marker-lotus") === 1 ? "kept" : "omitted")
  facts.relaunch = { closed: relaunched, killed, notice }
})

report.check("nothing of the lab is left on the disk", [], leftovers().filter((folder) => !older.includes(folder)))
console.log(`\nOpenCode ${facts.opencode} · ${facts.system} · Node ${facts.node}`)
for (const [name, rows] of Object.entries(table)) {
  console.log(`\n${name}`)
  for (const { what, way, seen } of rows) console.log(`   ${way.padEnd(11)} ${what}${seen ? ` (${seen})` : ""}`)
}
console.log(`\nWhen A is opened again: ${JSON.stringify(facts.relaunch)}`)
report.save({ ...facts, table, realFolders: { changed: 0, writtenByTheUsersOwnOpenCode: writtenByTheUser } })
