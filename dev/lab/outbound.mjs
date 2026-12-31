// A conversation goes from A to B with A off, and OpenCode is asked to take it back:
// node dev/lab/outbound.mjs
//
// Ends with 0 if it could see what happens, whatever the verdict, and with 1 if it could not.
import { readFileSync, writeFileSync } from "node:fs"
import { release, type } from "node:os"
import { join } from "node:path"
import { leftovers, sameVersion, withComputers } from "./computers.mjs"
import { evidence } from "./evidence.mjs"
import { textOf, times } from "./provider.mjs"

const report = evidence("outbound")
const older = leftovers()
/** One per turn, to find it and count it. The made-up model never says them. */
const [AGREED, READ, ASKED, CHANGED] = ["marker-fennel", "marker-garnet", "marker-hazel", "marker-indigo"]
const IMPORT = "/api/experimental/session/import"

/** Where `text` is inside `value`, as paths such as `2.content.0.text`. */
function placesOf(text, value, at = []) {
  if (typeof value === "string") return value.includes(text) ? [at.join(".")] : []
  if (value === null || typeof value !== "object") return []
  return Object.entries(value).flatMap(([key, each]) => placesOf(text, each, [...at, key]))
}

/** Another valid id: the same one with its last character changed. */
const otherID = (id) => id.slice(0, -1) + (id.endsWith("0") ? "1" : "0")

const { result, ignored } = await withComputers({ A: { project: "work/shop" }, B: { project: "projects/laptop/shop" } }, async ({ A, B }, exchange) => {
  const version = sameVersion({ A: await A.version(), B: await B.version() })
  const conversation = (computer) => computer.model.requests.filter((request) => request.kind === "conversation")
  const listed = async (computer) => (await computer.api("GET", "/api/session?limit=100")).map((session) => session.id)
  /** All that OpenCode says of a session. */
  const whole = async (computer, id) => ({ info: await computer.api("GET", `/api/session/${id}`), messages: await computer.api("GET", `/api/session/${id}/message?limit=100&order=asc`) })
  /** Exports to the exchange folder, the only thing both computers share. */
  const deliver = async (computer, id) => {
    const file = join(exchange, `from-${computer.name}.json`)
    writeFileSync(file, JSON.stringify(await computer.api("GET", `/api/experimental/session/${id}/export`)))
    return file
  }
  const received = (file) => JSON.parse(readFileSync(file, "utf8"))

  // In A: the agreement, and a turn that leaves a path of A inside the messages.
  await A.start()
  const { id } = await A.createSession("Made-up returns")
  report.check("A finishes the agreement", "succeeded", await A.say(id, `The return period is 17 days. ${AGREED}`))
  A.model.answer({ text: "Let me look.", tool: ["read", { path: join(A.project, "README.md") }] }, { text: "I have read it." })
  report.check("A finishes after using a tool", "succeeded", await A.say(id, `Read the guide. ${READ}`))
  const original = await whole(A, id)
  const lastInA = conversation(A).at(-1)
  const outbound = await deliver(A, id)
  report.check("the export carries every message of A, as they are", original.messages, received(outbound).messages)
  await A.stop()
  report.check("A off: no process of it is left", [], A.pids())

  // In B, with A off.
  await B.start()
  report.check("B has no session before receiving", [], await listed(B))
  const sent = received(outbound)
  const arrival = await B.request("POST", IMPORT, { ...sent, location: { directory: B.project } })
  if (arrival.status !== 200) throw new Error(`B does not take the session: ${arrival.status} ${JSON.stringify(arrival.body).slice(0, 300)}`)
  const inB = await whole(B, id)
  report.check("B has it with the same id, in its own copy of the project", { sessions: [id], directory: B.project }, { sessions: await listed(B), directory: inB.info.location.directory })
  report.check("its messages are the same as in A, ids included", original.messages, inB.messages)

  const question = `How long is the return period? ${ASKED}`
  report.check("B finishes its answer", "succeeded", await B.say(id, question))
  report.check("A is still off", [], A.pids())
  const [asked, ...more] = conversation(B)
  report.check("B's model gets one request, of this session", { more: 0, session: id }, { more: more.length, session: asked?.session })
  report.check("the agreement of 17 days is in it once, and so is the question", [1, 1, 1], ["The return period is 17 days.", AGREED, ASKED].map((text) => times(asked, text)))
  // System messages are each computer's own instructions.
  const said = (request) => request.body.messages.filter((message) => message.role !== "system")
  report.check("it is what A's model got, then A's last answer and the question", [...said(lastInA), { role: "assistant", content: "I have read it." }, { role: "user", content: question }], said(asked))
  const instructions = asked.body.messages.filter((message) => message.role === "system").map(textOf).join("\n")
  report.check("the instructions name B's project and nothing of A", { B: true, A: false }, { B: instructions.includes(B.project), A: instructions.includes(A.root) })

  // Something new to take back.
  report.check("B finishes the change", "succeeded", await B.say(id, `Make it 21 days. ${CHANGED}`))
  const inbound = await deliver(B, id)
  report.check("B's export has the change", 1, placesOf(CHANGED, received(inbound).messages).length)
  await B.stop()

  // Back in A.
  await A.start()
  report.check("A on again: its session is as it was", original, await whole(A, id))
  const back = { ...received(inbound), location: { directory: A.project } }
  const requestsOfA = A.model.requests.length
  const sameID = await A.request("POST", IMPORT, back)
  report.check("A refuses the session it already has", 409, sameID.status)
  report.check("and its session is as it was", original, await whole(A, id))
  const renamed = await A.request("POST", IMPORT, { ...back, info: { ...back.info, id: otherID(id) } })
  report.check("A also refuses it with only the session's id changed", 409, renamed.status)
  report.check("and its session is as it was, the only one", { session: original, sessions: [id] }, { session: await whole(A, id), sessions: await listed(A) })
  report.check("A's model was asked nothing meanwhile", requestsOfA, A.model.requests.length)

  const size = (file) => ({ messages: received(file).messages.length, bytes: readFileSync(file).length })
  const changed = Object.keys({ ...original.info, ...inB.info }).filter((key) => JSON.stringify(original.info[key]) !== JSON.stringify(inB.info[key]))
  return {
    opencode: version,
    system: `${type()} ${release()} ${process.arch}`,
    node: process.version,
    client: "none: the background server and its HTTP API",
    exports: { fromA: size(outbound), fromB: size(inbound) },
    refusals: { sameID, onlySessionIDChanged: renamed },
    // Paths of A that arrive in B inside the messages. They are left as they are.
    pathsOfA: placesOf(A.root, inB.messages).map((place) => `${inB.messages[place.split(".")[0]].type}: ${place}`),
    changedOnArrival: Object.fromEntries(changed.map((key) => [key, { A: original.info[key], B: inB.info[key] }])),
    requestInB: said(asked),
  }
})

report.check("nothing of the lab is left on the disk", [], leftovers().filter((folder) => !older.includes(folder)))
console.log(`\nOpenCode ${result.opencode} · ${result.system} · Node ${result.node}`)
console.log(`B's model got, with A off: ${JSON.stringify(result.requestInB)}`)
for (const [what, { status, body }] of Object.entries(result.refusals)) console.log(`A's reply, ${what}: ${status} ${JSON.stringify(body)}`)
console.log(`Paths of A inside the messages in B: ${JSON.stringify(result.pathsOfA)}`)
console.log(`Changed on arrival: ${JSON.stringify(result.changedOnArrival)}`)
report.save({ ...result, realFolders: { changed: 0, writtenByTheUsersOwnOpenCode: ignored.length } })
