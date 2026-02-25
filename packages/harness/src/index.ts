/* eslint-disable */
/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { WebSocketServer, WebSocket } from 'ws';
import { loadConfig, type HarnessConfig } from './config.js';
import { AgentRunner } from './agentRunner.js';
import { MessagingTool, ListAgentsTool } from './messagingTool.js';
import path from 'node:path';
import * as os from 'node:os';

import * as dotenv from 'dotenv';
dotenv.config({ path: path.join(os.homedir(), '.gemini', '.env') });

import * as fs from 'node:fs';

class Harness {
  private agents: Map<string, AgentRunner> = new Map();
  private clients: Map<string, Set<WebSocket>> = new Map();

  constructor(private config: HarnessConfig) {}

  async initialize() {
    fs.appendFileSync(
      '/usr/local/google/home/jbarb/cliv2/harness.log',
      'Initializing harness...\n',
    );
    for (const [name, agentConfig] of Object.entries(this.config.agents)) {
      await this.createAgent(name, agentConfig);
    }
  }

  async createAgent(name: string, agentConfig: any, sessionFile?: string) {
    const runner = new AgentRunner(name, agentConfig);
    await runner.initialize(sessionFile);

    // Register harness tools
    const harnessInterface = {
      sendMessage: async (target: string, msg: string, sender: string) => {
        await this.handleInterAgentMessage(target, msg, sender);
      },
      listAgents: () => Array.from(this.agents.keys()),
    };

    const registry = runner.config.getToolRegistry();
    registry.registerTool(
      new MessagingTool(harnessInterface, name, runner.config.getMessageBus()),
    );
    registry.registerTool(
      new ListAgentsTool(harnessInterface, runner.config.getMessageBus()),
    );

    this.agents.set(name, runner);

    runner.on('event', (event) => {
      this.broadcast(name, { type: 'agent_event', agent: name, event });
    });

    return runner;
  }

  async handleInterAgentMessage(
    target: string,
    message: string,
    sender: string,
  ) {
    const targetRunner = this.agents.get(target);
    if (targetRunner) {
      this.broadcast(target, {
        type: 'notification',
        agent: target,
        message: `Message from ${sender}: ${message}`,
      });
      // Feed the message to the target agent
      targetRunner.ask(`Message from ${sender}: ${message}`).catch((err) => {
        console.error(`Failed to deliver message to ${target}:`, err);
      });
    }
  }

  async forkAgent(
    sourceName: string,
    messageId: string | undefined,
    ws: WebSocket,
  ) {
    const source = this.agents.get(sourceName);
    if (!source) {
      ws.send(
        JSON.stringify({
          type: 'error',
          message: `Source agent not found: ${sourceName}`,
        }),
      );
      return;
    }

    try {
      const recording = source.config
        .getGeminiClient()
        .getChat()
        .getChatRecordingService();
      const conversation = recording.getConversation();
      const idToFork = messageId || conversation?.messages.at(-1)?.id;

      if (!idToFork) {
        ws.send(
          JSON.stringify({
            type: 'error',
            message: `No messages to fork from in ${sourceName}`,
          }),
        );
        return;
      }

      const { sessionId, filePath } = await recording.fork(idToFork);
      const newName = `${sourceName}-fork-${sessionId.slice(0, 4)}`;

      await this.createAgent(
        newName,
        { model: source.config.getModel() },
        filePath,
      );

      this.broadcastAll({ type: 'agent_list', agents: this.getAgentNames() });
      ws.send(
        JSON.stringify({
          type: 'notification',
          message: `Forked ${sourceName} into ${newName}`,
        }),
      );
    } catch (e: any) {
      ws.send(
        JSON.stringify({ type: 'error', message: `Fork failed: ${e.message}` }),
      );
    }
  }

