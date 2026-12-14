'use client';

import { useEffect, useRef, useState } from 'react';
import type { CoreState } from './CoreOrb';
import { useBackgroundMode } from '@/lib/useBackgroundMode';

interface NeuralFieldProps {
  state: CoreState;
  variant?: 'hero' | 'workspace';
  calmBehindChat?: boolean;
  rippleTrigger?: number;
}

const GRAIN_SVG =
  "url(\"data:image/svg+xml,%3Csvg viewBox='0 0 160 160' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='0.55'/%3E%3C/svg%3E\")";

export default function NeuralField({
  state,
  variant = 'workspace',
  calmBehindChat = false,
  rippleTrigger = 0,
}: NeuralFieldProps) {
  const [mode] = useBackgroundMode();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pointerRef = useRef<{ x: number; y: number; active: boolean }>({
    x: -9999,
    y: -9999,
    active: false,
  });
  const rippleRef = useRef<{ start: number; active: boolean }>({ start: 0, active: false });
  const stateRef = useRef<CoreState>(state);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    if (rippleTrigger > 0) {
      rippleRef.current = { start: performance.now(), active: true };
    }
  }, [rippleTrigger]);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReducedMotion(mq.matches);
    const timer = setTimeout(update, 0);
    mq.addEventListener('change', update);
    return () => {
      clearTimeout(timer);
      mq.removeEventListener('change', update);
    };
  }, []);

  useEffect(() => {
    if (mode === 'off') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    const isStatic = mode === 'calm' || reducedMotion;
    let width = 0;
    let height = 0;
    let dpr = 1;
    let rafId = 0;
    let lastFrameTime = 0;
    const FRAME_INTERVAL = 1000 / 30; // Capped at 30fps

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      width = Math.max(1, Math.floor(rect.width));
      height = Math.max(1, Math.floor(rect.height));
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();

    const onPointerMove = (e: MouseEvent) => {
      if (isStatic) return;
      const rect = canvas.getBoundingClientRect();
      pointerRef.current = {
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
        active: true,
      };
    };

    const onPointerLeave = () => {
      pointerRef.current.active = false;
    };

    const drawFrame = (now: number) => {
      ctx.clearRect(0, 0, width, height);

      const t = isStatic ? 0 : now * 0.00025;
      const curState = stateRef.current;
      const isOffline = curState === 'offline';
      const isThinking = curState === 'thinking';
      const isStreaming = curState === 'streaming';
      const isError = curState === 'error';

      // Calm down behind chat messages
      const intensityScale = calmBehindChat ? 0.45 : 1;

      // --- LAYER 1: Pre-softened Aurora Blobs (no CSS blur filters, zero hard edges) ---
      const coreX = width * 0.5;
      const coreY = variant === 'hero' ? height * 0.36 : height * 0.24;

      // Drift offsets
      const drift1X = isStatic ? 0 : Math.sin(t * 1.1) * (width * 0.05);
      const drift1Y = isStatic ? 0 : Math.cos(t * 0.85) * (height * 0.04);
      const drift2X = isStatic ? 0 : Math.cos(t * 0.9) * (width * 0.06);
      const drift2Y = isStatic ? 0 : Math.sin(t * 1.2) * (height * 0.05);
      const drift3X = isStatic ? 0 : Math.sin(t * 0.7 + 2.1) * (width * 0.05);
      const drift3Y = isStatic ? 0 : Math.cos(t * 0.95 + 1.3) * (height * 0.04);

      // Thinking pulls blobs gently inward; streaming adds a gentle pulse
      const inwardFactor = isThinking && !isStatic ? 0.84 : 1;
      const pulse =
        isStreaming && !isStatic
          ? 1 + Math.sin(now * 0.004) * 0.08
          : isThinking && !isStatic
          ? 1 + Math.sin(now * 0.003) * 0.05
          : 1;

      const blobs = isOffline
        ? [
            {
              x: coreX + drift1X,
              y: coreY + drift1Y,
              r: Math.max(width, height) * 0.42,
              c0: `rgba(115, 118, 138, ${0.1 * intensityScale})`,
              c1: `rgba(80, 84, 102, ${0.04 * intensityScale})`,
            },
            {
              x: width * 0.32 + drift2X,
              y: height * 0.68 + drift2Y,
              r: Math.max(width, height) * 0.38,
              c0: `rgba(95, 98, 118, ${0.08 * intensityScale})`,
              c1: `rgba(70, 74, 92, ${0.03 * intensityScale})`,
            },
          ]
        : [
            // Violet aurora
            {
              x: coreX + drift1X * inwardFactor,
              y: coreY + drift1Y * inwardFactor,
              r: Math.max(width, height) * 0.46 * pulse,
              c0: isError
                ? `rgba(239, 68, 68, ${0.2 * intensityScale})`
                : `rgba(139, 92, 246, ${(isThinking ? 0.28 : 0.21) * intensityScale})`,
              c1: isError
                ? `rgba(245, 158, 11, ${0.07 * intensityScale})`
                : `rgba(109, 40, 217, ${0.08 * intensityScale})`,
            },
            // Cyan aurora
            {
              x: (width * 0.66 - coreX) * inwardFactor + coreX + drift2X,
              y: (height * 0.72 - coreY) * inwardFactor + coreY + drift2Y,
              r: Math.max(width, height) * 0.42 * pulse,
              c0: `rgba(34, 211, 238, ${(isStreaming ? 0.22 : 0.14) * intensityScale})`,
              c1: `rgba(14, 116, 144, ${0.05 * intensityScale})`,
            },
            // Deep indigo aurora
            {
              x: (width * 0.28 - coreX) * inwardFactor + coreX + drift3X,
              y: (height * 0.62 - coreY) * inwardFactor + coreY + drift3Y,
              r: Math.max(width, height) * 0.44,
              c0: `rgba(67, 56, 202, ${0.18 * intensityScale})`,
              c1: `rgba(49, 46, 129, ${0.06 * intensityScale})`,
            },
          ];

      for (const b of blobs) {
        const grad = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r);
        grad.addColorStop(0, b.c0);
        grad.addColorStop(0.5, b.c1);
        grad.addColorStop(1, 'rgba(7, 7, 11, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, height);
      }

      // Ripple from Core on send
      if (rippleRef.current.active && !isStatic) {
        const elapsed = now - rippleRef.current.start;
        const duration = 1100;
        if (elapsed >= duration) {
          rippleRef.current.active = false;
        } else {
          const progress = elapsed / duration;
          const ease = 1 - Math.pow(1 - progress, 3);
          const radius = 30 + ease * Math.max(width, height) * 0.45;
          const alpha = (1 - progress) * 0.28 * intensityScale;
          ctx.beginPath();
          ctx.arc(coreX, coreY, radius, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(34, 211, 238, ${alpha})`;
          ctx.lineWidth = 2;
          ctx.stroke();
        }
      }

      // --- LAYER 2: Fine Dot Grid, faded at edges, brightening near cursor ---
      const spacing = 28;
      const startX = (width % spacing) * 0.5;
      const startY = (height % spacing) * 0.5;
      const halfW = width * 0.5;
      const halfH = height * 0.5;
      const ptr = pointerRef.current;
      const cursorRadiusSq = 185 * 185;
      const baseDotAlpha = (calmBehindChat ? 0.08 : 0.14) * (isOffline ? 0.7 : 1);

      for (let y = startY; y < height; y += spacing) {
        const ny = (y - halfH) / halfH;
        const vy = Math.max(0, 1 - ny * ny);
        if (vy <= 0.02) continue;

        for (let x = startX; x < width; x += spacing) {
          const nx = (x - halfW) / halfW;
          const vx = Math.max(0, 1 - nx * nx);
          const edgeFade = vx * vy;
          if (edgeFade <= 0.03) continue;

          let boost = 0;
          if (!isStatic && ptr.active) {
            const dx = x - ptr.x;
            const dy = y - ptr.y;
            const distSq = dx * dx + dy * dy;
            if (distSq < cursorRadiusSq) {
              boost = (1 - distSq / cursorRadiusSq) * 0.42;
            }
          }

          const alpha = (baseDotAlpha + boost) * edgeFade;
          if (alpha < 0.015) continue;

          ctx.fillStyle =
            boost > 0.12 && !isOffline
              ? `rgba(167, 139, 250, ${alpha.toFixed(3)})`
              : `rgba(210, 214, 235, ${alpha.toFixed(3)})`;
          ctx.fillRect(x - 0.75, y - 0.75, 1.5, 1.5);
        }
      }
    };

    const tick = (now: number) => {
      if (document.visibilityState === 'hidden') {
        rafId = 0;
        return;
      }
      if (now - lastFrameTime >= FRAME_INTERVAL) {
        lastFrameTime = now;
        drawFrame(now);
      }
      rafId = requestAnimationFrame(tick);
    };

    const startLoop = () => {
      if (isStatic) {
        drawFrame(0);
        return;
      }
      if (!rafId && document.visibilityState !== 'hidden') {
        lastFrameTime = 0;
        rafId = requestAnimationFrame(tick);
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else {
        startLoop();
      }
    };

    const onResize = () => {
      resize();
      if (isStatic) drawFrame(0);
    };

    startLoop();
    window.addEventListener('resize', onResize);
    window.addEventListener('mousemove', onPointerMove, { passive: true });
    window.addEventListener('mouseleave', onPointerLeave);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('mousemove', onPointerMove);
      window.removeEventListener('mouseleave', onPointerLeave);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [mode, variant, calmBehindChat, reducedMotion]);

  if (mode === 'off') {
    return null;
  }

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      <canvas ref={canvasRef} className="w-full h-full block" />
      {/* Layer 3: Subtle film grain to prevent color banding */}
      <div
        className="absolute inset-0 opacity-[0.045] mix-blend-overlay"
        style={{ backgroundImage: GRAIN_SVG }}
      />
    </div>
  );
}
