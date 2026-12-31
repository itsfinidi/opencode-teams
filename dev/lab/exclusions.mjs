// What could be left out of a conversation before it leaves the computer. Nothing here talks to OpenCode.
import { placesOf } from "./versions.mjs"

export const ATTACHMENT_NOTE = "[This attachment stayed on the other computer.]"
export const OUTPUT_NOTE = "[What this tool gave back stayed on the other computer.]"

const note = () => [{ type: "text", text: OUTPUT_NOTE }]

/** A tool call without what came back. What was asked of the tool stays, and it can say a lot: a file that is written is there whole. */
function withoutOutput({ metadata: _, ...state }) {
  return {
    ...state,
    ...(state.content ? { content: note() } : {}),
    ...(state.error ? { error: { ...state.error, message: OUTPUT_NOTE } } : {}),
  }
}

/** The same session with a note in the place of each attachment and of what each tool gave back. */
export function withoutAttachmentsAndOutputs({ info, messages }) {
  return {
    info,
    messages: messages.map((message) => ({
      ...message,
      // Its name and the path it came from go too.
      ...(message.files ? { files: message.files.map((_, i) => ({ data: Buffer.from(ATTACHMENT_NOTE).toString("base64"), mime: "text/plain", name: `attachment-${i + 1}.txt`, source: { type: "inline" } })) } : {}),
      ...(Array.isArray(message.content) ? { content: message.content.map((part) => (part.type === "tool" ? { ...part, state: withoutOutput(part.state) } : part)) } : {}),
      // OpenCode's own messages to the model: the output of a command the person ran is there again.
      ...(message.type === "synthetic" ? { text: OUTPUT_NOTE } : {}),
      // A command the person ran.
      ...(message.output ? { output: { ...message.output, output: OUTPUT_NOTE, cursor: OUTPUT_NOTE.length, size: OUTPUT_NOTE.length } } : {}),
    })),
  }
}

/** In which parts of a session `text` is, without repeating: the kind of message and the field. Attachments are read inside. */
export function whereIs(text, { info, messages }) {
  const readable = messages.map((message) => (message.files ? { ...message, files: message.files.map((file) => ({ ...file, data: Buffer.from(file.data, "base64").toString("latin1") })) } : message))
  const plain = (place) => place.split(".").filter((part) => !/^\d+$/.test(part)).join(".")
  return [...new Set([
    ...placesOf(text, info).map((place) => `info: ${plain(place)}`),
    ...readable.flatMap((message) => placesOf(text, message).map((place) => `${message.type}: ${plain(place)}`)),
  ])]
}
