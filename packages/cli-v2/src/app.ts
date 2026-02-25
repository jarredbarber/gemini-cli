/* eslint-disable */
/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  TUI,
  ProcessTerminal,
  Container,
  Editor,
  Text,
  matchesKey,
} from '@mariozechner/pi-tui';
import { WebSocket } from 'ws';
import { GeminiEventType } from '@google/gemini-cli-core';
import chalk from 'chalk';

import { Header } from './components/Header.js';
import { UserMessage } from './components/UserMessage.js';
import { AssistantMessage } from './components/AssistantMessage.js';
import { ThoughtMessage } from './components/ThoughtMessage.js';
import { ToolCallMessage } from './components/ToolCallMessage.js';

export class AgentSession {
  messagesContainer: Container;
  currentAssistantMessage: AssistantMessage | null = null;
  currentThoughtMessage: ThoughtMessage | null = null;
  toolCalls: Map<string, ToolCallMessage> = new Map();
  unreadCount: number = 0;

  // For multiplexed view support
  multiAssistantMessage: AssistantMessage | null = null;
  multiThoughtMessage: ThoughtMessage | null = null;

  constructor(public name: string) {
    this.messagesContainer = new Container();
  }
}

export class App {
  private tui: TUI;
  private ws!: WebSocket;
  private header: Header;
  private editor: Editor;

  private sessions: Map<string, AgentSession> = new Map();
  private activeSession: AgentSession | null = null;
  private multiplexedSession: AgentSession;

  constructor(
    private initialAgent: string,
    private harnessUrl: string,
    private model?: string,
  ) {
    const terminal = new ProcessTerminal();
    this.tui = new TUI(terminal);

    this.header = new Header(initialAgent);
    this.tui.addChild(this.header);

    this.multiplexedSession = new AgentSession('[ALL]');
    this.sessions.set('[ALL]', this.multiplexedSession);

    this.editor = new Editor(this.tui, {
      borderColor: (t: string) => chalk.blue(t),
      selectList: {
        selectedPrefix: (t: string) => chalk.blue(t),
        selectedText: (t: string) => chalk.bold.blue(t),
        description: (t: string) => chalk.dim(t),
        scrollInfo: (t: string) => chalk.dim(t),
        noMatch: (t: string) => chalk.red(t),
      },
    });

    this.editor.onSubmit = (value) => {
      if (value.trim() && this.activeSession) {
        if (value.startsWith('/')) {
          this.handleCommand(value.slice(1));
        } else {
          let targetAgent = this.activeSession.name;
          let question = value;

          if (value.startsWith('@')) {
            const match = value.match(/^@([a-zA-Z0-9-]+)\s+(.*)$/);
            if (match) {
              targetAgent = match[1];
              question = match[2];
            }
          }

          const targetSession = this.sessions.get(targetAgent);
          if (targetSession && targetAgent !== '[ALL]') {
            this.addUserMessage(targetSession, question);
            this.ws.send(
              JSON.stringify({
                type: 'ask',
                agent: targetAgent,
                question,
              }),
            );

            if (this.activeSession === this.multiplexedSession) {
              this.addUserMessage(
                this.multiplexedSession,
                `${chalk.bold.magenta(`@${targetAgent}`)}: ${question}`,
              );
            }
          } else if (targetAgent === '[ALL]') {
            this.addUserMessage(
              this.multiplexedSession,
              `${chalk.bold.green(`[BROADCAST]`)}: ${question}`,
            );

            for (const [name, session] of this.sessions.entries()) {
              if (name !== '[ALL]') {
                this.addUserMessage(session, question);
                this.ws.send(
                  JSON.stringify({
                    type: 'ask',
                    agent: name,
                    question,
                  }),
                );
              }
            }
          } else {
            this.addError(`Unknown agent: ${targetAgent}`);
          }
        }
        this.editor.setText('');
        this.tui.requestRender();
      }
    };

    this.tui.addChild(this.editor);
    this.tui.setFocus(this.editor);

    this.connect();
  }

  private connect() {
    this.ws = new WebSocket(this.harnessUrl);
    this.setupWebSocket();
  }

