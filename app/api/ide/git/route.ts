import { execFileSync } from 'child_process';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { validateLocalRequest } from '@/lib/ide/security';
import { resolveWorkspacePath } from '@/lib/ide/fsGuard';

export async function GET(request: Request) {
  const check = validateLocalRequest(request);
  if (!check.ok) return NextResponse.json({ error: check.error }, { status: check.status });

  const { searchParams } = new URL(request.url);
  const workspaceId = searchParams.get('workspaceId');
  const targetPath = searchParams.get('path');
  if (!workspaceId) return NextResponse.json({ error: 'workspaceId is required' }, { status: 400 });

  const workspace = await prisma.ideWorkspace.findUnique({ where: { id: workspaceId } });
  if (!workspace) return NextResponse.json({ error: 'Workspace not found' }, { status: 404 });

  const resolvedRoot = resolveWorkspacePath(workspace.rootPath, '.').realRoot;

  try {
    const statusOut = execFileSync('git', ['status', '--porcelain'], {
      cwd: resolvedRoot,
      encoding: 'utf8',
      timeout: 3000,
    });

    const entries = statusOut
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => ({
        status: line.slice(0, 2).trim() || 'M',
        path: line.slice(3).trim(),
      }));

    let diff = '';
    if (targetPath) {
      const safeFile = resolveWorkspacePath(resolvedRoot, targetPath, { allowMissing: true });
      diff = execFileSync('git', ['diff', '--', safeFile.relativePath], {
        cwd: resolvedRoot,
        encoding: 'utf8',
        timeout: 3000,
      });
      if (!diff.trim()) {
        diff = execFileSync('git', ['diff', '--cached', '--', safeFile.relativePath], {
          cwd: resolvedRoot,
          encoding: 'utf8',
          timeout: 3000,
        });
      }
    }

    return NextResponse.json({ isRepo: true, entries, diff });
  } catch {
    return NextResponse.json({ isRepo: false, entries: [], diff: '' });
  }
}
