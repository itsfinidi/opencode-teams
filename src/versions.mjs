// How a conversation is stored: each version says which one it continues, how many of its messages it
// keeps and which ones it adds, so nothing is stored twice. Nothing here talks to OpenCode, to a disk
// or to a network: files come and go as a name and its content.
//
//   teams.json                                            what the space is
//   conversations/<conversation>/versions/<xx>/<version>.json
//   conversations/<conversation>/messages/<xx>/<hash>.json
//   conversations/<conversation>/blobs/<xx>/<hash>        texts too long to be in a message
//
// What is read may have been written by somebody else: it is checked before it is used.
import { createHash, getRandomValues, randomUUID } from "node:crypto"

/** What a session is marked with, inside its metadata. */
export const MARK = "teams"
/** The file that says what a space is. */
export const SPACE_FILE = "teams.json"

const FORMAT = 1
const KINDS = ["personal", "shared"]
/** In bytes. GitHub recommends no more than 1 MB for each object. */
const LONG = 32_768
const PART = 1_000_000

/** Fields that hold what was said, or what a model's provider wants back untouched: an id or a date in them is only text. */
const SAID = new Set(["text", "summary", "input", "output", "command", "native"])

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"
const HASH = "[0-9a-f]{64}"
const isUUID = (value) => typeof value === "string" && new RegExp(`^${UUID}$`).test(value)
const isHash = (value) => typeof value === "string" && new RegExp(`^${HASH}$`).test(value)
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value)
const isCount = (value) => Number.isSafeInteger(value) && value >= 0

/** The folder is how the file starts. */
const NAME = new RegExp(`^conversations/(${UUID})/(?:versions/(..)/(?=\\2)(${UUID})\\.json|messages/(..)/(?=\\4)${HASH}\\.json|blobs/(..)/(?=\\5)${HASH})$`)
const nameOf = (conversation, folder, id) => `conversations/${conversation}/${folder}/${id.slice(0, 2)}/${id}${folder === "blobs" ? "" : ".json"}`
export const messageName = (conversation, hash) => nameOf(conversation, "messages", hash)

/**
 * Throws if it is not so. The `code` is "altered" if something is missing or is not what it says,
 * "unreadable" if a file is not a version, and "unsupported" if it is of a Teams this one does not know.
 */
function need(condition, message, code = "altered") {
  if (!condition) throw Object.assign(new Error(message), { code })
}

const json = (value) => Buffer.from(JSON.stringify(value))
/** What a file says, or nothing if it is not JSON. */
function parsed(content) {
  try {
    return JSON.parse(content.toString())
  } catch {}
}
const sha256 = (content) => createHash("sha256").update(content).digest("hex")

// Spaces

/** The content of `teams.json` for a space that starts: "personal", or "shared" for a single conversation. */
export function newSpace(kind) {
  if (!KINDS.includes(kind)) throw new Error(`A space cannot be ${kind}`)
  return json({ format: FORMAT, space: randomUUID(), kind, encryption: "none" })
}

export function readSpace(content) {
  const { format, space, kind, encryption } = parsed(content) ?? {}
  need(isCount(format), `${SPACE_FILE} is not of a space`)
  need(format === FORMAT && encryption === "none", "This space is of a newer version of Teams", "unsupported")
  need(isUUID(space) && KINDS.includes(kind), `${SPACE_FILE} is not complete`)
  return { format, space, kind, encryption }
}

// Messages

/** Less for what is not in order, so that the same message always has the same hash. */
const byPlace = (one, other) => (JSON.stringify(one.at) < JSON.stringify(other.at) ? -1 : 1)

/**
 * A message as it is stored: without its id, and with a hole in the place of each id of this session
 * and of each long text. `refs` and `blobs` say what goes in each hole. They are apart so that
 * nothing somebody writes can be taken for one of them.
 */
function stored({ id: _, ...whole }, places, conversation) {
  const refs = []
  const blobs = []
  const files = []
  const walk = (value, at, said) => {
    if (typeof value === "string") {
      if (!said && places.has(value)) {
        refs.push({ at, to: places.get(value) })
        return ""
      }
      // Half an emoji cannot be written as UTF-8, so a text that has one stays in the message.
      if (Buffer.byteLength(value) <= LONG || !value.isWellFormed()) return value
      const content = Buffer.from(value)
      const parts = []
      for (let from = 0; from < content.length; from += PART) {
        const part = content.subarray(from, from + PART)
        parts.push(sha256(part))
        files.push([nameOf(conversation, "blobs", parts.at(-1)), part])
      }
      blobs.push({ at, parts })
      return ""
    }
    if (Array.isArray(value)) return value.map((each, i) => walk(each, [...at, i], said))
    if (value === null || typeof value !== "object") return value
    return Object.fromEntries(Object.entries(value).map(([key, each]) => [key, walk(each, [...at, key], said || SAID.has(key))]))
  }
  const message = walk(whole, [], false)
  return { message, refs: refs.sort(byPlace), blobs: blobs.sort(byPlace), files }
}

