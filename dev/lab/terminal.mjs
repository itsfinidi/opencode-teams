// OpenCode's real terminal on a lab computer, without a window: what it draws is kept as text.
// Needs Python with pyte. TEAMS_LAB_PYTHON names it.
import { execFileSync, spawn } from "node:child_process"
import { createInterface } from "node:readline"
import { fileURLToPath } from "node:url"
import { assertApart, CLI } from "./computers.mjs"

const DRIVER = fileURLToPath(new URL("terminal.py", import.meta.url))
const sleep = (ms) => new Promise((done) => setTimeout(done, ms))

/** A Python that has pyte: the one named, the lab's own, Headway's if it is there, or the system's. */
export function findPython(named = process.env.TEAMS_LAB_PYTHON) {
  const places = named ? [named] : ["/tmp/opencode/teams-lab-venv/bin/python", "/tmp/opencode/headway-tui-venv/bin/python", "python3"]
  for (const python of places) {
    try {
      execFileSync(python, ["-I", "-c", "import pyte"], { stdio: "ignore" })
      return python
    } catch {}
  }
  throw new Error(`No Python with pyte in ${places.join(", ")}: python3 -m venv /tmp/opencode/teams-lab-venv, then its bin/pip install pyte`)
}

/** The terminal of `computer`, closed. Its processes carry the computer's HOME, so stopping it also ends them. */
export function terminalOf(computer, python = findPython()) {
  let driver
  let waiting = new Map()
  let id = 0

  function connect() {
    driver = spawn(python, ["-I", DRIVER], { env: computer.env, stdio: ["pipe", "pipe", "inherit"] })
    waiting = new Map()
    const mine = waiting
    createInterface({ input: driver.stdout }).on("line", (line) => {
      const reply = JSON.parse(line)
      mine.get(reply.id)?.resolve(reply)
      mine.delete(reply.id)
    })
    driver.stdin.on("error", () => {})
    driver.once("close", () => {
      for (const each of mine.values()) each.reject(new Error(`${computer.name}: the terminal's driver has gone`))
    })
  }

  async function call(cmd, args = {}) {
    if (!driver) throw new Error(`${computer.name}: its terminal is not open`)
    const reply = await new Promise((resolve, reject) => {
      waiting.set(++id, { resolve, reject })
      driver.stdin.write(`${JSON.stringify({ id, cmd, ...args })}\n`)
    })
    if (!reply.ok) throw new Error(`${computer.name}: terminal ${cmd}: ${reply.error}`)
    return reply
  }

  const terminal = {
    /** What the plugin's part of this window says when it asks to receive. */
    why: "the terminal opens",
    /** Runs `opencode` in the project, as a person does. Returns when it was started. */
    async open() {
      if (driver) throw new Error(`${computer.name}: its terminal is already open`)
      // With the computer off, the terminal itself starts the server.
      assertApart(computer.env, computer.root)
      connect()
      const at = Date.now()
      await call("start", { argv: [CLI], cwd: computer.project, cols: 120, rows: 40 })
      return at
    },
    /** What is on the screen, without empty lines. */
    async screen() {
      const { lines, alive } = await call("screen")
      if (!alive) throw new Error(`${computer.name}: its terminal closed by itself:\n${lines.join("\n")}`)
      return lines.map((line) => line.trim()).filter(Boolean)
    },
    /** Whether OpenCode has drawn its first screen: the name of the model is on it. */
    ready: (lines) => lines.some((line) => line.includes("Echo")),
    /** Opens the list of conversations, typing its command, and returns the screen. It stays open. */
    async list() {
      for (const letter of "/sessions") {
        await call("write", { data: letter })
        await sleep(20)
      }
      await sleep(600)
      await call("write", { data: "\r" })
      await sleep(1000)
      return terminal.screen()
    },
    /** Leaves with Ctrl+C. The server is not touched. Returns whether the keys were enough. */
    async close() {
      if (!driver) return
      const { how } = await call("stop")
      const gone = new Promise((done) => driver.once("close", done))
      driver.stdin.end()
      await gone
      driver = undefined
      return how
    },
  }
  return terminal
}
