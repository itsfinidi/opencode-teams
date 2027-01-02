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

What Teams will be built with starts in `src/`. It is not a plugin yet, and nothing
uses it but its tests:

- `src/versions.mjs` says how a conversation is stored: each version adds only what
  is new, and what is read is checked before it is used.
- `src/destinations/` has the places where it can be stored: a folder and a Git
  repository. What any of them must do is in `tests/destinations.mjs`. The tests use
  a repository on the same disk, never one on a server.
- `src/github.mjs` finds or makes the private repository for those conversations, with
  the account `gh` is signed in with. `tests/github.test.mjs` uses a made-up GitHub.
  No test may reach a real account: the programs to ask are always given to it, and
  the tests run with a key that is good for nothing and no way out to the network.
  It has not been tried with GitHub yet.
- `src/relay.mjs` decides what to deliver and what to receive, over any of those
  places, and takes a conversation to a space with other people.
  `tests/handover.test.mjs` and `tests/share.test.mjs` try it with a made-up
  OpenCode. `dev/lab/repository.mjs` tries the first part with the real one; sharing
  has not been tried with it.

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

Checks that run the real OpenCode live in `dev/`. They must use a disposable
profile and invented conversations, never your own profile or a running OpenCode
they did not start. Report their results separately from the tests, and say what
was not checked.

They need Linux, Git and OpenCode Desktop, whose command line program they run;
`TEAMS_LAB_CLI` names another one.

- `node dev/lab/isolation.mjs` starts two OpenCode at once and checks that neither
  sees the other's conversations, also after stopping and starting them again.
- `node dev/lab/model.mjs` writes in OpenCode and looks for it in what the model
  gets. The model is a made-up one on your machine that keeps every request.
- `node dev/lab/outbound.mjs` takes a conversation to the other OpenCode with the
  first one off, looks at what the model gets there, and tries to take it back.
- `node dev/lab/handover.mjs` takes a conversation there, back and there again. Each
  time it is imported as another one, checked, and only then the earlier one is
  archived.
- `node dev/lab/safety.mjs` checks that receiving runs no tool, asks the model
  nothing and brings no permission, and says in which parts of a conversation each
  sensitive thing is, whole and with two ways of leaving things out.
- `node dev/lab/fidelity.mjs` makes a table of what is kept, summarised, omitted or
  fails in five conversations that are hard to move: compacted, with attachments,
  with a model the other OpenCode does not have, with a child session and with an
  answer that was cut.
- `node dev/lab/automatic.mjs` does the same as `handover.mjs` by itself: each
  OpenCode is only opened, written in and closed, and a plugin of the lab
  (`dev/lab/plugin/`) delivers and receives. It is not Teams, and it is not meant to
  be installed. It opens the real terminal, which needs Python with `pyte`
  (`TEAMS_LAB_PYTHON` names it), and OpenCode Desktop if there is `gnome-shell`;
  otherwise it says Desktop was not checked.
- `node dev/lab/interruptions.mjs` kills OpenCode while the plugin delivers, imports
  and archives, opens it again and looks for one active version. If both computers
  wrote, it looks for the two versions, whole, and for one notice. It opens the real
  terminal too.
- `node dev/lab/repository.mjs` does the same as `automatic.mjs` with what is in
  `src/`, through a Git repository on your disk, and looks at all that is stored in
  it. Its plugin is `dev/lab/repository-plugin/`, and it only opens the terminal.

A check ends with 0 when it could see what happens, even if it is not what was
expected: read its verdict.

### Guides

The ten guides (`README.md` and `README.<code>.md`) must stay aligned: same
structure, same links, same files and names. `npm test` checks this, and that
every file they link to exists. They were translated without a native speaker's
review: corrections are welcome.

Write what has not been checked as an intention, and link the source of what is
said about OpenCode.
