'use client';

import { useRef, useState } from 'react';
import { motion } from 'motion/react';

interface SpotlightCardProps {
  children: React.ReactNode;
  onClick?: () => void;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
  accent?: 'violet' | 'cyan';
  disabled?: boolean;
  className?: string;
}

export default function SpotlightCard({
  children,
  onClick,
  onMouseEnter,
  onMouseLeave,
  accent = 'violet',
  disabled = false,
  className = '',
}: SpotlightCardProps) {
  const cardRef = useRef<HTMLButtonElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });

  const handleMouseMove = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (disabled || !cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    setPos({
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
      active: true,
    });
  };

  const gradient =
    accent === 'cyan'
      ? `radial-gradient(280px circle at ${pos.x}px ${pos.y}px, rgba(34, 211, 238, 0.16), rgba(139, 92, 246, 0.06) 48%, transparent 76%)`
      : `radial-gradient(280px circle at ${pos.x}px ${pos.y}px, rgba(139, 92, 246, 0.16), rgba(34, 211, 238, 0.06) 48%, transparent 76%)`;

  return (
    <motion.button
      ref={cardRef}
      type="button"
      onClick={onClick}
      disabled={disabled}
      onMouseEnter={onMouseEnter}
      onMouseMove={handleMouseMove}
      onMouseLeave={() => {
        setPos((prev) => ({ ...prev, active: false }));
        onMouseLeave?.();
      }}
      whileHover={disabled ? undefined : { y: -2 }}
      whileTap={disabled ? undefined : { scale: 0.99 }}
      transition={{ type: 'spring', stiffness: 420, damping: 28 }}
      className={`relative overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-base)] ${className}`}
    >
      {/* Cursor-following soft radial light */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-opacity duration-200"
        style={{
          opacity: pos.active ? 1 : 0,
          background: gradient,
        }}
      />
      <div className="relative z-10 w-full flex flex-col items-start h-full">{children}</div>
    </motion.button>
  );
}
