import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  FolderOpen,
  Grid,
  ImagePlus,
  Layers,
  Plus,
  RefreshCw,
  Share2,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { ASPECT_PRESETS, buildGridTemplate } from '../data/avanpostData';
import { fileToDataUrl } from '../lib/canvasEditor';
import {
  CollageSlot,
  CollageTemplate,
  CreateSubViewId,
  SavedProject,
  SquadTask,
  UserProfile,
} from '../types';

interface PendingPngImport {
  dataUrl: string;
  width: number;
  height: number;
  suggestedName: string;
  initialSlideCount: number;
  slots: CollageSlot[];
  publishOfficial: boolean;
}

export function detectAlphaHolesFromImage(
  dataUrl: string
): Promise<{ w: number; h: number; slots: CollageSlot[] }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const nw = img.naturalWidth || 1080;
      const nh = img.naturalHeight || 1350;
      const sampleW = 200;
      const sampleH = Math.max(60, Math.round((nh / nw) * sampleW));
      const c = document.createElement('canvas');
      c.width = sampleW;
      c.height = sampleH;
      const ctx = c.getContext('2d');
      if (!ctx) {
        resolve({
          w: nw,
          h: nh,
          slots: [{ id: 'slot_1', label: 'Кадр 1', x: 0, y: 0, width: 1, height: 1 }],
        });
        return;
      }
      ctx.drawImage(img, 0, 0, sampleW, sampleH);
      const px = ctx.getImageData(0, 0, sampleW, sampleH).data;
      const visited = new Uint8Array(sampleW * sampleH);
      const isTransparent = (x: number, y: number) => px[(y * sampleW + x) * 4 + 3] < 45;

      const boxes: Array<{ minX: number; minY: number; maxX: number; maxY: number; area: number }> = [];
      for (let y = 0; y < sampleH; y++) {
        for (let x = 0; x < sampleW; x++) {
          const idx = y * sampleW + x;
          if (visited[idx] || !isTransparent(x, y)) continue;
          const queue: number[] = [idx];
          visited[idx] = 1;
          let minX = x;
          let maxX = x;
          let minY = y;
          let maxY = y;
          let area = 0;

          while (queue.length > 0) {
            const cur = queue.pop()!;
            const cx = cur % sampleW;
            const cy = Math.floor(cur / sampleW);
            area++;
            if (cx < minX) minX = cx;
            if (cx > maxX) maxX = cx;
            if (cy < minY) minY = cy;
            if (cy > maxY) maxY = cy;

            const neighbors = [
              cx > 0 ? cur - 1 : -1,
              cx < sampleW - 1 ? cur + 1 : -1,
              cy > 0 ? cur - sampleW : -1,
              cy < sampleH - 1 ? cur + sampleW : -1,
            ];
            for (const n of neighbors) {
              if (n >= 0 && !visited[n]) {
                const nx = n % sampleW;
                const ny = Math.floor(n / sampleW);
                if (isTransparent(nx, ny)) {
                  visited[n] = 1;
                  queue.push(n);
                }
              }
            }
          }
          if (area > sampleW * sampleH * 0.01) {
            boxes.push({ minX, minY, maxX, maxY, area });
          }
        }
      }

      if (boxes.length === 0) {
        resolve({
          w: nw,
          h: nh,
          slots: [{ id: 'slot_1', label: 'Главный кадр', x: 0.04, y: 0.04, width: 0.92, height: 0.92 }],
        });
        return;
      }

      boxes.sort((a, b) => a.minX - b.minX || a.minY - b.minY);
      const slots: CollageSlot[] = boxes.slice(0, 18).map((b, i) => ({
        id: `hole_${i + 1}`,
        label: `Кадр ${i + 1}`,
        x: Math.max(0, b.minX / sampleW - 0.003),
        y: Math.max(0, b.minY / sampleH - 0.003),
        width: Math.min(1, (b.maxX - b.minX + 1) / sampleW + 0.006),
        height: Math.min(1, (b.maxY - b.minY + 1) / sampleH + 0.006),
        cornerRadiusDp: 0,
      }));
      resolve({ w: nw, h: nh, slots });
    };
    img.onerror = () =>
      resolve({
        w: 1080,
        h: 1350,
        slots: [{ id: 'slot_1', label: 'Кадр 1', x: 0, y: 0, width: 1, height: 1 }],
      });
    img.src = dataUrl;
  });
}

