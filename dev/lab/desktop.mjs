// OpenCode Desktop on a lab computer, in a private gnome-shell without a screen: its own Wayland
// display and session bus. Shortened from OpenCode Headway's dev/real (MIT, same author).
// Needs Linux with gnome-shell. TEAMS_LAB_APP names the app.
import { spawn } from "node:child_process"
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync } from "node:fs"
import { createConnection } from "node:net"
import { join } from "node:path"
import { createInterface } from "node:readline"
import { assertApart, until } from "./computers.mjs"

const APP = process.env.TEAMS_LAB_APP ?? "/usr/bin/opencode"
const sleep = (ms) => new Promise((done) => setTimeout(done, ms))

/** The app of `computer`, closed. Its processes carry the computer's HOME, so stopping it also ends them. */
export function desktopOf(computer) {
  const { root } = computer
  const logs = join(root, "logs")
  const socket = join(computer.env.XDG_RUNTIME_DIR, "inspect.sock")
  let opened = 0
  let shell
  let app
  let ask

  function launch(name, command, args, extra = {}) {
    const env = { ...computer.env, RUNE_DIRS_ROOT: join(root, "rune"), ...extra }
    assertApart(env, root)
    mkdirSync(logs, { recursive: true })
    const out = openSync(join(logs, `${name}.log`), "a")
    const child = spawn(command, args, { env, cwd: root, detached: true, stdio: ["ignore", out, out] })
    closeSync(out)
    child.on("error", () => {})
    return child
  }
  const gone = (child) => child.exitCode !== null || child.signalCode !== null || child.pid === undefined

  async function end(child) {
    for (const signal of ["SIGTERM", "SIGKILL"]) {
      if (!child || gone(child)) return
      try {
        process.kill(-child.pid, signal)
      } catch {}
      for (let i = 0; i < 50 && !gone(child); i++) await sleep(100)
    }
  }

  async function startShell() {
    // Another name each time: the socket of the one before may still be there.
    const display = `teams-lab-${computer.name}-${++opened}`
    const file = join(computer.env.XDG_RUNTIME_DIR, `bus-address-${opened}`)
    shell = launch("gnome-shell", "dbus-run-session", ["--", "sh", "-c", 'printf %s "$DBUS_SESSION_BUS_ADDRESS" > "$0"; exec gnome-shell --headless --wayland --no-x11 --virtual-monitor 1400x900 --wayland-display "$1"', file, display])
    await until("gnome-shell starts", () => {
      if (gone(shell)) throw new Error("gnome-shell does not start here")
      return existsSync(file) && existsSync(join(computer.env.XDG_RUNTIME_DIR, display))
    }, 60)
    return { WAYLAND_DISPLAY: display, DBUS_SESSION_BUS_ADDRESS: readFileSync(file, "utf8"), XDG_SESSION_TYPE: "wayland" }
  }

  /** The app's inspect socket: JSON-RPC, a line each way. */
  async function inspector() {
    await until("Desktop opens its inspect socket", () => {
      if (gone(app)) throw new Error("OpenCode Desktop does not start here")
      return existsSync(socket)
    }, 60)
    const connection = createConnection(socket)
    await new Promise((resolve, reject) => connection.once("connect", resolve).once("error", reject))
    const waiting = new Map()
    let id = 0
    connection.on("error", () => {})
    createInterface({ input: connection }).on("line", (line) => {
      const reply = JSON.parse(line)
      waiting.get(reply.id)?.(reply)
      waiting.delete(reply.id)
    })
    return (method, params = {}) => new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Desktop does not answer: ${method}`)), 15_000)
      waiting.set(++id, (reply) => {
        clearTimeout(timer)
        if (reply.error) reject(new Error(`Desktop ${method}: ${reply.error.message}`))
        else resolve(reply.result)
      })
      connection.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`)
    })
  }

  const desktop = {
    /** What the plugin's part of this window says when it asks to receive. */
    why: "Desktop opens",
    /** Opens the app. Returns when it was started: the display it draws on does not count. */
    async open() {
      const env = await startShell()
      rmSync(socket, { force: true })
      const at = Date.now()
      app = launch("desktop", APP, ["--inspect-socket", socket], env)
      ask = await inspector()
      return at
    },
    /** Every text of the window. */
    async screen() {
      const { tree } = await ask("tree")
      return tree.elements.map((each) => each.text).filter((text) => typeof text === "string" && text.trim())
    },
    ready: (lines) => lines.length > 0,
    /** Opens the list of conversations, with its button, and returns what the window says. It stays open. */
    async list() {
      await desktop.press("Search sessions")
      await sleep(1500)
      return desktop.screen()
    },
    /** Presses the button that says `label`. The app refuses while it has something not drawn yet: then, again. */
    async press(label) {
      let refusal = "there is no such button"
      await until(`Desktop lets "${label}" be pressed`, async () => {
        const button = (await ask("tree")).tree.elements.find((each) => each.role === "button" && each.label === label)
        if (!button) return false
        const { revision } = (await ask("windows")).windows[0]
        return ask("action", { revision, key: button.key, action: "click" }).then(() => true, (error) => void (refusal = error.message))
      }).catch((error) => {
        throw new Error(`${error.message}: ${refusal}`)
      })
    },
    /** Ends the app and its display. The server is not touched. */
    async close() {
      await end(app)
      await end(shell)
      app = shell = ask = undefined
      return "closed"
    },
  }
  return desktop
}
