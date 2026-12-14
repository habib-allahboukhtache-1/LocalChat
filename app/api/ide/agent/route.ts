import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { validateLocalRequest } from '@/lib/ide/security';
import { createTaskId, runAgentTask, cancelAgentTask } from '@/lib/ide/agentRunner';
import type { AgentMode } from '@/lib/ide/tools';

export async function GET(request: Request) {
  const check = validateLocalRequest(request);
  if (!check.ok) return NextResponse.json({ error: check.error }, { status: check.status });

  const { searchParams } = new URL(request.url);
  const workspaceId = searchParams.get('workspaceId');
  if (!workspaceId) return NextResponse.json({ error: 'workspaceId required' }, { status: 400 });

  const tasks = await prisma.ideTask.findMany({
    where: { workspaceId },
    orderBy: { createdAt: 'desc' },
    take: 25,
    include: {
      artifacts: { orderBy: { createdAt: 'asc' } },
      checkpoints: { orderBy: { createdAt: 'desc' } },
    },
  });

  return NextResponse.json({ tasks });
}

export async function POST(request: Request) {
  const check = validateLocalRequest(request);
  if (!check.ok) return NextResponse.json({ error: check.error }, { status: check.status });

  try {
    const body = await request.json();
    const {
      workspaceId,
      prompt,
      mode = 'agent',
      model,
      providerId = 'ollama',
      contextLength = 16384,
    } = body;

    if (!workspaceId || !prompt || !model) {
      return NextResponse.json({ error: 'workspaceId, prompt, and model are required' }, { status: 400 });
    }

    const workspace = await prisma.ideWorkspace.findUnique({ where: { id: workspaceId } });
    if (!workspace) return NextResponse.json({ error: 'Workspace not found' }, { status: 404 });

    const taskId = createTaskId();
    await prisma.ideTask.create({
      data: {
        id: taskId,
        workspaceId,
        title: String(prompt).slice(0, 80),
        mode: String(mode),
        status: 'queued',
        model: String(model),
        providerId: String(providerId),
        contextLength: Math.max(2048, Number(contextLength) || 16384),
      },
    });

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      start(controller) {
        const emit = (evt: unknown) => {
          try {
            controller.enqueue(encoder.encode(JSON.stringify(evt) + '\n'));
          } catch {}
        };

        emit({ type: 'task_created', taskId });

        runAgentTask({
          taskId,
          workspaceId,
          workspaceRoot: workspace.rootPath,
          prompt: String(prompt),
          mode: mode as AgentMode,
          model: String(model),
          providerId: String(providerId),
          contextLength: Math.max(2048, Number(contextLength) || 16384),
          emit,
        }).finally(() => {
          try {
            controller.close();
          } catch {}
        });
      },
      cancel() {
        cancelAgentTask(taskId);
      },
    });

    return new Response(stream, {
      headers: {
        'Content-Type': 'application/x-ndjson',
        'Cache-Control': 'no-cache, no-transform',
      },
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to start agent task' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  const check = validateLocalRequest(request);
  if (!check.ok) return NextResponse.json({ error: check.error }, { status: check.status });

  const { searchParams } = new URL(request.url);
  const taskId = searchParams.get('taskId');
  if (!taskId) return NextResponse.json({ error: 'taskId required' }, { status: 400 });

  const cancelled = cancelAgentTask(taskId);
  return NextResponse.json({ cancelled });
}
