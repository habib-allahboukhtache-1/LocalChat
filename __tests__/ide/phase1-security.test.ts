import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { prisma } from '@/lib/prisma';
import { resolveWorkspacePath, WorkspaceEscapeError } from '@/lib/ide/fsGuard';
import { getIdeSession, validateLocalRequest } from '@/lib/ide/security';
import { createCheckpoint, restoreCheckpoint } from '@/lib/ide/checkpoints';

describe('IDE Phase 1: Security, fsGuard & Checkpoints', () => {
  let workspaceDir: string;
  let outsideDir: string;
  let workspaceId: string | null = null;

  beforeEach(() => {
    workspaceDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-ws-'));
    outsideDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-out-'));
    fs.writeFileSync(path.join(workspaceDir, 'hello.txt'), 'original');
    fs.writeFileSync(path.join(outsideDir, 'secret.txt'), 'top-secret');
  });

  afterEach(async () => {
    if (workspaceId) {
      await prisma.ideWorkspace.delete({ where: { id: workspaceId } }).catch(() => {});
      workspaceId = null;
    }
    fs.rmSync(workspaceDir, { recursive: true, force: true });
    fs.rmSync(outsideDir, { recursive: true, force: true });
  });

  it('blocks path traversal and absolute paths outside workspace', () => {
    expect(() => resolveWorkspacePath(workspaceDir, '../secret.txt')).toThrow(WorkspaceEscapeError);
    expect(() => resolveWorkspacePath(workspaceDir, outsideDir)).toThrow(WorkspaceEscapeError);
    expect(() =>
      resolveWorkspacePath(workspaceDir, path.join(outsideDir, 'secret.txt'), { allowMissing: true })
    ).toThrow(WorkspaceEscapeError);

    const valid = resolveWorkspacePath(workspaceDir, 'hello.txt');
    expect(valid.relativePath).toBe('hello.txt');
  });

  it('blocks symlink/junction escape outside workspace', () => {
    const linkPath = path.join(workspaceDir, 'escape-link');
    fs.symlinkSync(outsideDir, linkPath, process.platform === 'win32' ? 'junction' : 'dir');

    expect(() => resolveWorkspacePath(workspaceDir, 'escape-link/secret.txt')).toThrow(
      WorkspaceEscapeError
    );
    expect(() =>
      resolveWorkspacePath(workspaceDir, 'escape-link/new-file.txt', { allowMissing: true })
    ).toThrow(WorkspaceEscapeError);
  });

  it('allows creating missing nested paths inside workspace', () => {
    const resolved = resolveWorkspacePath(workspaceDir, 'src/components/App.tsx', {
      allowMissing: true,
    });
    expect(resolved.relativePath).toBe('src/components/App.tsx');
  });

  it('validates Host, Origin, and x-ide-token', () => {
    const session = getIdeSession();

    const badHost = new Request('http://evil.com/api/ide/files', {
      headers: { host: 'evil.com', 'x-ide-token': session.token },
    });
    expect(validateLocalRequest(badHost).ok).toBe(false);

    const badOrigin = new Request('http://127.0.0.1:3000/api/ide/files', {
      headers: {
        host: '127.0.0.1:3000',
        origin: 'https://evil.com',
        'x-ide-token': session.token,
      },
    });
    expect(validateLocalRequest(badOrigin).ok).toBe(false);

    const badToken = new Request('http://127.0.0.1:3000/api/ide/files', {
      headers: { host: '127.0.0.1:3000', origin: 'http://localhost:3000', 'x-ide-token': 'wrong' },
    });
    expect(validateLocalRequest(badToken).ok).toBe(false);

    const validReq = new Request('http://127.0.0.1:3000/api/ide/files', {
      headers: {
        host: '127.0.0.1:3000',
        origin: 'http://127.0.0.1:3000',
        'x-ide-token': session.token,
      },
    });
    expect(validateLocalRequest(validReq).ok).toBe(true);
  });

  it('creates and restores checkpoints without touching git history', async () => {
    const ws = await prisma.ideWorkspace.create({
      data: { name: 'test-ws', rootPath: workspaceDir },
    });
    workspaceId = ws.id;

    const cp = await createCheckpoint({
      workspaceId: ws.id,
      workspaceRoot: workspaceDir,
      label: 'Before edit',
      relativePaths: ['hello.txt', 'created.txt'],
    });

    // Mutate workspace
    fs.writeFileSync(path.join(workspaceDir, 'hello.txt'), 'modified');
    fs.writeFileSync(path.join(workspaceDir, 'created.txt'), 'new file');

    await restoreCheckpoint(cp.id);

    expect(fs.readFileSync(path.join(workspaceDir, 'hello.txt'), 'utf8')).toBe('original');
    expect(fs.existsSync(path.join(workspaceDir, 'created.txt'))).toBe(false);
  });
});