  private setupWebSocket() {
    this.ws.on('open', () => {
      this.header.setStatus('Connected', chalk.green);
      if (this.model && this.initialAgent && this.initialAgent !== '[ALL]') {
        this.ws.send(
          JSON.stringify({
            type: 'create_agent',
            agent: this.initialAgent,
            model: this.model,
          }),
        );
      }
      this.ws.send(JSON.stringify({ type: 'list_agents' }));
      this.tui.requestRender();
    });

    this.ws.on('message', (data) => {
      try {
        const msg = JSON.parse(data.toString());
        if (msg.type === 'agent_event') {
          const session = this.sessions.get(msg.agent);
          if (session) {
            this.handleAgentEvent(session, msg.event);
          }
        } else if (msg.type === 'notification') {
          const session = this.sessions.get(msg.agent);
          if (session) {
            this.addNotification(session, msg.message);
          } else {
            this.addNotification(null, msg.message);
          }
        } else if (msg.type === 'error') {
          this.addError(msg.message);
        } else if (msg.type === 'agent_list') {
          for (const agentName of msg.agents) {
            if (!this.sessions.has(agentName)) {
              const session = new AgentSession(agentName);
              this.sessions.set(agentName, session);
              this.ws.send(
                JSON.stringify({ type: 'subscribe', agent: agentName }),
              );

              if (!this.activeSession) {
                this.switchSession(agentName);
              }
            }
          }
          this.updateHeader();
          this.tui.requestRender();
        } else if (msg.type === 'subscribed') {
          this.addNotification(
            this.sessions.get(msg.agent)!,
            `Subscribed to ${msg.agent}`,
          );
        }
      } catch (e) {
        // ignore
      }
    });

    this.ws.on('close', () => {
      this.header.setStatus('Disconnected', chalk.red);
      this.tui.requestRender();
    });

    this.ws.on('error', (err) => {
      this.addError(`WebSocket Error: ${err.message}`);
    });
  }

  private handleCommand(command: string) {
    const [cmd, ...args] = command.trim().split(' ');
    switch (cmd) {
      case 'create':
        if (args[0]) {
          this.ws.send(
            JSON.stringify({
              type: 'create_agent',
              agent: args[0],
              model: args[1],
            }),
          );
        } else {
          this.addError('Usage: /create <agent_name> [model]');
        }
        break;
      case 'list':
        this.ws.send(JSON.stringify({ type: 'list_agents' }));
        break;
      case 'switch':
      case 'connect':
        if (args[0]) {
          this.switchSession(args[0]);
        } else {
          this.addError('Usage: /switch <agent_name>');
        }
        break;
      case 'fork':
        if (this.activeSession) {
          this.ws.send(
            JSON.stringify({
              type: 'fork',
              agent: this.activeSession.name,
              messageId: args[0],
            }),
          );
        }
        break;
      case 'clear':
        if (this.activeSession) {
          this.activeSession.messagesContainer.clear();
          this.addNotification(this.activeSession, 'Chat cleared');
        }
        break;
      case 'help':
        this.addNotification(
          null,
          'Commands: /list, /switch <agent> (use [ALL] for multiplexed view), /create <agent> [model], /fork [id], /clear, /quit, /exit, /help',
        );
        break;
      case 'quit':
      case 'exit':
        this.tui.stop();
        process.exit(0);
        break;
      default:
        this.addError(`Unknown command: /${cmd}`);
    }
  }

  private switchSession(agentName: string) {
    const session = this.sessions.get(agentName);
    if (!session) {
      this.addError(`Unknown agent: ${agentName}`);
      return;
    }

    if (this.activeSession) {
      this.tui.removeChild(this.activeSession.messagesContainer);
    }

    this.activeSession = session;
    session.unreadCount = 0;

    this.tui.removeChild(this.header);
    this.tui.removeChild(this.editor);

    this.tui.addChild(this.header);
    this.tui.addChild(session.messagesContainer);
    this.tui.addChild(this.editor);

    this.updateHeader();
    this.tui.requestRender();
  }

  private updateHeader() {
    if (this.activeSession) {
      const agents = Array.from(this.sessions.keys())
        .map((name) => {
          const s = this.sessions.get(name)!;
          let displayName = name;
          if (s.unreadCount > 0) displayName += ` (${s.unreadCount})`;
          return name === this.activeSession?.name
            ? chalk.bold.underline.magenta(displayName)
            : displayName;
        })
        .join(' | ');

      this.header.setTitle(`Agents: ${agents}`);
    }
  }

