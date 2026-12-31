// What the lab's plugin does with a folder that both computers share: leaves there the marked
// conversations of one, and brings in the ones of the other. It knows nothing of OpenCode but its
// HTTP API, that is given to it. It is thrown away with the lab: this is not Teams.
//
// It can be cut anywhere. Nothing is remembered but what is in the sessions and in the folder, and
// every time it opens it first finishes what was left halfway.
import { readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { delivery, fingerprint, incoming, MARK, marked, markOf, movedOn } from "../versions.mjs"

/** Ends the title of a version that came from the other computer when both had moved on. It does not travel. */
const OTHER = " (other version)"
const plain = (title) => (title?.endsWith(OTHER) ? title.slice(0, -OTHER.length) : title)

/**
 * `api(method, path, body)` returns the body of the reply and throws if OpenCode refuses. `directory`
 * and `project` say where what arrives goes, and `note(what, facts)` keeps a record. `cut(point)` is
 * for the checks: it is awaited at the points where a cut could do harm.
 */
export function createRelay({ api, exchange, directory, project, note, cut = () => {} }) {
  const get = async (path) => (await api("GET", path)).data
  const exported = (id) => get(`/api/experimental/session/${id}/export`)
  const update = (id, change) => api("PATCH", `/api/session/${id}`, change)
  const read = (version) => JSON.parse(readFileSync(join(exchange, `${version}.json`), "utf8"))
  const deliveries = () => readdirSync(exchange).filter((name) => name.endsWith(".json")).map((name) => read(name.slice(0, -".json".length)))

  const attempt = (doing, work) => work().catch((error) => note("failed", { doing, error: String(error?.message ?? error) }))
  // One thing at a time: an answer can end while something arrives.
  let queue = Promise.resolve()
  const inTurn = (work) => (queue = queue.then(work))

  /** Every session of this folder with a mark of its own, archived or not. */
  async function markedSessions() {
    const found = []
    for (const archived of [false, true]) {
      let cursor
      do {
        const page = await api("GET", `/api/session?limit=100&archived=${archived}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`)
        found.push(...page.data.filter((info) => markOf(info) && info.location.directory === directory))
        cursor = page.data.length ? page.cursor?.next : undefined
      } while (cursor)
    }
    return found
  }

  /** The last version of each conversation of this project: the ones that no other delivery continues. */
  function lastVersions() {
    const all = deliveries()
    const continued = new Set(all.flatMap((each) => each.earlier))
    return all.filter((each) => !continued.has(each.version) && each.session.info.projectID === project)
  }

  async function deliver(id) {
    const info = await get(`/api/session/${id}`)
    // Without a mark it is not even exported. One that is still arriving has nothing to say yet.
    if (!markOf(info) || markOf(info).arriving || info.location.directory !== directory) return
    // The export has the undone messages and the import forgets that they were undone.
    if (info.revert) return note("withheld", { session: id, why: "pending undo" })
    const session = await exported(id)
    const mark = async ({ conversation, version, fingerprint, session: { messages } }) => {
      session.info.metadata = marked(session.info.metadata, { conversation, version, fingerprint, session: id })
      await update(id, { metadata: session.info.metadata })
      note("delivered", { session: id, conversation, version, messages: messages.length })
    }
    // It was in the folder already and a cut left it untold here: without this, it would look like the other computer's.
    const known = markOf(session.info).version
    const untold = deliveries().find((each) => each.session.info.id === id && (known ? each.earlier.includes(known) : each.conversation === markOf(session.info).conversation))
    if (untold) await mark(untold)
    if (!movedOn(session)) return
    const { version: previous } = markOf(session.info)
    const sent = delivery({ ...session, info: { ...session.info, title: plain(session.info.title) } }, previous && read(previous))
    // Never half a file with its final name. The other name is the session's: no other computer has it, and the next try uses it again.
    const part = join(exchange, `${id}.part`)
    writeFileSync(part, JSON.stringify(sent))
    await cut("before renaming")
    renameSync(part, join(exchange, `${sent.version}.json`))
    await cut("before marking")
    await mark(sent)
  }

  /** Whether all that arrived is in the session. Something may have been written after it. */
  const whole = ({ info, messages }, arrived) => fingerprint({ info, messages: messages.slice(0, arrived.session.messages.length) }) === arrived.fingerprint

  /**
   * What is left once a copy has been imported: to check it and to archive the version it takes the
   * place of. Until then its mark says that it is still arriving. Whether the conversation is up to date.
   */
  async function settle(id, arrived) {
    const { conversation, version } = arrived
    const now = await exported(id)
    const { arriving, ...mark } = markOf(now.info)
    if (!whole(now, arrived)) {
      await update(id, { archived: true, title: `${now.info.title ?? "Untitled"} (incomplete copy)`, metadata: marked(now.info.metadata) })
      note("not received", { conversation, version, session: id, why: "incomplete copy" })
      return false
    }
    const old = arriving.replaces && (await exported(arriving.replaces))
    const aside = arriving.aside || Boolean(old && markOf(old.info) && movedOn(old))
    // Without its mark, a cut came after archiving it.
    if (old && !aside && markOf(old.info)) await update(old.info.id, { archived: true, metadata: marked(old.info.metadata) })
    if (aside) note("diverged", { conversation, version, session: id, why: "both moved on", messages: now.messages.length })
    else note("received", { conversation, version, session: id, archived: old?.info.id, messages: now.messages.length })
    await cut("before settling")
    await update(id, { ...(aside ? { title: `${plain(now.info.title) ?? "Untitled"}${OTHER}` } : {}), metadata: marked(now.info.metadata, mark) })
    return !aside
  }

  /** Brings one version in: in the place of the one it continues, or next to it if that one moved on. */
  async function bring(arrived) {
    const here = (await markedSessions()).filter((info) => info.metadata[MARK].conversation === arrived.conversation)
    if (here.some((info) => info.metadata[MARK].version === arrived.version)) return false
    let local
    for (const { id, metadata } of here) {
      if (!arrived.earlier.includes(metadata[MARK].version)) continue
      const session = await exported(id)
      if (!movedOn(session)) local = session
    }
    const copy = incoming(arrived, local)
    const { id } = copy.info
    const aside = !local && here.length > 0
    if (aside || local?.info.title?.endsWith(OTHER)) copy.info.title = `${plain(copy.info.title) ?? "Untitled"}${OTHER}`
    copy.info.metadata = marked(copy.info.metadata, { ...markOf(copy.info), arriving: { aside, ...(local ? { replaces: local.info.id } : {}) } })
    await Promise.all([api("POST", "/api/experimental/session/import", { ...copy, location: { directory } }), cut("importing")])
    await cut("before archiving")
    return settle(id, arrived)
  }

  return {
    /** Leaves a new version of a session in the folder, if it is marked and has something new. */
    deliver: (id) => inTurn(() => attempt(`deliver ${id}`, () => deliver(id))),
    /**
     * Finishes what a cut left halfway, delivers what could not leave and brings in what the other
     * computer left. `why` says what asked for it. Returns how many conversations were brought up to date.
     */
    async receive(why) {
      let received = 0
      const count = (doing, work) => attempt(doing, async () => void ((await work()) && received++))
      await inTurn(() => attempt("receive", async () => {
        const here = await markedSessions()
        for (const { id, metadata } of here) {
          const { arriving, version } = metadata[MARK]
          await (arriving ? count(`finish ${id}`, () => settle(id, read(version))) : attempt(`deliver ${id}`, () => deliver(id)))
        }
        for (const each of lastVersions()) await count(`bring ${each.version}`, () => bring(each))
        note("checked", { why, received })
      }))
      return received
    },
  }
}
