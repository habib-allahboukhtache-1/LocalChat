'use client';

import { useEffect, useState } from 'react';

export type BackgroundMode = 'alive' | 'calm' | 'off';

const STORAGE_KEY = 'localchat_bg_mode';
const CHANGE_EVENT = 'localchat:bg-mode-change';

export function setBackgroundMode(mode: BackgroundMode) {
  try {
    localStorage.setItem(STORAGE_KEY, mode);
  } catch {}
  window.dispatchEvent(new CustomEvent<BackgroundMode>(CHANGE_EVENT, { detail: mode }));
}

export function useBackgroundMode(): [BackgroundMode, (mode: BackgroundMode) => void] {
  const [mode, setMode] = useState<BackgroundMode>('alive');

  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved === 'alive' || saved === 'calm' || saved === 'off') {
          setMode(saved);
        }
      } catch {}
    }, 0);

    const onChange = (e: Event) => {
      const custom = e as CustomEvent<BackgroundMode>;
      if (custom.detail) setMode(custom.detail);
    };
    window.addEventListener(CHANGE_EVENT, onChange);
    return () => {
      clearTimeout(timer);
      window.removeEventListener(CHANGE_EVENT, onChange);
    };
  }, []);

  return [mode, setBackgroundMode];
}
