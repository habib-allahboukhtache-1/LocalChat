import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { POST } from '@/app/api/chat/route';
import { prisma } from '@/lib/prisma';
import { providerManager } from '@/lib/providers';

// Helper to read the ReadableStream
async function readStream(stream: ReadableStream) {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let result = '';
  let savedMessageId = null;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    
    const chunk = decoder.decode(value);
    const lines = chunk.split('\n').filter(Boolean);
    for (const line of lines) {
      try {
        const parsed = JSON.parse(line);
        if (parsed.message?.content) {
          result += parsed.message.content;
        }
        if (parsed.savedMessageId) {
          savedMessageId = parsed.savedMessageId;
        }
      } catch (e) {}
    }
  }
  return { result, savedMessageId };
}

describe('POST /api/chat - Persistence & Atomic Regenerate', () => {
  let conversationId: string;

  beforeEach(async () => {
    vi.restoreAllMocks();
    
    // Create a temporary conversation for testing
    const conv = await prisma.conversation.create({
      data: { title: 'Test Chat' }
    });
    conversationId = conv.id;

    // Mock ProviderManager to return a fake provider that just streams "Hello"
    vi.spyOn(providerManager, 'getProvider').mockReturnValue({
      id: 'mock-provider',
      name: 'Mock',
      detect: async () => true,
      listModels: async () => [],
      verifyModel: async () => true,
      chat: async () => {
        return new ReadableStream({
          start(controller) {
            controller.enqueue('Hel');
            controller.enqueue('lo');
            controller.close();
          }
        });
      }
    });
  });

  afterEach(async () => {
    // Cleanup
    if (conversationId) {
      await prisma.conversation.delete({ where: { id: conversationId } }).catch(() => {});
    }
  });

  it('persists user message and assistant message to the database', async () => {
    const request = new Request('http://localhost:3000/api/chat', {
      method: 'POST',
      body: JSON.stringify({
        conversationId,
        model: 'fake-model',
        messages: [{ role: 'user', content: 'Say hello' }],
      }),
    });

    const response = await POST(request);
    expect(response.status).toBe(200);

    const stream = response.body as ReadableStream;
    const { result, savedMessageId } = await readStream(stream);

    expect(result).toBe('Hello');

    // Wait slightly to ensure DB operations in the finally block complete
    await new Promise(resolve => setTimeout(resolve, 50));

    // Verify DB
    const messages = await prisma.message.findMany({
      where: { conversationId },
      orderBy: { createdAt: 'asc' }
    });

    expect(messages.length).toBe(2);
    expect(messages[0].role).toBe('user');
    expect(messages[0].content).toBe('Say hello');
    
    expect(messages[1].role).toBe('assistant');
    expect(messages[1].content).toBe('Hello');
    expect(messages[1].id).toBe(savedMessageId);
  });

  it('performs atomic regenerate (replaces old message)', async () => {
    // 1. Manually insert an old assistant message
    const oldMsg = await prisma.message.create({
      data: {
        conversationId,
        role: 'assistant',
        content: 'Old response'
      }
    });

    const request = new Request('http://localhost:3000/api/chat', {
      method: 'POST',
      body: JSON.stringify({
        conversationId,
        model: 'fake-model',
        regenerateMessageId: oldMsg.id,
        messages: [{ role: 'user', content: 'Say hello' }],
      }),
    });

    const response = await POST(request);
    const stream = response.body as ReadableStream;
    const { result, savedMessageId } = await readStream(stream);

    expect(result).toBe('Hello');
    expect(savedMessageId).toBeTruthy();

    await new Promise(resolve => setTimeout(resolve, 50));

    // Verify DB: Old message should be gone, new message should be there
    const messages = await prisma.message.findMany({
      where: { conversationId },
      orderBy: { createdAt: 'asc' }
    });

    // We didn't insert a user message this time via the API (isRetry/regenerateMessageId avoids saving user message again)
    expect(messages.length).toBe(1);
    expect(messages[0].role).toBe('assistant');
    expect(messages[0].content).toBe('Hello');
    expect(messages[0].id).not.toBe(oldMsg.id); // It's a brand new message ID
  });

  it('does not delete old message if generation fails (atomicity test)', async () => {
    // Override the mock to throw an error
    vi.spyOn(providerManager, 'getProvider').mockReturnValue({
      id: 'mock-provider',
      name: 'Mock',
      detect: async () => true,
      listModels: async () => [],
      verifyModel: async () => true,
      chat: async () => {
        throw new Error('Provider crashed!');
      }
    });

    const oldMsg = await prisma.message.create({
      data: {
        conversationId,
        role: 'assistant',
        content: 'Old response'
      }
    });

    const request = new Request('http://localhost:3000/api/chat', {
      method: 'POST',
      body: JSON.stringify({
        conversationId,
        model: 'fake-model',
        regenerateMessageId: oldMsg.id,
        messages: [{ role: 'user', content: 'Say hello' }],
      }),
    });

    const response = await POST(request);
    // The API catches the error and returns 500
    expect(response.status).toBe(500);

    // Verify DB: Old message MUST STILL EXIST
    const messages = await prisma.message.findMany({
      where: { conversationId },
    });

    expect(messages.length).toBe(1);
    expect(messages[0].id).toBe(oldMsg.id);
    expect(messages[0].content).toBe('Old response');
  });
});
