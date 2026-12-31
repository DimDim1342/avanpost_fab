import { useEffect, useState } from 'react';

export type ViewportMode =
  | 'coverScreen'
  | 'phone'
  | 'tabletPortrait'
  | 'tabletLandscape';

export interface ViewportMetrics {
  width: number;
  height: number;
  mode: ViewportMode;
  isCoverScreen: boolean;
  isCoverFull: boolean;
  isPhone: boolean;
  isTabletPortrait: boolean;
  isTabletOrDesktop: boolean;
  isWide: boolean;
}

function classifyWidth(width: number, height: number): ViewportMetrics {
  const safeW = width || 390;
  const safeH = height || 844;
  const ratio = safeW / Math.max(1, safeH);

  // Внешний экран Motorola Razr 60 Ultra и похожих раскладушек:
  // Обрезанный режим: ~411x352 CSS px (ratio ~1.17)
  // Полноформатный режим: ~411x485 CSS px (ratio ~0.85)
  const isCoverScreen =
    safeW >= 300 &&
    safeW <= 540 &&
    safeH >= 280 &&
    safeH <= 540 &&
    ratio >= 0.72 &&
    ratio <= 1.45;

  const isCoverFull = isCoverScreen && safeH >= 420;

  const mode: ViewportMode = isCoverScreen
    ? 'coverScreen'
    : safeW >= 960
      ? 'tabletLandscape'
      : safeW >= 600
        ? 'tabletPortrait'
        : 'phone';

  return {
    width: safeW,
    height: safeH,
    mode,
    isCoverScreen,
    isCoverFull,
    isPhone: mode === 'phone',
    isTabletPortrait: mode === 'tabletPortrait',
    isTabletOrDesktop: mode === 'tabletPortrait' || mode === 'tabletLandscape',
    isWide: mode === 'tabletLandscape',
  };
}

/**
 * Measures the actual mounted container (so phone/tablet frames inside AI Studio
 * preview adapt just like real phones, portrait iPads, and landscape tablets).
 */
export function useViewportMode(containerRef: React.RefObject<HTMLElement | null>): ViewportMetrics {
  const [metrics, setMetrics] = useState<ViewportMetrics>(() => {
    if (typeof window === 'undefined') return classifyWidth(390, 844);
    return classifyWidth(window.innerWidth, window.innerHeight);
  });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const update = (w: number, h: number) => {
      // The app container uses min-h-dvh, so its height can exceed the visible
      // viewport when the screen scrolls. Clamp to the real window height so
      // cover-screen detection (Razr external display) still triggers.
      const winH =
        typeof window === 'undefined' || !window.innerHeight ? h : window.innerHeight;
      const visibleH = Math.min(h, winH);
      const next = classifyWidth(Math.round(w), Math.round(visibleH));
      setMetrics((prev) =>
        prev.mode === next.mode &&
        prev.isCoverFull === next.isCoverFull &&
        Math.abs(prev.width - next.width) < 12 &&
        Math.abs(prev.height - next.height) < 12
          ? prev
          : next
      );
    };

    const rect = el.getBoundingClientRect();
    if (rect.width > 0) update(rect.width, rect.height);

    const onWindowResize = () => {
      const r = el.getBoundingClientRect();
      update(r.width || window.innerWidth, r.height || window.innerHeight);
    };
    window.addEventListener('resize', onWindowResize);

    if (typeof ResizeObserver === 'undefined') {
      return () => window.removeEventListener('resize', onWindowResize);
    }

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        update(entry.contentRect.width, entry.contentRect.height);
      }
    });
    ro.observe(el);
    return () => {
      window.removeEventListener('resize', onWindowResize);
      ro.disconnect();
    };
  }, [containerRef]);

  return metrics;
}
