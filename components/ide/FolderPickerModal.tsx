'use client';

import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Folder, ArrowUp, FolderPlus, Check, X, Loader2 } from 'lucide-react';

interface DirEntry {
  name: string;
  path: string;
}

interface FolderPickerModalProps {
  isOpen: boolean;
  token: string | null;
  initialMode?: 'browse' | 'new';
  onClose: () => void;
  onSelectFolder: (folderPath: string) => Promise<void>;
}

export default function FolderPickerModal({
  isOpen,
  token,
  initialMode = 'browse',
  onClose,
  onSelectFolder,
}: FolderPickerModalProps) {
  const [currentPath, setCurrentPath] = useState('');
  const [parentPath, setParentPath] = useState<string | null>(null);
  const [dirs, setDirs] = useState<DirEntry[]>([]);
  const [quick, setQuick] = useState<DirEntry[]>([]);
  const [roots, setRoots] = useState<DirEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newProjectName, setNewProjectName] = useState('');
  const [creatingNew, setCreatingNew] = useState(initialMode === 'new');

  const browseTo = async (targetPath = '') => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const url = targetPath
        ? `/api/ide/browse?path=${encodeURIComponent(targetPath)}`
        : '/api/ide/browse';
      const res = await fetch(url, { headers: { 'x-ide-token': token } });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Cannot browse directory');
        return;
      }
      setCurrentPath(data.currentPath || '');
      setParentPath(data.parentPath || null);
      setDirs(data.dirs || []);
      if (data.quick) setQuick(data.quick);
      if (data.roots) setRoots(data.roots);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Browse failed');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    const t = setTimeout(() => {
      setCreatingNew(initialMode === 'new');
      setNewProjectName('');
      browseTo('');
    }, 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialMode, token]);

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !currentPath || !newProjectName.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/ide/browse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-ide-token': token },
        body: JSON.stringify({ parentPath: currentPath, projectName: newProjectName.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to create project');
        return;
      }
      await onSelectFolder(data.workspace.rootPath);
      onClose();
    } finally {
      setLoading(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Browse local folders"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-2xl glass-surface overflow-hidden flex flex-col max-h-[82vh]"
          >
            {/* Header */}
            <div className="px-5 py-3.5 border-b border-[var(--border-subtle)] flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
                <Folder className="w-4 h-4 text-[var(--accent-secondary)]" />
                <span>{creatingNew ? 'Create New Project Folder' : 'Browse Local Folders'}</span>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-white/5"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Quick Bar + Current Path */}
            <div className="px-5 py-3 border-b border-[var(--border-subtle)] space-y-2.5 bg-black/20 shrink-0">
              <div className="flex flex-wrap items-center gap-1.5">
                {quick.map((q) => (
                  <button
                    key={q.path}
                    type="button"
                    onClick={() => browseTo(q.path)}
                    className="px-2.5 py-1 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    {q.name}
                  </button>
                ))}
                {roots.map((r) => (
                  <button
                    key={r.path}
                    type="button"
                    onClick={() => browseTo(r.path)}
                    className="px-2 py-1 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-[var(--border-subtle)] text-xs font-mono text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  >
                    {r.name}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!parentPath}
                  onClick={() => parentPath && browseTo(parentPath)}
                  className="p-1.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-40"
                  title="Up one folder"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <div className="flex-1 bg-[var(--bg-base)] border border-[var(--border-subtle)] rounded-lg px-3 py-1.5 text-xs font-mono text-[var(--text-primary)] truncate">
                  {currentPath || '...'}
                </div>
                <button
                  type="button"
                  onClick={() => setCreatingNew((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs border transition-colors ${
                    creatingNew
                      ? 'bg-[var(--accent-primary)]/20 border-[var(--border-active)] text-[var(--text-primary)]'
                      : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <FolderPlus className="w-3.5 h-3.5" />
                  <span>New folder</span>
                </button>
              </div>

              {creatingNew && (
                <form onSubmit={handleCreateProject} className="flex items-center gap-2 pt-1">
                  <input
                    autoFocus
                    type="text"
                    value={newProjectName}
                    onChange={(e) => setNewProjectName(e.target.value)}
                    placeholder="New project name (e.g. todo-app)"
                    className="flex-1 bg-[var(--bg-base)] border border-[var(--border-active)] rounded-lg px-3 py-1.5 text-xs font-mono text-[var(--text-primary)] outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!newProjectName.trim() || loading}
                    className="px-3 py-1.5 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white text-xs font-medium disabled:opacity-40"
                  >
                    Create & Open
                  </button>
                </form>
              )}
            </div>

            {error && (
              <div className="px-5 py-2 bg-red-950/50 border-b border-red-500/30 text-xs text-red-200">
                {error}
              </div>
            )}

            {/* Folder List */}
            <div className="flex-1 overflow-y-auto custom-scrollbar p-2.5">
              {loading ? (
                <div className="py-12 flex items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
                  <Loader2 className="w-4 h-4 animate-spin text-[var(--accent-secondary)]" />
                  Loading directories...
                </div>
              ) : dirs.length === 0 ? (
                <div className="py-12 text-center text-xs text-[var(--text-muted)]">
                  No subdirectories here. You can select this folder or create a new project inside it.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
                  {dirs.map((d) => (
                    <button
                      key={d.path}
                      type="button"
                      onClick={() => browseTo(d.path)}
                      className="flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-white/[0.05] text-left text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
                    >
                      <Folder className="w-4 h-4 text-[var(--accent-secondary)] shrink-0" />
                      <span className="truncate">{d.name}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="px-5 py-3 border-t border-[var(--border-subtle)] flex items-center justify-between bg-black/25 shrink-0">
              <span className="text-[11px] font-mono text-[var(--text-muted)] truncate max-w-sm">
                {currentPath}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3 py-1.5 rounded-xl border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!currentPath || loading}
                  onClick={async () => {
                    await onSelectFolder(currentPath);
                    onClose();
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white text-xs font-medium disabled:opacity-40"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Open This Folder</span>
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
