import React, { useEffect, useRef, useState } from 'react';
import { Mic, Square } from 'lucide-react';

interface Recognition {
  lang: string;
  onresult: (event: { results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }> }) => void;
  onend: () => void;
  onerror: (event: { error: string }) => void;
  start(): void;
  stop(): void;
  abort(): void;
}

type Engine = new () => Recognition;

export function VoiceInput({ onText, notify }: {
  onText: (text: string) => void;
  notify: (message: string) => void;
}) {
  const active = useRef<Recognition | null>(null);
  const [listening, setListening] = useState(false);
  const browser = window as Window & { SpeechRecognition?: Engine; webkitSpeechRecognition?: Engine };
  const Speech = browser.SpeechRecognition || browser.webkitSpeechRecognition;

  useEffect(() => {
    const cancel = () => {
      const session = active.current;
      active.current = null;
      session?.abort();
    };
    const onVisibility = () => {
      if (document.hidden) {
        cancel();
        setListening(false);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      cancel();
    };
  }, []);

  if (!Speech) return null;
  function toggle() {
    if (!Speech) return;
    try {
      if (active.current) {
        active.current.stop();
        return;
      }
      const session = new Speech();
      active.current = session;
      session.lang = 'ru-RU';
      session.onend = () => {
        if (active.current !== session) return;
        active.current = null;
        setListening(false);
      };
      session.onerror = ({ error }) => {
        if (active.current !== session) return;
        session.onend();
        if (error === 'aborted') return;
        notify(error === 'not-allowed' || error === 'service-not-allowed'
          ? 'Разреши доступ к микрофону в настройках браузера.'
          : error === 'no-speech' ? 'Не расслышал. Попробуй ещё раз.'
          : 'Голосовой ввод недоступен. Используй клавиатуру.');
      };
      session.onresult = ({ results }) => {
        if (active.current !== session) return;
        const text = Array.from(results).filter(r => r.isFinal).map(r => r[0].transcript).join(' ').trim();
        if (text) {
          session.onend();
          onText(text);
        }
      };
      session.start();
      setListening(true);
    } catch {
      active.current?.abort();
      active.current = null;
      setListening(false);
      notify('Не удалось включить микрофон. Используй клавиатуру.');
    }
  }

  return <button type="button" onClick={toggle} aria-pressed={listening}
    aria-label={listening ? 'Остановить диктовку' : 'Голосовой ввод'}
    title={listening ? 'Слушаю… Нажми, чтобы остановить' : 'Голосовой ввод'}
    className={`grid size-11 shrink-0 place-items-center rounded-full ${listening ? 'bg-[#0BFF11] text-[#070B0D]' : 'bg-[#151D22] text-[#C3D0D6]'}`}>
    {listening ? <Square size={16} fill="currentColor"/> : <Mic size={20}/>}
  </button>;
}
