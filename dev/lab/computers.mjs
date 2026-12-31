// Made-up computers for the checks that run the real OpenCode (Linux only). Each one is a
// disposable profile under /tmp/opencode: its own HOME, XDG folders, ports, database, made-up
// model and copy of a sample project. Stopping one keeps its data; close() deletes it.
import { execFile } from "node:child_process"
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, realpathSync } from "node:fs"
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises"
import { createServer } from "node:net"
import { userInfo } from "node:os"
import { isAbsolute, join, relative, sep } from "node:path"
import { promisify } from "node:util"
import { startProvider } from "./provider.mjs"
import { compareRealFolders, realFolders, snapshotRealFolders } from "./real-folders.mjs"

const run = promisify(execFile)
const sleep = (ms) => new Promise((done) => setTimeout(done, ms))

/** Waits until `read` gives something true and returns it. */
export async function until(what, read, seconds = 15) {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await sleep(50)) {
    const value = await read()
    if (value) return value
  }
  throw new Error(`Waited ${seconds} s and it did not happen: ${what}`)
}

export const BASE = "/tmp/opencode"
export const PREFIX = "teams-lab-"
const MARKER = ".teams-lab-profile"
/** The command line interface OpenCode Desktop installs. */
export const CLI = process.env.TEAMS_LAB_CLI ?? "/usr/share/opencode/opencode-cli"

/** Kept from the caller's environment. Everything else is dropped, so nothing leads to the real profile. */
const KEEP = ["TZ", "USER", "LOGNAME", "SHELL", "TERM"]
/** Variables whose value must be a path inside the profile. */
const INSIDE = ["HOME", "XDG_CONFIG_HOME", "XDG_DATA_HOME", "XDG_STATE_HOME", "XDG_CACHE_HOME", "XDG_RUNTIME_DIR", "OPENCODE_DB", "TMPDIR"]

/** Whether `path` is `folder` or is under it. */
export function isInside(folder, path) {
  const rest = relative(folder, path)
  return rest === "" || (rest !== ".." && !rest.startsWith(`..${sep}`) && !isAbsolute(rest))
}

export function profileEnv(root, inherited = process.env) {
  const env = {}
  for (const name of KEEP) if (inherited[name] !== undefined) env[name] = inherited[name]
  return Object.assign(env, {
    LANG: "en_US.UTF-8",
    HOME: root,
    XDG_CONFIG_HOME: join(root, ".config"),
    XDG_DATA_HOME: join(root, ".local/share"),
    XDG_STATE_HOME: join(root, ".local/state"),
    XDG_CACHE_HOME: join(root, ".cache"),
    XDG_RUNTIME_DIR: join(root, "run"),
    XDG_DATA_DIRS: "/usr/local/share:/usr/share",
    XDG_CONFIG_DIRS: "/etc/xdg",
    TMPDIR: join(root, "tmp"),
    OPENCODE_DB: join(root, ".local/share/opencode/opencode.db"),
    OPENCODE_DISABLE_AUTOUPDATE: "1",
    // The only model is the made-up one: no list of models is downloaded.
    OPENCODE_DISABLE_MODELS_FETCH: "1",
    PATH: [join(root, "bin"), "/usr/local/bin", "/usr/bin", "/bin"].join(":"),
  })
}

/** Throws unless every folder OpenCode would use is inside `root` and nothing names a real one. */
export function assertApart(env, root, real = [userInfo().homedir, ...realFolders()]) {
  for (const name of INSIDE) {
    if (!env[name]) throw new Error(`${name} is not set: OpenCode would use the real one`)
    if (!isInside(root, env[name])) throw new Error(`${name} is outside the profile: ${env[name]}`)
  }
  for (const [name, value] of Object.entries(env)) {
    const found = real.find((folder) => value.includes(folder))
    if (found) throw new Error(`${name} points into a real folder: ${found}`)
  }
}

/** Throws unless every computer runs the same version of OpenCode. Returns it. */
export function sameVersion(versions) {
  const different = new Set(Object.values(versions))
  if (different.size !== 1 || different.has("") || different.has(undefined)) throw new Error(`The computers must run the same OpenCode: ${JSON.stringify(versions)}`)
  return [...different][0]
}

/** Different free ports, all held until every one is known. */
async function freePorts(count) {
  const servers = await Promise.all(
    Array.from({ length: count }, () => new Promise((resolve, reject) => {
      const server = createServer()
      server.once("error", reject)
      server.listen(0, "127.0.0.1", () => resolve(server))
    })),
  )
  const ports = servers.map((server) => server.address().port)
  await Promise.all(servers.map((server) => new Promise((done) => server.close(done))))
  return ports
}

function signal(pid, name) {
  try {
    process.kill(pid, name)
  } catch {}
}

/**
 * Creates a stopped computer. `project` is where its copy of the sample project goes, relative
 * to its home.
 */
