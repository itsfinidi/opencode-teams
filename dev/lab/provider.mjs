// A made-up model, compatible with OpenAI's API, that keeps every request it gets. Each computer of
// the lab has its own, so it is known which one asked. What it answers is set beforehand with
// answer(); otherwise it says "Noted.". It never repeats what it was told.
import { createServer } from "node:http"

const TITLE = "Made-up title"
/** A compaction is only accepted with the headings OpenCode asks for (seen in 2.7.0). */
const SUMMARY = "## Objective\n- Carry on with the made-up conversation.\n\n## Work State\n### Active\n- The conversation.\n\n## Next Move\n1. Carry on."

export const textOf = (message) => (typeof message?.content === "string" ? message.content : (message?.content ?? []).map((part) => part.text ?? "").join("\n"))

/**
 * What a request is for: `conversation`, or one of OpenCode's own, `title` and `compaction`. They are
 * told apart by the words of OpenCode 2.7.0; anything that fits none is `other`, so a check can refuse it.
 */
export function kindOf({ messages = [], tools = [] } = {}) {
  const last = messages.at(-1)
  // A compaction carries the whole conversation and its tools: only its last message is different.
  if (last?.role === "user" && /^(You MUST summarize the conversation above|The previous response did not fill in the required summary template)/.test(textOf(last))) return "compaction"
  if (tools.length) return "conversation"
  if (messages[0]?.role === "system" && textOf(messages[0]).startsWith("You name conversations")) return "title"
  return "other"
}

/** How many times `text` is in one request, wherever it is. */
export const times = (request, text) => JSON.stringify(request.body).split(JSON.stringify(text).slice(1, -1)).length - 1

export async function startProvider({ name, port = 0 }) {
  const requests = []
  const steps = []
  const held = new Set()
  let calls = 0

  const server = createServer(async (request, response) => {
    const chunks = []
    for await (const chunk of request) chunks.push(chunk)
    let body
    try {
      body = JSON.parse(Buffer.concat(chunks).toString())
    } catch {}
    const known = request.method === "POST" && request.url === "/v1/chat/completions" && body !== undefined
    // The session comes in a header. The other headers are not kept: one is the key.
    const entry = { computer: name, kind: known ? kindOf(body) : "other", session: request.headers["x-opencode-session"], path: request.url, bytes: Buffer.concat(chunks).length, body, answered: false }
    requests.push(entry)
    if (!known) return response.writeHead(404).end()

    const step = entry.kind === "conversation" ? (steps.shift() ?? {}) : { text: { title: TITLE, compaction: provider.summary }[entry.kind] }
    response.writeHead(200, { "content-type": "text/event-stream" })
    const send = (delta, finish = null) => response.write(`data: ${JSON.stringify({ id: "made-up", object: "chat.completion.chunk", created: 1, model: "echo", choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`)
    send({ role: "assistant", content: step.text ?? "Noted." })
    if (step.hold) {
      // Until release(), or until OpenCode goes away and the answer stays halfway.
      let done
      await new Promise((resolve) => {
        held.add((done = resolve))
        response.once("close", resolve)
      })
      held.delete(done)
      if (response.destroyed) return
    }
    if (step.rest) send({ content: step.rest })
    // The name of the computer keeps the ids different when a conversation moves to the other one.
    if (step.tool) send({ tool_calls: [{ index: 0, id: `call_${name}_${++calls}`, type: "function", function: { name: step.tool[0], arguments: JSON.stringify(step.tool[1]) } }] })
    send({}, step.tool ? "tool_calls" : "stop")
    response.write(`data: ${JSON.stringify({ id: "made-up", object: "chat.completion.chunk", created: 1, model: "echo", choices: [], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } })}\n\n`)
    response.end("data: [DONE]\n\n")
    entry.answered = true
  })
  await new Promise((resolve, reject) => server.once("error", reject).listen(port, "127.0.0.1", resolve))

  const provider = {
    port: server.address().port,
    /** Every request, in order: computer, kind, session, and the whole body in `body`. */
    requests,
    /** What it answers to a compaction. */
    summary: SUMMARY,
    /**
     * Sets the next answers of the conversation, one per request. In each one, all optional: `text`;
     * `tool: [name, input]` to ask for a tool; `hold: true` to stop after `text` until release(),
     * and `rest`, the text that comes after.
     */
    answer: (...next) => void steps.push(...next),
    /** Answers set and not used yet. */
    pending: () => steps.length,
    release: () => [...held].forEach((done) => done()),
    close() {
      server.closeAllConnections()
      return new Promise((done) => server.close(done))
    },
  }
  return provider
}
