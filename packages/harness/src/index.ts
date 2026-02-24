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

import * as fs from 'node:fs';

class Harness {
  private agents: Map<string, AgentRunner> = new Map();
  private clients: Map<string, Set<WebSocket>> = new Map();

  constructor(private config: HarnessConfig) {}

  async initialize() {
    fs.appendFileSync('/usr/local/google/home/jbarb/cliv2/harness.log', 'Initializing harness...\n');
    for (const [name, agentConfig] of Object.entries(this.config.agents)) {
      const runner = new AgentRunner(name, agentConfig);
      await runner.initialize();

      // Register harness tools
      const harnessInterface = {
        sendMessage: async (target: string, msg: string, sender: string) => {
          await this.handleInterAgentMessage(target, msg, sender);
        },
        listAgents: () => Array.from(this.agents.keys()),
      };

      const registry = runner.config.getToolRegistry();
      registry.registerTool(
        new MessagingTool(
          harnessInterface,
          name,
          runner.config.getMessageBus(),
        ),
      );
      registry.registerTool(
        new ListAgentsTool(harnessInterface, runner.config.getMessageBus()),
      );

      this.agents.set(name, runner);

      runner.on('event', (event) => {
        this.broadcast(name, { type: 'agent_event', agent: name, event });
      });
    }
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
        message: `Message from ${sender}: ${message}`,
      });
      // Optionally trigger the agent to respond automatically
      // await targetRunner.ask(`Message from ${sender}: ${message}`);
    }
  }

  addClient(agentName: string, ws: WebSocket) {
    fs.appendFileSync('/usr/local/google/home/jbarb/cliv2/harness.log', `Adding client for ${agentName}\n`);
    if (!this.clients.has(agentName)) {
      this.clients.set(agentName, new Set());
    }
    this.clients.get(agentName)!.add(ws);

    ws.on('close', () => {
      this.clients.get(agentName)?.delete(ws);
    });

    ws.on('message', async (data) => {
      fs.appendFileSync('/usr/local/google/home/jbarb/cliv2/harness.log', `Received message: ${data}\n`);
      try {
        const msg = JSON.parse(data.toString());
        if (msg.type === 'ask') {
          const runner = this.agents.get(agentName);
          if (runner) {
            await runner.ask(msg.question);
          }
        } else if (msg.type === 'list_agents') {
          ws.send(JSON.stringify({ type: 'agent_list', agents: this.getAgentNames() }));
        }
      } catch (e) {
        console.error('Error handling client message:', e);
      }
    });
  }

  broadcast(agentName: string, data: any) {
    const clients = this.clients.get(agentName);
    if (clients) {
      const payload = JSON.stringify(data);
      for (const client of clients) {
        if (client.readyState === WebSocket.OPEN) {
          client.send(payload);
        }
      }
    }
  }

  getAgentNames() {
    return Array.from(this.agents.keys());
  }
}

async function main() {
  console.log('Starting harness...');
  const configPath = process.argv[2] || 'harness.yaml';

  console.log(`Loading config from ${configPath}...`);
  const config = loadConfig(path.resolve(configPath));
  const harness = new Harness(config);

  console.log('Initializing harness...');
  await harness.initialize();
  console.log('Harness initialized.');

  const wss = new WebSocketServer({ port: config.port });

  wss.on('connection', (ws, req) => {
    const url = new URL(req.url || '', `http://localhost:${config.port}`);
    const agentName = url.searchParams.get('agent');

    if (agentName && harness.getAgentNames().includes(agentName)) {
      harness.addClient(agentName, ws);
      ws.send(JSON.stringify({ type: 'connected', agent: agentName }));
    } else {
      ws.send(JSON.stringify({ type: 'error', message: 'Invalid agent name' }));
      ws.close();
    }
  });

  console.log(`Harness started on ws://localhost:${config.port}`);
  console.log('Available agents:', harness.getAgentNames().join(', '));
}

main().catch(err => {
  process.stderr.write('Fatal error: ' + (err instanceof Error ? err.stack : String(err)) + '\n');
  process.exit(1);
});
