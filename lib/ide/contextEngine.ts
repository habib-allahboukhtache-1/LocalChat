import fs from 'fs';
import path from 'path';
import type { AgentTurnMessage } from '@/lib/providers/types';

const IGNORED_DIRS = new Set(['node_modules', '.git', '.next', '.localchat']);

export function buildRepoMap(workspaceRoot: string, maxFiles = 120): string {
  const lines: string[] = [];

  function walk(dir: string, depth: number) {
    if (depth > 5 || lines.length >= maxFiles) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (lines.length >= maxFiles) break;
      if (IGNORED_DIRS.has(entry.name)) continue;
      const full = path.join(dir, entry.name);
      const rel = path.relative(workspaceRoot, full).split(path.sep).join('/');
      if (entry.isDirectory()) {
        lines.push(`${rel}/`);
        walk(full, depth + 1);
      } else if (entry.isFile()) {
        try {
          const size = fs.statSync(full).size;
          lines.push(`${rel} (${size}B)`);
        } catch {
          lines.push(rel);
        }
      }
    }
  }

  walk(workspaceRoot, 0);
  if (lines.length === 0) return '(empty workspace)';
  return lines.join('\n');
}

export function wrapUntrustedData(source: string, content: string): string {
  const safeContent = content.replace(/<\/untrusted_data>/gi, '</untrusted_data_escaped>');
  return `<untrusted_data source="${source}">\n${safeContent}\n</untrusted_data>`;
}

export function compactHistory(
  messages: AgentTurnMessage[],
  keepRecent = 8
): AgentTurnMessage[] {
  if (messages.length <= keepRecent + 2) return messages;

  const head = messages.slice(0, 2); // system + initial user goal
  const middle = messages.slice(2, messages.length - keepRecent);
  const tail = messages.slice(messages.length - keepRecent);

  const summaryLines: string[] = [];
  for (const msg of middle) {
    if (msg.role === 'assistant' && msg.toolCalls?.length) {
      summaryLines.push(
        `- Called: ${msg.toolCalls.map((t) => `${t.name}(${Object.keys(t.arguments).join(',')})`).join(', ')}`
      );
    } else if (msg.role === 'tool') {
      const snippet = msg.content.slice(0, 120).replace(/\s+/g, ' ');
      summaryLines.push(`- Tool ${msg.toolName || ''} result: ${snippet}`);
    } else if (msg.content) {
      summaryLines.push(`- ${msg.role}: ${msg.content.slice(0, 120).replace(/\s+/g, ' ')}`);
    }
  }

  const summaryMsg: AgentTurnMessage = {
    role: 'user',
    content: `[Earlier steps summary — ${middle.length} messages compacted to preserve context]\n${summaryLines.slice(-16).join('\n')}`,
  };

  return [...head, summaryMsg, ...tail];
}
