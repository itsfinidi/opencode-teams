// What the lab's plugin does with a folder that both computers share: leaves there the marked
// conversations of one, and brings in the ones of the other. It knows nothing of OpenCode but its
// HTTP API, that is given to it. It is thrown away with the lab: this is not Teams.
import { readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { delivery, fingerprint, incoming, MARK, marked, markOf, movedOn } from "../versions.mjs"

/**
 * `api(method, path, body)` returns the body of the reply and throws if OpenCode refuses. `directory`
 * and `project` say where what arrives goes, and `note(what, facts)` keeps a record.
 */
export function createRelay({ api, exchange, directory, project, note }) {
  const get = async (path) => (await api("GET", path)).data
  const exported = (id) => get(`/api/experimental/session/${id}/export`)
  const update = (id, change) => api("PATCH", `/api/session/${id}`, change)
  const read = (version) => JSON.parse(readFileSync(join(exchange, `${version}.json`), "utf8"))

  // One thing at a time: an answer can end while something arrives.
  let queue = Promise.resolve()
  const inTurn = (doing, work) => (queue = queue.then(work).catch((error) => note("failed", { doing, error: String(error?.message ?? error) })))

  /** Every session with a mark of its own, archived or not. */
  async function markedSessions() {
    const found = []
    for (const archived of [false, true]) {
      let cursor
      do {
        const page = await api("GET", `/api/session?limit=100&archived=${archived}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`)
        found.push(...page.data.filter(markOf))
        cursor = page.data.length ? page.cursor?.next : undefined
      } while (cursor)
    }
    return found
  }

  /** The last version of each conversation of this project: the ones that no other delivery continues. */
  function lastVersions() {
    const all = readdirSync(exchange).filter((name) => name.endsWith(".json")).map((name) => read(name.slice(0, -".json".length)))
    const continued = new Set(all.flatMap((each) => each.earlier))
    return all.filter((each) => !continued.has(each.version) && each.session.info.projectID === project)
  }

  async function deliver(id) {
    const info = await get(`/api/session/${id}`)
    // Without a mark it is not even exported.
    if (!markOf(info) || info.location.directory !== directory) return
    // The export has the undone messages and the import forgets that they were undone.
    if (info.revert) return note("withheld", { session: id, why: "pending undo" })
    const session = await exported(id)
    if (!movedOn(session)) return
    const { version: previous } = markOf(session.info)
    const sent = delivery(session, previous && read(previous))
    // Never half a file with its final name.
    const file = join(exchange, `${sent.version}.json`)
    writeFileSync(`${file}.part`, JSON.stringify(sent))
    renameSync(`${file}.part`, file)
    await update(id, { metadata: marked(session.info.metadata, { conversation: sent.conversation, version: sent.version, fingerprint: sent.fingerprint, session: id }) })
    note("delivered", { session: id, conversation: sent.conversation, version: sent.version, messages: session.messages.length })
  }

  /** Brings one version in, if it continues the one that is here. Whether it did. */
  async function bring(arrived, here) {
    const { conversation, version } = arrived
    const old = here.find((info) => info.metadata[MARK].conversation === conversation)
    if (old?.metadata[MARK].version === version) return false
    const local = old && (await exported(old.id))
    if (local && (movedOn(local) || !arrived.earlier.includes(markOf(local.info).version))) {
      note("not received", { conversation, version, why: "both moved on" })
      return false
    }
    const copy = incoming(arrived, local)
    const id = copy.info.id
    await api("POST", "/api/experimental/session/import", { ...copy, location: { directory } })
    const now = await exported(id)
    if (fingerprint(now) !== arrived.fingerprint) {
      await update(id, { archived: true, title: `${now.info.title ?? "Untitled"} (incomplete copy)`, metadata: marked(now.info.metadata) })
      note("not received", { conversation, version, session: id, why: "incomplete copy" })
      return false
    }
    if (old) await update(old.id, { archived: true, metadata: marked(local.info.metadata) })
    note("received", { conversation, version, session: id, archived: old?.id, messages: now.messages.length })
    return true
  }

  return {
    /** Leaves a new version of a session in the folder, if it is marked and has something new. */
    deliver: (id) => inTurn(`deliver ${id}`, () => deliver(id)),
    /** Brings in what the other computer left. `why` says what asked for it. Returns how many arrived. */
    async receive(why) {
      let received = 0
      await inTurn("receive", async () => {
        const last = lastVersions()
        const here = last.length ? await markedSessions() : []
        for (const each of last) if (await bring(each, here)) received++
        note("checked", { why, received })
      })
      return received
    },
  }
}
