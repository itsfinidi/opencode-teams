// A space in a Git repository, such as a private one on GitHub. What its functions do is in `common.mjs`.
//
// This computer has a copy without files to work with: what others send is never put on the disk with
// the name they gave it. Each version is a commit in `main`, on top of the last one. If somebody else
// got there first, theirs is brought and the commit is made again on top: no name is ever in both with
// something different. It uses the Git of this computer and the access it already has, and asks for nothing.
import { randomUUID } from "node:crypto"
import { mkdir } from "node:fs/promises"
import { isAbsolute } from "node:path"
import { setTimeout as sleep } from "node:timers/promises"
import { runProgram, startProgram, withoutKeys } from "../programs.mjs"
import { isName, newSpace, readSpace, SPACE_FILE } from "../versions.mjs"
import { isProblem, needName, needVersion, problem } from "./common.mjs"

const BRANCH = "refs/heads/main"
/** In the copy of this computer: the last commit known to be in the space, and what has just been brought. */
const SEEN = "refs/teams/seen"
const BROUGHT = "refs/teams/brought"
const AGAIN = 5
/** How long the process that reads stays waiting for more. */
const IDLE = 200

/** The variables that would take Git to another repository, as when this runs inside a hook: `git rev-parse --local-env-vars`. */
const LOCAL = ["ALTERNATE_OBJECT_DIRECTORIES", "COMMON_DIR", "CONFIG", "CONFIG_COUNT", "CONFIG_PARAMETERS", "DIR", "GRAFT_FILE", "IMPLICIT_WORK_TREE", "INDEX_FILE", "INTERNAL_SUPER_PREFIX", "NAMESPACE", "NO_REPLACE_OBJECTS", "OBJECT_DIRECTORY", "PREFIX", "REPLACE_REF_BASE", "SHALLOW_FILE", "WORK_TREE"]
/** It never asks, on the screen or in a window; it speaks English, to be understood; and it uses no transport that runs a command. */
const ENV = { ...Object.fromEntries(LOCAL.map((name) => [`GIT_${name}`, undefined])), LC_ALL: "C", LANGUAGE: "", GIT_TERMINAL_PROMPT: "0", GIT_ASKPASS: "", SSH_ASKPASS: "", SSH_ASKPASS_REQUIRE: "never", GCM_INTERACTIVE: "never", GIT_ALLOW_PROTOCOL: "https:ssh:file" }
const NO_HOOKS = "core.hooksPath=/dev/null"
const SETTINGS = [NO_HOOKS, "gc.autoDetach=false", "maintenance.autoDetach=false", "transfer.fsckObjects=true", "push.gpgSign=false", "push.followTags=false", "http.lowSpeedLimit=1000", "http.lowSpeedTime=30"]

const settled = (args, dir, settings = []) => [...[...SETTINGS, ...settings].flatMap((each) => ["-c", each]), ...(dir ? [`--git-dir=${dir}`] : []), ...args]

/** Runs Git in the repository `dir`, with these `settings` besides the ones it always has. What it returns is in `runProgram`. */
export const run = (args, { dir, settings, ...options } = {}) => runProgram("git", settled(args, dir, settings), { env: ENV, name: "Git", ...options })

/**
 * The settings for Git to get its access to GitHub only from the program `gh`, which gives it the key
 * of its account. What this computer has set for that does not count, nor a rule that takes this address to another.
 */
export function accessWith(gh, address) {
  const own = "credential.https://github.com"
  // Git runs that line in a shell, its own one on Windows.
  const program = `'${gh.replaceAll("\\", "/").replaceAll("'", "'\\''")}'`
  // An empty one takes away all the ones before, also those for any address.
  return [`${own}.helper=`, `${own}.username=`, `${own}.helper=!${program} auth git-credential`, `url.${address}.insteadOf=${address}`]
}

const DENIED = /repository not found|repository '.*' not found|permission denied|permission to .* denied|authentication failed|could not read (username|password)|write access to repository not granted|returned error: 40[134]\b|host key verification failed|insufficient permission|unable to create temporary object directory|protected branch/i
const OFFLINE = /could not resolve|failed to connect|couldn't connect|connection (timed out|refused|reset|closed)|operation timed out|network is unreachable|no route to host|operation too slow|empty reply from server|returned error: 5\d\d\b|does not appear to be a git repository|remote end hung up|early eof|did not answer in time/i
/** Which of our codes is what Git says. GitHub says that a repository is not there also if there is no permission to see it. */
export const codeOf = (text) => (DENIED.test(text) ? "denied" : OFFLINE.test(text) ? "offline" : "failed")
/** Somebody else is sending at this moment. */
const BUSY = /\((fetch first|non-fast-forward)\)|cannot lock ref|failed to update ref|incorrect old value|reference already exists/i

