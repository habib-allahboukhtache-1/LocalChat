import fs from 'fs';
import path from 'path';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { validateLocalRequest } from '@/lib/ide/security';
import { resolveWorkspacePath } from '@/lib/ide/fsGuard';

export interface SearchMatch {
  file: string;
  line: number;
  text: string;
}

const IGNORED_DIRS = new Set(['node_modules', '.git', '.next', '.localchat']);

function searchDir(
  realRoot: string,
  dir: string,
  queryLower: string,
  matches: SearchMatch[],
  depth = 0
) {
  if (depth > 8 || matches.length >= 100) return;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (matches.length >= 100) break;
    if (IGNORED_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      searchDir(realRoot, full, queryLower, matches, depth + 1);
    } else if (entry.isFile()) {
      try {
        const stat = fs.statSync(full);
        if (stat.size > 512 * 1024) continue;
        const buf = fs.readFileSync(full);
        if (buf.includes(0)) continue; // skip binary
        const lines = buf.toString('utf8').split(/\r?\n/);
        const rel = path.relative(realRoot, full).split(path.sep).join('/');
        for (let i = 0; i < lines.length; i++) {
          if (lines[i].toLowerCase().includes(queryLower)) {
            matches.push({ file: rel, line: i + 1, text: lines[i].trim().slice(0, 180) });
            if (matches.length >= 100) break;
          }
        }
      } catch {
        // Ignore unreadable file
      }
    }
  }
}

export async function GET(request: Request) {
  const check = validateLocalRequest(request);
  if (!check.ok) return NextResponse.json({ error: check.error }, { status: check.status });

  const { searchParams } = new URL(request.url);
  const workspaceId = searchParams.get('workspaceId');
  const q = (searchParams.get('q') || '').trim();
  if (!workspaceId) return NextResponse.json({ error: 'workspaceId is required' }, { status: 400 });
  if (!q) return NextResponse.json({ matches: [] });

  const workspace = await prisma.ideWorkspace.findUnique({ where: { id: workspaceId } });
  if (!workspace) return NextResponse.json({ error: 'Workspace not found' }, { status: 404 });

  const resolved = resolveWorkspacePath(workspace.rootPath, '.');
  const matches: SearchMatch[] = [];
  searchDir(resolved.realRoot, resolved.resolvedPath, q.toLowerCase(), matches);

  return NextResponse.json({ matches });
}
