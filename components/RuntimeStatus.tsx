'use client';

import { useState } from 'react';
import { motion } from 'motion/react';
import {
  CheckCircle2,
  XCircle,
  Loader2,
  CircleDashed,
  RefreshCw,
  Terminal,
  ChevronDown,
} from 'lucide-react';
import CoreOrb, { CoreState } from './CoreOrb';

export type ProviderScanState = {
  id: string;
  name: string;
  status: 'pending' | 'scanning' | 'online' | 'offline';
  modelCount: number;
};

interface RuntimeStatusProps {
  phase: 'scanning' | 'offline' | 'empty' | 'ready';
  providers: ProviderScanState[];
  totalModels: number;
  onRetry: () => void;
}

export default function RuntimeStatus({
  phase,
  providers,
  totalModels,
  onRetry,
}: RuntimeStatusProps) {
  const [showHelp, setShowHelp] = useState(phase === 'offline' || phase === 'empty');
  const [showOffline, setShowOffline] = useState(false);

  const orbState: CoreState =
    phase === 'scanning'
      ? 'loading'
      : phase === 'ready'
      ? 'idle'
      : 'offline';

  const onlineProviders = providers.filter((p) => p.status === 'online');
  const offlineProviders = providers.filter((p) => p.status === 'offline');

  return (
    <div className="w-full max-w-2xl mx-auto flex flex-col items-center text-center relative z-10">
      <CoreOrb state={orbState} size="lg" layoutId="localchat-core-orb" className="mb-5" />

      {phase === 'scanning' && (
        <>
          <h1 className="text-2xl font-semibold text-[var(--text-primary)] tracking-tight text-balance">
            Scanning local hardware...
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1.5 mb-5">
            Probing local inference runtimes on your machine
          </p>
        </>
      )}

      {phase === 'ready' && (
        <>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-xs font-mono text-emerald-300 mb-3">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            <span>
              {onlineProviders.length} {onlineProviders.length === 1 ? 'runtime' : 'runtimes'} online · {totalModels}{' '}
              {totalModels === 1 ? 'model' : 'models'} ready
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-semibold text-[var(--text-primary)] tracking-tight text-balance">
            Select a local model
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1.5">
            All inference stays on your device.
          </p>
        </>
      )}

      {(phase === 'offline' || phase === 'empty') && (
        <>
          <h1 className="text-2xl font-semibold text-[var(--text-primary)] tracking-tight text-balance">
            {phase === 'offline'
              ? 'No local AI runtime detected'
              : 'Runtime online, but no models found'}
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-2 max-w-md mb-5">
            {phase === 'offline'
              ? 'Start Ollama, LM Studio, llama.cpp, TGWUI, or GPT4All on this machine, then retry.'
              : 'Your local runtime responded, but it has no models pulled yet. Pull a model and retry.'}
          </p>
        </>
      )}

      {/* Runtime Scan List: collapsed offline summary when ready so model cards sit higher */}
      {providers.length > 0 && (
        <div className="w-full max-w-lg mt-4 mb-4 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-2.5 text-left">
          {phase === 'ready' ? (
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {onlineProviders.map((p) => (
                  <div
                    key={p.id}
                    className="flex-1 min-w-[160px] flex items-center justify-between px-3 py-2 rounded-xl border bg-emerald-500/[0.06] border-emerald-500/25 text-xs text-[var(--text-primary)]"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[var(--status-ok)] shrink-0" />
                      <span className="font-medium truncate">{p.name}</span>
                    </div>
                    <span className="font-mono text-[11px] text-emerald-300 shrink-0 ml-2">
                      {p.modelCount} {p.modelCount === 1 ? 'model' : 'models'}
                    </span>
                  </div>
                ))}

                {offlineProviders.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowOffline((prev) => !prev)}
                    className="inline-flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-[var(--border-subtle)] bg-black/25 hover:bg-white/[0.04] text-xs text-[var(--text-muted)] hover:text-[var(--text-secondary)] transition-colors"
                  >
                    <span className="font-mono">{offlineProviders.length} offline</span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform duration-150 ${
                        showOffline ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                )}
              </div>

              {showOffline && offlineProviders.length > 0 && (
                <div className="grid grid-cols-2 gap-1.5 pt-1">
                  {offlineProviders.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between px-3 py-1.5 rounded-xl bg-black/25 text-xs text-[var(--text-muted)]"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <XCircle className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{p.name}</span>
                      </div>
                      <span className="font-mono text-[11px] ml-2">offline</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {providers.map((p) => (
                <motion.div
                  key={p.id}
                  layout
                  className={`flex items-center justify-between px-3 py-2 rounded-xl border text-xs transition-colors ${
                    p.status === 'online'
                      ? 'bg-emerald-500/[0.06] border-emerald-500/25 text-[var(--text-primary)]'
                      : p.status === 'scanning'
                      ? 'bg-[var(--accent-secondary)]/[0.08] border-[var(--accent-secondary)]/30 text-[var(--text-primary)]'
                      : 'bg-black/25 border-transparent text-[var(--text-muted)]'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {p.status === 'pending' && <CircleDashed className="w-3.5 h-3.5 shrink-0" />}
                    {p.status === 'scanning' && (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent-secondary)] shrink-0" />
                    )}
                    {p.status === 'online' && (
                      <CheckCircle2 className="w-3.5 h-3.5 text-[var(--status-ok)] shrink-0" />
                    )}
                    {p.status === 'offline' && <XCircle className="w-3.5 h-3.5 shrink-0" />}
                    <span className="font-medium truncate">{p.name}</span>
                  </div>
                  <span className="font-mono text-[11px] shrink-0 ml-2">
                    {p.status === 'online'
                      ? `${p.modelCount} ${p.modelCount === 1 ? 'model' : 'models'}`
                      : p.status === 'scanning'
                      ? 'probing'
                      : p.status === 'offline'
                      ? 'offline'
                      : 'queued'}
                  </span>
                </motion.div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Offline / Empty Actions & Setup Steps */}
      {(phase === 'offline' || phase === 'empty') && (
        <div className="w-full max-w-lg space-y-4">
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center justify-center gap-2 bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white text-sm font-medium py-2.5 px-6 rounded-xl transition-colors"
          >
            <RefreshCw className="w-4 h-4" />
            Retry Scan
          </button>

          <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] overflow-hidden text-left">
            <button
              type="button"
              onClick={() => setShowHelp((prev) => !prev)}
              className="w-full flex items-center justify-between px-4 py-3 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
            >
              <span className="flex items-center gap-2">
                <Terminal className="w-3.5 h-3.5 text-[var(--accent-secondary)]" />
                Quick setup commands
              </span>
              <ChevronDown
                className={`w-4 h-4 transition-transform duration-150 ${showHelp ? 'rotate-180' : ''}`}
              />
            </button>

            {showHelp && (
              <div className="px-4 pb-4 pt-1 border-t border-[var(--border-subtle)] space-y-2.5 text-xs font-mono text-[var(--text-secondary)]">
                <div>
                  <div className="text-[var(--text-muted)] mb-1"># Ollama (default port 11434)</div>
                  <div className="bg-[var(--bg-base)] border border-[var(--border-subtle)] rounded-lg px-3 py-2 text-[var(--accent-secondary)]">
                    ollama run qwen2.5:7b
                  </div>
                </div>
                <div>
                  <div className="text-[var(--text-muted)] mb-1"># LM Studio / llama.cpp</div>
                  <div className="bg-[var(--bg-base)] border border-[var(--border-subtle)] rounded-lg px-3 py-2">
                    LM Studio: Start local server on port 1234 · llama.cpp: port 8080
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
