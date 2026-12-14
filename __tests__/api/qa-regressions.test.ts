import { describe, it, expect, afterAll } from 'vitest';
import http from 'http';
import { prisma } from '@/lib/prisma';
import { providerManager } from '@/lib/providers';
import { OllamaAdapter } from '@/lib/providers/OllamaAdapter';
import { OpenAIAdapter } from '@/lib/providers/OpenAIAdapter';
import { POST as createConversation } from '@/app/api/conversations/route';
import { POST as postChat } from '@/app/api/chat/route';

const createdConvIds: string[] = [];

afterAll(async () => {
  for (const id of createdConvIds) {
    await prisma.conversation.delete({ where: { id } }).catch(() => {});
  }
});

describe('QA Regressions', () => {
  it('POST /api/conversations succeeds when model field is included in body', async () => {
    const res = await createConversation(
      new Request('http://localhost:3000/api/conversations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          firstMessage: 'Hello',
          model: 'qwen3:14b',
          providerId: 'ollama',
          systemPrompt: 'Be concise',
          temperature: 0.25,
          topP: 0.85,
          maxTokens: 512,
          contextLength: 4096,
          thinkingEnabled: false,
        }),
      })
    );
    const body = await res.json();
    if (body?.id) createdConvIds.push(body.id);

    expect(res.status).toBe(200);
    expect(body.id).toBeTruthy();
    expect(body.temperature).toBe(0.25);
    expect(body.thinkingEnabled).toBe(false);
  });

  it('POST /api/chat returns 400 on empty messages array', async () => {
    const conv = await prisma.conversation.create({
      data: { title: 'Empty Messages Regression', providerId: 'ollama' },
    });
    createdConvIds.push(conv.id);

    const res = await postChat(
      new Request('http://localhost:3000/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          conversationId: conv.id,
          model: 'qwen3:14b',
          messages: [],
        }),
      })
    );
    expect(res.status).toBe(400);
  });

  it('POST /api/chat handles mid-stream provider crash without ERR_INVALID_STATE', async () => {
    const conv = await prisma.conversation.create({
      data: { title: 'Crash Regression', providerId: 'ollama' },
    });
    createdConvIds.push(conv.id);

    const origGet = providerManager.getProvider.bind(providerManager);
    providerManager.getProvider = () => ({
      id: 'ollama',
      name: 'MockOllama',
      detect: async () => true,
      listModels: async () => [],
      verifyModel: async () => true,
      chat: async () =>
        new ReadableStream({
          start(controller) {
            controller.enqueue('Partial');
            setTimeout(() => controller.error(new Error('ECONNRESET')), 15);
          },
        }),
    });

    try {
      const res = await postChat(
        new Request('http://localhost:3000/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            conversationId: conv.id,
            model: 'qwen3:14b',
            messages: [{ role: 'user', content: 'Hello' }],
          }),
        })
      );
      expect(res.status).toBe(200);
      await expect(new Response(res.body).text()).rejects.toThrow();
    } finally {
      providerManager.getProvider = origGet;
    }
  });

  it('forwards conversation settings to Ollama and OpenAI-compatible runtimes', async () => {
    const captured: {
      ollama?: { think?: boolean; options?: { num_ctx?: number } };
      openai?: { max_tokens?: number; top_p?: number };
    } = {};

    const server = http.createServer((req, res) => {
      let raw = '';
      req.on('data', (c) => (raw += c));
      req.on('end', () => {
        if (req.url === '/api/chat') {
          captured.ollama = JSON.parse(raw);
          res.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
          res.write(JSON.stringify({ message: { content: 'OK' }, done: true }) + '\n');
          res.end();
        } else if (req.url === '/v1/chat/completions') {
          captured.openai = JSON.parse(raw);
          res.writeHead(200, { 'Content-Type': 'text/event-stream' });
          res.write('data: {"choices":[{"delta":{"content":"OK"}}]}\n\n');
          res.write('data: [DONE]\n\n');
          res.end();
        }
      });
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const port = (server.address() as { port: number }).port;

    const readText = async (stream: ReadableStream) => {
      const r = stream.getReader();
      let out = '';
      while (true) {
        const { done, value } = await r.read();
        if (done) break;
        out += value;
      }
      return out;
    };

    const ollama = new OllamaAdapter(`http://127.0.0.1:${port}`);
    const s1 = await ollama.chat({
      model: 'm1',
      messages: [
        { role: 'user', content: 'Hi' },
        { role: 'system', content: 'Sys' },
      ],
      options: { temperature: 0.2, topP: 0.8, maxTokens: 300, contextLength: 4096, think: false },
    });
    await readText(s1);

    const openai = new OpenAIAdapter('lm-studio', 'LM Studio', `http://127.0.0.1:${port}`);
    const s2 = await openai.chat({
      model: 'm2',
      messages: [
        { role: 'user', content: 'Hi' },
        { role: 'system', content: 'Sys' },
      ],
      options: { temperature: 0.3, topP: 0.85, maxTokens: 256 },
    });
    await readText(s2);

    server.close();

    expect(captured.ollama?.think).toBe(false);
    expect(captured.ollama?.options?.num_ctx).toBe(4096);
    expect(captured.openai?.max_tokens).toBe(256);
    expect(captured.openai?.top_p).toBe(0.85);
  });
});