/**
 * Only addresses that Git opens without running anything else, and without a password or a key in
 * them: they are kept, and told to others when a conversation moves.
 */
function needAddress(address) {
  const wrong = () => problem("failed", "That address of a repository cannot be used. It has to be https, ssh or a folder, without a password or a key in it")
  if (typeof address !== "string") throw wrong()
  if (isAbsolute(address) || /^[\w.][\w.-]*@[\w.][\w.-]*:[^:]+$/.test(address)) return
  const url = URL.canParse(address) ? new URL(address) : undefined
  const { protocol, username, password, hostname } = url ?? {}
  const fine = protocol === "file:" || (protocol === "https:" && !username) || (protocol === "ssh:" && /^[\w.]/.test(hostname))
  if (!fine || password) throw wrong()
}

/**
 * Gives the content of objects, one after another, with a single process: one for each would take too
 * long in a conversation of thousands of messages. It ends by itself when nobody asks.
 */
function reader(dir) {
  let child
  let rest
  let waiting = []
  let idle

  function finish(error) {
    const left = waiting
    waiting = []
    child = undefined
    for (const each of left) each.reject(error)
  }
  /** Each answer is `<hash> <type> <size>`, the content and a line break, or `<what was asked> missing`. */
  function take() {
    while (waiting.length) {
      const line = rest.indexOf("\n")
      if (line === -1) return
      const [, type, size] = rest.subarray(0, line).toString().split(" ")
      const to = line + 1 + Number(size)
      if (size !== undefined && rest.length <= to) return
      waiting.shift().resolve(type === "blob" ? Buffer.from(rest.subarray(line + 1, to)) : undefined)
      rest = rest.subarray(size === undefined ? line + 1 : to + 1)
    }
    idle = setTimeout(() => child?.stdin.end(), IDLE)
  }
  function open() {
    const mine = startProgram("git", settled(["cat-file", "--batch"], dir), ENV)
    child = mine
    rest = Buffer.alloc(0)
    const ended = (why) => child === mine && finish(problem("failed", `What is stored could not be read: ${why}`))
    mine.stdout.on("data", (each) => {
      rest = Buffer.concat([rest, each])
      take()
    })
    mine.stderr.resume()
    mine.stdin.on("error", () => {})
    mine.on("error", (error) => ended(error.message))
    mine.on("close", () => ended("Git ended"))
  }
  return (object) => new Promise((resolve, reject) => {
    clearTimeout(idle)
    if (!child || child.stdin.writableEnded) open()
    waiting.push({ resolve, reject })
    child.stdin.write(`${object}\n`)
  })
}

/** What `git fast-import` needs to make a commit in `ref` with these files, on top of `head` if there is one. */
function commit(ref, head, message, files) {
  const text = (...lines) => Buffer.from(lines.map((line) => `${line}\n`).join(""))
  return Buffer.concat([
    // Never the name or the address of who uses this computer.
    text(`commit ${ref}`, "mark :1", `committer OpenCode Teams <teams@localhost> ${Math.floor(Date.now() / 1000)} +0000`, `data ${message.length}`, message, ...(head ? [`from ${head}`] : [])),
    ...files.flatMap(([name, content]) => [text(`M 100644 inline ${name}`, `data ${content.length}`), content, text("")]),
    text("get-mark :1", "done"),
  ])
}

/**
 * `address` is the repository, and `local` the folder for the copy of this computer, only for this
 * space. `options.gh` is where the program `gh` is, to use its access and not the one of Git;
 * `options.run` is for the tests.
 */
