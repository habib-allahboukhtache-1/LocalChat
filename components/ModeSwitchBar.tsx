'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { motion } from 'motion/react';
import { MessageSquare, Code2 } from 'lucide-react';

const LAST_CHAT_KEY = 'localchat_last_chat_url';

export default function ModeSwitchBar({ className = '' }: { className?: string }) {
  const pathname = usePathname();
  const router = useRouter();
  const [lastChatUrl, setLastChatUrl] = useState('/chat');

  useEffect(() => {
    if (pathname?.startsWith('/chat')) {
      try {
        localStorage.setItem(LAST_CHAT_KEY, pathname);
      } catch {}
    } else {
      const t = setTimeout(() => {
        try {
          const saved = localStorage.getItem(LAST_CHAT_KEY);
          if (saved && saved.startsWith('/chat')) setLastChatUrl(saved);
        } catch {}
      }, 0);
      return () => clearTimeout(t);
    }
  }, [pathname]);

  const active: 'chat' | 'ide' | null = pathname?.startsWith('/ide')
    ? 'ide'
    : pathname?.startsWith('/chat')
    ? 'chat'
    : null;

  return (
    <div
      className={`inline-flex items-center bg-[var(--bg-base)] p-0.5 rounded-xl border border-[var(--border-subtle)] shrink-0 ${className}`}
      role="navigation"
      aria-label="Workspace mode switch"
    >
      <button
        type="button"
        onClick={() => router.push(lastChatUrl)}
        className="relative px-3 py-1 rounded-lg text-xs font-medium transition-colors"
      >
        {active === 'chat' && (
          <motion.div
            layoutId="global-mode-pill"
            transition={{ type: 'spring', stiffness: 460, damping: 34 }}
            className="absolute inset-0 rounded-lg bg-[var(--accent-primary)]/22 border border-[var(--border-active)]"
          />
        )}
        <span
          className={`relative z-10 inline-flex items-center gap-1.5 whitespace-nowrap ${
            active === 'chat' ? 'text-[var(--text-primary)]' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
        >
          <MessageSquare className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
          <span>Chat</span>
        </span>
      </button>

      <button
        type="button"
        onClick={() => router.push('/ide')}
        className="relative px-3 py-1 rounded-lg text-xs font-medium transition-colors"
      >
        {active === 'ide' && (
          <motion.div
            layoutId="global-mode-pill"
            transition={{ type: 'spring', stiffness: 460, damping: 34 }}
            className="absolute inset-0 rounded-lg bg-[var(--accent-secondary)]/18 border border-[var(--accent-secondary)]/45"
          />
        )}
        <span
          className={`relative z-10 inline-flex items-center gap-1.5 whitespace-nowrap ${
            active === 'ide' ? 'text-[var(--text-primary)]' : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Code2 className="w-3.5 h-3.5 text-[var(--accent-secondary)]" />
          <span>IDE</span>
        </span>
      </button>
    </div>
  );
}
