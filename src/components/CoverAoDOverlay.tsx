import React, { useEffect, useState } from 'react';
import { Bell } from 'lucide-react';

export type CoverCameraCorner = 'bottom-right' | 'top-left' | 'none';

const PIXEL_OFFSETS = [
  { x: 0, y: 0 },
  { x: 3, y: -2 },
  { x: -3, y: 2 },
  { x: 2, y: 4 },
  { x: -4, y: -3 },
];

export function CoverAoDOverlay({
  open,
  cameraCorner,
  nextTaskTitle,
  nextTaskDue,
  unreadCount,
  onWake,
  onOpenTasks,
}: {
  open: boolean;
  cameraCorner: CoverCameraCorner;
  nextTaskTitle?: string;
  nextTaskDue?: string;
  unreadCount: number;
  onWake: () => void;
  onOpenTasks: () => void;
}) {
  const [now, setNow] = useState(() => new Date());
  const [shiftIdx, setShiftIdx] = useState(0);

  useEffect(() => {
    if (!open) return;
    const clockTimer = window.setInterval(() => setNow(new Date()), 15_000);
    const shiftTimer = window.setInterval(
      () => setShiftIdx((i) => (i + 1) % PIXEL_OFFSETS.length),
      60_000
    );

    let wakeLock: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
    };
    nav.wakeLock?.request('screen').then((lock) => {
      wakeLock = lock;
    }).catch(() => {});

    return () => {
      window.clearInterval(clockTimer);
      window.clearInterval(shiftTimer);
      wakeLock?.release().catch(() => {});
    };
  }, [open]);

  if (!open) return null;

  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const dateLabel = now.toLocaleDateString('ru-RU', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  const offset = PIXEL_OFFSETS[shiftIdx];
  const padTop = cameraCorner === 'top-left' ? 148 : 20;
  const padBottom = cameraCorner === 'bottom-right' ? 148 : 20;

  return (
    <div
      className="cover-aod"
      style={{ paddingTop: padTop, paddingBottom: padBottom }}
      onClick={onWake}
      role="button"
      tabIndex={0}
      aria-label="Разбудить экран Аванпоста"
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') onWake();
      }}
    >
      <div
        className="flex items-start justify-between gap-4 transition-transform duration-500"
        style={{ transform: `translate(${offset.x}px, ${offset.y}px)` }}
      >
        <div>
          <div className="font-mono text-[56px] font-semibold leading-none tracking-tight text-white/90 tabular-nums">
            {hh}:{mm}
          </div>
          <div className="mt-2 text-xs text-white/50 capitalize">{dateLabel}</div>
        </div>
        <div className="text-right space-y-1.5 pt-1">
          <div className="font-['Dela_Gothic_One'] text-[11px] tracking-wider text-[#0BFF11]/85">
            АВАНПОСТ
          </div>
          {unreadCount > 0 && (
            <div className="inline-flex items-center gap-1 text-xs text-white/75 tabular-nums">
              <Bell className="w-3.5 h-3.5 text-[#0BFF11]" />
              <span>{unreadCount}</span>
            </div>
          )}
        </div>
      </div>

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onOpenTasks();
        }}
        className="text-left transition-transform duration-500"
        style={{ transform: `translate(${-offset.x}px, ${offset.y}px)` }}
      >
        <div className="text-[11px] text-white/45">
          {nextTaskTitle
            ? `Ближайшая задача${nextTaskDue ? ` · ${nextTaskDue}` : ''}`
            : 'Коснись экрана, чтобы открыть'}
        </div>
        {nextTaskTitle && (
          <div className="text-sm font-semibold text-white/85 truncate">{nextTaskTitle}</div>
        )}
      </button>
    </div>
  );
}
