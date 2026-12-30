# OpenCode Teams

- Read [CONTRIBUTING.md](CONTRIBUTING.md) before changing behavior. For Git or GitHub work use the project [git-github skill](.opencode/skills/git-github/SKILL.md).
- When resuming work in the maintainer's checkout, read `analisis/` and `notas.local/` if present: the decisions, the tasks, the evidence and the known limits. Treat them as private context, not authorization to publish or contact anyone.
- Design notes, plans, tasks and evidence are private: keep them under `analisis/` or `notas.local/`, never in `docs/`, a commit, an issue or a pull request.
- Only the sessions the person marks may leave their computer. A new session starts unmarked.
- Receiving a session never runs a tool, asks a model or answers a permission. Permissions and credentials never travel.
- Never delete or overwrite a session, and never write to OpenCode's database: use its public API only. If both computers moved on, keep both versions and say so.
- Never say a session is up to date before it has been checked. A cut is never shown as a success.
- Use invented sessions only in tests, screenshots and examples. Never run a check against a real profile, and never touch a running OpenCode you did not start.
- There is nothing to install yet. Write what has not been checked as an intention, never as something Teams does. Keep the ten README guides aligned.
- Node 24: `npm test`. Checks that run the real OpenCode go in `dev/` and always use disposable profiles.
- Report simulated tests separately from checks in the real apps. Do not publish, tag or release without maintainer approval.
