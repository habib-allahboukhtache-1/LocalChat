import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { prisma } from '@/lib/prisma';
import { resolveWorkspacePath } from './fsGuard';

export interface CheckpointFileEntry {
  relativePath: string;
  existed: boolean;
}

const CHECKPOINTS_ROOT = path.join(process.cwd(), '.localchat', 'checkpoints');

export async function createCheckpoint(params: {
  workspaceId: string;
  workspaceRoot: string;
  taskId?: string | null;
  label: string;
  relativePaths: string[];
}) {
  const checkpointId = crypto.randomUUID();
  const snapshotPath = path.join(CHECKPOINTS_ROOT, checkpointId);
  fs.mkdirSync(snapshotPath, { recursive: true });

  const uniquePaths = Array.from(new Set(params.relativePaths));
  const entries: CheckpointFileEntry[] = [];

  for (const rel of uniquePaths) {
    const resolved = resolveWorkspacePath(params.workspaceRoot, rel, { allowMissing: true });
    if (resolved.relativePath === '.' || resolved.relativePath.startsWith('.git/')) {
      continue;
    }

    const existed = fs.existsSync(resolved.resolvedPath) && fs.statSync(resolved.resolvedPath).isFile();
    if (existed) {
      const dest = path.join(snapshotPath, resolved.relativePath);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(resolved.resolvedPath, dest);
    }

    entries.push({
      relativePath: resolved.relativePath,
      existed,
    });
  }

  return prisma.ideCheckpoint.create({
    data: {
      id: checkpointId,
      workspaceId: params.workspaceId,
      taskId: params.taskId ?? null,
      label: params.label,
      snapshotPath,
      filesJson: JSON.stringify(entries),
    },
  });
}

export async function restoreCheckpoint(checkpointId: string) {
  const checkpoint = await prisma.ideCheckpoint.findUnique({
    where: { id: checkpointId },
    include: { workspace: true },
  });

  if (!checkpoint) {
    throw new Error('Checkpoint not found');
  }

  const entries = JSON.parse(checkpoint.filesJson) as CheckpointFileEntry[];
  const root = checkpoint.workspace.rootPath;

  for (const entry of entries) {
    const resolved = resolveWorkspacePath(root, entry.relativePath, { allowMissing: true });
    if (entry.existed) {
      const src = path.join(checkpoint.snapshotPath, entry.relativePath);
      if (fs.existsSync(src)) {
        fs.mkdirSync(path.dirname(resolved.resolvedPath), { recursive: true });
        fs.copyFileSync(src, resolved.resolvedPath);
      }
    } else if (fs.existsSync(resolved.resolvedPath)) {
      fs.unlinkSync(resolved.resolvedPath);
    }
  }

  return prisma.ideCheckpoint.update({
    where: { id: checkpoint.id },
    data: { restoredAt: new Date() },
  });
}
