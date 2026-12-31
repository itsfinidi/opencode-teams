// The folders of the user's own OpenCode. A check compares them before and after: names, dates
// and sizes only, never what the files say.
import { lstatSync, readdirSync } from "node:fs"
import { userInfo } from "node:os"
import { dirname, join, relative } from "node:path"

/** They follow the caller's XDG variables, and the home comes from the system because HOME may be another. */
export function realFolders(env = process.env, home = userInfo().homedir) {
  const config = env.XDG_CONFIG_HOME || join(home, ".config")
  const data = env.XDG_DATA_HOME || join(home, ".local/share")
  const state = env.XDG_STATE_HOME || join(home, ".local/state")
  const cache = env.XDG_CACHE_HOME || join(home, ".cache")
  return [join(config, "opencode"), join(config, "ai.opencode.desktop"), join(data, "opencode"), join(data, "rune-opencode.stable"), join(state, "opencode"), join(cache, "opencode"), join(home, ".opencode")]
}

function walk(path, out) {
  let stat
  try {
    stat = lstatSync(path, { bigint: true })
  } catch {
    return
  }
  out[path] = `${stat.mtimeNs} ${stat.size} ${stat.mode.toString(8)}`
  if (!stat.isDirectory()) return
  let names = []
  try {
    names = readdirSync(path)
  } catch {
    out[path] += " unreadable"
  }
  for (const name of names) walk(join(path, name), out)
}

export function snapshotRealFolders(folders = realFolders()) {
  const entries = {}
  for (const folder of folders) walk(folder, entries)
  return entries
}

/**
 * What the user's own OpenCode writes by itself if it is open during a check: these changes are
 * reported, not failed. `path` starts at a real folder's name and `kinds` are the changes accepted.
 * Its database is one of them, so the dates cannot show that the lab left it alone: a check also
 * looks at the files the lab's processes have open.
 */
const OWN = [
  { path: /^opencode\/opencode\.db(-wal|-shm)?$/, kinds: ["modified"] },
  { path: /^opencode\/log\/.+/, kinds: ["modified"] },
  { path: /^opencode\/(shell|tool-output)(\/|$)/, kinds: ["added", "modified", "removed"] },
  // Snapshots of the projects it already had. A project's first one fails the check.
  { path: /^opencode\/snapshot\/[^/]+(\/|$)/, kinds: ["modified"] },
  { path: /^opencode\/snapshot\/[^/]+\/.+/, kinds: ["added"], known: /^opencode\/snapshot\/[^/]+/ },
  { path: /^opencode\/snapshot\/[^/]+\/[^/]+\/index\.opencode-[\w-]+$/, kinds: ["removed"] },
  { path: /^rune-opencode\.stable\/opencode\.sqlite(-wal|-shm)?$/, kinds: ["added", "modified", "removed"] },
]

/**
 * Every path that is not the same in both snapshots: `changed` must be empty, and `ignored` is
 * what the user's own OpenCode writes. `data` is the folder its data is in.
 */
export function compareRealFolders(before, after, data = dirname(realFolders()[2])) {
  const changed = []
  const ignored = []
  for (const path of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (before[path] === after[path]) continue
    const kind = before[path] === undefined ? "added" : after[path] === undefined ? "removed" : "modified"
    const name = relative(data, path).replaceAll("\\", "/")
    const own = OWN.some((rule) => rule.path.test(name) && rule.kinds.includes(kind) && (!rule.known || before[join(data, rule.known.exec(name)[0])] !== undefined))
    ;(own ? ignored : changed).push(`${path} (${kind})`)
  }
  return { changed: changed.sort(), ignored: ignored.sort() }
}
