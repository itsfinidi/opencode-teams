# Contributing

Teams is an idea under study: there is no plugin to install or to run yet.
Questions, and how you move between computers today, belong in
[Discussions](https://github.com/itsfinidi/opencode-teams/discussions).
For a mistake or a suggestion, [open an issue](https://github.com/itsfinidi/opencode-teams/issues/new/choose).
Report vulnerabilities [privately](SECURITY.md). Follow the [code of conduct](CODE_OF_CONDUCT.md).

## Development

Fork the repository and create a short branch from `main`, such as
`docs/clearer-limits`. Keep changes focused. Agree on changes to how Teams should
behave in an issue before implementation.

Use Node.js 24 and run `npm test`. There is nothing to install first: the tests
use only what comes with Node.js.

Rules the idea, and later the code, must keep:

- Only the conversations a person marks leave their computer. A new one starts
  unmarked.
- Receiving a conversation runs no tool, asks no model and answers no permission.
  Permissions and credentials never travel.
- A conversation is never deleted or overwritten, and OpenCode's database is
  never written to directly: only its public API is used.
- If both computers moved on, both versions are kept and the person is told.
- A conversation is never said to be up to date before that has been checked.

### Checks in the real apps

Checks that run the real OpenCode will live in `dev/`. They must use a disposable
profile and invented conversations, never your own profile or a running OpenCode
they did not start. Report their results separately from the tests, and say what
was not checked.

### Guides

The ten guides (`README.md` and `README.<code>.md`) must stay aligned: same
structure, same links, same files and names. `npm test` checks this, and that
every file they link to exists. They were translated without a native speaker's
review: corrections are welcome.

Write what has not been checked as an intention, and link the source of what is
said about OpenCode.
