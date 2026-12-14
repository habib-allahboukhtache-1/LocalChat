'use client';

import { useEffect, useState } from 'react';

export function useShortcutLabel(): string {
  const [label, setLabel] = useState('Ctrl K');

  useEffect(() => {
    const timer = setTimeout(() => {
      const platform =
        (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData
          ?.platform ||
        navigator.platform ||
        navigator.userAgent;
      if (/mac|iphone|ipad|ipod/i.test(platform)) {
        setLabel('⌘K');
      } else {
        setLabel('Ctrl K');
      }
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  return label;
}
