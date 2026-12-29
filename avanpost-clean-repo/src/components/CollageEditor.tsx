import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  Brush,
  CheckSquare,
  Download,
  ImagePlus,
  Layout,
  Palette,
  RotateCw,
  Save,
  Send,
  Share2,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Type,
  Undo2,
  X,
} from 'lucide-react';
import { PALETTE, TEXT_BACKDROPS, TEXT_FONTS } from '../data/avanpostData';
import {
  createInitialEditorState,
  exportSlidesOffscreen,
  fileToDataUrl,
  renderCollageToCanvas,
} from '../lib/canvasEditor';
import { postGasAction } from '../lib/cloudSync';
import { CollageTemplate, EditorState, TextOverlay, UserProfile } from '../types';

const TONE_PRESETS: Array<{ id: string; label: string; b: number; c: number; s: number }> = [
  { id: 'NONE', label: 'Оригинал', b: 0, c: 1, s: 1 },
  { id: 'AVANGARD', label: 'Сочный', b: 0.04, c: 1.15, s: 1.2 },
  { id: 'BW', label: 'Ч/Б', b: 0.02, c: 1.2, s: 0 },
  { id: 'WARM', label: 'Контраст', b: -0.02, c: 1.28, s: 1.08 },
];

export function CollageEditor({
  editorState,
  isLiteMode,
  alwaysShowAllTools,
  defaultExportFormat,
  profile,
  availableTemplates = [],
  onToggleAllTools,
  onChangeState,
  onSaveProject,
  onBack,
  onReturnToTask,
  onSendToAiWithPhoto,
  onShowToast,
}: {
  editorState: EditorState;
  isLiteMode: boolean;
  alwaysShowAllTools?: boolean;
  defaultExportFormat: 'JPEG_PHOTO' | 'PNG_FILE';
  profile: UserProfile;
  availableTemplates?: CollageTemplate[];
  onToggleAllTools?: (next: boolean) => void;
  onChangeState: React.Dispatch<React.SetStateAction<EditorState | null>>;
  onSaveProject: (state: EditorState) => Promise<{ ok: boolean; error?: string }> | void;
  onBack: () => void;
  onReturnToTask?: (taskId: string) => void;
  onSendToAiWithPhoto: (imageDataUrl: string, captionHint: string) => void;
  onShowToast: (msg: string) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const singlePhotoInputRef = useRef<HTMLInputElement | null>(null);
  const multiPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const customOverlayInputRef = useRef<HTMLInputElement | null>(null);

  const dragRef = useRef<{
    mode: 'NONE' | 'PAN_SLOT' | 'MOVE_TEXT' | 'DRAW_STROKE';
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    points: Array<{ x: number; y: number }>;
  }>({ mode: 'NONE', startX: 0, startY: 0, origX: 0, origY: 0, points: [] });

  const [showExportModal, setShowExportModal] = useState(false);
  const [exportFormat, setExportFormat] = useState<'JPEG_PHOTO' | 'PNG_FILE'>(defaultExportFormat);
  const [exportSlides, setExportSlides] = useState<
    Array<{ blob: Blob | null; dataUrl: string; fileName: string; mime: string }>
  >([]);
  const [exportBusy, setExportBusy] = useState(false);
  const [savingProject, setSavingProject] = useState(false);
  const [vkSending, setVkSending] = useState(false);
  const [pendingSwitchTpl, setPendingSwitchTpl] = useState<CollageTemplate | null>(null);
  const [showTplPicker, setShowTplPicker] = useState(false);

  const effectiveProTools = !isLiteMode || Boolean(alwaysShowAllTools);
  const tpl = editorState.template;
  const totalRatio = (tpl.slideWidthPx * Math.max(1, tpl.slideCount)) / Math.max(1, tpl.slideHeightPx);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let active = true;
    renderCollageToCanvas(canvas, editorState, { isExport: false }).catch(() => {
      if (active) onShowToast('Ошибка отрисовки предпросмотра');
    });
    return () => {
      active = false;
    };
  }, [editorState, onShowToast]);

  const updateState = (updater: (prev: EditorState) => EditorState) => {
    onChangeState((prev) => (prev ? updater(prev) : prev));
  };

  const getNormCoords = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { nx: 0.5, ny: 0.5 };
    const rect = canvas.getBoundingClientRect();
    return {
      nx: Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width))),
      ny: Math.max(0, Math.min(1, (clientY - rect.top) / Math.max(1, rect.height))),
    };
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    const { nx, ny } = getNormCoords(e.clientX, e.clientY);

    if (editorState.isDrawingInversion) {
      dragRef.current = {
        mode: 'DRAW_STROKE',
        startX: nx,
        startY: ny,
        origX: nx,
        origY: ny,
        points: [{ x: nx, y: ny }],
      };
      return;
    }

    const hitText = [...editorState.textOverlays]
      .reverse()
      .find((t) => Math.abs(t.xFraction - nx) < 0.16 && Math.abs(t.yFraction - ny) < 0.08);
    if (hitText) {
      updateState((prev) => ({
        ...prev,
        selectedTextId: hitText.id,
        activeToolTab: 'TEXT',
      }));
      dragRef.current = {
        mode: 'MOVE_TEXT',
        startX: nx,
        startY: ny,
        origX: hitText.xFraction,
        origY: hitText.yFraction,
        points: [],
      };
      return;
    }

    const hitSlot = (tpl.slots || []).find(
      (s) => nx >= s.x && nx <= s.x + s.width && ny >= s.y && ny <= s.y + s.height
    );
    if (hitSlot) {
      if (editorState.swapSourceSlotId && editorState.swapSourceSlotId !== hitSlot.id) {
        const srcA = editorState.swapSourceSlotId;
        const srcB = hitSlot.id;
        updateState((prev) => {
          const stateA = prev.slotStates[srcA];
          const stateB = prev.slotStates[srcB];
          const emptySlot = (id: string) => ({
            slotId: id,
            src: null,
            scale: 1,
            offsetX: 0,
            offsetY: 0,
            rotationDegrees: 0,
            brightness: 0,
            contrast: 1,
            saturation: 1,
            tonePreset: 'NONE',
          });
          return {
            ...prev,
            slotStates: {
              ...prev.slotStates,
              [srcA]: { ...(stateB || emptySlot(srcA)), slotId: srcA },
              [srcB]: { ...(stateA || emptySlot(srcB)), slotId: srcB },
            },
            swapSourceSlotId: null,
            selectedSlotId: srcB,
            hasUserEdits: true,
          };
        });
        onShowToast('Кадры поменяны местами');
        return;
      }

      const curSlotState = editorState.slotStates[hitSlot.id];
      updateState((prev) => ({
        ...prev,
        selectedSlotId: hitSlot.id,
        selectedTextId: null,
        activeToolTab: prev.activeToolTab === 'INVERSION' ? 'PHOTOS' : prev.activeToolTab,
      }));
      dragRef.current = {
        mode: 'PAN_SLOT',
        startX: nx,
        startY: ny,
        origX: curSlotState?.offsetX || 0,
        origY: curSlotState?.offsetY || 0,
        points: [],
      };
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = dragRef.current;
    if (d.mode === 'NONE') return;
    const { nx, ny } = getNormCoords(e.clientX, e.clientY);

    if (d.mode === 'DRAW_STROKE') {
      d.points.push({ x: nx, y: ny });
      return;
    }

    if (d.mode === 'MOVE_TEXT' && editorState.selectedTextId) {
      const dx = nx - d.startX;
      const dy = ny - d.startY;
      updateState((prev) => ({
        ...prev,
        hasUserEdits: true,
        textOverlays: prev.textOverlays.map((t) =>
          t.id === prev.selectedTextId
            ? {
                ...t,
                xFraction: Math.max(0.05, Math.min(0.95, d.origX + dx)),
                yFraction: Math.max(0.05, Math.min(0.95, d.origY + dy)),
              }
            : t
        ),
      }));
      return;
    }

    if (d.mode === 'PAN_SLOT' && editorState.selectedSlotId) {
      const slot = tpl.slots.find((s) => s.id === editorState.selectedSlotId);
      if (!slot) return;
      const dx = (nx - d.startX) / Math.max(0.1, slot.width);
      const dy = (ny - d.startY) / Math.max(0.1, slot.height);
      updateState((prev) => {
        const cur = prev.slotStates[slot.id];
        if (!cur) return prev;
        return {
          ...prev,
          hasUserEdits: true,
          slotStates: {
            ...prev.slotStates,
            [slot.id]: {
              ...cur,
              offsetX: Math.max(-0.8, Math.min(0.8, d.origX + dx)),
              offsetY: Math.max(-0.8, Math.min(0.8, d.origY + dy)),
            },
          },
        };
      });
    }
  };

  const handleCanvasPointerUp = () => {
    const d = dragRef.current;
    if (d.mode === 'DRAW_STROKE' && d.points.length >= 2) {
      const pointsCopy = [...d.points];
      updateState((prev) => ({
        ...prev,
        hasUserEdits: true,
        inversionStrokes: [
          ...prev.inversionStrokes,
          {
            id: `inv_${Date.now()}`,
            toolType: prev.inversionToolType,
            colorHex: prev.inversionColor,
            strokeWidthFrac: prev.inversionWidthFrac,
            points: pointsCopy,
          },
        ],
      }));
    }
    dragRef.current = { mode: 'NONE', startX: 0, startY: 0, origX: 0, origY: 0, points: [] };
  };

  const handleSingleSlotPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !editorState.selectedSlotId) return;
    const slotId = editorState.selectedSlotId;
    const dataUrl = await fileToDataUrl(file);
    updateState((prev) => ({
      ...prev,
      hasUserEdits: true,
      slotStates: {
        ...prev.slotStates,
        [slotId]: {
          ...(prev.slotStates[slotId] || {
            slotId,
            src: null,
            scale: 1,
            offsetX: 0,
            offsetY: 0,
            rotationDegrees: 0,
            brightness: 0,
            contrast: 1,
            saturation: 1,
            tonePreset: 'NONE',
          }),
          src: dataUrl,
          scale: 1,
          offsetX: 0,
          offsetY: 0,
        },
      },
    }));
  };

  const handleMultiPhotoFill = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length) return;
    const urls = await Promise.all(files.slice(0, tpl.slots.length).map((f) => fileToDataUrl(f)));
    updateState((prev) => {
      const nextSlots = { ...prev.slotStates };
      tpl.slots.forEach((slot, idx) => {
        if (urls[idx]) {
          nextSlots[slot.id] = {
            ...(nextSlots[slot.id] || {
              slotId: slot.id,
              src: null,
              scale: 1,
              offsetX: 0,
              offsetY: 0,
              rotationDegrees: 0,
              brightness: 0,
              contrast: 1,
              saturation: 1,
              tonePreset: 'NONE',
            }),
            src: urls[idx],
            scale: 1,
            offsetX: 0,
            offsetY: 0,
          };
        }
      });
      return { ...prev, slotStates: nextSlots, hasUserEdits: true };
    });
    onShowToast(`Загружено кадров: ${urls.length}`);
  };

  const applyTemplateSwitch = (nextTpl: CollageTemplate) => {
    const currentPhotos = tpl.slots
      .map((s) => editorState.slotStates[s.id]?.src)
      .filter(Boolean) as string[];
    const fresh = createInitialEditorState(nextTpl, null, false, editorState.linkedTaskId || null);
    const nextSlots = { ...fresh.slotStates };
    nextTpl.slots.forEach((slot, idx) => {
      if (currentPhotos[idx]) {
        nextSlots[slot.id] = { ...nextSlots[slot.id], src: currentPhotos[idx] };
      }
    });
    onChangeState({
      ...fresh,
      projectId: editorState.projectId,
      projectName: editorState.projectName,
      postCaptionText: editorState.postCaptionText,
      textOverlays: editorState.textOverlays,
      slotStates: nextSlots,
      hasUserEdits: true,
    });
    setPendingSwitchTpl(null);
    setShowTplPicker(false);
    onShowToast(`Рамка изменена: ${nextTpl.name}`);
  };

  const handleExplicitSave = async () => {
    if (savingProject) return;
    setSavingProject(true);
    try {
      const res = await onSaveProject(editorState);
      if (res && res.ok === false) {
        onShowToast(res.error || 'Не удалось сохранить проект');
      } else {
        onShowToast('Проект сохранён на устройстве');
      }
    } finally {
      setSavingProject(false);
    }
  };

  const handleOpenExport = async (fmt = exportFormat) => {
    setShowExportModal(true);
    setExportBusy(true);
    try {
      const res = await exportSlidesOffscreen(editorState, fmt);
      setExportSlides(res);
    } finally {
      setExportBusy(false);
    }
  };

  const handleDownloadSlide = (slide: { dataUrl: string; fileName: string }) => {
    const a = document.createElement('a');
    a.href = slide.dataUrl;
    a.download = slide.fileName;
    a.click();
  };

  const handleSaveAllToPhone = () => {
    if (!exportSlides.length) return;
    exportSlides.forEach((s, idx) => {
      setTimeout(() => handleDownloadSlide(s), idx * 140);
    });
    onShowToast(exportSlides.length > 1 ? `Скачиваем ${exportSlides.length} слайдов` : 'Фото сохранено в телефон');
  };

  const handleNativeShare = async () => {
    if (!exportSlides.length) return;
    const files = exportSlides
      .filter((s) => s.blob)
      .map((s) => new File([s.blob!], s.fileName, { type: s.mime }));
    if (navigator.share && files.length && navigator.canShare?.({ files })) {
      try {
        await navigator.share({
          title: editorState.projectName,
          text: editorState.postCaptionText || editorState.projectName,
          files,
        });
        onShowToast('Готово!');
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          onShowToast('Поделиться отменено — можно скачать файлы ниже');
          return;
        }
      }
    }
    handleSaveAllToPhone();
  };

  const handlePublishToVkDeferred = async () => {
    if (!profile.gasUrl) {
      onShowToast('Подключите сервер Google Apps Script в Профиле → Управление Штабом');
      return;
    }
    if (!exportSlides[0]) return;
    setVkSending(true);
    try {
      const res = await postGasAction(profile.gasUrl, {
        action: 'publish_vk_deferred',
        text: editorState.postCaptionText || editorState.projectName,
        imageBase64: exportSlides[0].dataUrl,
        author: profile.nickname,
      });
      if (res.ok) {
        onShowToast('Пост отправлен в отложенные записи ВК!');
      } else {
        onShowToast(res.error || 'Не удалось отправить в ВК');
      }
    } finally {
      setVkSending(false);
    }
  };

  const selectedSlotState = editorState.selectedSlotId
    ? editorState.slotStates[editorState.selectedSlotId]
    : null;
  const selectedText = editorState.selectedTextId
    ? editorState.textOverlays.find((t) => t.id === editorState.selectedTextId) || null
    : null;

  const addNewText = () => {
    const newTxt: TextOverlay = {
      id: `txt_${Date.now()}`,
      text: 'АВАНГАРД',
      xFraction: 0.5,
      yFraction: 0.5,
      fontSizeSp: 22,
      colorHex: '#070B0D',
      fontOption: 'DELA_GOTHIC',
      backdropStyle: 'PILL_GREEN',
      rotationDegrees: 0,
      isBold: true,
    };
    updateState((prev) => ({
      ...prev,
      textOverlays: [...prev.textOverlays, newTxt],
      selectedTextId: newTxt.id,
      activeToolTab: 'TEXT',
      hasUserEdits: true,
    }));
  };

  const toolTabs: Array<{ id: EditorState['activeToolTab']; label: string; icon: React.ReactNode }> = [
    { id: 'PHOTOS', label: 'Фото', icon: <ImagePlus className="w-3.5 h-3.5" /> },
    { id: 'TEXT', label: 'Текст', icon: <Type className="w-3.5 h-3.5" /> },
    ...(effectiveProTools
      ? [{ id: 'INVERSION' as const, label: 'Инверсия', icon: <Brush className="w-3.5 h-3.5" /> }]
      : []),
    { id: 'LAYOUT', label: 'Макет', icon: <Layout className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="min-h-dvh bg-[#070B0D] text-white flex flex-col">
      {/* Compact mobile header (Stage 07) */}
      <header className="sticky top-0 z-30 border-b border-[#232F36] bg-[#0E1417]/95 backdrop-blur px-2.5 py-2 flex items-center justify-between gap-1.5">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-1 rounded-xl bg-[#151D22] border border-[#232F36] px-2.5 text-xs font-bold text-white shrink-0"
          aria-label="Назад"
        >
          <ArrowLeft className="w-4 h-4" />
          <span className="hidden @md:inline">Назад</span>
        </button>

        <input
          type="text"
          value={editorState.projectName}
          onChange={(e) =>
            updateState((prev) => ({ ...prev, projectName: e.target.value, hasUserEdits: true }))
          }
          className="min-w-0 flex-1 min-h-[44px] rounded-xl bg-[#151D22] border border-[#232F36] px-2.5 text-xs font-bold text-white outline-none focus:border-[#0BFF11] truncate"
          aria-label="Название проекта"
        />

        <button
          type="button"
          onClick={handleExplicitSave}
          disabled={savingProject}
          className="min-h-[44px] px-2.5 rounded-xl bg-[#151D22] border border-[#232F36] text-xs font-bold text-[#0BFF11] inline-flex items-center gap-1 shrink-0 disabled:opacity-50"
          title="Сохранить проект"
        >
          <Save className="w-4 h-4" />
          <span className="hidden @md:inline">Сохранить</span>
        </button>

        <button
          type="button"
          onClick={() => handleOpenExport(exportFormat)}
          className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-[#0BFF11] px-3 text-xs font-extrabold text-[#070B0D] shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Готово</span>
        </button>
      </header>

      {/* Canvas stage */}
      <div className="flex-1 flex items-center justify-center p-3 overflow-x-auto bg-[#070B0D]">
        <div
          className="relative rounded-xl border border-[#232F36] shadow-2xl overflow-hidden"
          style={{
            maxHeight: '50dvh',
            aspectRatio: `${totalRatio}`,
            width: totalRatio > 1.2 ? 'min(94vw, 720px)' : 'auto',
            height: totalRatio > 1.2 ? 'auto' : 'min(48dvh, 460px)',
          }}
        >
          <canvas
            ref={canvasRef}
            onPointerDown={handleCanvasPointerDown}
            onPointerMove={handleCanvasPointerMove}
            onPointerUp={handleCanvasPointerUp}
            className="w-full h-full touch-none block cursor-crosshair"
          />
        </div>
      </div>

      {/* Tool dock */}
      <div className="border-t border-[#232F36] bg-[#0E1417] px-3 pt-2.5 pb-safe space-y-3">
        <div className="flex items-center justify-between gap-2 overflow-x-auto no-scrollbar">
          <div className="flex gap-1.5">
            {toolTabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() =>
                  updateState((prev) => ({
                    ...prev,
                    activeToolTab: t.id,
                    isDrawingInversion: t.id === 'INVERSION',
                  }))
                }
                className={`min-h-[40px] inline-flex items-center gap-1.5 rounded-xl px-3 text-xs font-bold transition ${
                  editorState.activeToolTab === t.id
                    ? 'bg-[#0BFF11] text-[#070B0D]'
                    : 'bg-[#151D22] border border-[#232F36] text-[#A7B5BC]'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => multiPhotoInputRef.current?.click()}
            className="min-h-[40px] shrink-0 rounded-xl border border-[#232F36] bg-[#151D22] px-2.5 text-xs font-bold text-[#0BFF11]"
          >
            Все фото ({tpl.slots.length})
          </button>
        </div>

        <input
          ref={singlePhotoInputRef}
          type="file"
          accept="image/*"
          onChange={handleSingleSlotPhoto}
          className="hidden"
        />
        <input
          ref={multiPhotoInputRef}
          type="file"
          accept="image/*"
          multiple
          onChange={handleMultiPhotoFill}
          className="hidden"
        />
        <input
          ref={customOverlayInputRef}
          type="file"
          accept="image/png"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            const url = await fileToDataUrl(file, 2000);
            updateState((prev) => ({ ...prev, customOverlayUrl: url, hasUserEdits: true }));
          }}
          className="hidden"
        />

        {/* PHOTOS TAB */}
        {editorState.activeToolTab === 'PHOTOS' && (
          <div className="space-y-2.5 pb-2">
            {selectedSlotState ? (
              <>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => singlePhotoInputRef.current?.click()}
                    className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#151D22] border border-[#232F36] px-3 text-xs font-bold text-white hover:border-[#01A824]"
                  >
                    <ImagePlus className="w-3.5 h-3.5 text-[#0BFF11]" />
                    <span>Заменить фото</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateState((prev) => ({
                        ...prev,
                        hasUserEdits: true,
                        slotStates: {
                          ...prev.slotStates,
                          [selectedSlotState.slotId]: {
                            ...selectedSlotState,
                            rotationDegrees: (selectedSlotState.rotationDegrees + 90) % 360,
                          },
                        },
                      }))
                    }
                    className="min-h-[44px] inline-flex items-center gap-1 rounded-xl bg-[#151D22] border border-[#232F36] px-3 text-xs font-bold text-white"
                  >
                    <RotateCw className="w-3.5 h-3.5 text-[#0BFF11]" />
                    <span>90°</span>
                  </button>
                  {tpl.slots.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        updateState((prev) => ({
                          ...prev,
                          swapSourceSlotId:
                            prev.swapSourceSlotId === selectedSlotState.slotId
                              ? null
                              : selectedSlotState.slotId,
                        }))
                      }
                      className={`min-h-[44px] inline-flex items-center gap-1 rounded-xl border px-3 text-xs font-bold ${
                        editorState.swapSourceSlotId === selectedSlotState.slotId
                          ? 'border-[#FF009D] bg-[#151D22] text-[#FF009D]'
                          : 'border-[#232F36] bg-[#151D22] text-white'
                      }`}
                    >
                      <ArrowLeftRight className="w-3.5 h-3.5" />
                      <span>
                        {editorState.swapSourceSlotId === selectedSlotState.slotId
                          ? 'Выбери 2-й кадр'
                          : 'Поменять'}
                      </span>
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-3">
                  <span className="text-xs font-bold text-[#A7B5BC] w-12">Зум</span>
                  <input
                    type="range"
                    min={1}
                    max={3}
                    step={0.05}
                    value={selectedSlotState.scale}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      updateState((prev) => ({
                        ...prev,
                        hasUserEdits: true,
                        slotStates: {
                          ...prev.slotStates,
                          [selectedSlotState.slotId]: { ...selectedSlotState, scale: val },
                        },
                      }));
                    }}
                    className="flex-1 accent-[#0BFF11]"
                  />
                  <span className="text-xs font-mono text-white w-10 text-right tabular-nums">
                    {selectedSlotState.scale.toFixed(1)}×
                  </span>
                </div>

                {effectiveProTools && (
                  <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
                    {TONE_PRESETS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() =>
                          updateState((prev) => ({
                            ...prev,
                            hasUserEdits: true,
                            slotStates: {
                              ...prev.slotStates,
                              [selectedSlotState.slotId]: {
                                ...selectedSlotState,
                                tonePreset: p.id,
                                brightness: p.b,
                                contrast: p.c,
                                saturation: p.s,
                              },
                            },
                          }))
                        }
                        className={`min-h-[36px] shrink-0 rounded-lg px-2.5 text-xs font-bold border ${
                          selectedSlotState.tonePreset === p.id
                            ? 'border-[#0BFF11] bg-[#151D22] text-[#0BFF11]'
                            : 'border-[#232F36] bg-[#070B0D] text-[#A7B5BC]'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <p className="text-xs text-[#A7B5BC]">
                Нажми на любой кадр на холсте, чтобы загрузить или подвинуть фото.
              </p>
            )}
          </div>
        )}

        {/* TEXT TAB */}
        {editorState.activeToolTab === 'TEXT' && (
          <div className="space-y-2.5 pb-2">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={addNewText}
                className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-[#0BFF11] px-3 text-xs font-extrabold text-[#070B0D]"
              >
                <Type className="w-3.5 h-3.5" />
                <span>Добавить надпись</span>
              </button>
              {selectedText && (
                <button
                  type="button"
                  onClick={() =>
                    updateState((prev) => ({
                      ...prev,
                      textOverlays: prev.textOverlays.filter((t) => t.id !== selectedText.id),
                      selectedTextId: null,
                      hasUserEdits: true,
                    }))
                  }
                  className="min-h-[44px] inline-flex items-center gap-1 rounded-xl border border-[#232F36] bg-[#151D22] px-3 text-xs font-bold text-[#FF009D]"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Удалить</span>
                </button>
              )}
            </div>

            {selectedText ? (
              <div className="space-y-2">
                <input
                  type="text"
                  value={selectedText.text}
                  onChange={(e) =>
                    updateState((prev) => ({
                      ...prev,
                      hasUserEdits: true,
                      textOverlays: prev.textOverlays.map((t) =>
                        t.id === selectedText.id ? { ...t, text: e.target.value } : t
                      ),
                    }))
                  }
                  className="w-full min-h-[44px] rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2 text-sm text-white outline-none focus:border-[#0BFF11]"
                />
                <div className="flex gap-2 items-center">
                  <select
                    value={selectedText.fontOption}
                    onChange={(e) =>
                      updateState((prev) => ({
                        ...prev,
                        hasUserEdits: true,
                        textOverlays: prev.textOverlays.map((t) =>
                          t.id === selectedText.id ? { ...t, fontOption: e.target.value } : t
                        ),
                      }))
                    }
                    className="flex-1 min-h-[40px] rounded-xl border border-[#232F36] bg-[#151D22] px-2.5 text-xs text-white"
                  >
                    {TEXT_FONTS.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                  <select
                    value={selectedText.backdropStyle}
                    onChange={(e) =>
                      updateState((prev) => ({
                        ...prev,
                        hasUserEdits: true,
                        textOverlays: prev.textOverlays.map((t) =>
                          t.id === selectedText.id ? { ...t, backdropStyle: e.target.value } : t
                        ),
                      }))
                    }
                    className="flex-1 min-h-[40px] rounded-xl border border-[#232F36] bg-[#151D22] px-2.5 text-xs text-white"
                  >
                    {TEXT_BACKDROPS.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-xs font-bold text-[#A7B5BC]">Размер</span>
                  <input
                    type="range"
                    min={12}
                    max={48}
                    value={selectedText.fontSizeSp}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      updateState((prev) => ({
                        ...prev,
                        hasUserEdits: true,
                        textOverlays: prev.textOverlays.map((t) =>
                          t.id === selectedText.id ? { ...t, fontSizeSp: val } : t
                        ),
                      }));
                    }}
                    className="flex-1 accent-[#0BFF11]"
                  />
                  <div className="flex gap-1.5">
                    {['#FFFFFF', '#070B0D', '#0BFF11', '#FF009D'].map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() =>
                          updateState((prev) => ({
                            ...prev,
                            hasUserEdits: true,
                            textOverlays: prev.textOverlays.map((t) =>
                              t.id === selectedText.id ? { ...t, colorHex: hex } : t
                            ),
                          }))
                        }
                        className={`w-7 h-7 rounded-full border ${
                          selectedText.colorHex === hex ? 'border-[#0BFF11] scale-110' : 'border-[#232F36]'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-xs text-[#A7B5BC]">
                Нажми на надпись на холсте или добавь новую.
              </p>
            )}
          </div>
        )}

        {/* INVERSION BRUSH TAB */}
        {editorState.activeToolTab === 'INVERSION' && effectiveProTools && (
          <div className="space-y-2.5 pb-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex gap-1.5">
                {[
                  { id: 'FREEHAND', label: 'Кисть' },
                  { id: 'RECTANGLE', label: 'Прямоуг.' },
                  { id: 'OVAL', label: 'Овал' },
                ].map((tool) => (
                  <button
                    key={tool.id}
                    type="button"
                    onClick={() =>
                      updateState((prev) => ({
                        ...prev,
                        inversionToolType: tool.id as EditorState['inversionToolType'],
                        isDrawingInversion: true,
                      }))
                    }
                    className={`min-h-[40px] rounded-lg px-2.5 text-xs font-bold border ${
                      editorState.inversionToolType === tool.id
                        ? 'border-[#0BFF11] bg-[#151D22] text-[#0BFF11]'
                        : 'border-[#232F36] bg-[#070B0D] text-[#A7B5BC]'
                    }`}
                  >
                    {tool.label}
                  </button>
                ))}
              </div>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    updateState((prev) => ({
                      ...prev,
                      inversionStrokes: prev.inversionStrokes.slice(0, -1),
                    }))
                  }
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-[#232F36] bg-[#151D22] text-white"
                  title="Отменить штрих"
                >
                  <Undo2 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => updateState((prev) => ({ ...prev, inversionStrokes: [] }))}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-[#232F36] bg-[#151D22] text-[#FF009D]"
                  title="Очистить инверсию"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
            <p className="text-xs text-[#A7B5BC]">
              Рисуй прямо по холсту — режим «Разница» инвертирует цвет.
            </p>
          </div>
        )}

        {/* LAYOUT TAB */}
        {editorState.activeToolTab === 'LAYOUT' && (
          <div className="space-y-3 pb-2">
            <div className="flex flex-wrap gap-2">
              {tpl.slideCount > 1 && (
                <button
                  type="button"
                  onClick={() => updateState((prev) => ({ ...prev, showGuides: !prev.showGuides }))}
                  className={`min-h-[40px] rounded-xl border px-3 text-xs font-bold ${
                    editorState.showGuides
                      ? 'border-[#0BFF11] bg-[#151D22] text-[#0BFF11]'
                      : 'border-[#232F36] bg-[#070B0D] text-[#A7B5BC]'
                  }`}
                >
                  Линии реза
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  updateState((prev) => ({ ...prev, showSafeZones: !prev.showSafeZones }))
                }
                className={`min-h-[40px] rounded-xl border px-3 text-xs font-bold ${
                  editorState.showSafeZones
                    ? 'border-[#FF009D] bg-[#151D22] text-[#FF009D]'
                    : 'border-[#232F36] bg-[#070B0D] text-[#A7B5BC]'
                }`}
              >
                Безопасная зона
              </button>
              {availableTemplates.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowTplPicker(true)}
                  className="min-h-[40px] rounded-xl border border-[#232F36] bg-[#151D22] px-3 text-xs font-bold text-white hover:border-[#01A824]"
                >
                  Сменить рамку
                </button>
              )}
              {effectiveProTools && (
                <button
                  type="button"
                  onClick={() => customOverlayInputRef.current?.click()}
                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-[#232F36] bg-[#151D22] px-3 text-xs font-bold text-white"
                >
                  <Palette className="w-3.5 h-3.5 text-[#0BFF11]" />
                  <span>Наложить PNG</span>
                </button>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-[#A7B5BC]">Фон:</span>
                {[
                  PALETTE.deepCarbon,
                  PALETTE.pureWhite,
                  PALETTE.emeraldShadow,
                  PALETTE.neonPink,
                ].map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() =>
                      updateState((prev) => ({
                        ...prev,
                        customBackgroundHex: hex,
                        hasUserEdits: true,
                      }))
                    }
                    className={`w-7 h-7 rounded-lg border ${
                      (editorState.customBackgroundHex || tpl.backgroundColorHex) === hex
                        ? 'border-[#0BFF11] scale-105'
                        : 'border-[#232F36]'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>

              {onToggleAllTools && (
                <button
                  type="button"
                  onClick={() => onToggleAllTools(!alwaysShowAllTools)}
                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-[#232F36] bg-[#151D22] px-3 text-xs font-bold text-[#A7B5BC] hover:text-white"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 text-[#0BFF11]" />
                  <span>
                    {effectiveProTools
                      ? 'Все инструменты вкл.'
                      : 'Всегда показывать все инструменты'}
                  </span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Template Switch Picker Modal */}
      {showTplPicker && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-end @md:items-center justify-center p-0 @md:p-4">
          <div className="w-full max-w-md max-h-[85dvh] overflow-y-auto rounded-t-3xl @md:rounded-2xl border border-[#232F36] bg-[#0E1417] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-white">Сменить рамку</h3>
              <button
                type="button"
                onClick={() => setShowTplPicker(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg bg-[#151D22] text-[#A7B5BC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {availableTemplates.map((cand) => (
                <button
                  key={cand.id}
                  type="button"
                  onClick={() => {
                    const incompatible =
                      cand.slots.length !== tpl.slots.length || cand.mode !== tpl.mode;
                    if (editorState.hasUserEdits && incompatible) {
                      setPendingSwitchTpl(cand);
                    } else {
                      applyTemplateSwitch(cand);
                    }
                  }}
                  className="rounded-xl border border-[#232F36] bg-[#151D22] p-3 text-left space-y-1 hover:border-[#0BFF11]"
                >
                  <p className="text-xs font-extrabold text-white truncate">{cand.name}</p>
                  <p className="text-[11px] text-[#A7B5BC] tabular-nums">
                    {cand.slots.length} фото
                    {cand.slideCount > 1 ? ` · ${cand.slideCount} сл.` : ''}
                  </p>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Incompatible Template Switch Warning */}
      {pendingSwitchTpl && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl border border-[#FF009D] bg-[#0E1417] p-5 space-y-4">
            <h3 className="text-sm font-extrabold text-white">Сменить рамку?</h3>
            <p className="text-xs text-[#A7B5BC] leading-relaxed">
              В рамке «{pendingSwitchTpl.name}» другое число окон ({pendingSwitchTpl.slots.length}{' '}
              вместо {tpl.slots.length}). Положение и кроп кадров будут сброшены, но сами фото
              перенесутся по порядку.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPendingSwitchTpl(null)}
                className="flex-1 min-h-[44px] rounded-xl border border-[#232F36] bg-[#151D22] text-xs font-bold text-white"
              >
                Отмена
              </button>
              <button
                type="button"
                onClick={() => applyTemplateSwitch(pendingSwitchTpl)}
                className="flex-1 min-h-[44px] rounded-xl bg-[#0BFF11] text-xs font-extrabold text-[#070B0D]"
              >
                Переключить
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Export Modal */}
      {showExportModal && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-end @md:items-center justify-center p-0 @md:p-4">
          <div className="w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-t-3xl @md:rounded-2xl border border-[#232F36] bg-[#0E1417] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-white">Экспорт макета</h3>
              <button
                type="button"
                onClick={() => setShowExportModal(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg bg-[#151D22] text-[#A7B5BC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {[
                { id: 'JPEG_PHOTO' as const, label: 'Фото (JPG)' },
                { id: 'PNG_FILE' as const, label: 'Файл (PNG без потерь)' },
              ].map((fmt) => (
                <button
                  key={fmt.id}
                  type="button"
                  onClick={() => {
                    setExportFormat(fmt.id);
                    handleOpenExport(fmt.id);
                  }}
                  className={`min-h-[44px] rounded-xl text-xs font-bold border ${
                    exportFormat === fmt.id
                      ? 'border-[#0BFF11] bg-[#151D22] text-[#0BFF11]'
                      : 'border-[#232F36] bg-[#070B0D] text-[#A7B5BC]'
                  }`}
                >
                  {fmt.label}
                </button>
              ))}
            </div>

            {exportBusy ? (
              <div className="py-10 text-center text-xs text-[#A7B5BC]">
                Готовим {tpl.slideCount > 1 ? `${tpl.slideCount} слайдов` : 'финальное фото'}...
              </div>
            ) : (
              <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                {exportSlides.map((s, idx) => (
                  <div
                    key={s.fileName}
                    className="shrink-0 w-32 rounded-xl border border-[#232F36] bg-[#070B0D] p-1.5 space-y-1.5"
                  >
                    <img
                      src={s.dataUrl}
                      alt={`Слайд ${idx + 1}`}
                      className="w-full h-36 object-contain rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={() => handleDownloadSlide(s)}
                      className="w-full min-h-[36px] rounded-lg bg-[#151D22] text-xs font-bold text-white"
                    >
                      Скачать #{idx + 1}
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-[#A7B5BC] mb-1">
                Подпись к посту
              </label>
              <textarea
                rows={3}
                value={editorState.postCaptionText}
                onChange={(e) =>
                  updateState((prev) => ({ ...prev, postCaptionText: e.target.value }))
                }
                placeholder="Вставь готовый текст из Помощника или напиши черновик..."
                className="w-full rounded-xl border border-[#232F36] bg-[#151D22] p-3 text-xs text-white outline-none focus:border-[#0BFF11]"
              />
            </div>

            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={exportBusy || !exportSlides.length}
                  onClick={handleSaveAllToPhone}
                  className="min-h-[48px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0BFF11] px-3 text-xs font-extrabold text-[#070B0D] disabled:opacity-50"
                >
                  <Download className="w-4 h-4" />
                  <span>Сохранить в телефон</span>
                </button>
                <button
                  type="button"
                  disabled={exportBusy || !exportSlides.length}
                  onClick={handleNativeShare}
                  className="min-h-[48px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#01A824] bg-[#151D22] px-3 text-xs font-bold text-[#0BFF11] disabled:opacity-50"
                >
                  <Share2 className="w-4 h-4" />
                  <span>Поделиться</span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={!exportSlides[0]}
                  onClick={() => {
                    if (!exportSlides[0]) return;
                    setShowExportModal(false);
                    onSendToAiWithPhoto(
                      exportSlides[0].dataUrl,
                      `Напиши пост по этому фото для макета «${editorState.projectName}».`
                    );
                  }}
                  className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#232F36] bg-[#151D22] px-3 text-xs font-bold text-[#0BFF11] hover:border-[#01A824] disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Текст в ИИ</span>
                </button>

                <button
                  type="button"
                  disabled={vkSending || !exportSlides[0]}
                  onClick={handlePublishToVkDeferred}
                  className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#232F36] bg-[#151D22] px-3 text-xs font-bold text-white hover:border-[#FF009D] disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5 text-[#FF009D]" />
                  <span>{vkSending ? 'Отправка...' : 'В отложку ВК'}</span>
                </button>
              </div>

              {editorState.linkedTaskId && onReturnToTask && (
                <button
                  type="button"
                  onClick={() => {
                    setShowExportModal(false);
                    onReturnToTask(editorState.linkedTaskId!);
                  }}
                  className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl border border-[#0BFF11] bg-[#151D22] text-sm font-extrabold text-[#0BFF11]"
                >
                  <CheckSquare className="w-4 h-4" />
                  <span>Вернуться к задаче и сдать работу</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
