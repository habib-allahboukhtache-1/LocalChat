import { ModelProvider, ModelInfo } from './types';
import { OllamaAdapter } from './OllamaAdapter';
import { OpenAIAdapter } from './OpenAIAdapter';

class ProviderManager {
  private providers: Map<string, ModelProvider> = new Map();

  constructor() {
    this.registerProvider(new OllamaAdapter(process.env.OLLAMA_BASE_URL || 'http://localhost:11434'));
    this.registerProvider(new OpenAIAdapter('lm-studio', 'LM Studio', 'http://localhost:1234'));
    this.registerProvider(new OpenAIAdapter('llama-cpp', 'llama.cpp', 'http://localhost:8080'));
    this.registerProvider(new OpenAIAdapter('tgwui', 'TGWUI (OpenAI)', 'http://localhost:5001'));
    this.registerProvider(new OpenAIAdapter('gpt4all', 'GPT4All', 'http://localhost:4891'));
  }

  registerProvider(provider: ModelProvider) {
    this.providers.set(provider.id, provider);
  }

  getProvider(id: string): ModelProvider | undefined {
    return this.providers.get(id);
  }

  getAllProviders(): ModelProvider[] {
    return Array.from(this.providers.values());
  }

  async listModels(): Promise<ModelInfo[]> {
    const activeProviders = this.getAllProviders();
    const results = await Promise.allSettled(activeProviders.map(p => p.listModels()));
    
    let allModels: ModelInfo[] = [];
    results.forEach((res, index) => {
      if (res.status === 'fulfilled') {
        allModels = allModels.concat(res.value);
      } else {
        console.warn(`Provider ${activeProviders[index].name} is offline or failed:`, res.reason);
      }
    });
    
    return allModels;
  }
}

export const providerManager = new ProviderManager();
