// How a conversation is stored, version by version, without a disk or OpenCode.
import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { posix } from "node:path"
import { test } from "node:test"
import { announce, fingerprint, hashesOf, isName, marked, markOf, movedOn, newSpace, pack, readSpace, readVersion, unpack } from "../src/versions.mjs"

const CONVERSATION = "11111111-1111-4111-8111-111111111111"
const SPACE = "22222222-2222-4222-8222-222222222222"
const OTHER = "33333333-3333-4333-8333-333333333333"
const author = { person: "Ada", device: "Laptop" }
const sha256 = (content) => createHash("sha256").update(content).digest("hex")
const code = (wanted) => (error) => error.code === wanted || assert.fail(`${wanted} expected, not ${error.code}: ${error.stack}`)

const said = (id, text, created = 1) => ({ id, type: "user", text, time: { created } })
const withFile = (id, data) => ({ ...said(id, "Look at this"), files: [{ data, mime: "image/png", name: "plan.png", source: { type: "inline" } }] })

/** A marked session as OpenCode 2.7.0 exports it. */
function session(messages, more = {}) {
  const info = {
    id: "ses_one", projectID: "project-one", cost: 0, tokens: { input: 3, output: 3, reasoning: 0, cache: { read: 0, write: 0 } }, outcome: "succeeded",
    time: { created: 1, updated: 2 }, title: "Returns", location: { directory: "/home/ada/shop" },
    metadata: { teams: { space: SPACE, conversation: CONVERSATION, session: "ses_one" } }, ...more,
  }
  return { info, messages }
}

/** Messages that point to others, and words that look as if they did. */
const linked = () => [
  said("msg_a", "Look at msg_b", 11),
  { id: "msg_b", type: "assistant", time: { created: 12, completed: 13 }, content: [{ type: "tool", id: "call_1", time: { created: 12 }, state: { status: "completed", input: { path: "msg_a", time: 7 }, content: [{ type: "text", text: "msg_a" }] } }] },
  { id: "msg_c", type: "compaction", summary: "msg_a", metadata: { keepID: "msg_b", of: "ses_one", elsewhere: "ses_other", empty: "" }, time: { created: 14 } },
]

/** A space in memory. Like any destination, it leaves what it already has as it is. */
function memory(kind = "personal") {
  const files = new Map()
  const versions = new Map()
  return {
    files, versions,
    /** Publishes what the session has now and marks it. Returns the version, the files that were not there and how many it was given. */
    publish(from, options = {}) {
      const { version: parent } = markOf(from.info)
      const packed = pack(from, { kind, known: parent && versions.has(parent) ? hashesOf(versions.get(parent), versions) : [], author, opencode: "2.7.0", ...options })
      const added = packed.files.filter(([name]) => !files.has(name))
      for (const [name, content] of added) files.set(name, content)
      const [name, content] = packed.files.at(-1)
      const version = readVersion(name, content)
      versions.set(version.version, version)
      from.info.metadata = marked(from.info.metadata, { ...markOf(from.info), version: version.version, fingerprint: version.fingerprint, local: fingerprint(from) })
      return { version, added, offered: packed.files.length, names: added.map(([each]) => each), bytes: added.reduce((sum, [, each]) => sum + each.length, 0) }
    },
    open: (version) => unpack(version, { versions, read: async (name) => files.get(name), kind }),
  }
}
const kindOf = (name) => name.split("/")[2]
const texts = ({ messages }) => messages.map((message) => message.text)

test("a stored session comes back saying the same, with other ids that still point where they did", async () => {
  const space = memory()
  const before = session(linked())
  const { version } = space.publish(before)
  const { info, messages } = await space.open(version)
  const [a, b, c] = messages.map((message) => message.id)
  assert.match(info.id, /^ses_[0-9a-f]{12}[0-9A-Za-z]{14}$/)
  for (const id of [a, b, c]) assert.match(id, /^msg_[0-9a-f]{12}[0-9A-Za-z]{14}$/)
  assert.ok(a < b && b < c, "OpenCode sorts messages by their id")
  const expected = linked()
  Object.assign(expected[0], { id: a })
  Object.assign(expected[1], { id: b })
  Object.assign(expected[2], { id: c, metadata: { keepID: b, of: info.id, elsewhere: "ses_other", empty: "" } })
  assert.deepEqual(messages, expected)
  assert.equal(fingerprint({ info, messages }), version.fingerprint)
  assert.equal(version.fingerprint, fingerprint(before))

  const again = await space.open(version)
  assert.ok(again.info.id < info.id, "OpenCode gives newer sessions a lower id")
  assert.equal(again.messages.some(({ id }) => [a, b, c].includes(id)), false)
})

