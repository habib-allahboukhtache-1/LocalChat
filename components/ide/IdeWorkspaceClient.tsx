'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Editor, { type Monaco } from '@monaco-editor/react';

type StandaloneEditor = Parameters<NonNullable<React.ComponentProps<typeof Editor>['onMount']>>[0];
import { motion } from 'motion/react';
import {
  FolderOpen,
  FolderPlus,
  Search,
  GitBranch,
  Terminal as TerminalIcon,
  Save,
  X,
  Bot,
  Eye,
  LayoutGrid,
  Code2,
  Maximize2,
  Minimize2,
  PanelLeft,
  PanelRight,
  Clock,
  ArrowRight,
  AlertTriangle,
  Columns2,
  AlertCircle,
  ScrollText,
  RefreshCw,
  ChevronRight,
  Cpu,
  Activity,
  Globe,
} from 'lucide-react';
import CoreOrb, { type CoreState } from '@/components/CoreOrb';
import NeuralField from '@/components/NeuralField';
import SpotlightCard from '@/components/SpotlightCard';
import ModeSwitchBar from '@/components/ModeSwitchBar';
import { useShortcutLabel } from '@/lib/useShortcutLabel';
import type { AgentCorePhase } from '@/lib/ide/agentRunner';
import FileTree from './FileTree';
import { FileTypeIcon } from './fileIcon';
import TerminalPane from './TerminalPane';
import AgentPanel from './AgentPanel';
import PreviewPane from './PreviewPane';
import MissionControlView from './MissionControlView';
import IdeCommandPalette from './IdeCommandPalette';
import FolderPickerModal from './FolderPickerModal';
import type { FileNode } from '@/app/api/ide/files/route';
import type { SearchMatch } from '@/app/api/ide/search/route';
import type { IdeDiagnostic } from '@/app/api/ide/diagnostics/route';

interface WorkspaceRecord {
  id: string;
  name: string;
  rootPath: string;
  lastOpenedAt?: string;
}

interface OpenTab {
  path: string;
  content: string;
  savedContent: string;
  isDiff?: boolean;
}

interface LayoutPrefs {
  explorerWidth: number;
  rightWidth: number;
  terminalHeight: number;
  showExplorer: boolean;
  showRight: boolean;
  showTerminal: boolean;
}

const DEFAULT_LAYOUT: LayoutPrefs = {
  explorerWidth: 248,
  rightWidth: 384,
  terminalHeight: 204,
  showExplorer: true,
  showRight: true,
  showTerminal: true,
};

const LAYOUT_STORAGE_KEY = 'localchat_ide_layout';
const IDE_STATE_KEY = 'localchat_ide_state';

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

function configureMonaco(monaco: Monaco) {
  // Disable Monaco's built-in TS/JS validation to prevent false red squiggles when
  // workspace tsconfig / node_modules/@types are not loaded in the browser worker.
  // Real diagnostics come from backend `tsc --noEmit` + `eslint` in the Problems panel.
  monaco.languages.typescript.typescriptDefaults.setDiagnosticsOptions({
    noSemanticValidation: true,
    noSyntaxValidation: true,
    noSuggestionDiagnostics: true,
  });
  monaco.languages.typescript.javascriptDefaults.setDiagnosticsOptions({
    noSemanticValidation: true,
    noSyntaxValidation: true,
    noSuggestionDiagnostics: true,
  });
  monaco.languages.typescript.typescriptDefaults.setCompilerOptions({
    jsx: monaco.languages.typescript.JsxEmit.ReactJSX,
    target: monaco.languages.typescript.ScriptTarget.ESNext,
    moduleResolution: monaco.languages.typescript.ModuleResolutionKind.NodeJs,
    allowNonTsExtensions: true,
  });

  monaco.editor.defineTheme('localchat-void', {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'comment', foreground: '6b6b84', fontStyle: 'italic' },
      { token: 'keyword', foreground: 'a78bfa' },
      { token: 'string', foreground: '22d3ee' },
      { token: 'number', foreground: 'f472b6' },
      { token: 'type', foreground: '67e8f9' },
    ],
    colors: {
      'editor.background': '#0a0a10',
      'editor.foreground': '#f4f4f8',
      'editorLineNumber.foreground': '#4f4f66',
      'editorLineNumber.activeForeground': '#a78bfa',
      'editor.selectionBackground': '#8b5cf638',
      'editor.lineHighlightBackground': '#141420',
      'editorCursor.foreground': '#22d3ee',
      'editorWidget.background': '#11111b',
      'editorWidget.border': '#ffffff1f',
      'editorBracketHighlight.foreground1': '#a78bfa',
      'editorBracketHighlight.foreground2': '#22d3ee',
      'editorBracketHighlight.foreground3': '#34d399',
      'editorBracketHighlight.foreground4': '#f472b6',
      'editorBracketHighlight.unexpectedBracket.foreground': '#f59e0b',
      'minimap.background': '#09090f',
      'minimapSlider.background': '#8b5cf624',
      'minimapSlider.hoverBackground': '#8b5cf644',
      'minimapSlider.activeBackground': '#22d3ee55',
      'minimap.errorHighlight': '#00000000',
      'minimap.warningHighlight': '#00000000',
      'editorOverviewRuler.border': '#00000000',
    },
  });
}

function mapCorePhaseToOrb(phase: AgentCorePhase): CoreState {
  switch (phase) {
    case 'planning':
    case 'waiting':
      return 'thinking';
    case 'reading':
    case 'writing':
    case 'running':
      return 'streaming';
    case 'error':
      return 'error';
    default:
      return 'idle';
  }
}

