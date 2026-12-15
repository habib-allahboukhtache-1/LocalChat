'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Play,
  Square,
  AlertTriangle,
  Check,
  X,
  RotateCcw,
  FileDiff,
  Camera,
  ClipboardList,
  Wrench,
  ChevronRight,
  Brain,
  Sparkles,
  ShieldAlert,
} from 'lucide-react';
import type { AgentMode } from '@/lib/ide/tools';
import type { AgentCorePhase, AgentEvent } from '@/lib/ide/agentRunner';
import type { ModelInfo } from '@/lib/providers/types';

export interface AgentTelemetry {
  model: string;
  contextUsed: number | null;
  contextMax: number;
  tokensPerSec: number | null;
}

interface AgentPanelProps {
  workspaceId: string | null;
  token: string | null;
  onWorkspaceMutated: () => void;
  onPreviewUrlChange: (url: string) => void;
  onCorePhaseChange?: (phase: AgentCorePhase) => void;
  onFileTouched?: (filePath: string, action: 'read' | 'write') => void;
  onOutputLog?: (line: string) => void;
  onProblemDetected?: (msg: string) => void;
  onTelemetryChange?: (telemetry: AgentTelemetry) => void;
}

interface StepTimelineItem {
  step: number;
  calls: Array<{ name: string; args: string; result?: string; ok?: boolean }>;
  assistantText?: string;
}

interface ArtifactItem {
  id?: string;
  kind: string;
  title: string;
  content: string;
}

interface ParsedDiff {
  action?: string;
  path?: string;
  status: 'pending' | 'accepted' | 'rejected';
  diffText: string;
}

interface CheckpointItem {
  id: string;
  label: string;
  createdAt: string;
  restoredAt: string | null;
}

const ACTIVE_TASK_KEY = 'localchat_ide_active_task';

const STARTER_TASKS: Array<{ title: string; subtitle: string; prompt: string; mode: AgentMode }> = [
  {
    title: 'Explain this project',
    subtitle: 'Map entry points, stack & architecture',
    prompt: 'Explain this project architecture, key directories, and entry points.',
    mode: 'ask',
  },
  {
    title: 'Fix the build',
    subtitle: 'Check diagnostics & repair errors',
    prompt: 'Inspect the project for build, TypeScript, or lint errors and fix them.',
    mode: 'agent',
  },
  {
    title: 'Add a feature',
    subtitle: 'Plan & implement a new capability',
    prompt: 'Propose and implement a useful small feature or UI improvement for this project.',
    mode: 'plan',
  },
  {
    title: 'Review for bugs',
    subtitle: 'Audit edge cases & error handling',
    prompt: 'Review the main source files for potential bugs, unhandled errors, or edge cases.',
    mode: 'ask',
  },
];

function splitThoughtAndReply(text: string): { thought: string | null; reply: string } {
  const match = text.match(/<think>([\s\S]*?)<\/think>/i);
  if (!match) return { thought: null, reply: text };
  const thought = match[1].trim();
  const reply = text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  return { thought: thought || null, reply };
}

function parseDiffContent(content: string): ParsedDiff {
  try {
    const parsed = JSON.parse(content);
    if (parsed && typeof parsed.diffText === 'string') {
      return {
        action: parsed.action,
        path: parsed.path,
        status: parsed.status || 'pending',
        diffText: parsed.diffText,
      };
    }
  } catch {}
  return { status: 'pending', diffText: content };
}

