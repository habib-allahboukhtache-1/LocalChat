'use client';

import React, { useState, useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronDown, Check, Cpu, Brain, Loader2 } from 'lucide-react';
import type { ModelInfo } from '@/lib/providers/types';

interface ModelSelectorProps {
  currentModel: string;
  currentProviderId: string;
  onModelChange: (model: ModelInfo) => void;
  disabled?: boolean;
}

function formatBytes(bytes?: number): string | null {
  if (!bytes || bytes <= 0) return null;
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(1)} GB`;
  const mb = bytes / (1024 * 1024);
  return `${Math.round(mb)} MB`;
}

export default function ModelSelector({
  currentModel,
  currentProviderId,
  onModelChange,
  disabled = false,
}: ModelSelectorProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') setIsOpen(false);
    }
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  const fetchModels = async () => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/models');
      if (res.ok) {
        const data = await res.json();
        setModels(data.models || []);
      }
    } catch (error) {
      console.error('Failed to fetch models', error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleToggle = () => {
    if (!isOpen) fetchModels();
    setIsOpen((prev) => !prev);
  };

  const handleSelect = async (model: ModelInfo) => {
    if (model.id === currentModel && model.providerId === currentProviderId) {
      setIsOpen(false);
      return;
    }

    setIsVerifying(true);
    try {
      const res = await fetch('/api/models/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: model.id, providerId: model.providerId }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.exists) {
        localStorage.setItem(
          'localchat_selected_model',
          JSON.stringify({ id: model.id, providerId: model.providerId })
        );
        onModelChange(model);
        setIsOpen(false);
      }
    } catch (error) {
      console.error('Failed to verify model', error);
    } finally {
      setIsVerifying(false);
    }
  };

  const modelsByProvider = models.reduce((acc, model) => {
    if (!acc[model.providerId]) acc[model.providerId] = [];
    acc[model.providerId].push(model);
    return acc;
  }, {} as Record<string, ModelInfo[]>);

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        type="button"
        onClick={handleToggle}
        disabled={disabled || isVerifying}
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border bg-[var(--bg-surface)] transition-colors ${
          disabled || isVerifying
            ? 'opacity-50 cursor-not-allowed border-[var(--border-subtle)]'
            : 'hover:bg-[var(--bg-elevated)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
        }`}
      >
        <Cpu className="w-3.5 h-3.5 text-[var(--accent-secondary)] shrink-0" />
        <span className="font-medium text-sm text-[var(--text-primary)] truncate max-w-[140px] sm:max-w-[220px]">
          {isVerifying ? 'Verifying...' : currentModel}
        </span>
        <span className="hidden sm:inline-block text-[10px] font-mono uppercase tracking-wider text-[var(--accent-primary)] bg-[var(--accent-primary)]/12 border border-[var(--accent-primary)]/30 px-1.5 py-0.5 rounded-md">
          {currentProviderId}
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-[var(--text-muted)] transition-transform duration-150 ${
            isOpen ? 'rotate-180' : ''
          }`}
        />
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            className="absolute top-full left-0 mt-2 w-80 glass-surface rounded-2xl z-50 overflow-hidden"
            role="listbox"
          >
            {isLoading ? (
              <div className="p-5 flex items-center justify-center gap-2 text-xs text-[var(--text-secondary)]">
                <Loader2 className="w-4 h-4 animate-spin text-[var(--accent-secondary)]" />
                Scanning local runtimes...
              </div>
            ) : models.length > 0 ? (
              <div className="p-1.5 max-h-80 overflow-y-auto custom-scrollbar">
                {Object.entries(modelsByProvider).map(([providerId, providerModels]) => (
                  <div key={providerId} className="mb-2 last:mb-0">
                    <div className="px-2.5 py-1 text-[10px] font-mono font-semibold text-[var(--text-muted)] uppercase tracking-wider">
                      {providerId}
                    </div>
                    {providerModels.map((model) => {
                      const isSelected =
                        model.id === currentModel && model.providerId === currentProviderId;
                      const sizeLabel = formatBytes(model.sizeBytes);
                      return (
                        <button
                          key={`${model.providerId}-${model.id}`}
                          type="button"
                          role="option"
                          aria-selected={isSelected}
                          onClick={() => handleSelect(model)}
                          className={`w-full text-left px-2.5 py-2 rounded-xl flex items-center justify-between gap-2 transition-colors ${
                            isSelected
                              ? 'bg-[var(--accent-primary)]/15 text-[var(--text-primary)]'
                              : 'hover:bg-white/5 text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="text-sm font-medium truncate">{model.name}</span>
                              {model.supportsThinking && (
                                <Brain
                                  className="w-3 h-3 text-[var(--accent-primary)] shrink-0"
                                  aria-label="Supports thinking"
                                />
                              )}
                            </div>
                            {(model.parameterSize || model.quantization || sizeLabel) && (
                              <div className="text-[11px] font-mono text-[var(--text-muted)] flex items-center gap-2 mt-0.5">
                                {model.parameterSize && <span>{model.parameterSize}</span>}
                                {model.quantization && <span>{model.quantization}</span>}
                                {sizeLabel && <span>{sizeLabel}</span>}
                              </div>
                            )}
                          </div>
                          {isSelected && (
                            <Check className="w-4 h-4 text-[var(--accent-secondary)] shrink-0" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-5 text-center text-xs text-[var(--text-muted)]">
                No active models found on local runtimes.
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
