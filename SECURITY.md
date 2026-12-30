# Security

Report a suspected vulnerability through [GitHub private vulnerability reporting](https://github.com/itsfinidi/opencode-teams/security/advisories/new).
Do not post exploit details, credentials or the text of conversations in public issues.
If the form is unavailable, ask the maintainer to enable private reporting in
Discussions without disclosing details.

There is no plugin to install yet. Until there is one, a report can be about the
code in this repository, or about a flaw in the idea itself: a way in which it
would let out a conversation, or run something, that it shouldn't.

## Privacy boundary

These are the limits Teams is being designed with. None of them has been put to
the test yet.

- Only the conversations a person marks leave their computer.
- Permissions and credentials never travel with a conversation.
- Receiving a conversation runs no command or tool and asks no model.
- A conversation is never deleted or overwritten to bring another one in.

A marked conversation travels with what was said in it, which can include code,
paths or a key somebody pasted. Whoever can read the place where conversations
are kept can read them. How to protect them there is still to be decided, and
has to be before Teams is used with real conversations.
