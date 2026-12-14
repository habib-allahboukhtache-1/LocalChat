import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export async function GET() {
  try {
    const conversations = await prisma.conversation.findMany({
      orderBy: { updatedAt: 'desc' },
      select: {
        id: true,
        title: true,
        createdAt: true,
        updatedAt: true,
      },
    });
    return NextResponse.json(conversations);
  } catch (error) {
    console.error('Failed to fetch conversations:', error);
    return NextResponse.json({ error: 'Failed to fetch conversations' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const { firstMessage, model, providerId, systemPrompt, temperature, topP, maxTokens, contextLength, thinkingEnabled } = body;

    const data: {
      title: string;
      systemPrompt?: string | null;
      temperature?: number;
      topP?: number;
      maxTokens?: number;
      contextLength?: number;
      thinkingEnabled?: boolean;
      providerId?: string;
    } = {
      title: 'New Chat',
    };
    
    if (systemPrompt !== undefined) {
      data.systemPrompt = systemPrompt === null || systemPrompt === '' ? null : String(systemPrompt);
    }
    if (typeof temperature === 'number') {
      data.temperature = Math.max(0.0, Math.min(1.0, temperature));
    }
    if (typeof topP === 'number') {
      data.topP = Math.max(0.0, Math.min(1.0, topP));
    }
    if (typeof maxTokens === 'number') {
      data.maxTokens = Math.max(1, Math.floor(maxTokens));
    }
    if (typeof contextLength === 'number') {
      data.contextLength = Math.max(1, Math.floor(contextLength));
    }
    if (typeof thinkingEnabled === 'boolean') {
      data.thinkingEnabled = thinkingEnabled;
    }

    if (providerId) {
      data.providerId = providerId;
    }

    if (data.maxTokens && data.contextLength && data.maxTokens > data.contextLength) {
      return NextResponse.json({ error: 'maxTokens cannot exceed contextLength' }, { status: 400 });
    }

    // Create the conversation with a default title
    const conversation = await prisma.conversation.create({
      data,
    });

    if (firstMessage && model) {
      // Try to generate a title asynchronously (don't block the response)
      generateTitle(conversation.id, firstMessage, model, providerId || 'ollama').catch(console.error);
    }

    return NextResponse.json(conversation);
  } catch (error) {
    console.error('Failed to create conversation:', error);
    return NextResponse.json({ error: 'Failed to create conversation' }, { status: 500 });
  }
}

import { providerManager } from '@/lib/providers';

// Helper to generate a title in the background
async function generateTitle(conversationId: string, promptText: string, modelName: string, providerId: string) {
  try {
    const provider = providerManager.getProvider(providerId);
    if (!provider) return;

    const stream = await provider.chat({
      model: modelName,
      messages: [{ role: 'user', content: `Summarize this text in 3 to 5 words to use as a chat title. Do not include quotes or extra text. Text: "${promptText}"` }],
      options: { think: false },
    });

    const reader = stream.getReader();
    let title = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      title += value;
    }
    
    // Strip any <think>...</think> blocks and surrounding quotes
    title = title.replace(/<think>[\s\S]*?<\/think>/g, '').trim().replace(/^["']|["']$/g, '');
    
    if (title) {
      await prisma.conversation.update({
        where: { id: conversationId },
        data: { title },
      });
    }
  } catch (err) {
    console.error('Error generating title:', err);
  }
}
