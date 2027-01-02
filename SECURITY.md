# Security

Report a suspected vulnerability through [GitHub private vulnerability reporting](https://github.com/itsfinidi/opencode-teams/security/advisories/new).
Do not post exploit details, credentials or the text of conversations in public issues.
If the form is unavailable, ask the maintainer to enable private reporting in
Discussions without disclosing details.

There is no plugin to install yet. Until there is one, a report can be about the
code in this repository, or about a flaw in the idea itself: a way in which it
would let out a conversation, or run something, that it shouldn't.

## Privacy boundary

These are the limits Teams is being designed with. They held [in a lab](dev/lab/),
with invented conversations and a made-up model, on OpenCode 2.7.0 and Linux. They
have not been checked over a network, with GitHub, or with OpenCode on macOS or
Windows. That is evidence about the idea, not a guarantee of something you can use.

- Only the conversations a person marks leave their computer.
- Permissions and credentials never travel with a conversation.
- Receiving a conversation runs no command or tool and asks no model.
- A conversation is never deleted or overwritten to bring another one in.

A marked conversation travels with what was said in it, which can include code,
paths or a key somebody pasted. No way of leaving things out tried so far stops a
key written in a message and still lets the conversation go on.

## Where conversations would be kept

What has been decided, and is not in use yet:

- A person's own conversations would go in one private repository, and each
  conversation they share in another of its own. It would start with what the
  conversation says when it is shared, without what was undone before.
- The text would not be encrypted, at least at first. Whoever can read a repository
  can read all there is in it, and Git keeps what is deleted.
- Whoever can write in a repository can also delete what is there. Teams would stop
  using one whose history was rewritten, and leave the conversations of each
  computer as they are.
- Who wrote each part would not be verified: anybody who can write in a repository
  could sign with another name.
- Teams would ask for no password or token. It would use the access Git already has
  on that computer.
