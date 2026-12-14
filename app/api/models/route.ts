import { NextResponse } from 'next/server';
import { providerManager } from '@/lib/providers';

export async function GET() {
  try {
    const models = await providerManager.listModels();
    
    // Group them or just return them as is, the frontend can group them
    // Let's just return the flat list to match the old shape but with providerId
    return NextResponse.json({ models });
  } catch (error) {
    console.error('Error fetching models:', error);
    return NextResponse.json(
      { error: 'Failed to fetch models from any provider' },
      { status: 500 }
    );
  }
}
