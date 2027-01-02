// Takes the marked conversations of this computer to the spaces they are in, and brings in what others
// left there. It knows nothing of OpenCode but its HTTP API, and nothing of where things are stored
// but what every destination does: both are given to it.
//
// It can be cut anywhere. Nothing is remembered but what is in the sessions and in the spaces, and
// every time it opens it first finishes what was left halfway.
import { randomUUID } from "node:crypto"
import { announce, fingerprint, hashesOf, MARK, marked, markOf, messageName, movedOn, pack, readVersion, unpack } from "./versions.mjs"

/** How much of a name somebody gave fits in a title. */
const NAME = 40
const problem = (code, message) => Object.assign(new Error(message), { code })
const isVersion = (name) => name.includes("/versions/")
/** How many messages a version has. */
const sizeOf = ({ keeps, adds }) => keeps + adds.length

/**
 * `api(method, path, body)` returns the body of the reply and throws if OpenCode refuses.
 * `destinations` are the spaces, one for each, and `open(address)` gives the one that is at an address: the
 * ones a conversation moved to are found in the personal space, that remembers them. `person` and `device` sign what is delivered; `opencode`
 * is its version. `directory` and `project` say where what arrives goes, and `note(what, facts)` keeps a
 * record, never with what a conversation says. `cut(point)` is for the tests: it is awaited at the
 * points where a cut could do harm.
 */
