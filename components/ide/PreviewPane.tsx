'use client';

import { useEffect, useState } from 'react';
import { Eye, RefreshCw, Play, Square, AlertCircle } from 'lucide-react';

interface PreviewPaneProps {
  workspaceRoot: string | null;
  token: string | null;
  sidecarPort: number;
  previewUrl: string;
  onPreviewUrlChange: (url: string) => void;
}

export default function PreviewPane({
  workspaceRoot,
  token,
  sidecarPort,
  previewUrl,
  onPreviewUrlChange,
}: PreviewPaneProps) {
  const [command, setCommand] = useState('npx serve -l 4173 .');
  const [running, setRunning] = useState(false);
  const [serverLogs, setServerLogs] = useState<string[]>([]);
  const [consoleErrors, setConsoleErrors] = useState<string[]>([]);
  const [reloadKey, setReloadKey] = useState(0);
  const [checking, setChecking] = useState(false);

  const fetchStatus = async () => {
    if (!token) return;
    try {
      const res = await fetch(`http://127.0.0.1:${sidecarPort}/preview/status`, {
        headers: { 'x-ide-token': token },
      });
      if (res.ok) {
        const data = await res.json();
        setRunning(Boolean(data.running));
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
    const res = await fetch(`http://127.0.0.1:${sidecarPort}/preview/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-ide-token': token },
      body: JSON.stringify({ command, cwd: workspaceRoot, previewUrl }),
    });
    if (res.ok) {
      setRunning(true);
      setReloadKey((k) => k + 1);
      fetchStatus();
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
          <input
            type="text"
            value={previewUrl}
            onChange={(e) => onPreviewUrlChange(e.target.value)}
            className="flex-1 bg-[var(--bg-base)] border border-[var(--border-subtle)] rounded-lg px-2 py-1 text-xs font-mono outline-none"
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
            disabled={checking}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[var(--accent-primary)]/15 border border-[var(--border-active)] text-[11px] font-mono text-[var(--accent-primary)]"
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
            className="flex-1 bg-[var(--bg-base)] border border-[var(--border-subtle)] rounded-lg px-2 py-1 text-[11px] font-mono outline-none"
          />
          <button
            type="button"
            onClick={running ? handleStop : handleStart}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium ${
              running
                ? 'bg-red-500/20 text-red-200 border border-red-500/30'
                : 'bg-emerald-600 hover:bg-emerald-500 text-white'
            }`}
          >
            {running ? <Square className="w-3 h-3 fill-current" /> : <Play className="w-3 h-3" />}
            {running ? 'Stop' : 'Start'}
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 bg-white">
        {previewUrl ? (
          <iframe
            key={reloadKey}
            src={previewUrl}
            title="Live App Preview"
            className="w-full h-full border-0"
          />
        ) : null}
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
