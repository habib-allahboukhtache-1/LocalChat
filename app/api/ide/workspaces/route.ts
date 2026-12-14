import fs from 'fs';
import path from 'path';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { validateLocalRequest } from '@/lib/ide/security';

export async function GET(request: Request) {
  const check = validateLocalRequest(request);
  if (!check.ok) {
    return NextResponse.json({ error: check.error }, { status: check.status });
  }

  const workspaces = await prisma.ideWorkspace.findMany({
    orderBy: { lastOpenedAt: 'desc' },
    take: 20,
  });
  return NextResponse.json({ workspaces });
}

export async function POST(request: Request) {
  const check = validateLocalRequest(request);
  if (!check.ok) {
    return NextResponse.json({ error: check.error }, { status: check.status });
  }

  try {
    const body = await request.json();
    const rawPath = String(body?.rootPath || '').trim();
    if (!rawPath) {
      return NextResponse.json({ error: 'rootPath is required' }, { status: 400 });
    }

    const resolved = fs.realpathSync(rawPath);
    if (!fs.statSync(resolved).isDirectory()) {
      return NextResponse.json({ error: 'Path is not a directory' }, { status: 400 });
    }

    const name = path.basename(resolved) || resolved;
    const workspace = await prisma.ideWorkspace.upsert({
      where: { rootPath: resolved },
      update: { lastOpenedAt: new Date(), name },
      create: { rootPath: resolved, name },
    });

    return NextResponse.json({ workspace });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to open workspace';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
