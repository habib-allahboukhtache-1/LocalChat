import type { ToolCall, ToolDefinition } from '@/lib/providers/types';

export type AgentMode = 'ask' | 'plan' | 'agent';

export const ALL_IDE_TOOLS: ToolDefinition[] = [
  {
    type: 'function',
    function: {
      name: 'list_files',
      description: 'List files and directories inside the workspace (relative path, default ".").',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'Relative directory path inside workspace' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'read_file',
      description: 'Read a file from the workspace. Use startLine and endLine to read only needed parts.',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'Relative file path inside workspace' },
          startLine: { type: 'number', description: '1-based start line (optional)' },
          endLine: { type: 'number', description: '1-based end line (optional)' },
        },
        required: ['path'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_files',
      description: 'Search for text across workspace files.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Text to search for' },
        },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'edit_file',
      description: 'Apply a targeted patch to an existing file by replacing an exact target string with replacement.',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'Relative file path' },
          target: { type: 'string', description: 'Exact existing text to replace' },
          replacement: { type: 'string', description: 'Replacement text' },
        },
        required: ['path', 'target', 'replacement'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_file',
      description: 'Create a new file (or overwrite an empty file) with the given content.',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'Relative file path' },
          content: { type: 'string', description: 'Full file content' },
        },
        required: ['path', 'content'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'delete_file',
      description: 'Delete a file inside the workspace.',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'Relative file path' },
        },
        required: ['path'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'run_command',
      description: 'Propose a shell command to run in the workspace. Requires explicit user approval before execution.',
      parameters: {
        type: 'object',
        properties: {
          command: { type: 'string', description: 'Shell command to execute' },
        },
        required: ['command'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'read_errors',
      description: 'Read recent preview server logs and browser console errors from the running app.',
      parameters: {
        type: 'object',
        properties: {},
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'open_preview',
      description: 'Start or open the live web app preview server (requires user approval for command execution).',
      parameters: {
        type: 'object',
        properties: {
          command: { type: 'string', description: 'Command to start the local web server' },
          previewUrl: { type: 'string', description: 'Local URL where the server listens (e.g. http://127.0.0.1:4173)' },
        },
        required: ['command', 'previewUrl'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'check_preview',
      description: 'Open the local preview URL in headless Playwright, run optional interactions, and return console errors, DOM text, and a screenshot.',
      parameters: {
        type: 'object',
        properties: {
          targetUrl: { type: 'string', description: 'Optional localhost URL to check' },
          actions: {
            type: 'array',
            description: 'Optional UI actions to run before capturing text & screenshot',
            items: {
              type: 'object',
              properties: {
                type: { type: 'string', enum: ['fill', 'click', 'wait'] },
                selector: { type: 'string' },
                value: { type: 'string' },
                ms: { type: 'number' },
              },
            },
          },
        },
      },
    },
  },
];

const READ_ONLY_TOOL_NAMES = new Set(['list_files', 'read_file', 'search_files', 'read_errors']);

export function getToolsForMode(mode: AgentMode): ToolDefinition[] {
  if (mode === 'ask' || mode === 'plan') {
    return ALL_IDE_TOOLS.filter((t) => READ_ONLY_TOOL_NAMES.has(t.function.name));
  }
  return ALL_IDE_TOOLS;
}

export function validateToolCall(
  call: ToolCall,
  allowedTools: ToolDefinition[]
): { ok: true } | { ok: false; error: string } {
  if (call.malformedError) {
    return { ok: false, error: `Malformed tool arguments: ${call.malformedError}` };
  }

  const def = allowedTools.find((t) => t.function.name === call.name);
  if (!def) {
    return { ok: false, error: `Tool "${call.name}" is not available in the current mode` };
  }

  const args = call.arguments || {};
  const required = (def.function.parameters.required as string[] | undefined) || [];
  for (const field of required) {
    if (args[field] === undefined || args[field] === null || args[field] === '') {
      return { ok: false, error: `Missing required argument "${field}" for tool "${call.name}"` };
    }
  }

  if ((call.name === 'read_file' || call.name === 'edit_file' || call.name === 'create_file' || call.name === 'delete_file') && typeof args.path !== 'string') {
    return { ok: false, error: `"path" must be a string` };
  }
  if (call.name === 'edit_file' && (typeof args.target !== 'string' || typeof args.replacement !== 'string')) {
    return { ok: false, error: `"target" and "replacement" must be strings` };
  }
  if (call.name === 'create_file' && typeof args.content !== 'string') {
    return { ok: false, error: `"content" must be a string` };
  }
  if (call.name === 'run_command' && typeof args.command !== 'string') {
    return { ok: false, error: `"command" must be a string` };
  }

  return { ok: true };
}
