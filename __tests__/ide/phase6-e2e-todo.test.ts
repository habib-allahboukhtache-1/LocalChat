import { describe, it, expect, afterAll } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';
import { prisma } from '@/lib/prisma';
import { providerManager } from '@/lib/providers';
import { getIdeSession } from '@/lib/ide/security';
import { createTaskId, runAgentTask, resolveTaskApproval, AgentEvent } from '@/lib/ide/agentRunner';

describe('IDE Phase 6: End-to-End Real To-Do App Build', () => {
  let emptyDir: string;
  let workspaceId: string | null = null;
  let staticServer: http.Server | null = null;

  afterAll(async () => {
    if (staticServer) staticServer.close();
    if (workspaceId) {
      await prisma.ideWorkspace.delete({ where: { id: workspaceId } }).catch(() => {});
    }
    if (emptyDir) {
      fs.rmSync(emptyDir, { recursive: true, force: true });
    }
  });

  it(
    'builds a working to-do web app in an empty folder using the local model and verifies it',
    async () => {
      const ollama = providerManager.getProvider('ollama');
      expect(ollama).toBeDefined();
      const online = await ollama!.detect();
      if (!online) {
        console.warn('[E2E] Ollama is offline; skipping live model test.');
        return;
      }

      const models = (await ollama!.listModels()).sort(
        (a, b) => (a.sizeBytes ?? Number.MAX_SAFE_INTEGER) - (b.sizeBytes ?? Number.MAX_SAFE_INTEGER)
      );
      expect(models.length).toBeGreaterThan(0);

      let chosenModel = models[0].id;
      for (const m of models) {
        if (ollama!.supportsTools && (await ollama!.supportsTools(m.id))) {
          chosenModel = m.id;
          break;
        }
      }
      console.log('[E2E] Using local model:', chosenModel);

      emptyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-todo-e2e-'));
      const ws = await prisma.ideWorkspace.create({
        data: { name: 'todo-e2e', rootPath: emptyDir },
      });
      workspaceId = ws.id;

      const taskId = createTaskId();
      await prisma.ideTask.create({
        data: {
          id: taskId,
          workspaceId: ws.id,
          title: 'Build To-Do Web App',
          mode: 'agent',
          status: 'queued',
          model: chosenModel,
          providerId: 'ollama',
          contextLength: 8192,
        },
      });

      const events: AgentEvent[] = [];
      await runAgentTask({
        taskId,
        workspaceId: ws.id,
        workspaceRoot: emptyDir,
        prompt:
          'Create a complete, self-contained To-Do web app in `index.html` inside this empty folder. Include an input box, an Add button, a list where items can be toggled complete and deleted, and clean dark styling. Use `create_file` to write `index.html`, then stop and report.',
        mode: 'agent',
        model: chosenModel,
        providerId: 'ollama',
        contextLength: 8192,
        maxSteps: 6,
        emit: (evt) => {
          events.push(evt);
          if (evt.type === 'approval_required') {
            // Deny shell commands in automated headless test so it finishes cleanly
            setTimeout(() => resolveTaskApproval(evt.taskId, false), 10);
          }
        },
      });

      const taskRecord = await prisma.ideTask.findUnique({
        where: { id: taskId },
        include: { artifacts: true, checkpoints: true },
      });

      console.log('[E2E] Task status:', taskRecord?.status);
      console.log('[E2E] Files in emptyDir:', fs.readdirSync(emptyDir));
      console.log('[E2E] Artifacts count:', taskRecord?.artifacts.length);

      expect(taskRecord?.status).toBe('completed');
      const indexPath = path.join(emptyDir, 'index.html');
      expect(fs.existsSync(indexPath)).toBe(true);
      const html = fs.readFileSync(indexPath, 'utf8');
      expect(html.toLowerCase()).toContain('<html');

      // Serve the generated app on 127.0.0.1 and verify with Playwright if browser is installed
      staticServer = http.createServer((req, res) => {
        const reqPath = req.url === '/' ? 'index.html' : req.url!.replace(/^\/+/, '');
        const file = path.join(emptyDir, reqPath);
        if (fs.existsSync(file) && fs.statSync(file).isFile()) {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(fs.readFileSync(file));
        } else {
          res.writeHead(404);
          res.end('Not found');
        }
      });
      await new Promise<void>((r) => staticServer!.listen(0, '127.0.0.1', r));
      const port = (staticServer.address() as { port: number }).port;

      // Test Playwright verification directly (including real user interaction)
      const { chromium } = await import('playwright');
      const browser = await chromium.launch({ headless: true });
      const page = await browser.newPage();
      const pageErrors: string[] = [];
      const consoleErrors: string[] = [];
      page.on('pageerror', (e) => pageErrors.push(e.message));
      page.on('console', (m) => {
        if (m.type() === 'error') consoleErrors.push(m.text());
      });

      await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'load' });
      const title = await page.title();

      // Try adding a todo item via the first text input + Enter/button
      const inputEl = page.locator('input[type="text"], input:not([type])').first();
      if ((await inputEl.count()) > 0) {
        await inputEl.fill('Buy local GPU');
        const addBtn = page.locator('button').first();
        if ((await addBtn.count()) > 0) {
          await addBtn.click();
        } else {
          await inputEl.press('Enter');
        }
      }

      const bodyText = await page.evaluate(() => document.body.innerText.trim());
      console.log(
        '[E2E] Playwright rendered title:',
        title,
        'bodyLen:',
        bodyText.length,
        'hasTodo:',
        bodyText.includes('Buy local GPU'),
        'errors:',
        pageErrors.length + consoleErrors.length
      );

      await browser.close();
      expect(pageErrors).toHaveLength(0);
      expect(consoleErrors).toHaveLength(0);
      expect(bodyText.length).toBeGreaterThan(0);

      // Ensure session token helper is valid
      expect(getIdeSession().token.length).toBeGreaterThanOrEqual(32);
    },
    180000
  );
});
