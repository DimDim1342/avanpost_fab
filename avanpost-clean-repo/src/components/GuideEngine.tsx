import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, X } from 'lucide-react';
import { LessonCatalogItem } from '../data/lessonsData';

interface SpotlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
  containerHeight: number;
}

export function GuideEngine({
  lesson,
  onClose,
  onComplete,
  onPrepareStep,
}: {
  lesson: LessonCatalogItem | null;
  onClose: () => void;
  onComplete: (lessonId: string) => void;
  onPrepareStep?: (lesson: LessonCatalogItem, stepIndex: number) => void;
}) {
  const [stepIndex, setStepIndex] = useState(0);
  const [rect, setRect] = useState<SpotlightRect | null>(null);
  const [waitingTarget, setWaitingTarget] = useState(false);
  const probeRef = useRef<HTMLDivElement | null>(null);

  const steps = lesson?.steps || [];
  const currentStep = steps[stepIndex] || null;

  useEffect(() => {
    setStepIndex(0);
    setRect(null);
  }, [lesson?.id]);

  const measureTarget = useCallback(() => {
    if (!currentStep?.targetSelector) {
      setRect(null);
      return true;
    }
    const el = document.querySelector(currentStep.targetSelector) as HTMLElement | null;
    if (!el) {
      setRect(null);
      return false;
    }
    const box = el.getBoundingClientRect();
    if (box.width <= 0 || box.height <= 0) {
      setRect(null);
      return false;
    }

    // Measure relative to the fixed containing block so Spotlight works identically on real devices and inside Studio preview frames
    const probeBox = probeRef.current?.getBoundingClientRect() || {
      top: 0,
      left: 0,
      width: window.innerWidth,
      height: window.innerHeight,
    };

    const pad = 6;
    const relTop = box.top - probeBox.top - pad;
    const relLeft = box.left - probeBox.left - pad;
    const width = Math.min(probeBox.width - 8, box.width + pad * 2);
    const height = Math.min(probeBox.height - 16, box.height + pad * 2);

    setRect({
      top: Math.max(4, Math.min(probeBox.height - height - 4, relTop)),
      left: Math.max(4, Math.min(probeBox.width - width - 4, relLeft)),
      width,
      height,
      containerHeight: probeBox.height,
    });
    return true;
  }, [currentStep?.targetSelector]);

  useEffect(() => {
    if (!lesson || !currentStep) return;
    onPrepareStep?.(lesson, stepIndex);

    let cancelled = false;
    let observer: MutationObserver | null = null;
    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
    let settleTimer: ReturnType<typeof setTimeout> | null = null;

    const tryFindAndScroll = () => {
      if (cancelled) return false;
      if (!currentStep.targetSelector) {
        setRect(null);
        setWaitingTarget(false);
        return true;
      }
      const el = document.querySelector(currentStep.targetSelector) as HTMLElement | null;
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        requestAnimationFrame(() => {
          if (!cancelled) {
            measureTarget();
            setWaitingTarget(false);
          }
        });
        settleTimer = setTimeout(() => {
          if (!cancelled) measureTarget();
        }, 280);
        return true;
      }
      return false;
    };

    const startTimer = setTimeout(() => {
      if (cancelled) return;
      if (!tryFindAndScroll()) {
        setWaitingTarget(true);
        observer = new MutationObserver(() => {
          if (tryFindAndScroll() && observer) {
            observer.disconnect();
          }
        });
        observer.observe(document.body, { childList: true, subtree: true });

        fallbackTimer = setTimeout(() => {
          if (!cancelled) {
            setWaitingTarget(false);
            measureTarget();
            observer?.disconnect();
          }
        }, 1600);
      }
    }, 60);

    const onUpdate = () => measureTarget();
    window.addEventListener('resize', onUpdate);
    window.addEventListener('scroll', onUpdate, true);

    return () => {
      cancelled = true;
      clearTimeout(startTimer);
      observer?.disconnect();
      if (fallbackTimer) clearTimeout(fallbackTimer);
      if (settleTimer) clearTimeout(settleTimer);
      window.removeEventListener('resize', onUpdate);
      window.removeEventListener('scroll', onUpdate, true);
    };
  }, [lesson, currentStep, stepIndex, measureTarget, onPrepareStep]);

  const handleFinish = useCallback(() => {
    if (!lesson) return;
    onComplete(lesson.id);
    onClose();
  }, [lesson, onClose, onComplete]);

  const handleNext = useCallback(() => {
    if (stepIndex + 1 < steps.length) {
      setStepIndex((i) => i + 1);
    } else {
      handleFinish();
    }
  }, [handleFinish, stepIndex, steps.length]);

  const handlePrev = useCallback(() => {
    setStepIndex((i) => Math.max(0, i - 1));
  }, []);

  useEffect(() => {
    if (!lesson) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') handleNext();
      else if (e.key === 'ArrowLeft') handlePrev();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lesson, onClose, handleNext, handlePrev]);

  if (!lesson || !currentStep) return null;

  const isLast = stepIndex === steps.length - 1;
  const targetCenterY = rect ? rect.top + rect.height / 2 : 0;
  const placeCardTop = rect ? targetCenterY > rect.containerHeight * 0.48 : false;

  return (
    <div
      className="fixed inset-0 z-50 pointer-events-auto"
      role="dialog"
      aria-modal="true"
      aria-label={`Интерактивный тур: ${lesson.title}`}
    >
      {/* Coordinate system probe inside the exact same fixed container */}
      <div ref={probeRef} className="fixed inset-0 pointer-events-none" />

      {/* Dimmed backdrop */}
      {rect ? (
        <div
          className="fixed rounded-2xl border-2 border-[#0BFF11] pointer-events-none transition-all duration-200"
          style={{
            top: rect.top,
            left: rect.left,
            width: rect.width,
            height: rect.height,
            boxShadow: '0 0 0 9999px rgba(7, 11, 13, 0.80)',
          }}
        />
      ) : (
        <div className="fixed inset-0 bg-[#070B0D]/82 backdrop-blur-[2px] pointer-events-none" />
      )}

      {/* Floating Guide Tooltip Card */}
      <div
        className={`fixed inset-x-3 mx-auto max-w-sm rounded-2xl border border-[#0BFF11] bg-[#0E1417] p-4 shadow-2xl space-y-3 pointer-events-auto ${
          rect
            ? placeCardTop
              ? 'top-3'
              : 'bottom-20'
            : 'top-1/2 -translate-y-1/2'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-[#0BFF11]">
              {lesson.title} · Шаг {stepIndex + 1} из {steps.length}
            </p>
            <h3 className="text-sm font-extrabold text-white mt-0.5">{currentStep.title}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg bg-[#151D22] text-[#A7B5BC] hover:text-white shrink-0"
            aria-label="Закрыть обучение"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-[#A7B5BC] leading-relaxed">{currentStep.text}</p>

        {!rect && !waitingTarget && currentStep.fallbackPath && (
          <div className="rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2 text-[11px] text-white">
            Где найти: <span className="text-[#0BFF11] font-bold">{currentStep.fallbackPath}</span>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] text-xs font-bold text-[#A7B5BC] hover:text-white px-2"
          >
            Пропустить
          </button>

          <div className="flex items-center gap-1.5">
            {stepIndex > 0 && (
              <button
                type="button"
                onClick={handlePrev}
                className="min-h-[40px] inline-flex items-center gap-1 rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-1.5 text-xs font-bold text-white"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Назад</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleNext}
              className="min-h-[40px] inline-flex items-center gap-1 rounded-xl bg-[#0BFF11] px-3.5 py-1.5 text-xs font-extrabold text-[#070B0D]"
            >
              <span>{isLast ? 'Готово' : 'Далее'}</span>
              {isLast ? <Check className="w-3.5 h-3.5" /> : <ArrowRight className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
