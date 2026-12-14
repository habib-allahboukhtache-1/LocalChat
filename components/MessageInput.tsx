'use client';

import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ArrowUp, Square, Brain, AlertTriangle, Sparkles } from 'lucide-react';
import type { CoreState } from './CoreOrb';

interface MessageInputProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onStop: () => void;
  isGenerating: boolean;
  isProviderOffline: boolean;
  thinkingEnabled: boolean;
  onToggleThinking: () => void;
  providerId: string;
  hasSystemPrompt: boolean;
  onSwitchModelClick: () => void;
  coreState?: CoreState;
}

export default function MessageInput({
  value,
  onChange,
  onSubmit,
  onStop,
  isGenerating,
  isProviderOffline,
  thinkingEnabled,
  onToggleThinking,
  providerId,
  hasSystemPrompt,
  onSwitchModelClick,
  coreState = 'idle',
}: MessageInputProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [isOverflowing, setIsOverflowing] = useState(false);

  // Auto-grow textarea up to 200px; show scrollbar only when max height is reached
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const nextHeight = Math.min(el.scrollHeight, 200);
    el.style.height = `${nextHeight}px`;
    const overflowing = el.scrollHeight > 200;
    const timer = setTimeout(() => setIsOverflowing(overflowing), 0);
    return () => clearTimeout(timer);
  }, [value]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!value.trim() || isProviderOffline || isGenerating) return;
      onSubmit();
    }
  };

  const canSend = value.trim().length > 0 && !isProviderOffline;
  const thinkingSupported = providerId === 'ollama';
  const isThinkingActive = isGenerating && coreState === 'thinking';

  return (
    <div className="w-full px-3 sm:px-6 pb-4 pt-2 shrink-0 relative z-20">
      <div className="max-w-3xl mx-auto relative">
        <AnimatePresence>
          {isProviderOffline && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
              transition={{ type: 'spring', stiffness: 400, damping: 30 }}
              className="mb-3 bg-red-950/75 backdrop-blur-xl border border-red-500/40 rounded-2xl px-4 py-3 flex items-center justify-between gap-3 shadow-[var(--shadow-card)]"
            >
              <div className="flex items-center gap-2.5 text-red-200 text-xs sm:text-sm">
                <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
                <span>Runtime offline or selected model unavailable.</span>
              </div>
              <button
                type="button"
                onClick={onSwitchModelClick}
                className="bg-red-500/20 hover:bg-red-500/30 text-red-100 px-3 py-1.5 rounded-xl text-xs font-medium transition-colors whitespace-nowrap border border-red-400/20"
              >
                Switch Model
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Active streaming/thinking glow behind input */}
        <motion.div
          aria-hidden="true"
          animate={{
            opacity: isGenerating ? 0.75 : 0,
            scale: isGenerating ? 1.01 : 0.98,
          }}
          transition={{ duration: 0.25 }}
          className="pointer-events-none absolute -inset-1 rounded-[1.75rem]"
          style={{
            background: isThinkingActive
              ? 'radial-gradient(ellipse at center, rgba(139, 92, 246, 0.35), transparent 70%)'
              : 'radial-gradient(ellipse at center, rgba(34, 211, 238, 0.3), rgba(139, 92, 246, 0.16) 50%, transparent 75%)',
          }}
        />

        {/* Floating Glass Capsule */}
        <div
          className={`relative rounded-3xl glass-surface transition-colors duration-200 ${
            isProviderOffline
              ? '!border-red-500/35 opacity-65'
              : isGenerating
              ? isThinkingActive
                ? '!border-[var(--accent-primary)]/70'
                : '!border-[var(--accent-secondary)]/65'
              : 'focus-within:!border-[var(--border-active)]'
          }`}
        >
          <div className="flex items-end gap-2 px-4 pt-3 pb-2">
            <textarea
              ref={textareaRef}
              value={value}
              onChange={(e) => onChange(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={isProviderOffline}
              maxLength={100000}
              rows={1}
              placeholder={
                isProviderOffline
                  ? 'Runtime offline — switch model or start your local server...'
                  : 'Message your local model... (Enter to send, Shift+Enter for newline)'
              }
              aria-label="Message input"
              className={`flex-1 bg-transparent text-sm sm:text-[15px] text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none resize-none custom-scrollbar leading-relaxed py-1.5 max-h-[200px] ${
                isOverflowing ? 'overflow-y-auto' : 'overflow-y-hidden'
              }`}
            />

            <button
              type="button"
              onClick={isGenerating ? onStop : onSubmit}
              disabled={!isGenerating && !canSend}
              aria-label={isGenerating ? 'Stop generation' : 'Send message'}
              className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-colors mb-0.5 ${
                isGenerating
                  ? 'bg-[var(--accent-secondary)] text-[#07070b] hover:opacity-90'
                  : canSend
                  ? 'bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white'
                  : 'bg-white/10 text-[var(--text-muted)] cursor-not-allowed'
              }`}
            >
              <AnimatePresence mode="wait" initial={false}>
                {isGenerating ? (
                  <motion.span
                    key="stop"
                    initial={{ scale: 0.6, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0.6, opacity: 0 }}
                    transition={{ duration: 0.14 }}
                  >
                    <Square className="w-3.5 h-3.5 fill-current" />
                  </motion.span>
                ) : (
                  <motion.span
                    key="send"
                    initial={{ scale: 0.6, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0.6, opacity: 0 }}
                    transition={{ duration: 0.14 }}
                  >
                    <ArrowUp className="w-4 h-4" strokeWidth={2.5} />
                  </motion.span>
                )}
              </AnimatePresence>
            </button>
          </div>

          {/* Bottom Utility Bar inside capsule */}
          <div className="flex items-center justify-between px-4 pb-2.5 pt-1 border-t border-[var(--border-subtle)]/60 text-xs">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onToggleThinking}
                disabled={!thinkingSupported}
                aria-pressed={thinkingEnabled && thinkingSupported}
                title={
                  thinkingSupported
                    ? 'Toggle reasoning phase before final answer'
                    : 'Thinking mode is only supported on Ollama'
                }
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-medium transition-colors ${
                  !thinkingSupported
                    ? 'opacity-40 cursor-not-allowed border-transparent text-[var(--text-muted)]'
                    : thinkingEnabled
                    ? 'bg-[var(--accent-primary)]/15 border-[var(--border-active)] text-[var(--accent-primary)]'
                    : 'bg-white/[0.03] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Brain className="w-3.5 h-3.5" />
                <span>Thinking {thinkingSupported ? (thinkingEnabled ? 'On' : 'Off') : 'N/A'}</span>
              </button>

              {hasSystemPrompt && (
                <span className="inline-flex items-center gap-1 text-[11px] text-[var(--accent-secondary)] font-mono">
                  <Sparkles className="w-3 h-3" />
                  System prompt
                </span>
              )}
            </div>

            <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
              {value.length.toLocaleString()} chars
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
