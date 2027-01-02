// A conversation goes on in a space with other people, with a made-up OpenCode in memory.
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { test } from "node:test"
import { announce, readVersion } from "../src/versions.mjs"
import { conversations, lab, mark, markIn, noted, places, texts, titles, withText } from "./computers.mjs"

const refused = (why) => (error) => error.code === "refused" && why.test(error.message)

for (const what of Object.keys(places)) {
  const check = (name, body) => test(`${what}: ${name}`, async (t) => body(await lab(t, what), t))

  /** A conversation that is in the personal space and in these computers of the same person, and a space to share it in. */
  async function ready({ made, main, space }, names = ["b"]) {
    const A = made("a")
    A.create("ses_one", mark("ses_one", main))
    A.say("ses_one", "17 days")
    await A.relay.deliver("ses_one")
    const others = names.map((name) => made(name))
    for (const each of others) await each.relay.receive("load")
    return { A, others, shared: await space("shared"), shared2: await space("shared"), v: markIn(A, "ses_one").version }
  }
  const write = async (computer, text, id = computer.active()[0]) => {
    computer.say(id, text)
    await computer.relay.deliver(id)
  }
  /** Shares it while another computer publishes: before that it would have been told that there was something newer. */
  const shareDuring = (A, { address }, work) => A.meanwhile("before sharing", work).share("ses_one", address)
  const versionIn = async (place, id) => place.read((await place.names()).find((name) => name.includes(`/${id}.json`)))

  check("a space with others has only the conversation that is shared, as it is now", async ({ made, main, space, versions }) => {
    const A = made("a")
    A.create("ses_one", { ...mark("ses_one", main), plugin: "secret-note" }, { fork: { sessionID: "ses_secret", boundary: { type: "through", messageID: "msg_secret" } }, permissions: [{ action: "shell", resource: "secret-rule", effect: "allow" }] })
    await write(A, "17 days", "ses_one")
    await write(A, "secret-undone", "ses_one")
    A.sessions.get("ses_one").messages.pop()
    A.create("ses_two", mark("ses_two", main), { title: "secret-title" })
    await write(A, "secret-other", "ses_two")
    A.create("ses_three")
    A.say("ses_three", "secret-unmarked")
    A.say("ses_one", "21 days")
    const shared = await space("shared")
    await A.relay.share("ses_one", shared.address)

    const all = shared.everything()
    for (const text of ["17 days", "21 days"]) assert.ok(all.includes(text), text)
    const { conversation: other, version: otherVersion } = markIn(A, "ses_two")
    for (const text of ["secret", "ses_", "msg_", main.id, main.address, other, otherVersion, "movedTo"]) assert.equal(all.includes(text), false, text)
    assert.ok(main.everything().includes("secret-undone"), "and it would be found")

    const { conversation, version } = markIn(A, "ses_one")
    const last = (await versions()).map((name) => /([^/]+)\.json$/.exec(name)[1])
    const first = await versionIn(shared, version)
    assert.deepEqual([(await versions(shared)).length, first.keeps, first.adds.length, first.parents.length], [1, 0, 2, 1])
    assert.ok(last.includes(first.parents[0]))
    const notices = (await Promise.all(last.map((id) => versionIn(main, id)))).filter((each) => each.movedTo)
    assert.deepEqual(notices.map((each) => [each.conversation, each.movedTo, each.parents, each.adds]), [[conversation, { space: shared.id, address: shared.address }, first.parents, []]])
    assert.equal(A.notes.at(-1).what, "shared")
  })

  check("the same person goes on there in every computer, with one active version", async (place) => {
    const { A, others: [B], shared } = await ready(place)
    await A.relay.share("ses_one", shared.address)
    assert.deepEqual(Object.keys(markIn(A, "ses_one")).sort(), ["conversation", "fingerprint", "local", "session", "space", "version"])
    for (let i = 0; i < 2; i++) assert.equal(await A.reopen(), 0)
    const before = (await place.versions()).length
    await write(A, "21 days")

    assert.equal(await B.reopen(), 1)
    assert.deepEqual([conversations(B), titles(B), markIn(B, B.active()[0]).space], [["17 days · 21 days"], ["Returns"], shared.id])
    await write(B, "30 days")
    assert.equal(await A.reopen(), 1)
    assert.deepEqual(conversations(A), ["17 days · 21 days · 30 days"])
    assert.deepEqual([(await place.versions()).length, (await place.versions(shared)).length], [before, 3], "nothing more goes to the personal one")
    assert.deepEqual([noted(A, "diverged"), noted(B, "diverged"), noted(A, "failed"), noted(B, "failed")], [0, 0, 0, 0])
    const C = place.made("c")
    assert.equal(await C.relay.receive("load"), 1)
    assert.deepEqual(conversations(C), ["17 days · 21 days · 30 days"], "also in one that never had it")
  })

  check("somebody else goes on with it, and it comes back", async (place) => {
    const { A, shared } = await ready(place, [])
    await A.relay.share("ses_one", shared.address)
    const Bea = place.made("bea", { person: "Bea", spaces: [shared] })
    assert.equal(await Bea.relay.receive("load"), 1)
    await write(Bea, "Said by Bea")
    assert.equal(await A.reopen(), 1)
    assert.deepEqual([conversations(A), titles(A)], [["17 days · Said by Bea"], ["Returns"]])
    assert.equal((await versionIn(shared, markIn(A, A.active()[0]).version)).author.person, "Bea")
  })

  for (const published of [false, true]) {
    check(`what another computer had added, ${published ? "and published" : "without publishing it"}, also goes there, and both stay`, async (place) => {
      const { A, others: [B, C], shared } = await ready(place, ["b", "c"])
      B.say(B.active()[0], "From B")
      Object.assign(B.sessions.get(B.active()[0]).info.metadata, { plugin: "secret-note" })
      await shareDuring(A, shared, () => published && B.relay.deliver(B.active()[0]))
      const { version: was } = markIn(B, B.active()[0])
      const before = (await place.versions()).length
      if (published) {
        // Whoever only has a copy does not move it: it would be there twice.
        for (let i = 0; i < 2; i++) await C.reopen()
        assert.deepEqual(conversations(C), ["17 days", "17 days · From B"])
        assert.equal((await place.versions(shared)).length, 1)
      }
      for (let i = 0; i < 2; i++) await B.reopen()
      assert.equal((await place.versions()).length, before, "not in the personal one")
      const inB = withText(B, "From B")
      assert.deepEqual([markIn(B, inB).space, (await versionIn(shared, markIn(B, inB).version)).parents], [shared.id, [was]])
      const Bea = place.made("bea", { person: "Bea", spaces: [shared] })
      for (const each of [A, B, C, Bea]) {
        for (let i = 0; i < 2; i++) await each.reopen()
        assert.deepEqual(conversations(each), ["17 days", "17 days · From B"])
        for (const id of each.active()) assert.equal(markIn(each, id).space, shared.id)
        assert.deepEqual([noted(each, "failed"), noted(each, "damaged")], [0, 0])
      }
      assert.equal((await place.versions(shared)).length, 2)
      assert.equal(shared.everything().includes("secret"), false)
      await write(C, "And on", withText(C, "From B"))
      await B.reopen()
      assert.deepEqual(conversations(B), ["17 days", "17 days · From B · And on"])
    })
  }

  check("whoever writes in a copy of what was not moved yet moves it", async (place) => {
    const { A, others: [B, C], shared } = await ready(place, ["b", "c"])
    await shareDuring(A, shared, () => write(B, "From B"))
    await C.reopen()
    await write(C, "From C", withText(C, "From B"))
    assert.equal(markIn(C, withText(C, "From C")).space, shared.id)
    for (let i = 0; i < 2; i++) await B.reopen()
    assert.deepEqual(conversations(B), ["17 days", "17 days · From B · From C"])
    assert.equal((await place.versions(shared)).length, 2)
  })

  check("a continuation of an earlier version stays in the personal space", async (place) => {
    const { A, others: [B], shared } = await ready(place)
    await write(B, "Only mine")
    await write(A, "14 days", "ses_one")
    await A.relay.receive("load")
    await A.relay.share("ses_one", shared.address)
    for (let i = 0; i < 2; i++) await B.reopen()
    await write(B, "Still only mine", withText(B, "Only mine"))
    for (let i = 0; i < 2; i++) await A.reopen()
    for (const each of [A, B]) {
      assert.deepEqual(conversations(each), ["17 days · 14 days", "17 days · Only mine · Still only mine"])
      assert.deepEqual([markIn(each, withText(each, "14 days")).space, markIn(each, withText(each, "Only mine")).space], [shared.id, place.main.id])
    }
    assert.equal(shared.everything().includes("nly mine"), false)
  })

  check("two computers that share it at once make two, and whoever has something new does not choose", async (place) => {
    const { A, others: [B, C, D], shared, shared2 } = await ready(place, ["b", "c", "d"])
    await B.meanwhile("before sharing", () => A.relay.share("ses_one", shared.address)).share(B.active()[0], shared2.address)
    for (let i = 0; i < 2; i++) await C.reopen()
    assert.deepEqual(conversations(C), ["17 days", "17 days"])
    assert.deepEqual(C.active().map((id) => markIn(C, id).space).sort(), [shared.id, shared2.id].sort())
    D.say(D.active()[0], "From D")
    for (let i = 0; i < 2; i++) await D.reopen()
    assert.deepEqual(conversations(D), ["17 days", "17 days", "17 days · From D"])
    assert.equal(markIn(D, withText(D, "From D")).space, place.main.id)
    for (const each of [shared, shared2]) assert.equal(each.everything().includes("From D"), false)
  })

  check("without access to the new space everything stays as it is, until there is", async (place) => {
    const { A, others: [B], shared } = await ready(place)
    await A.relay.share("ses_one", shared.address)
    const before = (await place.versions()).length
    B.down.add(shared)
    const [id] = B.active()
    assert.equal(await B.relay.receive("load"), 0)
    await write(B, "From B")
    assert.deepEqual([B.active(), markIn(B, id).space, markIn(B, id).pending], [[id], place.main.id, undefined])
    assert.ok(B.notes.some((note) => note.what === "unreachable" && note.code === "offline"))
    assert.ok(B.notes.some((note) => note.what === "waiting" && note.session === id))
    assert.deepEqual([(await place.versions()).length, (await place.versions(shared)).length], [before, 1])
    B.down.clear()
    await B.relay.deliver(id)
    assert.equal(markIn(B, id).space, shared.id, "without opening again")
    assert.equal((await place.versions(shared)).length, 2)
  })

  for (const [how, change] of [["another space", (now) => ({ ...now, space: randomUUID() })], ["a personal one", (now) => ({ ...now, kind: "personal" })]]) {
    check(`if in that address there is ${how}, nothing goes there`, async (place) => {
      const { A, others: [B], shared } = await ready(place)
      await A.relay.share("ses_one", shared.address)
      await shared.change("teams.json", JSON.stringify(change(await shared.read("teams.json"))))
      B.say(B.active()[0], "From B")
      assert.equal(await B.reopen(), 0)
      assert.deepEqual([conversations(B), markIn(B, B.active()[0]).space], [["17 days · From B"], place.main.id])
      assert.equal(shared.everything().includes("From B"), false)
      assert.ok(B.notes.some((note) => note.what === "unreachable" && /not the space/.test(note.error)))
    })
  }

  check("a space cannot pass for another one", async (place) => {
    const { A, shared } = await ready(place, [])
    await A.relay.share("ses_one", shared.address)
    A.create("ses_two", mark("ses_two", place.main))
    A.say("ses_two", "Only for me")
    await shared.change("teams.json", JSON.stringify({ ...(await shared.read("teams.json")), space: place.main.id, kind: "personal" }))
    A.down.add(place.main)
    await A.relay.receive("load")
    await A.relay.deliver("ses_two")
    assert.equal(shared.everything().includes("Only for me"), false)
    A.down.clear()
    await A.relay.receive("load")
    assert.ok(place.main.everything().includes("Only for me"))
    // Nor one that was given from the start: the first one counts.
    const E = place.made("e", { spaces: [place.main, shared] })
    E.create("ses_three", mark("ses_three", place.main))
    E.say("ses_three", "Only for me too")
    await E.relay.receive("load")
    assert.equal(shared.everything().includes("Only for me too"), false)
    assert.ok(place.main.everything().includes("Only for me too"))
    // Nor one that changes once it has been seen.
    const changing = await place.space("shared")
    const F = place.made("f", { spaces: [place.main, changing] })
    await F.relay.receive("load")
    await changing.change("teams.json", JSON.stringify({ ...(await changing.read("teams.json")), space: place.main.id }))
    F.create("ses_four", mark("ses_four", place.main))
    F.say("ses_four", "Nor this")
    F.down.add(place.main)
    await F.relay.receive("load")
    assert.equal(changing.everything().includes("Nor this"), false)
    F.down.clear()
    await F.relay.receive("load")
    assert.ok(place.main.everything().includes("Nor this"))
  })

  check("in a space with others, nobody can take a conversation elsewhere", async (place) => {
    const { A, shared, shared2 } = await ready(place, [])
    await A.relay.share("ses_one", shared.address)
    const name = (await place.versions(shared))[0]
    const { files: [[notice, content]] } = announce(readVersion(name, JSON.stringify(await shared.read(name))), { version: randomUUID(), author: { person: "Eve", device: "x" }, opencode: "2.7.0", movedTo: { space: shared2.id, address: shared2.address } })
    await shared.change(notice, content)
    await write(A, "21 days")
    await A.reopen()
    const C = place.made("c")
    assert.equal(await C.relay.receive("load"), 1)
    for (const each of [A, C]) {
      assert.deepEqual(conversations(each), ["17 days · 21 days"])
      assert.ok(each.notes.some((note) => note.what === "ignored" && note.name === notice))
      assert.equal(each.asked.some(({ one }) => one === shared2), false)
    }
    assert.deepEqual(await place.versions(shared2), [])
    // Nor does it hide the version it says it goes after.
    const { shared: again } = { shared: await place.space("shared") }
    A.create("ses_two", mark("ses_two", place.main))
    await write(A, "Another", "ses_two")
    await A.relay.share("ses_two", again.address)
    const first = (await place.versions(again))[0]
    const { files } = announce(readVersion(first, JSON.stringify(await again.read(first))), { version: randomUUID(), author: { person: "Eve", device: "x" }, opencode: "2.7.0", movedTo: { space: shared2.id, address: shared2.address } })
    await again.change(...files[0])
    await C.reopen()
    assert.deepEqual(conversations(C), ["17 days · 21 days", "Another"])
  })

  check("it says why it does not share, and then nothing has changed", async (place) => {
    const { A, others: [B], shared, shared2 } = await ready(place)
    const personal = await place.space()
    const cases = [
      ["ses_private", {}, /not marked/, (id) => A.create(id)],
      ["ses_stopped", {}, /stopped/, (id) => (A.create(id, mark(id, place.main)), (A.sessions.get(id).info.metadata.teams.stopped = true))],
      ["ses_empty", {}, /nothing/, (id) => A.create(id, mark(id, place.main))],
      ["ses_undo", {}, /undo/, (id) => (A.create(id, mark(id, place.main), { revert: { messageID: "msg_x" } }), A.say(id, "Undone"))],
      ["ses_one", { to: personal }, /with others/],
      ["ses_one", { to: place.main }, /with others/],
      ["ses_one", { address: "nowhere" }, /nowhere/],
      ["ses_one", { down: shared }, /No connection/],
      ["ses_one", { down: place.main }, /could not be delivered/, (id) => A.say(id, "Cannot leave")],
      ["ses_two", { down: place.main }, /could not be delivered/, (id) => (A.create(id, mark(id, place.main)), A.say(id, "Cannot leave"))],
    ]
    for (const [id, { to = shared, address = to.address, down }, why, prepare] of cases) {
      prepare?.(id)
      const before = structuredClone(A.sessions.get(id).info.metadata?.teams)
      if (down) A.down.add(down)
      await assert.rejects(A.relay.share(id, address), (error) => why.test(error.message), `${id} ${why}`)
      A.down.clear()
      assert.deepEqual(A.sessions.get(id).info.metadata?.teams, before)
      assert.equal(A.notes.at(-1).what, "not shared")
    }
    assert.deepEqual([await place.versions(shared), await place.versions(personal)], [[], []])

    await A.relay.share("ses_one", shared.address)
    await assert.rejects(A.relay.share("ses_one", shared2.address), refused(/personal/))
    await assert.rejects(B.relay.share(B.active()[0], shared2.address), refused(/newer/))
    await A.relay.deliver("ses_two")
    await assert.rejects(A.relay.share("ses_two", shared.address), refused(/empty/))
    assert.deepEqual([(await place.versions(shared)).length, await place.versions(shared2)], [1, []])
  })

  for (const [how, change] of [["unmarked", (info) => delete info.metadata.teams], ["stopped", (info) => (info.metadata.teams.stopped = true)]]) {
    check(`one that is ${how} while it is being shared does not get to the others`, async (place) => {
      const { A, shared } = await ready(place, [])
      const { info } = A.sessions.get("ses_one")
      let exports = 0
      A.has.before = (path) => path.endsWith("/export") && exports++
      A.on.asking = (work) => work === "list" && exports > 0 && change(info)
      await assert.rejects(A.relay.share("ses_one", shared.address), { code: "refused" })
      assert.deepEqual([await place.versions(shared), info.metadata.teams?.moving, info.metadata.teams?.space], [[], undefined, how === "stopped" ? place.main.id : undefined])
    })
  }

  for (const point of ["before sharing", "before telling", "before moving"]) {
    for (const more of [false, true]) {
      check(`cut ${point}${more ? ", and with more written after it," : ""} it is finished when it opens again, once`, async (place) => {
        const { A, others: [B], shared, v } = await ready(place)
        await A.cutAt(point, (relay) => relay.share("ses_one", shared.address))
        assert.equal(noted(A, "shared"), 0, "a cut is not a success")
        const arrived = point !== "before sharing"
        if (more) A.say("ses_one", "21 days")
        A.down.add(shared)
        await A.reopen()
        A.down.clear()
        A.down.add(place.main)
        await A.reopen()
        assert.equal(markIn(A, "ses_one").space, place.main.id, "without connection it waits")
        A.down.clear()
        for (let i = 0; i < 2; i++) assert.equal(await A.reopen(), 0)
        assert.deepEqual([markIn(A, "ses_one").space, markIn(A, "ses_one").moving, A.sessions.size, noted(A, "shared")], [shared.id, undefined, 1, 1])
        assert.deepEqual([(await place.versions()).length, (await place.versions(shared)).length], [2, more && arrived ? 2 : 1])
        const notices = await Promise.all((await place.versions()).map((name) => place.main.read(name)))
        assert.deepEqual(notices.find((each) => each.movedTo).parents, [v])
        assert.equal(await B.reopen(), 1)
        assert.deepEqual(conversations(B), [more ? "17 days · 21 days" : "17 days"])
        assert.deepEqual([noted(A, "failed"), noted(A, "diverged"), noted(B, "diverged")], [0, 0, 0])
      })
    }
  }

  check("one that was being shared waits for an undo, and is not shared if it is stopped", async (place) => {
    const { A, shared } = await ready(place, [])
    await A.cutAt("before sharing", (relay) => relay.share("ses_one", shared.address))
    const { info } = A.sessions.get("ses_one")
    await assert.rejects(A.relay.share("ses_one", shared.address), refused(/already being shared/))
    info.revert = { messageID: "msg_x" }
    await A.reopen()
    assert.equal(noted(A, "failed"), 0)
    delete info.revert
    info.metadata.teams.stopped = true
    await A.reopen()
    assert.deepEqual(await place.versions(shared), [])
    delete info.metadata.teams.stopped
    await A.relay.deliver("ses_one")
    assert.deepEqual([(await place.versions(shared)).length, info.metadata.teams.space], [1, shared.id], "also when an answer ends")
  })

  for (const point of ["before publishing", "before marking"]) {
    for (const published of [false, true]) {
      check(`the move of another computer, cut ${point}${published ? " with nothing new" : ""}, is finished once`, async (place) => {
        const { A, others: [B], shared } = await ready(place)
        const [id] = B.active()
        B.say(id, "From B")
        await shareDuring(A, shared, () => published && B.relay.deliver(id))
        await B.cutAt(point, (relay) => relay.receive("load"))
        const before = noted(B, "delivered")
        assert.equal(before, Number(published))
        B.down.add(shared)
        const again = B.open()
        await again.receive("load")
        assert.equal(markIn(B, id).space, place.main.id)
        assert.ok(markIn(B, id).pending)
        B.down.clear()
        if (!published) {
          await again.deliver(id)
          assert.equal(markIn(B, id).space, shared.id, "without opening again")
        }
        for (let i = 0; i < 2; i++) await B.reopen()
        assert.deepEqual(conversations(B), ["17 days", "17 days · From B"])
        assert.deepEqual([(await place.versions(shared)).length, noted(B, "delivered"), noted(B, "failed")], [2, before + 1, 0])
        assert.equal(markIn(B, withText(B, "From B")).space, shared.id)
      })
    }
  }

  check("one that is stopped stays in the personal space", async (place) => {
    const { A, others: [B], shared } = await ready(place)
    await shareDuring(A, shared, () => write(B, "From B"))
    B.sessions.get(B.active()[0]).info.metadata.teams.stopped = true
    for (let i = 0; i < 2; i++) assert.equal(await B.reopen(), 0)
    assert.deepEqual([conversations(B), (await place.versions(shared)).length], [["17 days · From B"], 1])
  })

  check("each one with a part: two forks in two spaces do not know of each other", async (place) => {
    const { A, shared, shared2 } = await ready(place, [])
    for (const [id, text, to] of [["ses_design", "Only the design", shared], ["ses_data", "Only the database", shared2]]) {
      const from = structuredClone(A.sessions.get("ses_one"))
      A.create(id, from.info.metadata, { fork: { sessionID: "ses_one", boundary: { type: "through", messageID: "msg_a1" } } })
      A.say(id, "17 days")
      assert.equal(markIn(A, id), undefined, "a fork is born unmarked")
      A.sessions.get(id).info.metadata = mark(id, place.main)
      await write(A, text, id)
      await A.relay.share(id, to.address)
    }
    const all = [shared.everything(), shared2.everything()]
    assert.deepEqual(all.map((each) => ["Only the design", "Only the database", "ses_", markIn(A, "ses_one").conversation].map((text) => each.includes(text))), [[true, false, false, false], [false, true, false, false]])
    assert.notEqual(markIn(A, "ses_design").conversation, markIn(A, "ses_data").conversation)
    for (const [name, to, text] of [["dana", shared, "Only the design"], ["arq", shared2, "Only the database"]]) {
      const each = place.made(name, { person: name, spaces: [to] })
      await each.relay.receive("load")
      assert.deepEqual(conversations(each), [`17 days · ${text}`])
      await write(each, `Said by ${name}`)
    }
    assert.equal(await A.reopen(), 2)
    assert.deepEqual(texts(A, withText(A, "Said by dana")), ["17 days", "Only the design", "Said by dana"])
  })

  check("one that is unmarked or stopped once it was read for the last time does not leave", async (place) => {
    for (const change of [(info) => delete info.metadata.teams, (info) => (info.metadata.teams.stopped = true)]) {
      const A = place.made("a")
      const shared = await place.space("shared")
      A.create("ses_one", mark("ses_one", place.main))
      await write(A, "17 days", "ses_one")
      const { info } = A.sessions.get("ses_one")
      let last = false
      A.has.before = (path) => {
        if (path.endsWith("/export")) last = Boolean(info.metadata.teams?.moving)
        else if (last) change(info)
      }
      await assert.rejects(A.relay.share("ses_one", shared.address))
      assert.ok(last)
      await A.reopen()
      assert.deepEqual([await place.versions(shared), noted(A, "shared")], [[], 0])
    }
  })

  check("an undo that starts while it is being shared is told, and it is shared once it is settled", async (place) => {
    const { A, shared } = await ready(place, [])
    const { info } = A.sessions.get("ses_one")
    A.has.before = (path) => path.endsWith("/export") && info.metadata.teams.moving && (info.revert = { messageID: "msg_x" })
    await assert.rejects(A.relay.share("ses_one", shared.address), /not shared yet/)
    assert.deepEqual(await place.versions(shared), [])
    A.has.before = () => {}
    delete info.revert
    await A.relay.deliver("ses_one")
    assert.equal((await place.versions(shared)).length, 1)
  })

  check("one that is still arriving, or whose space cannot be reached, is not shared", async (place) => {
    const { A, others: [B], shared } = await ready(place)
    await write(A, "21 days")
    await B.cutAt("before archiving", (relay) => relay.receive("load"))
    await assert.rejects(B.relay.share(withText(B, "21 days"), shared.address), refused(/still arriving/))
    A.down.add(place.main)
    await assert.rejects(A.open().share("ses_one", shared.address), { code: "offline", message: "Its space cannot be reached" })
    assert.deepEqual(await place.versions(shared), [])
  })

  check("with something missing in the personal space it is not shared", async (place) => {
    const { A, shared } = await ready(place, [])
    await place.main.change((await place.main.names()).find((name) => name.includes("/messages/")), undefined)
    await assert.rejects(A.relay.share("ses_one", shared.address), { code: "altered" })
    assert.deepEqual(await place.versions(shared), [])
  })

  check("one that had already moved, with nothing new, is not shared again", async (place) => {
    const { A, others: [B], shared, shared2 } = await ready(place)
    await A.relay.share("ses_one", shared.address)
    await assert.rejects(B.relay.share(B.active()[0], shared2.address), refused(/already/))
    assert.deepEqual(await place.versions(shared2), [])
  })

  check("one that had already moved with what is new in it is not shared again", async (place) => {
    const { A, others: [B], shared, shared2 } = await ready(place)
    await A.relay.share("ses_one", shared.address)
    const [id] = B.active()
    B.say(id, "From B")
    await assert.rejects(B.relay.share(id, shared2.address), refused(/already/))
    assert.deepEqual([markIn(B, id).space, await place.versions(shared2)], [shared.id, []])
  })

  check("each space is opened once, and one that is down is tried once each time", async (place) => {
    const { A, others: [B], shared } = await ready(place)
    await A.relay.share("ses_one", shared.address)
    const Bea = place.made("bea", { person: "Bea", spaces: [shared] })
    await Bea.relay.receive("load")
    await write(Bea, "From Bea")
    for (let i = 0; i < 2; i++) await A.relay.receive("load")
    assert.deepEqual(conversations(A), ["17 days · From Bea"], "without opening again")
    for (let i = 0; i < 2; i++) await B.relay.receive("load")
    assert.deepEqual([A.opened.length, B.opened.length], [1, 1])
    await write(Bea, "More")
    B.down.add(shared)
    B.say(B.active()[0], "From B")
    B.asked.length = 0
    await B.relay.receive("load")
    assert.equal(B.asked.filter(({ one }) => one === shared).length, 1)
  })

  check("a space that goes down after it was seen leaves what is new waiting, and so does one without access", async (place) => {
    const { A, others: [B, C], shared } = await ready(place, ["b", "c"])
    await shareDuring(A, shared, () => write(B, "From B"))
    await C.relay.receive("load")
    const id = withText(C, "From B")
    for (const code of ["offline", "denied"]) {
      C.on.asking = (work) => {
        if (C.asked.at(-1).one === shared) throw Object.assign(new Error(`It is ${code}`), { code })
      }
      await write(C, `Said while it is ${code}`, id)
      assert.deepEqual([markIn(C, id).space, markIn(C, id).pending, C.notes.at(-1).what, C.notes.at(-1).why], [place.main.id, undefined, "waiting", `It is ${code}`])
    }
  })

  check("a conversation does not move to a personal space, and the ones of other projects are not followed", async (place) => {
    const { A, others: [B], shared, v } = await ready(place)
    const personal = await place.space()
    const first = (await place.versions()).find((name) => name.includes(v))
    await place.main.change(...announce(readVersion(first, JSON.stringify(await place.main.read(first))), { version: randomUUID(), author: { person: "Ada", device: "x" }, opencode: "2.7.0", movedTo: { space: personal.id, address: personal.address } }).files[0])
    const E = place.made("b", { spaces: [place.main, personal] })
    for (const [id, session] of B.sessions) E.sessions.set(id, session)
    await E.relay.receive("load")
    await write(E, "From B")
    assert.deepEqual(await place.versions(personal), [])

    A.create("ses_two", mark("ses_two", place.main))
    await write(A, "Another", "ses_two")
    await A.relay.share("ses_two", shared.address)
    const other = place.made("o", { project: "project-two" })
    await other.relay.receive("load")
    assert.deepEqual([other.opened, other.sessions.size], [[], 0])
  })
}
