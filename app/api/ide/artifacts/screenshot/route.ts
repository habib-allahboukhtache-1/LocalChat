import fs from 'fs';
import path from 'path';
import { NextResponse } from 'next/server';
import { validateLocalRequest } from '@/lib/ide/security';

const ARTIFACTS_DIR = path.join(process.cwd(), '.localchat', 'artifacts');

export async function GET(request: Request) {
  const check = validateLocalRequest(request, { requireToken: false });
  if (!check.ok) return NextResponse.json({ error: check.error }, { status: check.status });

  const { searchParams } = new URL(request.url);
  const file = String(searchParams.get('file') || '');
  if (!/^preview-\d+\.png$/.test(file)) {
    return NextResponse.json({ error: 'Invalid artifact filename' }, { status: 400 });
  }

  const fullPath = path.join(ARTIFACTS_DIR, file);
  if (!fs.existsSync(fullPath)) {
    return NextResponse.json({ error: 'Screenshot not found' }, { status: 404 });
  }

  const buf = fs.readFileSync(fullPath);
  return new Response(buf, {
    headers: { 'Content-Type': 'image/png', 'Cache-Control': 'no-cache' },
  });
}
