export interface ChatTelemetry {
  evalCount?: number;
  evalDurationNs?: number;
  promptEvalCount?: number;
}

export interface ChatRequest {
  model: string;
  messages: Array<{ role: 'user' | 'assistant' | 'system' | 'info', content: string }>;
  options?: {
    temperature?: number;
    topP?: number;
    maxTokens?: number;
    contextLength?: number;
    think?: boolean;
  };
  signal?: AbortSignal;
  onTelemetry?: (telemetry: ChatTelemetry) => void;
}

export interface ModelInfo {
  id: string; // The model ID on the provider
  name: string; // Display name
  providerId: string;
  sizeBytes?: number;
  parameterSize?: string;
  quantization?: string;
  family?: string;
  contextLength?: number;
  supportsThinking?: boolean;
}

export interface ToolDefinition {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export interface ToolCall {
  id?: string;
  name: string;
  arguments: Record<string, unknown>;
  rawArguments?: string;
  malformedError?: string;
}

export interface AgentTurnMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  toolCalls?: ToolCall[];
  toolName?: string;
  toolCallId?: string;
}

export interface AgentTurnRequest {
  model: string;
  messages: AgentTurnMessage[];
  tools?: ToolDefinition[];
  options?: {
    temperature?: number;
    topP?: number;
    maxTokens?: number;
    contextLength?: number;
    think?: boolean;
  };
  signal?: AbortSignal;
}

export interface AgentTurnResult {
  content: string;
  thinking?: string;
  toolCalls: ToolCall[];
  telemetry?: ChatTelemetry;
}

export interface ModelProvider {
  id: string;
  name: string;
  
  detect(): Promise<boolean>;
  listModels(): Promise<ModelInfo[]>;
  verifyModel(modelName: string): Promise<boolean>;
  chat(request: ChatRequest): Promise<ReadableStream>;
  supportsTools?(modelName: string): Promise<boolean>;
  chatTurn?(request: AgentTurnRequest): Promise<AgentTurnResult>;
}
