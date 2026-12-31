// The lab's plugin in the terminal. Closing the terminal leaves the server on with the plugin loaded,
// and opening it again tells the plugin nothing: this part tells it.
import { Relay } from "./rpc.mjs"

export default {
  id: "teams-lab",
  setup(context) {
    const { directory } = context.location ?? context.data.location.default()
    void context.client
      .rpc(Relay)
      .receive({ from: "the terminal opens" }, { location: { directory } })
      .then(({ received }) => received && context.ui.toast.show({ message: `Teams lab: ${received} up to date`, variant: "success", duration: 10_000 }))
      .catch((error) => context.ui.toast.show({ message: `Teams lab: ${error?.message ?? error}`, variant: "error", duration: 10_000 }))
  },
}