/** The same value without dates, that change in every handover, and with its fields in order. */
function plain(value, said = false) {
  if (Array.isArray(value)) return value.map((each) => plain(each, said))
  if (value === null || typeof value !== "object") return value
  return Object.fromEntries(Object.keys(value).filter((key) => said || key !== "time").sort().map((key) => [key, plain(value[key], said || SAID.has(key))]))
}

/** Every message as it is stored, with its hash. Its position counts: two that say the same are two. */
function storedMessages({ info, messages }, conversation) {
  const places = new Map([[info.id, "session"], ...messages.map((message, i) => [message.id, i])])
  return messages.map((each, i) => {
    const { files, ...content } = stored(each, places, conversation)
    return { hash: sha256(JSON.stringify([i, plain(content.message), content.refs, content.blobs])), content, files }
  })
}

const fingerprintOf = (hashes) => sha256(JSON.stringify(hashes))
/** What the messages of a session say, in order, whatever their ids and dates. */
export const fingerprint = (session) => fingerprintOf(storedMessages(session, "").map((each) => each.hash))

// Marks

/** The mark of a session, or nothing if it has none or it is another session's, as in a fork. */
export function markOf(info) {
  const mark = info.metadata?.[MARK]
  return mark?.session === info.id ? mark : undefined
}

/** Metadata with this mark, or without any. The rest stays. */
export function marked({ [MARK]: _, ...rest } = {}, mark) {
  return mark ? { ...rest, [MARK]: mark } : rest
}

/** Whether the session has something that it did not have when its last version was stored. */
export const movedOn = (session) => fingerprint(session) !== markOf(session.info)?.local

// Versions

/**
 * What is said of a session, without what is only of one computer. In a shared space, also without what
 * other plugins noted and without the conversation it was forked from: others may have another part of it.
 */
function travelling({ id: _, projectID, location, subpath, permissions, metadata, time, fork, ...info }, kind) {
  const rest = isObject(metadata) ? marked(metadata) : {}
  const { archived, ...dates } = isObject(time) ? time : {}
  if (kind !== "personal") return { ...info, time: dates }
  return { ...info, time: dates, ...(fork ? { fork } : {}), ...(Object.keys(rest).length ? { metadata: rest } : {}) }
}

/**
 * The next version of a marked session, and the files to publish: the version is the last one.
 * `known` are the hashes of the version it continues, or none if that one is not in this space of this
 * `kind`. `version` is its id, if it was chosen before.
 */
export function pack(session, { kind, known = [], author: { person, device }, opencode, version: id = randomUUID() }) {
  const { info } = session
  const mark = markOf(info)
  if (!mark) throw new Error(`${info.id} is not marked: it does not leave the computer`)
  // The export has the undone messages too.
  if (info.revert) throw new Error(`${info.id} has an undo that is pending`)
  const { conversation } = mark
  const messages = storedMessages(session, conversation)
  // Without the version they come from, nobody could find them.
  const kept = mark.version ? known : []
  const changed = messages.findIndex(({ hash }, i) => hash !== kept[i])
  const keeps = changed === -1 ? messages.length : changed
  const added = messages.slice(keeps)
  const version = {
    format: FORMAT, conversation, version: id, parents: mark.version ? [mark.version] : [],
    keeps, adds: added.map((each) => each.hash), fingerprint: fingerprintOf(messages.map((each) => each.hash)),
    author: { person, device }, project: info.projectID, opencode, created: Date.now(), info: travelling(info, kind),
  }
  const files = new Map(added.flatMap(({ hash, content, files }) => [...files, [nameOf(conversation, "messages", hash), json(content)]]))
  return { version, files: [...files, [nameOf(conversation, "versions", version.version), json(version)]] }
}

/** The version that says, after `previous`, in which space and address the conversation goes on. It adds no message. */
export function announce(previous, { version: id, author: { person, device }, opencode, movedTo: { space, address } }) {
  const { conversation, version: parent, keeps, adds } = previous
  const version = { ...previous, version: id, parents: [parent], keeps: keeps + adds.length, adds: [], author: { person, device }, opencode, created: Date.now(), movedTo: { space, address } }
  return { version, files: [[nameOf(conversation, "versions", id), json(version)]] }
}

/** Whether a name is one of the format. Any other must not be used as a path. */
export const isName = (name) => typeof name === "string" && (name === SPACE_FILE || NAME.test(name))

