<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/logo-dark.svg">
    <img alt="OpenCode Teams" width="502" src=".github/assets/logo-light.svg">
  </picture>
</h1>

<p align="center"><strong>Start a conversation on one computer. Carry on with it on the other.</strong></p>

<p align="center">
  <a href="#status"><img alt="Status: idea" src="https://img.shields.io/badge/status-idea-b8480f?style=flat-square"></a>
  <a href="https://github.com/itsfinidi/opencode-teams/actions/workflows/ci.yml"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/itsfinidi/opencode-teams/ci.yml?style=flat-square"></a>
  <a href="LICENSE"><img alt="MIT" src="https://img.shields.io/badge/license-MIT-b8480f?style=flat-square"></a>
  <a href="https://opencode.ai"><img alt="For OpenCode" src="https://img.shields.io/badge/for-OpenCode-46576b?style=flat-square"></a>
  <a href="https://github.com/itsfinidi/opencode-teams/stargazers"><img alt="Stars" src="https://img.shields.io/github/stars/itsfinidi/opencode-teams?style=flat-square"></a>
</p>

<p align="center">
  <a href="README.md">English</a> · <a href="README.es.md">Español</a> · <a href="README.fr.md">Français</a> · <a href="README.de.md">Deutsch</a> · <a href="README.it.md">Italiano</a> · <a href="README.pt.md">Português (PT)</a> · <a href="README.br.md">Português (BR)</a> · <a href="README.zh.md">简体中文</a> · <a href="README.ja.md">日本語</a> · <a href="README.ko.md">한국어</a>
</p>

---

> [!IMPORTANT]
> **Teams is an idea under study: there is nothing to install yet.** This page says what it is meant to do, not what it does.

An unofficial plugin for OpenCode, still to be built: you would mark a conversation, close OpenCode and find it up to date when you open OpenCode on your other computer. What you don't mark would never leave the computer it is on.

## The problem

OpenCode keeps each conversation on the computer where you had it. To carry on at home with what you started at the office, today you export it and import it by hand, or you explain everything to the agent again. Coming back is harder still: OpenCode doesn't update a conversation that is already there.

## How it is meant to work

<table>
<tr>
<td width="50%">

**1 · Mark it**<br>
Choose the conversation you want on both computers. A new one starts unmarked.

</td>
<td width="50%">

**2 · Leave**<br>
Close OpenCode. Once the conversation is saved, that computer can stay off.

</td>
</tr>
<tr>
<td width="50%">

**3 · Carry on**<br>
Open OpenCode on the other computer. The conversation is there, and the agent knows what was said.

</td>
<td width="50%">

**4 · Come back**<br>
Open OpenCode on the first one again. What you did away from it is already there.

</td>
</tr>
</table>

- **You only open OpenCode.** No files to move and no button to press.
- **It is still OpenCode's usual chat.** The up-to-date conversation takes its place in your list. The earlier one is archived, never deleted.
- **If you wrote on both computers,** both versions are kept and Teams tells you.
- **Later, with other people.** Handing a conversation to a colleague, who carries on from their own copy of the project, comes after that.

<details>
<summary><strong>Why the earlier conversation would be archived</strong></summary>

