// What every destination shares. Any of them has the same functions, and `tests/destinations.mjs` says
// what they must do:
//
//   refresh()        looks at what there is now. Returns what the space is, or nothing if nobody has started it
//   create(kind)     starts a space, unless there is one already. Returns the one there is
//   list(prefix)     the names of what is stored that start like that, in order
//   read(name)       the content of a file, or nothing if it is not there
//   publish(files)   stores what `pack` gives. When it returns, it is stored
//
// Their errors have a `code`: "offline" if the space cannot be reached, "denied" if there is no
// permission, "altered" if it is not the space it was, "unsupported" if it is of a newer Teams and
// "failed" for the rest. None of them means that something was stored. The other codes are of connecting
// with GitHub, in `../github.mjs`.
import { isName, SPACE_FILE } from "../versions.mjs"

const CODES = new Set(["offline", "denied", "altered", "unsupported", "failed", "busy", "public", "taken", "signed-out", "no-gh", "no-git"])
export const problem = (code, message, cause) => Object.assign(new Error(message, { cause }), { code })
/** Whether an error says already what went wrong with one of these codes. */
export const isProblem = (error) => CODES.has(error?.code)

export function needName(name) {
  if (!isName(name)) throw problem("failed", "That is not the name of something stored")
}

/** The version goes at the end: until it is there, nobody looks for the rest. */
export function needVersion(files) {
  const isVersion = ([name]) => name.includes("/versions/")
  if (!files.every(([name]) => isName(name) && name !== SPACE_FILE) || !files.length || files.findIndex(isVersion) !== files.length - 1) {
    throw problem("failed", "That is not a version with its messages")
  }
}
