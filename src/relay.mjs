// Takes the marked conversations of this computer to the spaces they are in, and brings in what others
// left there. It knows nothing of OpenCode but its HTTP API, and nothing of where things are stored
// but what every destination does: both are given to it.
//
// It can be cut anywhere. Nothing is remembered but what is in the sessions and in the spaces, and
// every time it opens it first finishes what was left halfway.
import { fingerprint, hashesOf, MARK, marked, markOf, messageName, movedOn, pack, readVersion, unpack } from "./versions.mjs"

/** How much of a name somebody gave fits in a title. */
const NAME = 40
const problem = (code, message) => Object.assign(new Error(message), { code })
const isVersion = (name) => name.includes("/versions/")
/** How many messages a version has. */
const sizeOf = ({ keeps, adds }) => keeps + adds.length

/**
 * `api(method, path, body)` returns the body of the reply and throws if OpenCode refuses.
 * `destinations` are the spaces, one for each. `person` and `device` sign what is delivered; `opencode`
 * is its version. `directory` and `project` say where what arrives goes, and `note(what, facts)` keeps a
 * record, never with what a conversation says. `cut(point)` is for the tests: it is awaited at the
 * points where a cut could do harm.
 */
export function createRelay({ api, destinations, person, device, opencode, directory, project, note, cut = () => {} }) {
  const get = async (path) => (await api("GET", path)).data
  const infoOf = (id) => get(`/api/session/${id}`)
  const exported = (id) => get(`/api/experimental/session/${id}/export`)
  const update = (id, change) => api("PATCH", `/api/session/${id}`, change)

  const attempt = (doing, work) => work().catch((error) => note("failed", { doing, code: error?.code, error: String(error?.message ?? error) }))
  // One thing at a time: an answer can end while something arrives.
  let queue = Promise.resolve()
  const inTurn = (work) => (queue = queue.then(work))

  /** Changes the mark of a session, unless somebody took it away meanwhile, and returns it. The rest of its metadata stays as it is now. */
  async function remark(id, change) {
    const info = await infoOf(id)
    const mark = markOf(info) && change(markOf(info))
    if (mark) await update(id, { metadata: marked(info.metadata, mark) })
    return mark
  }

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

  // Spaces

  /** The spaces that can be reached, by their id. */
  const places = new Map()
  /** A version never changes, so each one is read once. */
  const read = new WeakMap(destinations.map((each) => [each, new Map()]))
  /** Conversations that have something altered. Nothing is added to them. */
  const damaged = new Set()

  /** Looks at what the spaces have now, or only at the ones that could not be reached. */
  async function reach(again = destinations) {
    for (const destination of again) {
      for (const [id, place] of places) if (place.destination === destination) places.delete(id)
      try {
        const space = await destination.refresh()
        if (!space) throw problem("offline", "There is no space there")
        places.set(space.space, { destination, kind: space.kind })
      } catch (error) {
        note("unreachable", { space: destinations.indexOf(destination), code: error?.code, error: String(error?.message ?? error) })
      }
    }
  }
  const unreached = () => destinations.filter((each) => ![...places.values()].some(({ destination }) => destination === each))

  /** The names of what a place has under `prefix`, and the versions of each conversation there. */
  async function look({ destination }, prefix = "conversations/") {
    const names = new Set(await destination.list(prefix))
    const seen = read.get(destination)
    const conversations = new Map()
    for (const name of [...names].filter(isVersion)) {
      if (!seen.has(name)) {
        try {
          seen.set(name, readVersion(name, await destination.read(name)))
        } catch (error) {
          if (error?.code !== "unreadable") throw error
          note("ignored", { name, why: "not a version" })
          continue
        }
      }
      const version = seen.get(name)
      if (!conversations.has(version.conversation)) conversations.set(version.conversation, new Map())
      conversations.get(version.conversation).set(version.version, version)
    }
    return { names, conversations }
  }

  /** The hashes of a version, once it is known that all its messages are there. */
  function whole(version, { names, versions }) {
    const hashes = version && hashesOf(version, versions)
    if (!hashes?.every((hash) => names.has(messageName(version.conversation, hash)))) throw problem("altered", "A version, or something it needs, is missing")
    return hashes
  }

  function stopAt(conversation, error) {
    if (error?.code !== "altered") throw error
    damaged.add(conversation)
    note("damaged", { conversation, error: error.message })
  }

  // To deliver

  async function deliver(id) {
    const info = await infoOf(id)
    const mark = markOf(info)
    // Without a mark it is not even exported. One that is still arriving has nothing to say yet.
    if (!mark || mark.stopped || mark.arriving || info.location.directory !== directory) return
    const { conversation, space } = mark
    const waiting = (why) => note("waiting", { session: id, conversation, why })
    const place = places.get(space)
    if (!place) return waiting("its space cannot be reached")
    if (damaged.has(conversation)) return waiting("what is stored of it is damaged")
    /** What is new in it, or nothing if there is nothing to deliver now. */
    async function news() {
      const session = await exported(id)
      const now = markOf(session.info)
      if (!now || now.stopped) return
      // The export has the undone messages and the import forgets that they were undone.
      if (session.info.revert) return void note("withheld", { session: id, why: "pending undo" })
      return movedOn(session) && (now.version || session.messages.length) ? session : undefined
    }
    if (!mark.pending && !(await news())) return
    try {
      // Another OpenCode of this computer, or another computer, may have left something since it was last looked at.
      await place.destination.refresh()
    } catch (error) {
      return waiting(String(error?.message ?? error))
    }
    const { names, conversations } = await look(place, `conversations/${conversation}/`)
    const versions = conversations.get(conversation) ?? new Map()
    let { version } = mark
    if (mark.pending) {
      // A cut left it without knowing whether it arrived.
      const arrived = versions.has(mark.pending.version)
      if (arrived) version = mark.pending.version
      await remark(id, ({ pending, ...rest }) => (arrived ? { ...rest, ...pending } : rest))
      if (arrived) note("delivered", { session: id, conversation, version, messages: sizeOf(versions.get(version)) })
    }
    const session = await news()
    if (!session) return
    const { title } = markOf(session.info)
    let known = []
    try {
      if (version) known = whole(versions.get(version), { names, versions })
    } catch (error) {
      return stopAt(conversation, error)
    }
    // The name after a title is only for this computer, unless the person wrote another title.
    if (title && session.info.title === title.shown) session.info.title = title.own
    const packed = pack(session, { kind: place.kind, known, author: { person, device }, opencode })
    const sent = { version: packed.version.version, fingerprint: packed.version.fingerprint, local: fingerprint(session) }
    // The last moment to say that it does not leave.
    if (!(await remark(id, (each) => (each.stopped ? undefined : { ...each, pending: sent })))) return
    await cut("before publishing")
    await place.destination.publish(packed.files)
    await cut("before marking")
    await remark(id, ({ pending, ...rest }) => ({ ...rest, ...sent }))
    note("delivered", { session: id, conversation, version: sent.version, messages: session.messages.length })
  }

  // To receive

  /** What is said of whose a version is, in the title of one that stays next to another. Anybody can write anything as a name. */
  function labelOf({ author }) {
    const name = (author.person === person ? author.device : author.person).replace(/[\p{C}\p{Z}]+/gu, " ").trim()
    return ` (${[...name].slice(0, NAME).join("").trim() || "other version"})`
  }

  /** The session of this computer that a version continues: the nearest one. */
  function continuedBy(version, versions, sessions) {
    const seen = new Set()
    const next = [...version.parents]
    while (next.length) {
      const at = next.shift()
      if (seen.has(at)) continue
      seen.add(at)
      const session = sessions.find((each) => markOf(each).version === at)
      if (session) return session
      next.push(...(versions.get(at)?.parents ?? []))
    }
  }

  /** Whether a version has to be brought: it is not here, and the person has not stopped what it continues. */
  function isWanted(version, versions, sessions) {
    if (sessions.some((each) => [markOf(each).version, markOf(each).pending?.version].includes(version.version))) return false
    if (sessions.length && sessions.every((each) => markOf(each).stopped)) return false
    return !continuedBy(version, versions, sessions)?.metadata[MARK].stopped
  }

  /**
   * What is left once a copy has been imported: to check it and to archive the version it takes the
   * place of. Until then its mark says that it is still arriving. Whether the conversation is up to date.
   */
  async function settle(id) {
    const now = await exported(id)
    const { arriving, ...mark } = markOf(now.info)
    const { conversation, version } = mark
    // Something may have been written after what arrived.
    if (fingerprint({ info: now.info, messages: now.messages.slice(0, arriving.messages) }) !== mark.fingerprint) {
      await update(id, { archived: true, title: `${now.info.title ?? "Untitled"} (incomplete copy)`, metadata: marked(now.info.metadata) })
      note("not received", { conversation, version, session: id, why: "incomplete copy" })
      return false
    }
    // If it has no mark, a cut came after archiving it. It can also have been deleted.
    const isThere = arriving.replaces && (await markedSessions()).some((each) => each.id === arriving.replaces)
    const old = isThere ? await exported(arriving.replaces) : undefined
    const aside = arriving.aside || Boolean(old && movedOn(old))
    if (old && !aside) await update(old.info.id, { archived: true, metadata: marked(old.info.metadata) })
    if (aside) note("diverged", { conversation, version, session: id, why: "both moved on", messages: now.messages.length })
    else note("received", { conversation, version, session: id, archived: old?.info.id, messages: now.messages.length })
    await cut("before settling")
    const title = aside && !mark.title ? { own: now.info.title, shown: `${now.info.title ?? "Untitled"}${arriving.label}` } : mark.title
    await update(id, { ...(title && title !== mark.title ? { title: title.shown } : {}), metadata: marked(now.info.metadata, { ...mark, ...(title ? { title } : {}) }) })
    return !aside
  }

  /** Brings one version in: in the place of the one it continues, or next to it if that one moved on. */
  async function bring(version, { info, messages }, versions, space, sessions) {
    if (!isWanted(version, versions, sessions)) return false
    const before = continuedBy(version, versions, sessions)
    // Whether something was written in it is looked at once the copy is complete.
    const local = before && (await infoOf(before.id))
    // One that already had a name after its title keeps it, unless the person changed that title.
    const named = local && markOf(local).title
    const label = named && local.title === named.shown ? named.shown.slice((named.own ?? "Untitled").length) : undefined
    const title = label ? { own: info.title, shown: `${info.title ?? "Untitled"}${label}` } : undefined
    const mark = {
      space, conversation: version.conversation, version: version.version, fingerprint: version.fingerprint, local: fingerprint({ info, messages }), session: info.id, ...(title ? { title } : {}),
      arriving: { aside: !local && sessions.length > 0, messages: messages.length, label: labelOf(version), ...(local ? { replaces: local.id } : {}) },
    }
    const copy = {
      // Permissions are the ones of this computer. In a shared space, what other plugins noted here too: it does not travel.
      info: { ...info, projectID: project, location: { directory }, ...(title ? { title: title.shown } : {}), ...(local?.permissions ? { permissions: local.permissions } : {}), metadata: marked(info.metadata ?? local?.metadata, mark) },
      messages, location: { directory },
    }
    await Promise.all([api("POST", "/api/experimental/session/import", copy), cut("importing")])
    await cut("before archiving")
    return settle(info.id)
  }

  /** Delivers what there is new of a conversation in this computer, and brings what there is new in the spaces. Returns how many were brought up to date. */
  async function exchange(conversation, found, count) {
    const mine = async () => (await markedSessions()).filter((each) => markOf(each).conversation === conversation)
    const sessions = await mine()
    const versions = new Map(found.flatMap((each) => [...each.versions]))
    const arrived = []
    damaged.delete(conversation)
    try {
      for (const { space, versions: there } of found) {
        // If the version a computer has is gone, the last one there is an earlier one: it is not news.
        for (const mark of sessions.map(markOf)) if (mark.space === space && mark.version && !there.has(mark.version)) throw problem("altered", "The version this computer has is missing")
      }
      const continued = new Set([...versions.values()].flatMap((each) => each.parents))
      for (const { space, place, names, versions: there } of found) {
        for (const version of there.values()) {
          if (continued.has(version.version) || version.project !== project) continue
          whole(version, { names, versions: there })
          // Before adding anything: if something is altered, nothing is delivered either.
          if (!version.movedTo && isWanted(version, versions, sessions)) arrived.push({ version, space, session: await unpack(version, { versions: there, read: place.destination.read, kind: place.kind }) })
        }
      }
    } catch (error) {
      stopAt(conversation, error)
    }
    for (const { id } of sessions) await attempt(`deliver ${id}`, () => deliver(id))
    if (damaged.has(conversation)) return
    // The one of this person takes the place of the session there was. If not, the same one in every computer.
    const isOther = ({ version }) => Number(version.author.person !== person)
    arrived.sort((one, other) => isOther(one) - isOther(other) || (one.version.version < other.version.version ? -1 : 1))
    for (const { version, space, session } of arrived) await count(`bring ${version.version}`, async () => bring(version, session, versions, space, await mine()))
  }

  async function receive(why, count) {
    for (const each of await markedSessions()) if (markOf(each).arriving) await count(`finish ${each.id}`, () => settle(each.id))
    await reach()
    const found = new Map((await markedSessions()).map((each) => [markOf(each).conversation, []]))
    for (const [space, place] of [...places]) {
      try {
        const { names, conversations } = await look(place)
        for (const [conversation, versions] of conversations) found.set(conversation, [...(found.get(conversation) ?? []), { space, place, names, versions }])
      } catch (error) {
        note("unreachable", { space: destinations.indexOf(place.destination), code: error?.code, error: String(error?.message ?? error) })
      }
    }
    for (const [conversation, each] of found) await attempt(`exchange ${conversation}`, () => exchange(conversation, each, count))
  }

  return {
    /** Leaves a new version of a session in its space, if it is marked and has something new. */
    deliver: (id) => inTurn(() => attempt(`deliver ${id}`, async () => {
      const mark = markOf(await infoOf(id))
      if (mark && !places.has(mark.space)) await reach(unreached())
      await deliver(id)
    })),
    /**
     * Finishes what a cut left halfway, delivers what could not leave and brings in what others left.
     * `why` says what asked for it. Returns how many conversations were brought up to date.
     */
    async receive(why) {
      let received = 0
      const count = (doing, work) => attempt(doing, async () => void ((await work()) && received++))
      await inTurn(() => attempt("receive", async () => {
        await receive(why, count)
        note("checked", { why, received })
      }))
      return received
    },
  }
}
