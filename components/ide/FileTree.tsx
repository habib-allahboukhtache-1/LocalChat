'use client';

import { useState } from 'react';
import {
  ChevronRight,
  ChevronDown,
  Folder,
  FolderOpen,
  FilePlus,
  FolderPlus,
  Pencil,
  Trash2,
} from 'lucide-react';
import type { FileNode } from '@/app/api/ide/files/route';
import { FileTypeIcon } from './fileIcon';

interface FileTreeProps {
  nodes: FileNode[];
  activePath: string | null;
  touchedFiles?: Record<string, 'read' | 'write'>;
  onSelectFile: (path: string) => void;
  onCreate: (path: string, kind: 'file' | 'dir') => Promise<void>;
  onRename: (oldPath: string, newPath: string) => Promise<void>;
  onDelete: (path: string) => Promise<void>;
}

export default function FileTree({
  nodes,
  activePath,
  touchedFiles = {},
  onSelectFile,
  onCreate,
  onRename,
  onDelete,
}: FileTreeProps) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [creatingIn, setCreatingIn] = useState<{ parent: string; kind: 'file' | 'dir' } | null>(null);
  const [newName, setNewName] = useState('');
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renameVal, setRenameVal] = useState('');

  const toggleDir = (dirPath: string) => {
    setExpanded((prev) => ({ ...prev, [dirPath]: !prev[dirPath] }));
  };

  const submitCreate = async () => {
    const trimmed = newName.trim();
    if (!trimmed || !creatingIn) {
      setCreatingIn(null);
      return;
    }
    const target = creatingIn.parent ? `${creatingIn.parent}/${trimmed}` : trimmed;
    await onCreate(target, creatingIn.kind);
    if (creatingIn.parent) {
      setExpanded((prev) => ({ ...prev, [creatingIn.parent]: true }));
    }
    setCreatingIn(null);
    setNewName('');
  };

  const submitRename = async (oldPath: string) => {
    const trimmed = renameVal.trim();
    if (!trimmed) {
      setRenamingPath(null);
      return;
    }
    const parts = oldPath.split('/');
    parts[parts.length - 1] = trimmed;
    const nextPath = parts.join('/');
    if (nextPath !== oldPath) {
      await onRename(oldPath, nextPath);
    }
    setRenamingPath(null);
  };

  const renderNode = (node: FileNode, depth = 0) => {
    const isDir = node.kind === 'dir';
    const isOpen = !!expanded[node.path];
    const isActive = activePath === node.path;
    const isRenaming = renamingPath === node.path;
    const touchKind = touchedFiles[node.path];

    return (
      <div key={node.path}>
        <div
          onClick={() => (isDir ? toggleDir(node.path) : onSelectFile(node.path))}
          style={{ paddingLeft: `${8 + depth * 14}px` }}
          className={`group flex items-center justify-between pr-2 py-1 text-xs rounded-lg cursor-pointer transition-all ${
            touchKind === 'write'
              ? 'bg-[var(--accent-primary)]/20 text-[var(--text-primary)] ring-1 ring-[var(--accent-primary)]/50 shadow-[0_0_12px_rgba(139,92,246,0.28)] animate-pulse motion-reduce:animate-none'
              : touchKind === 'read'
              ? 'bg-[var(--accent-secondary)]/15 text-[var(--text-primary)] ring-1 ring-[var(--accent-secondary)]/45 shadow-[0_0_12px_rgba(34,211,238,0.22)] animate-pulse motion-reduce:animate-none'
              : isActive
              ? 'bg-[var(--accent-primary)]/18 text-[var(--text-primary)]'
              : 'text-[var(--text-secondary)] hover:bg-white/[0.04] hover:text-[var(--text-primary)]'
          }`}
        >
          <div className="flex items-center gap-1.5 min-w-0 flex-1">
            {isDir ? (
              <>
                {isOpen ? (
                  <ChevronDown className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                )}
                {isOpen ? (
                  <FolderOpen className="w-3.5 h-3.5 text-[var(--accent-secondary)] shrink-0" />
                ) : (
                  <Folder className="w-3.5 h-3.5 text-[var(--accent-secondary)] shrink-0" />
                )}
              </>
            ) : (
              <span className="ml-4 shrink-0">
                <FileTypeIcon filePath={node.path} />
              </span>
            )}

            {isRenaming ? (
              <input
                autoFocus
                value={renameVal}
                onChange={(e) => setRenameVal(e.target.value)}
                onBlur={() => submitRename(node.path)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') submitRename(node.path);
                  if (e.key === 'Escape') setRenamingPath(null);
                }}
                onClick={(e) => e.stopPropagation()}
                className="w-full bg-[var(--bg-base)] border border-[var(--border-active)] rounded px-1.5 py-0.5 text-xs text-[var(--text-primary)] outline-none"
              />
            ) : (
              <span className="truncate">{node.name}</span>
            )}
          </div>

          {!isRenaming && (
            <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 shrink-0">
              {isDir && (
                <button
                  type="button"
                  title="New File"
                  onClick={(e) => {
                    e.stopPropagation();
                    setExpanded((prev) => ({ ...prev, [node.path]: true }));
                    setCreatingIn({ parent: node.path, kind: 'file' });
                    setNewName('');
                  }}
                  className="p-0.5 rounded hover:bg-white/10 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  <FilePlus className="w-3 h-3" />
                </button>
              )}
              <button
                type="button"
                title="Rename"
                onClick={(e) => {
                  e.stopPropagation();
                  setRenamingPath(node.path);
                  setRenameVal(node.name);
                }}
                className="p-0.5 rounded hover:bg-white/10 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <Pencil className="w-3 h-3" />
              </button>
              <button
                type="button"
                title="Delete"
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete(node.path);
                }}
                className="p-0.5 rounded hover:bg-white/10 text-[var(--text-muted)] hover:text-red-400"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          )}
        </div>

        {isDir && isOpen && node.children && (
          <div>
            {creatingIn?.parent === node.path && (
              <div style={{ paddingLeft: `${24 + depth * 14}px` }} className="pr-2 py-1">
                <input
                  autoFocus
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  onBlur={submitCreate}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') submitCreate();
                    if (e.key === 'Escape') setCreatingIn(null);
                  }}
                  placeholder={creatingIn.kind === 'dir' ? 'folder-name' : 'file.ts'}
                  className="w-full bg-[var(--bg-base)] border border-[var(--border-active)] rounded px-2 py-0.5 text-xs text-[var(--text-primary)] outline-none"
                />
              </div>
            )}
            {node.children.map((child) => renderNode(child, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between px-3 py-2 border-b border-[var(--border-subtle)] shrink-0">
        <span className="text-[11px] font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          Files
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            title="New File"
            onClick={() => {
              setCreatingIn({ parent: '', kind: 'file' });
              setNewName('');
            }}
            className="p-1 rounded hover:bg-white/5 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <FilePlus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title="New Folder"
            onClick={() => {
              setCreatingIn({ parent: '', kind: 'dir' });
              setNewName('');
            }}
            className="p-1 rounded hover:bg-white/5 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <FolderPlus className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto custom-scrollbar p-1.5 space-y-0.5">
        {creatingIn?.parent === '' && (
          <div className="px-2 py-1">
            <input
              autoFocus
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onBlur={submitCreate}
              onKeyDown={(e) => {
                if (e.key === 'Enter') submitCreate();
                if (e.key === 'Escape') setCreatingIn(null);
              }}
              placeholder={creatingIn.kind === 'dir' ? 'folder-name' : 'file.ts'}
              className="w-full bg-[var(--bg-base)] border border-[var(--border-active)] rounded px-2 py-0.5 text-xs text-[var(--text-primary)] outline-none"
            />
          </div>
        )}
        {nodes.length === 0 ? (
          <div className="text-xs text-[var(--text-muted)] text-center py-8 px-3">
            Workspace is empty
          </div>
        ) : (
          nodes.map((node) => renderNode(node))
        )}
      </div>
    </div>
  );
}
