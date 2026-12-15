'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'motion/react';
import {
  Search,
  MessageSquare,
  Cpu,
  Plus,
  Settings,
  PanelLeft,
  Radio,
  CornerDownLeft,
} from 'lucide-react';
import type { ModelInfo } from '@/lib/providers/types';

export interface PaletteConversation {
  id: string;
  title: string;
  updatedAt: string | Date;
}

interface CommandPaletteProps {
  conversations: PaletteConversation[];
}

type PaletteItem =
  | { kind: 'action'; id: string; label: string; hint: string; icon: React.ReactNode; onSelect: () => void }
  | { kind: 'model'; id: string; label: string; hint: string; model: ModelInfo; onSelect: () => void }
  | { kind: 'chat'; id: string; label: string; hint: string; onSelect: () => void };

export default function CommandPalette({ conversations }: CommandPaletteProps) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [loadingModels, setLoadingModels] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsOpen((prev) => !prev);
      } else if (e.key === 'Escape' && isOpen) {
        e.preventDefault();
        setIsOpen(false);
      }
    };
    const onOpenEvent = () => setIsOpen(true);

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('localchat:open-palette', onOpenEvent);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('localchat:open-palette', onOpenEvent);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const timer = setTimeout(() => {
      setQuery('');
      setActiveIndex(0);
      setLoadingModels(true);
      inputRef.current?.focus();
    }, 0);

    fetch('/api/models')
      .then((res) => (res.ok ? res.json() : { models: [] }))
      .then((data) => setModels(data.models || []))
      .catch(() => setModels([]))
      .finally(() => setLoadingModels(false));

    return () => clearTimeout(timer);
  }, [isOpen]);

  const { grouped, flatItems } = useMemo(() => {
    const q = query.trim().toLowerCase();

    const actions: PaletteItem[] = [
      {
        kind: 'action',
        id: 'act-new-chat',
        label: 'New Chat',
        hint: 'Start a fresh conversation',
        icon: <Plus className="w-4 h-4 text-[var(--accent-primary)]" />,
        onSelect: () => {
          router.push('/chat');
          setIsOpen(false);
        },
      },
      {
        kind: 'action',
        id: 'act-settings',
        label: 'Open Model Settings',
        hint: 'Temperature, system prompt & context',
        icon: <Settings className="w-4 h-4 text-[var(--text-secondary)]" />,
        onSelect: () => {
          window.dispatchEvent(new CustomEvent('localchat:open-settings'));
          setIsOpen(false);
        },
      },
      {
        kind: 'action',
        id: 'act-sidebar',
        label: 'Toggle Sidebar',
        hint: 'Show or hide conversation history',
        icon: <PanelLeft className="w-4 h-4 text-[var(--text-secondary)]" />,
        onSelect: () => {
          window.dispatchEvent(new CustomEvent('localchat:toggle-sidebar'));
          setIsOpen(false);
        },
      },
      {
        kind: 'action',
        id: 'act-ide',
        label: 'Switch to Agentic IDE',
        hint: 'Open /ide workspace without losing chat',
        icon: <Cpu className="w-4 h-4 text-[var(--accent-secondary)]" />,
        onSelect: () => {
          router.push('/ide');
          setIsOpen(false);
        },
      },
      {
        kind: 'action',
        id: 'act-runtimes',
        label: 'Scan Local Runtimes',
        hint: 'Check local models and providers',
        icon: <Radio className="w-4 h-4 text-[var(--accent-secondary)]" />,
        onSelect: () => {
          router.push('/models');
          setIsOpen(false);
        },
      },
    ];

    const modelItems: PaletteItem[] = models.map((m) => ({
      kind: 'model',
      id: `model-${m.providerId}-${m.id}`,
      label: m.name,
      hint: [m.providerId, m.parameterSize, m.quantization].filter(Boolean).join(' · '),
      model: m,
      onSelect: () => {
        localStorage.setItem(
          'localchat_selected_model',
          JSON.stringify({ id: m.id, providerId: m.providerId })
        );
        window.dispatchEvent(new CustomEvent('localchat:select-model', { detail: m }));
        setIsOpen(false);
      },
    }));

    const chatItems: PaletteItem[] = conversations.map((c) => ({
      kind: 'chat',
      id: `chat-${c.id}`,
      label: c.title,
      hint: 'Conversation',
      onSelect: () => {
        router.push(`/chat/${c.id}`);
        setIsOpen(false);
      },
    }));

    const matches = (item: PaletteItem) =>
      !q || item.label.toLowerCase().includes(q) || item.hint.toLowerCase().includes(q);

    const filteredActions = actions.filter(matches);
    const filteredModels = modelItems.filter(matches).slice(0, q ? 10 : 5);
    const filteredChats = chatItems.filter(matches).slice(0, q ? 10 : 6);

    const groups = [
      { title: 'Actions', items: filteredActions },
      { title: 'Models', items: filteredModels },
      { title: 'Chats', items: filteredChats },
    ].filter((g) => g.items.length > 0);

    const flat = groups.flatMap((g) => g.items);
    return { grouped: groups, flatItems: flat };
  }, [query, models, conversations, router]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (flatItems.length ? (prev + 1) % flatItems.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (flatItems.length ? (prev - 1 + flatItems.length) % flatItems.length : 0));
    } else if (e.key === 'Enter' && flatItems[activeIndex]) {
      e.preventDefault();
      flatItems[activeIndex].onSelect();
    }
  };

  let runningIndex = 0;

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          onClick={() => setIsOpen(false)}
          className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-black/65 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Command palette"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: -10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -8 }}
            transition={{ type: 'spring', stiffness: 480, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl rounded-2xl glass-surface overflow-hidden"
          >
            <div className="flex items-center gap-3 px-4 py-3.5 border-b border-[var(--border-subtle)]">
              <Search className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActiveIndex(0);
                }}
                onKeyDown={handleKeyDown}
                placeholder="Switch model, jump to chat, or run an action..."
                className="w-full bg-transparent text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none"
                aria-label="Search commands, models, and chats"
              />
              <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono text-[var(--text-muted)] bg-white/5 border border-[var(--border-subtle)] rounded">
                ESC
              </kbd>
            </div>

            <div className="max-h-88 overflow-y-auto custom-scrollbar p-2">
              {flatItems.length === 0 ? (
                <div className="py-10 text-center text-sm text-[var(--text-muted)]">
                  {loadingModels ? 'Scanning local models...' : 'No matching actions, models, or chats'}
                </div>
              ) : (
                <div className="space-y-3" role="listbox">
                  {grouped.map((group) => (
                    <div key={group.title}>
                      <div className="px-3 py-1 text-[10px] font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        {group.title}
                      </div>
                      <div className="space-y-0.5">
                        {group.items.map((item) => {
                          const idx = runningIndex++;
                          const isSelected = idx === activeIndex;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              role="option"
                              aria-selected={isSelected}
                              onMouseEnter={() => setActiveIndex(idx)}
                              onClick={item.onSelect}
                              className="relative w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-left transition-colors"
                            >
                              {isSelected && (
                                <motion.div
                                  layoutId="palette-active-highlight"
                                  transition={{ type: 'spring', stiffness: 500, damping: 36 }}
                                  className="absolute inset-0 rounded-xl bg-[var(--accent-primary)]/16 border border-[var(--border-active)]"
                                />
                              )}

                              <div className="relative z-10 flex items-center gap-3 min-w-0">
                                <span className="shrink-0">
                                  {item.kind === 'action' && item.icon}
                                  {item.kind === 'model' && (
                                    <Cpu className="w-4 h-4 text-[var(--accent-secondary)]" />
                                  )}
                                  {item.kind === 'chat' && (
                                    <MessageSquare className="w-4 h-4 text-[var(--text-muted)]" />
                                  )}
                                </span>
                                <div className="min-w-0">
                                  <div
                                    className={`text-sm font-medium truncate ${
                                      isSelected ? 'text-[var(--text-primary)]' : 'text-[var(--text-secondary)]'
                                    }`}
                                  >
                                    {item.label}
                                  </div>
                                  <div className="text-xs text-[var(--text-muted)] truncate font-mono">
                                    {item.hint}
                                  </div>
                                </div>
                              </div>

                              {isSelected && (
                                <CornerDownLeft className="relative z-10 w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between px-4 py-2 border-t border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)] font-mono bg-black/25">
              <span>↑↓ navigate · ↵ select</span>
              <span>{models.length} models · {conversations.length} chats</span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
