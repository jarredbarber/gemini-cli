/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { z } from 'zod';
import jsyaml from 'js-yaml';
import fs from 'node:fs';

export const AgentConfigSchema = z.object({
  model: z.string().optional(),
  systemInstruction: z.string().optional(),
  tools: z.array(z.string()).optional(),
});

export const HarnessConfigSchema = z.object({
  agents: z.record(AgentConfigSchema),
  port: z.number().default(8080),
});

export type AgentConfig = z.infer<typeof AgentConfigSchema>;
export type HarnessConfig = z.infer<typeof HarnessConfigSchema>;

export function loadConfig(configPath: string): HarnessConfig {
  const content = fs.readFileSync(configPath, 'utf8');
  const parsed = jsyaml.load(content);
  return HarnessConfigSchema.parse(parsed);
}
