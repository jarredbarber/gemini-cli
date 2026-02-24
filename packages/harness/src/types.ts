/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */
export interface AgentConfig {
  name: string;
  model?: string;
  systemInstruction?: string;
  sessionFile?: string;
  projectRoot?: string;
}

export interface HarnessConfig {
  agents: AgentConfig[];
  port?: number;
}
