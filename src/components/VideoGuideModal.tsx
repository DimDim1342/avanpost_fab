import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Copy, ExternalLink, X } from 'lucide-react';
import { chapters, checklist, guideGroups } from '../data/videoGuideData';

const embedUrl = 'https://vk.ru/video_ext.php?oid=-198305188&id=456239021&hash=1cfe3b018f99d64d&hd=3&js_api=1';
const checklistKey = 'avanpost_guide_checklist_v1';
const control = 'inline-flex min-h-11 items-center justify-center gap-1 rounded-xl px-2 text-xs font-bold hover:bg-white/10 disabled:opacity-40';
const panel = 'rounded-2xl border border-[#232F36] bg-[#0E1417] p-4';

interface Player {
  seek(seconds: number): void;
  play(): void;
  getState(): string;
  on(event: 'timeupdate', callback: (data: { time: number }) => void): void;
  destroy(): void;
}

type VkApi = { VideoPlayer: (frame: HTMLIFrameElement) => Player };
let apiPromise: Promise<VkApi> | undefined;

function loadApi() {
  const vk = () => (window as Window & { VK?: VkApi }).VK;
  function load(host: string) {
    return new Promise<VkApi>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = `https://${host}/js/api/videoplayer.js`;
      script.onload = () => {
        const api = vk();
        if (api?.VideoPlayer) resolve(api);
        else reject();
      };
      script.onerror = reject;
      document.head.appendChild(script);
    });
  }

  const api = vk();
  if (api?.VideoPlayer) return Promise.resolve(api);
  return apiPromise ??= load('vk.ru').catch(() => load('vk.com')).catch(error => {
    apiPromise = undefined;
    throw error;
  });
}

function BeginnerChecklist() {
  const [checked, setChecked] = useState<string[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(checklistKey) || '[]');
      return checklist.filter(item => Array.isArray(saved) && saved.includes(item.id)).map(item => item.id);
    } catch {
      return [];
    }
  });
  const [saveFailed, setSaveFailed] = useState(false);

  function save(next: string[]) {
    setChecked(next);
    try {
      localStorage.setItem(checklistKey, JSON.stringify(next));
      setSaveFailed(false);
    } catch {
      setSaveFailed(true);
    }
  }

  return (
    <section className={panel}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-bold">Чек-лист новичка · {checked.length}/{checklist.length}</h3>
        <button className={control} disabled={!checked.length} onClick={() => save([])}>Сбросить</button>
      </div>
      {saveFailed && <p role="alert">Не удалось сохранить отметки на устройстве.</p>}
      <div className="grid gap-x-6 md:grid-cols-2">
        {checklist.map(({ id, label, hint }) => (
          <label key={id} className="flex cursor-pointer gap-3 border-t border-[#232F36] py-3 text-sm">
            <input type="checkbox" className="mt-1 size-5 shrink-0 accent-[#22C55E]" checked={checked.includes(id)}
              onChange={event => save(event.target.checked ? [...checked, id] : checked.filter(key => key !== id))} />
            <span>{label}<small className="mt-1 block text-[#A7B5BC] tabular-nums">{hint}</small></span>
          </label>
        ))}
      </div>
    </section>
  );
}

