'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'motion/react';
import {
  Search,
  FileCode2,
  LayoutGrid,
  Code2,
  Maximize2,
  PanelLeft,
  Terminal,
  FolderOpen,
  MessageSquare,
  CornerDownLeft,
} from 'lucide-react';
import type { FileNode } from '@/app/api/ide/files/route';

interface IdeCommandPaletteProps {
  files: FileNode[];
  activeView: 'mission' | 'editor';
  onSwitchView: (view: 'mission' | 'editor') => void;
  onToggleFocus: () => void;
  onToggleExplorer: () => void;
  onToggleTerminal: () => void;
  onOpenWelcome: () => void;
  onSelectFile: (path: string) => void;
}

type PaletteItem = {
  id: string;
  group: 'Actions' | 'Files';
  label: string;
  hint: string;
  icon: React.ReactNode;
  onSelect: () => void;
};

function flattenFiles(nodes: FileNode[]): string[] {
  const out: string[] = [];
  for (const n of nodes) {
    if (n.kind === 'file') out.push(n.path);
    if (n.children) out.push(...flattenFiles(n.children));
  }
  return out;
}

export default function IdeCommandPalette({
  files,
  activeView,
  onSwitchView,
  onToggleFocus,
  onToggleExplorer,
  onToggleTerminal,
  onOpenWelcome,
  onSelectFile,
}: IdeCommandPaletteProps) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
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
    window.addEventListener('localchat:ide-palette', onOpenEvent);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('localchat:ide-palette', onOpenEvent);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const t = setTimeout(() => {
      setQuery('');
      setActiveIndex(0);
      inputRef.current?.focus();
    }, 0);
    return () => clearTimeout(t);
  }, [isOpen]);

  const { grouped, flatItems } = useMemo(() => {
    const q = query.trim().toLowerCase();

    const actions: PaletteItem[] = [
      {
        id: 'view-mission',
        group: 'Actions',
        label: 'Switch to Mission Control',
        hint: activeView === 'mission' ? 'Current view' : 'View all agent tasks',
        icon: <LayoutGrid className="w-4 h-4 text-[var(--accent-primary)]" />,
        onSelect: () => {
          onSwitchView('mission');
          setIsOpen(false);
        },
      },
      {
        id: 'view-editor',
        group: 'Actions',
        label: 'Switch to Editor',
        hint: activeView === 'editor' ? 'Current view' : 'Code, files & terminal',
        icon: <Code2 className="w-4 h-4 text-[var(--accent-secondary)]" />,
        onSelect: () => {
          onSwitchView('editor');
          setIsOpen(false);
        },
      },
      {
        id: 'toggle-focus',
        group: 'Actions',
        label: 'Toggle Focus Mode',
        hint: 'Collapse surrounding panels',
        icon: <Maximize2 className="w-4 h-4 text-[var(--text-secondary)]" />,
        onSelect: () => {
          onToggleFocus();
          setIsOpen(false);
        },
      },
      {
        id: 'toggle-explorer',
        group: 'Actions',
        label: 'Toggle Explorer Sidebar',
        hint: 'Show or hide files, search, and git',
        icon: <PanelLeft className="w-4 h-4 text-[var(--text-secondary)]" />,
        onSelect: () => {
          onToggleExplorer();
          setIsOpen(false);
        },
      },
      {
        id: 'toggle-terminal',
        group: 'Actions',
        label: 'Toggle Integrated Terminal',
        hint: 'Show or hide xterm.js shell',
        icon: <Terminal className="w-4 h-4 text-[var(--text-secondary)]" />,
        onSelect: () => {
          onToggleTerminal();
          setIsOpen(false);
        },
      },
      {
        id: 'open-welcome',
        group: 'Actions',
        label: 'Switch Workspace Folder',
        hint: 'Return to IDE welcome screen',
        icon: <FolderOpen className="w-4 h-4 text-[var(--accent-secondary)]" />,
        onSelect: () => {
          onOpenWelcome();
          setIsOpen(false);
        },
      },
      {
        id: 'goto-chat',
        group: 'Actions',
        label: 'Open Locally Chat',
        hint: 'Return to /chat workspace',
        icon: <MessageSquare className="w-4 h-4 text-[var(--text-muted)]" />,
        onSelect: () => {
          router.push('/chat');
          setIsOpen(false);
        },
      },
    ];

    const fileItems: PaletteItem[] = flattenFiles(files).map((filePath) => ({
      id: `file-${filePath}`,
      group: 'Files',
      label: filePath.split('/').pop() || filePath,
      hint: filePath,
      icon: <FileCode2 className="w-4 h-4 text-[var(--accent-secondary)]" />,
      onSelect: () => {
        onSelectFile(filePath);
        onSwitchView('editor');
        setIsOpen(false);
      },
    }));

    const matches = (item: PaletteItem) =>
      !q || item.label.toLowerCase().includes(q) || item.hint.toLowerCase().includes(q);

    const filteredActions = actions.filter(matches);
    const filteredFiles = fileItems.filter(matches).slice(0, q ? 12 : 6);

    const groups = [
      { title: 'Actions', items: filteredActions },
      { title: 'Files', items: filteredFiles },
    ].filter((g) => g.items.length > 0);

    return { grouped: groups, flatItems: groups.flatMap((g) => g.items) };
  }, [
    query,
    files,
    activeView,
    onSwitchView,
    onToggleFocus,
    onToggleExplorer,
    onToggleTerminal,
    onOpenWelcome,
    onSelectFile,
    router,
  ]);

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
          aria-label="IDE Command Palette"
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
                placeholder="Jump to file, switch view, or run IDE command..."
                className="w-full bg-transparent text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none"
                aria-label="Search IDE commands and files"
              />
              <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono text-[var(--text-muted)] bg-white/5 border border-[var(--border-subtle)] rounded">
                ESC
              </kbd>
            </div>

            <div className="max-h-88 overflow-y-auto custom-scrollbar p-2">
              {flatItems.length === 0 ? (
                <div className="py-10 text-center text-sm text-[var(--text-muted)]">
                  No matching commands or files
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
                                  layoutId="ide-palette-highlight"
                                  transition={{ type: 'spring', stiffness: 500, damping: 36 }}
                                  className="absolute inset-0 rounded-xl bg-[var(--accent-primary)]/16 border border-[var(--border-active)]"
                                />
                              )}

                              <div className="relative z-10 flex items-center gap-3 min-w-0">
                                <span className="shrink-0">{item.icon}</span>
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
              <span>Locally IDE</span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
