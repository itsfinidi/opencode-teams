// Running the programs this computer already has: Git, and the one of GitHub.
import { spawn } from "node:child_process"

/** How long a program can take. */
const TIMEOUT = 5 * 60_000
/** The keys GitHub gives. They are not for anybody to read: not even in an error. */
const KEYS = /\b(gh[a-z]_|github_pat_)\w+/g
export const withoutKeys = (text) => text.replace(KEYS, "…").replace(/\/\/[^/@\s]+@/g, "//")

/**
 * Starts a program, without a shell. `env` is added to what there is, and takes away what is undefined.
 * It is apart from the terminal, where it could ask for a password.
 */
export function startProgram(program, args, env = {}) {
  return spawn(program, args, { env: { ...process.env, ...env }, detached: process.platform !== "win32", windowsHide: true })
}

/** Stops a program and what it started. */
function stop(child) {
  try {
    if (process.platform === "win32") child.kill()
    else process.kill(-child.pid, "SIGKILL")
  } catch {} // It had ended.
  for (const stream of child.stdio) stream.destroy()
}

/** Runs a program to its end. Returns its exit `code`, what it gives (`out`) and what it says (`err`). It never throws. */
export function runProgram(program, args, { env, input, timeout = TIMEOUT, name = "It" } = {}) {
  return new Promise((resolve) => {
    const child = startProgram(program, args, env)
    const [out, err] = [[], []]
    const end = (code, more = "") => {
      clearTimeout(timer)
      resolve({ code, out: Buffer.concat(out), err: `${Buffer.concat(err)}${more}` })
    }
    const timer = setTimeout(() => {
      stop(child)
      end(-1, `${name} did not answer in time`)
    }, timeout)
    child.stdout.on("data", (each) => out.push(each))
    child.stderr.on("data", (each) => err.push(each))
    child.stdin.on("error", () => {}) // It ended before reading it all: its exit code says so.
    child.on("error", (error) => end(-1, error.code === "ENOENT" ? `${name} is not installed` : error.message))
    child.on("close", (code) => end(code ?? -1))
    child.stdin.end(input)
  })
}
