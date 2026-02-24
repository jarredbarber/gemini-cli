/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { TUI, ProcessTerminal, Container, Editor, Text } from "@mariozechner/pi-tui";
import { WebSocket } from "ws";
import { GeminiEventType } from "@google/gemini-cli-core";
import chalk from "chalk";

import { Header } from "./components/Header.js";
import { UserMessage } from "./components/UserMessage.js";
import { AssistantMessage } from "./components/AssistantMessage.js";
import { ThoughtMessage } from "./components/ThoughtMessage.js";
import { ToolCallMessage } from "./components/ToolCallMessage.js";

export class App {
  private tui: TUI;
  private ws!: WebSocket;
  private messagesContainer: Container;
  private header: Header;
  private editor: Editor;
  private agentName: string;
  
  private currentAssistantMessage: AssistantMessage | null = null;
  private currentThoughtMessage: ThoughtMessage | null = null;

  constructor(agentName: string, private harnessUrl: string) {
    this.agentName = agentName;
    const terminal = new ProcessTerminal();
    this.tui = new TUI(terminal);
    
    this.header = new Header(agentName);
    this.tui.addChild(this.header);
    
    this.messagesContainer = new Container();
    this.tui.addChild(this.messagesContainer);
    
    this.editor = new Editor(this.tui, {
       borderColor: (t: string) => chalk.blue(t),
       selectList: {
         selectedPrefix: (t: string) => chalk.blue(t),
         selectedText: (t: string) => chalk.bold.blue(t),
         description: (t: string) => chalk.dim(t),
         scrollInfo: (t: string) => chalk.dim(t),
         noMatch: (t: string) => chalk.red(t),
       }
    });
    
    this.editor.onSubmit = (value) => {
      if (value.trim()) {
        if (value.startsWith('/')) {
          this.handleCommand(value.slice(1));
        } else {
          this.addUserMessage(value);
          this.ws.send(JSON.stringify({ type: 'ask', question: value }));
        }
        this.editor.setText("");
        this.tui.requestRender();
      }
    };
    
    this.tui.addChild(this.editor);
    this.tui.setFocus(this.editor);

    this.connect(agentName);
  }

  private connect(agentName: string) {
    this.ws = new WebSocket(`${this.harnessUrl}?agent=${agentName}`);
    this.setupWebSocket();
  }

  private setupWebSocket() {
    this.ws.on('open', () => {
      this.header.setStatus(`Connected (${this.agentName})`, chalk.green);
      this.tui.requestRender();
    });

    this.ws.on('message', (data) => {
      try {
        const msg = JSON.parse(data.toString());
        if (msg.type === 'agent_event') {
          this.handleAgentEvent(msg.event);
        } else if (msg.type === 'notification') {
          this.addNotification(msg.message);
        } else if (msg.type === 'error') {
          this.addError(msg.message);
        } else if (msg.type === 'connected') {
          this.header.setStatus(`Connected as ${msg.agent}`, chalk.green);
          this.addNotification(`Joined session for ${msg.agent}`);
          this.tui.requestRender();
        } else if (msg.type === 'agent_list') {
          this.addNotification(`Available agents: ${msg.agents.join(', ')}`);
          this.tui.requestRender();
        }
      } catch (e) {
        // ignore
      }
    });

    this.ws.on('close', () => {
      this.header.setStatus("Disconnected", chalk.red);
      this.tui.requestRender();
    });

    this.ws.on('error', (err) => {
      this.addError(`WebSocket Error: ${err.message}`);
    });
  }

  private handleCommand(command: string) {
    const [cmd, ...args] = command.split(' ');
    switch (cmd) {
      case 'list':
        this.ws.send(JSON.stringify({ type: 'list_agents' }));
        break;
      case 'connect':
        if (args[0]) {
           this.reconnect(args[0]);
        } else {
           this.addError("Usage: /connect <agent_name>");
        }
        break;
      case 'clear':
        this.messagesContainer.clear();
        this.addNotification("Chat cleared");
        break;
      case 'help':
        this.addNotification("Commands: /list, /connect <agent>, /clear, /help");
        break;
      default:
        this.addError(`Unknown command: /${cmd}`);
    }
  }

  private reconnect(newAgent: string) {
    this.ws.close();
    this.messagesContainer.clear();
    this.agentName = newAgent;
    
    this.tui.removeChild(this.header);
    this.header = new Header(newAgent);
    
    // Simple way to keep order: clear and re-add
    this.tui.clear();
    this.tui.addChild(this.header);
    this.tui.addChild(this.messagesContainer);
    this.tui.addChild(this.editor);
    
    this.connect(newAgent);
    this.addNotification(`Connecting to ${newAgent}...`);
  }

  private handleAgentEvent(event: any) {
    switch (event.type) {
      case GeminiEventType.Content:
        if (!this.currentAssistantMessage) {
          this.currentAssistantMessage = new AssistantMessage();
          this.messagesContainer.addChild(this.currentAssistantMessage);
        }
        this.currentAssistantMessage.appendText(event.value);
        this.tui.requestRender();
        break;

      case GeminiEventType.Thought:
        if (event.value.thought) {
          if (!this.currentThoughtMessage) {
            this.currentThoughtMessage = new ThoughtMessage(event.value.summary);
            this.messagesContainer.addChild(this.currentThoughtMessage);
          } else {
            this.currentThoughtMessage.setSummary(event.value.summary);
          }
          this.tui.requestRender();
        }
        break;

      case GeminiEventType.ToolCallRequest:
        this.messagesContainer.addChild(new ToolCallMessage(event.value.name, JSON.stringify(event.value.args)));
        this.currentAssistantMessage = null;
        this.tui.requestRender();
        break;

      case GeminiEventType.Finished:
        this.currentAssistantMessage = null;
        this.currentThoughtMessage = null;
        this.tui.requestRender();
        break;
    }
  }

  private addUserMessage(text: string) {
    this.messagesContainer.addChild(new UserMessage(text));
  }

  private addNotification(message: string) {
    this.messagesContainer.addChild(new Text(chalk.blue(`ℹ️ ${message}`), 1, 0));
    this.tui.requestRender();
  }

  private addError(message: string) {
    this.messagesContainer.addChild(new Text(chalk.red(`❌ Error: ${message}`), 1, 0));
    this.tui.requestRender();
  }

  public start() {
    this.tui.start();
    
    process.on('SIGINT', () => {
      this.tui.stop();
      process.exit(0);
    });
  }
}
