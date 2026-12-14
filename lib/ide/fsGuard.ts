import fs from 'fs';
import path from 'path';

export class WorkspaceEscapeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WorkspaceEscapeError';
  }
}

export interface ResolvedWorkspacePath {
  realRoot: string;
  resolvedPath: string;
  relativePath: string;
}

function isInsideRoot(realRoot: string, target: string): boolean {
  const normalizedRoot = process.platform === 'win32' ? realRoot.toLowerCase() : realRoot;
  const normalizedTarget = process.platform === 'win32' ? target.toLowerCase() : target;
  return (
    normalizedTarget === normalizedRoot ||
    normalizedTarget.startsWith(normalizedRoot + path.sep)
  );
}

export function resolveWorkspacePath(
  workspaceRoot: string,
  targetPath: string,
  options: { allowMissing?: boolean } = {}
): ResolvedWorkspacePath {
  const { allowMissing = false } = options;

  if (!workspaceRoot || workspaceRoot.includes('\0') || targetPath.includes('\0')) {
    throw new WorkspaceEscapeError('Invalid path');
  }

  let realRoot: string;
  try {
    realRoot = fs.realpathSync(workspaceRoot);
  } catch {
    throw new WorkspaceEscapeError('Workspace root does not exist');
  }

  const rootStat = fs.statSync(realRoot);
  if (!rootStat.isDirectory()) {
    throw new WorkspaceEscapeError('Workspace root is not a directory');
  }

  const cleanTarget = targetPath === '' ? '.' : targetPath;
  const candidate = path.resolve(realRoot, cleanTarget);

  if (!isInsideRoot(realRoot, candidate)) {
    throw new WorkspaceEscapeError(`Path escapes workspace: ${targetPath}`);
  }

  // Check if candidate (or a symlink at candidate) exists
  let exists = false;
  try {
    fs.lstatSync(candidate);
    exists = true;
  } catch {
    exists = false;
  }

  if (exists) {
    let realCandidate: string;
    try {
      realCandidate = fs.realpathSync(candidate);
    } catch {
      throw new WorkspaceEscapeError(`Broken or unreadable symlink: ${targetPath}`);
    }
    if (!isInsideRoot(realRoot, realCandidate)) {
      throw new WorkspaceEscapeError(`Symlink escapes workspace: ${targetPath}`);
    }
    const rel = path.relative(realRoot, realCandidate).split(path.sep).join('/');
    return { realRoot, resolvedPath: realCandidate, relativePath: rel || '.' };
  }

  if (!allowMissing) {
    throw new WorkspaceEscapeError(`Path does not exist: ${targetPath}`);
  }

  // Walk up to nearest existing ancestor and ensure no symlink in the chain escapes realRoot
  let ancestor = path.dirname(candidate);
  const missingParts: string[] = [path.basename(candidate)];

  while (true) {
    try {
      fs.lstatSync(ancestor);
      break;
    } catch {
      const parent = path.dirname(ancestor);
      if (parent === ancestor) {
        throw new WorkspaceEscapeError(`No existing ancestor for: ${targetPath}`);
      }
      missingParts.unshift(path.basename(ancestor));
      ancestor = parent;
    }
  }

  const realAncestor = fs.realpathSync(ancestor);
  if (!isInsideRoot(realRoot, realAncestor)) {
    throw new WorkspaceEscapeError(`Ancestor symlink escapes workspace: ${targetPath}`);
  }

  const finalPath = path.join(realAncestor, ...missingParts);
  const rel = path.relative(realRoot, finalPath).split(path.sep).join('/');
  return { realRoot, resolvedPath: finalPath, relativePath: rel || '.' };
}
