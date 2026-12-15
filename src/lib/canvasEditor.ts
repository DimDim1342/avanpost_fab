import { PALETTE, SAMPLE_PHOTOS, TEXT_BACKDROPS, TEXT_FONTS } from '../data/avanpostData';
import {
  CollageTemplate,
  EditorState,
  InversionStroke,
  SavedProject,
  SlotPhotoState,
  TextOverlay,
} from '../types';

const imageCache = new Map<string, HTMLImageElement>();

export function loadImageCached(src: string): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  const existing = imageCache.get(src);
  if (existing && existing.complete && existing.naturalWidth > 0) {
    return Promise.resolve(existing);
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      imageCache.set(src, img);
      resolve(img);
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export function fileToDataUrl(file: File, maxDim = 1800): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Не удалось прочитать фото'));
    reader.onload = () => {
      const resultStr = String(reader.result);
      const img = new Image();
      img.onload = () => {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        const scale = Math.min(1, maxDim / Math.max(w, h));
        if (scale >= 0.99 && file.size < 2.2 * 1024 * 1024 && file.type !== 'image/heic') {
          resolve(resultStr);
          return;
        }
        const cw = Math.max(1, Math.round(w * scale));
        const ch = Math.max(1, Math.round(h * scale));
        const canvas = document.createElement('canvas');
        canvas.width = cw;
        canvas.height = ch;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(resultStr);
          return;
        }
        ctx.drawImage(img, 0, 0, cw, ch);
        const isPng = file.type === 'image/png';
        resolve(canvas.toDataURL(isPng ? 'image/png' : 'image/jpeg', 0.92));
      };
      img.onerror = () => resolve(resultStr);
      img.src = resultStr;
    };
    reader.readAsDataURL(file);
  });
}

export function createInitialEditorState(
  template: CollageTemplate,
  savedProject: SavedProject | null = null,
  autoFillDemo = true,
  linkedTaskId: string | null = null
): EditorState {
  if (savedProject) {
    return {
      projectId: savedProject.projectId,
      projectName: savedProject.projectName || template.name,
      template: JSON.parse(JSON.stringify(savedProject.template || template)),
      slotStates: JSON.parse(JSON.stringify(savedProject.slotStates || {})),
      textOverlays: JSON.parse(JSON.stringify(savedProject.textOverlays || [])),
      inversionStrokes: JSON.parse(JSON.stringify(savedProject.inversionStrokes || [])),
      customOverlayUrl: savedProject.customOverlayUrl || null,
      customBackgroundHex: savedProject.customBackgroundHex || null,
      badgeTitleOverride: savedProject.badgeTitleOverride || null,
      postCaptionText: savedProject.postCaptionText || '',
      linkedTaskId: savedProject.linkedTaskId ?? linkedTaskId,
      showGuides: true,
      showSafeZones: false,
      selectedSlotId: template.slots?.[0]?.id || null,
      selectedTextId: null,
      activeSlideIndex: 0,
      canvasZoom: 1,
      activeToolTab: 'PHOTOS',
      isDrawingInversion: false,
      inversionColor: '#FFFFFF',
      inversionWidthFrac: 0.016,
      inversionToolType: 'FREEHAND',
      swapSourceSlotId: null,
      hasUserEdits: false,
    };
  }

  const slotStates: Record<string, SlotPhotoState> = {};
  (template.slots || []).forEach((slot, idx) => {
    slotStates[slot.id] = {
      slotId: slot.id,
      src: autoFillDemo ? SAMPLE_PHOTOS[idx % SAMPLE_PHOTOS.length] : null,
      scale: 1,
      offsetX: 0,
      offsetY: 0,
      rotationDegrees: 0,
      brightness: 0,
      contrast: 1,
      saturation: 1,
      tonePreset: 'NONE',
    };
  });

  return {
    projectId: `proj_${Date.now()}`,
    projectName: template.name,
    template: JSON.parse(JSON.stringify(template)),
    slotStates,
    textOverlays: JSON.parse(JSON.stringify(template.defaultTexts || [])),
    inversionStrokes: JSON.parse(JSON.stringify(template.savedInversionStrokes || [])),
    customOverlayUrl: null,
    customBackgroundHex: null,
    badgeTitleOverride: null,
    postCaptionText: '',
    linkedTaskId,
    showGuides: true,
    showSafeZones: false,
    selectedSlotId: template.slots?.[0]?.id || null,
    selectedTextId: null,
    activeSlideIndex: 0,
    canvasZoom: 1,
    activeToolTab: 'PHOTOS',
    isDrawingInversion: false,
    inversionColor: '#FFFFFF',
    inversionWidthFrac: 0.016,
    inversionToolType: 'FREEHAND',
    swapSourceSlotId: null,
    hasUserEdits: false,
  };
}

function drawRoundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  if (rad <= 0) {
    ctx.rect(x, y, w, h);
    return;
  }
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawDecor(
  ctx: CanvasRenderingContext2D,
  editorState: EditorState,
  totalW: number,
  totalH: number,
  scaleFromDp: number
) {
  const tpl = editorState.template;
  const style = tpl.decorStyle || 'CLEAN_MINIMAL';
  if (style === 'CLEAN_MINIMAL') return;

  const title = editorState.badgeTitleOverride || tpl.badgeTitle || 'ССО «АВАНГАРД»';
  const subtitle = tpl.badgeSubtitle || 'ПГУАС • ПЕНЗА';
  ctx.save();

  if (style === 'BOTTOM_STRIPE') {
    const stripeH = 52 * scaleFromDp;
    ctx.fillStyle = '#070B0D';
    ctx.fillRect(0, totalH - stripeH, totalW, stripeH);
    ctx.fillStyle = PALETTE.neonGreen;
    ctx.fillRect(0, totalH - stripeH, totalW, 4 * scaleFromDp);
    ctx.fillStyle = PALETTE.neonGreen;
    ctx.font = `700 ${Math.round(14 * scaleFromDp)}px "Dela Gothic One", sans-serif`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(title, 18 * scaleFromDp, totalH - stripeH / 2 + 2 * scaleFromDp);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 ${Math.round(11 * scaleFromDp)}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'right';
    ctx.fillText(subtitle, totalW - 18 * scaleFromDp, totalH - stripeH / 2 + 2 * scaleFromDp);
  } else if (style === 'AVANGARD_RIBBON') {
    const padX = 18 * scaleFromDp;
    ctx.fillStyle = PALETTE.neonGreen;
    ctx.font = `700 ${Math.round(17 * scaleFromDp)}px "Dela Gothic One", sans-serif`;
    ctx.textAlign = 'left';
    ctx.fillText(title, padX, 42 * scaleFromDp);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 ${Math.round(10.5 * scaleFromDp)}px "JetBrains Mono", monospace`;
    ctx.fillText(subtitle, padX, 60 * scaleFromDp);
    ctx.fillStyle = PALETTE.neonGreen;
    ctx.fillRect(padX, totalH - 28 * scaleFromDp, totalW - padX * 2, 5 * scaleFromDp);
  } else if (style === 'AVANGARD_BADGE') {
    const pad = 14 * scaleFromDp;
    const bw = 172 * scaleFromDp;
    const bh = 34 * scaleFromDp;
    drawRoundRectPath(ctx, pad, pad, bw, bh, 10 * scaleFromDp);
    ctx.fillStyle = 'rgba(7,11,13,0.9)';
    ctx.fill();
    ctx.lineWidth = 1.5 * scaleFromDp;
    ctx.strokeStyle = PALETTE.neonGreen;
    ctx.stroke();
    ctx.fillStyle = PALETTE.neonGreen;
    ctx.font = `700 ${Math.round(11 * scaleFromDp)}px "Dela Gothic One", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, pad + bw / 2, pad + bh / 2);
  }
  ctx.restore();
}

