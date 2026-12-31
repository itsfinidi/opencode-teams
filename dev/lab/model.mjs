// What the model gets when someone writes in OpenCode: node dev/lab/model.mjs
//
// Ends with 0 if it could see what happens, whatever the verdict, and with 1 if it could not.
import { release, type } from "node:os"
import { sameVersion, until, withComputers } from "./computers.mjs"
import { evidence } from "./evidence.mjs"
import { textOf, times } from "./provider.mjs"

const report = evidence("model")
/** One per turn, to find it and count it. The made-up model never says them. */
const [FIRST, TOOL, HALF, AFTER, OTHER] = ["marker-apricot", "marker-birch", "marker-cobalt", "marker-dune", "marker-ember"]

const { result, ignored } = await withComputers({ A: { project: "work/shop" }, B: { project: "projects/laptop/shop" } }, async ({ A, B }) => {
  const version = sameVersion({ A: await A.version(), B: await B.version() })
  await Promise.all([A.start(), B.start()])
  const conversation = (computer) => computer.model.requests.filter((request) => request.kind === "conversation")
  const roles = (request) => request.body.messages.map((message) => message.role)

  // No title of its own, so OpenCode also asks for one.
  const { id } = await A.createSession()
  const message = `The return period is 17 days. ${FIRST}`
  report.check("A finishes its answer", "succeeded", await A.say(id, message))
  await until("OpenCode asks for a title", () => A.model.requests.some((request) => request.kind === "title" && request.answered))

  const first = conversation(A)[0]
  report.check("one request of the conversation in A", 1, conversation(A).length)
  report.check("the marker is in it once", 1, times(first, FIRST))
  report.check("the last message is what was written, whole", { role: "user", text: message }, { role: first.body.messages.at(-1).role, text: textOf(first.body.messages.at(-1)) })
  report.check("the request is kept whole: instructions, message and tools", { roles: ["system", "user"], tools: true }, { roles: roles(first), tools: first.body.tools.length > 0 })
  report.check("the request says which session it is of", id, first.session)
  report.check("the title is asked apart, also with the marker", [["title", 1]], A.model.requests.filter((request) => request !== first).map((request) => [request.kind, times(request, FIRST)]))
  report.check("B's model got nothing", 0, B.model.requests.length)

  const inB = (await B.createSession("Made-up session of B")).id
  const requestsOfA = A.model.requests.length
  report.check("B finishes its answer", "succeeded", await B.say(inB, `Something else. ${OTHER}`))
  report.check("B's request reaches only B's model", { A: requestsOfA, B: [["B", "conversation", 1]] }, { A: A.model.requests.length, B: B.model.requests.map((request) => [request.computer, request.kind, times(request, OTHER)]) })

  // The model asks for a tool.
  A.model.answer({ text: "Let me look.", tool: ["read", { path: "README.md" }] }, { text: "I have read it." })
  let before = conversation(A).length
  report.check("A finishes after using a tool", "succeeded", await A.say(id, `Read the guide. ${TOOL}`))
  const [asked, told, ...more] = conversation(A).slice(before)
  report.check("two requests: one before the tool and one after", { more: 0, last: ["user", "tool"] }, { more: more.length, last: [asked, told].map((request) => request && roles(request).at(-1)) })
  report.check("the second one carries what the tool read", true, textOf(told?.body.messages.at(-1)).includes("A made-up project for the checks."))
  report.check("the earlier turns are in it once and in order", { times: [1, 1], inOrder: true }, { times: [FIRST, TOOL].map((marker) => times(told, marker)), inOrder: JSON.stringify(told.body).indexOf(FIRST) < JSON.stringify(told.body).indexOf(TOOL) })

  // The model stops halfway.
  A.model.answer({ text: "Half of", hold: true, rest: " the answer." })
  const answer = async () => (await A.api("GET", `/api/session/${id}/message?limit=1&order=desc&type=assistant`))[0]
  before = conversation(A).length
  const saying = A.say(id, `Tell me more. ${HALF}`)
  saying.catch(() => {}) // if a check below throws first, this one has no one waiting
  await until("the held request arrives", () => conversation(A).length > before)
  await new Promise((done) => setTimeout(done, 1000))
  report.check("a held answer stays without finishing", { answered: false, completed: false }, { answered: conversation(A).at(-1).answered, completed: Boolean((await answer()).time.completed) })
  A.model.release()
  report.check("once released, it finishes", "succeeded", await saying)
  report.check("and the answer is whole", "Half of the answer.", (await answer()).content.map((part) => part.text).join(""))

  // OpenCode asks for a summary.
  A.model.summary = "## Objective\n- summary-of-the-lab\n\n## Next Move\n1. Carry on."
  before = A.model.requests.length
  await A.api("POST", `/api/session/${id}/compact`, {})
  const compaction = await until("the compaction ends", async () => (await A.api("GET", `/api/session/${id}/message?limit=100&order=desc`)).find((each) => each.type === "compaction" && each.status !== "running" && each.status !== "pending"))
  report.check("the summary is asked once, apart from the conversation", ["compaction"], A.model.requests.slice(before).map((request) => request.kind))
  report.check("OpenCode accepts the summary", "completed", compaction.status)
  report.check("A finishes after the compaction", "succeeded", await A.say(id, `Carry on. ${AFTER}`))
  const last = conversation(A).at(-1)
  report.check("the model now gets the summary and the new message", [1, 1], ["summary-of-the-lab", AFTER].map((text) => times(last, text)))

  const all = [...A.model.requests, ...B.model.requests]
  report.check("no request of an unknown kind", [], all.filter((request) => request.kind === "other").map((request) => request.path))
  report.check("every answer that was set was used", [0, 0], [A.model.pending(), B.model.pending()])

  const facts = (request) => ({ computer: request.computer, kind: request.kind, messages: roles(request), tools: request.body.tools?.length ?? 0, bytes: request.bytes })
  return {
    opencode: version,
    system: `${type()} ${release()} ${process.arch}`,
    node: process.version,
    client: "none: the background server and its HTTP API",
    // Without OpenCode's own instructions, that are long and not ours.
    firstRequest: { ...facts(first), body: { ...first.body, tools: first.body.tools.map((tool) => tool.function.name), messages: first.body.messages.map((each) => (each.role === "system" ? { role: "system", characters: textOf(each).length } : each)) } },
    afterCompaction: last.body.messages.filter((each) => each.role !== "system"),
    requests: all.map(facts),
  }
})

console.log(`\nOpenCode ${result.opencode} · ${result.system} · Node ${result.node}`)
console.log(`A's first request: ${JSON.stringify(result.firstRequest.body.messages)}`)
for (const { computer, kind, messages, bytes } of result.requests) console.log(`${computer} ${kind.padEnd(12)} ${String(messages.length).padStart(2)} messages ${String(bytes).padStart(6)} bytes`)
report.save({ ...result, realFolders: { changed: 0, writtenByTheUsersOwnOpenCode: ignored.length } })
