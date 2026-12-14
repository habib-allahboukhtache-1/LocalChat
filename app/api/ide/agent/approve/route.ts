import { NextResponse } from 'next/server';
import { validateLocalRequest } from '@/lib/ide/security';
import { resolveTaskApproval } from '@/lib/ide/agentRunner';

export async function POST(request: Request) {
  const check = validateLocalRequest(request);
  if (!check.ok) return NextResponse.json({ error: check.error }, { status: check.status });

  try {
    const { taskId, approved } = await request.json();
    if (!taskId || typeof approved !== 'boolean') {
      return NextResponse.json({ error: 'taskId and boolean approved are required' }, { status: 400 });
    }
    const resolved = resolveTaskApproval(String(taskId), approved);
    if (!resolved) {
      return NextResponse.json({ error: 'No pending approval for this task' }, { status: 404 });
    }
    return NextResponse.json({ ok: true, approved });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Approval failed' },
      { status: 500 }
    );
  }
}
