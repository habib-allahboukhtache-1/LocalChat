'use client';

import { useEffect, useRef, useState } from 'react';
import { Terminal as TerminalIcon, RefreshCw } from 'lucide-react';
import '@xterm/xterm/css/xterm.css';

interface TerminalPaneProps {
  workspaceRoot: string | null;
  token: string | null;
  sidecarPort: number;
}

export default function TerminalPane({ workspaceRoot, token, sidecarPort }: TerminalPaneProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<'connecting' | 'connected' | 'offline'>('connecting');
  const [reconnectTick, setReconnectTick] = useState(0);

  useEffect(() => {
    if (!workspaceRoot || !token || !containerRef.current) return;

    let disposed = false;
    let ws: WebSocket | null = null;
    let term: import('@xterm/xterm').Terminal | null = null;
    let observer: ResizeObserver | null = null;

    (async () => {
      const { Terminal } = await import('@xterm/xterm');
      const { FitAddon } = await import('@xterm/addon-fit');
      if (disposed || !containerRef.current) return;

      term = new Terminal({
        fontFamily: 'var(--font-geist-mono), monospace',
        fontSize: 12,
        cursorBlink: true,
        theme: {
          background: '#07070b',
          foreground: '#f4f4f8',
          cursor: '#22d3ee',
          selectionBackground: 'rgba(139, 92, 246, 0.35)',
        },
      });
      const fitAddon = new FitAddon();
      term.loadAddon(fitAddon);
      term.open(containerRef.current);
      fitAddon.fit();

      const wsUrl = `ws://127.0.0.1:${sidecarPort}/pty?token=${encodeURIComponent(
        token
      )}&workspaceRoot=${encodeURIComponent(workspaceRoot)}`;

      ws = new WebSocket(wsUrl);
      ws.onopen = () => {
        if (disposed) return;
        setStatus('connected');
        fitAddon.fit();
        ws?.send(JSON.stringify({ type: 'resize', cols: term?.cols || 80, rows: term?.rows || 24 }));
      };
      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (msg.type === 'output' && typeof msg.data === 'string') {
            term?.write(msg.data);
          }
        } catch {}
      };
      ws.onerror = () => {
        if (!disposed) setStatus('offline');
      };
      ws.onclose = () => {
        if (!disposed) setStatus('offline');
      };

      term.onData((data) => {
        if (ws?.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'input', data }));
        }
      });

      observer = new ResizeObserver(() => {
        try {
          fitAddon.fit();
          if (ws?.readyState === WebSocket.OPEN && term) {
            ws.send(JSON.stringify({ type: 'resize', cols: term.cols, rows: term.rows }));
          }
        } catch {}
      });
      observer.observe(containerRef.current);
    })();

    return () => {
      disposed = true;
      observer?.disconnect();
      ws?.close();
      term?.dispose();
    };
  }, [workspaceRoot, token, sidecarPort, reconnectTick]);

  return (
    <div className="flex flex-col h-full bg-[#07070b]">
      <div className="flex items-center justify-between px-3 py-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] shrink-0">
        <div className="flex items-center gap-2 text-xs">
          <TerminalIcon className="w-3.5 h-3.5 text-[var(--accent-secondary)]" />
          <span className="font-mono font-medium text-[var(--text-primary)]">Terminal</span>
          <span
            className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
              status === 'connected'
                ? 'bg-emerald-500/15 text-emerald-300'
                : status === 'connecting'
                ? 'bg-amber-500/15 text-amber-300'
                : 'bg-red-500/15 text-red-300'
            }`}
          >
            {status}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {status === 'offline' && (
            <span className="text-[11px] font-mono text-[var(--text-muted)]">
              Run: npm run ide:sidecar
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              setStatus('connecting');
              setReconnectTick((n) => n + 1);
            }}
            className="p-1 rounded hover:bg-white/5 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            title="Reconnect terminal"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div ref={containerRef} className="flex-1 min-h-0 p-1 overflow-hidden" />
    </div>
  );
}
