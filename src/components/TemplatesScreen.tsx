import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  FolderOpen,
  Grid,
  ImagePlus,
  Layers,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { ASPECT_PRESETS, buildGridTemplate } from '../data/avanpostData';
import { fileToDataUrl } from '../lib/canvasEditor';
import { CollageSlot, CollageTemplate, SavedProject, TemplateFilterId } from '../types';

const FILTER_TABS: Array<{ id: TemplateFilterId; label: string }> = [
  { id: 'ALL', label: 'Все' },
  { id: 'MINE', label: 'Мои' },
  { id: 'COLLAGES', label: 'Коллажи' },
  { id: 'CAROUSEL', label: 'Карусель' },
  { id: 'PROJECTS', label: 'Проекты' },
];

interface PendingPngImport {
  dataUrl: string;
  width: number;
  height: number;
  suggestedName: string;
  initialSlideCount: number;
  slots: CollageSlot[];
}

function detectAlphaHolesFromImage(dataUrl: string): Promise<{ w: number; h: number; slots: CollageSlot[] }> {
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
        resolve({ w: nw, h: nh, slots: [{ id: 'slot_1', label: 'Кадр 1', x: 0, y: 0, width: 1, height: 1 }] });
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
      resolve({ w: 1080, h: 1350, slots: [{ id: 'slot_1', label: 'Кадр 1', x: 0, y: 0, width: 1, height: 1 }] });
    img.src = dataUrl;
  });
}

