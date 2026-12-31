// A conversation goes A → B → A → B with only one computer on at a time. Each time it is imported as
// another session, it is checked, and only then the earlier one is archived: node dev/lab/handover.mjs
//
// Ends with 0 if it could see what happens, whatever the verdict, and with 1 if it could not.
import { randomUUID } from "node:crypto"
import { readFileSync, writeFileSync } from "node:fs"
import { release, type } from "node:os"
import { join } from "node:path"
import { leftovers, sameVersion, until, withComputers } from "./computers.mjs"
import { evidence } from "./evidence.mjs"
import { times } from "./provider.mjs"
import { delivery, fingerprint, incoming, MARK, marked, markOf, movedOn, newID, placesOf, withNewIDs } from "./versions.mjs"

const report = evidence("handover")
const older = leftovers()
const IMPORT = "/api/experimental/session/import"
/** Each decision carries a marker, to find it and count it. The made-up model never says them. */
const DECISIONS = ["The return period is 17 days. marker-juniper", "Make it 21 days. marker-kelp", "Refunds go to the same card. marker-lotus"]
/** A setting of someone else in the session's metadata, that has to stay. */
const OTHER = { "made-up-plugin": { colour: "green" } }
const rule = (computer) => [{ action: "read", resource: `made-up-${computer.name}/*`, effect: "allow" }]

