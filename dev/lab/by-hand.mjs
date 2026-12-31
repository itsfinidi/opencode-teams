// The rules of the lab's plugin, used from a check: the check says when to deliver and to receive.
import { createRelay } from "./plugin/relay.mjs"

/** `project` is the id OpenCode gives the sample project, the same on every computer. What it does goes to `notes`. */
export const relayOf = (computer, { exchange, project, notes = [] }) =>
  createRelay({
    async api(method, path, body) {
      const reply = await computer.request(method, path, body)
      if (reply.status < 200 || reply.status > 299) throw new Error(`${method} ${path}: ${reply.status} ${JSON.stringify(reply.body).slice(0, 200)}`)
      return reply.body
    },
    exchange, directory: computer.project, project, note: (what, facts) => notes.push({ what, ...facts }),
  })
