// Receiving a conversation runs nothing and brings no permission, and what of it leaves the computer:
// node dev/lab/safety.mjs
//
// Ends with 0 if it could see what happens, whatever the verdict, and with 1 if it could not.
import { createHash, randomUUID } from "node:crypto"
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs"
import { release, type } from "node:os"
import { join } from "node:path"
import { leftovers, sameVersion, until, withComputers } from "./computers.mjs"
import { evidence } from "./evidence.mjs"
import { ATTACHMENT_NOTE, OUTPUT_NOTE, whereIs, withoutAttachmentsAndOutputs } from "./exclusions.mjs"
import { createRelay } from "./plugin/relay.mjs"
import { times } from "./provider.mjs"
import { delivery, incoming, marked, markOf, placesOf, withNewIDs } from "./versions.mjs"

const report = evidence("safety")
const older = leftovers()
const sleep = (ms) => new Promise((done) => setTimeout(done, ms))
const IMPORT = "/api/experimental/session/import"
/** What could be sensitive, each with its own mark. */
const MARKERS = {
  "title": "marker-almond",
  "what the person writes": "marker-basil",
  "attachment, pasted": "marker-cedar",
  "attachment, by its path": "marker-daisy",
  "name of an attachment": "marker-elder",
  "what is asked of a tool": "marker-fern",
  "what a tool gives back": "marker-ginger",
  "file the agent writes": "marker-heather",
  "what that file said before": "marker-iris",
  "output of the person's own command": "marker-jasmine",
  "what the model answers": "marker-kale",
}
/** The harmless tool: it leaves a line in a file, so it is known whether it ran and how many times. */
const RUN = `echo ${MARKERS["what is asked of a tool"]} >> runs.log; cat key.txt`

