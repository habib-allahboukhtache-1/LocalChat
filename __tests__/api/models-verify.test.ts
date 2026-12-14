import { describe, it, expect, vi, beforeEach } from 'vitest';
import { POST } from '@/app/api/models/verify/route';

describe('POST /api/models/verify', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('returns exists: true for a valid model', async () => {
    // Mock fetch to simulate Ollama successfully responding to /api/show
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({}),
    });

    const request = new Request('http://localhost:3000/api/models/verify', {
      method: 'POST',
      body: JSON.stringify({ model: 'llama3', providerId: 'ollama' }),
    });

    const response = await POST(request);
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.exists).toBe(true);
    expect(global.fetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/show'),
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('returns exists: false for a nonexistent model', async () => {
    // Mock fetch to simulate Ollama returning 404
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 404,
      statusText: 'Not Found',
      text: async () => 'model not found',
    });

    const request = new Request('http://localhost:3000/api/models/verify', {
      method: 'POST',
      body: JSON.stringify({ model: 'fake-model-123', providerId: 'ollama' }),
    });

    const response = await POST(request);
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.exists).toBe(false);
  });

  it('returns 400 if model name is missing', async () => {
    const request = new Request('http://localhost:3000/api/models/verify', {
      method: 'POST',
      body: JSON.stringify({ providerId: 'ollama' }),
    });

    const response = await POST(request);
    const data = await response.json();

    expect(response.status).toBe(400);
    expect(data.error).toBe('Model name is required');
  });
});