test("what is stored has the names and the content the format says", () => {
  const space = memory()
  const { version, added } = space.publish(session([said("msg_a", "17 days", 5)]))
  const hash = sha256('[0,{"text":"17 days","type":"user"},[],[]]')
  assert.deepEqual(added.map(([name]) => name), [
    `conversations/${CONVERSATION}/messages/${hash.slice(0, 2)}/${hash}.json`,
    `conversations/${CONVERSATION}/versions/${version.version.slice(0, 2)}/${version.version}.json`,
  ], "the version is the last one, so it is never there without its messages")
  assert.deepEqual(JSON.parse(added[0][1]), { message: { type: "user", text: "17 days", time: { created: 5 } }, refs: [], blobs: [] })
  const { version: _, created, info, ...rest } = JSON.parse(added[1][1])
  assert.deepEqual(rest, { format: 1, conversation: CONVERSATION, parents: [], keeps: 0, adds: [hash], fingerprint: sha256(JSON.stringify([hash])), author, project: "project-one", opencode: "2.7.0" })
  assert.equal(info.title, "Returns")
  assert.ok(Math.abs(Date.now() - created) < 60_000)
})

test("the fingerprint ignores ids, dates and the order of the fields, and nothing else", () => {
  const one = fingerprint(session(linked()))
  const renamed = JSON.parse(JSON.stringify(session(linked())).replaceAll('"keepID":"msg_b"', '"keepID":"msg_y"').replaceAll('"id":"msg_b"', '"id":"msg_y"'))
  assert.equal(fingerprint(renamed), one)
  const same = [
    (messages) => (messages[1].content[0].time.created = 99),
    (messages) => (messages[2].metadata = { empty: "", elsewhere: "ses_other", of: "ses_one", keepID: "msg_b" }),
  ]
  const different = [
    (messages) => (messages[0].text = "Look at msg_c"),
    (messages) => (messages[1].content[0].state.input.path = "msg_b"),
    (messages) => (messages[1].content[0].state.input.time = 8),
    (messages) => (messages[2].metadata.keepID = "msg_a"),
    (messages) => (messages[2].metadata.keepID = ""),
    (messages) => messages.reverse(),
    (messages) => messages.pop(),
    (messages) => messages.push(said("msg_d", "More")),
  ]
  for (const change of [...same, ...different]) {
    const messages = linked()
    change(messages)
    assert.equal(fingerprint(session(messages)) === one, same.includes(change), String(change))
  }
})

test("a new answer stores only what it adds, however long the conversation is", async () => {
  const space = memory()
  const long = session(Array.from({ length: 2000 }, (_, i) => said(`msg_${i}`, `Message ${i}`)))
  const first = space.publish(long)
  long.messages.push(said("msg_new", "21 days"))
  const second = space.publish(long)
  assert.deepEqual(second.names.map(kindOf), ["messages", "versions"])
  assert.equal(second.offered, 2, "what is stored is not even offered again")
  assert.ok(second.bytes < 1500, `${second.bytes} bytes`)
  assert.deepEqual([second.version.parents, second.version.keeps, second.version.adds.length], [[first.version.version], 2000, 1])
  assert.equal(texts(await space.open(second.version)).at(-1), "21 days")
  assert.equal((await space.open(first.version)).messages.length, 2000, "the earlier version is still there")
})

test("an attachment is stored once, in this answer and in the next ones", async () => {
  const space = memory()
  const image = Buffer.alloc(60_000, 7).toString("base64")
  const talk = session([withFile("msg_a", image), withFile("msg_b", image)])
  assert.deepEqual(space.publish(talk).names.map(kindOf).sort(), ["blobs", "messages", "messages", "versions"])
  talk.messages.push(withFile("msg_c", image))
  const { version, names } = space.publish(talk)
  assert.deepEqual(names.map(kindOf), ["messages", "versions"])
  assert.deepEqual((await space.open(version)).messages.map((message) => message.files[0].data), [image, image, image])
})

