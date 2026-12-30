---
name: git-github
description: Use when working on OpenCode Teams branches, commits, GitHub issues, pull requests, CI failures, tags, changelog updates or releases, including requests to subir cambios or publicar una versión.
---

# Git and GitHub · OpenCode Teams

There is nothing to install yet: the repository holds the idea and its ten guides. Checks that run the real OpenCode go under `dev/`. `analisis/` and `notas.local/` exist only in the maintainer's checkout and are never committed.

| Work | Branch from `main` | Example commit |
| --- | --- | --- |
| Bug | `fix/duplicate-session` | `fix(sync): receive the same version only once` |
| Feature | `feat/mark-session` | `feat(app): mark a session to keep it in sync` |
| Documentation | `docs/status` | `docs(readme): say what was checked` |
| Checks | `test/two-profiles` | `test(lab): run two isolated profiles` |
| Automation | `ci/test-matrix` | `ci: check that the guides match` |
| Release | `release/0.1.0` | `chore(release): prepare 0.1.0` |

## From change to pull request

1. Check `git status -sb`, `git remote -v`, `git diff` and `git diff --cached`. Confirm the intended remote (a fork may differ from `itsfinidi/opencode-teams`). Preserve unrelated edits and the contributor's identity.
2. Use a short-lived branch. Add a regression test for fixes and run `npm test` on Node 24. For a change under `dev/lab/`, run the check it touches and report its result separately.
3. Check `git diff --cached --check` and read the staged patch. Exclude real project paths, session text, tokens, logs, private notes and unrelated files. `git ls-files analisis notas.local` must print nothing.
4. With push authorization, push only that branch and open a PR against `main` using `.github/pull_request_template.md`. Link the issue if there is one. Report the OpenCode version, OS, checks and limitations. Use the scoped title for a squash merge. Wait for review and passing CI.

Write commits, branches, issues and pull requests in English. Don't name private task codes or quote private notes in them.

## Releases

None yet. Before the first one, write this section from the one in OpenCode Headway's skill and adapt it to what Teams installs. Tags, releases and npm each need the maintainer's authorization.

**Common mistakes:** Never use `git push --all` or `--mirror`: the maintainer's checkout has private local branches. Never check out `privado/historial` over the working tree: coming back to `main` would delete `analisis/`. Read it with `git show` or in a separate worktree. Local tests do not establish remote CI success. `gh` may label the account with an old user name: check `gh api user --jq .login` before creating or pushing anything.
