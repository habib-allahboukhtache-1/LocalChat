import fs from 'fs';
import path from 'path';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { validateLocalRequest } from '@/lib/ide/security';
import { resolveWorkspacePath, WorkspaceEscapeError } from '@/lib/ide/fsGuard';

export interface FileNode {
  name: string;
  path: string;
  kind: 'file' | 'dir';
  children?: FileNode[];
}

const IGNORED_DIRS = new Set(['node_modules', '.git', '.next', '.localchat']);

function buildTree(realRoot: string, currentDir: string, depth = 0): FileNode[] {
  if (depth > 8) return [];
  const entries = fs.readdirSync(currentDir, { withFileTypes: true });
  const nodes: FileNode[] = [];

  for (const entry of entries) {
    if (IGNORED_DIRS.has(entry.name)) continue;
    const full = path.join(currentDir, entry.name);
    // Skip symlinks that escape the workspace
    try {
      const real = fs.realpathSync(full);
      const normRoot = process.platform === 'win32' ? realRoot.toLowerCase() : realRoot;
      const normReal = process.platform === 'win32' ? real.toLowerCase() : real;
      if (normReal !== normRoot && !normReal.startsWith(normRoot + path.sep)) {
        continue;
      }
    } catch {
      continue;
    }

    const rel = path.relative(realRoot, full).split(path.sep).join('/');
    if (entry.isDirectory()) {
      nodes.push({
        name: entry.name,
        path: rel,
        kind: 'dir',
        children: buildTree(realRoot, full, depth + 1),
      });
    } else if (entry.isFile()) {
      nodes.push({
        name: entry.name,
        path: rel,
        kind: 'file',
      });
    }
  }

  return nodes.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'dir' ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

async function getWorkspace(workspaceId: string | null) {
  if (!workspaceId) return null;
  return prisma.ideWorkspace.findUnique({ where: { id: workspaceId } });
}

export async function GET(request: Request) {
  const check = validateLocalRequest(request);
  if (!check.ok) return NextResponse.json({ error: check.error }, { status: check.status });

  const { searchParams } = new URL(request.url);
  const workspace = await getWorkspace(searchParams.get('workspaceId'));
  if (!workspace) return NextResponse.json({ error: 'Workspace not found' }, { status: 404 });

  const targetPath = searchParams.get('path') || '.';
  try {
    const resolved = resolveWorkspacePath(workspace.rootPath, targetPath);
    const stat = fs.statSync(resolved.resolvedPath);
    if (stat.isDirectory()) {
      const tree = buildTree(resolved.realRoot, resolved.resolvedPath);
      return NextResponse.json({ kind: 'dir', path: resolved.relativePath, tree });
    }
    const content = fs.readFileSync(resolved.resolvedPath, 'utf8');
    return NextResponse.json({
      kind: 'file',
      path: resolved.relativePath,
      content,
      size: stat.size,
    });
  } catch (err: unknown) {
    const status = err instanceof WorkspaceEscapeError ? 403 : 400;
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to read path' },
      { status }
    );
  }
}

export async function POST(request: Request) {
  const check = validateLocalRequest(request);
  if (!check.ok) return NextResponse.json({ error: check.error }, { status: check.status });

  try {
    const { workspaceId, path: targetPath, kind, content = '' } = await request.json();
    const workspace = await getWorkspace(workspaceId);
    if (!workspace) return NextResponse.json({ error: 'Workspace not found' }, { status: 404 });

    const resolved = resolveWorkspacePath(workspace.rootPath, String(targetPath || ''), {
      allowMissing: true,
    });
    if (resolved.relativePath === '.') {
      return NextResponse.json({ error: 'Cannot overwrite workspace root' }, { status: 400 });
    }
    if (fs.existsSync(resolved.resolvedPath)) {
      return NextResponse.json({ error: 'Path already exists' }, { status: 409 });
    }

    if (kind === 'dir') {
      fs.mkdirSync(resolved.resolvedPath, { recursive: true });
    } else {
      fs.mkdirSync(path.dirname(resolved.resolvedPath), { recursive: true });
      fs.writeFileSync(resolved.resolvedPath, String(content), 'utf8');
    }

    return NextResponse.json({ path: resolved.relativePath, kind: kind === 'dir' ? 'dir' : 'file' });
  } catch (err: unknown) {
    const status = err instanceof WorkspaceEscapeError ? 403 : 400;
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to create' },
      { status }
    );
  }
}

export async function PUT(request: Request) {
  const check = validateLocalRequest(request);
  if (!check.ok) return NextResponse.json({ error: check.error }, { status: check.status });

  try {
    const { workspaceId, path: targetPath, content } = await request.json();
    const workspace = await getWorkspace(workspaceId);
    if (!workspace) return NextResponse.json({ error: 'Workspace not found' }, { status: 404 });

    const resolved = resolveWorkspacePath(workspace.rootPath, String(targetPath || ''), {
      allowMissing: true,
    });
    fs.mkdirSync(path.dirname(resolved.resolvedPath), { recursive: true });
    fs.writeFileSync(resolved.resolvedPath, String(content ?? ''), 'utf8');
    return NextResponse.json({ path: resolved.relativePath, saved: true });
  } catch (err: unknown) {
    const status = err instanceof WorkspaceEscapeError ? 403 : 400;
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to save file' },
      { status }
    );
  }
}

export async function PATCH(request: Request) {
  const check = validateLocalRequest(request);
  if (!check.ok) return NextResponse.json({ error: check.error }, { status: check.status });

  try {
    const { workspaceId, oldPath, newPath } = await request.json();
    const workspace = await getWorkspace(workspaceId);
    if (!workspace) return NextResponse.json({ error: 'Workspace not found' }, { status: 404 });

    const from = resolveWorkspacePath(workspace.rootPath, String(oldPath || ''));
    const to = resolveWorkspacePath(workspace.rootPath, String(newPath || ''), {
      allowMissing: true,
    });

    fs.mkdirSync(path.dirname(to.resolvedPath), { recursive: true });
    fs.renameSync(from.resolvedPath, to.resolvedPath);
    return NextResponse.json({ oldPath: from.relativePath, newPath: to.relativePath });
  } catch (err: unknown) {
    const status = err instanceof WorkspaceEscapeError ? 403 : 400;
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to rename' },
      { status }
    );
  }
}

export async function DELETE(request: Request) {
  const check = validateLocalRequest(request);
  if (!check.ok) return NextResponse.json({ error: check.error }, { status: check.status });

  const { searchParams } = new URL(request.url);
  const workspace = await getWorkspace(searchParams.get('workspaceId'));
  if (!workspace) return NextResponse.json({ error: 'Workspace not found' }, { status: 404 });

  try {
    const resolved = resolveWorkspacePath(
      workspace.rootPath,
      String(searchParams.get('path') || '')
    );
    if (resolved.relativePath === '.') {
      return NextResponse.json({ error: 'Cannot delete workspace root' }, { status: 400 });
    }
    fs.rmSync(resolved.resolvedPath, { recursive: true, force: true });
    return NextResponse.json({ deleted: resolved.relativePath });
  } catch (err: unknown) {
    const status = err instanceof WorkspaceEscapeError ? 403 : 400;
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to delete' },
      { status }
    );
  }
}
