// The lab's plugin inside a computer of the lab, and what it writes down there.
import { cpSync, existsSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const settings = ({ env }) => join(env.XDG_CONFIG_HOME, "opencode/opencode.json")
const plugins = (computer, list) => writeFileSync(settings(computer), JSON.stringify({ ...JSON.parse(readFileSync(settings(computer), "utf8")), plugins: list }, null, 2))

const here = (path) => fileURLToPath(new URL(path, import.meta.url))

/** Puts the lab's plugin in the computer's configuration, as a copy inside its own profile. */
export function install(computer, exchange) {
  const { root } = computer
  cpSync(here("plugin"), join(root, "teams/plugin"), { recursive: true })
  cpSync(here("versions.mjs"), join(root, "teams/versions.mjs"))
  plugins(computer, [{ package: join(root, "teams/plugin"), options: { exchange, log: join(root, "teams/notes.jsonl") } }])
}

/** The same with the plugin that uses `src/`, over the repository at `address`. `options` are its other settings. */
export function installOverGit(computer, address, options) {
  const teams = join(computer.root, "teams")
  for (const path of ["src", "dev/lab/plugin", "dev/lab/repository-plugin"]) cpSync(here(`../../${path}`), join(teams, path), { recursive: true })
  plugins(computer, [{ package: join(teams, "dev/lab/repository-plugin"), options: { ...options, address, local: join(teams, "space"), log: join(teams, "notes.jsonl") } }])
}

/** Takes it out of the configuration. What it wrote down stays. */
export const uninstall = (computer) => plugins(computer, [])

/** What the plugin wrote down in this computer. */
export function notesOf({ root }) {
  const file = join(root, "teams/notes.jsonl")
  return existsSync(file) ? readFileSync(file, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line)) : []
}
