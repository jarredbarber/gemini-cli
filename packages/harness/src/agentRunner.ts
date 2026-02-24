/* eslint-disable */
/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  Config,
  Scheduler,
  type Content,
  type Part,
  GeminiEventType,
  ROOT_SCHEDULER_ID,
} from '@google/gemini-cli-core';
import { type AgentConfig } from './config.js';
import { EventEmitter } from 'node:events';
import * as fs from 'node:fs';
import * as path from 'node:path';

export class AgentRunner extends EventEmitter {
  private scheduler!: Scheduler;
  config!: Config;
  private name: string;
  private agentConfig: AgentConfig;

  constructor(name: string, agentConfig: AgentConfig) {
    super();
    this.name = name;
    this.agentConfig = agentConfig;
  }

  async initialize(existingSessionFile?: string) {
    const cwd = process.cwd();
    const sessionsDir = path.join(cwd, 'sessions');
    if (!fs.existsSync(sessionsDir)) {
      fs.mkdirSync(sessionsDir, { recursive: true });
    }

    const model =
      this.agentConfig.model ||
      process.env['GEMINI_MODEL'] ||
      'gemini-2.0-flash-exp';

    const sessionFile =
      existingSessionFile ||
      path.join(sessionsDir, `session-${this.name}.json`);

    fs.appendFileSync(
      '/usr/local/google/home/jbarb/cliv2/harness.log',
      `Agent ${this.name} initializing with session file: ${sessionFile}\n`,
    );

    // Create a specialized config for this agent
    this.config = new Config({
      sessionId: existingSessionFile
        ? path.basename(existingSessionFile, '.json').replace('session-', '')
        : `agent-${this.name}`,
      sessionFile,
      model,
      targetDir: cwd,
      cwd,
      debugMode: false,
      interactive: false,
      policyEngineConfig: { defaultDecision: 'allow' as any },
      approvalMode: 'yolo' as any,
    });

    await this.config.initialize();

    this.scheduler = new Scheduler({
      config: this.config,
      messageBus: this.config.getMessageBus(),
      getPreferredEditor: () => undefined,
      schedulerId: ROOT_SCHEDULER_ID,
    });

    // Use gemini-api-key (USE_GEMINI)
    await this.config.refreshAuth('gemini-api-key' as any);
  }

  async ask(text: string) {
    fs.appendFileSync(
      '/usr/local/google/home/jbarb/cliv2/harness.log',
      `Agent ${this.name} ask: ${text}\n`,
    );
    try {
      const promptId = Math.random().toString(16).slice(2);
      let currentMessages: Content[] = [{ role: 'user', parts: [{ text }] }];
      let turnCount = 0;
      const client = this.config.getGeminiClient();

      while (true) {
        turnCount++;
        const toolCallRequests: any[] = [];
        const responseStream = client.sendMessageStream(
          currentMessages[0]?.parts || [],
          new AbortController().signal,
          promptId,
        );

        for await (const event of responseStream) {
          fs.appendFileSync(
            '/usr/local/google/home/jbarb/cliv2/harness.log',
            `Agent ${this.name} event: ${event.type}\n`,
          );
          this.emit('event', event);

          if (event.type === GeminiEventType.ToolCallRequest) {
            toolCallRequests.push(event.value);
          } else if (event.type === GeminiEventType.Error) {
            throw event.value.error;
          }
        }

        if (toolCallRequests.length > 0) {
          const completedToolCalls = await this.scheduler.schedule(
            toolCallRequests,
            new AbortController().signal,
          );

          const toolResponseParts: Part[] = [];
          for (const completedToolCall of completedToolCalls) {
            // Emit response event for each tool call
            this.emit('event', {
              type: GeminiEventType.ToolCallResponse,
              value: completedToolCall.response,
            });

            if (completedToolCall.response.responseParts) {
              toolResponseParts.push(
                ...completedToolCall.response.responseParts,
              );
            }
          }

          // Record tool calls
          const currentModel = this.config.getModel();
          client
            .getChat()
            .recordCompletedToolCalls(currentModel, completedToolCalls);

          currentMessages = [{ role: 'user', parts: toolResponseParts }];
        } else {
          break;
        }
      }
    } catch (e: any) {
      fs.appendFileSync(
        '/usr/local/google/home/jbarb/cliv2/harness.log',
        `Agent ${this.name} error: ${e?.message || e}\n${e?.stack || ''}\n`,
      );
      this.emit('event', {
        type: GeminiEventType.Error,
        value: { error: e?.message || String(e) },
      });
    }
  }
}