const PHASE_LABEL: Record<AgentCorePhase, string> = {
  idle: 'Ready',
  planning: 'Planning',
  reading: 'Reading',
  writing: 'Writing',
  running: 'Running',
  waiting: 'Waiting for you',
  error: 'Error',
};

export default function IdeWorkspaceClient() {
  const shortcutLabel = useShortcutLabel();

  const [token, setToken] = useState<string | null>(null);
  const [sidecarPort, setSidecarPort] = useState<number>(3098);
  const [workspaces, setWorkspaces] = useState<WorkspaceRecord[]>([]);
  const [activeWorkspace, setActiveWorkspace] = useState<WorkspaceRecord | null>(null);
  const [showWelcome, setShowWelcome] = useState(true);
  const [folderInput, setFolderInput] = useState('');
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [loadingWorkspaces, setLoadingWorkspaces] = useState(true);

  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerMode, setPickerMode] = useState<'browse' | 'new'>('browse');

  const [activeView, setActiveView] = useState<'mission' | 'editor'>('editor');
  const [focusMode, setFocusMode] = useState(false);
  const [layout, setLayout] = useState<LayoutPrefs>(DEFAULT_LAYOUT);

  const [leftTab, setLeftTab] = useState<'files' | 'search' | 'git'>('files');
  const [tree, setTree] = useState<FileNode[]>([]);
  const [tabs, setTabs] = useState<OpenTab[]>([]);
  const [activeTabPath, setActiveTabPath] = useState<string | null>(null);
  const [splitTabPath, setSplitTabPath] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchMatch[]>([]);
  const [gitEntries, setGitEntries] = useState<Array<{ status: string; path: string }>>([]);
  const [isGitRepo, setIsGitRepo] = useState(false);
  const [gitBranch, setGitBranch] = useState<string | null>(null);

  const [agentTelemetry, setAgentTelemetry] = useState<{
    model: string;
    contextUsed: number | null;
    contextMax: number;
    tokensPerSec: number | null;
  }>({
    model: '',
    contextUsed: null,
    contextMax: 16384,
    tokensPerSec: null,
  });

  const [bottomTab, setBottomTab] = useState<'terminal' | 'problems' | 'output'>('terminal');
  const [diagnostics, setDiagnostics] = useState<IdeDiagnostic[]>([]);
  const [loadingDiagnostics, setLoadingDiagnostics] = useState(false);
  const [runtimeProblems, setRuntimeProblems] = useState<string[]>([]);
  const [outputLogs, setOutputLogs] = useState<string[]>([]);

  const editorRef = useRef<StandaloneEditor | null>(null);

  const [rightTab, setRightTab] = useState<'agent' | 'preview'>('agent');
  const [previewUrl, setPreviewUrl] = useState('http://127.0.0.1:4173');

  const [corePhase, setCorePhase] = useState<AgentCorePhase>('idle');
  const [touchedFiles, setTouchedFiles] = useState<Record<string, 'read' | 'write'>>({});

  const draggingRef = useRef<{
    target: 'explorer' | 'right' | 'terminal';
    startPos: number;
    startSize: number;
  } | null>(null);

  // Restore layout preferences
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        const raw = localStorage.getItem(LAYOUT_STORAGE_KEY);
        if (raw) {
          setLayout((prev) => ({ ...prev, ...JSON.parse(raw) }));
        }
      } catch {}
    }, 0);
    return () => clearTimeout(t);
  }, []);

  const updateLayout = useCallback((patch: Partial<LayoutPrefs>) => {
    setLayout((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);

  // Mouse drag handlers for resizable panels
  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      const d = draggingRef.current;
      if (!d) return;
      if (d.target === 'explorer') {
        const next = Math.max(200, Math.min(420, d.startSize + (e.clientX - d.startPos)));
        updateLayout({ explorerWidth: next });
      } else if (d.target === 'right') {
        const next = Math.max(300, Math.min(560, d.startSize - (e.clientX - d.startPos)));
        updateLayout({ rightWidth: next });
      } else if (d.target === 'terminal') {
        const next = Math.max(130, Math.min(420, d.startSize - (e.clientY - d.startPos)));
        updateLayout({ terminalHeight: next });
      }
    };
    const onMouseUp = () => {
      draggingRef.current = null;
      document.body.style.cursor = '';
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [updateLayout]);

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

  // Bootstrap IDE session token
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
        setGitBranch(data.branch || (data.isRepo ? 'main' : null));
      }
    },
    [ideFetch]
  );

  // Load workspaces + restore active workspace/tabs across Chat <-> IDE switching
  useEffect(() => {
    if (!token) return;
    ideFetch('/api/ide/workspaces')
      .then(async (r) => {
        if (!r.ok) return { workspaces: [] };
        const text = await r.text();
        return text ? JSON.parse(text) : { workspaces: [] };
      })
      .then(async (data) => {
        const list: WorkspaceRecord[] = data.workspaces || [];
        setWorkspaces(list);

        try {
          const savedRaw = localStorage.getItem(IDE_STATE_KEY);
          if (savedRaw) {
            const saved = JSON.parse(savedRaw) as {
              workspaceId?: string;
              openPaths?: string[];
              activeTabPath?: string | null;
              splitTabPath?: string | null;
              activeView?: 'mission' | 'editor';
            };
            const found = list.find((w) => w.id === saved.workspaceId);
            if (found) {
              setActiveWorkspace(found);
              setFolderInput(found.rootPath);
              setShowWelcome(false);
              if (saved.activeView) setActiveView(saved.activeView);

              if (Array.isArray(saved.openPaths) && saved.openPaths.length > 0) {
                const loadedTabs: OpenTab[] = [];
                for (const p of saved.openPaths) {
                  if (p.startsWith('diff:')) continue;
                  const fRes = await ideFetch(
                    `/api/ide/files?workspaceId=${encodeURIComponent(found.id)}&path=${encodeURIComponent(p)}`
                  );
                  if (fRes.ok) {
                    const fd = await fRes.json();
                    const content = String(fd.content ?? '');
                    loadedTabs.push({ path: p, content, savedContent: content });
                  }
                }
                setTabs(loadedTabs);
                if (saved.activeTabPath) setActiveTabPath(saved.activeTabPath);
                if (saved.splitTabPath) setSplitTabPath(saved.splitTabPath);
              }
            }
          }
        } catch {}
      })
      .catch(console.error)
      .finally(() => setLoadingWorkspaces(false));
  }, [token, ideFetch]);

  // Persist open workspace & tabs so switching Chat <-> IDE never loses state
  useEffect(() => {
    if (!activeWorkspace) return;
    try {
      localStorage.setItem(
        IDE_STATE_KEY,
        JSON.stringify({
          workspaceId: activeWorkspace.id,
          openPaths: tabs.filter((t) => !t.isDiff).map((t) => t.path),
          activeTabPath,
          splitTabPath,
          activeView,
        })
      );
    } catch {}
  }, [activeWorkspace, tabs, activeTabPath, splitTabPath, activeView]);

  const refreshDiagnostics = useCallback(
    async (wsId: string) => {
      setLoadingDiagnostics(true);
      try {
        const res = await ideFetch(`/api/ide/diagnostics?workspaceId=${encodeURIComponent(wsId)}`);
        if (res.ok) {
          const data = await res.json();
          setDiagnostics(data.diagnostics || []);
        }
      } catch {
        // ignore
      } finally {
        setLoadingDiagnostics(false);
      }
    },
    [ideFetch]
  );

  useEffect(() => {
    if (!token || !activeWorkspace) return;
    const t = setTimeout(() => {
      refreshTree(activeWorkspace.id);
      refreshGit(activeWorkspace.id);
      refreshDiagnostics(activeWorkspace.id);
    }, 0);
    return () => clearTimeout(t);
  }, [token, activeWorkspace, refreshTree, refreshGit, refreshDiagnostics]);

  const openWorkspacePath = async (targetPath: string) => {
    setWorkspaceError(null);
    try {
      const res = await ideFetch('/api/ide/workspaces', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rootPath: targetPath }),
      });
      const data = await res.json();
      if (!res.ok) {
        setWorkspaceError(data.error || 'Failed to open folder');
        return;
      }
      setActiveWorkspace(data.workspace);
      setFolderInput(data.workspace.rootPath);
      setTabs([]);
      setActiveTabPath(null);
      setSplitTabPath(null);
      setShowWelcome(false);
      setWorkspaces((prev) => [
        data.workspace,
        ...prev.filter((w) => w.id !== data.workspace.id),
      ]);
    } catch (err: unknown) {
      setWorkspaceError(err instanceof Error ? err.message : 'Failed to open workspace');
    }
  };

  const handleOpenWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!folderInput.trim()) return;
    await openWorkspacePath(folderInput.trim());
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
      refreshDiagnostics(activeWorkspace.id);
    }
  }, [activeWorkspace, activeTabPath, tabs, ideFetch, refreshGit, refreshDiagnostics]);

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

  const handleFileTouched = useCallback((filePath: string, action: 'read' | 'write') => {
    setTouchedFiles((prev) => ({ ...prev, [filePath]: action }));
    setTimeout(() => {
      setTouchedFiles((prev) => {
        const copy = { ...prev };
        delete copy[filePath];
        return copy;
      });
    }, 3500);
  }, []);

  const activeTab = tabs.find((t) => t.path === activeTabPath) || null;
  const splitTab = tabs.find((t) => t.path === splitTabPath) || null;
  const effectiveShowExplorer = !focusMode && layout.showExplorer;
  const effectiveShowRight = !focusMode && layout.showRight;
  const effectiveShowTerminal = !focusMode && layout.showTerminal;
  const orbState = mapCorePhaseToOrb(corePhase);

  // --- WELCOME SCREEN ---
  if (showWelcome || !activeWorkspace) {
    return (
      <div className="relative min-h-screen w-full bg-[var(--bg-base)] text-[var(--text-primary)] flex flex-col justify-between p-6 overflow-hidden">
        <NeuralField state="idle" variant="hero" />

        <FolderPickerModal
          isOpen={pickerOpen}
          token={token}
          initialMode={pickerMode}
          onClose={() => setPickerOpen(false)}
          onSelectFolder={openWorkspacePath}
        />

        <IdeCommandPalette
          files={tree}
          activeView={activeView}
          onSwitchView={setActiveView}
          onToggleFocus={() => setFocusMode((f) => !f)}
          onToggleExplorer={() => updateLayout({ showExplorer: !layout.showExplorer })}
          onToggleTerminal={() => updateLayout({ showTerminal: !layout.showTerminal })}
          onOpenWelcome={() => setShowWelcome(true)}
          onSelectFile={openFile}
        />

        <header className="relative z-10 w-full max-w-5xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CoreOrb state="idle" size="xs" />
            <span className="text-sm font-semibold">LocalChat IDE</span>
          </div>

          <ModeSwitchBar />

          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('localchat:ide-palette'))}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-xs font-mono text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
          >
            <span>{shortcutLabel}</span>
          </button>
        </header>

        <motion.main
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 320, damping: 28 }}
          className="relative z-10 w-full max-w-3xl mx-auto my-auto py-10 flex flex-col items-center text-center"
        >
          <CoreOrb state="idle" size="lg" layoutId="localchat-core-orb" className="mb-6" />

          <h1 className="text-2xl sm:text-4xl font-semibold text-[var(--text-primary)] tracking-tight text-balance">
            Local agentic engineering, on your hardware.
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-2.5 max-w-xl mb-8">
            Browse a local folder or create a new project. Your local model plans, edits with targeted patches, and verifies in Playwright.
          </p>

          {/* Primary Actions: Browse + New Project */}
          <div className="flex flex-wrap items-center justify-center gap-3 mb-5">
            <button
              type="button"
              disabled={!token}
              onClick={() => {
                setPickerMode('browse');
                setPickerOpen(true);
              }}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--accent-primary)] hover:bg-[var(--accent-primary-hover)] text-white text-sm font-medium transition-colors disabled:opacity-45"
            >
              <FolderOpen className="w-4 h-4" />
              <span>Browse Folder</span>
            </button>

            <button
              type="button"
              disabled={!token}
              onClick={() => {
                setPickerMode('new');
                setPickerOpen(true);
              }}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] hover:border-[var(--accent-secondary)]/50 text-[var(--text-primary)] text-sm font-medium transition-colors disabled:opacity-45"
            >
              <FolderPlus className="w-4 h-4 text-[var(--accent-secondary)]" />
              <span>New Project</span>
            </button>
          </div>

          {/* Optional Paste Path */}
          <form onSubmit={handleOpenWorkspace} className="w-full max-w-xl mb-4">
            <div className="glass-surface rounded-2xl p-1.5 flex items-center gap-2">
              <input
                type="text"
                value={folderInput}
                onChange={(e) => setFolderInput(e.target.value)}
                placeholder="Or paste a folder path directly..."
                aria-label="Workspace folder path"
                className="flex-1 bg-transparent text-xs font-mono text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none px-3 py-1.5"
              />
              <button
                type="submit"
                disabled={!token || !folderInput.trim()}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium text-[var(--text-primary)] disabled:opacity-40 shrink-0"
              >
                <span>Open</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </form>

          {workspaceError && (
            <div className="w-full max-w-xl mb-5 px-4 py-2.5 rounded-xl bg-red-950/60 border border-red-500/35 text-xs text-red-200 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
              <span>{workspaceError}</span>
            </div>
          )}

          {/* Recent Workspaces */}
          <div className="w-full max-w-2xl mt-5 text-left">
            <div className="text-[11px] font-mono font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-2.5 px-1">
              Recent Workspaces
            </div>
            {loadingWorkspaces ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[1, 2].map((i) => (
                  <div
                    key={i}
                    className="h-20 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] animate-pulse"
                  />
                ))}
              </div>
            ) : workspaces.length === 0 ? (
              <div className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 text-center text-xs text-[var(--text-muted)]">
                No recent folders yet. Click Browse Folder or New Project above.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {workspaces.slice(0, 6).map((w) => (
                  <SpotlightCard
                    key={w.id}
                    onClick={() => openWorkspacePath(w.rootPath)}
                    className="p-3.5 rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--border-active)] text-left transition-colors"
                  >
                    <div className="flex items-center justify-between w-full mb-1">
                      <span className="text-sm font-medium text-[var(--text-primary)] truncate">
                        {w.name}
                      </span>
                      <Clock className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                    </div>
                    <div className="text-[11px] font-mono text-[var(--text-muted)] truncate w-full">
                      {w.rootPath}
                    </div>
                  </SpotlightCard>
                ))}
              </div>
            )}
          </div>
        </motion.main>

        <footer className="relative z-10 text-center text-xs font-mono text-[var(--text-muted)]">
          127.0.0.1 bound · Symlink-jailed file tools · Command approval required
        </footer>
      </div>
    );
  }

  // --- MAIN WORKSPACE ---
  return (
    <div className="relative flex flex-col h-screen w-full bg-[var(--bg-base)] text-[var(--text-primary)] overflow-hidden">
      <NeuralField state={orbState} variant="workspace" calmBehindChat={true} />

      <FolderPickerModal
        isOpen={pickerOpen}
        token={token}
        initialMode={pickerMode}
        onClose={() => setPickerOpen(false)}
        onSelectFolder={openWorkspacePath}
      />

      <IdeCommandPalette
        files={tree}
        activeView={activeView}
        onSwitchView={setActiveView}
        onToggleFocus={() => setFocusMode((f) => !f)}
        onToggleExplorer={() => updateLayout({ showExplorer: !layout.showExplorer })}
        onToggleTerminal={() => updateLayout({ showTerminal: !layout.showTerminal })}
        onOpenWelcome={() => setShowWelcome(true)}
        onSelectFile={openFile}
      />

      {/* Top Bar */}
      <header className="relative z-20 h-12 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 flex items-center justify-between gap-2 shrink-0">
        {/* Left: Chat | IDE Switch + Core State + Workspace Pill */}
        <div className="flex items-center gap-2.5 min-w-0">
          <ModeSwitchBar />

          <div className="hidden md:flex items-center gap-1.5 px-2 py-1 rounded-lg bg-[var(--bg-base)] border border-[var(--border-subtle)] text-[11px] font-mono shrink-0">
            <CoreOrb state={orbState} size="xs" />
            <span className="text-[var(--text-secondary)]">{PHASE_LABEL[corePhase]}</span>
          </div>

          <button
            type="button"
            onClick={() => setShowWelcome(true)}
            title={activeWorkspace.rootPath}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--bg-base)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-xs font-mono text-[var(--text-primary)] truncate max-w-[140px] lg:max-w-[210px]"
          >
            <FolderOpen className="w-3.5 h-3.5 text-[var(--accent-secondary)] shrink-0" />
            <span className="truncate">{activeWorkspace.name}</span>
          </button>
        </div>

        {/* Center: Smooth View Switcher (Mission Control <-> Editor) */}
        <div className="flex items-center bg-[var(--bg-base)] p-0.5 rounded-xl border border-[var(--border-subtle)] shrink-0">
          {(['mission', 'editor'] as const).map((view) => {
            const isSelected = activeView === view;
            return (
              <button
                key={view}
                type="button"
                onClick={() => setActiveView(view)}
                className="relative px-3 py-1 rounded-lg text-xs font-medium transition-colors"
              >
                {isSelected && (
                  <motion.div
                    layoutId="ide-view-pill"
                    transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                    className="absolute inset-0 rounded-lg bg-[var(--accent-primary)]/20 border border-[var(--border-active)]"
                  />
                )}
                <span
                  className={`relative z-10 inline-flex items-center gap-1.5 whitespace-nowrap ${
                    isSelected ? 'text-[var(--text-primary)]' : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
                  }`}
                >
                  {view === 'mission' ? (
                    <>
                      <LayoutGrid className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                      <span>Mission Control</span>
                    </>
                  ) : (
                    <>
                      <Code2 className="w-3.5 h-3.5 text-[var(--accent-secondary)]" />
                      <span>Editor</span>
                    </>
                  )}
                </span>
              </button>
            );
          })}
        </div>

        {/* Right: Panel Toggles, Focus Mode, Command Palette */}
        <div className="flex items-center gap-1 shrink-0">
          {activeView === 'editor' && !focusMode && (
            <>
              <button
                type="button"
                onClick={() => updateLayout({ showExplorer: !layout.showExplorer })}
                title="Toggle Explorer"
                className={`p-1.5 rounded-lg border transition-colors ${
                  layout.showExplorer
                    ? 'bg-white/5 border-[var(--border-strong)] text-[var(--text-primary)]'
                    : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                <PanelLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => updateLayout({ showTerminal: !layout.showTerminal })}
                title="Toggle Bottom Panel"
                className={`p-1.5 rounded-lg border transition-colors ${
                  layout.showTerminal
                    ? 'bg-white/5 border-[var(--border-strong)] text-[var(--text-primary)]'
                    : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                <TerminalIcon className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => updateLayout({ showRight: !layout.showRight })}
                title="Toggle Agent & Preview"
                className={`p-1.5 rounded-lg border transition-colors ${
                  layout.showRight
                    ? 'bg-white/5 border-[var(--border-strong)] text-[var(--text-primary)]'
                    : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                <PanelRight className="w-3.5 h-3.5" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setFocusMode((f) => !f)}
            title={focusMode ? 'Exit Focus Mode' : 'Focus Mode'}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs border transition-colors ${
              focusMode
                ? 'bg-[var(--accent-primary)]/20 border-[var(--border-active)] text-[var(--text-primary)]'
                : 'border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {focusMode ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            <span className="hidden xl:inline">{focusMode ? 'Exit Focus' : 'Focus'}</span>
          </button>

          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('localchat:ide-palette'))}
            className="hidden sm:inline-flex items-center px-2 py-1 rounded-lg text-xs font-mono text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-[var(--border-subtle)] hover:bg-white/5"
            title={`Command Palette (${shortcutLabel})`}
          >
            {shortcutLabel}
          </button>
        </div>
      </header>

      {/* Main Content */}
      {activeView === 'mission' && token ? (
        <div className="relative z-10 flex-1 flex min-h-0">
          <MissionControlView
            workspaceId={activeWorkspace.id}
            workspaceName={activeWorkspace.name}
            token={token}
            onOpenEditor={() => setActiveView('editor')}
          />
        </div>
      ) : (
        <div className="relative z-10 flex-1 flex min-h-0">
          {/* Left Activity Bar + Drawer */}
          {effectiveShowExplorer && (
            <>
              <div className="flex border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] shrink-0">
                {/* Vertical Activity Bar */}
                <div className="w-11 border-r border-[var(--border-subtle)] bg-[#09090f] flex flex-col items-center py-2.5 gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setLeftTab('files')}
                    title="Explorer"
                    className={`p-2 rounded-xl transition-colors ${
                      leftTab === 'files'
                        ? 'bg-[var(--accent-primary)]/20 text-[var(--accent-primary)]'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <FolderOpen className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setLeftTab('search')}
                    title="Search across files"
                    className={`p-2 rounded-xl transition-colors ${
                      leftTab === 'search'
                        ? 'bg-[var(--accent-primary)]/20 text-[var(--accent-primary)]'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Search className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLeftTab('git');
                      refreshGit(activeWorkspace.id);
                    }}
                    title="Git Status & Diffs"
                    className={`p-2 rounded-xl transition-colors ${
                      leftTab === 'git'
                        ? 'bg-[var(--accent-primary)]/20 text-[var(--accent-primary)]'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <GitBranch className="w-4 h-4" />
                  </button>
                </div>

                {/* Drawer Content */}
                <aside
                  style={{ width: layout.explorerWidth - 44 }}
                  className="flex flex-col overflow-hidden"
                >
                  {leftTab === 'files' && (
                    <FileTree
                      nodes={tree}
                      activePath={activeTabPath}
                      touchedFiles={touchedFiles}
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
                        if (splitTabPath === targetPath) setSplitTabPath(null);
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
                          placeholder="Search files..."
                          className="flex-1 min-w-0 bg-[var(--bg-base)] border border-[var(--border-subtle)] rounded-lg px-2.5 py-1.5 text-xs outline-none focus:border-[var(--border-active)]"
                        />
                        <button
                          type="submit"
                          className="px-2.5 py-1.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs shrink-0"
                        >
                          Go
                        </button>
                      </form>
                      <div className="flex-1 overflow-y-auto custom-scrollbar space-y-1">
                        {searchResults.length === 0 ? (
                          <div className="px-2 py-6 text-center text-xs text-[var(--text-muted)]">
                            {searchQuery.trim() ? 'No matches found.' : 'Search across workspace files.'}
                          </div>
                        ) : (
                          searchResults.map((m, idx) => (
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
                          ))
                        )}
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
                </aside>
              </div>

              {/* Explorer Resize Handle */}
              <div
                onMouseDown={(e) => {
                  draggingRef.current = {
                    target: 'explorer',
                    startPos: e.clientX,
                    startSize: layout.explorerWidth,
                  };
                  document.body.style.cursor = 'col-resize';
                }}
                className="w-1 cursor-col-resize hover:bg-[var(--accent-primary)]/50 transition-colors shrink-0"
                title="Resize Explorer"
              />
            </>
          )}

          {/* Center: Monaco Editor (with Split View) + Bottom Panel */}
          <main className="flex-1 flex flex-col min-w-0 bg-[#0a0a10]">
            {/* Tab Bar */}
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
                          ? 'bg-[#0a0a10] text-[var(--text-primary)] border border-[var(--border-subtle)]'
                          : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <FileTypeIcon filePath={t.path} isDiff={t.isDiff} />
                      <span className="font-mono truncate max-w-[160px]">
                        {t.path.split('/').pop() || t.path}
                      </span>
                      {isDirty && (
                        <span
                          className="w-2 h-2 rounded-full bg-[var(--accent-secondary)] shrink-0"
                          title="Unsaved changes"
                        />
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setTabs((prev) => prev.filter((x) => x.path !== t.path));
                          if (isActive) setActiveTabPath(null);
                          if (splitTabPath === t.path) setSplitTabPath(null);
                        }}
                        className="hover:text-red-400"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {activeTab && (
                  <button
                    type="button"
                    onClick={() => setSplitTabPath((prev) => (prev ? null : activeTab.path))}
                    title={splitTabPath ? 'Close Split View' : 'Split Editor Right'}
                    className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs border transition-colors ${
                      splitTabPath
                        ? 'bg-[var(--accent-secondary)]/15 border-[var(--accent-secondary)]/40 text-[var(--text-primary)]'
                        : 'border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Columns2 className="w-3.5 h-3.5" />
                  </button>
                )}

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
            </div>

            {/* Breadcrumbs */}
            {activeTab && (
              <div className="h-7 px-3 border-b border-[var(--border-subtle)] bg-[#0b0b12] flex items-center gap-1 text-[11px] font-mono text-[var(--text-muted)] overflow-x-auto custom-scrollbar shrink-0">
                {activeTab.path.replace(/^diff:/, '').split('/').map((part, idx, arr) => {
                  const isLast = idx === arr.length - 1;
                  return (
                    <span key={`${part}-${idx}`} className="inline-flex items-center gap-1 shrink-0">
                      {idx > 0 && <ChevronRight className="w-3 h-3 opacity-45 shrink-0" />}
                      {isLast && <FileTypeIcon filePath={activeTab.path} isDiff={activeTab.isDiff} className="w-3 h-3" />}
                      <span className={isLast ? 'text-[var(--text-primary)] font-medium' : 'text-[var(--text-muted)]'}>
                        {part}
                      </span>
                    </span>
                  );
                })}
              </div>
            )}

            {/* Editor Panes (Single or Split) */}
            <div className="flex-1 min-h-0 flex">
              <div className="flex-1 min-w-0 h-full">
                {activeTab ? (
                  <Editor
                    height="100%"
                    theme="localchat-void"
                    path={activeTab.path}
                    beforeMount={configureMonaco}
                    onMount={(editor) => {
                      editorRef.current = editor;
                    }}
                    language={activeTab.isDiff ? 'diff' : getMonacoLanguage(activeTab.path)}
                    value={activeTab.content}
                    options={{
                      readOnly: Boolean(activeTab.isDiff),
                      minimap: {
                        enabled: true,
                        renderCharacters: false,
                        showSlider: 'mouseover',
                        scale: 1,
                      },
                      bracketPairColorization: { enabled: true },
                      overviewRulerBorder: false,
                      overviewRulerLanes: 0,
                      fontSize: 13,
                      fontFamily: 'var(--font-geist-mono), monospace',
                      automaticLayout: true,
                      padding: { top: 12 },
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
                  <div className="h-full flex flex-col items-center justify-center text-center p-6">
                    <CoreOrb state={orbState} size="md" layoutId="localchat-core-orb" className="mb-4" />
                    <p className="text-sm font-medium text-[var(--text-primary)]">
                      {activeWorkspace.name} is ready
                    </p>
                    <p className="text-xs text-[var(--text-muted)] mt-1">
                      Select a file from the explorer, press {shortcutLabel}, or instruct the Local Agent.
                    </p>
                  </div>
                )}
              </div>

              {splitTab && (
                <div className="flex-1 min-w-0 h-full border-l border-[var(--border-subtle)] flex flex-col">
                  <div className="h-7 px-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center justify-between text-[11px] font-mono text-[var(--text-secondary)]">
                    <span className="truncate">{splitTab.path} (split)</span>
                    <button
                      type="button"
                      onClick={() => setSplitTabPath(null)}
                      className="hover:text-red-400"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                  <div className="flex-1 min-h-0">
                    <Editor
                      height="100%"
                      theme="localchat-void"
                      path={`split:${splitTab.path}`}
                      beforeMount={configureMonaco}
                      language={splitTab.isDiff ? 'diff' : getMonacoLanguage(splitTab.path)}
                      value={splitTab.content}
                      options={{
                        readOnly: Boolean(splitTab.isDiff),
                        minimap: { enabled: false },
                        fontSize: 13,
                        fontFamily: 'var(--font-geist-mono), monospace',
                        automaticLayout: true,
                        padding: { top: 12 },
                      }}
                      onChange={(val) => {
                        if (splitTab.isDiff) return;
                        setTabs((prev) =>
                          prev.map((t) =>
                            t.path === splitTab.path ? { ...t, content: val ?? '' } : t
                          )
                        );
                      }}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Panel: Terminal | Problems | Output */}
            {effectiveShowTerminal && (
              <>
                <div
                  onMouseDown={(e) => {
                    draggingRef.current = {
                      target: 'terminal',
                      startPos: e.clientY,
                      startSize: layout.terminalHeight,
                    };
                    document.body.style.cursor = 'row-resize';
                  }}
                  className="h-1 cursor-row-resize hover:bg-[var(--accent-secondary)]/50 transition-colors shrink-0 border-t border-[var(--border-subtle)]"
                  title="Resize Bottom Panel"
                />
                <div style={{ height: layout.terminalHeight }} className="shrink-0 flex flex-col bg-[#07070b]">
                  <div className="flex items-center gap-4 px-3 h-8 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[11px] font-mono shrink-0">
                    <button
                      type="button"
                      onClick={() => setBottomTab('terminal')}
                      className={`inline-flex items-center gap-1.5 h-full border-b-2 ${
                        bottomTab === 'terminal'
                          ? 'border-[var(--accent-secondary)] text-[var(--text-primary)]'
                          : 'border-transparent text-[var(--text-muted)]'
                      }`}
                    >
                      <TerminalIcon className="w-3 h-3" />
                      Terminal
                    </button>
                    <button
                      type="button"
                      onClick={() => setBottomTab('problems')}
                      className={`inline-flex items-center gap-1.5 h-full border-b-2 ${
                        bottomTab === 'problems'
                          ? 'border-[var(--accent-secondary)] text-[var(--text-primary)]'
                          : 'border-transparent text-[var(--text-muted)]'
                      }`}
                    >
                      <AlertCircle className="w-3 h-3" />
                      Problems ({diagnostics.length + runtimeProblems.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setBottomTab('output')}
                      className={`inline-flex items-center gap-1.5 h-full border-b-2 ${
                        bottomTab === 'output'
                          ? 'border-[var(--accent-secondary)] text-[var(--text-primary)]'
                          : 'border-transparent text-[var(--text-muted)]'
                      }`}
                    >
                      <ScrollText className="w-3 h-3" />
                      Output ({outputLogs.length})
                    </button>
                  </div>

                  <div className="flex-1 min-h-0">
                    {bottomTab === 'terminal' && (
                      <TerminalPane
                        workspaceRoot={activeWorkspace.rootPath}
                        token={token}
                        sidecarPort={sidecarPort}
                      />
                    )}
                    {bottomTab === 'problems' && (
                      <div className="h-full overflow-y-auto custom-scrollbar p-2.5 font-mono text-xs space-y-1">
                        <div className="flex items-center justify-between pb-1.5 mb-1 border-b border-[var(--border-subtle)]">
                          <span className="text-[11px] text-[var(--text-muted)]">
                            Real diagnostics from tsc &amp; ESLint
                          </span>
                          <button
                            type="button"
                            onClick={() => activeWorkspace && refreshDiagnostics(activeWorkspace.id)}
                            disabled={loadingDiagnostics}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/5 hover:bg-white/10 text-[11px] text-[var(--text-secondary)]"
                          >
                            <RefreshCw className={`w-3 h-3 ${loadingDiagnostics ? 'animate-spin' : ''}`} />
                            {loadingDiagnostics ? 'Scanning...' : 'Refresh'}
                          </button>
                        </div>

                        {diagnostics.length === 0 && runtimeProblems.length === 0 ? (
                          <div className="text-[var(--text-muted)]">No problems detected.</div>
                        ) : (
                          <>
                            {diagnostics.map((d, idx) => (
                              <button
                                key={`${d.file}-${d.line}-${idx}`}
                                type="button"
                                onClick={async () => {
                                  await openFile(d.file);
                                  setTimeout(() => {
                                    editorRef.current?.revealLineInCenter(d.line);
                                    editorRef.current?.setPosition({
                                      lineNumber: d.line,
                                      column: d.column,
                                    });
                                    editorRef.current?.focus();
                                  }, 80);
                                }}
                                className="w-full text-left px-2 py-1 rounded hover:bg-white/[0.04] flex items-start gap-2"
                              >
                                <AlertCircle
                                  className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                                    d.severity === 'error' ? 'text-red-400' : 'text-amber-400'
                                  }`}
                                />
                                <span className="text-[var(--accent-secondary)] shrink-0">
                                  {d.file}:{d.line}:{d.column}
                                </span>
                                <span className="text-[10px] px-1 rounded bg-white/5 text-[var(--text-muted)] shrink-0">
                                  {d.source}
                                </span>
                                <span className="text-[var(--text-primary)] truncate">
                                  {d.message}
                                </span>
                              </button>
                            ))}
                            {runtimeProblems.map((p, idx) => (
                              <div key={`rp-${idx}`} className="text-red-300 flex items-start gap-2 px-2 py-1">
                                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                <span>{p}</span>
                              </div>
                            ))}
                          </>
                        )}
                      </div>
                    )}
                    {bottomTab === 'output' && (
                      <div className="h-full overflow-y-auto custom-scrollbar p-2.5 font-mono text-[11px] text-[var(--text-secondary)] space-y-0.5">
                        {outputLogs.length === 0 ? (
                          <div className="text-[var(--text-muted)]">No agent/build output yet.</div>
                        ) : (
                          outputLogs.map((l, idx) => <div key={idx}>{l}</div>)
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </>
            )}
          </main>

          {/* Right Pane: Agent & Live Preview */}
          {effectiveShowRight && (
            <>
              <div
                onMouseDown={(e) => {
                  draggingRef.current = {
                    target: 'right',
                    startPos: e.clientX,
                    startSize: layout.rightWidth,
                  };
                  document.body.style.cursor = 'col-resize';
                }}
                className="w-1 cursor-col-resize hover:bg-[var(--accent-primary)]/50 transition-colors shrink-0"
                title="Resize Agent Panel"
              />
              <aside
                style={{ width: layout.rightWidth }}
                className="border-l border-[var(--border-subtle)] bg-[var(--bg-surface)] flex flex-col shrink-0 overflow-hidden"
              >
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
                      workspaceId={activeWorkspace.id}
                      token={token}
                      onWorkspaceMutated={() => {
                        refreshTree(activeWorkspace.id);
                        refreshGit(activeWorkspace.id);
                      }}
                      onPreviewUrlChange={(url) => {
                        setPreviewUrl(url);
                        setRightTab('preview');
                      }}
                      onCorePhaseChange={setCorePhase}
                      onFileTouched={handleFileTouched}
                      onOutputLog={(line) => setOutputLogs((prev) => [...prev.slice(-150), line])}
                      onProblemDetected={(msg) => setRuntimeProblems((prev) => [...prev.slice(-50), msg])}
                      onTelemetryChange={setAgentTelemetry}
                    />
                  ) : (
                    <PreviewPane
                      workspaceId={activeWorkspace.id}
                      workspaceRoot={activeWorkspace.rootPath}
                      token={token}
                      sidecarPort={sidecarPort}
                      previewUrl={previewUrl}
                      onPreviewUrlChange={setPreviewUrl}
                    />
                  )}
                </div>
              </aside>
            </>
          )}
        </div>
      )}

      {/* Real IDE Status Bar */}
      <footer className="relative z-10 h-7 px-3 border-t border-[var(--border-subtle)] bg-[#09090f] flex items-center justify-between gap-4 text-[11px] font-mono text-[var(--text-secondary)] shrink-0">
        <div className="flex items-center gap-4 min-w-0">
          <button
            type="button"
            onClick={() => {
              setActiveView('editor');
              updateLayout({ showExplorer: true });
              setLeftTab('git');
            }}
            className="inline-flex items-center gap-1.5 hover:text-[var(--text-primary)] transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-primary)] rounded px-1"
            title="Git Branch"
          >
            <GitBranch className="w-3 h-3 text-[var(--accent-primary)]" />
            <span>{gitBranch || (isGitRepo ? 'main' : 'no git')}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveView('editor');
              updateLayout({ showTerminal: true });
              setBottomTab('problems');
            }}
            className="inline-flex items-center gap-1.5 hover:text-[var(--text-primary)] transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-primary)] rounded px-1"
            title="Open Problems Panel"
          >
            <AlertCircle
              className={`w-3 h-3 ${
                diagnostics.length + runtimeProblems.length > 0
                  ? 'text-amber-400'
                  : 'text-emerald-400'
              }`}
            />
            <span>{diagnostics.length + runtimeProblems.length} problems</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveView('editor');
              updateLayout({ showRight: true });
              setRightTab('preview');
            }}
            className="hidden sm:inline-flex items-center gap-1.5 hover:text-[var(--text-primary)] transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-secondary)] rounded px-1"
            title="Open Preview"
          >
            <Globe className="w-3 h-3 text-[var(--accent-secondary)]" />
            <span>
              {(() => {
                try {
                  const u = new URL(previewUrl);
                  return u.port ? `:${u.port}` : previewUrl;
                } catch {
                  return previewUrl;
                }
              })()}
            </span>
          </button>
        </div>

        <div className="flex items-center gap-4 shrink-0">
          <span className="inline-flex items-center gap-1.5 text-[var(--text-primary)]">
            <Cpu className="w-3 h-3 text-[var(--accent-primary)]" />
            <span className="truncate max-w-[160px]">
              {agentTelemetry.model || 'No model'}
            </span>
          </span>

          <span className="hidden md:inline-flex items-center gap-1 text-[var(--text-secondary)]">
            <span>
              {agentTelemetry.contextUsed !== null
                ? `${Math.round((agentTelemetry.contextUsed / agentTelemetry.contextMax) * 100)}% ctx (${Math.round(agentTelemetry.contextUsed / 1000)}k/${Math.round(agentTelemetry.contextMax / 1000)}k)`
                : `${Math.round(agentTelemetry.contextMax / 1000)}k ctx`}
            </span>
          </span>

          <span className="inline-flex items-center gap-1 text-[var(--accent-secondary)]">
            <Activity className="w-3 h-3" />
            <span>
              {agentTelemetry.tokensPerSec !== null
                ? `${agentTelemetry.tokensPerSec.toFixed(1)} tok/s`
                : '— tok/s'}
            </span>
          </span>
        </div>
      </footer>
    </div>
  );
}
