import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { validateLocalRequest } from '@/lib/ide/security';
import { resolveWorkspacePath } from '@/lib/ide/fsGuard';

const execFileAsync = promisify(execFile);

export interface IdeDiagnostic {
  file: string;
  line: number;
  column: number;
  severity: 'error' | 'warning';
  source: 'tsc' | 'eslint';
  code?: string;
  message: string;
}

function normalizeRel(root: string, filePath: string): string {
  const abs = path.isAbsolute(filePath) ? filePath : path.resolve(root, filePath);
  return path.relative(root, abs).split(path.sep).join('/');
}

async function runTsc(root: string): Promise<IdeDiagnostic[]> {
  if (!fs.existsSync(path.join(root, 'tsconfig.json'))) return [];
  const localTsc = path.join(
    root,
    'node_modules',
    '.bin',
    process.platform === 'win32' ? 'tsc.cmd' : 'tsc'
  );
  if (!fs.existsSync(localTsc)) return [];

  let output = '';
  try {
    const res = await execFileAsync(localTsc, ['--noEmit', '--pretty', 'false'], {
      cwd: root,
      timeout: 30000,
      shell: process.platform === 'win32',
      maxBuffer: 4 * 1024 * 1024,
    });
    output = `${res.stdout || ''}\n${res.stderr || ''}`;
  } catch (err: unknown) {
    const e = err as { stdout?: string; stderr?: string };
    output = `${e.stdout || ''}\n${e.stderr || ''}`;
  }

  const diags: IdeDiagnostic[] = [];
  const regex = /^(.+?)\((\d+),(\d+)\):\s+(error|warning)\s+(TS\d+):\s+(.+)$/gm;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(output)) !== null) {
    diags.push({
      file: normalizeRel(root, match[1].trim()),
      line: Number(match[2]),
      column: Number(match[3]),
      severity: match[4] === 'warning' ? 'warning' : 'error',
      source: 'tsc',
      code: match[5],
      message: match[6].trim(),
    });
    if (diags.length >= 150) break;
  }
  return diags;
}

async function runEslint(root: string): Promise<IdeDiagnostic[]> {
  const hasConfig = [
    'eslint.config.mjs',
    'eslint.config.js',
    'eslint.config.ts',
    '.eslintrc.json',
    '.eslintrc.js',
  ].some((f) => fs.existsSync(path.join(root, f)));
  if (!hasConfig) return [];

  const localEslint = path.join(
    root,
    'node_modules',
    '.bin',
    process.platform === 'win32' ? 'eslint.cmd' : 'eslint'
  );
  if (!fs.existsSync(localEslint)) return [];

  let stdout = '';
  try {
    const res = await execFileAsync(localEslint, ['.', '--format', 'json'], {
      cwd: root,
      timeout: 30000,
      shell: process.platform === 'win32',
      maxBuffer: 8 * 1024 * 1024,
    });
    stdout = res.stdout || '';
  } catch (err: unknown) {
    const e = err as { stdout?: string };
    stdout = e.stdout || '';
  }

  try {
    const startIdx = stdout.indexOf('[');
    if (startIdx === -1) return [];
    const parsed = JSON.parse(stdout.slice(startIdx)) as Array<{
      filePath: string;
      messages: Array<{
        line?: number;
        column?: number;
        severity?: number;
        ruleId?: string | null;
        message: string;
      }>;
    }>;

    const diags: IdeDiagnostic[] = [];
    for (const fileEntry of parsed) {
      const rel = normalizeRel(root, fileEntry.filePath);
      for (const m of fileEntry.messages || []) {
        diags.push({
          file: rel,
          line: m.line || 1,
          column: m.column || 1,
          severity: m.severity === 2 ? 'error' : 'warning',
          source: 'eslint',
          code: m.ruleId || undefined,
          message: m.message,
        });
        if (diags.length >= 150) return diags;
      }
    }
    return diags;
  } catch {
    return [];
  }
}

export async function GET(request: Request) {
  const check = validateLocalRequest(request);
  if (!check.ok) return NextResponse.json({ error: check.error }, { status: check.status });

  const { searchParams } = new URL(request.url);
  const workspaceId = searchParams.get('workspaceId');
  if (!workspaceId) return NextResponse.json({ error: 'workspaceId required' }, { status: 400 });

  const workspace = await prisma.ideWorkspace.findUnique({ where: { id: workspaceId } });
  if (!workspace) return NextResponse.json({ error: 'Workspace not found' }, { status: 404 });

  const root = resolveWorkspacePath(workspace.rootPath, '.').realRoot;
  const [tscDiags, eslintDiags] = await Promise.all([runTsc(root), runEslint(root)]);

  return NextResponse.json({
    diagnostics: [...tscDiags, ...eslintDiags],
    counts: {
      tsc: tscDiags.length,
      eslint: eslintDiags.length,
    },
  });
}
