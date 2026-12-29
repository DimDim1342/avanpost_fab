import React, { useState } from 'react';
import { Check, ChevronDown, ChevronRight, ExternalLink, KeyRound, Minus, Plus } from 'lucide-react';
import gemini from '@lobehub/icons-static-svg/icons/gemini-color.svg';
import groq from '@lobehub/icons-static-svg/icons/groq.svg';
import openrouter from '@lobehub/icons-static-svg/icons/openrouter.svg';
import mistral from '@lobehub/icons-static-svg/icons/mistral-color.svg';
import openai from '@lobehub/icons-static-svg/icons/openai.svg';
import { AVANPOST_PROMPTS } from '../data/avanpostData';
import type { AiProviderId } from '../types';

type Service = Exclude<AiProviderId, 'auto'>;
const services = [
  { id: 'gemini', name: 'Google Gemini', logo: gemini, plus: 'Пост по фото и описанию', minus: 'Нужен аккаунт Google', url: 'https://aistudio.google.com/apikey' },
  { id: 'groq', name: 'Groq', logo: groq, plus: 'Быстрые черновики постов', minus: 'Есть лимит запросов', url: 'https://console.groq.com/keys' },
  { id: 'mistral', name: 'Mistral', logo: mistral, plus: 'Редактура и короткие тексты', minus: 'Для фото нужна отдельная модель', url: 'https://console.mistral.ai/api-keys' },
  { id: 'openrouter', name: 'OpenRouter', logo: openrouter, plus: 'Доступ к разным моделям', minus: 'Доступность моделей меняется', url: 'https://openrouter.ai/keys' },
] as const;

export function ChatProjects() {
  return <div className="menu-group">
    {[
      ['Посты «Авангарда»', AVANPOST_PROMPTS.CHATGPT_PROJECT_URL],
      ['Открытки на день рождения', AVANPOST_PROMPTS.BIRTHDAY_CHATGPT_CARDS_URL],
    ].map(([label, url]) => <a key={url} className="menu-row" href={url} target="_blank" rel="noopener noreferrer">
      <img className="service-logo" src={openai} alt="" />
      <span className="flex-1">{label}<small>ChatGPT · без ключа</small></span>
      <ExternalLink size={17} />
    </a>)}
  </div>;
}

export function AiConnections({ keys, server, selected, save }: {
  keys: Partial<Record<Service, string>>;
  server: Record<Service, boolean>;
  selected: AiProviderId;
  save: (provider: AiProviderId, keys: Partial<Record<Service, string>>) => void;
}) {
  const [expanded, setExpanded] = useState<Service | null>(null);
  const [draft, setDraft] = useState('');
  const [more, setMore] = useState(false);
  const ready = (id: Service) => !!keys[id] || server[id];
  const available = services.filter(s => ready(s.id));
  const card = ({ id, logo, name, plus, minus, url }: typeof services[number]) => {
    const open = expanded === id;
    const active = selected === id && ready(id);
    return <div className="menu-group" key={id}>
      <button className="menu-row" aria-expanded={open} onClick={() => {
        setExpanded(open ? null : id);
        setDraft('');
      }}>
        <img className="service-logo" src={logo} alt="" />
        <span className="flex-1">{name}
          {ready(id) && <small className="!text-[#0BFF11]">{active ? 'Выбран · ' : ''}{keys[id] ? 'Личный ключ' : 'Ключ Штаба'}</small>}
          <small><Plus size={14} color="#0BFF11" />{plus}</small>
          <small><Minus size={14} color="#FF69B8" />{minus}</small>
        </span>
        {open ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
      </button>
      {open && <div className="p-3 space-y-3 text-sm text-[#A7B5BC] border-t border-[#232F36]">
        {ready(id) && !active && <button className="action-main" onClick={() => {save(id, keys); setExpanded(null);}}>Выбрать {name}</button>}
        <p>1. Войди в сервис, нажми «Создать API-ключ» (Create API Key) и скопируй ключ.</p>
        <a className="action-alt" href={url} target="_blank" rel="noopener noreferrer">Получить ключ <ExternalLink size={16}/></a>
        <label className="block">2. Вставь {keys[id] ? 'новый ' : ''}ключ
          <input type="password" autoComplete="off" spellCheck={false} value={draft} onChange={e => setDraft(e.target.value.trim())}
            className="mt-2 block w-full rounded-xl bg-[#070B0D] border border-[#36464F] p-3 text-base text-white" placeholder="API-ключ" />
        </label>
        <p className="text-xs">Ключ хранится в этом браузере и передаётся через сервер АВАНПОСТА при запросе. Проверь тариф сервиса.</p>
        <button className="action-main" disabled={!draft} onClick={() => {
          save(id, { ...keys, [id]: draft });
          setExpanded(null);
          setDraft('');
        }}><KeyRound size={17} />{keys[id] ? 'Заменить ключ' : 'Сохранить и выбрать'}</button>
        {keys[id] && <button className="action-alt !text-[#FF81C9]" onClick={() => {
          const next = { ...keys };
          delete next[id];
          save(selected === id ? 'auto' : selected, next);
          setDraft('');
          setExpanded(null);
        }}>Удалить личный ключ</button>}
      </div>}
    </div>;
  };
  return <div className="space-y-2.5">
    {available.length > 1 && <button className="action-alt" aria-pressed={selected === 'auto'} onClick={() => save('auto', keys)}>
      {selected === 'auto' && <Check size={16}/>}Выбирать автоматически
    </button>}
    {services.filter((s,i) => i < 2 || ready(s.id)).map(card)}
    {services.slice(2).some(s => !ready(s.id)) && <>
      <button className="action-alt" aria-expanded={more} onClick={() => setMore(!more)}>Другие сервисы <ChevronDown className={more ? 'rotate-180' : ''} size={16}/></button>
      {more && services.slice(2).filter(s => !ready(s.id)).map(card)}
    </>}
  </div>;
}