export default function AgentPanel({
  workspaceId,
  token,
  onWorkspaceMutated,
  onPreviewUrlChange,
  onCorePhaseChange,
  onFileTouched,
  onOutputLog,
  onProblemDetected,
  onTelemetryChange,
}: AgentPanelProps) {
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [selectedModel, setSelectedModel] = useState<string>('');
  const [selectedProvider, setSelectedProvider] = useState<string>('ollama');
  const [supportsTools, setSupportsTools] = useState<boolean | null>(null);
  const [contextLength, setContextLength] = useState<number>(16384);
  const [mode, setMode] = useState<AgentMode>('agent');

  const [prompt, setPrompt] = useState('');
  const [isRunning, setIsRunning] = useState(false);
  const [activeTaskId, setActiveTaskId] = useState<string | null>(null);
  const [stepInfo, setStepInfo] = useState<{ step: number; maxSteps: number } | null>(null);
  const [contextUsage, setContextUsage] = useState<{ used: number; max: number } | null>(null);
  const [tokensPerSec, setTokensPerSec] = useState<number | null>(null);
  const runStartRef = useRef<number | null>(null);
  const outputCharsRef = useRef<number>(0);

  useEffect(() => {
    if (isRunning) {
      runStartRef.current = Date.now();
    }
  }, [isRunning]);

  useEffect(() => {
    onTelemetryChange?.({
      model: selectedModel,
      contextUsed: contextUsage?.used ?? null,
      contextMax: contextUsage?.max ?? contextLength,
      tokensPerSec,
    });
  }, [selectedModel, contextUsage, contextLength, tokensPerSec, onTelemetryChange]);

  const [pendingApproval, setPendingApproval] = useState<{
    taskId: string;
    tool: string;
    command: string;
    previewUrl?: string;
  } | null>(null);

  const [subTab, setSubTab] = useState<'run' | 'artifacts' | 'checkpoints'>('run');
  const [timeline, setTimeline] = useState<StepTimelineItem[]>([]);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [errorNote, setErrorNote] = useState<string | null>(null);
  const [artifacts, setArtifacts] = useState<ArtifactItem[]>([]);
  const [checkpoints, setCheckpoints] = useState<CheckpointItem[]>([]);
  const [pendingPlanText, setPendingPlanText] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    fetch('/api/models')
      .then((r) => r.json())
      .then((data) => {
        const list: ModelInfo[] = data.models || [];
        setModels(list);
        if (list.length > 0 && !selectedModel) {
          setSelectedModel(list[0].id);
          setSelectedProvider(list[0].providerId);
        }
      })
      .catch(console.error);
  }, [selectedModel]);

  useEffect(() => {
    if (!selectedModel || !token) return;
    fetch('/api/ide/models/capabilities', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-ide-token': token },
      body: JSON.stringify({ model: selectedModel, providerId: selectedProvider }),
    })
      .then((r) => r.json())
      .then((d) => setSupportsTools(Boolean(d.supportsTools)))
      .catch(() => setSupportsTools(null));
  }, [selectedModel, selectedProvider, token]);

  const loadCheckpoints = useCallback(async () => {
    if (!workspaceId || !token) return;
    const res = await fetch(`/api/ide/checkpoints?workspaceId=${encodeURIComponent(workspaceId)}`, {
      headers: { 'x-ide-token': token },
    });
    if (res.ok) {
      const data = await res.json();
      setCheckpoints(data.checkpoints || []);
    }
  }, [workspaceId, token]);

  useEffect(() => {
    const t = setTimeout(() => {
      loadCheckpoints();
    }, 0);
    return () => clearTimeout(t);
  }, [loadCheckpoints]);

  const processEvent = useCallback(
    (evt: AgentEvent | { type: 'task_created'; taskId: string }) => {
      if (evt.type === 'task_created') {
        setActiveTaskId(evt.taskId);
        try {
          localStorage.setItem(ACTIVE_TASK_KEY, evt.taskId);
        } catch {}
      } else if (evt.type === 'core_state') {
        onCorePhaseChange?.(evt.phase);
      } else if (evt.type === 'touched_file') {
        onFileTouched?.(evt.path, evt.action);
      } else if (evt.type === 'step') {
        setStepInfo({ step: evt.step, maxSteps: evt.maxSteps });
        setTimeline((prev) => {
          if (prev.some((s) => s.step === evt.step)) return prev;
          return [...prev, { step: evt.step, calls: [] }];
        });
      } else if (evt.type === 'assistant') {
        onOutputLog?.(`[assistant] ${evt.content.slice(0, 140)}`);
        outputCharsRef.current += evt.content.length;
        if (runStartRef.current) {
          const elapsedSec = Math.max(0.25, (Date.now() - runStartRef.current) / 1000);
          setTokensPerSec(Math.max(1, (outputCharsRef.current / 4) / elapsedSec));
        }
        setTimeline((prev) => {
          if (prev.length === 0) return [{ step: 1, calls: [], assistantText: evt.content }];
          const copy = [...prev];
          const last = copy[copy.length - 1];
          copy[copy.length - 1] = { ...last, assistantText: evt.content };
          return copy;
        });
      } else if (evt.type === 'tool_call') {
        const argText = JSON.stringify(evt.arguments);
        onOutputLog?.(`[tool] ${evt.name}(${argText})`);
        setTimeline((prev) => {
          const copy = [...prev];
          if (copy.length === 0) copy.push({ step: 1, calls: [] });
          const last = copy[copy.length - 1];
          copy[copy.length - 1] = {
            ...last,
            calls: [...last.calls, { name: evt.name, args: argText }],
          };
          return copy;
        });
      } else if (evt.type === 'tool_result') {
        onOutputLog?.(`[result] ${evt.name}: ${evt.summary}`);
        if (!evt.ok) onProblemDetected?.(`${evt.name}: ${evt.summary}`);
        setTimeline((prev) => {
          if (prev.length === 0) return prev;
          const copy = [...prev];
          const last = copy[copy.length - 1];
          const calls = [...last.calls];
          for (let i = calls.length - 1; i >= 0; i--) {
            if (calls[i].name === evt.name && calls[i].result === undefined) {
              calls[i] = { ...calls[i], result: evt.summary, ok: evt.ok };
              break;
            }
          }
          copy[copy.length - 1] = { ...last, calls };
          return copy;
        });
        if (evt.ok && ['create_file', 'edit_file', 'delete_file'].includes(evt.name)) {
          onWorkspaceMutated();
        }
      } else if (evt.type === 'approval_required') {
        setPendingApproval(evt);
        if (evt.previewUrl) onPreviewUrlChange(evt.previewUrl);
      } else if (evt.type === 'artifact') {
        setArtifacts((prev) => [evt, ...prev]);
        if (evt.kind === 'plan') setPendingPlanText(evt.content);
      } else if (evt.type === 'checkpoint') {
        loadCheckpoints();
      } else if (evt.type === 'telemetry' && typeof evt.promptTokens === 'number') {
        setContextUsage({ used: evt.promptTokens, max: evt.contextLength });
      } else if (evt.type === 'done') {
        setStatusNote('Task completed.');
        setIsRunning(false);
        onCorePhaseChange?.('idle');
        try {
          localStorage.removeItem(ACTIVE_TASK_KEY);
        } catch {}
        onWorkspaceMutated();
        loadCheckpoints();
      } else if (evt.type === 'error') {
        setErrorNote(evt.error);
        setIsRunning(false);
        onProblemDetected?.(evt.error);
        onCorePhaseChange?.('error');
        try {
          localStorage.removeItem(ACTIVE_TASK_KEY);
        } catch {}
      }
    },
    [
      loadCheckpoints,
      onCorePhaseChange,
      onFileTouched,
      onOutputLog,
      onPreviewUrlChange,
      onProblemDetected,
      onWorkspaceMutated,
    ]
  );

  // Reattach to a running task if the user switched from IDE -> Chat -> IDE
  useEffect(() => {
    if (!token || !workspaceId || isRunning) return;
    let savedId: string | null = null;
    try {
      savedId = localStorage.getItem(ACTIVE_TASK_KEY);
    } catch {}
    if (!savedId) return;

    let cancelled = false;
    let cursor = 0;

    const poll = async () => {
      if (cancelled) return;
      try {
        const res = await fetch(
          `/api/ide/agent?taskId=${encodeURIComponent(savedId!)}&after=${cursor}`,
          { headers: { 'x-ide-token': token } }
        );
        if (!res.ok) return;
        const data = await res.json();
        if (data.task?.workspaceId !== workspaceId) return;

        if (data.task.status === 'running' || data.task.status === 'awaiting_approval' || data.task.status === 'queued') {
          setIsRunning(true);
    outputCharsRef.current = 0;
    setTokensPerSec(null);
          setActiveTaskId(savedId);
        }

        const events = (data.events || []) as AgentEvent[];
        events.forEach((ev) => processEvent(ev));
        cursor = data.nextIndex ?? cursor + events.length;

        if (
          data.task.status === 'running' ||
          data.task.status === 'awaiting_approval' ||
          data.task.status === 'queued'
        ) {
          setTimeout(poll, 900);
        }
      } catch {}
    };

    poll();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, workspaceId]);

  const runPrompt = async (overridePrompt?: string, overrideMode?: AgentMode) => {
    const text = (overridePrompt ?? prompt).trim();
    const runMode = overrideMode ?? mode;
    if (!text || !workspaceId || !token || !selectedModel || isRunning) return;

    setIsRunning(true);
    outputCharsRef.current = 0;
    setTokensPerSec(null);
    setPendingApproval(null);
    setPendingPlanText(null);
    setStepInfo(null);
    setTimeline([]);
    setStatusNote(null);
    setErrorNote(null);
    setSubTab('run');
    if (!overridePrompt) setPrompt('');
    onCorePhaseChange?.('planning');

    const ctrl = new AbortController();
    abortRef.current = ctrl;

    try {
      const res = await fetch('/api/ide/agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-ide-token': token },
        body: JSON.stringify({
          workspaceId,
          prompt: text,
          mode: runMode,
          model: selectedModel,
          providerId: selectedProvider,
          contextLength,
        }),
        signal: ctrl.signal,
      });

      const reader = res.body?.getReader();
      const decoder = new TextDecoder();
      if (!reader) throw new Error('No response stream');

      let buffer = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          if (!line.trim()) continue;
          const evt = JSON.parse(line);
          processEvent(evt);
        }
      }
    } catch (err: unknown) {
      if (!ctrl.signal.aborted) {
        const msg = err instanceof Error ? err.message : 'Agent request failed';
        setErrorNote(msg);
        onCorePhaseChange?.('error');
      }
    } finally {
      setIsRunning(false);
      setActiveTaskId(null);
      setPendingApproval(null);
      abortRef.current = null;
    }
  };

  const handleStop = async () => {
    abortRef.current?.abort();
    if (activeTaskId && token) {
      await fetch(`/api/ide/agent?taskId=${encodeURIComponent(activeTaskId)}`, {
        method: 'DELETE',
        headers: { 'x-ide-token': token },
      }).catch(() => {});
    }
    try {
      localStorage.removeItem(ACTIVE_TASK_KEY);
    } catch {}
    setIsRunning(false);
    onCorePhaseChange?.('idle');
    setStatusNote('Stopped by user.');
  };

  const handleApproval = async (approved: boolean) => {
    if (!pendingApproval || !token) return;
    await fetch('/api/ide/agent/approve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-ide-token': token },
      body: JSON.stringify({ taskId: pendingApproval.taskId, approved }),
    });
    setPendingApproval(null);
  };

  const handleDiffDecision = async (
    decision: 'accepted' | 'rejected',
    artifactId?: string
  ) => {
    if (!token) return;
    const body = artifactId
      ? { artifactId, decision }
      : { taskId: activeTaskId || undefined, decision };
    if (!artifactId && !body.taskId) {
      // Fall back to updating each diff artifact with an id
      const diffIds = artifacts.filter((a) => a.kind === 'diff' && a.id).map((a) => a.id!);
      for (const id of diffIds) {
        await handleDiffDecision(decision, id);
      }
      return;
    }
    const res = await fetch('/api/ide/artifacts/diff', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-ide-token': token },
      body: JSON.stringify(body),
    });
    if (res.ok) {
      const data = await res.json();
      const updatedSet = new Set<string>(data.updatedIds || []);
      setArtifacts((prev) =>
        prev.map((a) => {
          if (a.kind === 'diff' && a.id && updatedSet.has(a.id)) {
            const parsed = parseDiffContent(a.content);
            return { ...a, content: JSON.stringify({ ...parsed, status: decision }) };
          }
          return a;
        })
      );
      onWorkspaceMutated();
    }
  };

  const handleRestoreCheckpoint = async (checkpointId: string) => {
    if (!token) return;
    const res = await fetch('/api/ide/checkpoints', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-ide-token': token },
      body: JSON.stringify({ checkpointId }),
    });
    if (res.ok) {
      onWorkspaceMutated();
      loadCheckpoints();
      setStatusNote('Workspace restored to checkpoint.');
    }
  };

  const hasPendingDiffs = artifacts.some(
    (a) => a.kind === 'diff' && a.id && parseDiffContent(a.content).status === 'pending'
  );

  return (
    <div className="flex flex-col h-full">
      {/* Model & Context Bar */}
      <div className="p-2.5 border-b border-[var(--border-subtle)] space-y-2 shrink-0">
        <div className="flex gap-1.5">
          <select
            value={`${selectedProvider}::${selectedModel}`}
            onChange={(e) => {
              const [prov, ...rest] = e.target.value.split('::');
              setSelectedProvider(prov);
              setSelectedModel(rest.join('::'));
            }}
            className="flex-1 min-w-0 bg-[var(--bg-base)] border border-[var(--border-subtle)] rounded-lg px-2 py-1 text-xs font-mono text-[var(--text-primary)] outline-none"
          >
            {models.length === 0 && <option value="ollama::">No local models</option>}
            {models.map((m) => (
              <option key={`${m.providerId}-${m.id}`} value={`${m.providerId}::${m.id}`}>
                {m.name} ({m.providerId})
              </option>
            ))}
          </select>

          <select
            value={contextLength}
            onChange={(e) => setContextLength(Number(e.target.value))}
            title="Context window (num_ctx)"
            className="w-24 bg-[var(--bg-base)] border border-[var(--border-subtle)] rounded-lg px-2 py-1 text-xs font-mono text-[var(--text-secondary)] outline-none"
          >
            <option value={8192}>8k ctx</option>
            <option value={16384}>16k ctx</option>
            <option value={32768}>32k ctx</option>
            <option value={65536}>64k ctx</option>
          </select>
        </div>

        {supportsTools === false && (
          <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-400" />
            <span>Selected model may not support native tool calling.</span>
          </div>
        )}

        {/* Mode Switcher + Context Meter + Always-visible Stop when running */}
        <div className="flex items-center justify-between gap-2">
          <div className="grid grid-cols-3 gap-1 bg-[var(--bg-base)] p-0.5 rounded-lg border border-[var(--border-subtle)]">
            {(['ask', 'plan', 'agent'] as AgentMode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium capitalize transition-colors ${
                  mode === m
                    ? 'bg-[var(--accent-primary)] text-white'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {m}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 text-[11px] font-mono text-[var(--text-muted)] tabular-nums">
            {stepInfo && <span>Step {stepInfo.step}/{stepInfo.maxSteps}</span>}
            {contextUsage && (
              <span className="text-[var(--accent-secondary)]">
                {Math.round((contextUsage.used / contextUsage.max) * 100)}% ctx
              </span>
            )}
            {isRunning && (
              <button
                type="button"
                onClick={handleStop}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-red-500/20 border border-red-500/40 text-red-200 hover:bg-red-500/30"
              >
                <Square className="w-2.5 h-2.5 fill-current" />
                <span>Stop</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="grid grid-cols-3 border-b border-[var(--border-subtle)] text-[11px] font-mono shrink-0">
        <button
          type="button"
          onClick={() => setSubTab('run')}
          className={`py-1.5 border-b-2 ${
            subTab === 'run'
              ? 'border-[var(--accent-secondary)] text-[var(--text-primary)]'
              : 'border-transparent text-[var(--text-muted)]'
          }`}
        >
          Timeline ({timeline.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('artifacts')}
          className={`py-1.5 border-b-2 ${
            subTab === 'artifacts'
              ? 'border-[var(--accent-secondary)] text-[var(--text-primary)]'
              : 'border-transparent text-[var(--text-muted)]'
          }`}
        >
          Diffs & Artifacts ({artifacts.length})
        </button>
        <button
          type="button"
          onClick={() => {
            setSubTab('checkpoints');
            loadCheckpoints();
          }}
          className={`py-1.5 border-b-2 ${
            subTab === 'checkpoints'
              ? 'border-[var(--accent-secondary)] text-[var(--text-primary)]'
              : 'border-transparent text-[var(--text-muted)]'
          }`}
        >
          Undo ({checkpoints.length})
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto custom-scrollbar p-3 space-y-2.5">
        {subTab === 'run' && (
          <>
            {timeline.length === 0 && !statusNote && !errorNote && (
              <div className="py-4 space-y-3">
                <div className="text-center space-y-1 px-2">
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[var(--accent-primary)]/10 border border-[var(--border-active)] text-[11px] font-mono text-violet-200">
                    <Sparkles className="w-3 h-3 text-[var(--accent-primary)]" />
                    <span>{workspaceId ? 'Ready for local tasks' : 'No workspace open'}</span>
                  </div>
                  <p className="text-xs text-[var(--text-muted)]">
                    {workspaceId
                      ? 'Pick a starter task or describe what to build.'
                      : 'Open a workspace folder first to run the agent.'}
                  </p>
                </div>

                {workspaceId && (
                  <div className="grid grid-cols-1 gap-2">
                    {STARTER_TASKS.map((task) => (
                      <button
                        key={task.title}
                        type="button"
                        disabled={!selectedModel || isRunning}
                        onClick={() => {
                          setMode(task.mode);
                          runPrompt(task.prompt, task.mode);
                        }}
                        className="group w-full text-left p-2.5 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] hover:border-[var(--border-active)] hover:bg-white/[0.03] transition-all disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-[var(--text-primary)] group-hover:text-violet-200 transition-colors">
                            {task.title}
                          </span>
                          <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-white/[0.05] text-[var(--text-muted)]">
                            {task.mode}
                          </span>
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                          {task.subtitle}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Glowing Expandable Step Timeline */}
            <div className="relative pl-3 border-l border-[var(--accent-primary)]/35 space-y-2.5">
              {timeline.map((item) => {
                const parsed = item.assistantText
                  ? splitThoughtAndReply(item.assistantText)
                  : { thought: null, reply: '' };

                return (
                  <details
                    key={item.step}
                    open={item.step === timeline[timeline.length - 1]?.step}
                    className="group/step relative rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] overflow-hidden"
                  >
                    <summary className="cursor-pointer px-3 py-2 flex items-center justify-between text-xs select-none hover:bg-white/[0.03]">
                      <span className="flex items-center gap-2 font-mono text-[var(--text-primary)]">
                        <ChevronRight className="w-3.5 h-3.5 text-[var(--accent-secondary)] transition-transform group-open/step:rotate-90" />
                        <span className="px-1.5 py-0.5 rounded bg-[var(--accent-primary)]/15 text-violet-200 text-[10px]">
                          STEP {item.step}
                        </span>
                      </span>
                      <span className="text-[10px] font-mono text-[var(--text-muted)]">
                        {item.calls.length} {item.calls.length === 1 ? 'tool' : 'tools'}
                      </span>
                    </summary>

                    <div className="px-3 pb-2.5 pt-1.5 border-t border-[var(--border-subtle)] space-y-2">
                      {/* Tool calls */}
                      {item.calls.map((c, idx) => (
                        <div
                          key={idx}
                          className={`rounded-lg border p-2 text-[11px] font-mono space-y-1 ${
                            c.ok === false
                              ? 'bg-red-950/30 border-red-500/35'
                              : 'bg-[#0c0c14] border-[var(--accent-secondary)]/25'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 text-[var(--accent-secondary)] break-all min-w-0">
                              <Wrench className="w-3 h-3 shrink-0" />
                              <span className="font-semibold">{c.name}</span>
                              <span className="text-[var(--text-muted)] truncate">{c.args}</span>
                            </div>
                            {c.result !== undefined && (
                              <span
                                className={`text-[10px] px-1.5 py-0.5 rounded shrink-0 ${
                                  c.ok
                                    ? 'bg-emerald-500/15 text-emerald-300'
                                    : 'bg-red-500/15 text-red-300'
                                }`}
                              >
                                {c.ok ? 'ok' : 'err'}
                              </span>
                            )}
                          </div>
                          {c.result && (
                            <div
                              className={`text-[10px] break-all pl-4 ${
                                c.ok ? 'text-[var(--text-secondary)]' : 'text-red-300'
                              }`}
                            >
                              {c.result}
                            </div>
                          )}
                        </div>
                      ))}

                      {/* Distinct Thought block */}
                      {parsed.thought && (
                        <details className="rounded-lg bg-violet-950/25 border border-violet-500/30 p-2 text-[11px]">
                          <summary className="cursor-pointer flex items-center gap-1.5 font-mono text-violet-300 select-none">
                            <Brain className="w-3 h-3 shrink-0" />
                            <span>Thought</span>
                          </summary>
                          <div className="mt-1.5 text-[var(--text-secondary)] whitespace-pre-wrap leading-relaxed font-mono text-[10px]">
                            {parsed.thought}
                          </div>
                        </details>
                      )}

                      {/* Assistant Reply */}
                      {parsed.reply && (
                        <div className="text-xs text-[var(--text-primary)] leading-relaxed pt-1">
                          <ReactMarkdown remarkPlugins={[remarkGfm]}>
                            {parsed.reply}
                          </ReactMarkdown>
                        </div>
                      )}
                    </div>
                  </details>
                );
              })}
            </div>

            {statusNote && (
              <div className="px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-200">
                {statusNote}
              </div>
            )}

            {errorNote && (
              <div className="px-3 py-2 rounded-xl bg-red-950/50 border border-red-500/35 text-xs text-red-200">
                {errorNote}
              </div>
            )}

            {pendingPlanText && !isRunning && (
              <div className="p-3 rounded-xl bg-[var(--accent-primary)]/12 border border-[var(--border-active)] space-y-2">
                <div className="text-xs font-medium text-[var(--text-primary)]">
                  Plan ready for approval
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMode('agent');
                    runPrompt(`Execute the approved plan:\n\n${pendingPlanText}`, 'agent');
                  }}
                  className="w-full py-1.5 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white text-xs font-medium"
                >
                  Approve & Execute Plan
                </button>
              </div>
            )}

            {pendingApproval && (
              <div className="p-3 rounded-xl bg-amber-950/45 border border-amber-500/45 shadow-[0_0_20px_rgba(245,158,11,0.12)] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-200">
                    <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
                    <span>Approval Required</span>
                  </div>
                  <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300">
                    {pendingApproval.tool}
                  </span>
                </div>
                <pre className="p-2 rounded-lg bg-black/40 text-[11px] font-mono text-amber-100 overflow-x-auto">
                  {pendingApproval.command}
                </pre>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => handleApproval(true)}
                    className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Approve & Run
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApproval(false)}
                    className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-[var(--text-primary)] text-xs font-medium"
                  >
                    <X className="w-3.5 h-3.5" />
                    Deny
                  </button>
                </div>
              </div>
            )}
          </>
        )}

        {subTab === 'artifacts' && (
          <div className="space-y-2.5">
            {hasPendingDiffs && (
              <div className="flex items-center gap-2 pb-1">
                <button
                  type="button"
                  onClick={() => handleDiffDecision('accepted')}
                  className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/35 text-emerald-200 text-xs font-medium"
                >
                  <Check className="w-3.5 h-3.5" />
                  Accept All
                </button>
                <button
                  type="button"
                  onClick={() => handleDiffDecision('rejected')}
                  className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-red-200 text-xs font-medium"
                >
                  <X className="w-3.5 h-3.5" />
                  Reject All
                </button>
              </div>
            )}

            {artifacts.length === 0 ? (
              <div className="text-xs text-[var(--text-muted)] text-center py-8">
                No diffs or artifacts yet
              </div>
            ) : (
              artifacts.map((art, i) => {
                const parsedDiff = art.kind === 'diff' ? parseDiffContent(art.content) : null;
                return (
                  <div
                    key={art.id || i}
                    className="p-2.5 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-primary)] min-w-0">
                        {art.kind === 'diff' && <FileDiff className="w-3.5 h-3.5 text-[var(--accent-secondary)] shrink-0" />}
                        {art.kind === 'screenshot' && <Camera className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />}
                        {art.kind === 'plan' && <ClipboardList className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />}
                        <span className="truncate">{art.title}</span>
                      </div>

                      {parsedDiff && (
                        <span
                          className={`text-[10px] font-mono px-1.5 py-0.5 rounded capitalize ${
                            parsedDiff.status === 'accepted'
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : parsedDiff.status === 'rejected'
                              ? 'bg-red-500/15 text-red-300'
                              : 'bg-white/5 text-[var(--text-muted)]'
                          }`}
                        >
                          {parsedDiff.status}
                        </span>
                      )}
                    </div>

                    {art.kind === 'screenshot' ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={`/api/ide/artifacts/screenshot?file=${encodeURIComponent(art.content)}`}
                        alt={art.title}
                        className="w-full rounded-lg border border-[var(--border-subtle)]"
                      />
                    ) : (
                      <pre className="text-[11px] font-mono text-[var(--text-secondary)] whitespace-pre-wrap max-h-40 overflow-y-auto custom-scrollbar">
                        {parsedDiff ? parsedDiff.diffText : art.content}
                      </pre>
                    )}

                    {parsedDiff && art.id && (
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => handleDiffDecision('accepted', art.id)}
                          disabled={parsedDiff.status === 'accepted'}
                          className="flex-1 inline-flex items-center justify-center gap-1 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 text-[11px] disabled:opacity-40"
                        >
                          <Check className="w-3 h-3" />
                          Accept
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDiffDecision('rejected', art.id)}
                          disabled={parsedDiff.status === 'rejected'}
                          className="flex-1 inline-flex items-center justify-center gap-1 py-1 rounded-lg bg-red-500/15 hover:bg-red-500/25 text-red-200 text-[11px] disabled:opacity-40"
                        >
                          <X className="w-3 h-3" />
                          Reject
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}

        {subTab === 'checkpoints' && (
          <div className="space-y-2">
            {checkpoints.length === 0 ? (
              <div className="text-xs text-[var(--text-muted)] text-center py-8">
                No checkpoints recorded yet
              </div>
            ) : (
              checkpoints.map((cp) => (
                <div
                  key={cp.id}
                  className="p-2.5 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-[var(--text-primary)] truncate">
                      {cp.label}
                    </div>
                    <div className="text-[10px] font-mono text-[var(--text-muted)]">
                      {cp.restoredAt ? 'Restored' : new Date(cp.createdAt).toLocaleTimeString()}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRestoreCheckpoint(cp.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] shrink-0"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Undo
                  </button>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Prompt Input */}
      <div className="p-2.5 border-t border-[var(--border-subtle)] shrink-0">
        <div className="flex gap-2">
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                runPrompt();
              }
            }}
            disabled={!workspaceId || isRunning}
            rows={2}
            placeholder={
              workspaceId
                ? `Ask or instruct agent (${mode} mode)...`
                : 'Open a workspace folder first...'
            }
            className="flex-1 bg-[var(--bg-base)] border border-[var(--border-subtle)] rounded-xl px-3 py-2 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--border-active)] resize-none"
          />
          <button
            type="button"
            onClick={isRunning ? handleStop : () => runPrompt()}
            disabled={!workspaceId || (!isRunning && !prompt.trim())}
            className={`px-3 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
              isRunning
                ? 'bg-red-500 text-white hover:bg-red-600'
                : 'bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white disabled:opacity-40'
            }`}
            title={isRunning ? 'Stop agent' : 'Run agent'}
          >
            {isRunning ? <Square className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4" />}
          </button>
        </div>
      </div>
    </div>
  );
}
