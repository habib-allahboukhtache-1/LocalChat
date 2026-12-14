import { NextResponse } from 'next/server';
import { providerManager } from '@/lib/providers';
import { validateLocalRequest } from '@/lib/ide/security';

export async function POST(request: Request) {
  const check = validateLocalRequest(request);
  if (!check.ok) return NextResponse.json({ error: check.error }, { status: check.status });

  try {
    const { model, providerId } = await request.json();
    const provider = providerManager.getProvider(providerId || 'ollama');
    if (!provider) {
      return NextResponse.json({ supportsTools: false, reason: 'Provider not found' });
    }
    const supportsTools = provider.supportsTools ? await provider.supportsTools(model) : false;
    return NextResponse.json({ supportsTools });
  } catch (err: unknown) {
    return NextResponse.json(
      { supportsTools: false, reason: err instanceof Error ? err.message : 'Check failed' },
      { status: 500 }
    );
  }
}
