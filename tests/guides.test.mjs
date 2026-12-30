import assert from "node:assert/strict"
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { test } from "node:test"
import { fileURLToPath } from "node:url"

const root = join(dirname(fileURLToPath(import.meta.url)), "..")
const codes = ["es", "fr", "de", "it", "pt", "br", "zh", "ja", "ko"]
const guides = ["README.md", ...codes.map((code) => `README.${code}.md`)]
const read = (file) => readFileSync(join(root, file), "utf8")
const english = read("README.md")

/** Every link and image, in Markdown or HTML, in order. */
const targets = (text) => [...text.matchAll(/\]\(([^)\s]+)\)|(?:href|src|srcset)="([^"]+)"/g)].map((match) => match[1] ?? match[2])
/** What each line is: a heading, an item, a tag, a quote, a paragraph or nothing. */
const shape = (text) => text.split("\n").map((line) => /^(?:#+ |> ?|\s*- |\s*\d+\. |\s*\||\s*```|<[^>]*>)/.exec(line)?.[0].replace(/ alt="[^"]*"/, "") ?? (line.trim() ? "p" : ""))
/** The logo, the badges and the languages: the same in every guide but for the sentence under the logo. */
const header = (text) => text.slice(0, text.indexOf("\n---\n")).split("\n").filter((line) => !line.startsWith('<p align="center"><strong>'))
/** Commands, files and names in code style, in any order. */
const named = (text) => [...text.matchAll(/`([^`\n]+)`/g)].map((match) => match[1]).sort()
const local = (text) => targets(text).filter((target) => !/^(https?:|#)/.test(target))

test("there are ten guides and no other", () => {
  assert.deepEqual(readdirSync(root).filter((file) => /^README.*\.md$/.test(file)).sort(), [...guides].sort())
})

for (const guide of guides) {
  test(`${guide} has the shape, the header and the links of the English one`, () => {
    const text = read(guide)
    assert.deepEqual(shape(text), shape(english))
    assert.deepEqual(header(text), header(english))
    assert.deepEqual(targets(text), targets(english))
    assert.deepEqual(named(text), named(english))
    for (const other of guides) assert.ok(targets(text).includes(other), `no link to ${other}`)
  })

  test(`${guide} leaves no unfinished text`, () => {
    const text = read(guide)
    assert.doesNotMatch(text, /TODO|FIXME|undefined|\{\{|\}\}|[^\S\n]+\n|\n{3}/)
    assert.equal((text.match(/<details>/g) ?? []).length, (text.match(/<\/details>/g) ?? []).length)
    if (guide === "README.md") return
    // A line of prose equal to the English one was left untranslated.
    const prose = (each) => each.split("\n").filter((line) => line.length > 40 && !/^\s*[<[]/.test(line))
    const same = new Set(prose(english))
    assert.deepEqual(prose(text).filter((line) => same.has(line)), [])
  })

  test(`${guide} offers nothing to install while there is no release`, () => {
    assert.match(read("CHANGELOG.md"), /^Nothing has been released yet\./m)
    assert.match(read(guide), /^> \[!IMPORTANT\]$/m)
    assert.doesNotMatch(read(guide), /opencode plugin add|npm install|\/releases/)
  })
}

test("every document links only to files that exist", () => {
  const documents = [...guides, "AGENTS.md", "CHANGELOG.md", "CODE_OF_CONDUCT.md", "CONTRIBUTING.md", "SECURITY.md"]
  for (const document of documents) for (const target of local(read(document))) assert.ok(existsSync(join(root, target)), `${document}: ${target}`)
})