export function createRelay({ api, destinations, open, person, device, opencode, directory, project, note, cut = () => {} }) {
  const get = async (path) => (await api("GET", path)).data
  const infoOf = (id) => get(`/api/session/${id}`)
  const exported = (id) => get(`/api/experimental/session/${id}/export`)
  const update = (id, change) => api("PATCH", `/api/session/${id}`, change)

  const attempt = (doing, work) => work().catch((error) => note("failed", { doing, code: error?.code, error: String(error?.message ?? error) }))
  // One thing at a time: an answer can end while something arrives.
  let queue = Promise.resolve()
  const inTurn = (work) => {
    const mine = queue.then(work)
    queue = mine.catch(() => {})
    return mine
  }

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

  /** Each space there is, with what is known of it: its id and its kind, once it has been seen or told. */
  const spots = destinations.map((destination) => ({ destination }))
  /** The ones that can be reached, by their id. */
  const places = new Map()
  /** A version never changes, so each one is read once. */
  const read = new WeakMap()
  /** Conversations that have something altered. Nothing is added to them. */
  const damaged = new Set()

  /** Looks at what the spaces have now, or only at some of them. */
  async function reach(again = spots) {
    for (const spot of again) {
      const { destination } = spot
      for (const [id, place] of places) if (place.destination === destination) places.delete(id)
      try {
        const space = await destination.refresh()
        if (!space) throw problem("offline", "There is no space there")
        // Others may write in it: it must not pass for the personal one, and get what is only for this person.
        if ((spot.space ?? space.space) !== space.space || (spot.kind ?? space.kind) !== space.kind) throw problem("altered", "It is not the space that was there")
        Object.assign(spot, { space: space.space, kind: space.kind })
        if (!places.has(space.space)) places.set(space.space, { destination, kind: space.kind })
      } catch (error) {
        note("unreachable", { space: spots.indexOf(spot), code: error?.code, error: String(error?.message ?? error) })
      }
    }
  }
  const unreached = () => spots.filter(({ destination }) => ![...places.values()].some((place) => place.destination === destination))

  /** The space with others that a version says, or nothing if it cannot be reached. `again` tries once more with one that could not. */
  async function placeOf({ space, address }, again) {
    let spot = spots.find((each) => each.space === space)
    if (!spot) {
      try {
        spot = { destination: open(address), space, kind: "shared" }
      } catch (error) {
        return void note("unreachable", { code: error?.code, error: String(error?.message ?? error) })
      }
      spots.push(spot)
      await reach([spot])
    } else if (again && !places.has(space)) await reach([spot])
    const place = places.get(space)
    return place?.kind === "shared" ? place : undefined
  }

  /** The names of what a place has under `prefix`, and the versions of each conversation there. */
  async function look({ destination, kind }, prefix = "conversations/") {
    const names = new Set(await destination.list(prefix))
    if (!read.has(destination)) read.set(destination, new Map())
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
      if (version.movedTo && kind !== "personal") {
        // Only this person writes in the personal one. Here, anybody could send the others anywhere.
        note("ignored", { name, why: "only from the personal space can a conversation move" })
        continue
      }
      if (!conversations.has(version.conversation)) conversations.set(version.conversation, new Map())
      conversations.get(version.conversation).set(version.version, version)
    }
    return { names, conversations }
  }

  /** The names and the versions a place has of a conversation, as they are now. */
  async function lookAt(place, conversation) {
    await place.destination.refresh()
    const { names, conversations } = await look(place, `conversations/${conversation}/`)
    return { names, versions: conversations.get(conversation) ?? new Map() }
  }

  /** These versions and the ones they come from, the nearest first. */
  function* line(from, versions) {
    const seen = new Set()
    const next = [...from]
    while (next.length) {
      const at = next.shift()
      if (seen.has(at)) continue
      seen.add(at)
      yield at
      next.push(...(versions.get(at)?.parents ?? []))
    }
  }

  /** The spaces this person moved a conversation to, from this version or from one it comes from. */
  function movesFrom(version, versions) {
    const before = new Set(line([version], versions))
    return [...new Map([...versions.values()].filter((each) => each.movedTo && before.has(each.parents[0])).map(({ movedTo }) => [movedTo.space, movedTo])).values()]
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

  /** A session as it can leave now, or nothing if it must not. */
  async function leaving(id) {
    const session = await exported(id)
    const mark = markOf(session.info)
    if (!mark || mark.stopped) return
    // The export has the undone messages and the import forgets that they were undone.
    if (session.info.revert) return void note("withheld", { session: id, why: "pending undo" })
    return session
  }

  /** The next version of a session, for a space of this kind. */
  function packed(session, options) {
    const { title } = markOf(session.info)
    // The name after a title is only for this computer, unless the person wrote another title.
    const info = title && session.info.title === title.shown ? { ...session.info, title: title.own } : session.info
    return pack({ ...session, info }, { author: { person, device }, opencode, ...options })
  }

  /**
   * Delivers a session. `again` tries once more with a space that could not be reached. `late` is for one
   * that has nothing new, but whose last version stayed behind when the conversation moved.
   */
  async function deliver(id, { again = false, late = false } = {}) {
    const info = await infoOf(id)
    let mark = markOf(info)
    // Without a mark it is not even exported. One that is still arriving has nothing to say yet.
    if (!mark || mark.stopped || mark.arriving || info.location.directory !== directory) return
    const { conversation } = mark
    const waiting = (why) => note("waiting", { session: id, conversation, why })
    if (damaged.has(conversation)) return waiting("what is stored of it is damaged")
    if (mark.moving) {
      if (!(await move(id, again))) return
      mark = markOf(await infoOf(id))
      if (!mark) return
    }
    let place = places.get(mark.space)
    if (!place) return waiting("its space cannot be reached")
    /** What is new in it, or nothing if there is nothing to deliver now. */
    async function news() {
      const session = await leaving(id)
      return session && (late || movedOn(session)) && (markOf(session.info).version || session.messages.length) ? session : undefined
    }
    if (!mark.pending && !(await news())) return
    let { version } = mark
    let there
    let to
    let target
    try {
      // Another OpenCode of this computer, or another computer, may have left something since it was last looked at.
      there = await lookAt(place, conversation)
      if (mark.pending) {
        // A cut left it without knowing whether it arrived.
        const { pending } = mark
        const sentTo = pending.space ? places.get(pending.space) : place
        if (!sentTo) return waiting("the space it goes to cannot be reached")
        const sent = sentTo === place ? there : await lookAt(sentTo, conversation)
        const arrived = sent.versions.get(pending.version)
        await remark(id, ({ pending: _, ...rest }) => (arrived ? { ...rest, ...pending } : rest))
        if (arrived) {
          ;[place, there, version, late] = [sentTo, sent, pending.version, false]
          note("delivered", { session: id, conversation, version, messages: sizeOf(arrived) })
        }
      }
      // If it is in two, it is not for Teams to choose who sees what is new: it stays where it is.
      const moves = movesFrom(version, there.versions)
      to = moves.length === 1 ? moves[0] : undefined
      target = to ? await placeOf(to, again) : place
      if (!target) return waiting("the space it moved to cannot be reached")
      if (to) await target.destination.refresh()
    } catch (error) {
      if (error?.code !== "offline" && error?.code !== "denied") throw error
      return waiting(error.message)
    }
    const session = await news()
    if (!session) return
    let known = []
    try {
      if (version) known = whole(there.versions.get(version), there)
    } catch (error) {
      return stopAt(conversation, error)
    }
    const next = packed(session, { kind: target.kind, known: to ? [] : known })
    const sent = { version: next.version.version, fingerprint: next.version.fingerprint, local: fingerprint(session), ...(to ? { space: to.space } : {}) }
    // The last moment to say that it does not leave.
    if (!(await remark(id, (each) => (each.stopped ? undefined : { ...each, pending: sent })))) return
    await cut("before publishing")
    await target.destination.publish(next.files)
    await cut("before marking")
    await remark(id, ({ pending, ...rest }) => ({ ...rest, ...sent }))
    note("delivered", { session: id, conversation, version: sent.version, messages: session.messages.length })
  }

  // To share

  /**
   * Takes a conversation to the space its mark says, with no more than what it is now, and leaves word in
   * the personal one. The ids of both versions were chosen before, so after a cut it is known which one
   * is missing. Whether it is finished.
   */
  async function move(id, again) {
    const { conversation, space, version, moving } = markOf(await infoOf(id))
    const waiting = (why) => void note("waiting", { session: id, conversation, why })
    const from = places.get(space)
    const to = await placeOf(moving, again)
    if (!from || !to) return waiting("the spaces it moves between cannot be reached")
    const before = await lookAt(from, conversation)
    whole(before.versions.get(version), before)
    if (!(await lookAt(to, conversation)).versions.has(moving.version)) {
      const session = await leaving(id)
      if (!session) return
      const first = packed(session, { kind: to.kind, version: moving.version })
      const sent = { fingerprint: first.version.fingerprint, local: fingerprint(session) }
      if (!(await remark(id, (each) => (each.stopped ? undefined : { ...each, moving: { ...moving, ...sent } })))) return
      await cut("before sharing")
      await to.destination.publish(first.files)
    }
    await cut("before telling")
    // If it is there already, it is left as it is.
    await from.destination.publish(announce(before.versions.get(version), { version: moving.notice, author: { person, device }, opencode, movedTo: moving }).files)
    await cut("before moving")
    await remark(id, ({ moving: { fingerprint, local }, ...rest }) => ({ ...rest, space: moving.space, version: moving.version, fingerprint, local }))
    note("shared", { session: id, conversation, version: moving.version })
    return true
  }

  async function share(id, address) {
    const refused = (why) => problem("refused", why)
    const info = await infoOf(id)
    const mark = markOf(info)
    if (!mark) throw refused("It is not marked")
    if (mark.stopped) throw refused("It is stopped")
    if (mark.arriving || mark.moving) throw refused("It is still arriving, or already being shared")
    if (info.revert) throw refused("It has a pending undo")
    const from = places.get(mark.space)
    if (!from) throw problem("offline", "Its space cannot be reached")
    if (from.kind !== "personal") throw refused("Only what is in the personal space can be shared. To take it to others, fork it")
    await deliver(id)
    const session = await exported(id)
    const now = markOf(session.info)
    if (now && !now.version && !session.messages.length) throw refused("There is nothing in it yet")
    if (!now?.version || movedOn(session)) throw refused("What is new in it could not be delivered first")
    const { versions } = await lookAt(from, now.conversation)
    if (now.space !== mark.space || movesFrom(now.version, versions).length) throw refused("It was already shared from another computer")
    if ([...versions.values()].some(({ parents }) => parents.includes(now.version))) throw refused("There is something newer of it, that has to arrive first")

    const destination = open(address)
    const space = await destination.refresh()
    if (space?.kind !== "shared") throw refused("There is no space with others there")
    // Who gets into a space sees all there is in it.
    if ((await destination.list("conversations/")).length) throw refused("That space is not empty: each conversation has its own")
    if (!spots.some((each) => each.space === space.space)) spots.push({ destination, space: space.space, kind: space.kind })
    if (!places.has(space.space)) places.set(space.space, { destination, kind: space.kind })
    const moving = { space: space.space, address, version: randomUUID(), notice: randomUUID() }
    if (!(await remark(id, (each) => (each.stopped ? undefined : { ...each, moving })))) throw refused("It is not marked any more")
    if (!(await move(id, true))) throw problem("offline", "It is not shared yet: it will be when it can")
  }

  // To receive

  /** What is said of whose a version is, in the title of one that stays next to another. Anybody can write anything as a name. */
  function labelOf({ author }) {
    const name = (author.person === person ? author.device : author.person).replace(/[\p{C}\p{Z}]+/gu, " ").trim()
    return ` (${[...name].slice(0, NAME).join("").trim() || "other version"})`
  }

  /** The session of this computer that a version continues: the nearest one. */
  function continuedBy({ parents }, versions, sessions) {
    for (const at of line(parents, versions)) {
      const session = sessions.find((each) => markOf(each).version === at)
      if (session) return session
    }
  }

  /** Whether a version has to be brought: it is not here, and the person has not stopped what it continues. */
  function isWanted(version, versions, sessions) {
    if (sessions.map(markOf).some((mark) => [mark.version, mark.pending?.version, mark.moving?.version].includes(version.version))) return false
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
    const continued = new Set([...versions.values()].flatMap((each) => each.parents))
    const arrived = []
    damaged.delete(conversation)
    try {
      for (const { space, versions: there } of found) {
        // If the version a computer has is gone, the last one there is an earlier one: it is not news.
        for (const mark of sessions.map(markOf)) if (mark.space === space && mark.version && !there.has(mark.version)) throw problem("altered", "The version this computer has is missing")
      }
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
    /** Whether this computer left its version where the conversation no longer is. Only who wrote it takes it, so that it is not there twice. */
    const isLate = ({ space, version }) => {
      const at = found.find((each) => each.space === space)?.versions
      return Boolean(at?.get(version)?.author.device === device && !continued.has(version) && movesFrom(version, at).length)
    }
    for (const info of sessions) await attempt(`deliver ${info.id}`, () => deliver(info.id, { late: isLate(markOf(info)) }))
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
    // The spaces that are found on the way are looked at too: they are added to the end of this same list.
    for (const [space, place] of places) {
      try {
        const { names, conversations } = await look(place)
        for (const { movedTo, project: of } of [...conversations.values()].flatMap((versions) => [...versions.values()])) if (movedTo && of === project) await placeOf(movedTo)
        for (const [conversation, versions] of conversations) found.set(conversation, [...(found.get(conversation) ?? []), { space, place, names, versions }])
      } catch (error) {
        note("unreachable", { space: spots.findIndex((each) => each.destination === place.destination), code: error?.code, error: String(error?.message ?? error) })
      }
    }
    for (const [conversation, each] of found) await attempt(`exchange ${conversation}`, () => exchange(conversation, each, count))
  }

  /** Tries again to reach the space of this session, if it could not be. */
  async function reachFor(id) {
    const mark = markOf(await infoOf(id))
    const missing = () => mark && [mark.space, mark.pending?.space ?? mark.space].some((space) => !places.has(space))
    if (missing()) await reach(unreached())
    // One that was never reached may be the one it needs.
    if (!missing() || unreached().some((each) => !each.space)) return
    // Another OpenCode of this computer may have followed it there: the personal space says where it is.
    for (const place of [...places.values()].filter(({ kind }) => kind === "personal")) {
      for (const { movedTo } of (await lookAt(place, mark.conversation)).versions.values()) if (movedTo) await placeOf(movedTo)
    }
  }

  return {
    /** Leaves a new version of a session in its space, if it is marked and has something new. */
    deliver: (id) => inTurn(() => attempt(`deliver ${id}`, async () => {
      await reachFor(id)
      await deliver(id, { again: true })
    })),
    /**
     * Takes a marked session from the personal space to the one at `address`, that must be new and for
     * sharing. There goes what it says now, and nothing it said before or of any other. If it cannot be,
     * it throws and says why. If it is cut once it has started, it is finished the next time it opens.
     */
    share: (id, address) => inTurn(async () => {
      await reachFor(id)
      await share(id, address)
    }).catch((error) => {
      note("not shared", { session: id, code: error?.code, error: String(error?.message ?? error) })
      throw error
    }),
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
