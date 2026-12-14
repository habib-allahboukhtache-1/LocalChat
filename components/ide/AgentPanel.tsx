'use client';

import { useEffect, useRef, useState } from 'react';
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
  Terminal,
  Wrench,
} from 'lucide-react';
import type { AgentMode } from '@/lib/ide/tools';
import type { ModelInfo } from '@/lib/providers/types';

interface AgentPanelProps {
  workspaceId: string | null;
  token: string | null;
  onWorkspaceMutated: () => void;
  onPreviewUrlChange: (url: string) => void;
}

interface LogEntry {
  id: string;
  kind: 'status' | 'assistant' | 'tool_call' | 'tool_result' | 'error';
  text: string;
  ok?: boolean;
}

interface ArtifactItem {
  id?: string;
  kind: string;
  title: string;
  content: string;
}

interface CheckpointItem {
  id: string;
  label: string;
  createdAt: string;
  restoredAt: string | null;
}

export default function AgentPanel({
  workspaceId,
  token,
  onWorkspaceMutated,
  onPreviewUrlChange,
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

  const [pendingApproval, setPendingApproval] = useState<{
    taskId: string;
    tool: string;
    command: string;
    previewUrl?: string;
  } | null>(null);

  const [subTab, setSubTab] = useState<'run' | 'artifacts' | 'checkpoints'>('run');
  const [logs, setLogs] = useState<LogEntry[]>([]);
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

  const loadCheckpoints = async () => {
    if (!workspaceId || !token) return;
    const res = await fetch(`/api/ide/checkpoints?workspaceId=${encodeURIComponent(workspaceId)}`, {
      headers: { 'x-ide-token': token },
    });
    if (res.ok) {
      const data = await res.json();
      setCheckpoints(data.checkpoints || []);
    }
  };

  useEffect(() => {
    const t = setTimeout(() => {
      loadCheckpoints();
    }, 0);
    return () => clearTimeout(t);
  });

  const appendLog = (entry: Omit<LogEntry, 'id'>) => {
    setLogs((prev) => [...prev, { ...entry, id: `${Date.now()}-${Math.random()}` }]);
  };

  const runPrompt = async (overridePrompt?: string, overrideMode?: AgentMode) => {
    const text = (overridePrompt ?? prompt).trim();
    const runMode = overrideMode ?? mode;
    if (!text || !workspaceId || !token || !selectedModel || isRunning) return;

    setIsRunning(true);
    setPendingApproval(null);
    setPendingPlanText(null);
    setStepInfo(null);
    setLogs([]);
    setSubTab('run');
    if (!overridePrompt) setPrompt('');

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
          if (evt.type === 'task_created') {
            setActiveTaskId(evt.taskId);
          } else if (evt.type === 'step') {
            setStepInfo({ step: evt.step, maxSteps: evt.maxSteps });
          } else if (evt.type === 'assistant') {
            appendLog({ kind: 'assistant', text: evt.content });
          } else if (evt.type === 'tool_call') {
            appendLog({
              kind: 'tool_call',
              text: `${evt.name}(${JSON.stringify(evt.arguments)})`,
            });
          } else if (evt.type === 'tool_result') {
            appendLog({
              kind: 'tool_result',
              text: `${evt.name}: ${evt.summary}`,
              ok: evt.ok,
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
            appendLog({ kind: 'status', text: 'Task completed.' });
            onWorkspaceMutated();
            loadCheckpoints();
          } else if (evt.type === 'error') {
            appendLog({ kind: 'error', text: evt.error });
          }
        }
      }
    } catch (err: unknown) {
      if (!ctrl.signal.aborted) {
        appendLog({
          kind: 'error',
          text: err instanceof Error ? err.message : 'Agent request failed',
        });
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
      appendLog({ kind: 'status', text: 'Workspace restored to checkpoint.' });
    }
  };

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

        {contextLength <= 8192 && (
          <div className="text-[11px] font-mono text-amber-300/90">
            8k context may be tight for multi-file edits — 16k+ recommended.
          </div>
        )}

        {/* Mode Switcher + Context Meter */}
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

          <div className="text-[11px] font-mono text-[var(--text-muted)] tabular-nums">
            {stepInfo && <span>Step {stepInfo.step}/{stepInfo.maxSteps}</span>}
            {contextUsage && (
              <span className="ml-2 text-[var(--accent-secondary)]">
                {Math.round((contextUsage.used / contextUsage.max) * 100)}% ctx
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Sub-tabs: Run / Artifacts / Undo */}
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
          Activity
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
          Artifacts ({artifacts.length})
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
            {logs.length === 0 && (
              <div className="text-xs text-[var(--text-muted)] text-center py-8">
                {workspaceId
                  ? 'Describe what to build or inspect.'
                  : 'Open a workspace folder first.'}
              </div>
            )}
            {logs.map((entry) => (
              <div
                key={entry.id}
                className={`rounded-xl p-2.5 text-xs border ${
                  entry.kind === 'error'
                    ? 'bg-red-950/40 border-red-500/30 text-red-200'
                    : entry.kind === 'tool_call'
                    ? 'bg-[var(--bg-base)] border-[var(--border-subtle)] font-mono text-[11px] text-[var(--accent-secondary)]'
                    : entry.kind === 'tool_result'
                    ? `bg-[var(--bg-base)] border-[var(--border-subtle)] font-mono text-[11px] ${
                        entry.ok ? 'text-[var(--text-secondary)]' : 'text-red-300'
                      }`
                    : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-primary)]'
                }`}
              >
                {entry.kind === 'assistant' ? (
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{entry.text}</ReactMarkdown>
                ) : (
                  <div className="flex items-start gap-1.5 break-all">
                    {entry.kind === 'tool_call' && <Wrench className="w-3.5 h-3.5 shrink-0 mt-0.5" />}
                    <span>{entry.text}</span>
                  </div>
                )}
              </div>
            ))}

            {pendingPlanText && !isRunning && (
              <div className="p-3 rounded-xl bg-[var(--accent-primary)]/12 border border-[var(--border-active)] space-y-2">
                <div className="text-xs font-medium text-[var(--text-primary)]">
                  Plan ready for approval
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMode('agent');
                    runPrompt(
                      `Execute the approved plan:\n\n${pendingPlanText}`,
                      'agent'
                    );
                  }}
                  className="w-full py-1.5 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white text-xs font-medium"
                >
                  Approve & Execute Plan
                </button>
              </div>
            )}

            {pendingApproval && (
              <div className="p-3 rounded-xl bg-amber-950/50 border border-amber-500/40 space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-200">
                  <Terminal className="w-3.5 h-3.5" />
                  <span>Command Approval Required</span>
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
            {artifacts.length === 0 ? (
              <div className="text-xs text-[var(--text-muted)] text-center py-8">
                No artifacts yet
              </div>
            ) : (
              artifacts.map((art, i) => (
                <div
                  key={art.id || i}
                  className="p-2.5 rounded-xl bg-[var(--bg-base)] border border-[var(--border-subtle)] space-y-1.5"
                >
                  <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-primary)]">
                    {art.kind === 'diff' && <FileDiff className="w-3.5 h-3.5 text-[var(--accent-secondary)]" />}
                    {art.kind === 'screenshot' && <Camera className="w-3.5 h-3.5 text-[var(--accent-primary)]" />}
                    {art.kind === 'plan' && <ClipboardList className="w-3.5 h-3.5 text-[var(--accent-primary)]" />}
                    <span>{art.title}</span>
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
                      {art.content}
                    </pre>
                  )}
                </div>
              ))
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
                ? 'bg-[var(--accent-secondary)] text-[#07070b]'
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
