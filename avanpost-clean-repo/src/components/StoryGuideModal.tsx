import React, { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  ImagePlus,
  Layers,
  Pause,
  Play,
  QrCode,
  Smartphone,
  Sparkles,
  X,
} from 'lucide-react';
import { GuideStep, LessonCatalogItem } from '../data/lessonsData';

function MiniScenePreview({
  variant,
  reducedMotion,
}: {
  variant: GuideStep['sceneVariant'];
  reducedMotion: boolean;
}) {
  const pulse = reducedMotion ? '' : 'animate-pulse';

  switch (variant) {
    case 'PICK_PHOTOS':
      return (
        <div className="w-full max-w-[230px] rounded-2xl border border-[#232F36] bg-[#0E1417] p-3 space-y-2.5">
          <div className="flex items-center justify-between text-[11px] font-bold text-[#A7B5BC]">
            <span>Галерея телефона</span>
            <span className="text-[#0BFF11]">Выбрано: 3</span>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {[1, 2, 3, 4, 5, 6].map((idx) => {
              const selected = idx <= 3;
              return (
                <div
                  key={idx}
                  className={`aspect-square rounded-lg border flex items-center justify-center relative ${
                    selected ? 'border-[#0BFF11] bg-[#151D22]' : 'border-[#232F36] bg-[#070B0D]'
                  }`}
                >
                  <ImagePlus className={`w-4 h-4 ${selected ? 'text-[#0BFF11]' : 'text-[#232F36]'}`} />
                  {selected && (
                    <span className={`absolute top-1 right-1 w-4 h-4 rounded-full bg-[#0BFF11] text-[#070B0D] text-[10px] font-extrabold flex items-center justify-center ${idx === 3 ? pulse : ''}`}>
                      {idx}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      );

    case 'PICK_FRAME':
      return (
        <div className="w-full max-w-[230px] rounded-2xl border border-[#232F36] bg-[#0E1417] p-3 space-y-2.5">
          <p className="text-[11px] font-bold text-[#0BFF11]">Подходит на 3–4 фото</p>
          <div className="grid grid-cols-2 gap-2">
            <div className={`rounded-xl border-2 border-[#0BFF11] bg-[#151D22] p-2 space-y-1 ${pulse}`}>
              <div className="grid grid-cols-2 gap-1 h-16">
                <div className="rounded bg-[#232F36]" />
                <div className="rounded bg-[#232F36]" />
                <div className="col-span-2 rounded bg-[#232F36]" />
              </div>
              <p className="text-[10px] font-bold text-white text-center">Рамка отряда</p>
            </div>
            <div className="rounded-xl border border-[#232F36] bg-[#070B0D] p-2 space-y-1 opacity-70">
              <div className="grid grid-cols-2 gap-1 h-16">
                <div className="rounded bg-[#151D22]" />
                <div className="rounded bg-[#151D22]" />
                <div className="rounded bg-[#151D22]" />
                <div className="rounded bg-[#151D22]" />
              </div>
              <p className="text-[10px] text-[#A7B5BC] text-center">Сетка 2×2</p>
            </div>
          </div>
        </div>
      );

    case 'ADJUST_FRAME':
      return (
        <div className="w-full max-w-[230px] rounded-2xl border border-[#232F36] bg-[#0E1417] p-3 space-y-2.5">
          <div className="aspect-square rounded-xl border border-[#0BFF11] bg-[#151D22] relative overflow-hidden flex items-center justify-center">
            <div className="grid grid-cols-2 gap-1.5 w-full h-full p-2">
              <div className="rounded-lg border-2 border-[#0BFF11] bg-[#0BFF11]/10 flex items-center justify-center">
                <span className={`text-[11px] font-extrabold text-[#0BFF11] ${pulse}`}>↔ Сдвиг</span>
              </div>
              <div className="rounded-lg border border-[#232F36] bg-[#070B0D]" />
              <div className="col-span-2 rounded-lg border border-[#232F36] bg-[#070B0D]" />
            </div>
          </div>
          <div className="h-2 rounded-full bg-[#151D22] overflow-hidden">
            <div className="h-full w-2/3 bg-[#0BFF11] rounded-full" />
          </div>
        </div>
      );

    case 'EXPORT_FILE':
      return (
        <div className="w-full max-w-[230px] rounded-2xl border border-[#232F36] bg-[#0E1417] p-4 text-center space-y-3">
          <div className={`w-12 h-12 mx-auto rounded-2xl bg-[#0BFF11]/15 border border-[#0BFF11] flex items-center justify-center ${pulse}`}>
            <Download className="w-6 h-6 text-[#0BFF11]" />
          </div>
          <div className="space-y-1">
            <p className="text-xs font-extrabold text-white">Готово для публикации</p>
            <p className="text-[11px] text-[#A7B5BC]">PNG / JPG · 1080×1350</p>
          </div>
          <div className="rounded-xl bg-[#0BFF11] py-2 text-xs font-extrabold text-[#070B0D]">
            Сохранить в телефон
          </div>
        </div>
      );

    case 'AI_FORM':
    case 'AI_TO_COLLAGE':
      return (
        <div className="w-full max-w-[230px] rounded-2xl border border-[#232F36] bg-[#0E1417] p-3.5 space-y-2.5">
          <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#0BFF11]">
            <Sparkles className="w-4 h-4" />
            <span>{variant === 'AI_TO_COLLAGE' ? 'Пост → В коллаж' : 'Написать пост'}</span>
          </div>
          <div className="rounded-lg bg-[#151D22] p-2 space-y-1.5">
            <div className="h-2 w-4/5 rounded bg-[#232F36]" />
            <div className="h-2 w-full rounded bg-[#232F36]" />
            <div className="h-2 w-3/5 rounded bg-[#0BFF11]/40" />
          </div>
          <div className="flex gap-1.5">
            <span className={`flex-1 rounded-lg bg-[#0BFF11] py-1.5 text-[10px] font-extrabold text-[#070B0D] text-center ${pulse}`}>
              {variant === 'AI_TO_COLLAGE' ? 'В коллаж' : 'Копировать'}
            </span>
            <span className="flex-1 rounded-lg border border-[#232F36] bg-[#151D22] py-1.5 text-[10px] font-bold text-white text-center">
              Короче
            </span>
          </div>
        </div>
      );

    case 'TASK_FREE':
    case 'TASK_SUBMIT':
    case 'STAFF_REVIEW':
      return (
        <div className="w-full max-w-[230px] rounded-2xl border border-[#232F36] bg-[#0E1417] p-3.5 space-y-2.5">
          <p className="text-[11px] font-bold text-[#0BFF11]">
            {variant === 'TASK_FREE'
              ? 'Свободные задачи'
              : variant === 'STAFF_REVIEW'
              ? 'На проверке Штаба'
              : 'Сдача результата'}
          </p>
          <div className="rounded-xl border border-[#232F36] bg-[#151D22] p-2.5 space-y-1.5">
            <p className="text-xs font-extrabold text-white">Пост с выезда в ПГУАС</p>
            <p className="text-[11px] text-[#A7B5BC]">до 18:00 МСК</p>
          </div>
          <div className={`rounded-xl bg-[#0BFF11] py-2 text-xs font-extrabold text-[#070B0D] text-center ${pulse}`}>
            {variant === 'TASK_FREE'
              ? 'Взять задачу'
              : variant === 'STAFF_REVIEW'
              ? 'Принять ✓'
              : 'На проверку'}
          </div>
        </div>
      );

    case 'QR_TRANSFER':
    case 'PIN_LOGIN':
      return (
        <div className="w-full max-w-[230px] rounded-2xl border border-[#232F36] bg-[#0E1417] p-4 text-center space-y-2.5">
          {variant === 'QR_TRANSFER' ? (
            <QrCode className={`w-12 h-12 text-[#0BFF11] mx-auto ${pulse}`} />
          ) : (
            <div className="flex justify-center gap-2 py-2">
              {[1, 2, 3, 4].map((d) => (
                <span key={d} className="w-7 h-9 rounded-lg border border-[#0BFF11] bg-[#151D22] flex items-center justify-center font-mono text-sm font-bold text-[#0BFF11]">
                  •
                </span>
              ))}
            </div>
          )}
          <p className="text-xs font-bold text-white">
            {variant === 'QR_TRANSFER' ? 'Перенос по QR или коду' : 'Быстрый вход по PIN'}
          </p>
        </div>
      );

    case 'INSTALL_PWA':
    case 'PUSH_ENABLE':
      return (
        <div className="w-full max-w-[230px] rounded-2xl border border-[#232F36] bg-[#0E1417] p-4 text-center space-y-2.5">
          <div className={`w-11 h-11 mx-auto rounded-2xl bg-[#0BFF11]/15 border border-[#0BFF11] flex items-center justify-center ${pulse}`}>
            {variant === 'INSTALL_PWA' ? (
              <Smartphone className="w-5 h-5 text-[#0BFF11]" />
            ) : (
              <Bell className="w-5 h-5 text-[#0BFF11]" />
            )}
          </div>
          <p className="text-xs font-extrabold text-white">
            {variant === 'INSTALL_PWA' ? 'На экран «Домой»' : 'Push-уведомления'}
          </p>
          <p className="text-[11px] text-[#A7B5BC]">
            {variant === 'INSTALL_PWA' ? 'Без адресной строки и офлайн' : 'Дедлайны и новые задачи'}
          </p>
        </div>
      );

    default:
      return (
        <div className="w-16 h-16 rounded-2xl border border-[#0BFF11] bg-[#0E1417] flex items-center justify-center">
          <Layers className="w-7 h-7 text-[#0BFF11]" />
        </div>
      );
  }
}

async function renderStoryFrameToPng(lesson: LessonCatalogItem, step: GuideStep, stepIndex: number): Promise<void> {
  const w = 1080;
  const h = 1920;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Background
  ctx.fillStyle = '#070B0D';
  ctx.fillRect(0, 0, w, h);

  // Subtle decorative grid
  ctx.strokeStyle = '#151D22';
  ctx.lineWidth = 2;
  for (let x = 72; x < w; x += 108) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }

  // Safe zone guides: sides 72px, top 120px, bottom 160px
  const padX = 72;
  const topY = 140;

  ctx.fillStyle = '#0BFF11';
  ctx.font = 'bold 34px sans-serif';
  ctx.fillText(`АВАНПОСТ · ССО «Авангард»`, padX, topY);

  ctx.fillStyle = '#A7B5BC';
  ctx.font = 'bold 30px sans-serif';
  ctx.fillText(`${lesson.title} · Шаг ${stepIndex + 1} из ${lesson.steps.length}`, padX, topY + 64);

  // Central highlight frame
  const cardY = 360;
  const cardH = 920;
  ctx.fillStyle = '#0E1417';
  ctx.strokeStyle = '#0BFF11';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(padX, cardY, w - padX * 2, cardH, 40);
  ctx.fill();
  ctx.stroke();

  // Step number circle
  ctx.fillStyle = '#0BFF11';
  ctx.beginPath();
  ctx.arc(padX + 80, cardY + 96, 44, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#070B0D';
  ctx.font = 'bold 42px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(String(stepIndex + 1), padX + 80, cardY + 111);
  ctx.textAlign = 'left';

  // Step Title
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 64px sans-serif';
  ctx.fillText(step.title, padX + 48, cardY + 250, w - padX * 2 - 96);

  // Wrapped text body
  ctx.fillStyle = '#A7B5BC';
  ctx.font = '44px sans-serif';
  const words = step.text.split(' ');
  let line = '';
  let textY = cardY + 360;
  const maxTextW = w - padX * 2 - 96;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxTextW) {
      ctx.fillText(line, padX + 48, textY);
      line = word;
      textY += 62;
    } else {
      line = test;
    }
  }
  if (line) ctx.fillText(line, padX + 48, textY);

  if (step.fallbackPath) {
    ctx.fillStyle = '#151D22';
    ctx.beginPath();
    ctx.roundRect(padX + 48, cardY + cardH - 170, maxTextW, 110, 24);
    ctx.fill();
    ctx.fillStyle = '#0BFF11';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText(`Путь: ${step.fallbackPath}`, padX + 80, cardY + cardH - 103, maxTextW - 64);
  }

  // Bottom CTA badge inside safe margin (>160px from bottom)
  ctx.fillStyle = '#0BFF11';
  ctx.font = 'bold 34px sans-serif';
  ctx.fillText('ПГУАС · Пресс-студия отряда', padX, h - 190);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) return;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `avanpost-${lesson.id}-step-${stepIndex + 1}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function StoryGuideModal({
  lesson,
  onClose,
  onComplete,
  onTryLive,
  onShowToast,
}: {
  lesson: LessonCatalogItem | null;
  onClose: () => void;
  onComplete: (lessonId: string) => void;
  onTryLive?: (lesson: LessonCatalogItem) => void;
  onShowToast?: (msg: string) => void;
}) {
  const [stepIndex, setStepIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [progress, setProgress] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    setStepIndex(0);
    setProgress(0);
    setPaused(false);
  }, [lesson?.id]);

  const steps = lesson?.steps || [];
  const currentStep = steps[stepIndex] || null;

  const goNext = useCallback(() => {
    if (!lesson) return;
    if (stepIndex + 1 < steps.length) {
      setStepIndex((i) => i + 1);
      setProgress(0);
    } else {
      onComplete(lesson.id);
      onClose();
    }
  }, [lesson, onClose, onComplete, stepIndex, steps.length]);

  const goPrev = useCallback(() => {
    setStepIndex((i) => Math.max(0, i - 1));
    setProgress(0);
  }, []);

  useEffect(() => {
    if (!lesson || !currentStep || paused || reducedMotion) return;
    const duration = currentStep.durationMs || 2200;
    const tickMs = 50;
    const timer = setInterval(() => {
      setProgress((prev) => {
        const next = prev + (tickMs / duration) * 100;
        if (next >= 100) {
          goNext();
          return 0;
        }
        return next;
      });
    }, tickMs);
    return () => clearInterval(timer);
  }, [lesson, currentStep, paused, reducedMotion, goNext]);

  useEffect(() => {
    if (!lesson) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') goNext();
      else if (e.key === 'ArrowLeft') goPrev();
      else if (e.key === ' ') {
        e.preventDefault();
        setPaused((p) => !p);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lesson, onClose, goNext, goPrev]);

  if (!lesson || !currentStep) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#070B0D]/95 backdrop-blur-md flex flex-col items-center justify-center p-3 @md:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={`Сторис-гайд: ${lesson.title}`}
    >
      <div className="w-full max-w-sm rounded-3xl border border-[#232F36] bg-[#0E1417] overflow-hidden flex flex-col shadow-2xl">
        {/* Progress bars */}
        <div className="px-4 pt-3.5 pb-2 space-y-2.5">
          <div className="flex gap-1">
            {steps.map((s, idx) => (
              <div key={s.id} className="flex-1 h-1 rounded-full bg-[#232F36] overflow-hidden">
                <div
                  className="h-full bg-[#0BFF11] transition-[width] duration-75"
                  style={{
                    width:
                      idx < stepIndex
                        ? '100%'
                        : idx === stepIndex
                        ? `${reducedMotion ? 100 : progress}%`
                        : '0%',
                  }}
                />
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] font-bold text-[#0BFF11] truncate">{lesson.title}</p>
              <p className="text-[11px] text-[#A7B5BC]">
                Карточка {stepIndex + 1} из {steps.length}
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setPaused((p) => !p)}
                className="p-2 rounded-xl bg-[#151D22] text-white"
                aria-label={paused ? 'Продолжить' : 'Пауза'}
              >
                {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                onClick={onClose}
                className="p-2 rounded-xl bg-[#151D22] text-[#A7B5BC] hover:text-white"
                aria-label="Закрыть"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Visual stage with touch pause & tap zones */}
        <div
          className="relative px-5 py-6 bg-[#070B0D] flex flex-col items-center justify-center min-h-[260px] select-none"
          onPointerDown={() => setPaused(true)}
          onPointerUp={() => setPaused(false)}
        >
          <MiniScenePreview variant={currentStep.sceneVariant} reducedMotion={reducedMotion} />

          {/* Left / Right tap zones */}
          <button
            type="button"
            onClick={goPrev}
            className="absolute inset-y-0 left-0 w-1/4 opacity-0"
            aria-label="Предыдущая карточка"
          />
          <button
            type="button"
            onClick={goNext}
            className="absolute inset-y-0 right-0 w-1/4 opacity-0"
            aria-label="Следующая карточка"
          />
        </div>

        {/* Caption & CTAs */}
        <div className="p-4 space-y-3 border-t border-[#232F36]">
          <div>
            <h3 className="text-base font-extrabold text-white">{currentStep.title}</h3>
            <p className="text-xs text-[#A7B5BC] leading-relaxed mt-1">{currentStep.text}</p>
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={stepIndex === 0}
                onClick={goPrev}
                className="min-h-[38px] px-2.5 rounded-xl border border-[#232F36] bg-[#151D22] text-white disabled:opacity-35"
                aria-label="Назад"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={goNext}
                className="min-h-[38px] inline-flex items-center gap-1 px-3 rounded-xl bg-[#0BFF11] text-xs font-extrabold text-[#070B0D]"
              >
                <span>{stepIndex + 1 === steps.length ? 'Готово' : 'Дальше'}</span>
                {stepIndex + 1 === steps.length ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5" />
                )}
              </button>
            </div>

            <button
              type="button"
              onClick={async () => {
                await renderStoryFrameToPng(lesson, currentStep, stepIndex);
                onShowToast?.('Карточка 1080×1920 сохранена в PNG');
              }}
              className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-[#232F36] bg-[#151D22] px-2.5 py-1.5 text-[11px] font-bold text-[#A7B5BC] hover:text-white"
              title="Скачать кадр 1080×1920 для сторис ВК"
            >
              <Download className="w-3.5 h-3.5 text-[#0BFF11]" />
              <span>PNG</span>
            </button>
          </div>

          {onTryLive && (
            <button
              type="button"
              onClick={() => {
                onComplete(lesson.id);
                onClose();
                onTryLive(lesson);
              }}
              className="w-full min-h-[42px] rounded-xl border border-[#01A824] bg-[#151D22] py-2 text-xs font-extrabold text-[#0BFF11]"
            >
              Попробовать самому на экране →
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
