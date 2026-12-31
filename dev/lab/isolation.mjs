// Two OpenCode on one machine that know nothing of each other: node dev/lab/isolation.mjs
//
// Ends with 0 if it could see what happens, whatever the verdict, and with 1 if it could not.
import { release, type } from "node:os"
import { CLI, isInside, leftovers, sameVersion, withComputers } from "./computers.mjs"
import { evidence } from "./evidence.mjs"
import { realFolders } from "./real-folders.mjs"

const report = evidence("isolation")
const older = leftovers()

const { result, ignored } = await withComputers({ A: { project: "work/shop" }, B: { project: "projects/laptop/shop" } }, async ({ A, B }) => {
  const both = [A, B]
  const version = sameVersion({ A: await A.version(), B: await B.version() })
  await Promise.all(both.map((each) => each.start()))
  sameVersion({ installed: version, A: A.running().version, B: B.running().version })

  const projects = {}
  const create = async (computer, title) => {
    const session = await computer.api("POST", "/api/session", { title, location: { directory: computer.project } })
    report.check(`${computer.name}'s session is in its own copy of the project`, computer.project, session.location.directory)
    projects[computer.name] = session.projectID
    return session.id
  }
  const listed = async (computer) => (await computer.api("GET", "/api/session?limit=100")).map((session) => session.id)
  const status = async (computer, id) => (await computer.request("GET", `/api/session/${id}`)).status

  const inA = await create(A, "Made-up session of A")
  report.check("A lists its session", [inA], await listed(A))
  report.check("B lists no session", [], await listed(B))
  report.check("B does not find A's session by its id", 404, await status(B, inA))

  const inB = await create(B, "Made-up session of B")
  report.check("B lists only its own session", [inB], await listed(B))
  report.check("A does not find B's session by its id", 404, await status(A, inB))

  // From the system: what each server has open, not where it says its data is.
  const open = Object.fromEntries(both.map((each) => [each.name, each.openFiles()]))
  for (const each of both) {
    const other = each === A ? B : A
    report.check(`${each.name} has its own database open`, true, open[each.name].includes(each.env.OPENCODE_DB))
    report.check(`${each.name} has nothing of the other or of the real OpenCode open`, [], open[each.name].filter((file) => [other.root, ...realFolders()].some((folder) => isInside(folder, file))))
  }

  await A.stop()
  report.check("A off: no process of it is left", [], A.pids())
  report.check("A off: B still has its session", [inB], await listed(B))
  await A.start()
  report.check("A on again: it still has its session", [inA], await listed(A))
  report.check("A on again: B still has only its own", [inB], await listed(B))

  await Promise.all(both.map((each) => each.stop()))
  await Promise.all(both.map((each) => each.start()))
  report.check("both on again: each one has only its session", { A: [inA], B: [inB] }, { A: await listed(A), B: await listed(B) })

  return {
    opencode: version,
    system: `${type()} ${release()} ${process.arch}`,
    node: process.version,
    client: "none: the background server and its HTTP API",
    program: CLI,
    computers: Object.fromEntries(both.map((each) => [each.name, { version: each.running().version, home: each.root, data: each.env.XDG_DATA_HOME, database: each.env.OPENCODE_DB, config: each.env.XDG_CONFIG_HOME, state: each.env.XDG_STATE_HOME, project: each.project, projectID: projects[each.name], ports: each.ports }])),
  }
})

report.check("no profile is left on the disk", [], leftovers().filter((folder) => !older.includes(folder)))
console.log(`\nOpenCode ${result.opencode} · ${result.system} · Node ${result.node}`)
for (const [name, { version, data, project, ports }] of Object.entries(result.computers)) console.log(`${name}: OpenCode ${version}\n   data    ${data}\n   project ${project}\n   port    ${ports.server}`)
// withComputers() fails if anything else changed.
console.log("\nYour own OpenCode's folders: nothing changed but what it writes itself.")
if (ignored.length) console.log(`\nFiles your own OpenCode writes while it is open, changed meanwhile:\n${ignored.map((line) => `   ${line}`).join("\n")}`)
report.save({ ...result, realFolders: { changed: 0, writtenByTheUsersOwnOpenCode: ignored.length } })