const { result, ignored } = await withComputers({ A: { project: "work/shop" }, B: { project: "projects/laptop/shop" } }, async ({ A, B }, exchange) => {
  const version = sameVersion({ A: await A.version(), B: await B.version() })
  const conversation = (computer) => computer.model.requests.filter((request) => request.kind === "conversation")
  const said = (request) => request.body.messages.filter((message) => message.role !== "system")
  const exported = (computer, id) => computer.api("GET", `/api/experimental/session/${id}/export`)
  const listed = (computer, archived) => computer.api("GET", `/api/session?limit=100&archived=${archived}`)
  const update = (computer, id, change) => computer.api("PATCH", `/api/session/${id}`, change)
  const idsOf = ({ info, messages }) => [info.id, ...messages.map((message) => message.id)]
  const hops = []

  /** Leaves a new version in the exchange folder and notes in the session which one it is. */
  const deliver = async (computer, id, previous) => {
    const session = await exported(computer, id)
    const sent = delivery(session, previous)
    writeFileSync(join(exchange, `${sent.version}.json`), JSON.stringify(sent))
    await update(computer, id, { metadata: marked(session.info.metadata, { conversation: sent.conversation, version: sent.version, fingerprint: sent.fingerprint, session: id }) })
    report.check(`${computer.name} delivers: its session is up to date with what it sent`, false, movedOn(await exported(computer, id)))
    return sent.version
  }

  /** One handover in `computer`, that has just been turned on. Returns the new session's id. */
  const receive = async (computer, name) => {
    const hop = `${hops.length + 1}, in ${computer.name}`
    const arrived = JSON.parse(readFileSync(join(exchange, `${name}.json`), "utf8"))
    const asked = computer.model.requests.length
    const began = performance.now()
    const active = await listed(computer, false)
    const old = active.find((info) => markOf(info)?.conversation === arrived.conversation)
    const local = old && (await exported(computer, old.id))
    if (local) {
      report.check(`${hop}: the local version has not moved on and is an earlier one`, { movedOn: false, earlier: true }, { movedOn: movedOn(local), earlier: arrived.earlier.includes(markOf(local.info).version) })
      if (movedOn(local)) throw new Error(`${hop}: both computers moved on, this is not a handover`)
    }

    const copy = incoming(arrived, local)
    const reply = await computer.request("POST", IMPORT, { ...copy, location: { directory: computer.project } })
    if (reply.status !== 200) throw new Error(`${hop}: OpenCode does not take the copy: ${reply.status} ${JSON.stringify(reply.body).slice(0, 300)}`)
    const id = copy.info.id
    const now = await exported(computer, id)
    const complete = report.check(`${hop}: the copy says the same as what was sent`, arrived.fingerprint, fingerprint(now))
    if (!complete) throw new Error(`${hop}: the copy is not complete, the earlier version is not archived`)
    // The mark goes with the archiving: an archived version is never delivered.
    if (local) await update(computer, old.id, { archived: true, metadata: marked(local.info.metadata) })
    const took = Math.round(performance.now() - began)

    report.check(`${hop}: receiving asks the model nothing`, asked, computer.model.requests.length)
    report.check(`${hop}: the only active session is the new one`, [id], (await listed(computer, false)).map((info) => info.id))
    report.check(`${hop}: it is in this computer's copy of the project`, computer.project, now.info.location.directory)
    report.check(`${hop}: no id of the version that was sent is left in it`, [], idsOf(arrived.session).flatMap((each) => placesOf(each, now)))
    report.check(`${hop}: its metadata has the version, and what was not ours`, { ...OTHER, [MARK]: { conversation: arrived.conversation, version: name, fingerprint: arrived.fingerprint, session: id } }, now.info.metadata)
    report.check(`${hop}: no permissions were sent`, false, "permissions" in arrived.session.info)
    report.check(`${hop}: its permissions are the ones the local version had`, local?.info.permissions, now.info.permissions)
    if (local) {
      const after = await exported(computer, old.id)
      report.check(`${hop}: the earlier version is archived and without its mark`, { archived: true, metadata: OTHER }, { archived: Boolean(after.info.time.archived), metadata: after.info.metadata })
      report.check(`${hop}: and it is whole, with every message as it was`, local.messages, after.messages)
    }
    hops.push({ in: computer.name, session: id, archived: old?.id, messages: now.messages.length, bytes: Buffer.byteLength(JSON.stringify(arrived)), milliseconds: took })
    return id
  }

  /** Asks without saying the answer, and looks at what the model gets. */
  const ask = async (computer, id, question, decided, before, lastAnswer) => {
    const hop = `${hops.length}, in ${computer.name}`
    const from = conversation(computer).length
    report.check(`${hop}: it finishes its answer`, "succeeded", await computer.say(id, question))
    const [request, ...more] = conversation(computer).slice(from)
    const places = decided.map((decision) => JSON.stringify(request.body).indexOf(decision))
    report.check(`${hop}: the model gets every decision so far, once each and in order`, { requests: 1, times: decided.map(() => 1), inOrder: true }, { requests: 1 + more.length, times: decided.map((decision) => times(request, decision)), inOrder: places.every((place, i) => place > (places[i - 1] ?? -1)) })
    report.check(`${hop}: it is all the other computer's model got, its last answer and the question, and nothing else`, [...said(before), { role: "assistant", content: lastAnswer }, { role: "user", content: question }], said(request))
    hops.at(-1).modelGets = said(request)
  }
  const decide = async (computer, id, decision) => {
    report.check(`${computer.name} finishes: ${decision}`, "succeeded", await computer.say(id, decision))
    return conversation(computer).at(-1)
  }

  // In A: the first decision and a turn that uses a tool.
  await A.start()
  const first = (await A.api("POST", "/api/session", { title: "Made-up returns", location: { directory: A.project }, permissions: rule(A), metadata: OTHER })).id
  report.check("a session is born unmarked", undefined, markOf((await exported(A, first)).info))
  await update(A, first, { metadata: marked(OTHER, { conversation: randomUUID(), session: first }) })
  await decide(A, first, DECISIONS[0])
  A.model.answer({ text: "Let me look.", tool: ["read", { path: "README.md" }] }, { text: "I have read it." })
  let last = await decide(A, first, "Read the guide.")
  const v1 = await deliver(A, first)
  await A.stop()

  await B.start()
  const inB = await receive(B, v1)
  await ask(B, inB, "How long is the return period?", DECISIONS.slice(0, 1), last, "I have read it.")
  await update(B, inB, { permissions: rule(B) })
  last = await decide(B, inB, DECISIONS[1])
  const read = (name) => JSON.parse(readFileSync(join(exchange, `${name}.json`), "utf8"))
  const v2 = await deliver(B, inB, read(v1))
  await B.stop()

  await A.start()
  const backInA = await receive(A, v2)
  await ask(A, backInA, "How long is it now, and how long was it before?", DECISIONS.slice(0, 2), last, "Noted.")
  last = await decide(A, backInA, DECISIONS[2])
  const v3 = await deliver(A, backInA, read(v2))
  report.check("A keeps its two versions, one of them archived", { active: [backInA], archived: [first] }, { active: (await listed(A, false)).map((info) => info.id), archived: (await listed(A, true)).map((info) => info.id) })
  await A.stop()

  await B.start()
  const backInB = await receive(B, v3)
  await ask(B, backInB, "What have we decided?", DECISIONS, last, "Noted.")
  report.check("B keeps its two versions, one of them archived", { active: [backInB], archived: [inB] }, { active: (await listed(B, false)).map((info) => info.id), archived: (await listed(B, true)).map((info) => info.id) })
  report.check("the last delivery knows the earlier versions, in order", [v1, v2], read(v3).earlier)

  // What a fork takes with it, and what PATCH does with the metadata.
  const parent = (await exported(B, backInB)).info
  const fork = (await B.api("POST", `/api/session/${backInB}/fork`, {})).id
  const forked = await exported(B, fork)
  report.check("a fork takes the mark with it, but it is another session's: it counts as unmarked", { taken: parent.metadata[MARK], mark: undefined }, { taken: forked.info.metadata?.[MARK], mark: markOf(forked.info) })
  await update(B, fork, { metadata: { added: true } })
  const patched = (await exported(B, fork)).info.metadata
  await update(B, fork, { title: "Made-up fork" })
  const untouched = (await exported(B, fork)).info.metadata

  // Where OpenCode writes the id of a message or a session, apart from its own `id`.
  const own = (session) => idsOf(session).flatMap((id) => placesOf(id, session)).filter((place) => place !== "info.id" && !/^messages\.\d+\.id$/.test(place)).map((place) => place.replace(/^messages\.(\d+)/, (_, i) => `${session.messages[i].type}`))
  const foreign = (session) => ["ses_", "msg_"].flatMap((start) => placesOf(start, session)).filter((place) => place !== "info.id" && !/^messages\.\d+\.id$/.test(place) && !place.includes(`metadata.${MARK}`))
  B.model.answer({ text: "A long answer. ".repeat(20) })
  await B.say(fork, "Tell me more.")
  await B.api("POST", `/api/session/${fork}/compact`, {})
  const compaction = await until("the compaction ends", async () => (await exported(B, fork)).messages.find((each) => each.type === "compaction"))
  report.check("the compaction of the fork ends well", "completed", compaction.status)
  await B.say(fork, "Carry on.")
  last = await decide(B, fork, "Never mind this one.")
  const undone = (await exported(B, fork)).messages.findLast((message) => message.type === "user")
  await B.api("POST", `/api/session/${fork}/revert/stage`, { messageID: undone.id, files: false })
  const hard = await exported(B, fork)
  const renamed = withNewIDs(hard)
  // As it would be on the other computer, where the session it comes from does not exist.
  if (renamed.info.fork) renamed.info.fork = { ...renamed.info.fork, sessionID: newID("ses") }
  const reply = await B.request("POST", IMPORT, { ...renamed, location: { directory: B.project } })
  const copied = reply.status === 200 ? await exported(B, renamed.info.id) : undefined
  report.check("a forked, compacted and partly undone session can also be copied, and says the same", { status: 200, fingerprint: fingerprint(hard) }, { status: reply.status, fingerprint: copied && fingerprint(copied) })
  report.check("and no id of the original is left in the copy", [], copied ? idsOf(hard).flatMap((id) => placesOf(id, copied)) : undefined)

  if (copied) {
    // The undo does not travel, so the undone message is there again.
    const question = "Where were we?"
    report.check("the copy finishes its answer", "succeeded", await B.say(copied.info.id, question))
    report.check("its model gets what the original's got: the summary and the messages kept beside it", [...said(last), { role: "assistant", content: "Noted." }, { role: "user", content: question }], said(conversation(B).at(-1)))
  }

  return {
    opencode: version,
    system: `${type()} ${release()} ${process.arch}`,
    node: process.version,
    client: "none: the background server and its HTTP API",
    hops,
    patchMetadata: { sent: { added: true }, before: forked.info.metadata, after: patched, afterChangingOnlyTheTitle: untouched },
    fork: { permissions: { parent: parent.permissions, fork: forked.info.permissions }, fork: forked.info.fork, title: forked.info.title, parentID: forked.info.parentID },
    references: { toItself: own(hard), toAny: foreign(hard), compaction: compaction.metadata },
    stagedUndo: { original: hard.info.revert, copy: copied?.info.revert, undoneMessageInCopy: copied ? placesOf(undone.text, copied.messages).length : undefined },
    forkOfASessionThatIsNotThere: copied?.info.fork,
  }
})

report.check("nothing of the lab is left on the disk", [], leftovers().filter((folder) => !older.includes(folder)))
console.log(`\nOpenCode ${result.opencode} · ${result.system} · Node ${result.node}`)
for (const { modelGets, ...hop } of result.hops) console.log(`${JSON.stringify(hop)}\n   the model gets: ${modelGets.map((message) => `${message.role}: ${JSON.stringify(message.content)}`).join(" | ")}`)
for (const name of ["patchMetadata", "fork", "references", "stagedUndo", "forkOfASessionThatIsNotThere"]) console.log(`${name}: ${JSON.stringify(result[name])}`)
report.save({ ...result, realFolders: { changed: 0, writtenByTheUsersOwnOpenCode: ignored.length } })
