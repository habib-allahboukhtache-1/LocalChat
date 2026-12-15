'use client';

import {
  FileCode2,
  FileJson,
  FileText,
  FileType,
  File,
  Braces,
  FileDiff,
} from 'lucide-react';

export function FileTypeIcon({
  filePath,
  isDiff = false,
  className = 'w-3.5 h-3.5',
}: {
  filePath: string;
  isDiff?: boolean;
  className?: string;
}) {
  if (isDiff || filePath.startsWith('diff:')) {
    return <FileDiff className={`${className} text-amber-400 shrink-0`} />;
  }

  const ext = filePath.split('.').pop()?.toLowerCase() || '';
  switch (ext) {
    case 'ts':
    case 'tsx':
      return <FileCode2 className={`${className} text-[var(--accent-secondary)] shrink-0`} />;
    case 'js':
    case 'jsx':
    case 'mjs':
    case 'cjs':
      return <FileCode2 className={`${className} text-amber-300 shrink-0`} />;
    case 'json':
      return <FileJson className={`${className} text-[var(--accent-primary)] shrink-0`} />;
    case 'css':
    case 'scss':
      return <Braces className={`${className} text-pink-400 shrink-0`} />;
    case 'html':
      return <FileCode2 className={`${className} text-orange-400 shrink-0`} />;
    case 'md':
    case 'mdx':
    case 'txt':
      return <FileText className={`${className} text-[var(--text-secondary)] shrink-0`} />;
    case 'py':
      return <FileCode2 className={`${className} text-emerald-400 shrink-0`} />;
    case 'sql':
      return <FileType className={`${className} text-indigo-300 shrink-0`} />;
    default:
      return <File className={`${className} text-[var(--text-muted)] shrink-0`} />;
  }
}
