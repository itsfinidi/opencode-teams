/** How the parts that a person opens ask the one in the server to receive: it is not told by OpenCode. */
export const Relay = {
  id: "teams-lab",
  methods: {
    receive: {
      input: { type: "object", additionalProperties: false, required: ["from"], properties: { from: { type: "string" } } },
      output: { type: "object", additionalProperties: false, required: ["received"], properties: { received: { type: "number" } } },
    },
  },
  events: {},
}
