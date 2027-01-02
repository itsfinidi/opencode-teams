// Made-up computers in memory for the tests of the relay, with a made-up OpenCode, and the spaces they use.
import { execFileSync } from "node:child_process"
import { randomUUID } from "node:crypto"
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { folder } from "../src/destinations/folder.mjs"
import { git } from "../src/destinations/git.mjs"
import { createRelay } from "../src/relay.mjs"
import { markOf } from "../src/versions.mjs"

Object.assign(process.env, { GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null" })
export const PROJECT = "project-one"

/** The part of OpenCode's API the relay uses. Like the real one, it refuses an id it already has and a session that is not complete. */
export function computer(name) {
  const sessions = new Map()
  const calls = []
  let count = 0
  /** As it goes through HTTP. */
  const copy = (value) => JSON.parse(JSON.stringify(value))
  /** `before` is told of each request, to change something just then. */
  const has = { loses: false, before: () => {} }
  async function api(method, path, body) {
    has.before(path)
    calls.push(`${method} ${path}`)
    const url = new URL(path, "http://lab")
    if (path.startsWith("/api/session?")) {
      const wanted = url.searchParams.get("archived") === "true"
      const all = [...sessions.values()].map((each) => each.info).filter((info) => Boolean(info.time.archived) === wanted)
      const from = Number(url.searchParams.get("cursor") ?? 0)
      // Two at a time, so more than one page is needed. The last one is empty and has a cursor too.
      return { data: copy(all.slice(from, from + 2)), cursor: { next: String(from + 2) } }
    }
    if (path === "/api/experimental/session/import") {
      const { location, ...session } = copy(body)
      for (const field of ["id", "projectID", "cost", "tokens", "time", "location"]) if (!(field in session.info)) throw new Error(`400 ${field}`)
      if (sessions.has(session.info.id) || session.messages.some(({ id }) => [...sessions.values()].some((each) => each.messages.some((message) => message.id === id)))) throw new Error("409")
      sessions.set(session.info.id, { ...session, info: { ...session.info, location, projectID: PROJECT } })
      if (has.loses) sessions.get(session.info.id).messages.pop()
      return { data: copy(sessions.get(session.info.id).info) }
    }
    const [, id] = /\/session\/([^/]+)/.exec(path)
    const session = sessions.get(id)
    if (!session) throw new Error("404")
    if (method === "PATCH") {
      const { archived, ...rest } = copy(body)
      Object.assign(session.info, rest)
      if (archived) session.info.time.archived = ++count
      return {}
    }
    return { data: copy(path.endsWith("/export") ? session : session.info) }
  }
  return {
    api, calls, sessions, has,
    say: (id, text) => sessions.get(id).messages.push({ id: `msg_${name}${++count}`, type: "user", text, time: { created: count } }),
    create(id, metadata, more) {
      sessions.set(id, { info: { id, projectID: PROJECT, title: "Returns", cost: 0, tokens: {}, location: { directory: `/${name}` }, time: { created: ++count, updated: count }, ...(metadata ? { metadata } : {}), ...more }, messages: [] })
      return id
    },
    active: () => [...sessions.values()].filter((each) => !each.info.time.archived).map((each) => each.info.id),
  }
}

function put(file, content) {
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, content)
}

/** Where things are stored: how to start a place, to open it in a computer, to change a file in it behind Teams and to read all it has, also what is only in its history. */
export const places = {
  folder: (root) => ({
    everything: () => readdirSync(root, { recursive: true, withFileTypes: true }).map((each) => each.name + (each.isFile() ? readFileSync(join(each.parentPath, each.name), "latin1") : "")).join("\n"),
    open: () => folder(root),
    start: () => mkdirSync(root),
    change(name, content) {
      if (content === undefined) rmSync(join(root, name))
      else put(join(root, name), content)
    },
  }),
  git: (root) => {
    const run = (...args) => execFileSync("git", ["-c", "user.name=Eve", "-c", "user.email=eve@example.com", ...args], { stdio: ["ignore", "pipe", "pipe"] })
    return {
      everything: () => run("-C", root, "cat-file", "--batch-all-objects", "--batch").toString("latin1"),
      open: (local) => git(root, local),
      start: () => run("init", "-q", "--bare", "--initial-branch=main", root),
      change(name, content) {
        const work = `${root}-${randomUUID()}`
        run("clone", "-q", root, work)
        if (content === undefined) rmSync(join(work, name))
        else put(join(work, name), content)
        run("-C", work, "add", "-A")
        run("-C", work, "commit", "-q", "-m", "Change")
        run("-C", work, "push", "-q", "origin", "HEAD:main")
      },
    }
  },
}

export async function lab(t, what) {
  const root = mkdtempSync(join(tmpdir(), "teams-relay-"))
  t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }))
  let count = 0
  const byAddress = new Map()
  async function space(kind = "personal") {
    const path = join(root, `space-${++count}`)
    const place = places[what](path)
    place.start()
    const open = (local) => place.open(join(root, local))
    const mine = open(`start-${count}`)
    const { space: id } = await mine.create(kind)
    const number = count
    const made = { id, number, open, address: path, change: place.change, everything: place.everything, async names(prefix = "conversations/") {
      await mine.refresh()
      return mine.list(prefix)
    }, async read(name) {
      await mine.refresh()
      return JSON.parse(await mine.read(name))
    } }
    byAddress.set(path, made)
    return made
  }
  const main = await space()
  /** A computer with these spaces. `down` has the ones it cannot reach, and `asked` what it asked of each; `on.asking` is told before. */
  function made(name, { person = "Ada", project = PROJECT, spaces = [main] } = {}) {
    const each = computer(name)
    const notes = []
    const down = new Set()
    const asked = []
    const on = { asking: () => {} }
    const reached = (one) => {
      const destination = one.open(`${name}-${one.number}`)
      return Object.fromEntries(Object.entries(destination).map(([work, doing]) => [work, async (...rest) => {
        asked.push({ one, work, name: rest[0] })
        on.asking(work, ...rest)
        if (down.has(one)) throw Object.assign(new Error("No connection"), { code: "offline" })
        return doing(...rest)
      }]))
    }
    /** The destination at an address, as the one who installs Teams would give it. `opened` has the addresses it was asked for. */
    const opened = []
    const follow = (address) => {
      opened.push(address)
      if (!byAddress.has(address)) throw new Error(`Nothing is known of ${address}`)
      return reached(byAddress.get(address))
    }
    const open = (cut) => createRelay({ api: each.api, destinations: spaces.map(reached), open: follow, person, device: name, opencode: "2.7.0", directory: `/${name}`, project, note: (what, facts) => notes.push({ what, ...facts }), cut })
    return {
      ...each, notes, down, asked, opened, on, open, relay: open(),
      /** A relay that does `work` at `point` and goes on. */
      meanwhile: (point, work) => open((at) => at === point && work()),
      /** OpenCode opened again: nothing is remembered but what is in its sessions and in the spaces. */
      reopen: () => open().receive("load"),
      /** Does `work` with a relay that stops for good at `point`, as if the computer had gone off. */
      cutAt: (point, work) => new Promise((resolve, reject) => {
        const relay = open((at) => at === point && (resolve(), new Promise(() => {})))
        work(relay).then(() => reject(new Error(`It never got to ${point}`)), reject)
      }),
    }
  }
  return { main, space, made, versions: async (from = main) => (await from.names()).filter((name) => name.includes("/versions/")) }
}

export const mark = (id, { id: space }, conversation = randomUUID()) => ({ teams: { space, conversation, session: id } })
export const texts = (computer, id) => computer.sessions.get(id).messages.map((message) => message.text)
export const conversations = (computer) => computer.active().map((id) => texts(computer, id).join(" · ")).sort()
export const titles = (computer) => computer.active().map((id) => computer.sessions.get(id).info.title).sort()
export const noted = (computer, what) => computer.notes.filter((note) => note.what === what).length
export const markIn = (computer, id) => markOf(computer.sessions.get(id).info)
export const withText = (computer, text) => computer.active().find((id) => texts(computer, id).includes(text))
