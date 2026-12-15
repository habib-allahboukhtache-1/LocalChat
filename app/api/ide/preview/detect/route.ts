import fs from 'fs';
import path from 'path';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { validateLocalRequest } from '@/lib/ide/security';
import { resolveWorkspacePath } from '@/lib/ide/fsGuard';

export async function GET(request: Request) {
  const check = validateLocalRequest(request);
  if (!check.ok) return NextResponse.json({ error: check.error }, { status: check.status });

  const { searchParams } = new URL(request.url);
  const workspaceId = searchParams.get('workspaceId');
  if (!workspaceId) return NextResponse.json({ error: 'workspaceId required' }, { status: 400 });

  const workspace = await prisma.ideWorkspace.findUnique({ where: { id: workspaceId } });
  if (!workspace) return NextResponse.json({ error: 'Workspace not found' }, { status: 404 });

  const root = resolveWorkspacePath(workspace.rootPath, '.').realRoot;
  const pkgPath = path.join(root, 'package.json');

  if (fs.existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
        scripts?: Record<string, string>;
      };
      const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };

      if (deps.next) {
        return NextResponse.json({
          projectType: 'nextjs',
          label: 'Next.js',
          commandTemplate: 'npx next dev -p {PORT}',
          preferredPort: 3100,
        });
      }
      if (deps.vite) {
        return NextResponse.json({
          projectType: 'vite',
          label: 'Vite',
          commandTemplate: 'npx vite --port {PORT} --host 127.0.0.1',
          preferredPort: 5173,
        });
      }
      if (pkg.scripts?.dev) {
        return NextResponse.json({
          projectType: 'other',
          label: 'Node (dev)',
          commandTemplate: 'npm run dev',
          preferredPort: 3001,
        });
      }
      if (pkg.scripts?.start) {
        return NextResponse.json({
          projectType: 'other',
          label: 'Node (start)',
          commandTemplate: 'npm start',
          preferredPort: 3001,
        });
      }
    } catch {}
  }

  if (fs.existsSync(path.join(root, 'index.html'))) {
    return NextResponse.json({
      projectType: 'static',
      label: 'Static HTML',
      commandTemplate: 'builtin:static',
      preferredPort: 4173,
    });
  }

  return NextResponse.json({
    projectType: 'static',
    label: 'Static',
    commandTemplate: 'builtin:static',
    preferredPort: 4173,
  });
}