/** The version a file holds. It does not say whether its messages are there: `unpack` does. */
export function readVersion(name, content) {
  const [, conversation, , version] = NAME.exec(name) ?? []
  const wrong = (condition) => need(condition, `${name} is not a version`, "unreadable")
  const value = parsed(content)
  wrong(version && isObject(value) && isCount(value.format))
  need(value.format === FORMAT, `${name} is of a newer version of Teams`, "unsupported")
  const { format, parents, keeps, adds, fingerprint, author, project, opencode, created, info, movedTo } = value
  wrong(value.conversation === conversation && value.version === version)
  wrong(Array.isArray(parents) && parents.every(isUUID))
  wrong(isCount(keeps) && (keeps === 0 || parents.length > 0))
  wrong(Array.isArray(adds) && adds.every(isHash) && isHash(fingerprint))
  wrong([author?.person, author?.device, project, opencode].every((each) => typeof each === "string"))
  wrong(Number.isFinite(created) && isObject(info))
  wrong(movedTo === undefined || (isUUID(movedTo?.space) && typeof movedTo.address === "string"))
  return {
    format, conversation, version, parents, keeps, adds, fingerprint, author: { person: author.person, device: author.device }, project, opencode, created, info,
    ...(movedTo ? { movedTo: { space: movedTo.space, address: movedTo.address } } : {}),
  }
}

/** The hashes of all the messages of a version, in order. `versions` has the others of its space, by their id. */
export function hashesOf(version, versions) {
  const missing = (condition) => need(condition, `Something that version ${version.version} needs is missing or altered`)
  const pieces = []
  const seen = new Set()
  let wanted = version.keeps + version.adds.length
  for (let at = version; ; at = versions.get(at.parents[0])) {
    missing(at && at.conversation === version.conversation && !seen.has(at.version) && wanted <= at.keeps + at.adds.length)
    seen.add(at.version)
    pieces.unshift(at.adds.slice(0, Math.max(0, wanted - at.keeps)))
    wanted = Math.min(wanted, at.keeps)
    if (wanted === 0) break
  }
  const hashes = pieces.flat()
  missing(fingerprintOf(hashes) === version.fingerprint)
  return hashes
}

let last = 0n
/** A new id as OpenCode 2.7.0 makes them: the time and a counter, that go down for sessions, and 14 characters at random. */
function newID(kind) {
  const now = BigInt(Date.now()) * 0x1000n
  last = last >= now ? last + 1n : now
  const time = ((kind === "ses" ? ~last : last) & 0xffffffffffffn).toString(16).padStart(12, "0")
  const letters = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"
  return `${kind}_${time}${Array.from(getRandomValues(new Uint8Array(14)), (byte) => letters[byte % 62]).join("")}`
}

/** Puts a text in a hole of a message. Only where there is one: `at` may have been written by anybody. */
function fill(message, at, text) {
  need(Array.isArray(at) && at.length > 0, "A message does not say where something goes")
  const into = at.slice(0, -1).reduce((value, key) => (isOwn(value, key) ? value[key] : undefined), message)
  need(isOwn(into, at.at(-1)) && into[at.at(-1)] === "", "A message has no place for something it says it has")
  into[at.at(-1)] = text
}
const isOwn = (value, key) => value !== null && typeof value === "object" && Object.hasOwn(value, key)

/**
 * The session a version holds, with new ids for it and for its messages, as OpenCode refuses the ones
 * it has. Where it goes, its permissions and its mark are for this computer to say. `read(name)` gives
 * the content of a file, or nothing if it is not there.
 */
export async function unpack(version, { versions, read, kind }) {
  const { conversation } = version
  const hashes = hashesOf(version, versions)
  const id = newID("ses")
  const ids = hashes.map(() => newID("msg"))
  const messages = []
  for (const [i, hash] of hashes.entries()) {
    const { message, refs, blobs } = parsed(await read(nameOf(conversation, "messages", hash))) ?? {}
    need(isObject(message) && Array.isArray(refs) && Array.isArray(blobs), `Message ${i + 1} is missing or altered`)
    for (const ref of refs) {
      const to = ref?.to === "session" ? id : isCount(ref?.to) ? ids[ref.to] : undefined
      need(to, `Message ${i + 1} points to one that is not there`)
      fill(message, ref.at, to)
    }
    for (const blob of blobs) {
      need(Array.isArray(blob?.parts) && blob.parts.every(isHash), `A text of message ${i + 1} is missing or altered`)
      const parts = []
      for (const part of blob.parts) {
        const content = await read(nameOf(conversation, "blobs", part))
        need(content, `A text of message ${i + 1} is missing`)
        parts.push(content)
      }
      fill(message, blob.at, Buffer.concat(parts).toString())
    }
    messages.push({ ...message, id: ids[i] })
  }
  const session = { info: { ...travelling(version.info, kind), id }, messages }
  // Stored again it would be the same: so nothing in it was altered.
  need(fingerprint(session) === version.fingerprint, `Something in version ${version.version} was altered`)
  return session
}