function drawInversionStrokes(
  ctx: CanvasRenderingContext2D,
  strokes: InversionStroke[],
  totalW: number,
  totalH: number
) {
  if (!strokes || !strokes.length) return;
  const minDim = Math.min(totalW, totalH);
  ctx.save();
  ctx.globalCompositeOperation = 'difference';
  for (const stroke of strokes) {
    if (!stroke.points || stroke.points.length < 2) continue;
    const strokeW = Math.max(4, (stroke.strokeWidthFrac || 0.016) * minDim);
    ctx.strokeStyle = stroke.colorHex || '#FFFFFF';
    ctx.fillStyle = stroke.colorHex || '#FFFFFF';
    ctx.lineWidth = strokeW;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const pts = stroke.points;
    if (stroke.toolType === 'RECTANGLE') {
      const p0 = pts[0];
      const p1 = pts[pts.length - 1];
      const x = Math.min(p0.x, p1.x) * totalW;
      const y = Math.min(p0.y, p1.y) * totalH;
      const w = Math.abs(p1.x - p0.x) * totalW;
      const h = Math.abs(p1.y - p0.y) * totalH;
      ctx.fillRect(x, y, w, h);
    } else if (stroke.toolType === 'OVAL') {
      const p0 = pts[0];
      const p1 = pts[pts.length - 1];
      const cx = ((p0.x + p1.x) / 2) * totalW;
      const cy = ((p0.y + p1.y) / 2) * totalH;
      const rx = Math.max(4, (Math.abs(p1.x - p0.x) * totalW) / 2);
      const ry = Math.max(4, (Math.abs(p1.y - p0.y) * totalH) / 2);
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.moveTo(pts[0].x * totalW, pts[0].y * totalH);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i].x * totalW, pts[i].y * totalH);
      }
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawTextOverlay(
  ctx: CanvasRenderingContext2D,
  overlay: TextOverlay,
  totalW: number,
  totalH: number,
  scaleFromDp: number,
  isSelected: boolean
) {
  const fontObj = TEXT_FONTS.find((f) => f.id === overlay.fontOption) || TEXT_FONTS[0];
  const fontPx = Math.round((overlay.fontSizeSp || 20) * scaleFromDp);
  const weight = overlay.isBold ? 700 : 500;

  ctx.save();
  ctx.font = `${weight} ${fontPx}px "${fontObj.family}", sans-serif`;
  const lines = String(overlay.text || '').split('\n');
  const lineH = fontPx * 1.22;
  let maxW = 0;
  for (const line of lines) {
    maxW = Math.max(maxW, ctx.measureText(line).width);
  }
  const totalTxtH = lines.length * lineH;
  const cx = overlay.xFraction * totalW;
  const cy = overlay.yFraction * totalH;

  ctx.translate(cx, cy);
  if (overlay.rotationDegrees) {
    ctx.rotate((overlay.rotationDegrees * Math.PI) / 180);
  }

  const backdrop = TEXT_BACKDROPS.find((b) => b.id === overlay.backdropStyle);
  const padX = 14 * scaleFromDp;
  const padY = 8 * scaleFromDp;
  if (backdrop && backdrop.bg) {
    drawRoundRectPath(ctx, -maxW / 2 - padX, -totalTxtH / 2 - padY, maxW + padX * 2, totalTxtH + padY * 2, 12 * scaleFromDp);
    ctx.fillStyle = backdrop.bg;
    ctx.fill();
  } else if (overlay.backdropStyle === 'OUTLINE_SHADOW') {
    ctx.shadowColor = 'rgba(0,0,0,0.9)';
    ctx.shadowBlur = 8 * scaleFromDp;
    ctx.shadowOffsetY = 2 * scaleFromDp;
  }

  ctx.fillStyle = overlay.colorHex || '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  lines.forEach((line, idx) => {
    const ly = -totalTxtH / 2 + lineH * (idx + 0.5);
    ctx.fillText(line, 0, ly);
  });

  if (isSelected) {
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = PALETTE.neonPink;
    ctx.lineWidth = 2 * scaleFromDp;
    ctx.setLineDash([6 * scaleFromDp, 4 * scaleFromDp]);
    drawRoundRectPath(
      ctx,
      -maxW / 2 - padX - 4 * scaleFromDp,
      -totalTxtH / 2 - padY - 4 * scaleFromDp,
      maxW + (padX + 4 * scaleFromDp) * 2,
      totalTxtH + (padY + 4 * scaleFromDp) * 2,
      14 * scaleFromDp
    );
    ctx.stroke();
  }
  ctx.restore();
}