  private handleAgentEvent(session: AgentSession, event: any) {
    const isActive = session === this.activeSession;
    const isMultiplexed = this.activeSession === this.multiplexedSession;

    if (!isActive && session !== this.multiplexedSession) {
      session.unreadCount++;
      if (!isMultiplexed) {
        this.multiplexedSession.unreadCount++;
      }
      this.updateHeader();
    }

    const render = () => {
      if (isActive || isMultiplexed) this.tui.requestRender();
    };

    switch (event.type) {
      case GeminiEventType.Content:
        if (!session.currentAssistantMessage) {
          session.currentAssistantMessage = new AssistantMessage();
          session.messagesContainer.addChild(session.currentAssistantMessage);

          session.multiAssistantMessage = new AssistantMessage();
          this.multiplexedSession.messagesContainer.addChild(
            new Text(chalk.bold.magenta(`[${session.name}]`), 1, 0),
          );
          this.multiplexedSession.messagesContainer.addChild(
            session.multiAssistantMessage,
          );
        }
        session.currentAssistantMessage.appendText(event.value);
        session.multiAssistantMessage?.appendText(event.value);
        render();
        break;

      case GeminiEventType.Thought:
        if (event.value.thought) {
          if (!session.currentThoughtMessage) {
            session.currentThoughtMessage = new ThoughtMessage(
              event.value.summary,
            );
            session.messagesContainer.addChild(session.currentThoughtMessage);

            session.multiThoughtMessage = new ThoughtMessage(
              `[${session.name}] ${event.value.summary}`,
            );
            this.multiplexedSession.messagesContainer.addChild(
              session.multiThoughtMessage,
            );
          } else {
            session.currentThoughtMessage.setSummary(event.value.summary);
            session.multiThoughtMessage?.setSummary(
              `[${session.name}] ${event.value.summary}`,
            );
          }
          render();
        }
        break;

      case GeminiEventType.ToolCallRequest: {
        const toolMsg = new ToolCallMessage(
          event.value.name,
          JSON.stringify(event.value.args),
        );
        session.toolCalls.set(event.value.callId, toolMsg);
        session.messagesContainer.addChild(toolMsg);

        const multiToolMsg = new ToolCallMessage(
          `[${session.name}] ${event.value.name}`,
          JSON.stringify(event.value.args),
        );
        this.multiplexedSession.messagesContainer.addChild(multiToolMsg);
        // Note: we don't track multiToolMsg by ID because we don't bother updating it in multiplexed for now
        // or we could if we wanted to be fancy.

        session.currentAssistantMessage = null;
        session.multiAssistantMessage = null;
        render();
        break;
      }

      case GeminiEventType.ToolCallResponse: {
        const toolMsg = session.toolCalls.get(event.value.callId);
        if (toolMsg) {
          toolMsg.setResult(
            event.value.resultDisplay || event.value.data || 'Success',
          );
        }
        render();
        break;
      }

      case GeminiEventType.Finished:
        session.currentAssistantMessage = null;
        session.currentThoughtMessage = null;
        session.multiAssistantMessage = null;
        session.multiThoughtMessage = null;
        render();
        break;
    }
  }

  private addUserMessage(session: AgentSession, text: string) {
    session.messagesContainer.addChild(new UserMessage(text));
    if (session !== this.multiplexedSession) {
      this.multiplexedSession.messagesContainer.addChild(
        new UserMessage(`[${session.name}] ${text}`),
      );
    }
  }

  private addNotification(session: AgentSession | null, message: string) {
    const container =
      session?.messagesContainer || this.activeSession?.messagesContainer;
    if (container) {
      container.addChild(new Text(chalk.blue(`ℹ️ ${message}`), 1, 0));
    }
    if (session && session !== this.multiplexedSession) {
      this.multiplexedSession.messagesContainer.addChild(
        new Text(chalk.blue(`ℹ️ [${session.name}] ${message}`), 1, 0),
      );

      const isActive = session === this.activeSession;
      const isMultiplexed = this.activeSession === this.multiplexedSession;
      if (!isActive && session !== this.multiplexedSession) {
        session.unreadCount++;
        if (!isMultiplexed) {
          this.multiplexedSession.unreadCount++;
        }
        this.updateHeader();
      }
    }
    this.tui.requestRender();
  }

  private addError(message: string) {
    if (this.activeSession) {
      this.activeSession.messagesContainer.addChild(
        new Text(chalk.red(`❌ Error: ${message}`), 1, 0),
      );
      this.tui.requestRender();
    }
  }

  start() {
    this.tui.addInputListener((data) => {
      if (
        matchesKey(data, 'ctrl+c') ||
        matchesKey(data, 'ctrl+d') ||
        data === '\x03' ||
        data === '\x04'
      ) {
        this.tui.stop();
        process.exit(0);
      }
      return undefined;
    });

    this.tui.start();

    process.on('SIGINT', () => {
      this.tui.stop();
      process.exit(0);
    });
  }
}