export function VideoGuideModal({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLIFrameElement>(null);
  const player = useRef<Player | null>(null);
  const [src, setSrc] = useState(embedUrl);
  const [index, setIndex] = useState(0);
  const [group, setGroup] = useState<typeof guideGroups[number]['id']>('all');
  const [copyStatus, setCopyStatus] = useState('');
  const active = chapters[index];

  useEffect(() => {
    const modal = dialog.current!;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    modal.showModal();
    return () => {
      modal.close();
      document.body.style.overflow = overflow;
    };
  }, []);

  useEffect(() => {
    const frame = video.current!;
    let disposed = false;
    function bind() {
      player.current?.destroy();
      player.current = null;
      loadApi().then(api => {
        if (disposed || player.current) return;
        player.current = api.VideoPlayer(frame);
        player.current.on('timeupdate', ({ time }) => {
          const next = chapters.findIndex(chapter => chapter.timeSec > time);
          setIndex(next === -1 ? chapters.length - 1 : Math.max(0, next - 1));
        });
      }).catch(() => {
        // При недоступном API переходы работают через URL плеера.
      });
    }
    bind();
    frame.addEventListener('load', bind);
    return () => {
      disposed = true;
      frame.removeEventListener('load', bind);
      player.current?.destroy();
      player.current = null;
    };
  }, []);

  function jump(next: number) {
    const { timeSec } = chapters[next];
    setIndex(next);
    const api = player.current;
    try {
      if (api && !['uninited', 'error'].includes(api.getState())) {
        api.seek(timeSec);
        api.play();
        return;
      }
    } catch {
      // Перезапустим плеер с нужного таймкода.
    }
    api?.destroy();
    player.current = null;
    setSrc(`${embedUrl}&t=${timeSec}&autoplay=1`);
  }

  async function copyTimes() {
    try {
      await navigator.clipboard.writeText(chapters.map(c => `${c.timeLabel} — ${c.title}`).join('\n'));
      setCopyStatus('Скопировано');
    } catch {
      setCopyStatus('Не удалось скопировать');
    }
  }

  return (
    <dialog ref={dialog} aria-labelledby="video-title" onCancel={onClose}
      className="m-auto h-dvh max-h-dvh w-full max-w-5xl overflow-y-auto overscroll-contain bg-[#070B0D] font-[Inter] text-white backdrop:bg-black/80 sm:h-[92dvh] sm:rounded-3xl">
      <header className="sticky top-0 z-10 flex items-center justify-between border-b border-[#232F36] bg-[#0E1417] px-4 py-2">
        <h2 id="video-title" className="font-bold">Видеогайд · <span className="tabular-nums">08:52</span></h2>
        <button className={control} onClick={onClose}><X size={16} />Закрыть</button>
      </header>
      <div className="space-y-4 p-3 sm:p-5">
        <div className="grid items-start gap-4 lg:grid-cols-[3fr_2fr]">
          <div className="min-w-0">
            <iframe ref={video} src={src} title="Как работать в «АВАНПОСТ»"
              className="aspect-video w-full rounded-2xl bg-black"
              allow="autoplay; encrypted-media; fullscreen; picture-in-picture; screen-wake-lock;" allowFullScreen />
            <div className="my-2 flex items-center justify-between">
              <button className={control} disabled={index === 0} onClick={() => jump(index - 1)}>
                <ChevronLeft size={16} />Пред. глава
              </button>
              <button className={control} disabled={index === chapters.length - 1} onClick={() => jump(index + 1)}>
                След. глава<ChevronRight size={16} />
              </button>
            </div>
            <article className={panel}>
              <p className="text-xs font-bold text-[#22C55E] tabular-nums">Глава {active.number} · {active.timeLabel}</p>
              <h3 className="mt-1 text-lg font-extrabold">{active.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-[#A7B5BC]">{active.summary}</p>
              <ul className="mt-3 list-disc space-y-2 pl-5 text-sm marker:text-[#22C55E]">
                {active.points.map(point => <li key={point}>{point}</li>)}
              </ul>
              {active.rule && <p className="mt-4 rounded-xl bg-[#22C55E]/15 p-3 text-sm text-green-200">
                <strong>Важно: </strong>{active.rule}
              </p>}
            </article>
          </div>
          <section className={panel}>
            <div className="flex items-center justify-between">
              <h3 className="font-bold">Таймкоды</h3>
              <button className={control} onClick={copyTimes}><Copy size={15} />Копировать</button>
            </div>
            <p role="status" className="text-xs text-[#A7B5BC]">{copyStatus}</p>
            <div className="my-2 flex flex-wrap gap-1">
              {guideGroups.map(({ id, label }) => (
                <button key={id} aria-pressed={group === id} onClick={() => setGroup(id)}
                  className="min-h-10 rounded-xl bg-[#151D22] px-2.5 text-xs font-bold aria-pressed:bg-[#22C55E] aria-pressed:text-black">
                  {label}
                </button>
              ))}
            </div>
            <div className="lg:max-h-[62dvh] lg:overflow-y-auto">
              {chapters.map((chapter, i) => (group === 'all' || group === chapter.group) && (
                <button key={chapter.id} aria-current={index === i ? 'true' : undefined}
                  className="flex min-h-11 w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left text-sm hover:bg-white/5 aria-current:bg-[#22C55E]/15 aria-current:text-[#22C55E]"
                  onClick={() => {
                    jump(i);
                    video.current?.scrollIntoView({ block: 'center' });
                  }}>
                  <span className="font-bold tabular-nums text-[#22C55E]">{chapter.timeLabel}</span>
                  {chapter.title}
                </button>
              ))}
            </div>
          </section>
        </div>
        <BeginnerChecklist />
        <a href="https://vkvideo.ru/video-198305188_456239021" target="_blank" rel="noopener noreferrer"
          className={control + ' w-full text-[#22C55E]'}>Открыть в ВК<ExternalLink size={16} /></a>
      </div>
    </dialog>
  );
}
