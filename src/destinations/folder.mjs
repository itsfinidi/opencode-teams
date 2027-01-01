// A space in a folder: of this computer, of a NAS or of anything that shows its files as a folder.
//
// Any destination has the same functions, and `tests/destinations.mjs` says what they must do. Their
// errors have a `code`: "offline" if the space cannot be reached, "denied" if there is no permission,
// "altered" if it is not the space it was, "unsupported" if it is of a newer Teams and "failed" for the
// rest. None of them means that something was stored.
import { randomUUID } from "node:crypto"
import * as promises from "node:fs/promises"
import { dirname, join } from "node:path"
import { isName, newSpace, readSpace, SPACE_FILE } from "../versions.mjs"

const CODES = {
  ...Object.fromEntries(["ENOENT", "ENOTDIR", "EHOSTDOWN", "EHOSTUNREACH", "ENETDOWN", "ENETUNREACH", "ENOTCONN", "ESTALE", "ETIMEDOUT"].map((each) => [each, "offline"])),
  ...Object.fromEntries(["EACCES", "EPERM", "EROFS"].map((each) => [each, "denied"])),
}
const OURS = new Set(["offline", "denied", "altered", "unsupported", "failed"])
const problem = (code, message, cause) => Object.assign(new Error(message, { cause }), { code })
/** Files written at the same time. */
const TOGETHER = 16

/** `fs` is for the tests: the functions of `node:fs/promises`. */
export function folder(root, { fs = promises } = {}) {
  const pathOf = (name) => join(root, ...name.split("/"))

  /** Does `work` and says what went wrong with one of our codes. */
  async function told(work) {
    try {
      return await work()
    } catch (error) {
      throw OURS.has(error?.code) ? error : problem(CODES[error?.code] ?? "failed", `The folder ${root} could not be used: ${error?.message ?? error}`, error)
    }
  }

  /** What `work` returns, or nothing if what it looks for is not there. */
  const ifThere = (work) => work.catch((error) => {
    if (error.code !== "ENOENT") throw error
  })

  /** What the space is, or nothing if the folder is there and is not one. */
  async function space() {
    const content = await ifThere(fs.readFile(pathOf(SPACE_FILE)))
    if (content) return readSpace(content)
    await fs.readdir(root)
  }

  /**
   * A network folder that is not mounted is often there, and empty: without this, what is stored
   * would stay on this disk, and what is read would seem to be missing.
   */
  async function needSpace() {
    if (!(await space())) throw problem("offline", `There is no space in ${root}. If it is a network folder, it may not be connected`)
  }

  /** Writes a file with another name first, so that nobody sees half of it. `place` gives it its own. */
  async function write(name, content, place) {
    const path = pathOf(name)
    const part = `${path}.${randomUUID()}.part`
    try {
      await fs.writeFile(part, content, { flag: "wx", flush: true })
      await place(part, path)
    } finally {
      await fs.rm(part, { force: true }).catch(() => {})
    }
  }

  /** Makes the folders of a name. Never the root: if it is gone, it must not appear on this disk. */
  async function makeFolders(name, made) {
    const parts = name.split("/").slice(0, -1)
    for (let i = 1; i <= parts.length; i++) {
      const each = parts.slice(0, i).join("/")
      if (made.has(each)) continue
      await fs.mkdir(pathOf(each)).catch((error) => {
        if (error.code !== "EEXIST") throw error
      })
      made.add(each)
    }
  }

  const isThere = async (path) => Boolean(await ifThere(fs.stat(path)))

  async function put(name, content) {
    if (await isThere(pathOf(name))) return
    await write(name, content, (part, path) => fs.rename(part, path).catch(async (error) => {
      // Another computer put it there first. It says the same: its name is the hash of what it says.
      if (!(await isThere(path))) throw error
    }))
  }

  return {
    /** What the space is now, or nothing if nobody has started it. */
    refresh: () => told(space),

    /** Starts a space of this kind, unless there is one already. Returns the one there is. */
    create: (kind) => told(async () => {
      const there = await space()
      if (there) return there
      const content = newSpace(kind)
      // Unlike a rename, neither of the two takes the place of a file that another computer has just put there.
      await write(SPACE_FILE, content, (part, path) => fs.link(part, path)
        .catch((error) => error.code === "EEXIST" || fs.writeFile(path, content, { flag: "wx", flush: true })) // Not every network folder has links.
        .catch((error) => {
          if (error.code !== "EEXIST") throw error
        }))
      return space()
    }),

    /** The names of what is stored that start with `prefix`, in order. */
    list: (prefix) => told(async () => {
      await needSpace()
      const found = []
      const walk = async (at) => {
        for (const entry of (await ifThere(fs.readdir(at ? pathOf(at) : root, { withFileTypes: true }))) ?? []) {
          const name = `${at}${at && "/"}${entry.name}`
          if (entry.isDirectory()) {
            if (`${name}/`.startsWith(prefix) || prefix.startsWith(`${name}/`)) await walk(name)
          } else if (name.startsWith(prefix) && isName(name)) found.push(name)
        }
      }
      await walk("")
      return found.sort()
    }),

    /** The content of a file, or nothing if it is not there. */
    read: (name) => told(async () => {
      if (!isName(name)) throw problem("failed", "That is not the name of something stored")
      const content = await ifThere(fs.readFile(pathOf(name)))
      if (!content) await needSpace()
      return content
    }),

    /**
     * Stores what `pack` gives, with the version at the end: until it is there, nobody looks for the
     * rest. What is already there stays as it is. When it returns, all of it is on the disk.
     */
    publish: (files) => told(async () => {
      const isVersion = ([name]) => name.includes("/versions/")
      if (!files.every(([name]) => isName(name) && name !== SPACE_FILE) || files.findIndex(isVersion) !== files.length - 1 || !files.length) throw problem("failed", "That is not a version with its messages")
      await needSpace()
      const made = new Set()
      for (const [name] of files) await makeFolders(name, made)
      const messages = files.slice(0, -1)
      for (let from = 0; from < messages.length; from += TOGETHER) {
        const results = await Promise.allSettled(messages.slice(from, from + TOGETHER).map(([name, content]) => put(name, content)))
        const wrong = results.find((each) => each.status === "rejected")
        if (wrong) throw wrong.reason
      }
      await put(...files.at(-1))
    }),
  }
}
