// What any destination must do, whatever is behind it. Each one runs these tests with its own `setup`.
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { test } from "node:test"
import { hashesOf, pack, readVersion, unpack } from "../src/versions.mjs"

export const CONVERSATION = "11111111-1111-4111-8111-111111111111"
/** Long enough to be stored apart. */
const IMAGE = Buffer.alloc(60_000, 7).toString("base64")

/** The files of a version that says these texts. Two that start the same share those messages, and the attachment. */
export function files(texts, { created = 1, device = "Laptop", conversation = CONVERSATION } = {}) {
  const info = { id: "ses_one", projectID: "project-one", title: "Returns", time: { created, updated: created }, metadata: { teams: { conversation, session: "ses_one" } } }
  const messages = texts.map((text, i) => ({ id: `msg_${i}`, type: "user", text, time: { created }, ...(i ? {} : { files: [{ data: IMAGE, mime: "image/png" }] }) }))
  return pack({ info, messages }, { kind: "personal", author: { person: "Ada", device }, opencode: "2.7.0" }).files
}
export const code = (wanted) => (error) => error.code === wanted || assert.fail(`${wanted} expected, not ${error.code}: ${error.stack}`)
const names = (files) => files.map(([name]) => name)
const versionsOf = (conversation) => `conversations/${conversation}/versions/`
const VERSIONS = versionsOf(CONVERSATION)

/** What each version of a conversation says, in order. It fails if one is there without all its messages. */
export async function versionsIn(destination, conversation = CONVERSATION) {
  const versions = new Map()
  for (const name of await destination.list(versionsOf(conversation))) {
    const version = readVersion(name, await destination.read(name))
    versions.set(version.version, version)
  }
  const read = (name) => destination.read(name)
  const all = []
  for (const version of versions.values()) {
    assert.ok(hashesOf(version, versions))
    all.push((await unpack(version, { versions, read, kind: "personal" })).messages.map((message) => message.text).join(" · "))
  }
  return all.sort()
}

/**
 * `setup(t)` prepares an empty place and returns:
 * - `open()`: a destination over that place, as another computer would open it.
 * - `cuts(files)`: for each point of a publication where the computer could go off, its `name`, a `destination` that stops there
 *   for good and `stopped`, a promise of when it does.
 * - `offline()`, `denied()`, `failed()`: a destination over that place to which that happens, whatever it is asked.
 * - `alter()`: changes behind Teams what makes the place the space it was.
 */
