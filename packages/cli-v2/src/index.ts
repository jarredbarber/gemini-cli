/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { TUI, ProcessTerminal, Container, Markdown, Input, Text } from "@mariozechner/pi-tui";
import { theme } from "./theme.js";
import { WebSocket } from "ws";
import yargs from "yargs";
import { hideBin } from "yargs/helpers";
import { GeminiEventType } from "@google/gemini-cli-core";
import chalk from "chalk";

async function main() {
  const argv = await yargs(hideBin(process.argv))
    .option("agent", {
      alias: "a",
      type: "string",
      description: "Agent name to connect to",
      demandOption: true,
    })
    .option("harness", {
      alias: "h",
      type: "string",
      description: "Harness WebSocket URL",
      default: "ws://localhost:3000",
    })
    .help()
    .parse();

  const ws = new WebSocket(`${argv.harness}?agent=${argv.agent}`);
  
  const terminal = new ProcessTerminal();
  const tui = new TUI(terminal);
  
  const messagesContainer = new Container();
  tui.addChild(messagesContainer);
  
  const input = new Input();
  input.onSubmit = (value) => {
    if (value.trim()) {
      messagesContainer.addChild(new Text(chalk.bold.green("You: ") + value));
      ws.send(JSON.stringify({ type: 'ask', question: value }));
      input.setValue("");
      tui.requestRender();
    }
  };
  tui.addChild(input);
  tui.setFocus(input);

  let currentMarkdown: Markdown | null = null;
  let currentText = "";

  ws.on('open', () => {
    messagesContainer.addChild(new Text(chalk.dim(`Connected to harness as ${argv.agent}`)));
    tui.requestRender();
  });

  ws.on('message', (data) => {
    try {
      const msg = JSON.parse(data.toString());
      
      if (msg.type === 'agent_event') {
        const event = msg.event;
        if (event.type === GeminiEventType.Content) {
          if (!currentMarkdown) {
            currentMarkdown = new Markdown("", 2, 0, theme);
            messagesContainer.addChild(currentMarkdown);
          }
          currentText += event.value;
          currentMarkdown.setText(currentText);
          tui.requestRender();
        } else if (event.type === GeminiEventType.Finished) {
          currentMarkdown = null;
          currentText = "";
          tui.requestRender();
        } else if (event.type === GeminiEventType.Thought) {
          // Could display thinking in a dim way
          if (event.value.thought) {
             messagesContainer.addChild(new Text(chalk.dim.italic(`Thinking: ${event.value.summary || "..."}`)));
             tui.requestRender();
          }
        } else if (event.type === GeminiEventType.ToolCallRequest) {
          messagesContainer.addChild(new Text(chalk.dim.yellow(`🛠️ Tool Call: ${event.value.name}`)));
          tui.requestRender();
        }
      } else if (msg.type === 'notification') {
        messagesContainer.addChild(new Text(chalk.blue(`ℹ️ ${msg.message}`)));
        tui.requestRender();
      } else if (msg.type === 'error') {
        messagesContainer.addChild(new Text(chalk.red(`❌ Error: ${msg.message}`)));
        tui.requestRender();
      } else if (msg.type === 'connected') {
        // Already handled by open usually, but good to have
      }
    } catch (e) {
      // ignore parse errors
    }
  });

  ws.on('error', (err) => {
     messagesContainer.addChild(new Text(chalk.red(`WebSocket Error: ${err.message}`)));
     tui.requestRender();
  });

  ws.on('close', () => {
    messagesContainer.addChild(new Text(chalk.red("Disconnected from harness")));
    tui.requestRender();
  });

  tui.start();
  
  process.on('SIGINT', () => {
    tui.stop();
    process.exit(0);
  });
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
