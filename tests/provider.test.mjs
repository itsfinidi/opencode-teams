// The lab's made-up model, without running OpenCode.
import assert from "node:assert/strict"
import { test } from "node:test"
import { kindOf, startProvider, times } from "../dev/lab/provider.mjs"

const tools = [{ type: "function", function: { name: "read" } }]
const user = (content) => ({ role: "user", content })

async function start(t) {
  const provider = await startProvider({ name: "A" })
  t.after(() => provider.close())
  const ask = (body, options = {}) => fetch(`http://127.0.0.1:${provider.port}/v1/chat/completions`, { method: "POST", headers: { authorization: "Bearer made-up", "x-opencode-session": "ses_1" }, body: JSON.stringify(body), ...options })
  return { provider, ask, say: (text) => ask({ messages: [user(text)], tools }) }
}
const pieces = async (response) => (await response.text()).split("\n\n").filter((line) => line.startsWith("data: {")).flatMap((line) => JSON.parse(line.slice(6)).choices)
const said = (choices) => choices.map((choice) => choice.delta.content ?? "").join("")

test("OpenCode's own requests are told apart from the conversation", () => {
  assert.equal(kindOf({ messages: [user("hello")], tools }), "conversation")
  assert.equal(kindOf({ messages: [{ role: "system", content: "You name conversations so…" }, user("hello")] }), "title")
  assert.equal(kindOf({ messages: [user("hello"), user("You MUST summarize the conversation above into…")], tools }), "compaction")
  assert.equal(kindOf({ messages: [user("You MUST summarize the conversation above into…"), user("hello")], tools }), "conversation")
  assert.equal(kindOf({ messages: [user("hello")] }), "other")
  assert.equal(kindOf(), "other")
})

test("it keeps the whole request, with its computer and session, and not the key", async (t) => {
  const { provider, say } = await start(t)
  assert.equal(said(await pieces(await say('17 days "marker" marker'))), "Noted.")
  const [request] = provider.requests
  assert.deepEqual({ computer: request.computer, kind: request.kind, session: request.session, body: request.body, answered: request.answered }, { computer: "A", kind: "conversation", session: "ses_1", body: { messages: [user('17 days "marker" marker')], tools }, answered: true })
  assert.equal(times(request, "marker"), 2)
  assert.equal(times(request, '"marker"'), 1)
  assert.equal(JSON.stringify(provider.requests).includes("Bearer"), false)
})

test("the answers that were set are only for the conversation, in order", async (t) => {
  const { provider, ask, say } = await start(t)
  provider.answer({ tool: ["read", { path: "x" }] }, { text: "Read." })
  assert.equal(said(await pieces(await ask({ messages: [{ role: "system", content: "You name conversations" }] }))), "Made-up title")
  const first = await pieces(await say("one"))
  const call = first.flatMap((choice) => choice.delta.tool_calls ?? [])[0]
  assert.deepEqual([call.id, call.function], ["call_A_1", { name: "read", arguments: '{"path":"x"}' }])
  assert.equal(first.at(-1).finish_reason, "tool_calls")
  assert.equal(said(await pieces(await say("two"))), "Read.")
  assert.equal(provider.pending(), 0)
})

test("a held answer finishes when released, or stays halfway if the other side goes", { timeout: 10_000 }, async (t) => {
  const { provider, ask, say } = await start(t)
  provider.answer({ text: "Half", hold: true, rest: " more" }, { text: "Half", hold: true })
  const held = await say("one")
  assert.equal(provider.requests[0].answered, false)
  provider.release()
  assert.equal(said(await pieces(held)), "Half more")
  assert.equal(provider.requests[0].answered, true)

  const leaving = new AbortController()
  await ask({ messages: [user("two")], tools }, { signal: leaving.signal })
  leaving.abort()
  assert.equal(said(await pieces(await say("three"))), "Noted.")
  assert.equal(provider.requests[1].answered, false)
})

test("a request it does not know is kept and refused", async (t) => {
  const { provider } = await start(t)
  assert.equal((await fetch(`http://127.0.0.1:${provider.port}/v1/models`)).status, 404)
  assert.deepEqual(provider.requests.map((request) => [request.kind, request.path]), [["other", "/v1/models"]])
})
