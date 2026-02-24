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
