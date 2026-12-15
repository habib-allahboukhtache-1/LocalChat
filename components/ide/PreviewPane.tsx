'use client';

import { useEffect, useState } from 'react';
import { Eye, RefreshCw, Play, Square, AlertCircle, Loader2 } from 'lucide-react';

interface PreviewPaneProps {
  workspaceId: string | null;
  workspaceRoot: string | null;
  token: string | null;
  sidecarPort: number;
  previewUrl: string;
  onPreviewUrlChange: (url: string) => void;
}

export default function PreviewPane({
  workspaceId,
  workspaceRoot,
  token,
  sidecarPort,
  previewUrl,
  onPreviewUrlChange,
}: PreviewPaneProps) {
  const [projectLabel, setProjectLabel] = useState<string>('Static');
  const [preferredPort, setPreferredPort] = useState<number>(4173);
  const [command, setCommand] = useState('builtin:static');
  const [running, setRunning] = useState(false);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [serverLogs, setServerLogs] = useState<string[]>([]);
  const [consoleErrors, setConsoleErrors] = useState<string[]>([]);
  const [reloadKey, setReloadKey] = useState(0);
  const [checking, setChecking] = useState(false);

  // Auto-detect project type (Next.js, Vite, Static, Other)
  useEffect(() => {
    if (!workspaceId || !token) return;
    fetch(`/api/ide/preview/detect?workspaceId=${encodeURIComponent(workspaceId)}`, {
      headers: { 'x-ide-token': token },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data) return;
        setProjectLabel(data.label || 'Static');
        if (data.commandTemplate) setCommand(data.commandTemplate);
        if (data.preferredPort) {
          setPreferredPort(data.preferredPort);
          onPreviewUrlChange(`http://127.0.0.1:${data.preferredPort}`);
        }
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaceId, token]);

  const fetchStatus = async () => {
    if (!token) return;
    try {
      const res = await fetch(`http://127.0.0.1:${sidecarPort}/preview/status`, {
        headers: { 'x-ide-token': token },
      });
      if (res.ok) {
        const data = await res.json();
        setRunning(Boolean(data.running));
        if (data.url && data.running) onPreviewUrlChange(data.url);
        setServerLogs(data.serverLogs || []);
        setConsoleErrors(data.consoleErrors || []);
      }
    } catch {}
  };

  useEffect(() => {
    const t = setInterval(fetchStatus, 3000);
    return () => clearInterval(t);
  });

  const handleStart = async () => {
    if (!token || !workspaceRoot) return;
    setStarting(true);
    setStartError(null);
    try {
      const res = await fetch(`http://127.0.0.1:${sidecarPort}/preview/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-ide-token': token },
        body: JSON.stringify({ command, cwd: workspaceRoot, previewUrl, preferredPort }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStartError(data.error || 'Failed to start preview server');
        if (data.serverLogs) setServerLogs(data.serverLogs);
        setRunning(false);
        return;
      }
      setRunning(true);
      if (data.url) onPreviewUrlChange(data.url);
      setReloadKey((k) => k + 1);
      fetchStatus();
    } catch (err: unknown) {
      setStartError(
        err instanceof Error ? `${err.message} (is npm run ide:sidecar running?)` : 'Sidecar unreachable'
      );
    } finally {
      setStarting(false);
    }
  };

  const handleStop = async () => {
    if (!token) return;
    await fetch(`http://127.0.0.1:${sidecarPort}/preview/stop`, {
      method: 'POST',
      headers: { 'x-ide-token': token },
    });
    setRunning(false);
  };

  const handlePlaywrightCheck = async () => {
    if (!token) return;
    setChecking(true);
    try {
      const res = await fetch(`http://127.0.0.1:${sidecarPort}/preview/check`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-ide-token': token },
        body: JSON.stringify({ targetUrl: previewUrl }),
      });
      if (res.ok) {
        const data = await res.json();
        setConsoleErrors([...(data.consoleErrors || []), ...(data.pageErrors || [])]);
      }
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="flex flex-col h-full bg-[var(--bg-base)]">
      <div className="p-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] space-y-1.5 shrink-0">
        <div className="flex items-center gap-1.5">
          <span className="px-2 py-1 rounded-lg bg-[var(--accent-secondary)]/15 border border-[var(--accent-secondary)]/30 text-[10px] font-mono text-[var(--accent-secondary)] shrink-0">
            {projectLabel}
          </span>
          <input
            type="text"
            value={previewUrl}
            onChange={(e) => onPreviewUrlChange(e.target.value)}
            className="flex-1 min-w-0 bg-[var(--bg-base)] border border-[var(--border-subtle)] rounded-lg px-2 py-1 text-xs font-mono outline-none"
          />
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-[var(--text-secondary)]"
            title="Reload preview"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handlePlaywrightCheck}
            disabled={checking || !running}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[var(--accent-primary)]/15 border border-[var(--border-active)] text-[11px] font-mono text-[var(--accent-primary)] disabled:opacity-40"
          >
            <Eye className="w-3 h-3" />
            {checking ? 'Checking...' : 'Check'}
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <input
            type="text"
            value={command}
            onChange={(e) => setCommand(e.target.value)}
            className="flex-1 min-w-0 bg-[var(--bg-base)] border border-[var(--border-subtle)] rounded-lg px-2 py-1 text-[11px] font-mono outline-none"
          />
          <button
            type="button"
            disabled={starting}
            onClick={running ? handleStop : handleStart}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium shrink-0 ${
              running
                ? 'bg-red-500/20 text-red-200 border border-red-500/30'
                : 'bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-60'
            }`}
          >
            {starting ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : running ? (
              <Square className="w-3 h-3 fill-current" />
            ) : (
              <Play className="w-3 h-3" />
            )}
            {starting ? 'Starting...' : running ? 'Stop' : 'Start'}
          </button>
        </div>

        {startError && (
          <div className="px-2.5 py-1.5 rounded-lg bg-red-950/60 border border-red-500/35 text-[11px] text-red-200 flex items-center gap-1.5">
            <AlertCircle className="w-3.5 h-3.5 text-red-400 shrink-0" />
            <span className="truncate">{startError}</span>
          </div>
        )}
      </div>

      <div className="flex-1 min-h-0 bg-white relative">
        {running && previewUrl ? (
          <iframe
            key={reloadKey}
            src={previewUrl}
            title="Live App Preview"
            className="w-full h-full border-0"
          />
        ) : (
          <div className="h-full bg-[#0a0a10] flex flex-col items-center justify-center p-6 text-center text-xs text-[var(--text-muted)]">
            <p className="text-[var(--text-secondary)] font-medium mb-1">
              {starting ? `Starting ${projectLabel} dev server...` : 'Preview server stopped'}
            </p>
            <p>Click Start to launch {projectLabel} on a free local port.</p>
          </div>
        )}
      </div>

      {(consoleErrors.length > 0 || serverLogs.length > 0) && (
        <div className="h-28 border-t border-[var(--border-subtle)] bg-[#07070b] p-2 overflow-y-auto custom-scrollbar text-[11px] font-mono space-y-1 shrink-0">
          {consoleErrors.map((err, i) => (
            <div key={`ce-${i}`} className="flex items-start gap-1.5 text-red-300">
              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>{err}</span>
            </div>
          ))}
          {serverLogs.slice(-8).map((line, i) => (
            <div key={`sl-${i}`} className="text-[var(--text-muted)]">
              {line}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
