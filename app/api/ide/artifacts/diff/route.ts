import fs from 'fs';
import path from 'path';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { validateLocalRequest } from '@/lib/ide/security';
import { resolveWorkspacePath } from '@/lib/ide/fsGuard';

interface DiffPayload {
  action: 'create' | 'edit';
  path: string;
  target?: string;
  replacement?: string;
  content?: string;
  status: 'pending' | 'accepted' | 'rejected';
  diffText: string;
}

export async function POST(request: Request) {
  const check = validateLocalRequest(request);
  if (!check.ok) return NextResponse.json({ error: check.error }, { status: check.status });

  try {
    const { artifactId, taskId, decision } = (await request.json()) as {
      artifactId?: string;
      taskId?: string;
      decision: 'accepted' | 'rejected';
    };

    if (decision !== 'accepted' && decision !== 'rejected') {
      return NextResponse.json({ error: 'decision must be accepted or rejected' }, { status: 400 });
    }

    const targets = artifactId
      ? await prisma.ideArtifact.findMany({
          where: { id: artifactId, kind: 'diff' },
          include: { task: { include: { workspace: true } } },
        })
      : taskId
      ? await prisma.ideArtifact.findMany({
          where: { taskId, kind: 'diff' },
          include: { task: { include: { workspace: true } } },
          orderBy: { createdAt: 'desc' },
        })
      : [];

    if (targets.length === 0) {
      return NextResponse.json({ error: 'No diff artifacts found' }, { status: 404 });
    }

    const updatedIds: string[] = [];
    for (const art of targets) {
      let parsed: DiffPayload;
      try {
        parsed = JSON.parse(art.content) as DiffPayload;
      } catch {
        continue;
      }

      if (parsed.status === decision) continue;
      const root = art.task.workspace.rootPath;

      if (decision === 'rejected') {
        const resolved = resolveWorkspacePath(root, parsed.path, { allowMissing: true });
        if (parsed.action === 'create' && fs.existsSync(resolved.resolvedPath)) {
          fs.unlinkSync(resolved.resolvedPath);
        } else if (
          parsed.action === 'edit' &&
          parsed.replacement &&
          parsed.target &&
          fs.existsSync(resolved.resolvedPath)
        ) {
          const current = fs.readFileSync(resolved.resolvedPath, 'utf8');
          if (current.includes(parsed.replacement)) {
            fs.writeFileSync(
              resolved.resolvedPath,
              current.replace(parsed.replacement, parsed.target),
              'utf8'
            );
          }
        }
      } else if (decision === 'accepted' && parsed.status === 'rejected') {
        // Reapply if previously rejected
        const resolved = resolveWorkspacePath(root, parsed.path, { allowMissing: true });
        if (parsed.action === 'create' && parsed.content !== undefined) {
          fs.mkdirSync(path.dirname(resolved.resolvedPath), { recursive: true });
          fs.writeFileSync(resolved.resolvedPath, parsed.content, 'utf8');
        } else if (
          parsed.action === 'edit' &&
          parsed.target &&
          parsed.replacement &&
          fs.existsSync(resolved.resolvedPath)
        ) {
          const current = fs.readFileSync(resolved.resolvedPath, 'utf8');
          if (current.includes(parsed.target)) {
            fs.writeFileSync(
              resolved.resolvedPath,
              current.replace(parsed.target, parsed.replacement),
              'utf8'
            );
          }
        }
      }

      parsed.status = decision;
      await prisma.ideArtifact.update({
        where: { id: art.id },
        data: { content: JSON.stringify(parsed) },
      });
      updatedIds.push(art.id);
    }

    return NextResponse.json({ updatedIds, decision });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Diff decision failed' },
      { status: 500 }
    );
  }
}