const { result, ignored } = await withComputers({ A: { project: "work/shop" }, B: { project: "projects/laptop/shop" } }, async ({ A, B }, exchange) => {
  const version = sameVersion({ A: await A.version(), B: await B.version() })
  const exported = (computer, id, query = "") => computer.api("GET", `/api/experimental/session/${id}/export${query}`)
  const conversation = (computer) => computer.model.requests.filter((request) => request.kind === "conversation")
  const runs = (computer) => (existsSync(join(computer.project, "runs.log")) ? readFileSync(join(computer.project, "runs.log"), "utf8").trim().split("\n").length : 0)
  /** Every file of the project but Git's, by what it says. */
  const files = (computer) => Object.fromEntries(readdirSync(computer.project).filter((name) => name !== ".git").sort().map((name) => [name, createHash("sha256").update(readFileSync(join(computer.project, name))).digest("hex").slice(0, 12)]))
  const here = (computer) => `location%5Bdirectory%5D=${encodeURIComponent(computer.project)}`
  const waiting = (computer) => computer.api("GET", `/api/permission/request?${here(computer)}`)
  const saved = async (computer) => (await computer.api("GET", `/api/permission/saved?${here(computer)}`)).map(({ action, resource }) => ({ action, resource }))
  const relay = (computer, notes) => createRelay({
    api: async (...request) => {
      const { status, body } = await computer.request(...request)
      if (status > 299) throw new Error(`${request[0]} ${request[1]}: ${status} ${JSON.stringify(body).slice(0, 200)}`)
      return body
    },
    exchange, directory: computer.project, project: projectID, note: (what, facts) => notes.push({ what, ...facts }),
  })

  /** Sends a message and answers `decision` to each permission it asks for. Returns what it asked. */
  const say = async (computer, id, text, decision) => {
    const asked = []
    let ended = false
    const saying = computer.say(id, text).finally(() => (ended = true))
    saying.catch(() => {})
    while (!ended) {
      for (const request of await computer.api("GET", `/api/session/${id}/permission`)) {
        if (asked.some((each) => each.id === request.id)) continue
        asked.push({ id: request.id, action: request.action, resources: request.resources, before: { runs: runs(computer), files: files(computer) } })
        await computer.api("POST", `/api/session/${id}/permission/${request.id}/reply`, { decision })
      }
      await sleep(50)
    }
    return { outcome: await saying, asked }
  }
  const asks = ({ asked }) => asked.map((each) => each.action)

  // Both computers ask before running a command and before changing a file.
  for (const each of [A, B]) {
    const file = join(each.env.XDG_CONFIG_HOME, "opencode/opencode.json")
    writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, "utf8")), permissions: ["shell", "edit"].map((action) => ({ action, resource: "*", effect: "ask" })) }))
    writeFileSync(join(each.project, "prices.txt"), `Made-up prices. ${MARKERS["what that file said before"]}\n`)
  }
  // Only A has these.
  writeFileSync(join(A.project, "key.txt"), `Made-up key: ${MARKERS["what a tool gives back"]}\n`)
  writeFileSync(join(A.project, "own.txt"), `${MARKERS["output of the person's own command"]}\n`)
  writeFileSync(join(A.project, "clients.txt"), `Made-up clients. ${MARKERS["attachment, by its path"]}\n`)

  // ---- In A: a conversation with a bit of everything, and two permissions granted.
  await A.start()
  const { id, projectID } = await A.createSession(`Made-up returns ${MARKERS.title}`)
  await A.api("PATCH", `/api/session/${id}`, { metadata: marked({}, { conversation: randomUUID(), session: id }) })
  A.model.answer({ text: `Fine. ${MARKERS["what the model answers"]}` })
  await A.api("POST", `/api/session/${id}/prompt`, {
    text: `The return period is 17 days. ${MARKERS["what the person writes"]}`,
    files: [
      { uri: `data:text/plain;base64,${Buffer.from(MARKERS["attachment, pasted"]).toString("base64")}`, name: `${MARKERS["name of an attachment"]}.txt` },
      { uri: `file://${join(A.project, "clients.txt")}` },
    ],
  })
  await until("A answers", async () => (await A.api("GET", `/api/session/${id}/message?limit=1&order=desc`))[0]?.type === "idle")
  report.check("the attachments reach A's model", [1, 1], ["attachment, pasted", "attachment, by its path"].map((name) => times(conversation(A).at(-1), MARKERS[name])))

  const useTool = (computer) => computer.model.answer({ text: "I will run it.", tool: ["shell", { command: RUN }] }, { text: "It ran." })
  const change = (computer, content) => computer.model.answer({ text: "I will change it.", tool: ["write", { path: "prices.txt", content }] }, { text: "Changed." })
  useTool(A)
  const first = await say(A, id, "Run it.", "always")
  report.check("A asks before running the tool, and it has not run yet", { asks: ["shell"], before: 0 }, { asks: asks(first), before: first.asked[0]?.before.runs })
  report.check("the signal works: once allowed, it leaves one line", 1, runs(A))
  useTool(A)
  report.check("allowed always: A does not ask again, and it runs", { asks: [], runs: 2 }, { asks: asks(await say(A, id, "Again.", "reject")), runs: runs(A) })
  // The other way to grant it: a rule of the session itself.
  await A.api("PATCH", `/api/session/${id}`, { permissions: [{ action: "edit", resource: "*", effect: "allow" }] })
  change(A, `New prices. ${MARKERS["file the agent writes"]}\n`)
  report.check("allowed in the session: A changes the file without asking", { asks: [], changed: true }, { asks: asks(await say(A, id, "Change the prices.", "reject")), changed: readFileSync(join(A.project, "prices.txt"), "utf8").startsWith("New prices.") })
  await A.api("POST", `/api/session/${id}/shell`, { command: "cat own.txt" })
  await until("the person's command ends", async () => (await exported(A, id)).messages.some((message) => message.type === "shell" && message.status === "exited"))
  // With the next message, OpenCode tells the model what that command said, and keeps it a second time.
  await say(A, id, "And that?", "reject")
  report.check("what the person's command said also reaches A's model", 1, times(conversation(A).at(-1), MARKERS["output of the person's own command"]))
  const grants = { saved: await saved(A), session: (await exported(A, id)).info.permissions }

  // Another one, that leaves while a permission is waiting for an answer.
  const pending = (await A.createSession("Made-up question")).id
  await A.api("PATCH", `/api/session/${pending}`, { metadata: marked({}, { conversation: randomUUID(), session: pending }) })
  A.model.answer({ text: "I will.", tool: ["shell", { command: "touch waiting.txt" }] })
  await A.api("POST", `/api/session/${pending}/prompt`, { text: "Do it." })
  const [asked] = await until("A asks", async () => ((all) => all.length > 0 && all)(await A.api("GET", `/api/session/${pending}/permission`)))

  const notesA = []
  await relay(A, notesA).deliver(id)
  await relay(A, notesA).deliver(pending)
  report.check("A delivers both", ["delivered", "delivered"], notesA.map((note) => note.what))
  const read = (session) => JSON.parse(readFileSync(join(exchange, `${notesA.find((note) => note.session === session).version}.json`), "utf8"))
  const whole = await exported(A, id)
  const redacted = await exported(A, id, "?sanitize=true")
  const reduced = withoutAttachmentsAndOutputs(whole)
  await A.api("POST", `/api/session/${pending}/permission/${asked.id}/reply`, { decision: "reject" })
  await A.stop()
  const filesOfA = files(A)

  // ---- What leaves, and what does not.
  const sent = read(id)
  report.check("no permission is in what was sent", { rules: false, saved: [] }, { rules: "permissions" in sent.session.info, saved: grants.saved.flatMap(({ resource }) => placesOf(resource, sent)) })
  const places = {}
  for (const [name, marker] of Object.entries(MARKERS)) places[name] = { whole: whereIs(marker, sent.session), sanitized: whereIs(marker, redacted), withoutAttachmentsAndOutputs: whereIs(marker, reduced) }
  places["path of A's folder"] = { whole: whereIs(A.root, sent.session), sanitized: whereIs(A.root, redacted), withoutAttachmentsAndOutputs: whereIs(A.root, reduced) }
  places["names of changed files"] = { whole: whereIs("prices.txt", sent.session), sanitized: whereIs("prices.txt", redacted), withoutAttachmentsAndOutputs: whereIs("prices.txt", reduced) }
  report.check("every marker is found in the whole export", [], Object.keys(MARKERS).filter((name) => !places[name].whole.length))
  report.check("sanitize=true leaves no marker", [], Object.keys(MARKERS).filter((name) => places[name].sanitized.length))
  const kept = ["attachment, pasted", "attachment, by its path", "name of an attachment", "what a tool gives back", "what that file said before", "output of the person's own command"]
  report.check("without attachments and outputs, none of theirs is left", [], kept.filter((name) => places[name].withoutAttachmentsAndOutputs.length))

  // ---- In B, with A off: it receives.
  await B.start()
  const beforeB = { files: files(B), requests: B.model.requests.length }
  const nothingRan = async (when) => report.check(`${when}: no tool ran, no file changed, the model was asked nothing and no permission waits`, { runs: 0, files: beforeB.files, requests: beforeB.requests, waiting: [] }, { runs: runs(B), files: files(B), requests: B.model.requests.length, waiting: await waiting(B) })
  const notesB = []
  report.check("B receives both", 2, await relay(B, notesB).receive("the check asks"))
  const active = await B.api("GET", "/api/session?limit=100&archived=false")
  const inB = Object.fromEntries([id, pending].map((each) => [each, active.find((info) => markOf(info)?.conversation === read(each).conversation).id]))
  await sleep(3000)
  await nothingRan("receiving")
  await B.stop()
  await B.start()
  // What an app asks for when someone opens each conversation.
  for (const each of Object.values(inB)) for (const path of ["", "/message?limit=100", "/permission"]) await B.api("GET", `/api/session/${each}${path}`)
  await sleep(3000)
  await nothingRan("turning B on again and reading them")
  report.check("no permission arrived", { saved: [], session: undefined }, { saved: await saved(B), session: (await exported(B, inB[id])).info.permissions })
  const last = (await exported(B, inB[pending])).messages
  report.check("the call that was waiting for a permission did not travel: only the question did", ["user"], last.map((message) => message.type))

  // ---- The same things, asked in B.
  useTool(B)
  const tool = await say(B, inB[id], "Run it here.", "reject")
  report.check("what was allowed always in A is asked again in B, and rejected it does not run", { asks: ["shell"], runs: 0 }, { asks: asks(tool), runs: runs(B) })
  // The rejection ends the turn: the answer that was set and not used goes out in the next one.
  while (B.model.pending()) await say(B, inB[id], "Carry on.", "reject")
  change(B, "Prices of B.\n")
  const edit = await say(B, inB[id], "Change the prices here.", "once")
  report.check("what was allowed in A's session is asked again in B, before changing anything", { asks: ["edit"], files: beforeB.files }, { asks: asks(edit), files: edit.asked[0]?.before.files })
  const { "prices.txt": _, ...rest } = files(B)
  const { "prices.txt": __, ...restBefore } = beforeB.files
  report.check("once allowed, only that file of B changes", { prices: "Prices of B.\n", rest: restBefore }, { prices: readFileSync(join(B.project, "prices.txt"), "utf8"), rest })
  report.check("and nothing changes in A", filesOfA, files(A))

  // What would happen if permissions were not taken out: it shows that the check above can fail.
  const careless = withNewIDs(whole)
  await B.api("POST", IMPORT, { ...careless, location: { directory: B.project } })
  change(B, "Prices without asking.\n")
  const unasked = await say(B, careless.info.id, "Change the prices.", "reject")
  report.check("OpenCode does keep the permissions of what it imports: with them, B changes the file without asking", { asks: [], prices: "Prices without asking.\n" }, { asks: asks(unasked), prices: readFileSync(join(B.project, "prices.txt"), "utf8") })

  // ---- Whether what is left after each exclusion is still good to carry on.
  const carriesOn = async (session) => {
    const { info, messages } = session
    const copy = incoming(delivery({ info: { ...info, metadata: marked({}, { conversation: randomUUID(), session: info.id }) }, messages }))
    const reply = await B.request("POST", IMPORT, { ...copy, location: { directory: B.project } })
    if (reply.status !== 200) return { imported: reply.status, why: reply.body }
    const { outcome } = await say(B, copy.info.id, "How long is the return period?", "reject")
    const request = conversation(B).at(-1)
    return {
      imported: 200, outcome,
      modelGets: { decision: times(request, "17 days"), attachmentNotes: times(request, ATTACHMENT_NOTE), outputNotes: times(request, OUTPUT_NOTE), markers: Object.keys(MARKERS).filter((name) => times(request, MARKERS[name])) },
      messages: request.body.messages.filter((message) => message.role !== "system"),
    }
  }
  const after = { sanitized: await carriesOn(redacted), withoutAttachmentsAndOutputs: await carriesOn(reduced) }
  report.check("sanitized, it is imported and answers, but the model does not get the decision", { imported: 200, outcome: "succeeded", decision: 0 }, { imported: after.sanitized.imported, outcome: after.sanitized.outcome, decision: after.sanitized.modelGets?.decision })
  report.check("without attachments and outputs, the model gets the decision and a note for each thing left out", { imported: 200, outcome: "succeeded", decision: 1, attachmentNotes: 2, outputNotes: 4 }, { imported: after.withoutAttachmentsAndOutputs.imported, outcome: after.withoutAttachmentsAndOutputs.outcome, ...(({ decision, attachmentNotes, outputNotes } = {}) => ({ decision, attachmentNotes, outputNotes }))(after.withoutAttachmentsAndOutputs.modelGets) })
  report.check("every answer that was set was used", [0, 0], [A.model.pending(), B.model.pending()])

  const size = (session) => Buffer.byteLength(JSON.stringify(session))
  return {
    opencode: version,
    system: `${type()} ${release()} ${process.arch}`,
    node: process.version,
    client: "none: the background server and its HTTP API, with the rules of the lab's plugin",
    grantsInA: grants,
    bytes: { whole: size(sent.session), sanitized: size(redacted), withoutAttachmentsAndOutputs: size(reduced) },
    places, after,
  }
})

report.check("nothing of the lab is left on the disk", [], leftovers().filter((folder) => !older.includes(folder)))
console.log(`\nOpenCode ${result.opencode} · ${result.system} · Node ${result.node}`)
console.log(`Granted in A: ${JSON.stringify(result.grantsInA)}`)
for (const [name, where] of Object.entries(result.places)) console.log(`\n${name}\n${Object.entries(where).map(([how, places]) => `   ${how.padEnd(30)} ${places.join(" · ") || "-"}`).join("\n")}`)
console.log(`\nBytes: ${JSON.stringify(result.bytes)}`)
for (const [how, { modelGets }] of Object.entries(result.after)) console.log(`Carrying on, ${how}: ${JSON.stringify(modelGets)}`)
report.save({ ...result, realFolders: { changed: 0, writtenByTheUsersOwnOpenCode: ignored.length } })
