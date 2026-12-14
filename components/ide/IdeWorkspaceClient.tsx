'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import Editor from '@monaco-editor/react';
import {
  FolderOpen,
  Search,
  GitBranch,
  Terminal as TerminalIcon,
  Save,
  X,
  ArrowLeft,
  Bot,
  Eye,
} from 'lucide-react';
import FileTree from './FileTree';
import TerminalPane from './TerminalPane';
import AgentPanel from './AgentPanel';
import PreviewPane from './PreviewPane';
import type { FileNode } from '@/app/api/ide/files/route';
import type { SearchMatch } from '@/app/api/ide/search/route';

interface WorkspaceRecord {
  id: string;
  name: string;
  rootPath: string;
}

interface OpenTab {
  path: string;
  content: string;
  savedContent: string;
  isDiff?: boolean;
}

function getMonacoLanguage(filePath: string): string {
  const ext = filePath.split('.').pop()?.toLowerCase();
  const map: Record<string, string> = {
    ts: 'typescript',
    tsx: 'typescript',
    js: 'javascript',
    jsx: 'javascript',
    json: 'json',
    css: 'css',
    html: 'html',
    md: 'markdown',
    py: 'python',
    sql: 'sql',
  };
  return (ext && map[ext]) || 'plaintext';
}

export default function IdeWorkspaceClient() {
  const [token, setToken] = useState<string | null>(null);
  const [sidecarPort, setSidecarPort] = useState<number>(3098);
  const [workspaces, setWorkspaces] = useState<WorkspaceRecord[]>([]);
  const [activeWorkspace, setActiveWorkspace] = useState<WorkspaceRecord | null>(null);
  const [folderInput, setFolderInput] = useState('');
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);

  const [leftTab, setLeftTab] = useState<'files' | 'search' | 'git'>('files');
  const [tree, setTree] = useState<FileNode[]>([]);
  const [tabs, setTabs] = useState<OpenTab[]>([]);
  const [activeTabPath, setActiveTabPath] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchMatch[]>([]);
  const [gitEntries, setGitEntries] = useState<Array<{ status: string; path: string }>>([]);
  const [isGitRepo, setIsGitRepo] = useState(false);

  const [showTerminal, setShowTerminal] = useState(true);
  const [rightTab, setRightTab] = useState<'agent' | 'preview'>('agent');
  const [previewUrl, setPreviewUrl] = useState('http://127.0.0.1:4173');

  const ideFetch = useCallback(
    async (url: string, init?: RequestInit) => {
      if (!token) throw new Error('IDE session not ready');
      return fetch(url, {
        ...init,
        headers: {
          ...(init?.headers || {}),
          'x-ide-token': token,
        },
      });
    },
    [token]
  );

  // Bootstrap IDE session token + recent workspaces
  useEffect(() => {
    fetch('/api/ide/session')
      .then((r) => r.json())
      .then((data) => {
        if (data.token) {
          setToken(data.token);
          if (data.sidecarPort) setSidecarPort(data.sidecarPort);
        }
      })
      .catch(console.error);
  }, []);

  const refreshTree = useCallback(
    async (wsId: string) => {
      const res = await ideFetch(`/api/ide/files?workspaceId=${encodeURIComponent(wsId)}&path=.`);
      if (res.ok) {
        const data = await res.json();
        setTree(data.tree || []);
      }
    },
    [ideFetch]
  );

  const refreshGit = useCallback(
    async (wsId: string) => {
      const res = await ideFetch(`/api/ide/git?workspaceId=${encodeURIComponent(wsId)}`);
      if (res.ok) {
        const data = await res.json();
        setIsGitRepo(Boolean(data.isRepo));
        setGitEntries(data.entries || []);
      }
    },
    [ideFetch]
  );

  useEffect(() => {
    if (!token) return;
    ideFetch('/api/ide/workspaces')
      .then((r) => r.json())
      .then((data) => {
        const list: WorkspaceRecord[] = data.workspaces || [];
        setWorkspaces(list);
        if (list.length > 0 && !activeWorkspace) {
          setActiveWorkspace(list[0]);
          setFolderInput(list[0].rootPath);
        }
      })
      .catch(console.error);
  }, [token, ideFetch, activeWorkspace]);

  useEffect(() => {
    if (!token || !activeWorkspace) return;
    const t = setTimeout(() => {
      refreshTree(activeWorkspace.id);
      refreshGit(activeWorkspace.id);
    }, 0);
    return () => clearTimeout(t);
  }, [token, activeWorkspace, refreshTree, refreshGit]);

  const handleOpenWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    setWorkspaceError(null);
    try {
      const res = await ideFetch('/api/ide/workspaces', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rootPath: folderInput }),
      });
      const data = await res.json();
      if (!res.ok) {
        setWorkspaceError(data.error || 'Failed to open folder');
        return;
      }
      setActiveWorkspace(data.workspace);
      setTabs([]);
      setActiveTabPath(null);
      setWorkspaces((prev) => [
        data.workspace,
        ...prev.filter((w) => w.id !== data.workspace.id),
      ]);
    } catch (err: unknown) {
      setWorkspaceError(err instanceof Error ? err.message : 'Failed to open workspace');
    }
  };

  const openFile = async (filePath: string) => {
    if (!activeWorkspace) return;
    const existing = tabs.find((t) => t.path === filePath && !t.isDiff);
    if (existing) {
      setActiveTabPath(filePath);
      return;
    }
    const res = await ideFetch(
      `/api/ide/files?workspaceId=${encodeURIComponent(activeWorkspace.id)}&path=${encodeURIComponent(
        filePath
      )}`
    );
    if (res.ok) {
      const data = await res.json();
      const content = String(data.content ?? '');
      setTabs((prev) => [...prev, { path: filePath, content, savedContent: content }]);
      setActiveTabPath(filePath);
    }
  };

  const openDiff = async (filePath: string) => {
    if (!activeWorkspace) return;
    const res = await ideFetch(
      `/api/ide/git?workspaceId=${encodeURIComponent(activeWorkspace.id)}&path=${encodeURIComponent(
        filePath
      )}`
    );
    if (res.ok) {
      const data = await res.json();
      const diffTabPath = `diff:${filePath}`;
      const diffContent = data.diff || '(No unstaged or staged diff — file may be untracked)';
      setTabs((prev) => [
        ...prev.filter((t) => t.path !== diffTabPath),
        { path: diffTabPath, content: diffContent, savedContent: diffContent, isDiff: true },
      ]);
      setActiveTabPath(diffTabPath);
    }
  };

  const saveActiveTab = useCallback(async () => {
    if (!activeWorkspace || !activeTabPath) return;
    const tab = tabs.find((t) => t.path === activeTabPath);
    if (!tab || tab.isDiff) return;

    const res = await ideFetch('/api/ide/files', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        workspaceId: activeWorkspace.id,
        path: tab.path,
        content: tab.content,
      }),
    });
    if (res.ok) {
      setTabs((prev) =>
        prev.map((t) => (t.path === tab.path ? { ...t, savedContent: t.content } : t))
      );
      refreshGit(activeWorkspace.id);
    }
  }, [activeWorkspace, activeTabPath, tabs, ideFetch, refreshGit]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        saveActiveTab();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [saveActiveTab]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace || !searchQuery.trim()) return;
    const res = await ideFetch(
      `/api/ide/search?workspaceId=${encodeURIComponent(activeWorkspace.id)}&q=${encodeURIComponent(
        searchQuery.trim()
      )}`
    );
    if (res.ok) {
      const data = await res.json();
      setSearchResults(data.matches || []);
    }
  };

  const activeTab = tabs.find((t) => t.path === activeTabPath) || null;

  return (
    <div className="flex flex-col h-screen w-full bg-[var(--bg-base)] text-[var(--text-primary)] overflow-hidden">
      {/* Top IDE Bar */}
      <header className="h-12 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <Link
            href="/chat"
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-white/5 border border-[var(--border-subtle)]"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Chat</span>
          </Link>
          <span className="text-xs font-mono font-semibold text-[var(--accent-secondary)]">
            LocalChat IDE
          </span>
        </div>

        {/* Workspace Folder Picker */}
        <form onSubmit={handleOpenWorkspace} className="flex items-center gap-2 flex-1 max-w-xl">
          <div className="relative flex-1 flex items-center">
            <FolderOpen className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 pointer-events-none" />
            <input
              type="text"
              value={folderInput}
              onChange={(e) => setFolderInput(e.target.value)}
              placeholder="Enter local folder path (e.g. C:\Users\...\my-app)"
              list="recent-workspaces"
              className="w-full bg-[var(--bg-base)] border border-[var(--border-subtle)] rounded-lg pl-8 pr-3 py-1 text-xs font-mono text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--border-active)]"
            />
            <datalist id="recent-workspaces">
              {workspaces.map((w) => (
                <option key={w.id} value={w.rootPath} />
              ))}
            </datalist>
          </div>
          <button
            type="submit"
            className="px-3 py-1 rounded-lg bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white text-xs font-medium shrink-0"
          >
            Open
          </button>
        </form>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowTerminal((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs border transition-colors ${
              showTerminal
                ? 'bg-[var(--accent-secondary)]/15 border-[var(--accent-secondary)]/40 text-[var(--text-primary)]'
                : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <TerminalIcon className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Terminal</span>
          </button>
        </div>
      </header>

      {workspaceError && (
        <div className="px-4 py-2 bg-red-950/60 border-b border-red-500/30 text-xs text-red-200">
          {workspaceError}
        </div>
      )}

      {/* Main 3-Column IDE Grid */}
      <div className="flex-1 flex min-h-0">
        {/* Left Sidebar: Files / Search / Git */}
        <aside className="w-64 border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] flex flex-col shrink-0">
          <div className="grid grid-cols-3 border-b border-[var(--border-subtle)] text-xs">
            <button
              type="button"
              onClick={() => setLeftTab('files')}
              className={`py-2 flex items-center justify-center gap-1 border-b-2 transition-colors ${
                leftTab === 'files'
                  ? 'border-[var(--accent-primary)] text-[var(--text-primary)]'
                  : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>Files</span>
            </button>
            <button
              type="button"
              onClick={() => setLeftTab('search')}
              className={`py-2 flex items-center justify-center gap-1 border-b-2 transition-colors ${
                leftTab === 'search'
                  ? 'border-[var(--accent-primary)] text-[var(--text-primary)]'
                  : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Search className="w-3.5 h-3.5" />
              <span>Search</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setLeftTab('git');
                if (activeWorkspace) refreshGit(activeWorkspace.id);
              }}
              className={`py-2 flex items-center justify-center gap-1 border-b-2 transition-colors ${
                leftTab === 'git'
                  ? 'border-[var(--accent-primary)] text-[var(--text-primary)]'
                  : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <GitBranch className="w-3.5 h-3.5" />
              <span>Git</span>
            </button>
          </div>

          <div className="flex-1 min-h-0">
            {leftTab === 'files' && activeWorkspace && (
              <FileTree
                nodes={tree}
                activePath={activeTabPath}
                onSelectFile={openFile}
                onCreate={async (targetPath, kind) => {
                  await ideFetch('/api/ide/files', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ workspaceId: activeWorkspace.id, path: targetPath, kind }),
                  });
                  refreshTree(activeWorkspace.id);
                  if (kind === 'file') openFile(targetPath);
                }}
                onRename={async (oldPath, newPath) => {
                  await ideFetch('/api/ide/files', {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ workspaceId: activeWorkspace.id, oldPath, newPath }),
                  });
                  refreshTree(activeWorkspace.id);
                }}
                onDelete={async (targetPath) => {
                  await ideFetch(
                    `/api/ide/files?workspaceId=${encodeURIComponent(
                      activeWorkspace.id
                    )}&path=${encodeURIComponent(targetPath)}`,
                    { method: 'DELETE' }
                  );
                  setTabs((prev) => prev.filter((t) => t.path !== targetPath));
                  if (activeTabPath === targetPath) setActiveTabPath(null);
                  refreshTree(activeWorkspace.id);
                }}
              />
            )}

            {leftTab === 'search' && (
              <div className="flex flex-col h-full p-2.5 gap-2">
                <form onSubmit={handleSearch} className="flex gap-1.5">
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search across files..."
                    className="flex-1 bg-[var(--bg-base)] border border-[var(--border-subtle)] rounded-lg px-2.5 py-1.5 text-xs outline-none focus:border-[var(--border-active)]"
                  />
                  <button
                    type="submit"
                    className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs"
                  >
                    Go
                  </button>
                </form>
                <div className="flex-1 overflow-y-auto custom-scrollbar space-y-1">
                  {searchResults.map((m, idx) => (
                    <button
                      key={`${m.file}-${m.line}-${idx}`}
                      type="button"
                      onClick={() => openFile(m.file)}
                      className="w-full text-left p-2 rounded-lg hover:bg-white/[0.04] border border-transparent hover:border-[var(--border-subtle)]"
                    >
                      <div className="text-[11px] font-mono text-[var(--accent-secondary)] truncate">
                        {m.file}:{m.line}
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)] truncate">
                        {m.text}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {leftTab === 'git' && (
              <div className="p-2.5 h-full overflow-y-auto custom-scrollbar space-y-1">
                {!isGitRepo ? (
                  <div className="text-xs text-[var(--text-muted)] text-center py-6">
                    Not a git repository
                  </div>
                ) : gitEntries.length === 0 ? (
                  <div className="text-xs text-[var(--text-muted)] text-center py-6">
                    Working tree clean
                  </div>
                ) : (
                  gitEntries.map((g) => (
                    <button
                      key={g.path}
                      type="button"
                      onClick={() => openDiff(g.path)}
                      className="w-full flex items-center justify-between px-2 py-1.5 rounded-lg text-xs hover:bg-white/[0.04] text-left"
                    >
                      <span className="truncate text-[var(--text-secondary)]">{g.path}</span>
                      <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[var(--accent-primary)]/15 text-[var(--accent-primary)] ml-2">
                        {g.status}
                      </span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
        </aside>

        {/* Center: Editor + Bottom Terminal */}
        <main className="flex-1 flex flex-col min-w-0">
          {/* Open Tabs */}
          <div className="h-9 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center justify-between px-2 shrink-0 overflow-x-auto custom-scrollbar">
            <div className="flex items-center gap-1">
              {tabs.map((t) => {
                const isDirty = !t.isDiff && t.content !== t.savedContent;
                const isActive = t.path === activeTabPath;
                return (
                  <div
                    key={t.path}
                    onClick={() => setActiveTabPath(t.path)}
                    className={`flex items-center gap-2 px-2.5 py-1 rounded-lg text-xs cursor-pointer transition-colors ${
                      isActive
                        ? 'bg-[var(--bg-base)] text-[var(--text-primary)] border border-[var(--border-subtle)]'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <span className="font-mono truncate max-w-[160px]">
                      {t.path}
                      {isDirty ? ' •' : ''}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setTabs((prev) => prev.filter((x) => x.path !== t.path));
                        if (isActive) setActiveTabPath(null);
                      }}
                      className="hover:text-red-400"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
            </div>

            {activeTab && !activeTab.isDiff && activeTab.content !== activeTab.savedContent && (
              <button
                type="button"
                onClick={saveActiveTab}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--accent-primary)] text-white text-xs shrink-0"
              >
                <Save className="w-3 h-3" />
                Save
              </button>
            )}
          </div>

          {/* Monaco Editor */}
          <div className="flex-1 min-h-0 bg-[#0d0d12]">
            {activeTab ? (
              <Editor
                height="100%"
                theme="vs-dark"
                language={activeTab.isDiff ? 'diff' : getMonacoLanguage(activeTab.path)}
                value={activeTab.content}
                options={{
                  readOnly: Boolean(activeTab.isDiff),
                  minimap: { enabled: false },
                  fontSize: 13,
                  fontFamily: 'var(--font-geist-mono), monospace',
                  automaticLayout: true,
                }}
                onChange={(val) => {
                  if (activeTab.isDiff) return;
                  setTabs((prev) =>
                    prev.map((t) =>
                      t.path === activeTab.path ? { ...t, content: val ?? '' } : t
                    )
                  );
                }}
              />
            ) : (
              <div className="h-full flex flex-col items-center justify-center text-center p-6 text-[var(--text-muted)]">
                <p className="text-sm text-[var(--text-secondary)]">
                  {activeWorkspace
                    ? 'Select a file from the explorer or ask the Agent to build.'
                    : 'Open a local workspace folder above to begin.'}
                </p>
              </div>
            )}
          </div>

          {/* Bottom Terminal */}
          {showTerminal && (
            <div className="h-52 border-t border-[var(--border-subtle)] shrink-0">
              <TerminalPane
                workspaceRoot={activeWorkspace?.rootPath || null}
                token={token}
                sidecarPort={sidecarPort}
              />
            </div>
          )}
        </main>

        {/* Right Pane: Agent & Live Preview */}
        <aside className="w-96 border-l border-[var(--border-subtle)] bg-[var(--bg-surface)] flex flex-col shrink-0">
          <div className="grid grid-cols-2 border-b border-[var(--border-subtle)] text-xs shrink-0">
            <button
              type="button"
              onClick={() => setRightTab('agent')}
              className={`py-2 flex items-center justify-center gap-1.5 border-b-2 transition-colors ${
                rightTab === 'agent'
                  ? 'border-[var(--accent-primary)] text-[var(--text-primary)] font-semibold'
                  : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Bot className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
              <span>Local Agent</span>
            </button>
            <button
              type="button"
              onClick={() => setRightTab('preview')}
              className={`py-2 flex items-center justify-center gap-1.5 border-b-2 transition-colors ${
                rightTab === 'preview'
                  ? 'border-[var(--accent-secondary)] text-[var(--text-primary)] font-semibold'
                  : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Eye className="w-3.5 h-3.5 text-[var(--accent-secondary)]" />
              <span>Preview</span>
            </button>
          </div>

          <div className="flex-1 min-h-0">
            {rightTab === 'agent' ? (
              <AgentPanel
                workspaceId={activeWorkspace?.id || null}
                token={token}
                onWorkspaceMutated={() => {
                  if (activeWorkspace) {
                    refreshTree(activeWorkspace.id);
                    refreshGit(activeWorkspace.id);
                  }
                }}
                onPreviewUrlChange={(url) => {
                  setPreviewUrl(url);
                  setRightTab('preview');
                }}
              />
            ) : (
              <PreviewPane
                workspaceRoot={activeWorkspace?.rootPath || null}
                token={token}
                sidecarPort={sidecarPort}
                previewUrl={previewUrl}
                onPreviewUrlChange={setPreviewUrl}
              />
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
