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
 * Measures the actual mounted container (so cover/phone/tablet frames adapt
 * just like real Motorola Razr cover displays, phones, portrait iPads, and landscape tablets).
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
      const next = classifyWidth(Math.round(w), Math.round(h));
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

    if (typeof ResizeObserver === 'undefined') {
      const onResize = () => update(window.innerWidth, window.innerHeight);
      window.addEventListener('resize', onResize);
      return () => window.removeEventListener('resize', onResize);
    }

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        update(entry.contentRect.width, entry.contentRect.height);
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [containerRef]);

  return metrics;
}