test("what takes more than 32,768 bytes is stored apart, also inside what was asked of a tool", async () => {
  const cases = [["a".repeat(32_768), 0], ["a".repeat(32_769), 1], ["é".repeat(16_384), 0], ["é".repeat(16_385), 1]]
  for (const [text, apart] of cases) {
    const space = memory()
    const { version, names } = space.publish(session([{ id: "msg_a", type: "assistant", time: { created: 1 }, content: [{ type: "tool", state: { input: { content: text } } }] }]))
    assert.equal(names.filter((name) => kindOf(name) === "blobs").length, apart, `${Buffer.byteLength(text)} bytes`)
    assert.equal((await space.open(version)).messages[0].content[0].state.input.content, text)
  }
})

test("one of several megabytes is stored in parts, and is whole again even if a letter was cut in two", async () => {
  const space = memory()
  const text = `\uFEFF${"€".repeat(800_000)}` // 2,400,003 bytes, and no part ends where a letter does
  const { version, added } = space.publish(session([said("msg_a", text)]))
  assert.deepEqual(added.filter(([name]) => kindOf(name) === "blobs").map(([, content]) => content.length).sort(), [1_000_000, 1_000_000, 400_003].sort())
  assert.ok(added.every(([, content]) => content.length <= 1_000_000))
  assert.ok((await space.open(version)).messages[0].text === text)
})

test("a long text cut in the middle of an emoji is not changed", async () => {
  const space = memory()
  const text = `${"a".repeat(40_000)}\uD83D`
  const { version } = space.publish(session([said("msg_a", text)]))
  assert.ok((await space.open(version)).messages[0].text === text)
})

test("two messages that say the same are still two", async () => {
  const space = memory()
  const { version, names } = space.publish(session([said("msg_a", "Go on"), said("msg_b", "Go on")]))
  assert.equal(names.filter((name) => kindOf(name) === "messages").length, 2)
  assert.deepEqual(texts(await space.open(version)), ["Go on", "Go on"])
})

test("if the last messages are undone and others are written, the version keeps only the ones before", async () => {
  const space = memory()
  const talk = session(["17 days", "Noted", "21 days", "Changed"].map((text, i) => said(`msg_${i}`, text)))
  const first = space.publish(talk)
  talk.messages.splice(2, 2, said("msg_x", "14 days"))
  const second = space.publish(talk)
  assert.deepEqual([second.version.keeps, second.version.adds.length], [2, 1])
  talk.messages.push(said("msg_y", "Sure?"))
  const third = space.publish(talk)
  assert.deepEqual(texts(await space.open(third.version)), ["17 days", "Noted", "14 days", "Sure?"])
  assert.deepEqual(texts(await space.open(first.version)), ["17 days", "Noted", "21 days", "Changed"])
})

test("a message that changes after it was stored is new, and so is all that follows it", async () => {
  const space = memory()
  const talk = session(["One", "Two", "Three"].map((text, i) => said(`msg_${i}`, text)))
  space.publish(talk)
  talk.messages[1].text = "Two, and a half"
  const { version } = space.publish(talk)
  assert.deepEqual([version.keeps, version.adds.length], [1, 2])
  assert.deepEqual(texts(await space.open(version)), ["One", "Two, and a half", "Three"])
})

test("a first version keeps nothing, whatever it is told: nobody could find what it kept", async () => {
  const space = memory()
  const talk = session([said("msg_a", "17 days")])
  const known = hashesOf(space.publish(talk).version, space.versions)
  const { version } = memory().publish(session([said("msg_a", "17 days")]), { known })
  assert.deepEqual([version.parents, version.keeps, version.adds], [[], 0, known])
})

test("only a marked session is stored, and not with an undo that is pending", () => {
  const options = { kind: "personal", author, opencode: "2.7.0" }
  assert.throws(() => pack(session(linked(), { metadata: {} }), options), /not marked/)
  assert.throws(() => pack(session(linked(), { id: "ses_fork" }), options), /not marked/)
  assert.throws(() => pack(session(linked(), { revert: { messageID: "msg_b" } }), options), /undo/)
})

