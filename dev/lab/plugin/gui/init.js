// The lab's plugin in OpenCode Desktop: like tui.mjs, it asks the part in the server to receive, once
// for each folder the app has sessions of. `task` is a global of the app.
const plugin = require("@opencode/plugin")

module.exports = plugin.defineWindow((ctx) => {
  const Server = ctx.GetService("Server")
  const Sessions = ctx.GetService("Sessions")
  const asked = new Set()
  const ask = async (directory, tries) => {
    const { ok } = await Server.RpcAsync("teams-lab", "receive", { from: "Desktop opens" }, { directory })
    // The first call makes the server load the folder, and is refused while its plugins are not there yet.
    if (!ok && tries > 1) task.delay(1, () => void ask(directory, tries - 1))
  }
  const see = ({ directory }) => {
    if (asked.has(directory)) return
    asked.add(directory)
    void ask(directory, 10)
  }
  Sessions.Changed.Connect(see)
  Sessions.List().forEach(see)
})
