import { NextResponse } from 'next/server';
import { getIdeSession, validateLocalRequest } from '@/lib/ide/security';

export async function GET(request: Request) {
  const check = validateLocalRequest(request, { requireToken: false });
  if (!check.ok) {
    return NextResponse.json({ error: check.error }, { status: check.status });
  }

  const session = getIdeSession();
  return NextResponse.json(session);
}
