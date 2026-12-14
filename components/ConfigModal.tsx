'use client';

import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, RotateCcw, Sparkles, Scale, Target, Brain, Loader2 } from 'lucide-react';
import { BackgroundMode, useBackgroundMode } from '@/lib/useBackgroundMode';

export type ConfigState = {
  systemPrompt: string | null;
  temperature: number;
  topP: number;
  maxTokens: number;
  contextLength: number;
  thinkingEnabled: boolean;
};

type ConfigModalProps = {
  isOpen: boolean;
  onClose: () => void;
  initialConfig: ConfigState | null;
  onSave: (config: ConfigState) => void;
  isSaving?: boolean;
  providerId?: string;
};

export const DEFAULT_CONFIG: ConfigState = {
  systemPrompt: null,
  temperature: 0.7,
  topP: 0.9,
  maxTokens: 2048,
  contextLength: 8192,
  thinkingEnabled: true,
};

const PRESETS: Array<{
  id: string;
  label: string;
  desc: string;
  icon: React.ReactNode;
  values: Partial<ConfigState>;
}> = [
  {
    id: 'precise',
    label: 'Precise',
    desc: 'Factual, deterministic',
    icon: <Target className="w-3.5 h-3.5" />,
    values: { temperature: 0.2, topP: 0.8 },
  },
  {
    id: 'balanced',
    label: 'Balanced',
    desc: 'Everyday default',
    icon: <Scale className="w-3.5 h-3.5" />,
    values: { temperature: 0.7, topP: 0.9 },
  },
  {
    id: 'creative',
    label: 'Creative',
    desc: 'Exploratory, varied',
    icon: <Sparkles className="w-3.5 h-3.5" />,
    values: { temperature: 0.95, topP: 0.95 },
  },
];

