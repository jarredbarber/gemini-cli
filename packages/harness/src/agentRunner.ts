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
  sessionId as defaultSessionId,
  ROOT_SCHEDULER_ID,
} from '@google/gemini-cli-core';
import { type AgentConfig } from './config.js';
import { EventEmitter } from 'node:events';

export class AgentRunner extends EventEmitter {
  private scheduler!: Scheduler;
  public config!: Config;
  private name: string;
  private agentConfig: AgentConfig;

  constructor(name: string, agentConfig: AgentConfig) {
    super();
    this.name = name;
    this.agentConfig = agentConfig;
  }

  async initialize() {
    const cwd = process.cwd();

    // Create a specialized config for this agent
    this.config = new Config({
      sessionId: `agent-${this.name}-${defaultSessionId}`,
      model:
        this.agentConfig.model ||
        process.env['GEMINI_MODEL'] ||
        'gemini-2.0-flash-exp',
      targetDir: cwd,
      cwd: cwd,
      debugMode: false,
      interactive: false,
    });

    await this.config.initialize();

    this.scheduler = new Scheduler({
      config: this.config,
      messageBus: this.config.getMessageBus(),
      getPreferredEditor: () => undefined,
      schedulerId: ROOT_SCHEDULER_ID,
    });

    // Default to login_with_google as it's the most common in this environment
    await this.config.refreshAuth('login_with_google' as any);
  }

  async ask(text: string) {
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
          if (completedToolCall.response.responseParts) {
            toolResponseParts.push(...completedToolCall.response.responseParts);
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
  }
}
