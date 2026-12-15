'use client';

import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  CheckCircle2,
  Clock,
  AlertTriangle,
  XCircle,
  Loader2,
  Cpu,
  FileDiff,
  ArrowRight,
  RefreshCw,
} from 'lucide-react';
import CoreOrb from '@/components/CoreOrb';
import SpotlightCard from '@/components/SpotlightCard';

interface MissionTask {
  id: string;
  title: string;
  mode: string;
  status: string;
  model: string;
  providerId: string;
  contextLength: number;
  planMarkdown: string | null;
  summary: string | null;
  createdAt: string;
  artifacts: Array<{ id: string; kind: string; title: string; content: string }>;
}

interface MissionControlViewProps {
  workspaceId: string;
  workspaceName: string;
  token: string;
  onOpenEditor: () => void;
}

const STATUS_STYLE: Record<string, { label: string; badge: string; icon: React.ReactNode }> = {
  running: {
    label: 'Running',
    badge: 'bg-[var(--accent-secondary)]/15 text-[var(--accent-secondary)] border-[var(--accent-secondary)]/35',
    icon: <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent-secondary)]" />,
  },
  awaiting_approval: {
    label: 'Waiting for you',
    badge: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
    icon: <Clock className="w-3.5 h-3.5 text-amber-300" />,
  },
  completed: {
    label: 'Completed',
    badge: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    icon: <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />,
  },
  failed: {
    label: 'Failed',
    badge: 'bg-red-500/15 text-red-300 border-red-500/30',
    icon: <XCircle className="w-3.5 h-3.5 text-red-400" />,
  },
  cancelled: {
    label: 'Cancelled',
    badge: 'bg-white/10 text-[var(--text-muted)] border-[var(--border-subtle)]',
    icon: <AlertTriangle className="w-3.5 h-3.5 text-[var(--text-muted)]" />,
  },
  queued: {
    label: 'Queued',
    badge: 'bg-[var(--accent-primary)]/15 text-[var(--accent-primary)] border-[var(--border-active)]',
    icon: <Clock className="w-3.5 h-3.5 text-[var(--accent-primary)]" />,
  },
};

export default function MissionControlView({
  workspaceId,
  workspaceName,
  token,
  onOpenEditor,
}: MissionControlViewProps) {
  const [tasks, setTasks] = useState<MissionTask[]>([]);
  const [loading, setLoading] = useState(true);

  const loadTasks = async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/ide/agent?workspaceId=${encodeURIComponent(workspaceId)}`, {
        headers: { 'x-ide-token': token },
      });
      if (res.ok) {
        const data = await res.json();
        setTasks(data.tasks || []);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(() => {
      loadTasks();
    }, 0);
    const interval = setInterval(loadTasks, 4000);
    return () => {
      clearTimeout(t);
      clearInterval(interval);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaceId, token]);

  const activeTask = tasks.find((t) => t.status === 'running' || t.status === 'awaiting_approval');
  const orbState =
    activeTask?.status === 'running'
      ? 'streaming'
      : activeTask?.status === 'awaiting_approval'
      ? 'thinking'
      : 'idle';

  return (
    <div className="flex-1 overflow-y-auto custom-scrollbar p-6 md:p-10">
      <div className="max-w-5xl mx-auto space-y-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[var(--border-subtle)]">
          <div className="flex items-center gap-4">
            <CoreOrb state={orbState} size="md" layoutId="localchat-core-orb" />
            <div>
              <div className="text-xs font-mono text-[var(--accent-secondary)] uppercase tracking-wider">
                Mission Control · {workspaceName}
              </div>
              <h1 className="text-2xl font-semibold text-[var(--text-primary)] tracking-tight mt-0.5">
                Agent Tasks & Runs
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadTasks}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </button>
            <button
              type="button"
              onClick={onOpenEditor}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white text-xs font-medium transition-colors"
            >
              <span>Open Editor</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Task Cards */}
        {loading && tasks.length === 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-40 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] animate-pulse"
              />
            ))}
          </div>
        ) : tasks.length === 0 ? (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-10 text-center max-w-lg mx-auto"
          >
            <CoreOrb state="idle" size="md" className="mx-auto mb-4" />
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              No agent runs yet in {workspaceName}
            </h2>
            <p className="text-xs text-[var(--text-secondary)] mt-1.5 mb-5">
              Switch to the Editor view to instruct your local model, inspect files, or run commands.
            </p>
            <button
              type="button"
              onClick={onOpenEditor}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white text-xs font-medium"
            >
              <span>Launch Editor & Agent</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </motion.div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {tasks.map((task) => {
              const st = STATUS_STYLE[task.status] || STATUS_STYLE.queued;
              return (
                <SpotlightCard
                  key={task.id}
                  onClick={onOpenEditor}
                  className="p-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--border-active)] text-left transition-colors"
                >
                  <div className="flex items-center justify-between gap-2 w-full mb-3">
                    <span
                      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[11px] font-mono ${st.badge}`}
                    >
                      {st.icon}
                      {st.label}
                    </span>
                    <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-white/5 text-[var(--text-muted)]">
                      {task.mode}
                    </span>
                  </div>

                  <h3 className="text-sm font-medium text-[var(--text-primary)] line-clamp-2 mb-2 w-full">
                    {task.title}
                  </h3>

                  {task.summary && (
                    <p className="text-xs text-[var(--text-secondary)] line-clamp-2 mb-3 w-full">
                      {task.summary}
                    </p>
                  )}

                  {task.planMarkdown && (
                    <div className="mb-3 p-2 rounded-lg bg-black/30 border border-[var(--border-subtle)] text-[11px] font-mono text-[var(--text-secondary)] line-clamp-3 w-full">
                      {task.planMarkdown}
                    </div>
                  )}

                  {(() => {
                    const shot = task.artifacts.find((a) => a.kind === 'screenshot');
                    if (!shot) return null;
                    return (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={`/api/ide/artifacts/screenshot?file=${encodeURIComponent(shot.content)}`}
                        alt={shot.title}
                        className="w-full h-24 object-cover rounded-lg border border-[var(--border-subtle)] mb-3"
                      />
                    );
                  })()}

                  <div className="mt-auto pt-3 border-t border-[var(--border-subtle)] w-full flex items-center justify-between text-[11px] font-mono text-[var(--text-muted)]">
                    <span className="inline-flex items-center gap-1 truncate">
                      <Cpu className="w-3 h-3 text-[var(--accent-secondary)] shrink-0" />
                      <span className="truncate">{task.model}</span>
                    </span>
                    <span className="inline-flex items-center gap-1 shrink-0 ml-2">
                      <FileDiff className="w-3 h-3" />
                      {task.artifacts.length}
                    </span>
                  </div>
                </SpotlightCard>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
