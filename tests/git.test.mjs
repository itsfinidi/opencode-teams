// A Git repository as a destination: a real and empty one on the same disk, and a copy for each computer.
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { chmodSync, existsSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import { setTimeout as sleep } from "node:timers/promises"
import { pathToFileURL } from "node:url"
import { codeOf, git, run } from "../src/destinations/git.mjs"
import { battery, code, files, versionsIn } from "./destinations.mjs"

// What whoever runs the tests has set for Git does not count. Git understands this name on Windows too.
const NOTHING = "/dev/null"
Object.assign(process.env, { GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: NOTHING })

const never = new Promise(() => {})
const isNetwork = ([command]) => command === "fetch" || command === "push"

function setup(t) {
  const root = mkdtempSync(join(tmpdir(), "teams-git-"))
  t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }))
  const remote = join(root, "remote.git")
  const inRemote = (...args) => execFileSync("git", ["-C", remote, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim()
  execFileSync("git", ["init", "-q", "--bare", "--initial-branch=main", remote])
  const address = pathToFileURL(remote).href
  let computers = 0
  const open = (options, to = address) => git(to, join(root, `computer-${++computers}`), options)
  /** What Git says every time it is asked for something over the network. */
  const saying = (err) => () => open({ run: async (args, ...rest) => (isNetwork(args) ? { code: 128, out: Buffer.alloc(0), err } : run(args, ...rest)) })
  /** Starts the history again with the same files, as when somebody cleans a repository. */
  const rewrite = () => {
    const commit = inRemote("-c", "user.name=Eve", "-c", "user.email=eve@example.com", "commit-tree", "main^{tree}", "-m", "Clean")
    inRemote("update-ref", "refs/heads/main", commit)
  }
  return {
    root, remote, address, inRemote, rewrite,
    open: (options) => open(options),
    async cuts(example) {
      const seen = []
      await open({ run: (args, ...rest) => (seen.push(args[0]), run(args, ...rest)) }).publish(example)
      const stops = seen.flatMap((command, i) => [[i, command, "before"], ...(command === "push" ? [[i, command, "after"]] : [])])
      return stops.map(([at, command, when]) => {
        const { promise: stopped, resolve } = Promise.withResolvers()
        let number = 0
        const until = async (...rest) => {
          const now = number++
          if (now < at) return run(...rest)
          if (now === at && when === "after") await run(...rest)
          if (now === at) resolve()
          return never
        }
        return { name: `${when} ${command}, step ${at}`, destination: open({ run: until }), stopped }
      })
    },
    offline: () => open({}, pathToFileURL(join(root, "not-there.git")).href),
    denied: saying("remote: Write access to repository not granted.\nfatal: unable to access 'https://github.com/ada/returns.git/': The requested URL returned error: 403"),
    failed: saying("fatal: something nobody has seen before"),
    alter: rewrite,
  }
}

battery("git", setup)

test("git: each version is one commit, that says nothing of the conversation nor of who uses this computer", async (t) => {
  const { open, inRemote } = setup(t)
  const A = open()
  await A.create("personal")
  await A.publish(files(["17 days"]))
  await A.publish(files(["17 days", "21 days"]))
  const log = inRemote("log", "--format=%an|%ae|%cn|%ce|%s%b").split("\n")
  assert.equal(log.length, 3)
  for (const line of log) assert.match(line, /^OpenCode Teams\|teams@localhost\|OpenCode Teams\|teams@localhost\|(Start a space|Store a version)$/)
})

test("git: what is already published is not sent again", async (t) => {
  const { open, inRemote } = setup(t)
  const sent = files(["17 days"])
  const commands = []
  const A = open({ run: (args, ...rest) => (commands.push(args[0]), run(args, ...rest)) })
  await A.create("personal")
  await A.publish(sent)
  const before = inRemote("rev-parse", "main")
  commands.length = 0
  await A.publish(sent)
  assert.equal(commands.includes("push"), false)
  assert.equal(inRemote("rev-parse", "main"), before)
})

test("git: if others keep getting there first it tries five times more, and then says it failed", async (t) => {
  const { open } = setup(t)
  await open().create("personal")
  let pushes = 0
  const late = async (args, ...rest) => {
    if (args[0] !== "push") return run(args, ...rest)
    pushes++
    return { code: 1, out: Buffer.alloc(0), err: "! [rejected]        main -> main (fetch first)\nerror: failed to push some refs" }
  }
  await assert.rejects(open({ run: late }).publish(files(["17 days"])), code("failed"))
  assert.equal(pushes, 6)
})

test("git: if what was sent arrived and the answer did not, it is published, and only once", async (t) => {
  const { open, inRemote } = setup(t)
  await open().create("personal")
  let pushes = 0
  const lost = async (args, ...rest) => {
    const result = await run(args, ...rest)
    return args[0] === "push" ? (pushes++, { code: 128, out: Buffer.alloc(0), err: "fatal: the remote end hung up unexpectedly" }) : result
  }
  await open({ run: lost }).publish(files(["17 days"]))
  assert.equal(pushes, 1)
  assert.equal(inRemote("rev-list", "--count", "main"), "2")
})

test("git: a push that is refused for another reason is not tried again", async (t) => {
  const { open } = setup(t)
  await open().create("personal")
  let pushes = 0
  const refused = async (args, ...rest) => (args[0] === "push" ? (pushes++, { code: 1, out: Buffer.alloc(0), err: "remote: error: GH006: Protected branch update failed for refs/heads/main." }) : run(args, ...rest))
  await assert.rejects(open({ run: refused }).publish(files(["17 days"])), code("denied"))
  assert.equal(pushes, 1)
})

test("git: a branch that is gone is not an empty space, and it stays altered", async (t) => {
  const { open, inRemote } = setup(t)
  const A = open()
  await A.create("personal")
  inRemote("update-ref", "-d", "refs/heads/main")
  for (let i = 0; i < 2; i++) await assert.rejects(A.refresh(), code("altered"))
  await assert.rejects(A.create("personal"), code("altered"), "it is not started again")
  assert.equal(inRemote("for-each-ref"), "")
})

test("git: a rewritten history is noticed after opening again, and the copy of this computer stays", async (t) => {
  const { root, address, open, rewrite } = setup(t)
  await open().create("personal")
  const local = join(root, "mine")
  await git(address, local).publish(files(["17 days"]))
  const reader = join(root, "theirs")
  await git(address, reader).refresh()
  rewrite()
  const again = git(address, local)
  for (let i = 0; i < 2; i++) await assert.rejects(again.refresh(), code("altered"))
  await assert.rejects(git(address, reader).refresh(), code("altered"), "also where it was only read")
  assert.deepEqual(await versionsIn(again), ["17 days"])
})

test("git: a repository that already had something keeps it, and it is not listed", async (t) => {
  const { remote, open, inRemote } = setup(t)
  const tree = execFileSync("git", ["-C", remote, "mktree"], { input: `100644 blob ${execFileSync("git", ["-C", remote, "hash-object", "-w", "--stdin"], { input: "Hello", encoding: "utf8" }).trim()}\tREADME.md\n`, encoding: "utf8" }).trim()
  inRemote("update-ref", "refs/heads/main", inRemote("-c", "user.name=Ada", "-c", "user.email=ada@example.com", "commit-tree", tree, "-m", "First"))
  const A = open()
  assert.equal(await A.refresh(), undefined)
  await A.create("shared")
  assert.deepEqual(await A.list(""), ["teams.json"])
  assert.equal(inRemote("show", "main:README.md"), "Hello")
})

test("git: no hook runs, neither of this computer nor of a repository in a folder that others can write", { skip: process.platform === "win32" && "it needs a script that can be run" }, async (t) => {
  const { root, remote, open } = setup(t)
  const ran = join(root, "ran")
  const hooks = mkdtempSync(join(root, "hooks-"))
  for (const folder of [hooks, join(remote, "hooks")]) {
    for (const name of ["pre-push", "reference-transaction", "pre-receive", "update", "post-receive", "post-update"]) {
      writeFileSync(join(folder, name), `#!/bin/sh\necho ${name} >> '${ran}'\n`)
      chmodSync(join(folder, name), 0o755)
    }
  }
  const config = join(root, "config")
  writeFileSync(config, `[core]\n\thooksPath = ${hooks}\n`)
  process.env.GIT_CONFIG_GLOBAL = config
  t.after(() => (process.env.GIT_CONFIG_GLOBAL = NOTHING))
  const A = open()
  await A.create("personal")
  await A.publish(files(["17 days"]))
  assert.deepEqual(await versionsIn(A), ["17 days"])
  assert.equal(existsSync(ran), false)
})

test("git: the settings of this computer cannot take an address to a transport that is not allowed", async (t) => {
  const { root } = setup(t)
  const config = join(root, "config")
  writeFileSync(config, '[url "http://127.0.0.1:1/"]\n\tinsteadOf = https://example.com/\n')
  process.env.GIT_CONFIG_GLOBAL = config
  t.after(() => (process.env.GIT_CONFIG_GLOBAL = NOTHING))
  await assert.rejects(git("https://example.com/returns.git", join(root, "mine")).refresh(), /'http' not allowed/)
})

test("git: a key that Git repeats is not in the error", async (t) => {
  const { open } = setup(t)
  const fetch = async (args, ...rest) => (args[0] === "fetch" ? { code: 128, out: Buffer.alloc(0), err: "fatal: unable to access 'https://ada:secret@github.com/ada/returns.git/': Could not resolve host: github.com" } : run(args, ...rest))
  await assert.rejects(open({ run: fetch }).refresh(), (error) => code("offline")(error) && !error.message.includes("secret") && error.message.includes("github.com/ada"))
})

test("git: what is asked at the same time is done one after another, and nothing is left behind", async (t) => {
  const { root, address, open } = setup(t)
  await open().create("personal")
  let [now, most] = [0, 0]
  const local = join(root, "mine")
  const A = git(address, local, { run: async (...rest) => {
    most = Math.max(most, ++now)
    return run(...rest).finally(() => now--)
  } })
  await Promise.all([A.publish(files(["One"])), A.refresh(), A.publish(files(["Two"])), A.publish([]).catch(() => {}), A.publish(files(["Three"]))])
  assert.equal(most, 1)
  assert.deepEqual(await versionsIn(A), ["One", "Three", "Two"])
  await sleep(400)
  assert.deepEqual(await versionsIn(A), ["One", "Three", "Two"], "also after a while without reading")
  const refs = execFileSync("git", ["-C", local, "for-each-ref", "--format=%(refname)"], { encoding: "utf8" }).trim().split("\n")
  assert.deepEqual(refs, ["refs/teams/brought", "refs/teams/seen"])
  if (process.platform !== "win32") assert.equal(statSync(local).mode & 0o777, 0o700, "nobody else in this computer can read it")
})

test("git: it works from inside another repository, without touching it", async (t) => {
  const { root, open } = setup(t)
  const theirs = join(root, "theirs")
  execFileSync("git", ["init", "-q", theirs])
  const before = readdirSync(theirs, { recursive: true }).sort()
  Object.assign(process.env, { GIT_DIR: join(theirs, ".git"), GIT_INDEX_FILE: join(theirs, ".git/index"), GIT_WORK_TREE: theirs })
  try {
    const A = open()
    await A.create("personal")
    await A.publish(files(["17 days"]))
    assert.deepEqual(await versionsIn(A), ["17 days"])
  } finally {
    for (const name of ["GIT_DIR", "GIT_INDEX_FILE", "GIT_WORK_TREE"]) delete process.env[name]
  }
  assert.deepEqual(readdirSync(theirs, { recursive: true }).sort(), before)
})

test("git: an address that runs something, or that has a key in it, is refused", () => {
  const refused = ["", "-x", "--upload-pack=touch x", "ext::sh -c x", "fd::3", "http://example.com/x.git", "git://example.com/x.git", "ftp://example.com/x", "https://ada:secret@example.com/x.git", "https://ghp_secret@github.com/ada/x.git", "ssh://ada:secret@example.com/x.git", "ssh://-oProxyCommand=x/y", "-oProxyCommand=x@example.com:y", "relative/path", "https://", undefined]
  for (const address of refused) {
    assert.throws(() => git(address, "unused"), (error) => code("failed")(error) && !error.message.includes("secret"), String(address))
  }
  for (const address of ["https://github.com/ada/returns.git", "ssh://git@github.com/ada/returns.git", "git@github.com:ada/returns.git", "file:///srv/returns.git", join(tmpdir(), "returns.git")]) git(address, "unused")
  assert.equal(existsSync("unused"), false)
})

test("git: a program that does not answer is stopped, with what it started, and counts as no connection", async (t) => {
  const { root } = setup(t)
  const before = Date.now()
  const { code: ended, err } = await run(["-c", "alias.wait=!sleep 1; echo >", "wait", `${root.replaceAll("\\", "/")}/went-on`], { timeout: 200 })
  assert.notEqual(ended, 0)
  assert.equal(codeOf(err), "offline")
  assert.ok(Date.now() - before < 900)
  if (process.platform === "win32") return // There, only Git itself is stopped.
  await sleep(1_200)
  assert.equal(existsSync(join(root, "went-on")), false)
})

test("git: what Git says is told apart", () => {
  const unable = "fatal: unable to access 'https://github.com/ada/returns.git/': "
  const cases = {
    offline: [
      `${unable}Could not resolve host: github.com`,
      `${unable}Failed to connect to github.com port 443 after 21 ms: Couldn't connect to server`,
      `${unable}The requested URL returned error: 503`,
      `${unable}Operation too slow. Less than 1000 bytes/sec transferred the last 30 seconds`,
      "ssh: Could not resolve hostname github.com: Temporary failure in name resolution\nfatal: Could not read from remote repository.",
      "ssh: connect to host github.com port 22: Connection timed out\nfatal: Could not read from remote repository.",
      "ssh: connect to host github.com port 22: Network is unreachable",
      "fatal: '/mnt/nas/returns.git' does not appear to be a git repository\nfatal: Could not read from remote repository.",
      "error: RPC failed; curl 56 Recv failure: Connection reset by peer\nfatal: the remote end hung up unexpectedly",
    ],
    denied: [
      "remote: Repository not found.\nfatal: repository 'https://github.com/ada/returns.git/' not found",
      "ERROR: Repository not found.\nfatal: Could not read from remote repository.",
      "git@github.com: Permission denied (publickey).\nfatal: Could not read from remote repository.",
      "remote: Permission to ada/returns.git denied to eve.\nfatal: unable to access 'https://github.com/ada/returns.git/': The requested URL returned error: 403",
      "fatal: could not read Username for 'https://github.com': terminal prompts disabled",
      "remote: Invalid username or token. Password authentication is not supported for Git operations.\nfatal: Authentication failed for 'https://github.com/ada/returns.git/'",
      "Host key verification failed.\nfatal: Could not read from remote repository.",
      "error: RPC failed; HTTP 403 curl 22 The requested URL returned error: 403\nfatal: the remote end hung up unexpectedly",
      "error: remote unpack failed: unable to create temporary object directory",
    ],
    failed: ["", "fatal: not enough memory", "fatal: transport 'http' not allowed", `${unable}The requested URL returned error: 429`],
  }
  for (const [wanted, texts] of Object.entries(cases)) for (const text of texts) assert.equal(codeOf(text), wanted, text)
})
