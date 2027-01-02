// Connecting with GitHub: a made-up GitHub that answers like the real one, over repositories on this disk.
// No test here runs the real `gh`, nor uses an account.
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { delimiter, join } from "node:path"
import { test } from "node:test"
import { accessWith, git, run } from "../src/destinations/git.mjs"
import { connector, connectorOfThisComputer, findGh } from "../src/github.mjs"
import { runProgram } from "../src/programs.mjs"
import { code, files, versionsIn } from "./destinations.mjs"

// If one did by mistake, the real `gh` would have a key that is good for nothing, and no way out to the network.
const NOWHERE = "http://127.0.0.1:9"
Object.assign(process.env, { GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null", GH_TOKEN: "made-up", GITHUB_TOKEN: "made-up", HTTPS_PROXY: NOWHERE, https_proxy: NOWHERE })

const NAME = "opencode-teams-personal"
const KEY = "gho_madeupmadeupmadeupmadeupmadeup0000"
const reply = (code, out = "", err = "") => ({ code, out: Buffer.from(typeof out === "string" ? out : JSON.stringify(out)), err })
const refusal = (status, message, more) => reply(1, { message, ...more, status: `${status}` }, `gh: ${message} (HTTP ${status})`)

function setup(t) {
  const root = mkdtempSync(join(tmpdir(), "teams-github-"))
  t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }))
  /** What there is in the account of Ada. */
  const repositories = new Map()
  const asked = []
  const folderOf = (address) => join(root, address.split("/").at(-1))
  const inRepository = (name, ...args) => execFileSync("git", ["-C", join(root, `${name}.git`), ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim()

  function make(name, more = {}) {
    execFileSync("git", ["init", "-q", "--bare", "--initial-branch=main", join(root, `${name}.git`)])
    const repository = { name, private: true, owner: { login: "Ada" }, clone_url: `https://github.com/Ada/${name}.git`, ...more }
    repositories.set(name.toLowerCase(), repository)
    return repository
  }

  /** What `gh` answers. */
  async function gh(args) {
    asked.push(args)
    const at = args.indexOf("api")
    assert.equal(at, 0, `only its API is used, not "gh ${args[0]}"`)
    assert.deepEqual(args.slice(1, 3), ["--hostname", "github.com"])
    const rest = args.slice(3)
    const fields = {}
    let method = "GET"
    let path
    while (rest.length) {
      const next = rest.shift()
      if (next === "--method") method = rest.shift()
      else if (next === "--raw-field" || next === "--field") {
        const [, key, value] = /^([^=]+)=(.*)$/s.exec(rest.shift())
        fields[key] = next === "--field" ? JSON.parse(value) : value
      } else path = next
    }
    if (method === "GET" && path === "user") return reply(0, { login: "Ada", id: 1 })
    if (method === "POST" && path === "user/repos") {
      if (repositories.has(fields.name.toLowerCase())) return refusal(422, "Repository creation failed.", { errors: [{ resource: "Repository", code: "custom", field: "name", message: "name already exists on this account" }] })
      return reply(0, make(fields.name, { private: false, ...fields })) // As GitHub does, unless it is told.
    }
    const [, owner, name] = /^repos\/([^/]+)\/([^/]+)$/.exec(path) ?? []
    if (method !== "GET" || owner !== "Ada") throw new Error(`Nobody should ask for ${method} ${path}`)
    const found = repositories.get(name.toLowerCase())
    return found ? reply(0, found) : refusal(404, "Not Found", { documentation_url: "https://docs.github.com/rest" })
  }

  let computers = 0
  /** Another computer of Ada. `answer(args, gh)` is for what goes wrong there. */
  function computer({ answer = gh, runGit = run, ...more } = {}) {
    const version = "version" in more ? more.version : "git version 2.53.0"
    const copies = join(root, `computer-${++computers}`)
    const open = (address) => git(folderOf(address), join(copies, address.split("/").at(-1)), { run: runGit })
    return { open, ...connector({ open, gh: (args) => answer(args, gh), gitVersion: async () => version }) }
  }
  return { root, repositories, asked, make, inRepository, computer }
}

test("github: the first computer makes a private repository and starts it, and the second one finds it", async (t) => {
  const { repositories, computer, asked } = setup(t)
  const [A, B] = [computer(), computer()]
  const first = await A.personal()
  assert.deepEqual({ ...first, space: undefined }, { address: `https://github.com/Ada/${NAME}.git`, login: "Ada", created: true, space: undefined })
  const second = await B.personal()
  assert.deepEqual(second, { ...first, created: false })
  assert.deepEqual([...repositories.keys()], [NAME])
  const { private: isPrivate, has_issues, has_wiki, has_projects, auto_init } = repositories.get(NAME)
  assert.deepEqual({ isPrivate, has_issues, has_wiki, has_projects, auto_init }, { isPrivate: true, has_issues: false, has_wiki: false, has_projects: false, auto_init: undefined })
  await A.open(first.address).publish(files(["17 days"]))
  const there = B.open(second.address)
  assert.equal((await there.refresh()).kind, "personal")
  assert.deepEqual(await versionsIn(there), ["17 days"])
  assert.equal(asked.filter((args) => args.includes("POST")).length, 1)
})

test("github: connecting again changes nothing", async (t) => {
  const { computer, inRepository } = setup(t)
  const A = computer()
  const first = await A.personal()
  const before = inRepository(NAME, "rev-parse", "main")
  assert.deepEqual(await A.personal(), { ...first, created: false })
  assert.equal(inRepository(NAME, "rev-parse", "main"), before)
})

test("github: two computers that connect at the same time get the same space", async (t) => {
  const { computer, repositories } = setup(t)
  // Both look before either has made it.
  let looking = 0
  const { promise: both, resolve } = Promise.withResolvers()
  const answer = async (args, gh) => {
    const result = await gh(args)
    if (args.some((each) => each.startsWith("repos/")) && looking < 2) {
      if (++looking === 2) resolve()
      await both
    }
    return result
  }
  const all = await Promise.all([computer({ answer }).personal(), computer({ answer }).personal()])
  assert.equal(all[0].space, all[1].space)
  assert.deepEqual(all.map(({ created }) => created).sort(), [false, true])
  assert.equal(repositories.size, 1)
})

test("github: if it was cut after making the repository, the next time it is started and no other is made", async (t) => {
  const { computer, repositories } = setup(t)
  const runGit = async (args, ...rest) => (args[0] === "fetch" ? reply(128, "", "fatal: unable to access 'https://github.com/': Could not resolve host: github.com") : run(args, ...rest))
  await assert.rejects(computer({ runGit }).personal(), code("offline"))
  assert.equal(repositories.size, 1)
  const { created, space } = await computer().personal()
  assert.equal(created, false)
  assert.ok(space)
  assert.equal(repositories.size, 1)
})

test("github: one whose files were all taken away counts as empty", async (t) => {
  const { computer, make, inRepository } = setup(t)
  make(NAME)
  const tree = inRepository(NAME, "hash-object", "-t", "tree", "-w", "--stdin")
  inRepository(NAME, "update-ref", "refs/heads/main", inRepository(NAME, "-c", "user.name=Ada", "-c", "user.email=ada@example.com", "commit-tree", tree, "-m", "Nothing"))
  assert.ok((await computer().personal()).space)
})

test("github: a repository with something else is left as it is", async (t) => {
  const { computer, make, inRepository } = setup(t)
  make(NAME)
  const fill = (branch) => {
    const blob = execFileSync("git", ["-C", inRepository(NAME, "rev-parse", "--absolute-git-dir"), "hash-object", "-w", "--stdin"], { input: "Hello", encoding: "utf8" }).trim()
    const tree = execFileSync("git", ["-C", inRepository(NAME, "rev-parse", "--absolute-git-dir"), "mktree"], { input: `100644 blob ${blob}\tREADME.md\n`, encoding: "utf8" }).trim()
    inRepository(NAME, "update-ref", `refs/heads/${branch}`, inRepository(NAME, "-c", "user.name=Ada", "-c", "user.email=ada@example.com", "commit-tree", tree, "-m", "First"))
  }
  fill("main")
  const before = inRepository(NAME, "for-each-ref")
  await assert.rejects(computer().personal(), code("taken"))
  assert.equal(inRepository(NAME, "for-each-ref"), before)
  // Also if what it has is in another branch.
  inRepository(NAME, "update-ref", "-d", "refs/heads/main")
  fill("trunk")
  await assert.rejects(computer().personal(), code("taken"))
  assert.equal(inRepository(NAME, "for-each-ref", "--format=%(refname)"), "refs/heads/trunk")
})

test("github: a space with other people is not taken for the personal one", async (t) => {
  const { computer, make } = setup(t)
  const { clone_url: address } = make(NAME)
  await computer().open(address).create("shared")
  await assert.rejects(computer().personal(), code("taken"))
})

test("github: one that is not private is not used, whoever made it", async (t) => {
  for (const before of [true, false]) {
    const { computer, make, inRepository, repositories } = setup(t)
    if (before) make(NAME, { private: false })
    // GitHub, or the rules of an account, may not do what it was asked for.
    const answer = async (args, gh) => {
      const result = await gh(args)
      if (!args.includes("POST")) return result
      repositories.get(NAME).private = false
      return reply(0, repositories.get(NAME))
    }
    await assert.rejects(computer({ answer }).personal(), code("public"))
    assert.equal(inRepository(NAME, "for-each-ref"), "", "nothing was started in it")
  }
})

test("github: if that name takes to the repository of somebody else, it is not used", async (t) => {
  const { computer, make, inRepository } = setup(t)
  make(NAME, { owner: { login: "Eve" }, clone_url: `https://github.com/Eve/${NAME}.git` })
  await assert.rejects(computer().personal(), code("taken"))
  make("other", {})
  assert.equal(inRepository(NAME, "for-each-ref"), "")
})

test("github: one for sharing is new each time, and its name says nothing", async (t) => {
  const { computer, repositories, asked } = setup(t)
  const A = computer()
  const all = [await A.shared(), await A.shared()]
  assert.notEqual(all[0].address, all[1].address)
  for (const { address, space, created, login } of all) {
    assert.match(address, /^https:\/\/github\.com\/Ada\/opencode-teams-shared-[0-9a-f]{8}\.git$/)
    assert.deepEqual({ created, login }, { created: true, login: "Ada" })
    const there = await A.open(address).refresh()
    assert.deepEqual({ space: there.space, kind: there.kind }, { space, kind: "shared" })
  }
  for (const each of repositories.values()) assert.equal(each.private, true)
  assert.equal(asked.some((args) => args.some((each) => each.startsWith("repos/"))), false, "there is nothing to look for")
})

test("github: if the name of one for sharing is taken, that one is not used", async (t) => {
  const { computer, make } = setup(t)
  const answer = async (args, gh) => {
    const name = args.find((each) => each.startsWith("name="))?.slice(5)
    if (name) make(name)
    return gh(args)
  }
  await assert.rejects(computer({ answer }).shared(), code("failed"))
})

test("github: another name can be used, for the lab", async (t) => {
  const { computer, repositories } = setup(t)
  await computer().personal("opencode-teams-lab-personal")
  assert.deepEqual([...repositories.keys()], ["opencode-teams-lab-personal"])
})

test("github: each reason why it cannot be has its code", async (t) => {
  const { computer, repositories } = setup(t)
  const cases = {
    "signed-out": [
      reply(4, "", "To get started with GitHub CLI, please run:  gh auth login\nAlternatively, populate the GH_TOKEN environment variable with a GitHub API authentication token."),
      refusal(401, "Bad credentials"),
    ],
    offline: [
      reply(1, "", "error connecting to api.github.com\ncheck your internet connection or https://githubstatus.com"),
      reply(1, "", 'Get "https://api.github.com/user": proxyconnect tcp: dial tcp 127.0.0.1:9: connect: connection refused'),
      reply(1, "", 'Get "https://api.github.com/user": net/http: TLS handshake timeout'),
      refusal(503, "Service Unavailable"),
      reply(-1, "", "It did not answer in time"),
    ],
    denied: [refusal(403, "Resource not accessible by personal access token")],
    busy: [refusal(403, "You have exceeded a secondary rate limit. Please wait a few minutes before you try again."), refusal(429, "Too Many Requests"), refusal(403, "API rate limit exceeded for user ID 1.")],
    failed: [reply(1, "", "something nobody has seen before"), reply(0, "this is not JSON"), reply(0, {})],
  }
  for (const [wanted, answers] of Object.entries(cases)) for (const each of answers) await assert.rejects(computer({ answer: async () => each }).personal(), code(wanted), each.err)
  // To make one needs a permission that to look does not: GitHub answers 404 then.
  const answer = (args, gh) => (args.includes("POST") ? refusal(404, "Not Found") : gh(args))
  await assert.rejects(computer({ answer }).personal(), code("denied"))
  // Not knowing whether it is there is not knowing that it is not.
  let made = 0
  const unsure = (args, gh) => (args.includes("POST") && made++, args.some((each) => each.startsWith("repos/")) ? refusal(503, "Service Unavailable") : gh(args))
  await assert.rejects(computer({ answer: unsure }).personal(), code("offline"))
  assert.equal(made, 0)
  await assert.rejects(computer({ answer: async () => refusal(401, "Bad credentials") }).shared(), code("signed-out"))
  await assert.rejects(computer({ version: undefined }).shared(), code("no-git"))
  assert.equal(repositories.size, 0)
})

test("github: an address that is not of GitHub is not used, whatever the answer says", async (t) => {
  for (const clone_url of [undefined, "https://example.com/Ada/x.git", "https://github.com.example.com/Ada/x.git", "https://ada:key@github.com/Ada/x.git", "ext::sh -c x"]) {
    const { make, computer } = setup(t)
    make(NAME, { clone_url })
    await assert.rejects(computer().personal(), code("failed"), String(clone_url))
  }
})

test("github: whether a repository is empty is looked at each time", async (t) => {
  const { computer, make } = setup(t)
  const { clone_url: address } = make(NAME)
  assert.equal(await computer().open(address).isEmpty(), true)
  const A = computer().open(address)
  assert.equal(await A.isEmpty(), true)
  await computer().open(address).create("personal")
  assert.equal(await A.isEmpty(), false)
  assert.equal(await computer().open(address).isEmpty(), false)
})

test("github: without gh it says so, and nothing is asked", async (t) => {
  const { computer } = setup(t)
  const { open } = computer()
  await assert.rejects(connector({ open, gh: undefined, gitVersion: async () => "git version 2.53.0" }).personal(), code("no-gh"))
})

test("github: without Git, or with an old one, it says so before making anything", async (t) => {
  const { computer, asked } = setup(t)
  for (const version of [undefined, "", "git version 2.28.1", "git version 1.30.0", "git version 1.9.5.msysgit.0"]) await assert.rejects(computer({ version }).personal(), code("no-git"), String(version))
  assert.equal(asked.length, 0)
  for (const version of ["git version 2.29.0", "git version 2.47.1.windows.2", "git version 2.39.5 (Apple Git-154)", "git version 3.0.0"]) assert.ok(await computer({ version }).personal(), version)
})

test("github: no key is in an error, neither of gh nor of Git", async (t) => {
  const { computer, root } = setup(t)
  for (const key of [KEY, "github_pat_11AAAAAAA0madeup_madeup", "ghp_madeupmadeupmadeupmadeupmadeup0000"]) {
    await assert.rejects(computer({ answer: async () => reply(1, "", `Authorization: token ${key} was refused`) }).personal(), (error) => !JSON.stringify([error.message, error.stack]).includes(key) && /was refused/.test(error.message))
    const runGit = async (args, ...rest) => (args[0] === "fetch" ? reply(128, "", `fatal: password=${key} was refused`) : run(args, ...rest))
    await assert.rejects(git(join(root, "x.git"), join(root, `copy-${key}`), { run: runGit }).refresh(), (error) => !error.message.includes(key) && /was refused/.test(error.message))
  }
})

test("github: gh is found by its whole path, never in the folder one is in", (t) => {
  const root = mkdtempSync(join(tmpdir(), "teams-find-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const program = process.platform === "win32" ? "gh.exe" : "gh"
  const [inPath, usual, empty] = ["in path", "usual", "empty"].map((name) => join(root, name))
  for (const folder of [inPath, usual, empty]) mkdirSync(folder)
  for (const folder of [inPath, usual]) {
    writeFileSync(join(folder, program), "")
    chmodSync(join(folder, program), 0o755)
  }
  mkdirSync(join(empty, program)) // A folder with that name is not it.
  assert.equal(findGh({ path: [empty, inPath].join(delimiter), usual: [usual] }), join(inPath, program))
  assert.equal(findGh({ path: empty, usual: [usual] }), join(usual, program))
  const here = process.cwd()
  process.chdir(inPath)
  try {
    assert.equal(findGh({ path: ["", "."].join(delimiter), usual: [] }), undefined)
  } finally {
    process.chdir(here) // Windows does not delete the folder one is in.
  }
  assert.equal(findGh({ path: "", usual: [] }), undefined)
})

test("github: Git gets its access only from gh, whatever this computer has set", { skip: process.platform === "win32" && "it needs a script that can be run" }, async (t) => {
  const root = mkdtempSync(join(tmpdir(), "teams-access-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const script = (name, user) => {
    mkdirSync(join(root, name), { recursive: true })
    const file = join(root, name, "gh")
    writeFileSync(file, `#!/bin/sh\necho "$@" >> '${join(root, "asked").replaceAll("'", "'\\''")}'\n[ "$3" = get ] || exit 1\nwhile read -r line && [ -n "$line" ]; do case "$line" in username=?*) exit 1;; esac; done\nprintf 'username=${user}\\npassword=made-up\\n'\n`)
    chmodSync(file, 0o755)
    return file
  }
  const mine = script("the program's folder", "from-gh")
  const other = script("other", "from-another")
  const address = "https://github.com/ada/returns.git"
  const config = join(root, "config")
  writeFileSync(config, `[credential]\n\thelper = !'${other}' generic\n\tusername = eve\n[credential "https://github.com"]\n\thelper = !'${other}' own\n\tusername = eve\n[url "git@github.com:"]\n\tinsteadOf = https://github.com/\n`)
  process.env.GIT_CONFIG_GLOBAL = config
  t.after(() => (process.env.GIT_CONFIG_GLOBAL = "/dev/null"))
  const settings = accessWith(mine, address)
  const filled = await run(["credential", "fill"], { settings, input: "protocol=https\nhost=github.com\npath=ada/returns.git\n\n" })
  assert.match(`${filled.out}`, /^username=from-gh$/m)
  assert.equal(readFileSync(join(root, "asked"), "utf8"), "auth git-credential get\n")
  // Many have a rule that turns these addresses into the ones of ssh, that knows nothing of gh.
  assert.equal(`${(await run(["ls-remote", "--get-url", address], { settings })).out}`.trim(), address)
})

test("github: a repository opened with gh uses its access for what goes over the network, and only for that", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "teams-access-"))
  t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }))
  const remote = join(root, "remote.git")
  execFileSync("git", ["init", "-q", "--bare", "--initial-branch=main", remote])
  const used = new Map()
  const spy = (args, options) => (used.set(args[0], Boolean(options.settings?.length)), run(args, options))
  await git(remote, join(root, "mine"), { run: spy, gh: "/usr/bin/gh" }).create("personal")
  await git(remote, join(root, "mine"), { run: spy, gh: "/usr/bin/gh" }).isEmpty()
  assert.deepEqual([...used].filter(([, with_]) => with_).map(([command]) => command).sort(), ["fetch", "ls-remote", "push"])
  used.clear()
  await git(remote, join(root, "other"), { run: spy }).refresh()
  assert.equal([...used.values()].some(Boolean), false)
})