function TemplateMiniWireframe({ template }: { template: CollageTemplate }) {
  const slideCount = Math.max(1, template.slideCount || 1);
  const totalW = (template.slideWidthPx || 1080) * slideCount;
  const totalH = template.slideHeightPx || 1350;
  const aspectRatio = totalW / Math.max(1, totalH);
  const isWideCarousel = slideCount > 1 || aspectRatio > 1.45;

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
        {template.overlayUrl && (
          <img
            src={template.overlayUrl}
            alt={template.name}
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
                <span className="absolute bottom-1 right-1 rounded bg-[#070B0D]/80 px-1 text-[9px] font-mono font-bold text-[#0BFF11]">
                  {idx + 1}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function TemplatesScreen({
  templates,
  savedProjects,
  activeFilter,
  onChangeFilter,
  onOpenTemplate,
  onOpenProject,
  onDeleteProject,
  onAddCustomTemplate,
  onDeleteCustomTemplate,
  onPublishTemplate,
  publishingId,
  linkedTaskTitle,
  onClearLinkedTask,
}: {
  templates: CollageTemplate[];
  savedProjects: SavedProject[];
  activeFilter: TemplateFilterId;
  onChangeFilter: (f: TemplateFilterId) => void;
  onOpenTemplate: (tpl: CollageTemplate) => void;
  onOpenProject: (proj: SavedProject) => void;
  onDeleteProject: (projectId: string) => void;
  onAddCustomTemplate: (tpl: CollageTemplate) => void;
  onDeleteCustomTemplate: (tplId: string) => void;
  onPublishTemplate?: (tpl: CollageTemplate) => void;
  publishingId: string | null;
  linkedTaskTitle?: string;
  onClearLinkedTask?: () => void;
}) {
  const [showCreateChoiceModal, setShowCreateChoiceModal] = useState(false);
  const [showGridModal, setShowGridModal] = useState(false);
  const [gridName, setGridName] = useState('');
  const [gridIsCarousel, setGridIsCarousel] = useState(false);
  const [gridSlides, setGridSlides] = useState(3);
  const [gridPerSlide, setGridPerSlide] = useState(2);
  const [gridAspect, setGridAspect] = useState('PORTRAIT_4_5');
  const [gridVariant, setGridVariant] = useState<'CLASSIC_CARDS' | 'SEAMLESS_FLOW' | 'HERO_ACCENT'>('CLASSIC_CARDS');

  const pngInputRef = useRef<HTMLInputElement | null>(null);
  const [importingPng, setImportingPng] = useState(false);
  const [pendingPng, setPendingPng] = useState<PendingPngImport | null>(null);
  const [pngNameDraft, setPngNameDraft] = useState('');
  const [pngSlidesDraft, setPngSlidesDraft] = useState(1);
  const [pngHoleOrder, setPngHoleOrder] = useState<number[]>([]);
  const [swapHolePos, setSwapHolePos] = useState<number | null>(null);

  const filteredTemplates = useMemo(() => {
    if (activeFilter === 'PROJECTS') return [];
    return templates.filter((t) => {
      if (activeFilter === 'MINE') return Boolean(t.isUserCustomTemplate);
      if (activeFilter === 'COLLAGES') return t.mode === 'POST_COLLAGE';
      if (activeFilter === 'CAROUSEL') return t.mode === 'VK_CAROUSEL' || t.slideCount > 1;
      return true;
    });
  }, [templates, activeFilter]);

  const handlePngFramePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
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
      });
      setPngNameDraft(baseName.slice(0, 34));
      setPngSlidesDraft(guessedSlides);
      setPngHoleOrder(slots.map((_, i) => i));
      setSwapHolePos(null);
    } finally {
      setImportingPng(false);
      e.target.value = '';
    }
  };

  const confirmPngImport = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingPng) return;
    const slides = Math.max(1, Math.min(5, pngSlidesDraft));
    const reorderedSlots = pngHoleOrder.map((origIdx, newIdx) => ({
      ...pendingPng.slots[origIdx],
      id: `hole_${newIdx + 1}`,
      label: `Кадр ${newIdx + 1}`,
    }));
    const perSlideW = slides > 1 ? Math.round(pendingPng.width / slides) : pendingPng.width;
    const newTpl: CollageTemplate = {
      id: `custom_png_${Date.now()}`,
      name: pngNameDraft.trim() || pendingPng.suggestedName,
      subtitle: slides > 1 ? `PNG-карусель • ${slides} сл.` : `PNG-рамка • ${reorderedSlots.length} фото`,
      mode: slides > 1 ? 'VK_CAROUSEL' : 'POST_COLLAGE',
      aspectRatio: 'CUSTOM',
      slideCount: slides,
      slideWidthPx: perSlideW,
      slideHeightPx: pendingPng.height,
      backgroundColorHex: '#070B0D',
      accentColorHex: '#0BFF11',
      decorStyle: 'CLEAN_MINIMAL',
      overlayUrl: pendingPng.dataUrl,
      isOfficialTemplate: false,
      isUserCustomTemplate: true,
      slots: reorderedSlots,
      defaultTexts: [],
    };
    setPendingPng(null);
    onAddCustomTemplate(newTpl);
    onOpenTemplate(newTpl);
  };

  const handleCreateGrid = (e: React.FormEvent) => {
    e.preventDefault();
    const tpl = buildGridTemplate({
      name: gridName,
      isCarousel: gridIsCarousel,
      slideCount: gridSlides,
      aspectId: gridAspect,
      slotsPerSlide: gridPerSlide,
      variant: gridVariant,
    });
    onAddCustomTemplate(tpl);
    setShowGridModal(false);
    setGridName('');
    onOpenTemplate(tpl);
  };

  return (
    <div className="px-3 py-3 space-y-3.5">
      {linkedTaskTitle && (
        <div className="rounded-xl border border-[#01A824] bg-[#0E1417] px-3 py-2.5 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-[#0BFF11]">Выбранная задача для коллажа</p>
            <p className="text-xs font-semibold text-white truncate">{linkedTaskTitle}</p>
          </div>
          {onClearLinkedTask && (
            <button
              type="button"
              onClick={onClearLinkedTask}
              className="p-1.5 rounded-lg bg-[#151D22] text-[#A7B5BC] hover:text-white"
              aria-label="Сбросить задачу"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      )}

      {/* Quick Saved Projects Strip ("Мои проекты") as on original Home Screen */}
      {savedProjects.length > 0 && activeFilter !== 'PROJECTS' && (
        <div className="space-y-2">
          <div className="flex items-center justify-between px-0.5">
            <h2 className="font-['Dela_Gothic_One'] text-xs text-white tracking-wide">
              Мои проекты ({savedProjects.length})
            </h2>
            <button
              type="button"
              onClick={() => onChangeFilter('PROJECTS')}
              className="text-[11px] font-bold text-[#0BFF11]"
            >
              Все проекты →
            </button>
          </div>
          <div className="flex gap-2 overflow-x-auto no-scrollbar pb-0.5">
            {savedProjects.slice(0, 8).map((proj) => (
              <div
                key={proj.projectId}
                className="shrink-0 w-52 rounded-xl border border-[#232F36] bg-[#0E1417] px-3 py-2.5 flex items-center justify-between gap-2 hover:border-[#01A824] transition"
              >
                <button
                  type="button"
                  onClick={() => onOpenProject(proj)}
                  className="min-w-0 flex-1 text-left"
                >
                  <p className="text-xs font-extrabold text-white truncate">{proj.projectName}</p>
                  <p className="text-[10px] font-mono text-[#A7B5BC] mt-0.5">
                    {new Date(proj.updatedAt).toLocaleString('ru-RU', {
                      day: '2-digit',
                      month: '2-digit',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteProject(proj.projectId)}
                  className="p-1.5 rounded-lg bg-[#151D22] text-[#A7B5BC] hover:text-[#FF009D]"
                  aria-label="Удалить проект"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Hero Create Banner Card (like original Home Screen) */}
      <button
        type="button"
        disabled={importingPng}
        onClick={() => setShowCreateChoiceModal(true)}
        className="w-full text-left rounded-2xl border border-[#01A824] bg-[#0E1417] px-3.5 py-3 flex items-center gap-3 hover:border-[#0BFF11] active:scale-[0.99] transition"
      >
        <div className="w-10 h-10 rounded-xl bg-[#0BFF11] text-[#070B0D] flex items-center justify-center shrink-0">
          <Plus className="w-5 h-5 stroke-[2.5]" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-['Dela_Gothic_One'] text-sm text-white leading-tight">
            {importingPng ? 'Разбираем окна PNG...' : 'Создать новый шаблон'}
          </p>
          <p className="text-[11px] text-[#A7B5BC] mt-0.5">
            Коллаж или карусель • Своя сетка 1–9 фото или PNG-рамка с окнами
          </p>
        </div>
      </button>

      <input
        ref={pngInputRef}
        type="file"
        accept="image/png"
        onChange={handlePngFramePick}
        className="hidden"
      />

      {/* Horizontal filter pills - never clipped */}
      <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
        {FILTER_TABS.map((tab) => {
          const active = activeFilter === tab.id;
          const count =
            tab.id === 'PROJECTS'
              ? savedProjects.length
              : tab.id === 'MINE'
              ? templates.filter((t) => t.isUserCustomTemplate).length
              : null;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeFilter(tab.id)}
              className={`shrink-0 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                active
                  ? 'bg-[#0BFF11] text-[#070B0D]'
                  : 'border border-[#232F36] bg-[#0E1417] text-[#A7B5BC] hover:text-white'
              }`}
            >
              {tab.label}
              {count !== null && count > 0 ? ` (${count})` : ''}
            </button>
          );
        })}
      </div>

      {activeFilter === 'PROJECTS' ? (
        savedProjects.length === 0 ? (
          <div className="rounded-2xl border border-[#232F36] bg-[#0E1417] p-8 text-center space-y-2">
            <FolderOpen className="w-8 h-8 text-[#A7B5BC] mx-auto" />
            <p className="text-sm font-bold text-white">Сохранённых проектов пока нет</p>
            <p className="text-xs text-[#A7B5BC]">
              Откройте любой шаблон и нажмите «Сохранить», чтобы вернуться к черновику позже.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {savedProjects.map((proj) => (
              <div
                key={proj.projectId}
                className="rounded-2xl border border-[#232F36] bg-[#0E1417] p-3 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-extrabold text-white truncate">{proj.projectName}</p>
                    <p className="text-[11px] text-[#A7B5BC]">
                      {new Date(proj.updatedAt).toLocaleString('ru-RU', {
                        day: '2-digit',
                        month: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteProject(proj.projectId)}
                    className="p-1.5 rounded-lg bg-[#151D22] text-[#A7B5BC] hover:text-[#FF009D]"
                    aria-label="Удалить проект"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenProject(proj)}
                  className="w-full rounded-xl bg-[#151D22] border border-[#232F36] py-2 text-xs font-bold text-[#0BFF11] hover:border-[#01A824]"
                >
                  Продолжить редактирование
                </button>
              </div>
            ))}
          </div>
        )
      ) : filteredTemplates.length === 0 ? (
        <div className="rounded-2xl border border-[#232F36] bg-[#0E1417] p-8 text-center space-y-2">
          <Layers className="w-8 h-8 text-[#A7B5BC] mx-auto" />
          <p className="text-sm font-bold text-white">В этом разделе пока пусто</p>
          <p className="text-xs text-[#A7B5BC]">
            Нажмите «Создать новый шаблон» выше, чтобы собрать сетку или загрузить PNG-рамку.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          {filteredTemplates.map((tpl) => {
            const sourceLabel = tpl.isOfficialTemplate ? 'Официальный' : tpl.isUserCustomTemplate ? 'Свой' : 'Базовый';
            const slotsCount = tpl.slots?.length || 1;
            const bottomMeta =
              tpl.slideCount > 1 ? `${slotsCount} фото • ${tpl.slideCount} сл.` : `${slotsCount} фото`;
            return (
              <div
                key={tpl.id}
                className="rounded-2xl border border-[#232F36] bg-[#0E1417] p-2.5 flex flex-col justify-between gap-2 hover:border-[#01A824] transition"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                        tpl.isUserCustomTemplate && !tpl.isOfficialTemplate
                          ? 'bg-[#151D22] text-[#FF009D] border border-[#232F36]'
                          : 'bg-[#151D22] text-[#0BFF11] border border-[#232F36]'
                      }`}
                    >
                      {sourceLabel}
                    </span>
                    {tpl.isUserCustomTemplate && (
                      <button
                        type="button"
                        disabled={publishingId === tpl.id}
                        onClick={() => onDeleteCustomTemplate(tpl.id)}
                        className="p-1 rounded-md text-[#A7B5BC] hover:text-[#FF009D]"
                        aria-label="Удалить свой шаблон"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <TemplateMiniWireframe template={tpl} />

                  <button
                    type="button"
                    onClick={() => onOpenTemplate(tpl)}
                    className="w-full text-left group space-y-1"
                  >
                    <h3 className="text-xs font-extrabold text-white line-clamp-1 group-hover:text-[#0BFF11]">
                      {tpl.name}
                    </h3>
                    <p className="text-[10.5px] text-[#A7B5BC] line-clamp-1">{tpl.subtitle}</p>
                    <div className="flex items-center justify-between pt-0.5">
                      <span className="text-[11px] font-mono font-bold text-[#0BFF11]">{bottomMeta}</span>
                      <ArrowRight className="w-3.5 h-3.5 text-[#0BFF11] group-hover:translate-x-0.5 transition" />
                    </div>
                  </button>
                  {tpl.isUserCustomTemplate && !tpl.isOfficialTemplate && onPublishTemplate && (
                    <button
                      type="button"
                      disabled={publishingId !== null}
                      onClick={() => onPublishTemplate(tpl)}
                      className="w-full min-h-10 rounded-lg border border-[#01A824] bg-[#151D22] px-2 py-2 text-xs font-bold text-[#0BFF11] disabled:opacity-50"
                    >
                      {publishingId === tpl.id ? 'Публикуем…' : 'Сделать официальным'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Template Choice Modal */}
      {showCreateChoiceModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl border border-[#232F36] bg-[#0E1417] p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-white">Новый шаблон</h3>
              <button
                type="button"
                onClick={() => setShowCreateChoiceModal(false)}
                className="p-1.5 rounded-lg bg-[#151D22] text-[#A7B5BC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                setShowCreateChoiceModal(false);
                setShowGridModal(true);
              }}
              className="w-full flex items-center gap-3 rounded-xl bg-[#0BFF11] p-3.5 text-left text-[#070B0D]"
            >
              <Grid className="w-5 h-5 shrink-0" />
              <div>
                <p className="text-xs font-extrabold">Быстрая сетка 1–9 фото</p>
                <p className="text-[11px] opacity-85">Коллаж или бесшовная карусель 2–5 слайдов</p>
              </div>
            </button>
            <button
              type="button"
              onClick={() => {
                setShowCreateChoiceModal(false);
                pngInputRef.current?.click();
              }}
              className="w-full flex items-center gap-3 rounded-xl border border-[#232F36] bg-[#151D22] p-3.5 text-left text-white hover:border-[#01A824]"
            >
              <ImagePlus className="w-5 h-5 text-[#0BFF11] shrink-0" />
              <div>
                <p className="text-xs font-extrabold">Импорт PNG-рамки с окнами</p>
                <p className="text-[11px] text-[#A7B5BC]">
                  Прозрачные дырки под фото распознаются автоматически
                </p>
              </div>
            </button>
          </div>
        </div>
      )}

      {/* PNG Holes Review Dialog ("Проверка окон PNG") */}
      {pendingPng && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <form
            onSubmit={confirmPngImport}
            className="w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-[#232F36] bg-[#0E1417] p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-white">Проверка окон PNG</h3>
              <button
                type="button"
                onClick={() => setPendingPng(null)}
                className="p-1.5 rounded-lg bg-[#151D22] text-[#A7B5BC]"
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
                        if (swapHolePos === null) {
                          setSwapHolePos(pos);
                        } else if (swapHolePos === pos) {
                          setSwapHolePos(null);
                        } else {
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
                      className={`-translate-x-1/2 -translate-y-1/2 absolute w-6 h-6 rounded-full text-[11px] font-extrabold border shadow ${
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

            <p className="text-[11px] text-[#A7B5BC]">
              Найдено окон: <strong className="text-white">{pendingPng.slots.length}</strong>. Нажмите на два номера подряд, чтобы поменять порядок кадров.
            </p>

            <div>
              <label className="block text-xs font-bold text-[#A7B5BC] mb-1">Название шаблона</label>
              <input
                type="text"
                value={pngNameDraft}
                onChange={(e) => setPngNameDraft(e.target.value)}
                className="w-full rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2 text-sm text-white"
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
                    className={`rounded-lg py-2 text-xs font-bold border ${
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

            <button
              type="submit"
              className="w-full rounded-xl bg-[#0BFF11] py-3 text-sm font-extrabold text-[#070B0D]"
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
                className="p-1.5 rounded-lg bg-[#151D22] text-[#A7B5BC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#A7B5BC] mb-1">Название (необяз.)</label>
              <input
                type="text"
                value={gridName}
                onChange={(e) => setGridName(e.target.value)}
                placeholder="Например: Отчёт с объекта"
                className="w-full rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2 text-sm text-white outline-none focus:border-[#0BFF11]"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setGridIsCarousel(false)}
                className={`rounded-xl py-2 text-xs font-bold border ${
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
                className={`rounded-xl py-2 text-xs font-bold border ${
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
                  Количество слайдов: <span className="text-white">{gridSlides}</span>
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
                Фото на слайд: <span className="text-white">{gridPerSlide}</span>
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
                className="w-full rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2 text-sm text-white outline-none"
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
                    className={`rounded-lg py-2 text-[11px] font-bold border ${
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
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#0BFF11] py-2.5 text-sm font-extrabold text-[#070B0D]"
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