function TemplateMiniWireframe({
  template,
  retryNonce,
  failed,
  onMarkFailed,
  onRetryLoad,
}: {
  template: CollageTemplate;
  retryNonce: number;
  failed: boolean;
  onMarkFailed: () => void;
  onRetryLoad: () => void;
}) {
  const slideCount = Math.max(1, template.slideCount || 1);
  const totalW = (template.slideWidthPx || 1080) * slideCount;
  const totalH = template.slideHeightPx || 1350;
  const aspectRatio = totalW / Math.max(1, totalH);
  const isWideCarousel = slideCount > 1 || aspectRatio > 1.45;

  const imgSrc = template.overlayUrl
    ? retryNonce > 0 && !template.overlayUrl.startsWith('data:')
      ? `${template.overlayUrl}${template.overlayUrl.includes('?') ? '&' : '?'}r=${retryNonce}`
      : template.overlayUrl
    : undefined;

  return (
    <div
      className={`relative w-full h-36 rounded-xl border border-[#232F36] bg-[#070B0D] p-2 flex items-center ${
        isWideCarousel ? 'overflow-x-auto no-scrollbar justify-start' : 'overflow-hidden justify-center'
      }`}
    >
      <div
        className="relative h-full shrink-0 rounded-lg overflow-hidden border border-[#232F36]"
        style={{
          aspectRatio: `${aspectRatio}`,
          backgroundColor: template.backgroundColorHex || '#070B0D',
        }}
      >
        {(template.slots || []).map((slot, idx) => (
          <div
            key={slot.id}
            className={`absolute border ${
              idx % 2 === 0
                ? 'bg-[#151D22] border-[#01A824]/45'
                : 'bg-[#19242A] border-[#0BFF11]/35'
            }`}
            style={{
              left: `${slot.x * 100}%`,
              top: `${slot.y * 100}%`,
              width: `${slot.width * 100}%`,
              height: `${slot.height * 100}%`,
              borderRadius: `${Math.min(6, (slot.cornerRadiusDp || 0) / 3)}px`,
            }}
          />
        ))}
        {imgSrc && !failed && (
          <img
            src={imgSrc}
            alt={template.name}
            onError={onMarkFailed}
            className="absolute inset-0 w-full h-full object-fill pointer-events-none"
          />
        )}
        {slideCount > 1 && (
          <div className="pointer-events-none absolute inset-0 flex">
            {Array.from({ length: slideCount }).map((_, idx) => (
              <div
                key={idx}
                className={`flex-1 h-full relative ${
                  idx < slideCount - 1 ? 'border-r border-dashed border-[#0BFF11]/60' : ''
                }`}
              >
                <span className="absolute bottom-1 right-1 rounded bg-[#070B0D]/80 px-1 text-[9px] font-mono font-bold text-[#0BFF11] tabular-nums">
                  {idx + 1}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {failed && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRetryLoad();
          }}
          className="absolute inset-0 bg-[#070B0D]/85 flex flex-col items-center justify-center gap-1.5 text-xs font-bold text-[#FF009D]"
        >
          <AlertCircle className="w-4 h-4" />
          <span>Не загрузился</span>
          <span className="inline-flex items-center gap-1 text-[#0BFF11]">
            <RefreshCw className="w-3 h-3" /> Повторить
          </span>
        </button>
      )}
    </div>
  );
}

export function CreateHubScreen({
  profile,
  subView,
  onChangeSubView,
  templates,
  savedProjects,
  linkedTask,
  onClearLinkedTask,
  onStartWizard,
  onOpenTemplateDirect,
  onOpenProject,
  onDeleteProject,
  onAddCustomTemplate,
  onDeleteCustomTemplate,
  onPublishOfficialTemplate,
  onShowToast,
  renderAiScreen,
}: {
  profile: UserProfile;
  subView: CreateSubViewId;
  onChangeSubView: (v: CreateSubViewId) => void;
  templates: CollageTemplate[];
  savedProjects: SavedProject[];
  linkedTask: SquadTask | null;
  onClearLinkedTask: () => void;
  onStartWizard: (mode: 'POST_COLLAGE' | 'VK_CAROUSEL', initialTpl?: CollageTemplate | null) => void;
  onOpenTemplateDirect: (tpl: CollageTemplate) => void;
  onOpenProject: (proj: SavedProject) => void;
  onDeleteProject: (projectId: string) => Promise<void>;
  onAddCustomTemplate: (tpl: CollageTemplate) => Promise<void> | void;
  onDeleteCustomTemplate: (tplId: string) => Promise<void> | void;
  onPublishOfficialTemplate?: (tpl: CollageTemplate) => Promise<void> | void;
  onShowToast: (msg: string) => void;
  renderAiScreen: () => React.ReactNode;
}) {
  const isStaff = profile.role === 'ADMIN' || profile.role === 'TRUSTED';

  const [tplTab, setTplTab] = useState<'OFFICIAL' | 'MINE' | 'ALL'>('ALL');
  const [showMoreTools, setShowMoreTools] = useState(false);

  // Confirm delete modals
  const [confirmDeleteProj, setConfirmDeleteProj] = useState<SavedProject | null>(null);
  const [confirmDeleteTpl, setConfirmDeleteTpl] = useState<CollageTemplate | null>(null);

  // Broken image retries
  const [failedOverlays, setFailedOverlays] = useState<Record<string, boolean>>({});
  const [retryNonces, setRetryNonces] = useState<Record<string, number>>({});

  // Quick Grid Builder modal
  const [showGridModal, setShowGridModal] = useState(false);
  const [gridName, setGridName] = useState('');
  const [gridIsCarousel, setGridIsCarousel] = useState(false);
  const [gridSlides, setGridSlides] = useState(3);
  const [gridPerSlide, setGridPerSlide] = useState(2);
  const [gridAspect, setGridAspect] = useState('PORTRAIT_4_5');
  const [gridVariant, setGridVariant] = useState<'CLASSIC_CARDS' | 'SEAMLESS_FLOW' | 'HERO_ACCENT'>(
    'CLASSIC_CARDS'
  );

  // PNG frame import state
  const pngInputRef = useRef<HTMLInputElement | null>(null);
  const [importingPng, setImportingPng] = useState(false);
  const [pendingPng, setPendingPng] = useState<PendingPngImport | null>(null);
  const [pngNameDraft, setPngNameDraft] = useState('');
  const [pngSlidesDraft, setPngSlidesDraft] = useState(1);
  const [pngHoleOrder, setPngHoleOrder] = useState<number[]>([]);
  const [swapHolePos, setSwapHolePos] = useState<number | null>(null);
  const [publishOfficialDraft, setPublishOfficialDraft] = useState(false);

  const officialTemplates = useMemo(
    () => templates.filter((t) => !t.isUserCustomTemplate),
    [templates]
  );
  const myTemplates = useMemo(
    () => templates.filter((t) => Boolean(t.isUserCustomTemplate)),
    [templates]
  );
  const filteredTemplates = useMemo(() => {
    if (tplTab === 'OFFICIAL') return officialTemplates;
    if (tplTab === 'MINE') return myTemplates;
    return templates;
  }, [tplTab, officialTemplates, myTemplates, templates]);

  const handlePngFramePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportingPng(true);
    try {
      const dataUrl = await fileToDataUrl(file, 2600);
      const { w, h, slots } = await detectAlphaHolesFromImage(dataUrl);
      const baseName = file.name.replace(/\.[^.]+$/, '') || 'Своя PNG-рамка';
      const guessedSlides = w > h * 1.45 ? Math.max(2, Math.min(5, Math.round(w / (h * 0.8)))) : 1;
      setPendingPng({
        dataUrl,
        width: w,
        height: h,
        suggestedName: baseName.slice(0, 34),
        initialSlideCount: guessedSlides,
        slots,
        publishOfficial: false,
      });
      setPngNameDraft(baseName.slice(0, 34));
      setPngSlidesDraft(guessedSlides);
      setPngHoleOrder(slots.map((_, i) => i));
      setSwapHolePos(null);
      setPublishOfficialDraft(false);
    } catch {
      onShowToast('Не удалось распознать PNG-файл');
    } finally {
      setImportingPng(false);
    }
  };

  const confirmPngImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingPng) return;
    const slides = Math.max(1, Math.min(5, pngSlidesDraft));
    const reorderedSlots = pngHoleOrder.map((origIdx, newIdx) => ({
      ...pendingPng.slots[origIdx],
      id: `hole_${newIdx + 1}`,
      label: `Кадр ${newIdx + 1}`,
    }));
    const perSlideW = slides > 1 ? Math.round(pendingPng.width / slides) : pendingPng.width;
    const asOfficial = isStaff && publishOfficialDraft;
    const newTpl: CollageTemplate = {
      id: `custom_png_${Date.now()}`,
      name: pngNameDraft.trim() || pendingPng.suggestedName,
      subtitle:
        slides > 1
          ? `PNG-карусель · ${slides} сл.`
          : `PNG-рамка · ${reorderedSlots.length} фото`,
      mode: slides > 1 ? 'VK_CAROUSEL' : 'POST_COLLAGE',
      aspectRatio: 'CUSTOM',
      slideCount: slides,
      slideWidthPx: perSlideW,
      slideHeightPx: pendingPng.height,
      backgroundColorHex: '#070B0D',
      accentColorHex: '#0BFF11',
      decorStyle: 'CLEAN_MINIMAL',
      overlayUrl: pendingPng.dataUrl,
      isOfficialTemplate: asOfficial,
      isUserCustomTemplate: !asOfficial,
      slots: reorderedSlots,
      defaultTexts: [],
    };
    setPendingPng(null);
    if (asOfficial && onPublishOfficialTemplate) {
      await onPublishOfficialTemplate(newTpl);
    } else {
      await onAddCustomTemplate(newTpl);
    }
    onOpenTemplateDirect(newTpl);
  };

  const handleCreateGrid = async (e: React.FormEvent) => {
    e.preventDefault();
    const tpl = buildGridTemplate({
      name: gridName,
      isCarousel: gridIsCarousel,
      slideCount: gridSlides,
      aspectId: gridAspect,
      slotsPerSlide: gridPerSlide,
      variant: gridVariant,
    });
    await onAddCustomTemplate(tpl);
    setShowGridModal(false);
    setGridName('');
    onOpenTemplateDirect(tpl);
  };

  if (subView === 'AI') {
    return (
      <div className="flex flex-col">
        <div className="px-4 py-2 border-b border-[#232F36] bg-[#0E1417] flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onChangeSubView('HUB')}
            className="min-h-[40px] inline-flex items-center gap-1.5 text-xs font-bold text-[#A7B5BC] hover:text-white"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Назад в «Создать»</span>
          </button>
          <span className="text-xs font-bold text-[#0BFF11]">Помощник пресс-службы</span>
        </div>
        {renderAiScreen()}
      </div>
    );
  }

  return (
    <div className="px-3 @md:px-5 @4xl:px-6 py-4 space-y-5 max-w-6xl mx-auto">
      {linkedTask && (
        <div className="rounded-xl border border-[#01A824] bg-[#0E1417] px-3.5 py-2.5 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-bold text-[#0BFF11]">Задача для выпуска</p>
            <p className="text-sm font-bold text-white truncate">{linkedTask.title}</p>
          </div>
          <button
            type="button"
            onClick={onClearLinkedTask}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-[#A7B5BC] hover:text-white shrink-0"
            aria-label="Сбросить задачу"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Subview navigation when inside TEMPLATES or PROJECTS */}
      {subView !== 'HUB' && (
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onChangeSubView('HUB')}
            className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-[#232F36] bg-[#0E1417] px-3 text-xs font-bold text-white hover:border-[#01A824]"
          >
            <ArrowLeft className="w-4 h-4 text-[#0BFF11]" />
            <span>Создать</span>
          </button>
          <h2 className="font-['Dela_Gothic_One'] text-base text-white">
            {subView === 'PROJECTS' ? 'Мои проекты' : 'Все шаблоны'}
          </h2>
          <div className="w-20" />
        </div>
      )}

      {/* HUB VIEW (Stage 05 primary path + Adaptive Tablet 2-pane Hub) */}
      {subView === 'HUB' && (
        <div className="grid grid-cols-1 @4xl:grid-cols-12 gap-4 items-start">
          <section className="@4xl:col-span-7 space-y-2.5">
            <div>
              <h2 className="font-['Dela_Gothic_One'] text-lg @md:text-xl text-white">Создать</h2>
              <p className="text-xs text-[#A7B5BC]">Выбери формат публикации или открой сохранённые макеты</p>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                data-guide="create-collage"
                onClick={() => onStartWizard('POST_COLLAGE', null)}
                className="w-full min-h-[64px] rounded-2xl border border-[#0BFF11] bg-[#0E1417] text-white px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-[#151D22] active:scale-[0.99] transition"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-[#0BFF11] text-[#070B0D] flex items-center justify-center shrink-0">
                    <ImagePlus className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-extrabold leading-tight">Коллаж</p>
                    <p className="text-xs text-[#A7B5BC]">Несколько фото в одной фирменной рамке</p>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-[#0BFF11] shrink-0" />
              </button>

              <button
                type="button"
                data-guide="create-carousel"
                onClick={() => onStartWizard('VK_CAROUSEL', null)}
                className="w-full min-h-[64px] rounded-2xl border border-[#232F36] bg-[#0E1417] text-white px-4 py-3 flex items-center justify-between gap-3 text-left hover:border-[#01A824] active:scale-[0.99] transition"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-[#151D22] border border-[#232F36] text-[#0BFF11] flex items-center justify-center shrink-0">
                    <Layers className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-extrabold leading-tight">Карусель</p>
                    <p className="text-xs text-[#A7B5BC]">Серия из 2–5 слайдов для ленты ВК</p>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-[#A7B5BC] shrink-0" />
              </button>

              <button
                type="button"
                data-guide="create-ai"
                onClick={() => onChangeSubView('AI')}
                className="w-full min-h-[64px] rounded-2xl border border-[#232F36] bg-[#0E1417] text-white px-4 py-3 flex items-center justify-between gap-3 text-left hover:border-[#01A824] active:scale-[0.99] transition"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-[#151D22] border border-[#232F36] text-[#0BFF11] flex items-center justify-center shrink-0">
                    <Sparkles className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-extrabold leading-tight">Написать пост</p>
                    <p className="text-xs text-[#A7B5BC]">Помощник пресс-службы, текст и 5 треков</p>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-[#A7B5BC] shrink-0" />
              </button>
            </div>
          </section>

          {/* Secondary column on Tablet Landscape, stacked rows on Phone/Tablet Portrait */}
          <div className="@4xl:col-span-5 space-y-3">
          <section className="grid grid-cols-1 @2xl:grid-cols-2 @4xl:grid-cols-1 gap-2.5">
            <button
              type="button"
              data-guide="create-projects"
              onClick={() => onChangeSubView('PROJECTS')}
              className="min-h-[58px] rounded-2xl border border-[#232F36] bg-[#0E1417] px-4 py-3 flex items-center justify-between gap-3 text-left hover:border-[#01A824] transition"
            >
              <div className="flex items-center gap-3 min-w-0">
                <FolderOpen className="w-5 h-5 text-[#0BFF11] shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-extrabold text-white">Мои проекты</p>
                  <p className="text-xs text-[#A7B5BC] tabular-nums">
                    {savedProjects.length > 0
                      ? `Сохранено: ${savedProjects.length}`
                      : 'Сохранённых черновиков пока нет'}
                  </p>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-[#A7B5BC] shrink-0" />
            </button>

            <button
              type="button"
              data-guide="create-all-templates"
              onClick={() => onChangeSubView('TEMPLATES')}
              className="min-h-[58px] rounded-2xl border border-[#232F36] bg-[#0E1417] px-4 py-3 flex items-center justify-between gap-3 text-left hover:border-[#01A824] transition"
            >
              <div className="flex items-center gap-3 min-w-0">
                <Grid className="w-5 h-5 text-[#0BFF11] shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-extrabold text-white">Все шаблоны</p>
                  <p className="text-xs text-[#A7B5BC] tabular-nums">
                    Рамки отряда и свои сетки ({templates.length})
                  </p>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-[#A7B5BC] shrink-0" />
            </button>
          </section>

          {/* Expandable "Ещё инструменты" (Stage 05 progressive disclosure) */}
          <section className="rounded-2xl border border-[#232F36] bg-[#0E1417] overflow-hidden">
            <button
              type="button"
              onClick={() => setShowMoreTools((v) => !v)}
              className="w-full min-h-[48px] px-4 py-3 flex items-center justify-between text-left"
            >
              <div>
                <p className="text-sm font-bold text-white">Ещё инструменты</p>
                <p className="text-xs text-[#A7B5BC]">
                  Своя сетка 1–9 фото, загрузка PNG-рамки и пустой холст
                </p>
              </div>
              {showMoreTools ? (
                <ChevronUp className="w-4 h-4 text-[#A7B5BC] shrink-0" />
              ) : (
                <ChevronDown className="w-4 h-4 text-[#A7B5BC] shrink-0" />
              )}
            </button>

            {showMoreTools && (
              <div className="border-t border-[#232F36] p-3 grid grid-cols-1 @2xl:grid-cols-3 @4xl:grid-cols-1 gap-2">
                <button
                  type="button"
                  onClick={() => setShowGridModal(true)}
                  className="min-h-[48px] rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2.5 text-left flex items-center gap-2.5 hover:border-[#01A824]"
                >
                  <Grid className="w-4 h-4 text-[#0BFF11] shrink-0" />
                  <div>
                    <p className="text-xs font-bold text-white">Конструктор сетки</p>
                    <p className="text-[11px] text-[#A7B5BC]">1–9 фото, 2–5 слайдов</p>
                  </div>
                </button>

                <button
                  type="button"
                  disabled={importingPng}
                  onClick={() => pngInputRef.current?.click()}
                  className="min-h-[48px] rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2.5 text-left flex items-center gap-2.5 hover:border-[#01A824] disabled:opacity-60"
                >
                  <ImagePlus className="w-4 h-4 text-[#0BFF11] shrink-0" />
                  <div>
                    <p className="text-xs font-bold text-white">
                      {importingPng ? 'Разбираем PNG...' : 'Загрузить PNG-рамку'}
                    </p>
                    <p className="text-[11px] text-[#A7B5BC]">
                      {isStaff ? 'Можно выдать всему отряду' : 'С прозрачными окнами'}
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const blank = buildGridTemplate({
                      name: 'Чистый лист 4:5',
                      isCarousel: false,
                      slideCount: 1,
                      aspectId: 'PORTRAIT_4_5',
                      slotsPerSlide: 1,
                      variant: 'SEAMLESS_FLOW',
                    });
                    onOpenTemplateDirect(blank);
                  }}
                  className="min-h-[48px] rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2.5 text-left flex items-center gap-2.5 hover:border-[#01A824]"
                >
                  <Plus className="w-4 h-4 text-[#0BFF11] shrink-0" />
                  <div>
                    <p className="text-xs font-bold text-white">Открыть пустой холст</p>
                    <p className="text-[11px] text-[#A7B5BC]">Сразу в полный редактор</p>
                  </div>
                </button>
              </div>
            )}
          </section>
          </div>
        </div>
      )}

      {/* PROJECTS VIEW */}
      {subView === 'PROJECTS' && (
        <section className="space-y-3">
          {savedProjects.length === 0 ? (
            <div className="rounded-2xl border border-[#232F36] bg-[#0E1417] p-8 text-center space-y-3">
              <FolderOpen className="w-8 h-8 text-[#A7B5BC] mx-auto" />
              <p className="text-sm font-bold text-white">Сохранённых проектов пока нет</p>
              <p className="text-xs text-[#A7B5BC]">
                Соберите коллаж и нажмите «Сохранить проект» в редакторе, чтобы вернуться позже.
              </p>
              <button
                type="button"
                onClick={() => onStartWizard('POST_COLLAGE', null)}
                className="min-h-[44px] rounded-xl bg-[#0BFF11] px-4 py-2 text-xs font-extrabold text-[#070B0D]"
              >
                Создать первый коллаж
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 @2xl:grid-cols-2 @4xl:grid-cols-3 gap-3">
              {savedProjects.map((proj) => {
                const thumb = Object.values(proj.slotStates || {}).find((s) => s.src)?.src;
                return (
                  <div
                    key={proj.projectId}
                    className="rounded-2xl border border-[#232F36] bg-[#0E1417] overflow-hidden flex flex-col justify-between"
                  >
                    <div className="h-32 bg-[#151D22] relative flex items-center justify-center">
                      {thumb ? (
                        <img
                          src={thumb}
                          alt={proj.projectName}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <FolderOpen className="w-8 h-8 text-[#A7B5BC]" />
                      )}
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteProj(proj)}
                        className="absolute top-2 right-2 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg bg-[#070B0D]/80 text-[#A7B5BC] hover:text-[#FF009D]"
                        aria-label="Удалить проект"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="p-3.5 space-y-2.5">
                      <div>
                        <p className="text-sm font-extrabold text-white truncate">
                          {proj.projectName}
                        </p>
                        <p className="text-xs text-[#A7B5BC] tabular-nums">
                          {new Date(proj.updatedAt).toLocaleString('ru-RU', {
                            day: '2-digit',
                            month: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                          {proj.template?.slideCount > 1
                            ? ` · Карусель ${proj.template.slideCount} сл.`
                            : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenProject(proj)}
                        className="w-full min-h-[44px] rounded-xl bg-[#151D22] border border-[#232F36] text-xs font-extrabold text-[#0BFF11] hover:border-[#01A824]"
                      >
                        Продолжить
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* ALL TEMPLATES VIEW (Stage 05: Отряда · Мои · Все) */}
      {subView === 'TEMPLATES' && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex gap-1.5">
              {[
                { id: 'ALL' as const, label: `Все (${templates.length})` },
                { id: 'OFFICIAL' as const, label: `Отряда (${officialTemplates.length})` },
                { id: 'MINE' as const, label: `Мои (${myTemplates.length})` },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTplTab(t.id)}
                  className={`min-h-[44px] rounded-xl px-3.5 text-xs font-bold border transition ${
                    tplTab === t.id
                      ? 'border-[#0BFF11] bg-[#0BFF11] text-[#070B0D]'
                      : 'border-[#232F36] bg-[#0E1417] text-[#A7B5BC] hover:text-white'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setShowGridModal(true)}
                className="min-h-[44px] rounded-xl border border-[#232F36] bg-[#0E1417] px-3 text-xs font-bold text-white hover:border-[#01A824]"
              >
                + Сетка
              </button>
              <button
                type="button"
                onClick={() => pngInputRef.current?.click()}
                className="min-h-[44px] rounded-xl border border-[#232F36] bg-[#0E1417] px-3 text-xs font-bold text-[#0BFF11] hover:border-[#01A824]"
              >
                + PNG-рамка
              </button>
            </div>
          </div>

          {filteredTemplates.length === 0 ? (
            <div className="rounded-2xl border border-[#232F36] bg-[#0E1417] p-8 text-center space-y-2">
              <Layers className="w-8 h-8 text-[#A7B5BC] mx-auto" />
              <p className="text-sm font-bold text-white">Своих шаблонов пока нет</p>
              <p className="text-xs text-[#A7B5BC]">
                Создай свою сетку 1–9 фото или загрузи PNG-рамку с прозрачными окнами.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 @2xl:grid-cols-3 @4xl:grid-cols-4 gap-3">
              {filteredTemplates.map((tpl) => (
                <div
                  key={tpl.id}
                  className="rounded-2xl border border-[#232F36] bg-[#0E1417] p-2.5 flex flex-col justify-between gap-2 hover:border-[#01A824] transition"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-1 text-[11px] font-semibold">
                      <span
                        className={tpl.isUserCustomTemplate ? 'text-[#FF009D]' : 'text-[#0BFF11]'}
                      >
                        {tpl.isUserCustomTemplate ? 'Свой' : 'Отряда'}
                      </span>
                      <div className="flex items-center gap-1">
                        {isStaff && tpl.isUserCustomTemplate && onPublishOfficialTemplate && (
                          <button
                            type="button"
                            onClick={() => onPublishOfficialTemplate(tpl)}
                            className="p-1 text-[#0BFF11] hover:text-white"
                            title="Выдать всему отряду"
                          >
                            <Share2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {tpl.isUserCustomTemplate && (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteTpl(tpl)}
                            className="p-1 text-[#A7B5BC] hover:text-[#FF009D]"
                            aria-label="Удалить шаблон"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <TemplateMiniWireframe
                      template={tpl}
                      retryNonce={retryNonces[tpl.id] || 0}
                      failed={Boolean(failedOverlays[tpl.id])}
                      onMarkFailed={() => setFailedOverlays((prev) => ({ ...prev, [tpl.id]: true }))}
                      onRetryLoad={() => {
                        setFailedOverlays((prev) => ({ ...prev, [tpl.id]: false }));
                        setRetryNonces((prev) => ({ ...prev, [tpl.id]: (prev[tpl.id] || 0) + 1 }));
                      }}
                    />

                    <div className="space-y-0.5">
                      <h3 className="text-xs font-extrabold text-white line-clamp-1">{tpl.name}</h3>
                      <p className="text-[11px] text-[#A7B5BC] line-clamp-1">{tpl.subtitle}</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => onStartWizard(tpl.mode, tpl)}
                      className="min-h-[40px] rounded-xl bg-[#0BFF11] text-[11px] font-extrabold text-[#070B0D]"
                    >
                      Из фото
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenTemplateDirect(tpl)}
                      className="min-h-[40px] rounded-xl border border-[#232F36] bg-[#151D22] text-[11px] font-bold text-white"
                    >
                      Редактор
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      <input
        ref={pngInputRef}
        type="file"
        accept="image/png"
        onChange={handlePngFramePick}
        className="hidden"
      />

      {/* Delete Project Confirmation */}
      {confirmDeleteProj && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl border border-[#232F36] bg-[#0E1417] p-5 space-y-4">
            <h3 className="text-sm font-extrabold text-white">Удалить проект?</h3>
            <p className="text-xs text-[#A7B5BC]">
              Черновик <strong className="text-white">«{confirmDeleteProj.projectName}»</strong> будет
              удалён с этого устройства без возможности восстановления.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteProj(null)}
                className="flex-1 min-h-[44px] rounded-xl border border-[#232F36] bg-[#151D22] text-xs font-bold text-white"
              >
                Отмена
              </button>
              <button
                type="button"
                onClick={async () => {
                  const id = confirmDeleteProj.projectId;
                  setConfirmDeleteProj(null);
                  await onDeleteProject(id);
                }}
                className="flex-1 min-h-[44px] rounded-xl bg-[#FF009D] text-xs font-extrabold text-white"
              >
                Удалить
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Template Confirmation */}
      {confirmDeleteTpl && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl border border-[#232F36] bg-[#0E1417] p-5 space-y-4">
            <h3 className="text-sm font-extrabold text-white">Удалить шаблон?</h3>
            <p className="text-xs text-[#A7B5BC]">
              Рамка <strong className="text-white">«{confirmDeleteTpl.name}»</strong> будет удалена из
              личного списка.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteTpl(null)}
                className="flex-1 min-h-[44px] rounded-xl border border-[#232F36] bg-[#151D22] text-xs font-bold text-white"
              >
                Отмена
              </button>
              <button
                type="button"
                onClick={async () => {
                  const id = confirmDeleteTpl.id;
                  setConfirmDeleteTpl(null);
                  await onDeleteCustomTemplate(id);
                }}
                className="flex-1 min-h-[44px] rounded-xl bg-[#FF009D] text-xs font-extrabold text-white"
              >
                Удалить
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PNG Holes Review Dialog */}
      {pendingPng && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-end @md:items-center justify-center p-0 @md:p-4">
          <form
            onSubmit={confirmPngImport}
            className="w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-t-3xl @md:rounded-2xl border border-[#232F36] bg-[#0E1417] p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-white">Проверка окон PNG</h3>
              <button
                type="button"
                onClick={() => setPendingPng(null)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg bg-[#151D22] text-[#A7B5BC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="w-full h-44 rounded-xl border border-[#232F36] bg-[#070B0D] p-2 overflow-x-auto no-scrollbar flex items-center justify-center">
              <div
                className="relative h-full shrink-0 rounded-lg overflow-hidden"
                style={{ aspectRatio: `${pendingPng.width / Math.max(1, pendingPng.height)}` }}
              >
                <img
                  src={pendingPng.dataUrl}
                  alt="PNG превью"
                  className="w-full h-full object-fill"
                />
                {pngHoleOrder.map((origIdx, pos) => {
                  const slot = pendingPng.slots[origIdx];
                  if (!slot) return null;
                  const activeSwap = swapHolePos === pos;
                  return (
                    <button
                      key={slot.id + '_' + pos}
                      type="button"
                      onClick={() => {
                        if (swapHolePos === null) setSwapHolePos(pos);
                        else if (swapHolePos === pos) setSwapHolePos(null);
                        else {
                          const next = [...pngHoleOrder];
                          const tmp = next[swapHolePos];
                          next[swapHolePos] = next[pos];
                          next[pos] = tmp;
                          setPngHoleOrder(next);
                          setSwapHolePos(null);
                        }
                      }}
                      style={{
                        left: `${(slot.x + slot.width / 2) * 100}%`,
                        top: `${(slot.y + slot.height / 2) * 100}%`,
                      }}
                      className={`-translate-x-1/2 -translate-y-1/2 absolute w-7 h-7 rounded-full text-xs font-extrabold border shadow ${
                        activeSwap
                          ? 'bg-[#FF009D] border-white text-white scale-110'
                          : 'bg-[#0BFF11] border-[#070B0D] text-[#070B0D]'
                      }`}
                    >
                      {pos + 1}
                    </button>
                  );
                })}
              </div>
            </div>

            <p className="text-xs text-[#A7B5BC]">
              Найдено окон: <strong className="text-white">{pendingPng.slots.length}</strong>. Нажмите
              на два номера подряд, чтобы поменять порядок.
            </p>

            <div>
              <label className="block text-xs font-bold text-[#A7B5BC] mb-1">Название</label>
              <input
                type="text"
                value={pngNameDraft}
                onChange={(e) => setPngNameDraft(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2 text-sm text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#A7B5BC] mb-1">
                Нарезка на слайды: <strong className="text-[#0BFF11]">{pngSlidesDraft}</strong>
              </label>
              <div className="grid grid-cols-5 gap-1.5">
                {[1, 2, 3, 4, 5].map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    onClick={() => setPngSlidesDraft(cnt)}
                    className={`min-h-[44px] rounded-lg text-xs font-bold border ${
                      pngSlidesDraft === cnt
                        ? 'border-[#0BFF11] bg-[#151D22] text-[#0BFF11]'
                        : 'border-[#232F36] bg-[#070B0D] text-[#A7B5BC]'
                    }`}
                  >
                    {cnt === 1 ? '1 пост' : `${cnt} сл.`}
                  </button>
                ))}
              </div>
            </div>

            {isStaff && (
              <label className="flex items-center justify-between gap-2 rounded-xl border border-[#232F36] bg-[#151D22] p-3 cursor-pointer">
                <div>
                  <p className="text-xs font-bold text-white">Выдать всему отряду</p>
                  <p className="text-[11px] text-[#A7B5BC]">Появится в «Шаблонах отряда»</p>
                </div>
                <input
                  type="checkbox"
                  checked={publishOfficialDraft}
                  onChange={(e) => setPublishOfficialDraft(e.target.checked)}
                  className="w-5 h-5 accent-[#0BFF11]"
                />
              </label>
            )}

            <button
              type="submit"
              className="w-full min-h-[48px] rounded-xl bg-[#0BFF11] py-3 text-sm font-extrabold text-[#070B0D]"
            >
              Сохранить и открыть шаблон
            </button>
          </form>
        </div>
      )}

      {/* Grid Builder Modal */}
      {showGridModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateGrid}
            className="w-full max-w-sm rounded-2xl border border-[#232F36] bg-[#0E1417] p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-white">Конструктор своей сетки</h3>
              <button
                type="button"
                onClick={() => setShowGridModal(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg bg-[#151D22] text-[#A7B5BC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#A7B5BC] mb-1">
                Название (необяз.)
              </label>
              <input
                type="text"
                value={gridName}
                onChange={(e) => setGridName(e.target.value)}
                placeholder="Например: Отчёт с объекта"
                className="w-full min-h-[44px] rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2 text-sm text-white outline-none focus:border-[#0BFF11]"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setGridIsCarousel(false)}
                className={`min-h-[44px] rounded-xl text-xs font-bold border ${
                  !gridIsCarousel
                    ? 'border-[#0BFF11] bg-[#151D22] text-[#0BFF11]'
                    : 'border-[#232F36] bg-[#070B0D] text-[#A7B5BC]'
                }`}
              >
                Коллаж (1 слайд)
              </button>
              <button
                type="button"
                onClick={() => setGridIsCarousel(true)}
                className={`min-h-[44px] rounded-xl text-xs font-bold border ${
                  gridIsCarousel
                    ? 'border-[#0BFF11] bg-[#151D22] text-[#0BFF11]'
                    : 'border-[#232F36] bg-[#070B0D] text-[#A7B5BC]'
                }`}
              >
                Карусель (2–5 сл.)
              </button>
            </div>

            {gridIsCarousel && (
              <div>
                <label className="block text-xs font-bold text-[#A7B5BC] mb-1">
                  Количество слайдов: <span className="text-white tabular-nums">{gridSlides}</span>
                </label>
                <input
                  type="range"
                  min={2}
                  max={5}
                  value={gridSlides}
                  onChange={(e) => setGridSlides(Number(e.target.value))}
                  className="w-full accent-[#0BFF11]"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-[#A7B5BC] mb-1">
                Фото на слайд: <span className="text-white tabular-nums">{gridPerSlide}</span>
              </label>
              <input
                type="range"
                min={1}
                max={9}
                value={gridPerSlide}
                onChange={(e) => setGridPerSlide(Number(e.target.value))}
                className="w-full accent-[#0BFF11]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#A7B5BC] mb-1">Формат</label>
              <select
                value={gridAspect}
                onChange={(e) => setGridAspect(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2 text-sm text-white outline-none"
              >
                {Object.values(ASPECT_PRESETS).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#A7B5BC] mb-1">Стиль сетки</label>
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { id: 'CLASSIC_CARDS', label: 'Карточки' },
                  { id: 'SEAMLESS_FLOW', label: 'Без швов' },
                  { id: 'HERO_ACCENT', label: 'Акцент #1' },
                ].map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setGridVariant(v.id as typeof gridVariant)}
                    className={`min-h-[44px] rounded-lg text-xs font-bold border ${
                      gridVariant === v.id
                        ? 'border-[#0BFF11] bg-[#151D22] text-white'
                        : 'border-[#232F36] bg-[#070B0D] text-[#A7B5BC]'
                    }`}
                  >
                    {v.label}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="submit"
              className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#0BFF11] py-2.5 text-sm font-extrabold text-[#070B0D]"
            >
              <Plus className="w-4 h-4" />
              <span>Создать и открыть</span>
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