test("what is only of this computer does not travel, nor what other plugins noted if it is shared", async () => {
  const own = { permissions: [{ action: "shell", resource: "secret-permission", effect: "allow" }], location: { directory: "/home/secret-folder" }, subpath: "secret-subpath", projectID: "secret-project" }
  for (const [kind, metadata] of [["personal", { other: "secret-note" }], ["shared", undefined]]) {
    const space = memory(kind)
    const talk = session(linked(), own)
    talk.info.metadata.other = "secret-note"
    talk.info.fork = { sessionID: "ses_forked", boundary: { type: "through", messageID: "msg_other" } }
    const { version, added } = space.publish(talk)
    assert.deepEqual(version.info, { cost: 0, tokens: talk.info.tokens, outcome: "succeeded", time: { created: 1, updated: 2 }, title: "Returns", ...(metadata ? { metadata, fork: talk.info.fork } : {}) })
    const all = added.map(([, content]) => content.toString()).join()
    for (const secret of ["secret-permission", "secret-folder", "secret-subpath", SPACE]) assert.equal(all.includes(secret), false, secret)
    // Two people with a part of the same conversation each one must not find out.
    for (const only of ["secret-note", "ses_forked", "msg_other"]) assert.equal(all.includes(only), kind === "personal", only)
  }
})

test("that it is archived is of each computer, and does not travel", async () => {
  const space = memory()
  const { version } = space.publish(session(linked(), { time: { created: 1, updated: 2, archived: 3 } }))
  assert.deepEqual(version.info.time, { created: 1, updated: 2 })
  version.info = { ...version.info, time: { created: 1, updated: 2, archived: 3 } }
  assert.deepEqual((await space.open(version)).info.time, { created: 1, updated: 2 })
})

test("what somebody else put where permissions or marks go is not received", async () => {
  for (const kind of ["personal", "shared"]) {
    const space = memory(kind)
    const { version } = space.publish(session(linked()))
    version.info = { ...version.info, id: "ses_theirs", projectID: "theirs", location: { directory: "/" }, subpath: "x", permissions: [{ action: "*", resource: "*", effect: "allow" }], metadata: { teams: { session: "ses_theirs" }, other: 1 } }
    const { info } = await space.open(version)
    assert.match(info.id, /^ses_[0-9a-f]{12}/)
    for (const field of ["projectID", "location", "subpath", "permissions"]) assert.equal(field in info, false, field)
    assert.deepEqual(info.metadata, kind === "personal" ? { other: 1 } : undefined)
  }
})

test("content that was altered or is missing is refused", async () => {
  const image = Buffer.alloc(900_000, 7).toString("base64")
  const change = {
    "another word": (content) => Buffer.from(content.toString().replace("Look", "Loot")),
    "another letter in an attachment": (content) => (content[1]++, content),
    "half a file": (content) => content.subarray(0, content.length / 2),
    "an empty file": () => Buffer.alloc(0),
    "no file": () => undefined,
    "other JSON": () => Buffer.from("null"),
  }
  for (const [what, altered] of Object.entries(change)) {
    for (const folder of ["messages", "blobs"]) {
      const space = memory()
      const { version, added } = space.publish(session([withFile("msg_a", image)]))
      const [name, content] = added.find(([each]) => kindOf(each) === folder)
      const now = altered(Buffer.from(content))
      if (now?.equals(content)) continue
      space.files.set(name, now)
      await assert.rejects(space.open(version), code("altered"), `${what} in ${folder}`)
    }
  }
})

test("a stored message cannot reach outside itself", async () => {
  const space = memory()
  const { version, added } = space.publish(session([said("msg_a", "Hello")]))
  const message = { type: "user", text: "", time: { created: 1 } }
  const hostile = [
    { message, refs: [{ at: ["__proto__", "polluted"], to: 0 }], blobs: [] },
    { message, refs: [{ at: ["constructor", "prototype", "polluted"], to: 0 }], blobs: [] },
    { message, refs: [{ at: ["text"], to: 5 }], blobs: [] },
    { message, refs: [{ at: ["text"], to: "__proto__" }], blobs: [] },
    { message, refs: [{ at: [], to: 0 }], blobs: [] },
    { message, refs: [{ at: ["type"], to: 0 }], blobs: [] },
    { message, refs: [{ at: ["text", "length"], to: 0 }], blobs: [] },
    { message: { ...message, files: [] }, refs: [{ at: ["files", "length"], to: 0 }], blobs: [] },
    { message, refs: {}, blobs: [] },
    { message, refs: [null], blobs: [] },
    { message, refs: [], blobs: [{ at: ["text"], parts: ["../../../secret"] }] },
    { message, refs: [], blobs: [{ at: ["text"], parts: "x" }] },
    { message: [], refs: [], blobs: [] },
  ]
  const asked = []
  for (const each of hostile) {
    space.files.set(added[0][0], Buffer.from(JSON.stringify(each)))
    const read = async (name) => (asked.push(name), space.files.get(name))
    await assert.rejects(unpack(version, { versions: space.versions, read, kind: "personal" }), code("altered"), JSON.stringify(each))
  }
  assert.equal({}.polluted, undefined)
  assert.deepEqual(asked.filter((name) => !isName(name)), [])
})

