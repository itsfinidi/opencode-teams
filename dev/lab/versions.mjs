// How the lab tells the versions of a conversation apart, and how it makes a copy of one that
// OpenCode accepts next to the version it already has. Nothing here talks to OpenCode.
import { createHash, getRandomValues, randomUUID } from "node:crypto"

/** What a session is marked with, inside its metadata: conversation, version, fingerprint and session. */
export const MARK = "teams"

/** Fields that hold what was said, or what a model's provider wants back untouched: an id in them is only text. */
const SAID = new Set(["text", "summary", "input", "output", "command", "native"])

/** Copies `value` with `change` applied to every string that is not something said. */
function mapped(value, change) {
  if (typeof value === "string") return change(value)
  if (Array.isArray(value)) return value.map((each) => mapped(each, change))
  if (value === null || typeof value !== "object") return value
  return Object.fromEntries(Object.entries(value).map(([key, each]) => [key, SAID.has(key) ? each : mapped(each, change)]))
}

/** Where `text` is inside `value`, as paths such as `2.content.0.text`. */
export function placesOf(text, value, at = []) {
  if (typeof value === "string") return value.includes(text) ? [at.join(".")] : []
  if (value === null || typeof value !== "object") return []
  return Object.entries(value).flatMap(([key, each]) => placesOf(text, each, [...at, key]))
}

let last = 0n
/** A new id as OpenCode 2.7.0 makes them: the time and a counter, that go down for sessions, and 14 characters at random. */
export function newID(kind) {
  const now = BigInt(Date.now()) * 0x1000n
  last = last >= now ? last + 1n : now
  const time = ((kind === "ses" ? ~last : last) & 0xffffffffffffn).toString(16).padStart(12, "0")
  const letters = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"
  return `${kind}_${time}${Array.from(getRandomValues(new Uint8Array(14)), (byte) => letters[byte % 62]).join("")}`
}

/**
 * The same session with other ids, for itself and for its messages, also where one message
 * points to another. Ids of other sessions stay.
 */
export function withNewIDs({ info, messages }) {
  const ids = new Map([[info.id, newID("ses")], ...messages.map((message) => [message.id, newID("msg")])])
  return mapped({ info, messages }, (text) => ids.get(text) ?? text)
}

/**
 * What the messages say, in order, whatever their ids and dates, that change in every handover.
 * A message that points to another one counts by its position.
 */
export function fingerprint({ info, messages }) {
  const places = new Map([[info.id, "session"], ...messages.map((message, i) => [message.id, `message ${i}`])])
  const plain = (value, key) => {
    if (value === null || typeof value !== "object" || SAID.has(key)) return value
    if (Array.isArray(value)) return value.map((each) => plain(each))
    return Object.fromEntries(Object.keys(value).filter((name) => name !== "time").sort().map((name) => [name, plain(value[name], name)]))
  }
  const content = messages.map(({ id, ...message }) => plain(mapped(message, (text) => places.get(text) ?? text)))
  return createHash("sha256").update(JSON.stringify(content)).digest("hex")
}

/** The mark of a session, or nothing if it has none or it is another session's, as in a fork. */
export function markOf(info) {
  const mark = info.metadata?.[MARK]
  return mark?.session === info.id ? mark : undefined
}

/** Metadata with this mark, or without any. The rest stays. */
export function marked({ [MARK]: _, ...rest } = {}, mark) {
  return mark ? { ...rest, [MARK]: mark } : rest
}

/** Whether the session has something that its last version does not. */
export const movedOn = (session) => fingerprint(session) !== markOf(session.info)?.fingerprint

/**
 * What leaves the computer: the session without its permissions, and which version it is.
 * `previous` is the delivery it continues.
 */
export function delivery({ info, messages }, previous) {
  const mark = markOf(info)
  if (!mark) throw new Error(`${info.id} is not marked: it does not leave the computer`)
  if (mark.version !== previous?.version) throw new Error(`${info.id} continues ${mark.version}, not ${previous?.version}`)
  const { permissions: _, ...rest } = info
  return {
    conversation: mark.conversation,
    version: randomUUID(),
    earlier: previous ? [...previous.earlier, previous.version] : [],
    fingerprint: fingerprint({ info, messages }),
    session: { info: { ...rest, metadata: marked(info.metadata) }, messages },
  }
}

/** What to import for a delivery. Permissions are the ones of this computer's own version, if it has one. */
export function incoming({ conversation, version, fingerprint, session }, local) {
  const { info, messages } = withNewIDs(session)
  const { permissions: _, ...rest } = info
  return {
    info: {
      ...rest,
      ...(local?.info.permissions ? { permissions: local.info.permissions } : {}),
      metadata: marked(info.metadata, { conversation, version, fingerprint, session: info.id }),
    },
    messages,
  }
}
