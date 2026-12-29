import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  ImagePlus,
  Layers,
  Share2,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { ASPECT_PRESETS, buildGridTemplate } from '../data/avanpostData';
import {
  createInitialEditorState,
  exportSlidesOffscreen,
  fileToDataUrl,
  renderCollageToCanvas,
} from '../lib/canvasEditor';
import { CollageTemplate, EditorState } from '../types';

interface WizardPhotoItem {
  id: string;
  src: string;
  thumbSrc: string;
  name: string;
  error?: string;
}

export function CollageWizardModal({
  mode,
  initialTemplate,
  templates,
  linkedTaskId,
  defaultExportFormat,
  onOpenInEditor,
  onClose,
  onShowToast,
}: {
  mode: 'POST_COLLAGE' | 'VK_CAROUSEL';
  initialTemplate?: CollageTemplate | null;
  templates: CollageTemplate[];
  linkedTaskId?: string | null;
  defaultExportFormat: 'JPEG_PHOTO' | 'PNG_FILE';
  onOpenInEditor: (state: EditorState) => void;
  onClose: () => void;
  onShowToast: (msg: string) => void;
}) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [photos, setPhotos] = useState<WizardPhotoItem[]>([]);
  const [readingFiles, setReadingFiles] = useState(false);
  const [slideCount, setSlideCount] = useState<number>(
    initialTemplate?.mode === 'VK_CAROUSEL' ? initialTemplate.slideCount : mode === 'VK_CAROUSEL' ? 3 : 1
  );
  const [selectedTemplate, setSelectedTemplate] = useState<CollageTemplate | null>(
    initialTemplate || null
  );
  const [excessPolicy, setExcessPolicy] = useState<'TRIM' | 'GRID'>('TRIM');
  const [previewState, setPreviewState] = useState<EditorState | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportSlides, setExportSlides] = useState<
    Array<{ blob: Blob | null; dataUrl: string; fileName: string; mime: string }>
  >([]);
  const [activeCarouselPreviewSlide, setActiveCarouselPreviewSlide] = useState(0);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const replacePhotoIdRef = useRef<string | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const createdObjectUrlsRef = useRef<string[]>([]);

  // Stage 06: Clean up temporary object URLs on unmount
  useEffect(() => {
    const urlsRef = createdObjectUrlsRef;
    return () => {
      for (const u of urlsRef.current) {
        try {
          URL.revokeObjectURL(u);
        } catch {
          // ignore
        }
      }
    };
  }, []);

  const targetMode: 'POST_COLLAGE' | 'VK_CAROUSEL' = initialTemplate
    ? initialTemplate.mode
    : mode;

  const matchingTemplates = useMemo(() => {
    const count = Math.max(1, photos.filter((p) => !p.error).length);
    const sameMode = templates.filter((t) => t.mode === targetMode);
    const scored = sameMode.map((t) => {
      const slotDiff = Math.abs(t.slots.length - count);
      const slideDiff =
        targetMode === 'VK_CAROUSEL' ? Math.abs(t.slideCount - slideCount) * 3 : 0;
      const exactBonus = t.slots.length === count ? -2 : 0;
      return {
        tpl: t,
        score: slotDiff + slideDiff + exactBonus,
      };
    });
    scored.sort((a, b) => a.score - b.score);
    return scored.map((s) => s.tpl);
  }, [templates, targetMode, photos, slideCount]);

  // Auto-pick best template when entering step 2 if none chosen
  useEffect(() => {
    if (step === 2 && !selectedTemplate && matchingTemplates.length > 0) {
      setSelectedTemplate(matchingTemplates[0]);
    }
  }, [step, selectedTemplate, matchingTemplates]);

  const buildEditorFromWizard = (tpl: CollageTemplate, autoFillPhotos: WizardPhotoItem[]): EditorState => {
    const validPhotos = autoFillPhotos.filter((p) => !p.error && p.src);
    let workingTpl = tpl;
    if (excessPolicy === 'GRID' && validPhotos.length > tpl.slots.length) {
      workingTpl = buildGridTemplate({
        name: `Сетка ${validPhotos.length} фото`,
        isCarousel: targetMode === 'VK_CAROUSEL',
        slideCount: targetMode === 'VK_CAROUSEL' ? Math.max(2, Math.min(5, slideCount)) : 1,
        aspectId: targetMode === 'VK_CAROUSEL' ? 'PORTRAIT_4_5' : 'PORTRAIT_4_5',
        slotsPerSlide:
          targetMode === 'VK_CAROUSEL'
            ? Math.max(1, Math.min(9, Math.ceil(validPhotos.length / Math.max(2, slideCount))))
            : Math.min(9, validPhotos.length),
        variant: 'CLASSIC_CARDS',
      });
    }

    const base = createInitialEditorState(workingTpl, null, false, linkedTaskId || null);
    const nextSlotStates = { ...base.slotStates };
    workingTpl.slots.forEach((slot, idx) => {
      const photo = validPhotos[idx];
      if (photo) {
        nextSlotStates[slot.id] = {
          ...nextSlotStates[slot.id],
          slotId: slot.id,
          src: photo.src,
          scale: 1,
          offsetX: 0,
          offsetY: 0,
          rotationDegrees: 0,
        };
      }
    });
    return {
      ...base,
      slotStates: nextSlotStates,
      hasUserEdits: validPhotos.length > 0,
    };
  };

  // Render Step 3 lightweight preview
  useEffect(() => {
    if (step !== 3 || !previewState || !previewCanvasRef.current) return;
    renderCollageToCanvas(previewCanvasRef.current, previewState, { isExport: false }).catch(() => {
      onShowToast('Не удалось построить предпросмотр');
    });
  }, [step, previewState, onShowToast]);

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = Array.from(e.target.files || []);
    e.target.value = '';
    if (fileList.length === 0) return;

    setReadingFiles(true);
    const replaceId = replacePhotoIdRef.current;
    replacePhotoIdRef.current = null;

    try {
      const loaded: WizardPhotoItem[] = [];
      for (const file of fileList) {
        const id = `wph_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        try {
          const fullSrc = await fileToDataUrl(file, 1800);
          const thumbUrl = URL.createObjectURL(file);
          createdObjectUrlsRef.current.push(thumbUrl);
          loaded.push({
            id,
            src: fullSrc,
            thumbSrc: thumbUrl,
            name: file.name,
          });
        } catch {
          loaded.push({
            id,
            src: '',
            thumbSrc: '',
            name: file.name,
            error: `Не удалось прочитать ${file.name}`,
          });
        }
      }

      if (replaceId && loaded[0]) {
        setPhotos((prev) => prev.map((p) => (p.id === replaceId ? loaded[0] : p)));
      } else {
        setPhotos((prev) => [...prev, ...loaded]);
      }
    } finally {
      setReadingFiles(false);
    }
  };

  const movePhoto = (idx: number, dir: -1 | 1) => {
    setPhotos((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const handleGoToStep3 = () => {
    const tpl =
      selectedTemplate ||
      matchingTemplates[0] ||
      buildGridTemplate({
        isCarousel: targetMode === 'VK_CAROUSEL',
        slideCount,
        aspectId: 'PORTRAIT_4_5',
        slotsPerSlide: Math.max(1, Math.min(9, photos.length || 1)),
        variant: 'CLASSIC_CARDS',
      });
    const st = buildEditorFromWizard(tpl, photos);
    setPreviewState(st);
    setExportSlides([]);
    setStep(3);
  };

  const prepareExportSlides = async () => {
    if (!previewState) return [];
    setExporting(true);
    try {
      const slides = await exportSlidesOffscreen(previewState, defaultExportFormat);
      setExportSlides(slides);
      return slides;
    } catch {
      onShowToast('Не хватило памяти при экспорте. Попробуйте сохранить по одному слайду в редакторе.');
      return [];
    } finally {
      setExporting(false);
    }
  };

  const handleSaveOrShare = async () => {
    const slides = exportSlides.length > 0 ? exportSlides : await prepareExportSlides();
    if (!slides.length) return;

    // Try Web Share API for multi-file mobile save
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        const files = slides
          .filter((s) => s.blob)
          .map((s) => new File([s.blob!], s.fileName, { type: s.mime }));
        if (files.length > 0 && navigator.canShare?.({ files })) {
          await navigator.share({
            files,
            title: previewState?.projectName || 'АВАНПОСТ',
          });
          onShowToast('Готово!');
          return;
        }
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          onShowToast('Системное меню закрыто — можно сохранить по одному ниже');
          return;
        }
      }
    }

    // Fallback: trigger download of first file & expose per-slide buttons for multi-slide carousels
    if (slides.length === 1) {
      const a = document.createElement('a');
      a.href = slides[0].dataUrl;
      a.download = slides[0].fileName;
      a.click();
      onShowToast('Файл сохранён');
    } else {
      onShowToast('Сохраняй слайды по порядку кнопками ниже');
    }
  };

  const validPhotoCount = photos.filter((p) => !p.error).length;
  const requiredByInitial = initialTemplate?.slots.length || 0;

  return (
    <div className="fixed inset-0 z-50 bg-[#070B0D] text-white flex flex-col">
      {/* Header */}
      <header className="sticky top-0 z-20 border-b border-[#232F36] bg-[#0E1417] px-3 py-2.5 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            if (step === 1) onClose();
            else setStep((s) => (s === 3 ? 2 : 1));
          }}
          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-[#151D22] text-white"
          aria-label="Назад"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>

        <div className="text-center min-w-0">
          <p className="text-xs font-bold text-[#0BFF11] tabular-nums">{step} из 3</p>
          <h2 className="text-sm font-extrabold text-white truncate">
            {step === 1
              ? 'Добавь фотографии'
              : step === 2
              ? 'Выбери оформление'
              : targetMode === 'VK_CAROUSEL'
              ? 'Проверь карусель'
              : 'Проверь коллаж'}
          </h2>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-[#151D22] text-[#A7B5BC] hover:text-white"
          aria-label="Закрыть"
        >
          <X className="w-4 h-4" />
        </button>
      </header>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={handleFilesSelected}
        className="hidden"
      />

      {/* Body */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 max-w-2xl w-full mx-auto">
        {step === 1 && (
          <>
            {initialTemplate && (
              <div className="rounded-xl border border-[#01A824] bg-[#0E1417] p-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs text-[#A7B5BC]">Выбран шаблон</p>
                  <p className="text-sm font-extrabold text-white truncate">
                    {initialTemplate.name} · нужно {requiredByInitial} фото
                  </p>
                </div>
                <span className="text-xs font-mono font-bold text-[#0BFF11] shrink-0 tabular-nums">
                  {validPhotoCount}/{requiredByInitial}
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                replacePhotoIdRef.current = null;
                fileInputRef.current?.click();
              }}
              disabled={readingFiles}
              className="w-full min-h-[56px] inline-flex items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[#01A824] bg-[#0E1417] py-4 text-sm font-extrabold text-[#0BFF11] hover:bg-[#151D22] transition"
            >
              <ImagePlus className="w-5 h-5" />
              <span>{readingFiles ? 'Загружаем снимки...' : 'Выбрать фото из галереи'}</span>
            </button>

            {photos.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-[#A7B5BC]">
                  <span className="font-bold text-white tabular-nums">
                    Выбрано {validPhotoCount} фото
                  </span>
                  <span>Меняй порядок стрелками</span>
                </div>

                <div className="grid grid-cols-2 @md:grid-cols-3 gap-2.5">
                  {photos.map((ph, idx) => (
                    <div
                      key={ph.id}
                      className={`rounded-xl border overflow-hidden bg-[#0E1417] ${
                        ph.error ? 'border-[#FF009D]' : 'border-[#232F36]'
                      }`}
                    >
                      <div className="relative h-32 bg-[#151D22] flex items-center justify-center">
                        {ph.error ? (
                          <div className="p-2 text-center space-y-1.5">
                            <AlertCircle className="w-5 h-5 text-[#FF009D] mx-auto" />
                            <p className="text-[11px] text-[#FF009D]">{ph.error}</p>
                            <button
                              type="button"
                              onClick={() => {
                                replacePhotoIdRef.current = ph.id;
                                fileInputRef.current?.click();
                              }}
                              className="rounded-lg bg-[#151D22] border border-[#232F36] px-2 py-1 text-[11px] font-bold text-white"
                            >
                              Заменить
                            </button>
                          </div>
                        ) : (
                          <img
                            src={ph.thumbSrc || ph.src}
                            alt={ph.name}
                            className="w-full h-full object-cover"
                          />
                        )}
                        <span className="absolute top-1.5 left-1.5 w-6 h-6 rounded-md bg-[#070B0D]/85 text-xs font-mono font-bold text-[#0BFF11] flex items-center justify-center tabular-nums">
                          {idx + 1}
                        </span>
                        <button
                          type="button"
                          onClick={() => setPhotos((prev) => prev.filter((x) => x.id !== ph.id))}
                          className="absolute top-1.5 right-1.5 w-7 h-7 rounded-md bg-[#070B0D]/85 text-[#A7B5BC] hover:text-[#FF009D] flex items-center justify-center"
                          aria-label="Убрать фото"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="flex items-center justify-between border-t border-[#232F36] p-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => movePhoto(idx, -1)}
                          className="min-h-[36px] flex-1 flex items-center justify-center text-[#A7B5BC] disabled:opacity-30"
                          aria-label="Сдвинуть влево"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === photos.length - 1}
                          onClick={() => movePhoto(idx, 1)}
                          className="min-h-[36px] flex-1 flex items-center justify-center text-[#A7B5BC] disabled:opacity-30"
                          aria-label="Сдвинуть вправо"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        {step === 2 && (
          <>
            {targetMode === 'VK_CAROUSEL' && (
              <div className="rounded-2xl border border-[#232F36] bg-[#0E1417] p-3.5 space-y-2">
                <p className="text-xs font-bold text-[#A7B5BC]">Число слайдов в карусели</p>
                <div className="grid grid-cols-4 gap-2">
                  {[2, 3, 4, 5].map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      onClick={() => setSlideCount(cnt)}
                      className={`min-h-[44px] rounded-xl border text-xs font-extrabold tabular-nums ${
                        slideCount === cnt
                          ? 'border-[#0BFF11] bg-[#151D22] text-[#0BFF11]'
                          : 'border-[#232F36] bg-[#151D22] text-[#A7B5BC]'
                      }`}
                    >
                      {cnt} сл.
                    </button>
                  ))}
                </div>
              </div>
            )}

            {selectedTemplate && validPhotoCount > selectedTemplate.slots.length && (
              <div className="rounded-2xl border border-[#FF009D]/60 bg-[#0E1417] p-3.5 space-y-2">
                <p className="text-xs font-bold text-white">
                  Выбрано {validPhotoCount} фото, а в рамке {selectedTemplate.slots.length} окон
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setExcessPolicy('TRIM')}
                    className={`min-h-[44px] rounded-xl border px-3 py-2 text-xs font-bold ${
                      excessPolicy === 'TRIM'
                        ? 'border-[#0BFF11] bg-[#151D22] text-[#0BFF11]'
                        : 'border-[#232F36] bg-[#151D22] text-[#A7B5BC]'
                    }`}
                  >
                    Взять первые {selectedTemplate.slots.length}
                  </button>
                  <button
                    type="button"
                    onClick={() => setExcessPolicy('GRID')}
                    className={`min-h-[44px] rounded-xl border px-3 py-2 text-xs font-bold ${
                      excessPolicy === 'GRID'
                        ? 'border-[#0BFF11] bg-[#151D22] text-[#0BFF11]'
                        : 'border-[#232F36] bg-[#151D22] text-[#A7B5BC]'
                    }`}
                  >
                    Сетка под все {validPhotoCount}
                  </button>
                </div>
              </div>
            )}

            {selectedTemplate && validPhotoCount < selectedTemplate.slots.length && (
              <div className="rounded-2xl border border-[#232F36] bg-[#0E1417] p-3.5 flex items-center justify-between gap-3">
                <p className="text-xs text-[#A7B5BC]">
                  В выбранной рамке {selectedTemplate.slots.length} окон, а загружено {validPhotoCount}.
                </p>
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="shrink-0 min-h-[44px] rounded-xl border border-[#01A824] px-3 py-2 text-xs font-bold text-[#0BFF11]"
                >
                  Добавить фото
                </button>
              </div>
            )}

            <div className="space-y-2">
              <p className="text-xs font-bold text-[#A7B5BC]">
                Подходит к {validPhotoCount || 1} фото
              </p>
              <div className="grid grid-cols-2 gap-3">
                {matchingTemplates.map((tpl) => {
                  const active = selectedTemplate?.id === tpl.id && excessPolicy !== 'GRID';
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => {
                        setSelectedTemplate(tpl);
                        setExcessPolicy('TRIM');
                      }}
                      className={`rounded-2xl border p-3 text-left space-y-2 transition ${
                        active
                          ? 'border-[#0BFF11] bg-[#151D22]'
                          : 'border-[#232F36] bg-[#0E1417] hover:border-[#01A824]'
                      }`}
                    >
                      <div className="h-28 rounded-xl bg-[#070B0D] flex items-center justify-center p-2 relative">
                        {tpl.overlayUrl ? (
                          <img
                            src={tpl.overlayUrl}
                            alt={tpl.name}
                            className="max-h-full max-w-full object-contain"
                          />
                        ) : (
                          <div className="w-16 h-20 rounded border border-[#232F36] grid grid-cols-2 gap-0.5 p-1">
                            {tpl.slots.slice(0, 4).map((s) => (
                              <div key={s.id} className="bg-[#232F36] rounded-xs" />
                            ))}
                          </div>
                        )}
                        {active && (
                          <span className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-[#0BFF11] text-[#070B0D] flex items-center justify-center">
                            <Check className="w-3.5 h-3.5" />
                          </span>
                        )}
                      </div>
                      <div>
                        <p className="text-xs font-extrabold text-white truncate">{tpl.name}</p>
                        <p className="text-[11px] text-[#A7B5BC] tabular-nums">
                          {tpl.slots.length} фото
                          {tpl.mode === 'VK_CAROUSEL' ? ` · ${tpl.slideCount} сл.` : ''}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Instant Quick Grid Fallback */}
              <button
                type="button"
                onClick={() => {
                  const quickGrid = buildGridTemplate({
                    name: `Быстрая сетка · ${validPhotoCount || 1} фото`,
                    isCarousel: targetMode === 'VK_CAROUSEL',
                    slideCount: targetMode === 'VK_CAROUSEL' ? slideCount : 1,
                    aspectId: Object.keys(ASPECT_PRESETS)[2],
                    slotsPerSlide:
                      targetMode === 'VK_CAROUSEL'
                        ? Math.max(1, Math.min(9, Math.ceil((validPhotoCount || 1) / slideCount)))
                        : Math.max(1, Math.min(9, validPhotoCount || 1)),
                    variant: 'CLASSIC_CARDS',
                  });
                  setSelectedTemplate(quickGrid);
                  setExcessPolicy('TRIM');
                  onShowToast('Создана быстрая сетка');
                }}
                className="w-full min-h-[44px] rounded-xl border border-[#232F36] bg-[#0E1417] py-2.5 text-xs font-bold text-[#A7B5BC] hover:text-white flex items-center justify-center gap-1.5"
              >
                <Layers className="w-4 h-4 text-[#0BFF11]" />
                <span>Собрать быструю сетку под все фото</span>
              </button>
            </div>
          </>
        )}

        {step === 3 && previewState && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-[#232F36] bg-[#0E1417] p-3 flex flex-col items-center gap-2">
              <canvas
                ref={previewCanvasRef}
                className="max-h-[48dvh] max-w-full rounded-xl border border-[#232F36]"
              />
              {previewState.template.slideCount > 1 && (
                <div className="flex items-center gap-1.5 text-xs text-[#A7B5BC]">
                  <span>Стыки карусели ({previewState.template.slideCount} сл.):</span>
                  {Array.from({ length: previewState.template.slideCount }).map((_, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setActiveCarouselPreviewSlide(idx)}
                      className={`px-2 py-0.5 rounded font-mono ${
                        activeCarouselPreviewSlide === idx
                          ? 'bg-[#0BFF11] text-[#070B0D] font-bold'
                          : 'bg-[#151D22] text-[#A7B5BC]'
                      }`}
                    >
                      {idx + 1}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={handleSaveOrShare}
                disabled={exporting}
                className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#0BFF11] py-3 text-sm font-extrabold text-[#070B0D] disabled:opacity-60"
              >
                {previewState.template.slideCount > 1 ? (
                  <Share2 className="w-4 h-4" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                <span>
                  {exporting
                    ? 'Готовим файлы...'
                    : previewState.template.slideCount > 1
                    ? `Сохранить все слайды (${previewState.template.slideCount})`
                    : 'Сохранить фото'}
                </span>
              </button>

              {exportSlides.length > 1 && (
                <div className="rounded-xl border border-[#232F36] bg-[#0E1417] p-3 space-y-2">
                  <p className="text-xs font-bold text-[#A7B5BC]">
                    Сохранить по одному (если системное меню не поддерживается):
                  </p>
                  <div className="grid grid-cols-2 @md:grid-cols-3 gap-2">
                    {exportSlides.map((sl, i) => (
                      <a
                        key={sl.fileName}
                        href={sl.dataUrl}
                        download={sl.fileName}
                        className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#232F36] bg-[#151D22] px-2.5 py-2 text-xs font-bold text-white hover:border-[#0BFF11]"
                      >
                        <Download className="w-3.5 h-3.5 text-[#0BFF11]" />
                        <span>Слайд {i + 1}</span>
                      </a>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onOpenInEditor(previewState)}
                  className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#232F36] bg-[#151D22] py-2.5 text-xs font-bold text-white hover:border-[#01A824]"
                >
                  <SlidersHorizontal className="w-4 h-4 text-[#0BFF11]" />
                  <span>Изменить кадры</span>
                </button>
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#232F36] bg-[#151D22] py-2.5 text-xs font-bold text-[#A7B5BC] hover:text-white"
                >
                  <span>Другие рамки</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Footer Next CTA */}
      {step < 3 && (
        <footer className="sticky bottom-0 border-t border-[#232F36] bg-[#0E1417] px-4 py-3 pb-safe">
          <div className="max-w-2xl mx-auto flex gap-2">
            {step === 1 && (
              <button
                type="button"
                onClick={() => setStep(2)}
                className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#0BFF11] py-3 text-sm font-extrabold text-[#070B0D] disabled:opacity-40"
                disabled={validPhotoCount === 0}
              >
                <span>Далее</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
            {step === 2 && (
              <button
                type="button"
                onClick={handleGoToStep3}
                className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#0BFF11] py-3 text-sm font-extrabold text-[#070B0D]"
              >
                <span>Применить</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>
        </footer>
      )}
    </div>
  );
}