export function battery(what, setup) {
  const check = (name, body) => test(`${what}: ${name}`, async (t) => body(await setup(t), t))

  check("says what it has and gives it back, also to another computer", async ({ open }) => {
    const [A, B] = [open(), open()]
    assert.equal(await A.refresh(), undefined, "nobody has started it")
    const space = await A.create("personal")
    assert.deepEqual(await B.refresh(), space)
    assert.deepEqual(await B.list(""), ["teams.json"])
    assert.deepEqual(await B.list("conversations/"), [])
    const sent = files(["17 days", "Noted"])
    await A.publish(sent)
    await B.refresh()
    assert.deepEqual(await B.list("conversations/"), names(sent).sort())
    assert.deepEqual(await B.list(VERSIONS), [sent.at(-1)[0]])
    assert.deepEqual(await B.list(VERSIONS.slice(0, -4)), [sent.at(-1)[0]], "a prefix can end anywhere")
    assert.deepEqual(await B.list("conversations/2"), [])
    for (const [name, content] of sent) assert.ok(content.equals(await B.read(name)), name)
    assert.equal(await B.read(files(["Never sent"])[1][0]), undefined)
    assert.deepEqual(await versionsIn(B), ["17 days · Noted"])
  })

  check("is started once, even if two computers do it at the same time", async ({ open }) => {
    const all = await Promise.all(Array.from({ length: 6 }, (_, i) => open().create(i % 2 ? "personal" : "shared")))
    for (const each of all) assert.deepEqual(each, all[0])
    assert.deepEqual(await open().create("personal"), all[0])
    assert.deepEqual(await open().refresh(), all[0])
  })

  check("leaves as it is what is already there", async ({ open }) => {
    const A = open()
    await A.create("personal")
    const [first, later] = [files(["17 days"], { created: 1 }), files(["17 days"], { created: 2 })]
    const message = first.find(([name]) => name.includes("/messages/"))
    assert.equal(names(later).includes(message[0]), true, "the same message, with another date")
    await A.publish(first)
    const B = open()
    for (const again of [later, first]) {
      await A.publish(again)
      await B.refresh()
      assert.ok(message[1].equals(await B.read(message[0])))
    }
    assert.deepEqual(await versionsIn(B), ["17 days", "17 days"])
  })

  check("shows a version whole or not at all wherever it is cut, and trying again leaves one", async ({ open, cuts }) => {
    await open().create("personal")
    const points = await cuts(files(["17 days", "Noted"]))
    assert.ok(points.length > 1)
    for (const { name, destination, stopped } of points) {
      // The same messages in a conversation of its own, so that every try has the same steps.
      const conversation = randomUUID()
      const sent = files(["17 days", "Noted"], { conversation })
      const told = await Promise.race([destination.publish(sent).then(() => "published", (error) => `refused: ${error}`), stopped.then(() => "nothing")])
      assert.equal(told, "nothing", `${name}: a cut is not a success`)
      const other = open()
      await other.refresh()
      const seen = await versionsIn(other, conversation)
      assert.ok(seen.length === 0 || seen.join() === "17 days · Noted", `${name}: ${seen}`)
      const again = open()
      await again.refresh()
      await again.publish(sent)
      await again.publish(sent)
      await other.refresh()
      assert.deepEqual(await versionsIn(other, conversation), ["17 days · Noted"], name)
      assert.deepEqual(await other.list(`conversations/${conversation}/`), names(sent).sort(), `${name}: nothing else is listed`)
    }
  })

  check("keeps both if two computers publish at the same time", async ({ open }) => {
    await open().create("personal")
    const computers = Array.from({ length: 4 }, () => open())
    for (const each of computers) await each.refresh()
    await Promise.all(computers.map((each, i) => each.publish(files(["17 days", `Said in ${i}`], { created: i, device: `${i}` }))))
    for (const each of [open(), ...computers]) {
      await each.refresh()
      assert.deepEqual(await versionsIn(each), [0, 1, 2, 3].map((i) => `17 days · Said in ${i}`))
    }
  })

  for (const problem of ["offline", "denied", "failed"]) {
    check(`says "${problem}" apart from the rest, and does not take it for published or for empty`, async (place) => {
      const A = place.open()
      await A.create("personal")
      const sent = files(["17 days"])
      await A.publish(sent)
      const broken = await place[problem]()
      await assert.rejects(broken.refresh(), code(problem), "refresh")
      await assert.rejects(broken.publish(files(["21 days"])), code(problem), "publish")
      await assert.rejects(broken.create("personal"), code(problem), "create")
    })
  }

  check("says \"altered\" if it is not the space it was, and publishes nothing there", async ({ open, alter }) => {
    const A = open()
    await A.create("personal")
    await A.publish(files(["17 days"]))
    await alter()
    await assert.rejects(A.refresh(), code("altered"))
    await assert.rejects(A.publish(files(["21 days"])), code("altered"))
  })

  check("publishes nothing where there is no space", async ({ open }) => {
    const sent = files(["17 days"])
    for (const work of [(each) => each.publish(sent), (each) => each.list(""), (each) => each.read(sent[0][0])]) await assert.rejects(work(open()), code("offline"))
    assert.equal(await open().refresh(), undefined)
  })

  check("takes no name that is not of the format, nor a version that is not the last", async ({ open }) => {
    const A = open()
    await A.create("personal")
    const sent = files(["17 days"])
    for (const name of ["../outside.json", "conversations/../../outside", "/etc/hosts", ".git/config", ""]) {
      await assert.rejects(A.read(name), code("failed"), name)
      await assert.rejects(A.publish([[name, Buffer.from("x")], sent.at(-1)]), code("failed"), name)
    }
    for (const wrong of [[], sent.slice(0, -1), sent.toReversed(), [["teams.json", Buffer.from("x")], sent.at(-1)]]) await assert.rejects(A.publish(wrong), code("failed"))
    const B = open()
    await B.refresh()
    assert.deepEqual(await B.list(""), ["teams.json"])
  })
}