  handleConnection(ws: WebSocket) {
    fs.appendFileSync(
      '/usr/local/google/home/jbarb/cliv2/harness.log',
      `New connection\n`,
    );

    ws.on('close', () => {
      for (const clients of this.clients.values()) {
        clients.delete(ws);
      }
    });

    ws.on('message', async (data) => {
      try {
        const msg = JSON.parse(data.toString());
        fs.appendFileSync(
          '/usr/local/google/home/jbarb/cliv2/harness.log',
          `Received message: ${JSON.stringify(msg)}\n`,
        );

        if (msg.type === 'subscribe') {
          this.subscribe(msg.agent, ws);
        } else if (msg.type === 'create_agent') {
          if (!this.agents.has(msg.agent)) {
            await this.createAgent(msg.agent, { model: msg.model });
            this.broadcastAll({
              type: 'agent_list',
              agents: this.getAgentNames(),
            });
            ws.send(
              JSON.stringify({
                type: 'notification',
                message: `Created new agent: ${msg.agent}`,
              }),
            );
          } else {
            ws.send(
              JSON.stringify({
                type: 'error',
                message: `Agent ${msg.agent} already exists`,
              }),
            );
          }
        } else if (msg.type === 'unsubscribe') {
          this.unsubscribe(msg.agent, ws);
        } else if (msg.type === 'ask') {
          const runner = this.agents.get(msg.agent);
          if (runner) {
            await runner.ask(msg.question);
          } else {
            ws.send(
              JSON.stringify({
                type: 'error',
                message: `Unknown agent: ${msg.agent}`,
              }),
            );
          }
        } else if (msg.type === 'list_agents') {
          ws.send(
            JSON.stringify({
              type: 'agent_list',
              agents: this.getAgentNames(),
            }),
          );
        } else if (msg.type === 'fork') {
          await this.forkAgent(msg.agent, msg.messageId, ws);
        }
      } catch (e) {
        console.error('Error handling client message:', e);
      }
    });

    // Send initial agent list
    ws.send(
      JSON.stringify({ type: 'agent_list', agents: this.getAgentNames() }),
    );
  }

  private subscribe(agentName: string, ws: WebSocket) {
    if (!this.agents.has(agentName)) {
      ws.send(
        JSON.stringify({
          type: 'error',
          message: `Unknown agent: ${agentName}`,
        }),
      );
      return;
    }
    if (!this.clients.has(agentName)) {
      this.clients.set(agentName, new Set());
    }
    this.clients.get(agentName)!.add(ws);
    ws.send(JSON.stringify({ type: 'subscribed', agent: agentName }));
  }

  private unsubscribe(agentName: string, ws: WebSocket) {
    this.clients.get(agentName)?.delete(ws);
    ws.send(JSON.stringify({ type: 'unsubscribed', agent: agentName }));
  }

  broadcast(agentName: string, data: any) {
    const clients = this.clients.get(agentName);
    if (clients) {
      try {
        const payload = JSON.stringify(data, (key, value) => {
          if (value instanceof Error) {
            return { message: value.message, stack: value.stack };
          }
          return value;
        });
        for (const client of clients) {
          if (client.readyState === WebSocket.OPEN) {
            client.send(payload);
          }
        }
      } catch (e) {
        console.error('Failed to stringify broadcast data:', e);
      }
    }
  }

  broadcastAll(data: any) {
    try {
      const payload = JSON.stringify(data, (key, value) => {
        if (value instanceof Error) {
          return { message: value.message, stack: value.stack };
        }
        return value;
      });
      const allClients = new Set<WebSocket>();
      for (const clients of this.clients.values()) {
        for (const client of clients) {
          allClients.add(client);
        }
      }
      for (const client of allClients) {
        if (client.readyState === WebSocket.OPEN) {
          client.send(payload);
        }
      }
    } catch (e) {
      console.error('Failed to stringify broadcastAll data:', e);
    }
  }

  getAgentNames() {
    return Array.from(this.agents.keys());
  }
}

async function main() {
  console.log('Starting harness...');
  const harnessIndex = process.argv.indexOf('harness');
  const configPath =
    harnessIndex !== -1 && process.argv[harnessIndex + 1]
      ? process.argv[harnessIndex + 1]
      : 'harness.yaml';

  console.log(`Loading config from ${configPath}...`);
  const config = loadConfig(path.resolve(configPath));
  const harness = new Harness(config);

  console.log('Initializing harness...');
  await harness.initialize();
  console.log('Harness initialized.');

  const wss = new WebSocketServer({ port: config.port });

  wss.on('connection', (ws) => {
    harness.handleConnection(ws);
  });

  console.log(`Harness started on ws://localhost:${config.port}`);
  console.log('Available agents:', harness.getAgentNames().join(', '));
}

main().catch((err) => {
  process.stderr.write(
    'Fatal error: ' + (err instanceof Error ? err.stack : String(err)) + '\n',
  );
  process.exit(1);
});
