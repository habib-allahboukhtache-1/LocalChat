import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const resolvedParams = await params;
    const conversation = await prisma.conversation.findUnique({
      where: { id: resolvedParams.id },
      include: {
        messages: {
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    if (!conversation) {
      return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
    }

    return NextResponse.json(conversation);
  } catch (error) {
    console.error('Error fetching conversation:', error);
    return NextResponse.json({ error: 'Failed to fetch conversation' }, { status: 500 });
  }
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const resolvedParams = await params;
    const body = await request.json();
    
    const updateData: {
      title?: string;
      systemPrompt?: string | null;
      temperature?: number;
      topP?: number;
      maxTokens?: number;
      contextLength?: number;
      thinkingEnabled?: boolean;
      providerId?: string;
    } = {};

    if (body.title && typeof body.title === 'string') {
      updateData.title = body.title;
    }

    if (body.systemPrompt !== undefined) {
      updateData.systemPrompt = body.systemPrompt === null || body.systemPrompt === '' ? null : String(body.systemPrompt);
    }

    if (typeof body.temperature === 'number') {
      updateData.temperature = Math.max(0.0, Math.min(1.0, body.temperature));
    }

    if (typeof body.topP === 'number') {
      updateData.topP = Math.max(0.0, Math.min(1.0, body.topP));
    }

    let maxTokens = undefined;
    let contextLength = undefined;

    if (typeof body.maxTokens === 'number') {
      maxTokens = Math.max(1, Math.floor(body.maxTokens));
      updateData.maxTokens = maxTokens;
    }

    if (typeof body.contextLength === 'number') {
      contextLength = Math.max(1, Math.floor(body.contextLength));
      updateData.contextLength = contextLength;
    }

    if (typeof body.thinkingEnabled === 'boolean') {
      updateData.thinkingEnabled = body.thinkingEnabled;
    }

    if (body.providerId) {
      updateData.providerId = body.providerId;
    }

    // Validation: maxTokens cannot exceed contextLength
    if (maxTokens !== undefined && contextLength !== undefined) {
      if (maxTokens > contextLength) {
        return NextResponse.json({ error: 'maxTokens cannot exceed contextLength' }, { status: 400 });
      }
    } else if (maxTokens !== undefined || contextLength !== undefined) {
      const existing = await prisma.conversation.findUnique({ where: { id: resolvedParams.id } });
      if (existing) {
        const finalMaxTokens = maxTokens !== undefined ? maxTokens : existing.maxTokens;
        const finalContextLength = contextLength !== undefined ? contextLength : existing.contextLength;
        if (finalMaxTokens > finalContextLength) {
          return NextResponse.json({ error: 'maxTokens cannot exceed contextLength' }, { status: 400 });
        }
      }
    }

    if (Object.keys(updateData).length === 0) {
      return NextResponse.json({ error: 'No valid data provided' }, { status: 400 });
    }

    const updated = await prisma.conversation.update({
      where: { id: resolvedParams.id },
      data: updateData,
    });

    return NextResponse.json(updated);
  } catch (error) {
    console.error('Error updating conversation:', error);
    return NextResponse.json({ error: 'Failed to update conversation' }, { status: 500 });
  }
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const resolvedParams = await params;
    await prisma.conversation.delete({
      where: { id: resolvedParams.id },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error deleting conversation:', error);
    return NextResponse.json({ error: 'Failed to delete conversation' }, { status: 500 });
  }
}
