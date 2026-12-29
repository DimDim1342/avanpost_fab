import React, { useEffect, useRef, useState } from 'react';
import { Mic, Square } from 'lucide-react';

interface Recognition {
  lang: string;
  continuous?: boolean;
  interimResults?: boolean;
  onresult: (event: { results: ArrayLike<{ 0: { transcript: string }; isFinal?: boolean }> }) => void;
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
  const transcriptRef = useRef('');
  const manualStopRef = useRef(false);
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

  function finish(sendText: boolean) {
    active.current = null;
    setListening(false);
    const text = transcriptRef.current.trim();
    if (sendText && text) onText(text);
    transcriptRef.current = '';
  }

  function startSession() {
    if (!Speech) return;
    const session = new Speech();
    active.current = session;
    session.lang = 'ru-RU';
    session.continuous = true;
    session.interimResults = true;

    session.onresult = ({ results }) => {
      if (active.current !== session) return;
      const parts: string[] = [];
      for (let i = 0; i < results.length; i += 1) {
        const phrase = results[i]?.[0]?.transcript;
        if (phrase) parts.push(phrase);
      }
      const text = parts.join(' ').replace(/\s+/g, ' ').trim();
      if (text) transcriptRef.current = text;
    };

    session.onerror = ({ error }) => {
      if (active.current !== session) return;
      if (error === 'aborted' || error === 'no-speech') return;
      manualStopRef.current = true;
      notify(error === 'not-allowed' || error === 'service-not-allowed'
        ? 'Разреши доступ к микрофону в настройках браузера.'
        : 'Голосовой ввод недоступен. Используй клавиатуру.');
    };

    session.onend = () => {
      if (active.current !== session) return;
      if (manualStopRef.current) {
        finish(true);
        return;
      }
      // Браузер сам завершил сессию (тишина/лимит) — продолжаем слушать,
      // пока пользователь не нажмёт кнопку ещё раз.
      try {
        startSession();
      } catch {
        finish(true);
        notify('Голосовой ввод остановлен. Нажми кнопку ещё раз.');
      }
    };

    session.start();
  }

  function toggle() {
    if (!Speech) return;
    try {
      if (active.current) {
        manualStopRef.current = true;
        active.current.stop();
        return;
      }
      manualStopRef.current = false;
      transcriptRef.current = '';
      startSession();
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