test("a version is refused if one it needs is missing, and only then", async () => {
  const space = memory()
  const talk = session([said("msg_a", "One")])
  const versions = ["Two", "Three", "Four"].map((text) => {
    talk.messages.push(said(`msg_${text}`, text))
    return space.publish(talk).version
  })
  space.versions.delete(versions[1].version)
  await assert.rejects(space.open(versions[2]), code("altered"))
  assert.deepEqual(texts(await space.open(versions[0])), ["One", "Two"])

  // As when it is shared: the version it comes from stays in the other space.
  const shared = memory("shared")
  const { version } = shared.publish(talk)
  assert.deepEqual([version.parents, version.keeps, version.adds.length], [[versions[2].version], 0, 4])
  assert.deepEqual(texts(await shared.open(version)), ["One", "Two", "Three", "Four"])
})

test("versions that say they keep what there is not are refused", async () => {
  const space = memory()
  const talk = session([said("msg_a", "One"), said("msg_b", "Two")])
  const first = space.publish(talk).version
  talk.messages.push(said("msg_c", "Three"))
  const second = space.publish(talk).version
  const put = (...changed) => new Map([first, second, ...changed].map((each) => [each.version, each]))
  assert.throws(() => hashesOf({ ...second, keeps: 3 }, put()), code("altered"))
  assert.throws(() => hashesOf({ ...second, keeps: 1 }, put()), code("altered"))
  assert.throws(() => hashesOf(second, put({ ...first, conversation: OTHER })), code("altered"))
  const circle = [{ ...first, parents: [second.version], keeps: 2, adds: [] }, { ...second, keeps: 2, adds: [] }]
  assert.throws(() => hashesOf(circle[1], put(...circle)), code("altered"))
})

test("a file that is not a version is told apart from one of a newer Teams", () => {
  const { added } = memory().publish(session(linked()))
  const [name, content] = added.at(-1)
  const good = JSON.parse(content)
  const read = (change) => readVersion(name, Buffer.from(JSON.stringify({ ...good, ...change })))
  assert.equal(read({}).version, good.version)
  assert.equal("surprise" in read({ surprise: 1 }), false)
  assert.throws(() => read({ format: 2, adds: "who knows" }), code("unsupported"))
  const wrong = [
    { version: OTHER }, { conversation: OTHER }, { format: undefined }, { format: "1" }, { parents: ["../x"] }, { parents: null }, { keeps: -1 }, { keeps: 0.5 }, { keeps: 1 }, { adds: ["../../x"] }, { adds: {} },
    { fingerprint: "x" }, { author: { person: "Ada" } }, { author: null }, { project: 1 }, { opencode: null }, { created: "today" }, { info: [] }, { info: null }, { movedTo: {} }, { movedTo: { space: "x", address: "y" } }, { movedTo: null },
  ]
  for (const change of wrong) assert.throws(() => read(change), code("unreadable"), JSON.stringify(change))
  for (const text of ["", "{", "null", "[]", "1"]) assert.throws(() => readVersion(name, Buffer.from(text)), code("unreadable"), text)
  assert.throws(() => readVersion(added[0][0], content), code("unreadable"))
})

test("a version can say that the conversation moved, without adding anything", () => {
  const space = memory()
  const { version: before } = space.publish(session(linked()))
  const movedTo = { space: OTHER, address: "https://example.com/ada/returns.git" }
  const notice = { version: OTHER, author: { person: "Ada", device: "desk" }, opencode: "2.8.0", movedTo }
  const { version, files } = announce(before, notice)
  const { created, ...rest } = version
  const { created: _, ...same } = before
  assert.deepEqual(rest, { ...same, ...notice, parents: [before.version], keeps: 3, adds: [] })
  assert.ok(Number.isFinite(created))
  assert.equal(files.length, 1)
  assert.deepEqual(readVersion(...files[0]), version)
  assert.deepEqual(hashesOf(version, new Map([[before.version, before]])), before.adds)
})

