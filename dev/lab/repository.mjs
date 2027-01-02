// The handover of `src/` through a Git repository, with the real OpenCode: on each computer someone only
// opens it, writes and closes it. The repository is on this disk: node dev/lab/repository.mjs
//
// Ends with 0 if it could see what happens, whatever the verdict, and with 1 if it could not.
import { execFileSync } from "node:child_process"
import { randomUUID } from "node:crypto"
import { release, type } from "node:os"
import { join } from "node:path"
import { git } from "../../src/destinations/git.mjs"
import { fingerprint, isName, marked, markOf, movedOn, readVersion } from "../../src/versions.mjs"
import { leftovers, sameVersion, until, withComputers } from "./computers.mjs"
import { evidence } from "./evidence.mjs"
import { installOverGit, notesOf as notes } from "./installed.mjs"
import { times } from "./provider.mjs"
import { findPython, terminalOf } from "./terminal.mjs"

// What whoever runs this has set for Git does not count.
Object.assign(process.env, { GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null" })
const report = evidence("repository")
const older = leftovers()
const python = findPython()
/** Said in the sessions without a mark. It must not reach the repository. */
const PRIVATE = { A: "marker-private-a", B: "marker-private-b" }
/** Who uses both computers, as the plugin is told. */
const PERSON = "Ada"
/** What is of each computer and does not travel. */
const rule = (computer) => [{ action: "read", resource: `made-up-${computer.name}/*`, effect: "allow" }]

const { result, ignored } = await withComputers({ A: { project: "work/shop" }, B: { project: "projects/laptop/shop" } }, async (computers, exchange) => {
  const { A, B } = computers
  const version = sameVersion({ A: await A.version(), B: await B.version() })
  const address = join(exchange, "space.git")
  const inRemote = (...args) => execFileSync("git", ["-C", address, ...args], { maxBuffer: 256 * 1024 * 1024 })
  execFileSync("git", ["init", "-q", "--bare", "--initial-branch=main", address])
  const { space } = await git(address, join(exchange, "start")).create("personal")

  const terminals = {}
  for (const each of [A, B]) {
    installOverGit(each, address, { person: PERSON, device: each.name, opencode: version })
    terminals[each.name] = terminalOf(each, python)
  }
  const conversation = (computer) => computer.model.requests.filter((request) => request.kind === "conversation")
  const exported = (computer, id) => computer.api("GET", `/api/experimental/session/${id}/export`)
  const listed = (computer, archived) => computer.api("GET", `/api/session?limit=100&archived=${archived}`)

  /** What is in the repository: the version of each file, and how much the disk has of all its history. */
  const stored = () => new Map(inRemote("ls-tree", "-r", "--full-tree", "main").toString().trim().split("\n").map((line) => line.split("\t")).map(([entry, name]) => [name, entry.split(" ")[2]]))
  const onDisk = () => inRemote("cat-file", "--batch-all-objects", "--batch-check=%(objectsize:disk)").toString().trim().split("\n").reduce((sum, size) => sum + Number(size), 0)

  /** The marked conversations: what was decided, how the last one who wrote left it, and its session in each computer. */
  const shared = {}
  const visits = []
  const answers = []
  const own = { A: [], B: [] }
  /** How each session was when its computer was closed. */
  const left = {}

  /** Creates a session. The mark is put through the API: there is no button for it yet. */
  async function create(computer, title, mark) {
    const { id } = await computer.createSession(title)
    report.check(`"${title}" is born unmarked`, undefined, markOf((await exported(computer, id)).info))
    if (!mark) return id
    const key = randomUUID()
    await computer.api("PATCH", `/api/session/${id}`, { metadata: marked({}, { space, conversation: key, session: id }), permissions: rule(computer) })
    shared[title] = { key, decisions: [], last: undefined, in: { [computer.name]: id } }
    return id
  }

  async function secret(computer) {
    own[computer.name].push(await create(computer, `Private of ${computer.name}`))
    report.check(`${computer.name} finishes in its private session`, "succeeded", await computer.say(own[computer.name][0], `Only for me. ${PRIVATE[computer.name]}`))
  }

  /** Writes in a marked conversation, waits for the plugin to deliver it and looks at what that added to the repository. */
  async function write(computer, title, text, decision) {
    const each = shared[title]
    const id = each.in[computer.name]
    const before = { notes: notes(computer).length, files: stored(), bytes: onDisk() }
    report.check(`${computer.name} finishes: ${text}`, "succeeded", await computer.say(id, text))
    const sent = await until(`${computer.name} delivers "${title}"`, () => notes(computer).slice(before.notes).find((note) => note.what === "delivered" && note.session === id))
    if (decision) each.decisions.push(decision)
    const now = await exported(computer, id)
    report.check(`${computer.name}: what it delivered is all there is`, false, movedOn(now))
    each.last = fingerprint(now)

    const files = stored()
    const added = [...files.keys()].filter((name) => !before.files.has(name))
    const name = added.find((each) => each.includes(sent.version))
    const { keeps, adds, author, info } = readVersion(name, inRemote("cat-file", "blob", files.get(name)))
    report.check(`${computer.name}: nothing that was stored changes, and only what is new is added`, { changed: [], messages: adds.length, versions: 1, other: 0 }, {
      changed: [...before.files].filter(([name, hash]) => files.get(name) !== hash).map(([name]) => name),
      messages: added.filter((each) => each.includes("/messages/")).length, versions: added.filter((each) => each.includes("/versions/")).length, other: added.filter((each) => !/\/(messages|versions)\//.test(each)).length,
    })
    report.check(`${computer.name}: it keeps all it had, and says who wrote it`, { keeps: each.size ?? 0, author: { person: PERSON, device: computer.name } }, { keeps, author })
    report.check(`${computer.name}: neither permissions nor folders are sent`, [], ["permissions", "location", "subpath", "projectID"].filter((field) => field in info))
    each.size = now.messages.length
    answers.push({ in: computer.name, conversation: title, messages: now.messages.length, added: adds.length, bytesOnDisk: onDisk() - before.bytes })
    return conversation(computer).at(-1)
  }
  const decide = (computer, title, text) => write(computer, title, text, text)

  /** Asks without saying the answers, and looks at whether the model gets them. */
  async function ask(computer, title, question) {
    const { decisions } = shared[title]
    const request = await write(computer, title, question)
    const places = decisions.map((each) => JSON.stringify(request.body).indexOf(each))
    report.check(`${computer.name}: the model gets every decision of "${title}", once each and in order`, { times: decisions.map(() => 1), inOrder: true }, { times: decisions.map((each) => times(request, each)), inOrder: places.every((place, i) => place > (places[i - 1] ?? -1)) })
    visits.at(-1).modelGets = request.body.messages.filter((message) => message.role !== "system").map(({ role, content }) => ({ role, content }))
  }

  /** Opens OpenCode and looks at what happened by itself. `arrive` names what should have changed. */
  async function open(computer, arrive) {
    const window = terminals[computer.name]
    const visit = `visit ${visits.length + 1}, ${computer.name}`
    const alive = computer.pids().length > 0
    const past = notes(computer).length
    const asked = computer.model.requests.length
    const old = Object.fromEntries(arrive.filter((title) => shared[title].in[computer.name]).map((title) => [title, shared[title].in[computer.name]]))
    const at = await window.open()
    const checked = await until(`${visit}: the terminal opens and asks the plugin to receive`, () => notes(computer).slice(past).find((note) => note.what === "checked" && note.why === window.why), 60)
    const written = notes(computer).slice(past)
    const received = written.filter((note) => note.what === "received")
    await until(`${visit}: it is drawn`, async () => window.ready(await window.screen()))

    const now = computer.running()
    if (!computer.pids().includes(now.pid) || Number(new URL(now.url).port) !== computer.ports.server) throw new Error(`${visit}: the server that answers is not its own: ${now.pid} at ${now.url}`)
    report.check(`${visit}: the plugin brings in what changed, and only that`, arrive.map((title) => shared[title].key).sort(), received.map((note) => note.conversation).sort())
    report.check(`${visit}: nothing else is noted`, [], written.filter((note) => !["loaded", "received", "checked"].includes(note.what)))
    report.check(`${visit}: receiving asks the model nothing`, asked, computer.model.requests.length)

    const active = await listed(computer, false)
    const archived = await listed(computer, true)
    for (const [title, each] of Object.entries(shared)) {
      const here = await Promise.all(active.filter((info) => markOf(info)?.conversation === each.key).map((info) => exported(computer, info.id)))
      report.check(`${visit}: "${title}" is up to date, in one active version`, [each.last], here.map(fingerprint))
      if (!here[0]) continue
      const { info } = here[0]
      each.in[computer.name] = info.id
      report.check(`${visit}: and it is of this computer, with its title and nothing halfway`, { directory: computer.project, title, arriving: undefined, pending: undefined }, { directory: info.location.directory, title: info.title, arriving: markOf(info).arriving, pending: markOf(info).pending })
      if (old[title]) report.check(`${visit}: it has the permissions this computer had given it`, left[old[title]].permissions, info.permissions)
      else if (arrive.includes(title)) report.check(`${visit}: no permission came with it`, undefined, info.permissions)
    }
    for (const [title, id] of Object.entries(old)) {
      const info = archived.find((each) => each.id === id)
      const { messages } = await exported(computer, id)
      report.check(`${visit}: the earlier version of "${title}" is archived, unmarked and whole`, { archived: true, mark: undefined, asItWas: true }, { archived: Boolean(info), mark: info && markOf(info), asItWas: left[id].messages === JSON.stringify(messages) })
    }
    report.check(`${visit}: its sessions without a mark are the ones it had`, own[computer.name], active.filter((info) => !markOf(info)).map((info) => info.id))
    const list = await window.list()
    report.check(`${visit}: the list shows each marked conversation once`, Object.keys(shared).map((title) => [title, 1]), Object.keys(shared).map((title) => [title, list.filter((line) => line.includes(title)).length]))
    visits.push({
      in: computer.name,
      before: alive ? "window closed, server on" : "all off",
      received: received.length,
      // From starting the program to the plugin writing it down.
      millisecondsToReceived: received.length ? received.at(-1).at - at : undefined,
      millisecondsToChecked: checked.at - at,
      archivedSoFar: archived.length,
    })
  }

  /** Closes the window, and the server too if it is `everything`. */
  async function close(computer, everything) {
    for (const { id } of await listed(computer, false)) {
      const { info, messages } = await exported(computer, id)
      left[id] = { messages: JSON.stringify(messages), permissions: info.permissions }
    }
    report.check(`${computer.name}: the terminal closes with Ctrl+C`, "keys", await terminals[computer.name].close())
    if (everything) await computer.stop()
    report.check(`${computer.name}: ${everything ? "nothing is left running" : "the server is still on"}`, !everything, computer.pids().length > 0)
  }

  try {
    // 1. In A: the first decision, and a private session.
    await open(A, [])
    await create(A, "Made-up returns", true)
    await decide(A, "Made-up returns", "The return period is 17 days. marker-juniper")
    await secret(A)
    await close(A, true)

    // 2. In B: it is there. Another decision, and two new sessions, one of them marked.
    await open(B, ["Made-up returns"])
    await ask(B, "Made-up returns", "How long is the return period?")
    await decide(B, "Made-up returns", "Make it 21 days. marker-kelp")
    await create(B, "Made-up shipping", true)
    await decide(B, "Made-up shipping", "Shipping is free from 40 euros. marker-lotus")
    await secret(B)
    await close(B, true)

    // 3. In A: both are there.
    await open(A, ["Made-up returns", "Made-up shipping"])
    await ask(A, "Made-up shipping", "When is shipping free?")
    await ask(A, "Made-up returns", "How long is it now, and how long was it before?")
    await decide(A, "Made-up returns", "Refunds go to the same card. marker-maple")
    await close(A, true)

    // 4. In B, the same. Then once more each way, closing only the terminal.
    await open(B, ["Made-up returns", "Made-up shipping"])
    await ask(B, "Made-up returns", "What have we decided?")
    await close(B, false)
    await open(A, ["Made-up returns"])
    await decide(A, "Made-up returns", "Returns by post are free. marker-nettle")
    await close(A, false)
    await open(B, ["Made-up returns"])
    await ask(B, "Made-up returns", "And by post?")
    await close(B, true)
    await A.stop()

    // What is in the repository, in all its history.
    const everything = inRemote("cat-file", "--batch-all-objects", "--batch", "--unordered").toString("latin1")
    const sent = [A, B].flatMap(notes).filter((note) => note.what === "delivered")
    const names = [...stored().keys()]
    report.check("each version of the repository is a delivery the plugin wrote down", sent.map((note) => note.version).sort(), names.filter((name) => name.includes("/versions/")).map((name) => /([^/]+)\.json$/.exec(name)[1]).sort())
    report.check("there is one commit for each, and the one that started it", sent.length + 1, Number(inRemote("rev-list", "--count", "main")))
    report.check("all of them are of the two marked conversations", Object.values(shared).map((each) => each.key).sort(), [...new Set(sent.map((note) => note.conversation))].sort())
    report.check("nothing is there but what the format says", [], names.filter((name) => !isName(name)))
    report.check("nothing of the sessions without a mark is there", [], [...Object.values(PRIVATE), "Private of", "Only for me", ...own.A, ...own.B].filter((text) => everything.includes(text)))
    report.check("and it would be found: what was said in the marked ones is", true, everything.includes("marker-juniper"))
    report.check("nor the permissions or the folders of any computer", [], ["made-up-A/", "made-up-B/", A.root, B.root].filter((text) => everything.includes(text)))
    report.check("nothing failed in any visit", [], [A, B].flatMap(notes).filter((note) => !["loaded", "received", "delivered", "checked"].includes(note.what)))

    return {
      opencode: version,
      git: execFileSync("git", ["--version"]).toString().trim(),
      system: `${type()} ${release()} ${process.arch}`,
      node: process.version,
      pluginRunsIn: notes(A).find((note) => note.what === "loaded").runtime,
      client: "the terminal, opened and closed; the messages are sent to its server through the HTTP API",
      repository: { where: "a folder on this disk, with no network", commits: sent.length + 1, files: names.length, bytesOnDisk: onDisk() },
      visits, answers,
    }
  } finally {
    for (const each of Object.values(terminals)) await each.close().catch(() => {})
  }
})

report.check("nothing of the lab is left on the disk", [], leftovers().filter((folder) => !older.includes(folder)))
console.log(`\nOpenCode ${result.opencode} · ${result.git} · ${result.system} · Node ${result.node} · the plugin runs in ${result.pluginRunsIn}`)
for (const { modelGets, ...visit } of result.visits) console.log(JSON.stringify(visit))
for (const answer of result.answers) console.log(JSON.stringify(answer))
console.log(`repository: ${JSON.stringify(result.repository)}`)
report.save({ ...result, realFolders: { changed: 0, writtenByTheUsersOwnOpenCode: ignored.length } })
