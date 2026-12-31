// The handover happens by itself: on each computer someone only opens OpenCode, writes and closes it.
// A plugin of the lab delivers and receives: node dev/lab/automatic.mjs
//
// Ends with 0 if it could see what happens, whatever the verdict, and with 1 if it could not.
import { randomUUID } from "node:crypto"
import { cpSync, existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs"
import { release, type } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { leftovers, sameVersion, until, withComputers } from "./computers.mjs"
import { desktopOf } from "./desktop.mjs"
import { evidence } from "./evidence.mjs"
import { times } from "./provider.mjs"
import { findPython, terminalOf } from "./terminal.mjs"
import { fingerprint, marked, markOf, movedOn } from "./versions.mjs"

const report = evidence("automatic")
const older = leftovers()
const python = findPython()
const sleep = (ms) => new Promise((done) => setTimeout(done, ms))
/** Said in the sessions without a mark. It must not reach the exchange folder. */
const PRIVATE = { A: "marker-private-a", B: "marker-private-b" }

/** Puts the lab's plugin in the computer's configuration, as a copy inside its own profile. */
function install({ root, env }, exchange) {
  const here = (path) => fileURLToPath(new URL(path, import.meta.url))
  cpSync(here("plugin"), join(root, "teams/plugin"), { recursive: true })
  cpSync(here("versions.mjs"), join(root, "teams/versions.mjs"))
  const file = join(env.XDG_CONFIG_HOME, "opencode/opencode.json")
  const config = JSON.parse(readFileSync(file, "utf8"))
  config.plugins = [{ package: join(root, "teams/plugin"), options: { exchange, log: join(root, "teams/notes.jsonl") } }]
  writeFileSync(file, JSON.stringify(config, null, 2))
}

const { result, ignored } = await withComputers({ A: { project: "work/shop" }, B: { project: "projects/laptop/shop" } }, async (computers, exchange) => {
  const { A, B } = computers
  const version = sameVersion({ A: await A.version(), B: await B.version() })
  const terminals = {}
  for (const each of [A, B]) {
    install(each, exchange)
    terminals[each.name] = terminalOf(each, python)
  }
  const delivered = () => readdirSync(exchange).sort()
  const conversation = (computer) => computer.model.requests.filter((request) => request.kind === "conversation")
  const exported = (computer, id) => computer.api("GET", `/api/experimental/session/${id}/export`)
  const listed = (computer, archived) => computer.api("GET", `/api/session?limit=100&archived=${archived}`)
  /** What the plugin wrote down in this computer. */
  const notes = (computer) => {
    const file = join(computer.root, "teams/notes.jsonl")
    return existsSync(file) ? readFileSync(file, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line)) : []
  }

  /** The marked conversations: what was decided, how the last one who wrote left it, and its session in each computer. */
  const shared = {}
  const visits = []

  /** Creates a session. The mark is put through the API: the lab has no button for it. */
  const create = async (computer, title, mark) => {
    const { id } = await computer.createSession(title)
    report.check(`"${title}" is born unmarked`, undefined, markOf((await exported(computer, id)).info))
    if (!mark) return id
    const key = randomUUID()
    await computer.api("PATCH", `/api/session/${id}`, { metadata: marked({}, { conversation: key, session: id }) })
    shared[title] = { key, decisions: [], last: undefined, in: { [computer.name]: id } }
    return id
  }

  /** Writes in a marked conversation, and waits for the plugin to deliver it. */
  const write = async (computer, title, text, decision) => {
    const each = shared[title]
    const id = each.in[computer.name]
    const before = notes(computer).length
    report.check(`${computer.name} finishes: ${text}`, "succeeded", await computer.say(id, text))
    await until(`${computer.name} delivers "${title}"`, () => notes(computer).slice(before).some((note) => note.what === "delivered" && note.session === id))
    if (decision) each.decisions.push(decision)
    const now = await exported(computer, id)
    report.check(`${computer.name}: what it delivered is all there is`, false, movedOn(now))
    each.last = fingerprint(now)
    return conversation(computer).at(-1)
  }
  const decide = (computer, title, text) => write(computer, title, text, text)
  const ask = async (computer, title, question) => {
    const { decisions } = shared[title]
    const request = await write(computer, title, question)
    const places = decisions.map((each) => JSON.stringify(request.body).indexOf(each))
    report.check(`${computer.name}: the model gets every decision of "${title}", once each and in order`, { times: decisions.map(() => 1), inOrder: true }, { times: decisions.map((each) => times(request, each)), inOrder: places.every((place, i) => place > (places[i - 1] ?? -1)) })
    visits.at(-1).modelGets = request.body.messages.filter((message) => message.role !== "system").map(({ role, content }) => ({ role, content }))
  }

  /** Opens OpenCode and looks at what happened by itself. `arrive` names what should have changed. */
  const open = async (computer, arrive, window = terminals[computer.name]) => {
    const visit = `visit ${visits.length + 1}, ${computer.name}`
    const alive = computer.pids().length > 0
    const server = alive && computer.running().pid
    const past = notes(computer).length
    const asked = computer.model.requests.length
    const old = Object.fromEntries(arrive.filter((title) => shared[title].in[computer.name]).map((title) => [title, shared[title].in[computer.name]]))
    // Only with the server on can it be asked before opening.
    if (alive) report.check(`${visit}: before opening, nothing had arrived`, [], (await Promise.all(Object.entries(old).map(async ([title, id]) => fingerprint(await exported(computer, id)) === shared[title].last && title))).filter(Boolean))
    const at = await window.open()
    const fresh = () => notes(computer).slice(past)
    const checked = await until(`${visit}: ${window.why} and asks the plugin to receive`, () => fresh().find((note) => note.what === "checked" && note.why === window.why), 60)
    const written = fresh()
    const received = written.filter((note) => note.what === "received")
    // The first drawing can come after the handover. The terminal's notice stays for ten seconds.
    const screen = await until(`${visit}: it is drawn`, async () => {
      const lines = await window.screen()
      return window.ready(lines) && (!received.length || window !== terminals[computer.name] || lines.some((line) => line.includes("Teams lab:"))) && lines
    }, 8).catch(() => window.screen())

    // The program that was opened may have started it: it must be this computer's own.
    const now = computer.running()
    if (!computer.pids().includes(now.pid) || Number(new URL(now.url).port) !== computer.ports.server) throw new Error(`${visit}: the server that answers is not its own: ${now.pid} at ${now.url}`)
    if (alive) report.check(`${visit}: it is the server that was on, with its plugin already loaded`, { server, loaded: 0 }, { server: now.pid, loaded: written.filter((note) => note.what === "loaded" && note.directory === computer.project).length })
    report.check(`${visit}: the plugin brings in what changed, and only that`, arrive.map((title) => shared[title].key).sort(), received.map((note) => note.conversation).sort())
    report.check(`${visit}: nothing failed and nothing was refused`, [], written.filter((note) => note.what === "failed" || note.what === "not received"))
    report.check(`${visit}: receiving asks the model nothing`, asked, computer.model.requests.length)

    const active = await listed(computer, false)
    const archived = await listed(computer, true)
    for (const [title, each] of Object.entries(shared)) {
      const here = await Promise.all(active.filter((info) => markOf(info)?.conversation === each.key).map((info) => exported(computer, info.id)))
      report.check(`${visit}: "${title}" is up to date, in one active version`, [each.last], here.map(fingerprint))
      if (here[0]) each.in[computer.name] = here[0].info.id
    }
    for (const [title, id] of Object.entries(old)) {
      const info = archived.find((each) => each.id === id)
      const messages = (await exported(computer, id)).messages
      report.check(`${visit}: the earlier version of "${title}" is archived, unmarked and whole`, { archived: true, mark: undefined, asItWas: true }, { archived: Boolean(info), mark: info && markOf(info), asItWas: left[id] === JSON.stringify(messages) })
    }
    report.check(`${visit}: its sessions without a mark are the ones it had`, own[computer.name], active.filter((info) => !markOf(info)).map((info) => info.id))

    const list = await window.list()
    report.check(`${visit}: the list shows each marked conversation once`, Object.keys(shared).map((title) => [title, 1]), Object.keys(shared).map((title) => [title, list.filter((line) => line.includes(title)).length]))
    visits.push({
      in: computer.name,
      window: window === terminals[computer.name] ? "terminal" : "Desktop",
      before: alive ? "window closed, server on" : "all off",
      received: received.length,
      // From starting the program to the plugin writing it down.
      millisecondsToReceived: received.length ? received.at(-1).at - at : undefined,
      millisecondsToChecked: checked.at - at,
      receivedWhen: received.length ? written.slice(written.indexOf(received.at(-1))).find((note) => note.what === "checked").why : undefined,
      archivedSoFar: archived.length,
      screen, list,
    })
  }

  /** Closes the window, and the server too if it is `everything`. */
  const left = {}
  const close = async (computer, everything, window = terminals[computer.name]) => {
    for (const info of await listed(computer, false)) left[info.id] = JSON.stringify((await exported(computer, info.id)).messages)
    const how = await window.close()
    if (window === terminals[computer.name]) report.check(`${computer.name}: the terminal closes with Ctrl+C`, "keys", how)
    if (everything) await computer.stop()
    report.check(`${computer.name}: ${everything ? "nothing is left running" : "the server is still on"}`, !everything, computer.pids().length > 0)
  }

  const own = { A: [], B: [] }
  const secret = async (computer) => {
    own[computer.name].push(await create(computer, `Private of ${computer.name}`))
    report.check(`${computer.name} finishes in its private session`, "succeeded", await computer.say(own[computer.name][0], `Only for me. ${PRIVATE[computer.name]}`))
  }

  /** Whether a list that is already open shows a session that is created then. */
  const appears = async (computer, window) => {
    own[computer.name].unshift(await create(computer, "Appears later"))
    await sleep(2000)
    return (await window.screen()).some((line) => line.includes("Appears later"))
  }

  const tryDesktop = async (openList) => {
    const app = desktopOf(B)
    try {
      // Desktop asks once whether the plugin's own part may run. Someone has to accept it.
      try {
        await app.open()
        await app.press("Enable")
        await until("Desktop's part of the plugin asks to receive", () => notes(B).some((note) => note.what === "checked" && note.why === app.why), 30)
      } catch (error) {
        return { tested: false, why: error.message }
      }
      await close(B, false, app)
      for (const text of ["Exchanges are free. marker-poplar", "Gifts can be returned. marker-quince"]) {
        await open(A, [])
        await decide(A, "Made-up returns", text)
        await close(A, false)
        await open(B, ["Made-up returns"], app)
        openList.desktop ??= await appears(B, app)
        await close(B, true, app)
      }
      return { tested: true, asksForPermissionOnce: true }
    } finally {
      await app.close()
    }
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

    // 4. In B, the same. From here on only the terminal is closed.
    await open(B, ["Made-up returns", "Made-up shipping"])
    await ask(B, "Made-up returns", "What have we decided?")
    await close(B, false)
    await open(A, ["Made-up returns"])
    await decide(A, "Made-up returns", "Returns by post are free. marker-nettle")
    await close(A, false)
    await open(B, ["Made-up returns"])
    await ask(B, "Made-up returns", "And by post?")
    await close(B, false)
    await open(A, ["Made-up returns"])

    // A list that is already open, when a session appears.
    const showsANewSession = { terminal: await appears(A, terminals.A) }

    // An undo that is still pending does not leave; it does once something else is written.
    const undone = "Never mind this one. marker-oak"
    await write(A, "Made-up returns", undone)
    const files = delivered()
    const id = shared["Made-up returns"].in.A
    const message = (await exported(A, id)).messages.findLast((each) => each.text === undone)
    await A.api("POST", `/api/session/${id}/revert/stage`, { messageID: message.id, files: false })
    await sleep(1000)
    report.check("a pending undo delivers nothing", files, delivered())
    await close(A, false)
    await open(B, ["Made-up returns"])
    const pendingUndo = { undoneMessageInB: JSON.stringify(await exported(B, shared["Made-up returns"].in.B)).includes(undone) }
    await close(B, false)
    await open(A, [])
    await ask(A, "Made-up returns", "Let us go on. What have we decided?")
    report.check("what is written next settles the undo: the undone message is not in A any more", false, JSON.stringify(await exported(A, id)).includes(undone))
    await close(A, false)
    await open(B, ["Made-up returns"])
    report.check("nor in B once it receives", false, JSON.stringify(await exported(B, shared["Made-up returns"].in.B)).includes(undone))
    await close(B, true)

    // The same in Desktop, if it can be opened here: first with its server on, then with all off.
    const desktop = await tryDesktop(showsANewSession)
    await A.stop()

    // What is in the folder both computers share.
    const all = delivered().map((name) => readFileSync(join(exchange, name), "utf8"))
    const sent = [A, B].flatMap(notes).filter((note) => note.what === "delivered")
    report.check("each file of the exchange folder is a delivery the plugin wrote down", sent.map((note) => `${note.version}.json`).sort(), delivered())
    report.check("all of them are of the two marked conversations", Object.values(shared).map((each) => each.key).sort(), [...new Set(all.map((text) => JSON.parse(text).conversation))].sort())
    report.check("nothing of the sessions without a mark is there", [], [...Object.values(PRIVATE), "Private of", "Appears later", ...own.A, ...own.B].filter((text) => all.some((file) => file.includes(text))))
    report.check("and it would be found: what was said in the marked ones is", true, all.some((file) => file.includes("marker-juniper")))
    report.check("no permissions are there", false, all.some((text) => "permissions" in JSON.parse(text).session.info))

    return {
      opencode: version,
      system: `${type()} ${release()} ${process.arch}`,
      node: process.version,
      client: `the terminal${desktop.tested ? " and Desktop" : ""}, opened and closed; the messages are sent to its server through the HTTP API`,
      pluginContext: (({ exportInContext, importInContext }) => ({ exportInContext, importInContext }))(notes(A).find((note) => note.what === "loaded")),
      deliveries: { count: all.length, bytes: all.map((text) => Buffer.byteLength(text)) },
      visits, openListShowsANewSession: showsANewSession, pendingUndo, desktop,
    }
  } finally {
    for (const each of Object.values(terminals)) await each.close().catch(() => {})
  }
})

report.check("nothing of the lab is left on the disk", [], leftovers().filter((folder) => !older.includes(folder)))
console.log(`\nOpenCode ${result.opencode} · ${result.system} · Node ${result.node}`)
for (const { screen, list, modelGets, ...visit } of result.visits) console.log(JSON.stringify(visit))
const example = result.visits.at(2)
console.log(`\nThe terminal in visit 3, when it opens:\n${example.screen.map((line) => `   ${line}`).join("\n")}\nand its list:\n${example.list.map((line) => `   ${line}`).join("\n")}`)
for (const name of ["pluginContext", "deliveries", "openListShowsANewSession", "pendingUndo", "desktop"]) console.log(`${name}: ${JSON.stringify(result[name])}`)
report.save({ ...result, realFolders: { changed: 0, writtenByTheUsersOwnOpenCode: ignored.length } })
