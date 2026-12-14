import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { PATCH } from '@/app/api/conversations/[id]/route';
import { prisma } from '@/lib/prisma';

describe('PATCH /api/conversations/[id]', () => {
  let conversationId: string;

  beforeEach(async () => {
    // Create a temporary conversation for testing
    const conv = await prisma.conversation.create({
      data: { title: 'Test Conversation' }
    });
    conversationId = conv.id;
  });

  afterEach(async () => {
    // Cleanup
    if (conversationId) {
      await prisma.conversation.delete({ where: { id: conversationId } }).catch(() => {});
    }
  });

  it('successfully updates valid config values', async () => {
    const request = new Request(`http://localhost:3000/api/conversations/${conversationId}`, {
      method: 'PATCH',
      body: JSON.stringify({
        temperature: 0.5,
        maxTokens: 1000,
        contextLength: 4096,
        thinkingEnabled: false,
      }),
    });

    const response = await PATCH(request, { params: Promise.resolve({ id: conversationId }) } as any);
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.temperature).toBe(0.5);
    expect(data.maxTokens).toBe(1000);
    expect(data.thinkingEnabled).toBe(false);

    // Verify DB
    const dbConv = await prisma.conversation.findUnique({ where: { id: conversationId } });
    expect(dbConv?.temperature).toBe(0.5);
    expect(dbConv?.maxTokens).toBe(1000);
  });

  it('rejects update if maxTokens > contextLength', async () => {
    const request = new Request(`http://localhost:3000/api/conversations/${conversationId}`, {
      method: 'PATCH',
      body: JSON.stringify({
        maxTokens: 8192,
        contextLength: 4096,
      }),
    });

    const response = await PATCH(request, { params: Promise.resolve({ id: conversationId }) } as any);
    const data = await response.json();

    expect(response.status).toBe(400);
    expect(data.error).toBe('maxTokens cannot exceed contextLength');

    // Verify DB was not updated to invalid values
    const dbConv = await prisma.conversation.findUnique({ where: { id: conversationId } });
    expect(dbConv?.maxTokens).not.toBe(8192);
  });

  it('clamps temperature and topP between 0 and 1', async () => {
    const request = new Request(`http://localhost:3000/api/conversations/${conversationId}`, {
      method: 'PATCH',
      body: JSON.stringify({
        temperature: 1.5,
        topP: -0.5,
      }),
    });

    const response = await PATCH(request, { params: Promise.resolve({ id: conversationId }) } as any);
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.temperature).toBe(1.0); // Clamped to 1.0
    expect(data.topP).toBe(0.0); // Clamped to 0.0
  });
});
