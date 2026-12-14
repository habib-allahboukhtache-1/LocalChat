'use client';

import { LayoutGroup, MotionConfig } from 'motion/react';

export default function MotionProvider({ children }: { children: React.ReactNode }) {
  return (
    <MotionConfig reducedMotion="user" transition={{ type: 'spring', stiffness: 360, damping: 32 }}>
      <LayoutGroup>{children}</LayoutGroup>
    </MotionConfig>
  );
}
