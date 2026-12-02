# Working with AI agents

Flowcraft can be driven by an AI agent such as Claude. You describe what you want in plain
language, such as "add a crafting chain that turns ore into swords" or "why does gold run out
around step 40?", and the agent builds, edits and simulates the diagram for you.

This works through [MCP](https://modelcontextprotocol.io), a standard way of giving AI
assistants access to tools. This page is optional: everything in Flowcraft works without it.

## Set it up

The agent server is built from the Flowcraft source code, so you need a copy of it even if
you installed the app from an installer (see [Build it from source](./getting-started#build-it-from-source)).
Build the server once, from that folder:

```bash
npm run build:mcp
```

Then tell your AI assistant about it.

- **Claude Code, started in the Flowcraft folder**, finds it automatically. Approve it when
  asked.
- **Claude Code, anywhere else:**

  ```bash
  claude mcp add flowcraft -- node /path/to/flowcraft/mcp/dist/flowcraft-mcp.mjs
  ```

- **Any other MCP client:** add a server with the command `node` and the argument
  `/path/to/flowcraft/mcp/dist/flowcraft-mcp.mjs`.

## Two ways of working

The agent picks the mode automatically.

### With the app open (live)

The agent works in your window, in front of you.

- Its edits appear on the canvas as it makes them.
- Each edit is a normal undo step. `Ctrl+Z` takes it back.
- Simulations and batch runs it starts play in your charts.
- A badge in the toolbar shows what it last did.
- It can see what you have selected, so you can say "make *this* more expensive", and it can
  look at a picture of the canvas.

The agent cannot replace a diagram that has unsaved changes unless you tell it to discard
them.

Live mode needs the desktop app. It is not available when Flowcraft runs in a browser.

### Without the app (headless)

With Flowcraft closed, the agent works directly on `.flow.json` files: it opens or creates
one, changes it, runs simulations, and saves it when asked. Open the file in Flowcraft
afterwards to see the result.

## What to ask for

- **Build:** "Create a diagram for a tower-defence economy: gold from kills, three tower
  types with rising costs, lives lost when enemies leak."
- **Explain:** "Walk me through what happens in the first ten steps."
- **Diagnose:** "Run 500 simulations. How often does the player go bankrupt, and when?"
- **Balance:** "Try upgrade costs of 5, 8 and 12, and tell me which one makes a run last
  about 60 steps."
- **Tidy:** "Lay out the diagram cleanly and group the combat nodes."

The agent can run a batch before and after a change and compare the numbers, which makes it
a quick way to explore a balance question.

## How the connection is secured

In live mode the app accepts commands only from your own computer, and only from a program
that presents a random token which the app writes to a file in your user folder
(`~/.config/flowcraft/api.json`, or `%USERPROFILE%\.config\flowcraft\api.json` on Windows).
Web pages cannot use it.
