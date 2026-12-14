'use client';

import { useEffect, useState } from 'react';
import { motion } from 'motion/react';

export type CoreState = 'offline' | 'idle' | 'loading' | 'thinking' | 'streaming' | 'error';

interface CoreOrbProps {
  state: CoreState;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
  label?: string;
  layoutId?: string;
}

const SIZE_MAP = {
  xs: 24,
  sm: 36,
  md: 64,
  lg: 112,
};

const STATE_META: Record<
  CoreState,
  {
    primary: string;
    secondary: string;
    haloOpacity: number;
    ringClass: string;
    innerClass: string;
    label: string;
  }
> = {
  offline: {
    primary: '#525266',
    secondary: '#3b3b4d',
    haloOpacity: 0.12,
    ringClass: '',
    innerClass: '',
    label: 'Offline',
  },
  idle: {
    primary: '#8b5cf6',
    secondary: '#22d3ee',
    haloOpacity: 0.35,
    ringClass: 'core-spin',
    innerClass: 'core-breathe',
    label: 'Ready',
  },
  loading: {
    primary: '#22d3ee',
    secondary: '#8b5cf6',
    haloOpacity: 0.55,
    ringClass: 'core-spin-fast',
    innerClass: 'core-pulse-fast',
    label: 'Scanning',
  },
  thinking: {
    primary: '#8b5cf6',
    secondary: '#a78bfa',
    haloOpacity: 0.72,
    ringClass: 'core-spin-reverse',
    innerClass: 'core-pulse-fast',
    label: 'Thinking',
  },
  streaming: {
    primary: '#22d3ee',
    secondary: '#8b5cf6',
    haloOpacity: 0.85,
    ringClass: 'core-spin-fast',
    innerClass: 'core-pulse-fast',
    label: 'Streaming',
  },
  error: {
    primary: '#ef4444',
    secondary: '#f59e0b',
    haloOpacity: 0.55,
    ringClass: '',
    innerClass: 'core-breathe',
    label: 'Error',
  },
};

export default function CoreOrb({ state, size = 'md', className = '', label, layoutId }: CoreOrbProps) {
  const [isHidden, setIsHidden] = useState(false);

  useEffect(() => {
    const onVisibilityChange = () => {
      setIsHidden(document.visibilityState === 'hidden');
    };
    onVisibilityChange();
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, []);

  const px = SIZE_MAP[size];
  const meta = STATE_META[state];

  return (
    <motion.div
      layoutId={layoutId}
      className={`relative inline-flex items-center justify-center select-none shrink-0 ${className}`}
      style={{ width: px, height: px }}
      data-paused={isHidden ? 'true' : 'false'}
      data-state={state}
      role="img"
      aria-label={label || `LocalChat Core status: ${meta.label}`}
    >
      {/* Ambient radial halo (GPU opacity/transform only, no blur filter animation) */}
      <motion.div
        aria-hidden="true"
        animate={{ opacity: meta.haloOpacity, scale: state === 'streaming' || state === 'thinking' ? 1.08 : 1 }}
        transition={{ duration: 0.25 }}
        className="absolute inset-0 rounded-full pointer-events-none"
        style={{
          background: `radial-gradient(circle, ${meta.primary}44 0%, ${meta.secondary}18 45%, transparent 72%)`,
        }}
      />

      <svg
        width={px}
        height={px}
        viewBox="0 0 100 100"
        fill="none"
        className="relative overflow-visible"
      >
        <defs>
          <radialGradient id={`core-grad-${size}-${state}`} cx="40%" cy="35%" r="65%">
            <stop offset="0%" stopColor={meta.secondary} stopOpacity="0.95" />
            <stop offset="55%" stopColor={meta.primary} stopOpacity="0.85" />
            <stop offset="100%" stopColor="#0e0e15" stopOpacity="0.95" />
          </radialGradient>
        </defs>

        {/* Outer orbital ring */}
        <g style={{ transformOrigin: '50px 50px' }} className={meta.ringClass}>
          <circle
            cx="50"
            cy="50"
            r="43"
            stroke={meta.primary}
            strokeOpacity={state === 'offline' ? 0.28 : 0.55}
            strokeWidth={size === 'xs' ? 3 : 1.75}
            strokeDasharray={state === 'offline' ? '10 14' : state === 'loading' ? '42 22' : '88 26'}
            strokeLinecap="round"
          />
          {state !== 'offline' && (
            <circle
              cx="50"
              cy="7"
              r={size === 'xs' ? 4 : 2.6}
              fill={meta.secondary}
            />
          )}
        </g>

        {/* Secondary counter-ring */}
        <g style={{ transformOrigin: '50px 50px' }} className={state === 'thinking' || state === 'streaming' ? 'core-spin' : ''}>
          <circle
            cx="50"
            cy="50"
            r="32"
            stroke={meta.secondary}
            strokeOpacity={state === 'offline' ? 0.14 : 0.35}
            strokeWidth={size === 'xs' ? 2.5 : 1.25}
            strokeDasharray="24 18"
            strokeLinecap="round"
          />
        </g>

        {/* Inner living nucleus */}
        <g style={{ transformOrigin: '50px 50px' }} className={meta.innerClass}>
          <circle
            cx="50"
            cy="50"
            r="20"
            fill={`url(#core-grad-${size}-${state})`}
            stroke={meta.primary}
            strokeOpacity={state === 'offline' ? 0.3 : 0.8}
            strokeWidth="1.5"
          />
          <circle
            cx="44"
            cy="44"
            r="5.5"
            fill="#ffffff"
            fillOpacity={state === 'offline' ? 0.12 : 0.38}
          />
        </g>
      </svg>
    </motion.div>
  );
}
