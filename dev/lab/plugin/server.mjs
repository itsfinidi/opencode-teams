// The lab's plugin in OpenCode's server. It delivers when an answer ends and receives when it loads
// and when a window opens. Only for the disposable computers of dev/lab.
import { spawn } from "node:child_process"
import { appendFileSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { createRelay } from "./relay.mjs"
import { Relay } from "./rpc.mjs"

/** An answer ended, or an undo was settled: only then may there be something to deliver. */
const TYPES = ["session.execution.succeeded", "session.execution.failed", "session.execution.interrupted", "session.revert.cleared", "session.revert.committed"]

/**
 * A plugin's context cannot export, import or archive (OpenCode 2.7.0), so it asks its own server
 * over HTTP, as any other client of this computer.
 */
async function api(method, path, body) {
  const json = (folder) => JSON.parse(readFileSync(join(folder, "opencode/service.json"), "utf8"))
  const { password } = json(process.env.XDG_CONFIG_HOME)
  const response = await fetch(new URL(path, json(process.env.XDG_STATE_HOME).url), {
    method,
    headers: { authorization: `Basic ${Buffer.from(`opencode:${password}`).toString("base64")}`, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  })
  const text = await response.text()
  if (!response.ok) throw new Error(`${method} ${path.split("?")[0]}: ${response.status} ${text.slice(0, 200)}`)
  return text ? JSON.parse(text) : undefined
}

/**
 * For the checks: TEAMS_LAB_CUT names a point of relay.mjs, and OpenCode is killed there as if the
 * computer had gone off. With milliseconds, as in "importing:20", another process does it that much later,
 * whatever OpenCode is doing; the plugin does not go on meanwhile.
 */
function cutter(note) {
  const [wanted, milliseconds] = (process.env.TEAMS_LAB_CUT ?? "").split(":")
  return (point) => {
    if (point !== wanted) return
    note("cut", { point })
    if (milliseconds === undefined) process.kill(process.pid, "SIGKILL")
    else spawn("sh", ["-c", 'sleep "$1"; kill -9 "$2"', "sh", String(milliseconds / 1000), String(process.pid)], { stdio: "ignore" })
    return new Promise(() => {})
  }
}

export default {
  id: "teams-lab",
  async setup(ctx) {
    const { exchange, log } = ctx.options
    const note = (what, facts = {}) => appendFileSync(log, `${JSON.stringify({ at: Date.now(), what, ...facts })}\n`)
    const { directory, project } = ctx.location
    const relay = createRelay({ api, exchange, directory, project: project.id, note, cut: cutter(note) })
    note("loaded", { directory, exportInContext: "export" in ctx.session, importInContext: "import" in ctx.session })

    // What arrives while the plugin loads is told to the first window that asks.
    let untold = 0
    const receive = async (why) => (untold += await relay.receive(why))
    await ctx.rpc.register(Relay, {
      async receive({ from }) {
        await receive(from)
        const received = untold
        untold = 0
        return { received }
      },
    })
    const listening = new AbortController()
    void (async () => {
      for await (const { data } of ctx.event.subscribe({ types: TYPES, signal: listening.signal })) void relay.deliver(data.sessionID)
    })().catch((error) => listening.signal.aborted || note("failed", { doing: "listen", error: String(error) }))
    // Not awaited: OpenCode waits for this function before it answers about this folder.
    void receive("the plugin loads")
    return () => listening.abort()
  },
}
