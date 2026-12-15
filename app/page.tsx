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

  useEffect(() => {
    fetch('/api/models')
      .then((r) => (r.ok ? r.json() : { models: [] }))
      .then((d) => setModelCount(Array.isArray(d.models) ? d.models.length : 0))
      .catch(() => setModelCount(0));
  }, []);

  return (
    <main className="relative flex min-h-screen flex-col items-center justify-between p-6 bg-[var(--bg-base)] text-[var(--text-primary)] overflow-hidden">
      <NeuralField state="idle" variant="hero" />

      {/* Top Bar */}
      <header className="relative z-10 w-full max-w-5xl flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <CoreOrb state="idle" size="xs" />
          <span className="font-semibold text-sm tracking-wide">LocalChat</span>
        </div>

        <ModeSwitchBar />

        <Link
          href="/models"
          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-xs font-mono text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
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
        className="relative z-10 w-full max-w-4xl mx-auto my-auto py-10 flex flex-col items-center text-center"
      >
        <CoreOrb state="idle" size="lg" layoutId="localchat-core-orb" className="mb-6" />

        <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-balance">
          Local AI, two workspaces.
        </h1>
        <p className="text-sm text-[var(--text-secondary)] mt-2.5 max-w-xl mb-10">
          Zero cloud calls. Choose fast conversational intelligence or an agentic IDE running on your own hardware.
        </p>

        {/* Two Large Animated Cards: Chat & IDE */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 w-full">
          <SpotlightCard
            onClick={() => {
              let target = '/chat';
              try {
                const saved = localStorage.getItem('localchat_last_chat_url');
                if (saved && saved.startsWith('/chat')) target = saved;
              } catch {}
              router.push(target);
            }}
            className="group p-6 sm:p-7 rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--border-active)] text-left transition-colors"
          >
            <div className="flex items-center justify-between w-full mb-5">
              <div className="p-3 rounded-2xl bg-[var(--accent-primary)]/15 border border-[var(--border-active)]">
                <MessageSquare className="w-6 h-6 text-[var(--accent-primary)]" />
              </div>
              <ArrowRight className="w-5 h-5 text-[var(--text-muted)] group-hover:text-[var(--text-primary)] group-hover:translate-x-0.5 transition-all" />
            </div>

            <h2 className="text-xl font-semibold text-[var(--text-primary)] mb-2">
              LocalChat
            </h2>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed mb-5">
              Fast streaming chat with reasoning collapse, live tok/s & TTFT telemetry, model switching, and local SQLite history.
            </p>

            <div className="mt-auto flex flex-wrap gap-2 text-[11px] font-mono text-[var(--text-muted)]">
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.04] border border-[var(--border-subtle)]">
                <Sparkles className="w-3 h-3 text-[var(--accent-primary)]" />
                Streaming & Thinking
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.04] border border-[var(--border-subtle)]">
                SQLite History
              </span>
            </div>
          </SpotlightCard>

          <SpotlightCard
            onClick={() => router.push('/ide')}
            className="group p-6 sm:p-7 rounded-3xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--accent-secondary)]/50 text-left transition-colors"
          >
            <div className="flex items-center justify-between w-full mb-5">
              <div className="p-3 rounded-2xl bg-[var(--accent-secondary)]/15 border border-[var(--accent-secondary)]/40">
                <Code2 className="w-6 h-6 text-[var(--accent-secondary)]" />
              </div>
              <ArrowRight className="w-5 h-5 text-[var(--text-muted)] group-hover:text-[var(--text-primary)] group-hover:translate-x-0.5 transition-all" />
            </div>

            <h2 className="text-xl font-semibold text-[var(--text-primary)] mb-2">
              Agentic IDE
            </h2>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed mb-5">
              Open any folder. Monaco editor, real terminal, Playwright preview, and a local model agent with diff review & checkpoints.
            </p>

            <div className="mt-auto flex flex-wrap gap-2 text-[11px] font-mono text-[var(--text-muted)]">
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.04] border border-[var(--border-subtle)]">
                <Terminal className="w-3 h-3 text-[var(--accent-secondary)]" />
                Monaco & Terminal
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.04] border border-[var(--border-subtle)]">
                <ShieldCheck className="w-3 h-3 text-emerald-400" />
                Sandboxed & Undo
              </span>
            </div>
          </SpotlightCard>
        </div>
      </motion.div>

      <footer className="relative z-10 text-xs font-mono text-[var(--text-muted)]">
        127.0.0.1 local only · No telemetry · Powered by Ollama & OpenAI-compatible runtimes
      </footer>
    </main>
  );
}
