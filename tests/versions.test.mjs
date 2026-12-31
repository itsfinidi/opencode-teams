// The rules of a handover, without running OpenCode.
import assert from "node:assert/strict"
import { test } from "node:test"
import { delivery, fingerprint, incoming, marked, markOf, movedOn, newID, placesOf, withNewIDs } from "../dev/lab/versions.mjs"

const said = (id, text, created = 1) => ({ id, type: "user", text, time: { created } })
const sample = () => ({
  info: { id: "ses_one", fork: { sessionID: "ses_other", boundary: { type: "before", messageID: "msg_other" } }, revert: { messageID: "msg_b" } },
  messages: [
    said("msg_a", "Look at msg_b"),
    { id: "msg_b", type: "assistant", time: { created: 2 }, content: [{ type: "tool", id: "call_1", time: { created: 2 }, state: { status: "completed", input: { path: "msg_a" }, content: [{ type: "text", text: "msg_a" }] } }] },
    { id: "msg_c", type: "compaction", summary: "msg_a", metadata: { keepID: "msg_b" }, time: { created: 3 } },
  ],
})

test("ids look like OpenCode's: messages go up, sessions go down, none is repeated", () => {
  const messages = Array.from({ length: 5000 }, () => newID("msg"))
  const sessions = Array.from({ length: 100 }, () => newID("ses"))
  assert.match(messages[0], /^msg_[0-9a-f]{12}[0-9A-Za-z]{14}$/)
  assert.match(sessions[0], /^ses_[0-9a-f]{12}[0-9A-Za-z]{14}$/)
  assert.deepEqual(messages, [...new Set(messages)].sort())
  assert.deepEqual(sessions, [...new Set(sessions)].sort().reverse())
})

test("a copy has new ids, also where a message points to another, and says the same", () => {
  const before = sample()
  const { info, messages } = withNewIDs(before)
  assert.equal(new Set([info.id, ...messages.map((each) => each.id), "ses_one", "msg_a", "msg_b", "msg_c"]).size, 8)
  assert.equal(info.revert.messageID, messages[1].id)
  assert.equal(messages[2].metadata.keepID, messages[1].id)
  assert.deepEqual(info.fork, before.info.fork)
  assert.equal(messages[0].text, "Look at msg_b")
  assert.deepEqual(messages[1].content, before.messages[1].content)
  assert.equal(messages[2].summary, "msg_a")
  assert.deepEqual(before, sample())
})

test("the fingerprint ignores ids and dates, and nothing else", () => {
  const one = sample()
  assert.equal(fingerprint(withNewIDs(one)), fingerprint(one))
  const later = sample()
  later.messages[1].content[0].time.created = 9
  assert.equal(fingerprint(later), fingerprint(one))
  const changes = [
    (messages) => (messages[0].text = "Look at msg_c"),
    (messages) => (messages[1].content[0].state.input.path = "msg_b"),
    (messages) => (messages[1].content[0].state.input.time = 1),
    (messages) => (messages[2].metadata.keepID = "msg_a"),
    (messages) => messages.reverse(),
    (messages) => messages.pop(),
    (messages) => messages.push(said("msg_d", "More")),
  ]
  for (const change of changes) {
    const other = sample()
    change(other.messages)
    assert.notEqual(fingerprint(other), fingerprint(one), String(change))
  }
})

test("a mark counts only in its own session", () => {
  const mark = { conversation: "c", session: "ses_one" }
  assert.equal(markOf({ id: "ses_one", metadata: { teams: mark } }), mark)
  assert.equal(markOf({ id: "ses_two", metadata: { teams: mark } }), undefined)
  assert.equal(markOf({ id: "ses_one" }), undefined)
  assert.deepEqual(marked({ other: 1, teams: mark }), { other: 1 })
  assert.deepEqual(marked(undefined, mark), { teams: mark })
})

test("only a marked session is delivered, without its permissions, and knows its earlier versions", () => {
  const session = sample()
  assert.throws(() => delivery(session), /not marked/)
  session.info.permissions = [{ action: "shell", resource: "*", effect: "allow" }]
  session.info.metadata = { other: 1, teams: { conversation: "c", session: "ses_one" } }
  assert.equal(movedOn(session), true)
  const first = delivery(session)
  assert.deepEqual(first.earlier, [])
  assert.deepEqual(placesOf("allow", first), [])
  assert.deepEqual(first.session.info.metadata, { other: 1 })
  assert.throws(() => delivery(session, first), /continues/)

  const { version, fingerprint } = first
  session.info.metadata = marked(session.info.metadata, { conversation: "c", version, fingerprint, session: "ses_one" })
  assert.equal(movedOn(session), false)
  session.messages.push(said("msg_d", "More"))
  assert.equal(movedOn(session), true)
  assert.deepEqual(delivery(session, first).earlier, [version])
})

test("permissions that arrive are discarded: the ones of the local version stay", () => {
  const rule = (effect) => [{ action: "shell", resource: "*", effect }]
  const arrived = { conversation: "c", version: "v", fingerprint: "f", session: { ...sample(), info: { ...sample().info, metadata: { other: 1 }, permissions: rule("allow") } } }
  const fresh = incoming(arrived).info
  assert.equal("permissions" in fresh, false)
  assert.deepEqual(fresh.metadata, { other: 1, teams: { conversation: "c", version: "v", fingerprint: "f", session: fresh.id } })
  assert.deepEqual(incoming(arrived, { info: { permissions: rule("deny") } }).info.permissions, rule("deny"))
})
