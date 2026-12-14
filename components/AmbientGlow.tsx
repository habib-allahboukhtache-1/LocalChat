'use client';

import { motion } from 'motion/react';
import type { CoreState } from './CoreOrb';

interface AmbientGlowProps {
  state: CoreState;
  variant?: 'hero' | 'workspace';
}

const GLOW_CONFIG: Record<
  CoreState,
  { primaryOpacity: number; secondaryOpacity: number; scale: number }
> = {
  offline: { primaryOpacity: 0.06, secondaryOpacity: 0.03, scale: 0.94 },
  idle: { primaryOpacity: 0.16, secondaryOpacity: 0.11, scale: 1 },
  loading: { primaryOpacity: 0.22, secondaryOpacity: 0.22, scale: 1.04 },
  thinking: { primaryOpacity: 0.3, secondaryOpacity: 0.14, scale: 1.08 },
  streaming: { primaryOpacity: 0.22, secondaryOpacity: 0.28, scale: 1.1 },
  error: { primaryOpacity: 0.18, secondaryOpacity: 0.05, scale: 1 },
};

export default function AmbientGlow({ state, variant = 'workspace' }: AmbientGlowProps) {
  const cfg = GLOW_CONFIG[state];
  const isError = state === 'error';

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden z-0"
    >
      {/* Top/Core violet glow */}
      <motion.div
        animate={{
          opacity: cfg.primaryOpacity,
          scale: cfg.scale,
        }}
        transition={{ duration: 0.3, ease: 'easeOut' }}
        className={`absolute left-1/2 -translate-x-1/2 rounded-full will-change-transform ${
          variant === 'hero' ? 'top-[14%] w-[540px] h-[340px]' : 'top-[-120px] w-[620px] h-[320px]'
        }`}
        style={{
          background: isError
            ? 'radial-gradient(circle, rgba(239, 68, 68, 0.55) 0%, transparent 70%)'
            : 'radial-gradient(circle, rgba(139, 92, 246, 0.55) 0%, transparent 70%)',
        }}
      />

      {/* Bottom/Input cyan glow */}
      <motion.div
        animate={{
          opacity: cfg.secondaryOpacity,
          scale: cfg.scale,
        }}
        transition={{ duration: 0.3, ease: 'easeOut' }}
        className={`absolute left-1/2 -translate-x-1/2 rounded-full will-change-transform ${
          variant === 'hero' ? 'bottom-[10%] w-[520px] h-[280px]' : 'bottom-[-90px] w-[640px] h-[260px]'
        }`}
        style={{
          background:
            'radial-gradient(circle, rgba(34, 211, 238, 0.45) 0%, rgba(139, 92, 246, 0.15) 45%, transparent 72%)',
        }}
      />
    </div>
  );
}
