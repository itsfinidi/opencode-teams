// Connecting with GitHub: where the conversations of a person are, and a new place for each one they share.
//
// It uses `gh`, the program of GitHub, and the account it is signed in with. What that account can reach
// is all its repositories, so the limit is here: only the ones Teams makes are made or used, and none is
// ever deleted, emptied or shown to others. The key of the account is never asked for: `gh` gives it to Git.
import { randomBytes } from "node:crypto"
import { statSync } from "node:fs"
import { delimiter, isAbsolute, join } from "node:path"
import { problem } from "./destinations/common.mjs"
import { runProgram, withoutKeys } from "./programs.mjs"

const PERSONAL = "opencode-teams-personal"
const SHARED = "opencode-teams-shared-"
const ABOUT = "Conversations of OpenCode Teams. Do not change its files by hand."
/** The oldest Git that has all that is used of it. */
const OLDEST = [2, 29]
const TIMEOUT = 60_000

/** A program that OpenCode Desktop starts may not have in its path where these are. */
const USUAL = process.platform === "win32" ? [join(process.env.ProgramFiles ?? "C:\\Program Files", "GitHub CLI")] : ["/opt/homebrew/bin", "/usr/local/bin", "/home/linuxbrew/.linuxbrew/bin", "/usr/bin"]

/** Where `gh` is, or nothing. Never in the folder one is in: that is a project, and it may be of anybody. */
export function findGh({ path = process.env.PATH, usual = USUAL } = {}) {
  const program = process.platform === "win32" ? "gh.exe" : "gh"
  const folders = [...(path ?? "").split(delimiter).filter((folder) => isAbsolute(folder)), ...usual]
  return folders.map((folder) => join(folder, program)).find((file) => statSync(file, { throwIfNoEntry: false })?.isFile())
}

/** It does not ask, and it says nothing of what it sends. */
const ENV = { GH_PROMPT_DISABLED: "1", GH_NO_UPDATE_NOTIFIER: "1", NO_COLOR: "1", GH_DEBUG: undefined, DEBUG: undefined, GH_FORCE_TTY: undefined, CLICOLOR_FORCE: undefined }
/** How to ask `gh`, if it is in this computer. */
const ghAt = (program) => program && ((args) => runProgram(program, args, { env: ENV, timeout: TIMEOUT, name: "gh" }))
/** What Git says of its version, or nothing if there is none. */
async function gitVersion() {
  const { code, out } = await runProgram("git", ["--version"], { timeout: TIMEOUT })
  return code === 0 ? `${out}` : undefined
}

const OFFLINE = /error connecting to|dial tcp|no such host|i\/o timeout|handshake timeout|deadline exceeded|connection (refused|reset)|unexpected eof|network is unreachable|did not answer in time/i
/** Which of our codes is what `gh` answers. */
function codeOf({ code, err }) {
  const status = Number(/\(HTTP (\d{3})\)/.exec(err)?.[1])
  if (code === 4 || status === 401) return "signed-out"
  if (status === 429 || (status === 403 && /rate limit/i.test(err))) return "busy"
  if (status === 403 || status === 404) return "denied"
  return status >= 500 || (!status && OFFLINE.test(err)) ? "offline" : "failed"
}

/**
 * `gh(args)` and `gitVersion()` ask those programs, and `open(address)` gives the destination that is at an
 * address. All are given on purpose: nothing here reaches a real account unless it is told how, so that no
 * test can do it by mistake. Both functions return the `address`, the id of its `space`, the `login` of the account and
 * whether the repository has been `created` now. They keep nothing in this computer.
 */
export function connector({ open, gh, gitVersion }) {
  /** Asks GitHub. With `but(result)`, what it says of an answer that is not a good one is returned. */
  async function ask(args, but = () => undefined) {
    const result = await gh(["api", "--hostname", "github.com", ...args])
    if (result.code !== 0) {
      const instead = but(result)
      if (instead !== undefined) return instead
      throw problem(codeOf(result), `GitHub could not do it: ${withoutKeys(result.err.trim())}`)
    }
    try {
      return JSON.parse(result.out)
    } catch (error) {
      throw problem("failed", "What GitHub answered is not understood", error)
    }
  }

  /** The account. Before anything else, whether there is all that is needed. */
  async function start() {
    const [, ...version] = /^git version (\d+)\.(\d+)/.exec((await gitVersion()) ?? "") ?? []
    const [major, minor] = version.map(Number)
    if (!(major > OLDEST[0] || (major === OLDEST[0] && minor >= OLDEST[1]))) throw problem("no-git", `Git ${OLDEST.join(".")} or later is needed`)
    if (!gh) throw problem("no-gh", "gh, the program of GitHub, is not in this computer")
    const { login } = await ask(["user"])
    if (typeof login !== "string" || !login) throw problem("failed", "GitHub did not say which account it is")
    return login
  }

  const isThere = ({ out }) => /name already exists/i.test(`${out}`)
  /** Makes a private repository. Returns false if there is one with that name. */
  const make = (name) => ask([
    "--method", "POST", "user/repos", "--raw-field", `name=${name}`, "--raw-field", `description=${ABOUT}`,
    ...["private=true", "has_issues=false", "has_projects=false", "has_wiki=false"].flatMap((each) => ["--field", each]),
  ], (result) => (isThere(result) ? false : undefined))
  const find = (login, name) => ask([`repos/${login}/${name}`], ({ err }) => (/\(HTTP 404\)/.test(err) ? false : undefined))

  /** The address of a repository, once it is known that it can be used. */
  function addressOf(repository, login) {
    // Nobody else can have got there: whoever reads it, reads all that is said.
    if (repository.private !== true) throw problem("public", "That repository is not private: anybody could read it")
    // The name of one that was given to somebody else goes on taking there.
    if (repository.owner?.login?.toLowerCase() !== login.toLowerCase()) throw problem("taken", "That repository is of another account")
    if (!/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\.git$/.test(repository.clone_url)) throw problem("failed", "GitHub did not say where the repository is")
    return repository.clone_url
  }

  return {
    /** The repository for the conversations of this person: the one there is, or a new one. */
    async personal(name = PERSONAL) {
      const login = await start()
      const before = await find(login, name)
      const made = !before && (await make(name))
      // Another computer may have made it meanwhile.
      const repository = before || made || (await find(login, name))
      if (!repository) throw problem("failed", "GitHub says both that the repository is there and that it is not")
      const address = addressOf(repository, login)
      const destination = open(address)
      let space = await destination.refresh()
      if (!space) {
        if (!(await destination.isEmpty())) throw problem("taken", "That repository has something else in it")
        space = await destination.create("personal")
      }
      if (space.kind !== "personal") throw problem("taken", "That repository has a conversation with other people")
      return { address, space: space.space, login, created: Boolean(made) }
    },

    /** A new repository, for a conversation with other people. */
    async shared() {
      const login = await start()
      const repository = await make(`${SHARED}${randomBytes(4).toString("hex")}`)
      if (!repository) throw problem("failed", "There was already a repository with that name. Try again")
      const address = addressOf(repository, login)
      const { space } = await open(address).create("shared")
      return { address, space, login, created: true }
    },
  }
}

/** The same with the real programs: this does reach the account that `gh` is signed in with. `program` is where it is. */
export const connectorOfThisComputer = ({ open, program = findGh() }) => connector({ open, gh: ghAt(program), gitVersion })
