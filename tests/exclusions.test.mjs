// What is left out of a conversation before it leaves, and where something is inside one.
import assert from "node:assert/strict"
import { test } from "node:test"
import { ATTACHMENT_NOTE, OUTPUT_NOTE, whereIs, withoutAttachmentsAndOutputs } from "../dev/lab/exclusions.mjs"

const base64 = (text) => Buffer.from(text).toString("base64")
const sample = () => ({
  info: { id: "ses_one", title: "Returns" },
  messages: [
    { id: "msg_a", type: "user", text: "Look at this", files: [{ data: base64("inside the file"), mime: "image/png", name: "key.png", source: { type: "uri", uri: "file:///home/a/key.png" } }] },
    { id: "msg_b", type: "assistant", content: [
      { type: "text", text: "I will" },
      { type: "tool", id: "call_1", name: "shell", state: { status: "completed", input: { command: "cat key" }, content: [{ type: "text", text: "the key" }, { type: "file", uri: "data:text/plain,key", mime: "text/plain" }], metadata: { patch: "the key" } } },
      { type: "tool", id: "call_2", name: "read", state: { status: "error", input: { path: "key" }, error: { type: "unknown", message: "the key is not there" }, content: [{ type: "text", text: "the key" }] } },
    ] },
    { id: "msg_c", type: "shell", command: "cat key", output: { output: "the key", cursor: 7, size: 7, truncated: false } },
    { id: "msg_d", type: "synthetic", text: "The person ran cat key: the key", metadata: { source: "shell" } },
  ],
})

test("attachments and what tools gave back are replaced with a note, and the rest stays", () => {
  const before = sample()
  const { info, messages } = withoutAttachmentsAndOutputs(before)
  assert.deepEqual(before, sample(), "the original is not touched")
  assert.deepEqual(info, before.info)
  assert.deepEqual(messages[0], { id: "msg_a", type: "user", text: "Look at this", files: [{ data: base64(ATTACHMENT_NOTE), mime: "text/plain", name: "attachment-1.txt", source: { type: "inline" } }] })
  const [said, done, failed] = messages[1].content
  assert.deepEqual(said, before.messages[1].content[0])
  assert.deepEqual(done, { type: "tool", id: "call_1", name: "shell", state: { status: "completed", input: { command: "cat key" }, content: [{ type: "text", text: OUTPUT_NOTE }] } })
  assert.deepEqual(failed.state, { status: "error", input: { path: "key" }, error: { type: "unknown", message: OUTPUT_NOTE }, content: [{ type: "text", text: OUTPUT_NOTE }] })
  assert.deepEqual(messages[2], { id: "msg_c", type: "shell", command: "cat key", output: { output: OUTPUT_NOTE, cursor: OUTPUT_NOTE.length, size: OUTPUT_NOTE.length, truncated: false } })
  assert.deepEqual(messages[3], { id: "msg_d", type: "synthetic", text: OUTPUT_NOTE, metadata: { source: "shell" } })
  assert.deepEqual(whereIs("the key", { info, messages }), [])
})

test("something is found by what kind of message it is in, also inside an attachment", () => {
  const session = sample()
  assert.deepEqual(whereIs("inside the file", session), ["user: files.data"])
  assert.deepEqual(whereIs("the key", session), ["assistant: content.state.content.text", "assistant: content.state.metadata.patch", "assistant: content.state.error.message", "shell: output.output", "synthetic: text"])
  assert.deepEqual(whereIs("Returns", session), ["info: title"])
  assert.deepEqual(whereIs("nothing", session), [])
})
