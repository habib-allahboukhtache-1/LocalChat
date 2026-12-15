import fs from 'fs';
import os from 'os';
import path from 'path';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { validateLocalRequest } from '@/lib/ide/security';

function getWindowsDrives(): string[] {
  const drives: string[] = [];
  for (let code = 65; code <= 90; code++) {
    const drive = `${String.fromCharCode(code)}:\\`;
    try {
      if (fs.existsSync(drive)) drives.push(drive);
    } catch {}
  }
  return drives;
}

export async function GET(request: Request) {
  const check = validateLocalRequest(request);
  if (!check.ok) return NextResponse.json({ error: check.error }, { status: check.status });

  const { searchParams } = new URL(request.url);
  const rawPath = (searchParams.get('path') || '').trim();
  const homeDir = os.homedir();

  if (!rawPath) {
    const roots =
      process.platform === 'win32'
        ? getWindowsDrives().map((d) => ({ name: d, path: d }))
        : [{ name: '/', path: '/' }];

    const quick = [
      { name: 'Home', path: homeDir },
      { name: 'Desktop', path: path.join(homeDir, 'Desktop') },
      { name: 'Documents', path: path.join(homeDir, 'Documents') },
    ].filter((q) => fs.existsSync(q.path));

    return NextResponse.json({
      currentPath: homeDir,
      parentPath: path.dirname(homeDir),
      quick,
      roots,
      dirs: listSubdirs(homeDir),
    });
  }

  try {
    const resolved = fs.realpathSync(rawPath);
    if (!fs.statSync(resolved).isDirectory()) {
      return NextResponse.json({ error: 'Not a directory' }, { status: 400 });
    }
    const parent = path.dirname(resolved);
    return NextResponse.json({
      currentPath: resolved,
      parentPath: parent !== resolved ? parent : null,
      dirs: listSubdirs(resolved),
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Cannot browse path' },
      { status: 400 }
    );
  }
}

function listSubdirs(dirPath: string) {
  try {
    const entries = fs.readdirSync(dirPath, { withFileTypes: true });
    return entries
      .filter((e) => e.isDirectory() && !e.name.startsWith('.'))
      .map((e) => ({
        name: e.name,
        path: path.join(dirPath, e.name),
      }))
      .sort((a, b) => a.name.localeCompare(b.name))
      .slice(0, 120);
  } catch {
    return [];
  }
}

export async function POST(request: Request) {
  const check = validateLocalRequest(request);
  if (!check.ok) return NextResponse.json({ error: check.error }, { status: check.status });

  try {
    const { parentPath, projectName } = await request.json();
    const cleanName = String(projectName || '')
      .trim()
      .replace(/[<>:"/\\|?*]/g, '-');
    if (!parentPath || !cleanName) {
      return NextResponse.json(
        { error: 'parentPath and projectName are required' },
        { status: 400 }
      );
    }

    const realParent = fs.realpathSync(String(parentPath));
    if (!fs.statSync(realParent).isDirectory()) {
      return NextResponse.json({ error: 'Parent path is not a directory' }, { status: 400 });
    }

    const projectDir = path.join(realParent, cleanName);
    if (!fs.existsSync(projectDir)) {
      fs.mkdirSync(projectDir, { recursive: true });
    }

    const workspace = await prisma.ideWorkspace.upsert({
      where: { rootPath: projectDir },
      update: { lastOpenedAt: new Date(), name: cleanName },
      create: { rootPath: projectDir, name: cleanName },
    });

    return NextResponse.json({ workspace });
  } catch (err: unknown) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to create project' },
      { status: 400 }
    );
  }
}
