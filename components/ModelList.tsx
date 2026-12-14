'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion } from 'motion/react';
import { Cpu, Brain, HardDrive, Layers, Loader2, ArrowRight } from 'lucide-react';
import type { ModelInfo } from '@/lib/providers/types';
import SpotlightCard from './SpotlightCard';

export type { ModelInfo };

interface ModelListProps {
  models: ModelInfo[];
}

function formatBytes(bytes?: number): string | null {
  if (!bytes || bytes <= 0) return null;
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(1)} GB`;
  const mb = bytes / (1024 * 1024);
  return `${Math.round(mb)} MB`;
}

export default function ModelList({ models }: ModelListProps) {
  const [selectedModel, setSelectedModel] = useState<{ id: string; providerId: string } | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  const handleSelect = async (model: ModelInfo) => {
    setSelectedModel({ id: model.id, providerId: model.providerId });
    setVerifying(true);
    setError(null);

    try {
      const res = await fetch('/api/models/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: model.id, providerId: model.providerId }),
      });

      const data = await res.json();

      if (res.ok && data.exists) {
        localStorage.setItem(
          'localchat_selected_model',
          JSON.stringify({ id: model.id, providerId: model.providerId })
        );
        router.push('/chat');
      } else {
        setError(data.error || 'Failed to verify model');
        setVerifying(false);
      }
    } catch (err) {
      console.error(err);
      setError('Network error while verifying model');
      setVerifying(false);
    }
  };

  if (models.length === 0) {
    return null;
  }

  const modelsByProvider = models.reduce((acc, model) => {
    if (!acc[model.providerId]) acc[model.providerId] = [];
    acc[model.providerId].push(model);
    return acc;
  }, {} as Record<string, ModelInfo[]>);

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: 'spring', stiffness: 320, damping: 28 }}
      className="w-full max-w-3xl mx-auto mt-6"
    >
      {error && (
        <div className="mb-5 p-3.5 bg-red-950/50 border border-red-500/40 rounded-xl text-red-200 text-xs sm:text-sm text-center">
          {error}
        </div>
      )}

      {Object.entries(modelsByProvider).map(([providerId, providerModels]) => (
        <div key={providerId} className="mb-8 last:mb-0">
          <div className="flex items-center justify-between px-1 mb-3">
            <h2 className="text-xs font-mono font-semibold text-[var(--text-muted)] uppercase tracking-wider">
              {providerId}
            </h2>
            <span className="text-[11px] font-mono text-[var(--text-muted)]">
              {providerModels.length} available
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {providerModels.map((model) => {
              const isSelected =
                selectedModel?.id === model.id && selectedModel?.providerId === model.providerId;
              const isVerifyingThis = verifying && isSelected;
              const sizeLabel = formatBytes(model.sizeBytes);

              return (
                <SpotlightCard
                  key={`${model.providerId}-${model.id}`}
                  onClick={() => handleSelect(model)}
                  disabled={verifying}
                  className={`group flex flex-col items-start p-4 rounded-2xl border text-left transition-colors ${
                    isSelected
                      ? 'border-[var(--border-active)] bg-[var(--accent-primary)]/12'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)]'
                  } ${verifying && !isSelected ? 'opacity-45 cursor-not-allowed' : ''}`}
                >
                  <div className="flex items-start justify-between gap-2 w-full mb-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="p-2 rounded-xl bg-white/[0.04] border border-[var(--border-subtle)] shrink-0">
                        <Cpu className="w-4 h-4 text-[var(--accent-secondary)]" />
                      </div>
                      <div className="min-w-0">
                        <div className="font-semibold text-sm sm:text-base text-[var(--text-primary)] truncate">
                          {model.name}
                        </div>
                        {model.family && (
                          <div className="text-[11px] font-mono text-[var(--text-muted)]">
                            {model.family}
                          </div>
                        )}
                      </div>
                    </div>

                    {isVerifyingThis ? (
                      <Loader2 className="w-4 h-4 animate-spin text-[var(--accent-primary)] shrink-0 mt-1" />
                    ) : (
                      <ArrowRight className="w-4 h-4 text-[var(--text-muted)] group-hover:text-[var(--text-primary)] transition-colors shrink-0 mt-1" />
                    )}
                  </div>

                  {/* Real metadata badges (only shown when reported) */}
                  <div className="flex flex-wrap items-center gap-1.5 mt-auto pt-1">
                    {model.parameterSize && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/[0.04] border border-[var(--border-subtle)] text-[11px] font-mono text-[var(--text-secondary)]">
                        <Layers className="w-3 h-3 text-[var(--accent-secondary)]" />
                        {model.parameterSize}
                      </span>
                    )}
                    {model.quantization && (
                      <span className="px-2 py-0.5 rounded-md bg-white/[0.04] border border-[var(--border-subtle)] text-[11px] font-mono text-[var(--text-secondary)]">
                        {model.quantization}
                      </span>
                    )}
                    {sizeLabel && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/[0.04] border border-[var(--border-subtle)] text-[11px] font-mono text-[var(--text-secondary)]">
                        <HardDrive className="w-3 h-3 text-[var(--text-muted)]" />
                        {sizeLabel}
                      </span>
                    )}
                    {model.contextLength && (
                      <span className="px-2 py-0.5 rounded-md bg-white/[0.04] border border-[var(--border-subtle)] text-[11px] font-mono text-[var(--text-secondary)]">
                        {model.contextLength.toLocaleString()} ctx
                      </span>
                    )}
                    {model.supportsThinking && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--accent-primary)]/15 border border-[var(--border-active)] text-[11px] font-mono text-[var(--accent-primary)]">
                        <Brain className="w-3 h-3" />
                        Reasoning
                      </span>
                    )}
                  </div>
                </SpotlightCard>
              );
            })}
          </div>
        </div>
      ))}
    </motion.div>
  );
}
