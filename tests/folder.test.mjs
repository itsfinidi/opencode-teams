// A folder as a destination, with real files in a temporary one.
import assert from "node:assert/strict"
import * as promises from "node:fs/promises"
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import { folder } from "../src/destinations/folder.mjs"
import { newSpace } from "../src/versions.mjs"
import { battery, code, files, versionsIn } from "./destinations.mjs"

const CHANGES = ["mkdir", "writeFile", "rename", "link", "rm"]
const never = new Promise(() => {})
const broken = (error) => Object.fromEntries(Object.entries(promises).filter(([, value]) => typeof value === "function").map(([name]) => [name, async () => { throw Object.assign(new Error(error), { code: error }) }]))

/** The functions of the disk, that stop for good before change number `at`. If that one writes a file, it leaves half of it. */
function until(at, seen = [], stop = () => {}) {
  const disk = { ...promises }
  for (const name of CHANGES) {
    disk[name] = async (...rest) => {
      const number = seen.push(name) - 1
      if (number === at && name === "writeFile") await promises.writeFile(rest[0], rest[1].subarray(0, rest[1].length / 2))
      if (number === at) stop()
      if (number >= at) return never
      return promises[name](...rest)
    }
  }
  return disk
}

function setup(t) {
  const root = mkdtempSync(join(tmpdir(), "teams-folder-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const open = (fs) => folder(root, { fs })
  return {
    root, open: () => open(),
    async cuts(example) {
      const seen = []
      await open(until(Infinity, seen)).publish(example)
      return seen.map((name, i) => {
        const { promise: stopped, resolve } = Promise.withResolvers()
        return { name: `before change ${i}, ${name}`, destination: open(until(i, [], resolve)), stopped }
      })
    },
    offline: () => folder(join(root, "not-there")),
    denied: () => open(broken("EACCES")),
    failed: () => open(broken("EIO")),
    alter: () => writeFileSync(join(root, "teams.json"), "{"),
  }
}

battery("folder", setup)

test("folder: an empty one, as a network folder that is not mounted leaves, is not a space", async (t) => {
  const { root, open } = setup(t)
  const A = open()
  await A.create("personal")
  const sent = files(["17 days"])
  await A.publish(sent)
  rmSync(root, { recursive: true })
  mkdirSync(root)
  await assert.rejects(A.publish(files(["21 days"])), code("offline"))
  await assert.rejects(A.list(""), code("offline"))
  await assert.rejects(A.read(sent[0][0]), code("offline"), "it is not that the message is missing")
  assert.deepEqual(readdirSync(root), [])
})

test("folder: one that goes away in the middle is not made again on this disk", async (t) => {
  for (const moment of [0, 1, 2]) {
    const { root, open } = setup(t)
    await open().create("personal")
    let changes = 0
    const mkdir = async (...rest) => {
      if (changes++ === moment) rmSync(root, { recursive: true })
      return promises.mkdir(...rest)
    }
    await assert.rejects(folder(root, { fs: { ...promises, mkdir } }).publish(files(["17 days"])), code("offline"))
    assert.equal(existsSync(root), false)
  }
})

test("folder: a space that another computer starts while this one does is the one that stays", async (t) => {
  const { root, open } = setup(t)
  let theirs
  const writeFile = async (...rest) => {
    theirs ??= await open().create("shared")
    return promises.writeFile(...rest)
  }
  const mine = await folder(root, { fs: { ...promises, writeFile } }).create("personal")
  assert.equal(theirs.kind, "shared")
  assert.deepEqual([mine, await open().refresh()], [theirs, theirs])
})

test("folder: one that lets nobody write says so, whatever the system calls it", async (t) => {
  const { root, open } = setup(t)
  await open().create("personal")
  for (const error of ["EACCES", "EPERM", "EROFS"]) {
    const mkdir = async () => { throw Object.assign(new Error(error), { code: error }) }
    await assert.rejects(folder(root, { fs: { ...promises, mkdir } }).publish(files(["17 days"])), code("denied"), error)
  }
})

test("folder: a space of a newer Teams is neither read nor written", async (t) => {
  const { root, open } = setup(t)
  writeFileSync(join(root, "teams.json"), JSON.stringify({ ...JSON.parse(newSpace("personal")), format: 2 }))
  for (const work of [(A) => A.refresh(), (A) => A.create("personal"), (A) => A.publish(files(["17 days"]))]) await assert.rejects(work(open()), code("unsupported"))
  assert.deepEqual(readdirSync(root), ["teams.json"])
})

test("folder: it can be started where there are no hard links", async (t) => {
  const { root } = setup(t)
  const link = async () => { throw Object.assign(new Error("no links"), { code: "ENOTSUP" }) }
  const open = () => folder(root, { fs: { ...promises, link } })
  const space = await open().create("shared")
  assert.equal(space.kind, "shared")
  assert.deepEqual(await open().create("personal"), space)
  assert.deepEqual(readdirSync(root), ["teams.json"])
})

test("folder: a file that another computer puts there first counts as published", async (t) => {
  const { root, open } = setup(t)
  await open().create("personal")
  // Windows does not let a file be replaced while somebody reads it.
  const rename = async (from, to) => {
    await promises.copyFile(from, to)
    throw Object.assign(new Error("in use"), { code: "EPERM" })
  }
  await folder(root, { fs: { ...promises, rename } }).publish(files(["17 days"]))
  assert.deepEqual(await versionsIn(open()), ["17 days"])
  assert.deepEqual(readdirSync(root, { recursive: true }).filter((name) => name.endsWith(".part")), [])
})

test("folder: if a message cannot be written, neither is the version, and nothing is left halfway", async (t) => {
  const { root, open } = setup(t)
  await open().create("personal")
  const rename = async (from, to) => {
    if (to.includes("messages")) throw Object.assign(new Error("full"), { code: "ENOSPC" })
    return promises.rename(from, to)
  }
  await assert.rejects(folder(root, { fs: { ...promises, rename } }).publish(files(["17 days"])), code("failed"))
  assert.deepEqual(await versionsIn(open()), [])
  assert.deepEqual(readdirSync(root, { recursive: true }).filter((name) => name.endsWith(".part")), [])
})

test("folder: other files in it are not listed", async (t) => {
  const { root, open } = setup(t)
  await open().create("personal")
  await open().publish(files(["17 days"]))
  writeFileSync(join(root, ".DS_Store"), "")
  writeFileSync(join(root, "conversations", "notes.txt"), "")
  mkdirSync(join(root, "conversations", "teams.json"))
  assert.deepEqual((await open().list("")).length, 4)
})