async function createComputer({ name, project, cli = CLI, ports: [server, model] }) {
  await mkdir(BASE, { recursive: true })
  const root = await mkdtemp(join(BASE, `${PREFIX}${name.toLowerCase()}-`))
  const env = profileEnv(root)
  const work = join(root, project)
  const uid = userInfo().uid
  let closing = false
  let provider

  /** Processes that carry this computer's HOME, also the ones that left their process group. */
  function pids() {
    return readdirSync("/proc").filter((pid) => /^\d+$/.test(pid)).map(Number).filter((pid) => {
      try {
        return pid !== process.pid && lstatSync(`/proc/${pid}`).uid === uid && `\0${readFileSync(`/proc/${pid}/environ`, "latin1")}\0`.includes(`\0HOME=${root}\0`)
      } catch {
        return false
      }
    })
  }

  const exec = (command, args = [], { cwd = root, timeout = 60_000 } = {}) => run(command, args, { env, cwd, timeout, maxBuffer: 64 * 1024 * 1024 })

  /** Asks this computer's own server. Never throws because of the status: a refusal can be the answer expected. */
  async function request(method, path, body) {
    const { password } = JSON.parse(readFileSync(join(env.XDG_CONFIG_HOME, "opencode/service.json"), "utf8"))
    const response = await fetch(`http://127.0.0.1:${server}${path}`, {
      method,
      headers: { authorization: `Basic ${Buffer.from(`opencode:${password}`).toString("base64")}`, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    })
    const text = await response.text()
    let json
    try {
      json = JSON.parse(text)
    } catch {}
    return { status: response.status, body: json ?? text }
  }

  const computer = {
    name, root, env, project: work, ports: { server, model }, pids, exec, request,
    /** Like request(), for when anything but success means the check cannot go on. */
    async api(method, path, body) {
      const reply = await request(method, path, body)
      if (reply.status < 200 || reply.status > 299) throw new Error(`${name}: ${method} ${path}: ${reply.status} ${JSON.stringify(reply.body).slice(0, 300)}`)
      return reply.body?.data ?? reply.body
    },
    /** Its made-up model, that keeps what it is asked. It is on until close(), also with the computer off. */
    get model() {
      return provider
    },
    createSession: (title) => computer.api("POST", "/api/session", { ...(title ? { title } : {}), location: { directory: work } }),
    /** Sends a message, waits until the agent stops and returns how it ended: "succeeded" if all went well. */
    async say(session, text) {
      const { id } = await computer.api("POST", `/api/session/${session}/prompt`, { text })
      return until(`${name} answers`, async () => {
        const [last, ...rest] = await computer.api("GET", `/api/session/${session}/message?limit=100&order=desc`)
        return last?.type === "idle" && rest.some((message) => message.id === id) && last.outcome
      })
    },
    version: async () => (await exec(cli, ["--version"])).stdout.trim().replace(/^opencode v?/, ""),
    /** What the server that is running says of itself. */
    running() {
      const { version, pid, url } = JSON.parse(readFileSync(join(env.XDG_STATE_HOME, "opencode/service.json"), "utf8"))
      return { version, pid, url }
    },
    async start() {
      if (closing) throw new Error(`${name} is closing`)
      assertApart(env, root)
      if (pids().length) throw new Error(`${name} is already running`)
      await exec(cli, ["service", "start"])
      const { pid, url } = computer.running()
      if (!pids().includes(pid) || Number(new URL(url).port) !== server) throw new Error(`${name}: the server that answers is not its own: ${pid} at ${url}`)
    },
    /** Turns the computer off: no process of it is left, and its data stays. */
    async stop() {
      if (!pids().length) return
      await exec(cli, ["service", "stop"], { timeout: 15_000 }).catch(() => {})
      for (const name of [null, "SIGTERM", "SIGKILL"]) {
        if (name) for (const pid of pids()) signal(pid, name)
        for (let i = 0; i < 30 && pids().length; i++) await sleep(100)
      }
      if (pids().length) throw new Error(`${name}: still running: ${pids().join(", ")}`)
    },
    /** Files its processes have open right now, from the system and not from what OpenCode says. */
    openFiles() {
      const files = new Set()
      for (const pid of pids()) {
        try {
          for (const fd of readdirSync(`/proc/${pid}/fd`)) {
            try {
              const file = readlinkSync(`/proc/${pid}/fd/${fd}`)
              if (isAbsolute(file)) files.add(file.replace(/ \(deleted\)$/, ""))
            } catch {}
          }
        } catch {}
      }
      return [...files].sort()
    },
    async close() {
      closing = true
      try {
        await computer.stop()
      } finally {
        await provider?.close()
      }
      if (!isInside(BASE, root) || !existsSync(join(root, MARKER))) throw new Error(`Refusing to delete ${root}: not a lab profile`)
      await rm(root, { recursive: true, force: true, maxRetries: 3 })
    },
  }

  await writeFile(join(root, MARKER), "")
  try {
    if (realpathSync(root) !== root) throw new Error(`${root} is a link to another folder`)
    assertApart(env, root)
    for (const dir of [".config/opencode", ".local/share/opencode", ".local/state", ".cache", "bin", "tmp"]) await mkdir(join(root, dir), { recursive: true })
    await mkdir(env.XDG_RUNTIME_DIR, { mode: 0o700 })
    await symlink(cli, join(root, "bin/opencode"))
    provider = await startProvider({ name, port: model })
    await writeConfig(computer)
    await exec(cli, ["service", "set", "port", String(server)])
    await sampleProject(computer)
  } catch (error) {
    await computer.close()
    throw error
  }
  return computer
}

/** The only model is the made-up one, on this machine: nothing leaves. */
async function writeConfig({ env, ports }) {
  const config = {
    $schema: "https://opencode.ai/config.json",
    model: "lab/echo",
    plugins: [],
    providers: {
      lab: {
        name: "Lab",
        package: "@opencode/ai/providers/openai-compatible",
        settings: { baseURL: `http://127.0.0.1:${ports.model}/v1`, apiKey: "made-up" },
        models: { echo: { name: "Echo", limit: { context: 200000, output: 8000 } } },
      },
    },
  }
  await writeFile(join(env.XDG_CONFIG_HOME, "opencode/opencode.json"), `${JSON.stringify(config, null, 2)}\n`)
}

/** The same commit on every computer, as if each one had cloned the same repository. */
async function sampleProject({ project, env }) {
  await mkdir(project, { recursive: true })
  await writeFile(join(project, "README.md"), "# Sample shop\n\nA made-up project for the checks.\n")
  const date = "2026-01-01T00:00:00Z"
  const git = (...args) => run("git", ["-C", project, "-c", "user.name=Teams lab", "-c", "user.email=lab@example.invalid", ...args], { env: { ...env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } })
  await git("init", "-q", "-b", "main")
  await git("add", "README.md")
  await git("commit", "-qm", "Sample project")
}

/** Lab folders on the disk now. */
export const leftovers = () => (existsSync(BASE) ? readdirSync(BASE).filter((name) => name.startsWith(PREFIX)).map((name) => join(BASE, name)) : [])

const SIGNALS = { SIGHUP: 129, SIGINT: 130, SIGTERM: 143 }

/**
 * Runs `body({ A, B }, exchange)` with the computers `wanted` describes, all stopped, and an
 * empty folder that stands for what they share. However it ends, all of it is stopped and
 * deleted and the real OpenCode folders are compared with how they were.
 * Returns what `body` returns and what changed in the real folders by the user's own OpenCode.
 */
export async function withComputers(wanted, body) {
  const before = snapshotRealFolders()
  const computers = {}
  let exchange
  let creating
  let ending
  const end = () => (ending ??= (async () => {
    const problems = []
    await creating?.catch(() => {}) // one that could not be created has deleted itself
    for (const computer of Object.values(computers)) await computer.close().catch((error) => problems.push(error.message))
    if (exchange) await rm(exchange, { recursive: true, force: true }).catch((error) => problems.push(error.message))
    const { changed, ignored } = compareRealFolders(before, snapshotRealFolders())
    if (changed.length) problems.push(`The real OpenCode folders changed:\n${changed.join("\n")}`)
    if (problems.length) throw new Error(problems.join("\n"))
    return ignored
  })())
  const onSignal = (name) => {
    console.error(`${name}: stopping the computers`)
    end().catch((error) => console.error(error.message)).finally(() => process.exit(SIGNALS[name]))
  }
  for (const name of Object.keys(SIGNALS)) process.on(name, onSignal)
  try {
    let result
    let failure
    try {
      mkdirSync(BASE, { recursive: true })
      exchange = mkdtempSync(join(BASE, `${PREFIX}exchange-`))
      const names = Object.keys(wanted)
      const ports = await freePorts(names.length * 2)
      for (const [i, name] of names.entries()) {
        if (ending) break
        creating = createComputer({ name, ...wanted[name], ports: ports.slice(i * 2, i * 2 + 2) }).then((computer) => (computers[name] = computer))
        await creating
      }
      if (ending) return await new Promise(() => {}) // the signal's handler ends the process
      result = await body(computers, exchange)
    } catch (error) {
      failure = error
    }
    const ignored = await end().catch((error) => {
      throw failure ? new Error(`${failure.message}\n${error.message}`, { cause: failure }) : error
    })
    if (failure) throw failure
    return { result, ignored }
  } finally {
    for (const name of Object.keys(SIGNALS)) process.off(name, onSignal)
  }
}
