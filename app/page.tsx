'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion } from 'motion/react';
import {
  MessageSquare,
  Code2,
  ArrowRight,
  Cpu,
  ShieldCheck,
  Terminal,
  Sparkles,
} from 'lucide-react';
import CoreOrb from '@/components/CoreOrb';
import NeuralField from '@/components/NeuralField';
import SpotlightCard from '@/components/SpotlightCard';
import ModeSwitchBar from '@/components/ModeSwitchBar';

export default function HomeHub() {
  const router = useRouter();
  const [modelCount, setModelCount] = useState<number | null>(null);
  const [hoveredCard, setHoveredCard] = useState<'chat' | 'ide' | null>(null);

  useEffect(() => {
    fetch('/api/models')
      .then((r) => (r.ok ? r.json() : { models: [] }))
      .then((d) => setModelCount(Array.isArray(d.models) ? d.models.length : 0))
      .catch(() => setModelCount(0));
  }, []);

  const orbState =
    hoveredCard === 'chat'
      ? 'thinking'
      : hoveredCard === 'ide'
      ? 'streaming'
      : modelCount === 0
      ? 'offline'
      : 'idle';

  return (
    <main className="relative flex min-h-screen flex-col items-center justify-between p-6 bg-[var(--bg-base)] text-[var(--text-primary)] overflow-hidden">
      <NeuralField state={orbState} variant="hero" />

      {/* Top Bar */}
      <header className="relative z-10 w-full max-w-6xl flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <CoreOrb state={orbState} size="xs" />
          <span className="font-semibold text-sm tracking-wide">Locally</span>
        </div>

        <ModeSwitchBar />

        <Link
          href="/models"
          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-xs font-mono text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)]"
        >
          <Cpu className="w-3.5 h-3.5 text-[var(--accent-secondary)]" />
          <span>
            {modelCount === null
              ? 'Checking runtimes...'
              : modelCount > 0
              ? `${modelCount} local models`
              : 'Scan runtimes'}
          </span>
        </Link>
      </header>

      {/* Center Hub */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 320, damping: 28 }}
        className="relative z-10 w-full max-w-5xl mx-auto my-auto py-8 flex flex-col items-center text-center"
      >
        <div className="relative flex flex-col items-center mb-5">
          <CoreOrb state={orbState} size="lg" layoutId="localchat-core-orb" className="mb-3" />
          <div className="h-5 flex items-center justify-center">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-mono border transition-all duration-200 ${
                hoveredCard === 'chat'
                  ? 'bg-[var(--accent-primary)]/15 border-[var(--border-active)] text-violet-200 opacity-100'
                  : hoveredCard === 'ide'
                  ? 'bg-[var(--accent-secondary)]/15 border-[var(--accent-secondary)]/45 text-cyan-200 opacity-100'
                  : 'bg-white/[0.03] border-[var(--border-subtle)] text-[var(--text-muted)] opacity-85'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  hoveredCard === 'chat'
                    ? 'bg-[var(--accent-primary)]'
                    : hoveredCard === 'ide'
                    ? 'bg-[var(--accent-secondary)]'
                    : modelCount === 0
                    ? 'bg-zinc-500'
                    : 'bg-emerald-400'
                }`}
              />
              {hoveredCard === 'chat'
                ? 'Core · Conversational Mode'
                : hoveredCard === 'ide'
                ? 'Core · Agentic IDE Mode'
                : modelCount === 0
                ? 'Core · No Runtime Detected'
                : 'Core · Local Hardware Ready'}
            </span>
          </div>
        </div>

        <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-balance">
          Local AI, two workspaces.
        </h1>
        <p className="text-sm text-[var(--text-secondary)] mt-2.5 max-w-xl mb-8">
          Zero cloud calls. Choose fast conversational intelligence or an agentic IDE running on your own hardware.
        </p>

        {/* Two Large Animated Cards: Chat & IDE */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 w-full">
          <SpotlightCard
            accent="violet"
            onMouseEnter={() => setHoveredCard('chat')}
            onMouseLeave={() => setHoveredCard((c) => (c === 'chat' ? null : c))}
            onClick={() => {
              let target = '/chat';
              try {
                const saved = localStorage.getItem('localchat_last_chat_url');
                if (saved && saved.startsWith('/chat')) target = saved;
              } catch {}
              router.push(target);
            }}
            className="group p-6 rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--border-active)] text-left transition-colors"
          >
            <div className="flex items-center justify-between w-full mb-4">
              <div className="p-2.5 rounded-2xl bg-[var(--accent-primary)]/15 border border-[var(--border-active)]">
                <MessageSquare className="w-5 h-5 text-[var(--accent-primary)]" />
              </div>
              <ArrowRight className="w-5 h-5 text-[var(--text-muted)] group-hover:text-[var(--text-primary)] group-hover:translate-x-0.5 transition-all" />
            </div>

            <h2 className="text-xl font-semibold text-[var(--text-primary)] mb-1.5">
              Locally Chat
            </h2>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed mb-4">
              Fast streaming chat with reasoning collapse, live tok/s &amp; TTFT telemetry, model switching, and SQLite history.
            </p>

            {/* Mini Live Chat Preview */}
            <div
              aria-hidden="true"
              className="w-full rounded-2xl bg-[#09090f] border border-[var(--border-subtle)] p-3 mb-4 space-y-2 font-sans"
            >
              <div className="flex justify-end">
                <span className="px-2.5 py-1 rounded-xl bg-[var(--accent-primary)]/20 border border-[var(--border-active)] text-[11px] text-[var(--text-primary)]">
                  Explain zero-copy buffers in Rust
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-[10px] font-mono text-violet-300/90">
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent-primary)]" />
                <span>Thought for 1.1s</span>
                <span className="text-[var(--text-muted)] ml-auto">48.2 tok/s</span>
              </div>
              <div className="text-[11px] text-[var(--text-secondary)] leading-snug">
                Borrow slices with <code className="font-mono text-[var(--accent-secondary)]">&amp;[u8]</code> to pass memory without cloning...
              </div>
            </div>

            <div className="mt-auto flex flex-wrap gap-2 text-[11px] font-mono text-[var(--text-muted)]">
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.04] border border-[var(--border-subtle)]">
                <Sparkles className="w-3 h-3 text-[var(--accent-primary)]" />
                Streaming &amp; Thinking
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.04] border border-[var(--border-subtle)]">
                SQLite History
              </span>
            </div>
          </SpotlightCard>

          <SpotlightCard
            accent="cyan"
            onMouseEnter={() => setHoveredCard('ide')}
            onMouseLeave={() => setHoveredCard((c) => (c === 'ide' ? null : c))}
            onClick={() => router.push('/ide')}
            className="group p-6 rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--accent-secondary)]/50 text-left transition-colors"
          >
            <div className="flex items-center justify-between w-full mb-4">
              <div className="p-2.5 rounded-2xl bg-[var(--accent-secondary)]/15 border border-[var(--accent-secondary)]/40">
                <Code2 className="w-5 h-5 text-[var(--accent-secondary)]" />
              </div>
              <ArrowRight className="w-5 h-5 text-[var(--text-muted)] group-hover:text-[var(--text-primary)] group-hover:translate-x-0.5 transition-all" />
            </div>

            <h2 className="text-xl font-semibold text-[var(--text-primary)] mb-1.5">
              Agentic IDE
            </h2>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed mb-4">
              Open any folder. Monaco editor, real terminal, live preview, and a local model agent with diff review &amp; undo.
            </p>

            {/* Mini Live Editor Preview */}
            <div
              aria-hidden="true"
              className="w-full rounded-2xl bg-[#09090f] border border-[var(--border-subtle)] p-3 mb-4 space-y-1.5 font-mono text-[11px]"
            >
              <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-1.5 mb-1">
                <span className="inline-flex items-center gap-1.5 text-[var(--text-primary)]">
                  <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent-secondary)]" />
                  src/app/page.tsx
                </span>
                <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[10px]">
                  edit_file ✓
                </span>
              </div>
              <div className="text-[var(--text-muted)]">
                <span className="text-violet-400">export function</span>{' '}
                <span className="text-cyan-300">TodoApp</span>() {'{'}
              </div>
              <div className="pl-3 text-[var(--text-secondary)]">
                <span className="text-violet-400">const</span> [items, setItems] ={' '}
                <span className="text-cyan-300">useState</span>([]);
              </div>
              <div className="text-[var(--text-muted)]">{'}'}</div>
            </div>

            <div className="mt-auto flex flex-wrap gap-2 text-[11px] font-mono text-[var(--text-muted)]">
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.04] border border-[var(--border-subtle)]">
                <Terminal className="w-3 h-3 text-[var(--accent-secondary)]" />
                Monaco &amp; Terminal
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.04] border border-[var(--border-subtle)]">
                <ShieldCheck className="w-3 h-3 text-emerald-400" />
                Sandboxed &amp; Undo
              </span>
            </div>
          </SpotlightCard>
        </div>
      </motion.div>

      <footer className="relative z-10 text-xs font-mono text-[var(--text-muted)]">
        127.0.0.1 local only · No telemetry · Powered by Ollama &amp; OpenAI-compatible runtimes
      </footer>
    </main>
  );
}
