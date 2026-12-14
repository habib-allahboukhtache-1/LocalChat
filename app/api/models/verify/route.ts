import { NextResponse } from 'next/server';
import { providerManager } from '@/lib/providers';

export async function POST(request: Request) {
  try {
    const { model, providerId } = await request.json();

    if (!model) {
      return NextResponse.json({ error: 'Model name is required' }, { status: 400 });
    }

    const targetProviderId = providerId || 'ollama';
    const provider = providerManager.getProvider(targetProviderId);
    
    if (!provider) {
      return NextResponse.json({ exists: false, error: 'Provider not found' });
    }

    const exists = await provider.verifyModel(model);
    return NextResponse.json({ exists });
  } catch (error) {
    console.error('Error verifying model:', error);
    return NextResponse.json({ error: 'Failed to verify model' }, { status: 500 });
  }
}
