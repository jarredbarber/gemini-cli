/* eslint-disable */
/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  DeclarativeTool,
  BaseToolInvocation,
  type ToolResult,
  Kind,
  type MessageBus,
} from '@google/gemini-cli-core';
import { z } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';

export class MessagingTool extends DeclarativeTool<any, ToolResult> {
  static Name = 'send_message_to_agent';

  constructor(
    private harness: {
      sendMessage: (
        targetAgent: string,
        message: string,
        sender: string,
      ) => Promise<void>;
      listAgents: () => string[];
    },
    private senderName: string,
    messageBus: MessageBus,
  ) {
    super(
      MessagingTool.Name,
      'Send Message to Agent',
      'Sends a message to another named agent in the harness. Use "list_agents" to find available agents.',
      Kind.Communicate,
      zodToJsonSchema(
        z.object({
          targetAgent: z
            .string()
            .describe('The name of the agent to send the message to.'),
          message: z.string().describe('The message content.'),
        }),
      ),
      messageBus,
    );
  }

  build(args: any): any {
    return new (class extends BaseToolInvocation<any, ToolResult> {
      constructor(
        private tool: MessagingTool,
        params: any,
        messageBus: MessageBus,
      ) {
        super(params, messageBus, tool.name, tool.displayName);
      }
      getDescription() {
        return `Sending message to ${this.params.targetAgent}`;
      }
      async execute(): Promise<ToolResult> {
        const agents = this.tool.harness.listAgents();
        if (!agents.includes(this.params.targetAgent)) {
          const error = `Agent "${this.params.targetAgent}" not found. Available agents: ${agents.join(', ')}`;
          return {
            llmContent: [{ text: `Error: ${error}` }],
            returnDisplay: error,
          };
        }
        await this.tool.harness.sendMessage(
          this.params.targetAgent,
          this.params.message,
          this.tool.senderName,
        );
        const result = `Successfully sent message to "${this.params.targetAgent}".`;
        return {
          llmContent: [{ text: result }],
          returnDisplay: result,
        };
      }
    })(this, args, this.messageBus);
  }
}

export class ListAgentsTool extends DeclarativeTool<any, ToolResult> {
  static Name = 'list_agents';

  constructor(
    private harness: { listAgents: () => string[] },
    messageBus: MessageBus,
  ) {
    super(
      ListAgentsTool.Name,
      'List Agents',
      'Lists all available agents in the harness.',
      Kind.Communicate,
      zodToJsonSchema(z.object({})),
      messageBus,
    );
  }

  build(args: any): any {
    return new (class extends BaseToolInvocation<any, ToolResult> {
      constructor(
        private tool: ListAgentsTool,
        params: any,
        messageBus: MessageBus,
      ) {
        super(params, messageBus, tool.name, tool.displayName);
      }
      getDescription() {
        return 'Listing agents';
      }
      async execute(): Promise<ToolResult> {
        const agents = this.tool.harness.listAgents();
        const result = `Available agents: ${agents.join(', ')}`;
        return {
          llmContent: [{ text: result }],
          returnDisplay: result,
        };
      }
    })(this, args, this.messageBus);
  }
}