OpenCode can [export and import](https://opencode.ai/docs/build/api/) a conversation, still as an experimental feature, but it [refuses to import one that is already there](https://github.com/anomalyco/opencode/blob/v2.7.0/packages/core/src/session/transfer.ts). A request to update it in place was [closed as not planned](https://github.com/anomalyco/opencode/issues/54004). The answer suggests two ways: connecting to a shared OpenCode server, or importing it as a new conversation.

With a shared server, the agent works with the files of that server, not with those of the computer in front of you. That is why Teams would take the other way: import what is new as another conversation, check that it is complete and only then archive the earlier one.

It has a price: links to the earlier conversation don't lead to the new one, and the archived ones pile up.

</details>

## What would stay on your computer

- **Every conversation you haven't marked.** Marking one doesn't give away the rest.
- **Your project and its Git.** Each computer has its own copy, and you keep it up to date as you do now.
- **Your permissions and your keys.** What you allowed on one computer is asked again on the other.
- **Work in progress.** A running command or a half-written answer stays where it started.

Receiving a conversation would run nothing: no commands, no tools and no requests to a model.

> [!WARNING]
> A marked conversation travels with what was said in it. That can include pieces of code, paths or a key you pasted.

## Where conversations would be kept

First, in private GitHub repositories of yours: there is no server to set up, and they are there when your other computer is off. Later, wherever you choose, such as a NAS, a network folder or a VPS.

<details>
<summary><strong>What keeping them in repositories means</strong></summary>

- Your own conversations would go in one repository, and each one you share in another of its own. Whoever you invite would read that conversation, and nothing else of yours.
- The text wouldn't be encrypted, at least at first: whoever can open a repository can read all there is in it.
- Git keeps what you delete: a key that slipped into a conversation would still be in the history.

None of the ways of leaving things out tried so far stops a key written in a message and still lets you carry on. You would have to look at what a conversation says before marking it.

</details>

<a id="status"></a>

## Where it stands

The idea is being studied, and its first pieces are being written. What follows was seen [in a lab](dev/lab/), with a plugin made only for it, invented conversations and a made-up model, on OpenCode 2.7.0 and Linux. Two separate profiles on the same machine stood for the two computers.

- **There and back.** Just by opening OpenCode, writing and closing it, a conversation went to the other profile and came back up to date. The model got everything that had been decided, once and in order. The first pieces of Teams did it too, through a Git repository on the same disk.
- **What wasn't marked stayed.** Nothing of those conversations was in the place both shared.
- **Receiving ran nothing.** No tools and no requests to the model, and no permissions came along.
- **Nothing was lost.** When OpenCode was killed halfway, it finished the next time it opened. When both had written, both versions stayed, whole.

<details>
<summary><strong>What limits were seen</strong></summary>

- It only receives when you open OpenCode. If it stays open on both computers and you write on both, you end up with two versions.
- If OpenCode closes in the middle of an answer, it carries on with it by itself the next time it starts, even if the conversation has moved on elsewhere.
- Child sessions don't travel, only what they answered.
- If the other computer doesn't have the same model, you have to choose another one.
- It all relies on exporting and importing, an experimental feature of OpenCode that could change.

</details>

<details>
<summary><strong>What is not known yet</strong></summary>

- How it works with GitHub, over a network and between two real computers.
- How it works with OpenCode on macOS and Windows.
- How handing a conversation to somebody else works in OpenCode: so far it has only been tried with a simulated one.
- What to leave out unless you say otherwise, such as attachments and the output of tools.
- How you would mark a conversation and see that it is up to date, in OpenCode Desktop and in the terminal.

</details>

Do you work on more than one computer? [Tell how you do it today](https://github.com/itsfinidi/opencode-teams/discussions): it helps decide what matters.

The guides in other languages were translated without a native speaker's review; corrections are welcome.

## Project

[Changelog](CHANGELOG.md) · [Issues](https://github.com/itsfinidi/opencode-teams/issues/new/choose) · [Discussions](https://github.com/itsfinidi/opencode-teams/discussions) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [MIT license](LICENSE)

[![Contributors](https://contrib.rocks/image?repo=itsfinidi/opencode-teams)](https://github.com/itsfinidi/opencode-teams/graphs/contributors)

<details>
<summary><strong>Activity</strong></summary>

[Commits](https://github.com/itsfinidi/opencode-teams/commits/main/) · [Pulse](https://github.com/itsfinidi/opencode-teams/pulse) · [★](https://github.com/itsfinidi/opencode-teams/stargazers)

[![Star History](https://api.star-history.com/svg?repos=itsfinidi/opencode-teams&type=Date)](https://star-history.com/#itsfinidi/opencode-teams&Date)

</details>
