import React, { useState } from 'react';
import { Share2, X } from 'lucide-react';
import { exportSlidesOffscreen } from '../lib/canvasEditor';
import type { EditorState } from '../types';

type Slides = Awaited<ReturnType<typeof exportSlidesOffscreen>>;

export function useCollageExport(onError: (message: string) => void) {
  const [slides, setSlides] = useState<Slides>([]);
  const [busy, setBusy] = useState(false);

  async function download(state: EditorState, format: 'JPEG_PHOTO' | 'PNG_FILE') {
    if (busy) return;
    setBusy(true);
    try {
      const rendered = await exportSlidesOffscreen(state, format);
      if (!rendered.length || rendered.some(s => !s.blob?.size)) throw new Error();
      const link = document.createElement('a');
      if (rendered.length === 1) {
        link.href = URL.createObjectURL(rendered[0].blob!);
        link.download = rendered[0].fileName;
      } else {
        const { zipSync } = await import('fflate');
        const entries: Record<string, Uint8Array> = {};
        for (const [i, slide] of rendered.entries()) {
          entries['Avanpost_' + String(i + 1).padStart(2, '0') + (slide.mime === 'image/png' ? '.png' : '.jpg')] =
            new Uint8Array(await slide.blob!.arrayBuffer());
        }
        const zip = zipSync(entries, { level: 0 });
        link.href = URL.createObjectURL(new Blob([zip], { type: 'application/zip' }));
        link.download = 'Avanpost_' + Date.now() + '.zip';
      }
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
      setSlides(rendered);
    } catch {
      onError('Не удалось подготовить файл. Попробуй уменьшить размер фото и повтори экспорт.');
    } finally {
      setBusy(false);
    }
  }
  return { slides, busy, download, close: () => setSlides([]) };
}

export function ExportResult({ slides, caption, close, children }: {
  slides: Slides; caption?: string; close: () => void; children?: React.ReactNode;
}) {
  const [error, setError] = useState(false);
  const files = slides.map(s => new File([s.blob!], s.fileName, { type: s.mime }));
  const supported = !!navigator.share && !!navigator.canShare?.({ files });
  async function share() {
    try {
      await navigator.share({ files, ...(caption?.trim() ? { text: caption } : {}) });
      close();
    } catch (e) {
      if (!(e instanceof Error && e.name === 'AbortError')) setError(true);
    }
  }
  return <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-black/80">
    <div role="dialog" aria-modal="true" aria-label="Результат экспорта" className="sheet-panel space-y-3 pb-safe">
      <div className="flex items-center justify-between gap-2">
        <h2 className="screen-title">{supported ? 'Хочешь поделиться?' : 'Скачивание началось'}</h2>
        <button className="icon-action" aria-label="Закрыть" onClick={close}><X size={19}/></button>
      </div>
      <div className="flex flex-wrap gap-2">{slides.map(slide => <img key={slide.fileName} className="rounded-lg max-h-24 max-w-full object-contain" src={slide.dataUrl} alt=""/>)}</div>
      <p className="text-sm text-[#A7B5BC]">{slides.length > 1 ? 'Слайды скачиваются одним ZIP-архивом.' : 'Фото скачивается на устройство.'}
        {(!supported || error) && ' Чтобы отправить файл, открой «Загрузки» и выбери «Поделиться».'}</p>
      {supported && <button className="action-main" onClick={share}><Share2 size={18}/>{files.length > 1 ? 'Поделиться слайдами' : 'Поделиться'}</button>}
      {children}
      <button className="action-alt" onClick={close}>Готово</button>
    </div>
  </div>;
}
