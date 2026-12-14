import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { providerManager } from '@/lib/providers';
import type { ChatRequest, ChatTelemetry } from '@/lib/providers/types';

type IncomingMessage = { role: 'user' | 'assistant' | 'system' | 'info'; content: string };

export async function POST(request: Request) {
  try {
    const { messages, model, conversationId, isRetry, regenerateMessageId } = (await request.json()) as {
      messages?: IncomingMessage[];
      model?: string;
      conversationId?: string;
      isRetry?: boolean;
      regenerateMessageId?: string;
    };

    if (!Array.isArray(messages) || messages.length === 0 || !model) {
      return NextResponse.json({ error: 'Messages and model are required' }, { status: 400 });
    }

    // Prevent extremely large payloads from crashing the backend
    const totalMessageLength = messages.reduce((acc, m) => acc + (m.content?.length || 0), 0);
    if (totalMessageLength > 200000) {
      return NextResponse.json({ error: 'Payload too large. Please shorten your message.' }, { status: 413 });
    }

    // Identify the latest user message
    const latestMessage = messages[messages.length - 1];

    if (conversationId && latestMessage.role === 'user' && !isRetry && !regenerateMessageId) {
      await prisma.message.create({
        data: {
          conversationId,
          role: 'user',
          content: latestMessage.content,
        },
      });
      await prisma.conversation.update({
        where: { id: conversationId },
        data: { updatedAt: new Date() },
      });
    }

    const dbConfig = conversationId
      ? await prisma.conversation.findUnique({ where: { id: conversationId } })
      : null;

    const providerId = dbConfig?.providerId || 'ollama';
    const provider = providerManager.getProvider(providerId);

    if (!provider) {
      return NextResponse.json({ error: 'Provider not found' }, { status: 400 });
    }

    let finalMessages = messages.filter((m) => m.role !== 'info');

    let options: NonNullable<ChatRequest['options']> = {
      think: dbConfig ? dbConfig.thinkingEnabled : true,
    };

    if (dbConfig) {
      if (dbConfig.systemPrompt) {
        finalMessages = finalMessages.filter((m) => m.role !== 'system');
        finalMessages.unshift({ role: 'system', content: dbConfig.systemPrompt });
      }
      options = {
        ...options,
        temperature: dbConfig.temperature ?? 0.7,
        topP: dbConfig.topP ?? 0.9,
        maxTokens: dbConfig.maxTokens ?? 2048,
        contextLength: dbConfig.contextLength ?? 8192,
      };
    }

    let latestTelemetry: ChatTelemetry | null = null;

    const chatRequest: ChatRequest = {
      model,
      messages: finalMessages,
      options,
      signal: request.signal,
      onTelemetry: (telemetry) => {
        latestTelemetry = telemetry;
      },
    };

    let responseStream: ReadableStream;
    try {
      responseStream = await provider.chat(chatRequest);
    } catch (err: unknown) {
      console.error('Provider chat error:', err);
      const errObj = err as { message?: string; status?: number };
      return NextResponse.json(
        { error: errObj.message || 'Failed to communicate with provider' },
        { status: errObj.status || 500 }
      );
    }

    // Set up a TransformStream to pass the unified text stream back to the client as ndjson
    // This allows the frontend ChatArea.tsx to continue parsing ndjson and savedMessageId exactly as before.
    const stream = new ReadableStream({
      async start(controller) {
        const reader = responseStream.getReader();
        const encoder = new TextEncoder();
        let fullAssistantContent = '';
        let streamErrored = false;
        
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            
            // The adapters yield raw string chunks
            const chunk = value;
            fullAssistantContent += chunk;
            
            // Format to ndjson so frontend doesn't need to change
            const ndjsonPayload = JSON.stringify({ message: { content: chunk } }) + '\n';
            controller.enqueue(encoder.encode(ndjsonPayload));
          }
        } catch (err) {
          streamErrored = true;
          console.error('Error reading provider stream:', err);
          controller.error(err);
        } finally {
          // Save assistant message to DB after stream finishes (skip enqueue/close if controller errored)
          if (!streamErrored && conversationId && fullAssistantContent) {
            try {
              let savedMsg;
              
              if (regenerateMessageId) {
                // Atomic Regenerate: Delete old message and create new one in a single transaction
                const [, newMsg] = await prisma.$transaction([
                  prisma.message.delete({ where: { id: regenerateMessageId } }),
                  prisma.message.create({
                    data: { conversationId, role: 'assistant', content: fullAssistantContent }
                  }),
                  prisma.conversation.update({
                    where: { id: conversationId },
                    data: { updatedAt: new Date() }
                  })
                ]);
                savedMsg = newMsg;
              } else {
                // Normal insert
                savedMsg = await prisma.message.create({
                  data: { conversationId, role: 'assistant', content: fullAssistantContent }
                });
                await prisma.conversation.update({
                  where: { id: conversationId },
                  data: { updatedAt: new Date() }
                });
              }
              
              // Send the saved message ID back to the client
              controller.enqueue(encoder.encode(JSON.stringify({ savedMessageId: savedMsg.id }) + '\n'));
              
            } catch (dbErr) {
              console.error('Failed to save assistant message to DB:', dbErr);
            }
          }

          if (!streamErrored && latestTelemetry) {
            controller.enqueue(encoder.encode(JSON.stringify({ telemetry: latestTelemetry }) + '\n'));
          }
          
          if (!streamErrored) {
            controller.close();
          }
          reader.releaseLock();
        }
      }
    });

    return new Response(stream, {
      headers: {
        'Content-Type': 'application/x-ndjson',
        'Cache-Control': 'no-cache, no-transform',
        'Connection': 'keep-alive',
      },
    });

  } catch (error: unknown) {
    console.error('Error in chat API:', error);
    return NextResponse.json(
      { error: 'Internal Server Error' },
      { status: 500 }
    );
  }
}