export default function ConfigModal({
  isOpen,
  onClose,
  initialConfig,
  onSave,
  isSaving = false,
  providerId = 'ollama',
}: ConfigModalProps) {
  const [config, setConfig] = useState<ConfigState>(() => initialConfig || DEFAULT_CONFIG);
  const [bgMode, setBgMode] = useBackgroundMode();

  useEffect(() => {
    if (!isOpen) return;
    const timer = setTimeout(() => {
      setConfig(initialConfig || DEFAULT_CONFIG);
    }, 0);
    return () => clearTimeout(timer);
  }, [isOpen, initialConfig]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const handleChange = (field: keyof ConfigState, value: string | number | boolean | null) => {
    setConfig((prev) => ({ ...prev, [field]: value }));
  };

  const applyPreset = (values: Partial<ConfigState>) => {
    setConfig((prev) => ({ ...prev, ...values }));
  };

  const handleReset = () => {
    setConfig(DEFAULT_CONFIG);
  };

  const tokenError = config.maxTokens > config.contextLength;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (tokenError) return;
    onSave(config);
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Conversation Settings"
        >
          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 360, damping: 36 }}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-md h-full glass-surface !border-y-0 !border-r-0 flex flex-col"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border-subtle)] shrink-0">
              <div>
                <h2 className="text-base font-semibold text-[var(--text-primary)] tracking-tight">
                  Runtime & Model Settings
                </h2>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">
                  Tuned per conversation · <span className="font-mono">{providerId}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close settings"
                className="p-2 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-white/5 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto custom-scrollbar p-6 space-y-6">
              {/* Presets */}
              <div className="space-y-2">
                <span className="text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">
                  Behavior Presets
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {PRESETS.map((preset) => {
                    const isActive =
                      Math.abs(config.temperature - (preset.values.temperature ?? 0)) < 0.01 &&
                      Math.abs(config.topP - (preset.values.topP ?? 0)) < 0.01;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => applyPreset(preset.values)}
                        className={`flex flex-col items-start p-3 rounded-xl border text-left transition-colors ${
                          isActive
                            ? 'bg-[var(--accent-primary)]/15 border-[var(--border-active)] text-[var(--text-primary)]'
                            : 'bg-[var(--bg-surface)]/80 border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 text-xs font-semibold mb-1">
                          {preset.icon}
                          <span>{preset.label}</span>
                        </div>
                        <span className="text-[11px] text-[var(--text-muted)] leading-tight">
                          {preset.desc}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* System Prompt */}
              <div className="space-y-2">
                <label htmlFor="system-prompt-input" className="block text-sm font-medium text-[var(--text-primary)]">
                  System Prompt
                </label>
                <textarea
                  id="system-prompt-input"
                  value={config.systemPrompt || ''}
                  onChange={(e) => handleChange('systemPrompt', e.target.value)}
                  placeholder="You are a concise, accurate engineering assistant..."
                  className="w-full h-24 bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--border-active)] resize-none transition-colors custom-scrollbar"
                />
                <p className="text-xs text-[var(--text-muted)]">
                  Persistent instruction prepended before every message in this chat.
                </p>
              </div>

              {/* Thinking Mode Toggle */}
              <div
                className={`flex items-center justify-between p-4 bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl ${
                  providerId !== 'ollama' ? 'opacity-55' : ''
                }`}
              >
                <div className="pr-3">
                  <div className="text-sm font-medium text-[var(--text-primary)] flex items-center gap-2">
                    <Brain className="w-4 h-4 text-[var(--accent-primary)]" />
                    <span>Thinking Mode</span>
                    {providerId !== 'ollama' && (
                      <span className="text-[10px] font-mono bg-amber-500/15 text-amber-300 px-1.5 py-0.5 rounded border border-amber-500/25">
                        Ollama only
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[var(--text-muted)] mt-1">
                    Lets reasoning models work through steps before answering.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={config.thinkingEnabled && providerId === 'ollama'}
                  disabled={providerId !== 'ollama'}
                  onClick={() => handleChange('thinkingEnabled', !config.thinkingEnabled)}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] ${
                    config.thinkingEnabled && providerId === 'ollama'
                      ? 'bg-[var(--accent-primary)]'
                      : 'bg-white/15'
                  } ${providerId !== 'ollama' ? 'cursor-not-allowed' : 'cursor-pointer'}`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                      config.thinkingEnabled && providerId === 'ollama' ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              {/* Temperature */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="temp-slider" className="text-sm font-medium text-[var(--text-primary)]">
                    Temperature
                  </label>
                  <span className="font-mono text-xs text-[var(--accent-secondary)] bg-black/40 px-2 py-0.5 rounded border border-[var(--border-subtle)] tabular-nums">
                    {config.temperature.toFixed(2)}
                  </span>
                </div>
                <input
                  id="temp-slider"
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={config.temperature}
                  onChange={(e) => handleChange('temperature', parseFloat(e.target.value))}
                  className="w-full h-1.5 bg-white/10 rounded-lg appearance-none cursor-pointer accent-[var(--accent-primary)]"
                />
                <p className="text-xs text-[var(--text-muted)]">
                  Lower values give focused, repeatable answers; higher values increase creativity and variety.
                </p>
              </div>

              {/* Top-P */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="topp-slider" className="text-sm font-medium text-[var(--text-primary)]">
                    Top-P (Nucleus Sampling)
                  </label>
                  <span className="font-mono text-xs text-[var(--accent-secondary)] bg-black/40 px-2 py-0.5 rounded border border-[var(--border-subtle)] tabular-nums">
                    {config.topP.toFixed(2)}
                  </span>
                </div>
                <input
                  id="topp-slider"
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={config.topP}
                  onChange={(e) => handleChange('topP', parseFloat(e.target.value))}
                  className="w-full h-1.5 bg-white/10 rounded-lg appearance-none cursor-pointer accent-[var(--accent-primary)]"
                />
                <p className="text-xs text-[var(--text-muted)]">
                  Limits word choices to the top probability mass. Lower trims rare or off-topic words.
                </p>
              </div>

              {/* Token Limits */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label htmlFor="max-tokens-input" className="block text-sm font-medium text-[var(--text-primary)]">
                    Max Tokens
                  </label>
                  <input
                    id="max-tokens-input"
                    type="number"
                    min="1"
                    step="64"
                    value={config.maxTokens}
                    onChange={(e) => handleChange('maxTokens', parseInt(e.target.value, 10) || 1)}
                    className="w-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl px-3.5 py-2 text-sm font-mono text-[var(--text-primary)] focus:outline-none focus:border-[var(--border-active)] tabular-nums"
                  />
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Maximum length of a single reply.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="ctx-length-input" className="block text-sm font-medium text-[var(--text-primary)]">
                    Context Window
                  </label>
                  <input
                    id="ctx-length-input"
                    type="number"
                    min="256"
                    step="512"
                    value={config.contextLength}
                    onChange={(e) => handleChange('contextLength', parseInt(e.target.value, 10) || 256)}
                    className="w-full bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-xl px-3.5 py-2 text-sm font-mono text-[var(--text-primary)] focus:outline-none focus:border-[var(--border-active)] tabular-nums"
                  />
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Total memory (prompt + reply) in tokens.
                  </p>
                </div>
              </div>

              {tokenError && (
                <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-300">
                  Max Tokens ({config.maxTokens}) cannot exceed Context Window ({config.contextLength}).
                </div>
              )}

              {/* Background Mode */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">
                    Background (Neural Field)
                  </span>
                  <span className="text-[11px] font-mono text-[var(--text-muted)] capitalize">
                    {bgMode}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(['alive', 'calm', 'off'] as BackgroundMode[]).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setBgMode(opt)}
                      className={`px-3 py-2 rounded-xl border text-xs font-medium capitalize transition-colors ${
                        bgMode === opt
                          ? 'bg-[var(--accent-primary)]/18 border-[var(--border-active)] text-[var(--text-primary)]'
                          : 'bg-[var(--bg-surface)]/80 border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-[var(--text-muted)]">
                  Alive reacts to cursor and model state; Calm is static; Off saves maximum GPU.
                </p>
              </div>

              {/* Footer */}
              <div className="flex items-center justify-between pt-4 border-t border-[var(--border-subtle)]">
                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] px-3 py-2 border border-[var(--border-subtle)] hover:border-[var(--border-strong)] rounded-xl transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset
                </button>
                <button
                  type="submit"
                  disabled={isSaving || tokenError}
                  className="inline-flex items-center gap-2 text-sm font-medium text-white px-5 py-2 bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] rounded-xl transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isSaving ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Saving...
                    </>
                  ) : (
                    'Save Settings'
                  )}
                </button>
              </div>
            </form>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