test("github: a program runs without a shell, cannot ask, and is stopped if it does not answer", async () => {
  const say = "process.stdout.write(JSON.stringify([process.argv.slice(1), process.env.GH_PROMPT_DISABLED, process.env.GH_DEBUG ?? null]))"
  process.env.GH_DEBUG = "api"
  try {
    const { code: ended, out } = await runProgram(process.execPath, ["-e", say, "--", "$(touch x) ; y", '"'], { env: { GH_PROMPT_DISABLED: "1", GH_DEBUG: undefined } })
    assert.equal(ended, 0)
    assert.deepEqual(JSON.parse(out), [["$(touch x) ; y", '"'], "1", null])
  } finally {
    delete process.env.GH_DEBUG
  }
  assert.equal((await runProgram(process.execPath, ["-e", "process.exit(0)"], { input: Buffer.alloc(20_000_000) })).code, 0, "also if it does not read what it is given")
  const slow = await runProgram(process.execPath, ["-e", "setTimeout(() => {}, 60000)"], { timeout: 200 })
  assert.deepEqual([slow.code, /did not answer in time/.test(slow.err)], [-1, true])
  assert.equal((await runProgram(join(tmpdir(), "not-there"), [])).code, -1)
})

test("github: with a program in this computer, it is asked as the made-up one, and nothing of it is printed", { skip: process.platform === "win32" && "it needs a script that can be run" }, async (t) => {
  const root = mkdtempSync(join(tmpdir(), "teams-program-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const program = join(root, "gh")
  writeFileSync(program, `#!/bin/sh\necho "$* $GH_PROMPT_DISABLED $GH_DEBUG" > '${join(root, "asked")}'\necho 'gh: Bad credentials (HTTP 401)' >&2\nexit 1\n`)
  chmodSync(program, 0o755)
  process.env.GH_DEBUG = "api"
  t.after(() => delete process.env.GH_DEBUG)
  await assert.rejects(connectorOfThisComputer({ open: () => assert.fail("there is nothing to open"), program }).personal(), code("signed-out"))
  assert.equal(readFileSync(join(root, "asked"), "utf8"), "api --hostname github.com user 1 \n")
})
