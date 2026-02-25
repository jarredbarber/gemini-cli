# Gemini CLI Multi-Agent Harness (Hackathon Project)

This project introduces a new headless agent harness and a fast, modern TUI
renderer using `pi-tui`.

## New Features

1. **Headless Agent Harness (`packages/harness`)**
   - **YAML Configuration**: Agents are defined in a `harness.yaml` config file.
   - **Multi-Agent Execution**: Run multiple agents (e.g., `alice`, `bob`)
     concurrently in a single Node process.
   - **Session Persistence**: Agents save and resume state automatically via
     persistent session files.
   - **Inter-Agent Messaging**: Agents are equipped with `send_message_to_agent`
     and `list_agents` tools, allowing them to collaborate and discover each
     other.
   - **WebSocket API**: Streams outputs, inputs, events, and tool calls in
     real-time over WebSockets.

2. **Fast TUI (`packages/cli-v2`)**
   - **`pi-tui` Renderer**: Replaced `ink` with the much faster `pi-tui`
     renderer for differential rendering, eliminating UI lag.
   - **Dynamic Attachment**: Connect to running agent sessions seamlessly.
   - **Multiplexed View (`[ALL]`)**: View streams and tool calls from multiple
     agents simultaneously.
   - **Agent Routing (`@`)**: Send messages to specific agents from the
     multiplexed view using the `@agent` syntax.
   - **Commands**:
     - `/list`: List available agents.
     - `/switch <agent>`: Switch view to an agent (use `/switch [ALL]` for
       multiplexed view).
     - `/fork [id]`: Fork a session's history to create a cloned agent instance.
     - `/clear`: Clear the local chat UI state.

---

## Walkthrough: Two Agents Communicating

### 1. Build the packages

```bash
cd gemini-cli/packages/harness && npm run build
cd ../cli-v2 && npm run build
```

### 2. Start the Headless Harness

Create a `harness.yaml` file in `packages/harness`:

```yaml
port: 3001
agents:
  alice:
    model: gemini-2.5-flash
  bob:
    model: gemini-2.5-flash
```

Run the harness (which spawns Alice and Bob in the background):

```bash
cd gemini-cli/packages/harness
node dist/src/index.js harness.yaml
```

### 3. Connect via TUI

Open a new terminal and launch the `cli-v2` TUI, specifying the WebSocket
address and connecting to the multiplexed view (`[ALL]`):

```bash
cd gemini-cli/packages/cli-v2
node dist/index.js -a "[ALL]" -h "ws://localhost:3001"
```

### 4. Talk and Let them Collaborate

From the `[ALL]` view, you can route messages directly:

- **Broadcast a message**: Simply type a message without `@agent` in the `[ALL]`
  view to broadcast it to every connected agent:

  ```
  Hello everyone, what are you working on?
  ```

- **Direct message an agent**: Tell Alice to ask Bob a question:

  ```
  @alice Please use the send_message_to_agent tool to ask bob what his favorite color is.
  ```

- You will see Alice's thought process and the `send_message_to_agent` tool call
  execute.
- Bob will receive the message in his context. If he responds, you can observe
  his thoughts and output.
- You can switch views to see individual agent histories:
  ```
  /switch bob
  ```
- And return to the multiplexed view:
  ```
  /switch [ALL]
  ```

### 5. Forking a Session

If Bob says something interesting and you want an alternate agent to explore it:

```
/switch bob
/fork
```

This clones Bob's chat history into a new agent (`bob-fork-xxxx`) and makes it
available to the harness. You can then `/switch` to this new agent.