export async function renderCollageToCanvas(
  canvas: HTMLCanvasElement,
  editorState: EditorState,
  options: { isExport?: boolean; slideIndex?: number | null } = {}
): Promise<void> {
  const { isExport = false, slideIndex = null } = options;
  const tpl = editorState.template;
  const slideW = tpl.slideWidthPx || 1080;
  const slideH = tpl.slideHeightPx || 1350;
  const slideCount = Math.max(1, tpl.slideCount || 1);
  const totalW = slideW * slideCount;
  const totalH = slideH;

  let outW = slideIndex !== null ? slideW : totalW;
  let outH = totalH;
  let drawScale = 1;
  if (!isExport) {
    const previewMax = 1400;
    drawScale = Math.min(1, previewMax / Math.max(outW, outH));
    outW = Math.max(240, Math.round(outW * drawScale));
    outH = Math.max(240, Math.round(outH * drawScale));
  }

  if (canvas.width !== outW || canvas.height !== outH) {
    canvas.width = outW;
    canvas.height = outH;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.clearRect(0, 0, outW, outH);
  ctx.save();
  ctx.scale(drawScale, drawScale);
  if (slideIndex !== null) {
    ctx.translate(-(slideIndex * slideW), 0);
  }

  ctx.fillStyle = editorState.customBackgroundHex || tpl.backgroundColorHex || '#070B0D';
  ctx.fillRect(0, 0, totalW, totalH);
  const scaleFromDp = slideW / 360;

  const slotEntries = Object.values(editorState.slotStates || {});
  const srcList = new Set(slotEntries.map((s) => s.src).filter(Boolean) as string[]);
  if (tpl.overlayUrl) srcList.add(tpl.overlayUrl);
  if (editorState.customOverlayUrl) srcList.add(editorState.customOverlayUrl);
  await Promise.all([...srcList].map((s) => loadImageCached(s)));

  for (const slot of tpl.slots || []) {
    const st = editorState.slotStates[slot.id];
    const x = slot.x * totalW;
    const y = slot.y * totalH;
    const w = slot.width * totalW;
    const h = slot.height * totalH;
    const r = (slot.cornerRadiusDp || 0) * scaleFromDp;

    ctx.save();
    drawRoundRectPath(ctx, x, y, w, h, r);
    ctx.clip();
    ctx.fillStyle = '#151D22';
    ctx.fillRect(x, y, w, h);

    const img = st?.src ? imageCache.get(st.src) : null;
    if (img) {
      const iw = img.naturalWidth || img.width;
      const ih = img.naturalHeight || img.height;
      const rot = (((st.rotationDegrees || 0) % 360) + 360) % 360;
      const rw = rot === 90 || rot === 270 ? ih : iw;
      const rh = rot === 90 || rot === 270 ? iw : ih;
      const baseScale = Math.max(w / rw, h / rh);
      const totalScale = baseScale * (st.scale || 1);
      const cx = x + w / 2 + (st.offsetX || 0) * w;
      const cy = y + h / 2 + (st.offsetY || 0) * h;

      ctx.save();
      const bright = Math.round((1 + (st.brightness || 0)) * 100);
      const contr = Math.round((st.contrast ?? 1) * 100);
      const sat = Math.round((st.saturation ?? 1) * 100);
      if (bright !== 100 || contr !== 100 || sat !== 100) {
        ctx.filter = `brightness(${bright}%) contrast(${contr}%) saturate(${sat}%)`;
      }
      ctx.translate(cx, cy);
      if (rot) ctx.rotate((rot * Math.PI) / 180);
      ctx.scale(totalScale, totalScale);
      ctx.drawImage(img, -iw / 2, -ih / 2);
      ctx.restore();
    } else if (!isExport) {
      ctx.fillStyle = '#A7B5BC';
      ctx.font = `700 ${Math.round(13 * scaleFromDp)}px "Inter", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(slot.label || 'Фото', x + w / 2, y + h / 2);
    }
    ctx.restore();

    if (slot.borderWidthDp && slot.borderWidthDp > 0) {
      ctx.save();
      drawRoundRectPath(ctx, x, y, w, h, r);
      ctx.lineWidth = slot.borderWidthDp * scaleFromDp;
      ctx.strokeStyle = slot.borderColorHex || '#FFFFFF';
      ctx.stroke();
      ctx.restore();
    }
  }

  if (tpl.overlayUrl && imageCache.get(tpl.overlayUrl)) {
    ctx.drawImage(imageCache.get(tpl.overlayUrl)!, 0, 0, totalW, totalH);
  }
  drawDecor(ctx, editorState, totalW, totalH, scaleFromDp);
  if (editorState.customOverlayUrl && imageCache.get(editorState.customOverlayUrl)) {
    ctx.drawImage(imageCache.get(editorState.customOverlayUrl)!, 0, 0, totalW, totalH);
  }

  drawInversionStrokes(ctx, editorState.inversionStrokes, totalW, totalH);

  for (const txt of editorState.textOverlays || []) {
    const selected = !isExport && txt.id === editorState.selectedTextId;
    drawTextOverlay(ctx, txt, totalW, totalH, scaleFromDp, selected);
  }

  if (!isExport) {
    if (editorState.showGuides && slideCount > 1) {
      ctx.save();
      ctx.strokeStyle = 'rgba(11, 255, 17, 0.75)';
      ctx.lineWidth = 2.5 * scaleFromDp;
      ctx.setLineDash([10 * scaleFromDp, 8 * scaleFromDp]);
      for (let i = 1; i < slideCount; i++) {
        const gx = i * slideW;
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, totalH);
        ctx.stroke();
      }
      ctx.restore();
    }
    if (editorState.showSafeZones) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 0, 157, 0.7)';
      ctx.lineWidth = 2 * scaleFromDp;
      ctx.strokeRect(totalW * 0.05, totalH * 0.08, totalW * 0.9, totalH * 0.84);
      ctx.restore();
    }
    if (editorState.selectedSlotId) {
      const selSlot = (tpl.slots || []).find((s) => s.id === editorState.selectedSlotId);
      if (selSlot) {
        ctx.save();
        drawRoundRectPath(
          ctx,
          selSlot.x * totalW,
          selSlot.y * totalH,
          selSlot.width * totalW,
          selSlot.height * totalH,
          (selSlot.cornerRadiusDp || 0) * scaleFromDp
        );
        ctx.lineWidth = 3.5 * scaleFromDp;
        ctx.strokeStyle = editorState.swapSourceSlotId === selSlot.id ? PALETTE.neonPink : PALETTE.neonGreen;
        ctx.stroke();
        ctx.restore();
      }
    }
  }
  ctx.restore();
}

export async function exportSlidesOffscreen(
  editorState: EditorState,
  format: 'JPEG_PHOTO' | 'PNG_FILE' = 'JPEG_PHOTO'
): Promise<Array<{ blob: Blob | null; dataUrl: string; fileName: string; mime: string }>> {
  const tpl = editorState.template;
  const slideCount = Math.max(1, tpl.slideCount || 1);
  const mime = format === 'PNG_FILE' ? 'image/png' : 'image/jpeg';
  const ext = format === 'PNG_FILE' ? 'png' : 'jpg';
  const results = [];

  for (let i = 0; i < slideCount; i++) {
    const offscreen = document.createElement('canvas');
    await renderCollageToCanvas(offscreen, editorState, { isExport: true, slideIndex: i });
    const blob = await new Promise<Blob | null>((resolve) =>
      offscreen.toBlob((b) => resolve(b), mime, format === 'PNG_FILE' ? 1 : 0.95)
    );
    const dataUrl = offscreen.toDataURL(mime, format === 'PNG_FILE' ? 1 : 0.95);
    const fileName =
      slideCount > 1
        ? `Avanpost_Carousel_${Date.now()}_${i + 1}_of_${slideCount}.${ext}`
        : `Avanpost_Post_${Date.now()}.${ext}`;
    results.push({ blob, dataUrl, fileName, mime });
  }
  return results;
}
