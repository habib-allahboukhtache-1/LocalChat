import { NextResponse } from 'next/server';
import { providerManager } from '@/lib/providers';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const providerId = searchParams.get('id');

  // If ?id=... is provided, probe just that single provider (for progressive startup scanning)
  if (providerId) {
    const provider = providerManager.getProvider(providerId);
    if (!provider) {
      return NextResponse.json({ error: 'Provider not found' }, { status: 404 });
    }
    try {
      const models = await provider.listModels();
      return NextResponse.json({
        id: provider.id,
        name: provider.name,
        online: true,
        models,
      });
    } catch {
      return NextResponse.json({
        id: provider.id,
        name: provider.name,
        online: false,
        models: [],
      });
    }
  }

  // Otherwise return the registered provider list
  const providers = providerManager.getAllProviders().map((p) => ({
    id: p.id,
    name: p.name,
  }));
  return NextResponse.json({ providers });
}
