import {
  ModelProvider,
  ModelInfo,
  ChatRequest,
  AgentTurnRequest,
  AgentTurnResult,
  ToolCall,
} from './types';
import { ProviderError, ErrorCodes } from './errors';

export class OpenAIAdapter implements ModelProvider {
  id: string;
  name: string;
  baseUrl: string;

  constructor(id: string, name: string, baseUrl: string) {
    this.id = id;
    this.name = name;
    this.baseUrl = baseUrl;
  }

  async detect(): Promise<boolean> {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 800);
      const res = await fetch(`${this.baseUrl}/v1/models`, { signal: controller.signal });
      clearTimeout(timeoutId);
      return res.ok;
    } catch {
      return false;
    }
  }

  async listModels(): Promise<ModelInfo[]> {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 1000);
      const res = await fetch(`${this.baseUrl}/v1/models`, { signal: controller.signal });
      clearTimeout(timeoutId);
      
      if (!res.ok) {
        throw new ProviderError(`Failed to fetch models from ${this.name}`, ErrorCodes.INVALID_RESPONSE, this.id, res.status);
      }
      
      const data = (await res.json()) as { data?: Array<{ id: string }> };
      return (data.data || []).map((m) => ({
        id: m.id,
        name: m.id,
        providerId: this.id
      }));
    } catch (err: unknown) {
      if (err instanceof ProviderError) throw err;
      const msg = err instanceof Error ? err.message : 'Connection refused';
      throw new ProviderError(msg, ErrorCodes.CONNECTION_REFUSED, this.id);
    }
  }

  async verifyModel(modelName: string): Promise<boolean> {
    try {
      const models = await this.listModels();
      return models.some(m => m.id === modelName);
    } catch {
      return false;
    }
  }

  async chat(request: ChatRequest): Promise<ReadableStream> {
    // Filter out info messages
    const finalMessages = request.messages.filter(m => m.role !== 'info');
    
    // Check if we need to set system prompt
    let messages = finalMessages;
    const systemPromptMsg = finalMessages.find(m => m.role === 'system');
    if (systemPromptMsg) {
      messages = [
        systemPromptMsg,
        ...finalMessages.filter(m => m.role !== 'system')
      ];
    }

    const payload: {
      model: string;
      messages: Array<{ role: string; content: string }>;
      stream: boolean;
      temperature?: number;
      top_p?: number;
      max_tokens?: number;
    } = {
      model: request.model,
      messages: messages,
      stream: true,
    };

    if (request.options) {
      if (request.options.temperature !== undefined) payload.temperature = request.options.temperature;
      if (request.options.topP !== undefined) payload.top_p = request.options.topP;
      if (request.options.maxTokens !== undefined) payload.max_tokens = request.options.maxTokens;
      // Note: contextLength and think are Ollama specific or require different params, ignoring for OpenAI
    }

    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}/v1/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: request.signal
      });
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new ProviderError('Request timed out', ErrorCodes.TIMEOUT, this.id);
      }
      const msg = err instanceof Error ? err.message : 'Connection failed';
      throw new ProviderError(`Failed to connect to ${this.name}: ${msg}`, ErrorCodes.CONNECTION_REFUSED, this.id);
    }

    if (!response.ok) {
      const errorText = await response.text();
      throw new ProviderError(`${this.name} API error: ${response.statusText} - ${errorText}`, ErrorCodes.INVALID_RESPONSE, this.id, response.status);
    }

    if (!response.body) {
      throw new ProviderError(`${this.name} API returned an empty body`, ErrorCodes.INVALID_RESPONSE, this.id);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    
    return new ReadableStream({
      async start(controller) {
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            
            const chunk = decoder.decode(value, { stream: true });
            const lines = chunk.split('\n').filter((line) => line.trim() !== '');
            for (const line of lines) {
              if (line.startsWith('data: ')) {
                const data = line.slice(6);
                if (data === '[DONE]') continue;
                try {
                  const parsed = JSON.parse(data);
                  const content = parsed.choices?.[0]?.delta?.content;
                  if (content) {
                    controller.enqueue(content);
                  }
                } catch {
                  // Ignore parse errors on partial chunks
                }
              }
            }
          }
        } catch (err) {
          controller.error(err);
        } finally {
          controller.close();
          reader.releaseLock();
        }
      }
    });
  }

  async supportsTools(): Promise<boolean> {
    return true;
  }

  async chatTurn(request: AgentTurnRequest): Promise<AgentTurnResult> {
    const formattedMessages = request.messages.map((m) => {
      if (m.role === 'assistant' && m.toolCalls?.length) {
        return {
          role: 'assistant',
          content: m.content || null,
          tool_calls: m.toolCalls.map((tc, i) => ({
            id: tc.id || `call_${i}`,
            type: 'function',
            function: {
              name: tc.name,
              arguments: JSON.stringify(tc.arguments),
            },
          })),
        };
      }
      if (m.role === 'tool') {
        return {
          role: 'tool',
          tool_call_id: m.toolCallId || 'call_0',
          content: m.content,
        };
      }
      return { role: m.role, content: m.content };
    });

    const payload: Record<string, unknown> = {
      model: request.model,
      stream: false,
      messages: formattedMessages,
      temperature: request.options?.temperature ?? 0.2,
      top_p: request.options?.topP ?? 0.9,
      max_tokens: request.options?.maxTokens ?? 4096,
    };

    if (request.tools && request.tools.length > 0) {
      payload.tools = request.tools;
    }

    const response = await fetch(`${this.baseUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: request.signal,
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new ProviderError(
        `${this.name} API error: ${response.statusText} - ${errorText}`,
        ErrorCodes.INVALID_RESPONSE,
        this.id,
        response.status
      );
    }

    const data = await response.json();
    const msg = data.choices?.[0]?.message || {};
    const rawToolCalls = Array.isArray(msg.tool_calls) ? msg.tool_calls : [];

    const toolCalls: ToolCall[] = rawToolCalls.map(
      (tc: { id?: string; function?: { name?: string; arguments?: string } }, idx: number) => {
        const name = String(tc.function?.name || '');
        const rawArgs = String(tc.function?.arguments || '{}');
        let args: Record<string, unknown> = {};
        let malformedError: string | undefined;
        try {
          const parsed = JSON.parse(rawArgs);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            args = parsed;
          } else {
            malformedError = 'Tool arguments must be a JSON object';
          }
        } catch (err) {
          malformedError = err instanceof Error ? err.message : 'Invalid JSON arguments';
        }
        return {
          id: tc.id || `call_${idx}`,
          name,
          arguments: args,
          rawArguments: rawArgs,
          malformedError,
        };
      }
    );

    return {
      content: String(msg.content || ''),
      toolCalls,
      telemetry: {
        evalCount: typeof data.usage?.completion_tokens === 'number' ? data.usage.completion_tokens : undefined,
        promptEvalCount: typeof data.usage?.prompt_tokens === 'number' ? data.usage.prompt_tokens : undefined,
      },
    };
  }
}