export function git(address, local, { run: ask = run, gh } = {}) {
  needAddress(address)
  const contentOf = reader(local)
  // A repository in a folder would run its hooks here, and others may have written them. On a server they run there.
  const receiver = isAbsolute(address) || address.startsWith("file:") ? [`--receive-pack=git -c ${NO_HOOKS} receive-pack`] : []
  const access = gh ? { settings: accessWith(gh, address) } : {}
  let ready
  let head
  let names

  const failure = ({ err }) => problem(codeOf(err), `Git could not do it: ${withoutKeys(err.trim())}`)
  async function call(args, options) {
    const result = await ask(args, { dir: local, ...options })
    if (result.code !== 0) throw failure(result)
    return result.out
  }

  /** What this computer knew of the space the last time. Making the copy again changes nothing in one that is there. */
  const open = () => (ready ??= (async () => {
    await mkdir(local, { recursive: true, mode: 0o700 })
    await call(["init", "--quiet", "--bare", "--template=", "--object-format=sha1", "--initial-branch=main", local], { dir: undefined })
    const { code, out } = await ask(["rev-parse", "--quiet", "--verify", SEEN], { dir: local })
    if (code === 0) know(out.toString().trim())
  })().catch((error) => {
    ready = undefined
    throw error
  }))
  function know(now) {
    if (head !== now) names = undefined
    head = now
  }

  // One at a time: they share the copy of this computer.
  let queue = Promise.resolve()
  const inTurn = (work) => {
    const mine = queue.then(open).then(work).catch((error) => {
      throw isProblem(error) ? error : problem("failed", `Git could not be used: ${error?.message ?? error}`, error)
    })
    queue = mine.catch(() => {})
    return mine
  }

  const space = async () => {
    const content = head && (await contentOf(`${head}:${SPACE_FILE}`))
    return content ? readSpace(content) : undefined
  }
  async function needSpace() {
    if (!(await space())) throw problem("offline", "There is no space in that repository, or it has not been brought yet")
  }

  /** Brings what is new. What was there must still be there. */
  async function bring() {
    const altered = () => problem("altered", "The history of that repository is not the one it had. Nothing was brought or published")
    const result = await ask(["fetch", "--quiet", "--no-tags", "--no-write-fetch-head", "--no-recurse-submodules", "--", address, `+${BRANCH}:${BROUGHT}`], { dir: local, ...access })
    if (/couldn't find remote ref/i.test(result.err)) {
      if (head) throw altered()
      return
    }
    if (result.code !== 0) throw failure(result)
    const now = (await call(["rev-parse", "--verify", BROUGHT])).toString().trim()
    if (head === now) return
    if (head && (await ask(["merge-base", "--is-ancestor", head, now], { dir: local })).code !== 0) throw altered()
    await call(["update-ref", SEEN, now])
    know(now)
  }

  /** All that is stored, and nothing else the repository may have. */
  async function stored() {
    if (names) return names
    const out = await call(["ls-tree", "-r", "-z", "--full-tree", head])
    names = out.toString().split("\0").map((entry) => entry.slice(entry.indexOf("\t") + 1)).filter(isName).sort()
    return names
  }

  /** Leaves these files in the repository, in one commit. `check` looks at what there is before each try. */
  async function send(files, message, check = () => {}) {
    await bring()
    for (let again = 0; ; again++) {
      await check()
      const there = new Set(head ? await stored() : [])
      const missing = files.filter(([name]) => !there.has(name))
      if (!missing.length) return
      const ref = `refs/teams/new/${randomUUID()}`
      const made = (await call(["fast-import", "--quiet", "--done"], { input: commit(ref, head, message, missing) })).toString().trim()
      const result = await ask(["push", "--quiet", "--no-verify", "--no-recurse-submodules", ...receiver, "--", address, `${made}:${BRANCH}`], { dir: local, ...access })
      await call(["update-ref", "-d", ref])
      if (result.code === 0) {
        await call(["update-ref", SEEN, made])
        return know(made)
      }
      if (again === AGAIN) throw failure(result)
      await sleep(Math.random() * 50 * 2 ** again)
      // If there is something new it is worth another try, whatever Git says: others may have got there
      // first, or what was sent may have arrived and the answer not.
      const before = head
      await bring()
      if (head === before && !BUSY.test(result.err)) throw failure(result)
    }
  }

  return {
    refresh: () => inTurn(async () => {
      await bring()
      return space()
    }),

    /** Whether the repository has nothing at all: neither files nor anything in another branch. */
    isEmpty: () => inTurn(async () => {
      const refs = (await call(["ls-remote", "--quiet", "--refs", "--", address], access)).toString().trim()
      if (!refs) return true
      if (refs.split("\n").some((line) => !line.endsWith(`\t${BRANCH}`))) return false
      await bring()
      return !(await call(["ls-tree", "--full-tree", head])).length
    }),

    create: (kind) => inTurn(async () => {
      await send([[SPACE_FILE, newSpace(kind)]], "Start a space")
      return space()
    }),

    list: (prefix) => inTurn(async () => {
      await needSpace()
      return (await stored()).filter((name) => name.startsWith(prefix))
    }),

    read: (name) => inTurn(async () => {
      needName(name)
      const content = head && (await contentOf(`${head}:${name}`))
      if (!content) await needSpace()
      return content
    }),

    publish: (files) => inTurn(async () => {
      needVersion(files)
      await send(files, "Store a version", needSpace)
    }),
  }
}