test("a version can have an id chosen before", () => {
  const { version, files } = pack(session(linked()), { kind: "shared", author, opencode: "2.7.0", version: OTHER })
  assert.equal(version.version, OTHER)
  assert.ok(files.at(-1)[0].endsWith(`/${OTHER}.json`))
})

test("a space says what it is, and one of a newer Teams or with encryption is left alone", () => {
  for (const kind of ["personal", "shared"]) {
    const { space, ...rest } = readSpace(newSpace(kind))
    assert.match(space, /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/)
    assert.deepEqual(rest, { format: 1, kind, encryption: "none" })
  }
  assert.throws(() => newSpace("public"), /public/)
  const good = { format: 1, space: SPACE, kind: "shared", encryption: "none" }
  const read = (change) => readSpace(Buffer.from(JSON.stringify({ ...good, ...change })))
  for (const change of [{ format: 2 }, { format: 2, kind: "other" }, { encryption: "age" }, { encryption: undefined }]) assert.throws(() => read(change), code("unsupported"), JSON.stringify(change))
  for (const change of [{ format: undefined }, { space: "../x" }, { kind: "other" }]) assert.throws(() => read(change), code("altered"), JSON.stringify(change))
  for (const text of ["", "null", "[]"]) assert.throws(() => readSpace(Buffer.from(text)), code("altered"), text)
})

test("only the names of the format are names", () => {
  const space = memory()
  space.publish(session([withFile("msg_a", "x".repeat(40_000))]))
  const names = [...space.files.keys(), "teams.json"]
  assert.deepEqual(names.filter((name) => !isName(name)), [])
  const [hash, folder] = ["ab".repeat(32), `conversations/${CONVERSATION}`]
  const outside = [
    "", "/teams.json", "../teams.json", "./teams.json", "Teams.json", "teams.json\n", "teams.json/x", ".git/config", "other.json",
    `${folder}/messages/ab/../../../../x`, `${folder}/messages/cd/${hash}.json`, `${folder}/blobs/cd/${hash}`, `${folder}/messages/ab/${hash}`, `${folder}/blobs/ab/${hash}.json`, `${folder}/blobs/AB/${hash.toUpperCase()}`,
    `${folder}\\blobs\\ab\\${hash}`, `/${folder}/blobs/ab/${hash}`, `${folder}/blobs/ab/${hash}\n`, `${folder}/versions/ab/${hash}.json`, `conversations/../blobs/ab/${hash}`, undefined, 1, [names[0]],
  ]
  for (const name of outside) assert.equal(isName(name), false, String(name))
})

test("10,000 messages and 5,000 versions leave no folder with more than 3,000 entries", () => {
  const space = memory()
  space.publish(session(Array.from({ length: 10_000 }, (_, i) => said(`msg_${i}`, `Message ${i}`))))
  for (let i = 0; i < 5_000; i++) space.publish(session([said("msg_a", "One")]))
  assert.ok(space.files.size > 15_000)
  const entries = new Map()
  for (const name of space.files.keys()) {
    for (let at = name; at !== "."; at = posix.dirname(at)) {
      const folder = posix.dirname(at)
      entries.set(folder, (entries.get(folder) ?? new Set()).add(at))
    }
  }
  assert.ok(Math.max(...[...entries.values()].map((each) => each.size)) <= 3_000)
})

test("a mark counts only in its own session, and says whether it has moved on", () => {
  const talk = session(linked())
  const mark = { ...talk.info.metadata.teams, local: fingerprint(talk), fingerprint: "what was sent, that could be less" }
  talk.info.metadata = marked({ other: 1, teams: "earlier" }, mark)
  assert.deepEqual(talk.info.metadata, { other: 1, teams: mark })
  assert.equal(movedOn(talk), false)
  talk.messages.push(said("msg_d", "More"))
  assert.equal(movedOn(talk), true)
  assert.equal(markOf({ ...talk.info, id: "ses_fork" }), undefined)
  assert.equal(markOf({ id: "ses_one" }), undefined)
  assert.deepEqual(marked(talk.info.metadata), { other: 1 })
  assert.deepEqual(marked(undefined, mark), { teams: mark })
})
