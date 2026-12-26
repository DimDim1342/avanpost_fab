import React, { useState } from 'react';
import {
  BarChart2,
  BookOpen,
  Check,
  Copy,
  ExternalLink,
  Lightbulb,
  PlayCircle,
  Plus,
  RefreshCw,
  Settings2,
  StickyNote,
  ThumbsUp,
  Trash2,
  X,
} from 'lucide-react';
import { AVANPOST_PROMPTS } from '../data/avanpostData';
import { VideoGuideModal } from './VideoGuideModal';
import { safeExternalUrl } from '../lib/safeUrl';
import {
  IdeaItem,
  MaterialsSubTabId,
  PersonalNote,
  PressGuide,
  SquadPoll,
  UserProfile,
} from '../types';

export function MaterialsScreen({
  profile,
  subTab,
  onChangeSubTab,
  guides,
  ideas,
  polls,
  notes,
  onToggleGuideRead,
  onToggleGuideLike,
  onSaveGuide,
  onDeleteGuide,
  onAddIdea,
  onConvertIdeaToTask,
  onDeleteIdea,
  onCreatePoll,
  onVotePoll,
  onDeletePoll,
  onAddNote,
  onDeleteNote,
  onOpenAccessModal,
  syncingCloud,
  onRefreshCloud,
  onShowToast,
}: {
  profile: UserProfile;
  subTab: MaterialsSubTabId;
  onChangeSubTab: (t: MaterialsSubTabId) => void;
  guides: PressGuide[];
  ideas: IdeaItem[];
  polls: SquadPoll[];
  notes: PersonalNote[];
  onToggleGuideRead: (guideId: string) => void;
  onToggleGuideLike: (guideId: string) => void;
  onSaveGuide: (guide: PressGuide) => void;
  onDeleteGuide: (guideId: string) => void;
  onAddIdea: (text: string) => void;
  onConvertIdeaToTask: (idea: IdeaItem) => void;
  onDeleteIdea: (ideaId: string) => void;
  onCreatePoll: (question: string, options: string[]) => void;
  onVotePoll: (pollId: string, optionId: string) => void;
  onDeletePoll: (pollId: string) => void;
  onAddNote: (title: string, body: string, url?: string) => void;
  onDeleteNote: (noteId: string) => void;
  onOpenAccessModal: () => void;
  syncingCloud: boolean;
  onRefreshCloud: () => void;
  onShowToast: (msg: string) => void;
}) {
  const isPrivileged = profile.role === 'ADMIN' || profile.role === 'TRUSTED';

  // Guide modal
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [showVideoGuide, setShowVideoGuide] = useState(false);
  const [guideTitle, setGuideTitle] = useState('');
  const [guideCategory, setGuideCategory] = useState('Пресс-служба');
  const [guideBody, setGuideBody] = useState('');
  const [guideVideo, setGuideVideo] = useState('');

  // Idea input
  const [ideaText, setIdeaText] = useState('');

  // Poll modal
  const [showPollModal, setShowPollModal] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOpts, setPollOpts] = useState(['Да, берём!', 'Нужно доработать', 'Пропустить']);

  // Note modal
  const [showNoteModal, setShowNoteModal] = useState(false);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteBody, setNoteBody] = useState('');
  const [noteUrl, setNoteUrl] = useState('');

  const handleSaveNewGuide = (e: React.FormEvent) => {
    e.preventDefault();
    if (!guideTitle.trim() || !guideBody.trim()) return;
    onSaveGuide({
      id: `guide_${Date.now()}`,
      title: guideTitle.trim(),
      category: guideCategory.trim() || 'Пресс-служба',
      body: guideBody.trim(),
      videoUrl: guideVideo.trim() || undefined,
      author: profile.nickname || 'Пресс-центр',
      readByNicknames: [],
      likedByNicknames: [],
      updatedAtMs: Date.now(),
    });
    setGuideTitle('');
    setGuideBody('');
    setGuideVideo('');
    setShowGuideModal(false);
    onShowToast('Гайд опубликован');
  };

  return (
    <div className="px-3 py-3 space-y-3">
      {/* Sub-tabs + Access & Bridge shortcut */}
      <div className="flex items-center gap-2">
        <div className="flex-1 grid grid-cols-3 gap-1.5">
          {[
            { id: 'GUIDES' as const, label: 'Гайды' },
            { id: 'RESOURCES' as const, label: 'Ресурсы' },
            { id: 'NOTES' as const, label: 'Заметки' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeSubTab(tab.id)}
              className={`rounded-xl py-2 text-xs font-bold transition ${
                subTab === tab.id
                  ? 'bg-[#0BFF11] text-[#070B0D]'
                  : 'border border-[#232F36] bg-[#0E1417] text-[#A7B5BC] hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={onRefreshCloud}
          disabled={syncingCloud}
          className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl border border-[#232F36] bg-[#0E1417] text-xs font-bold text-[#0BFF11] shrink-0 disabled:opacity-50"
          title="Обновить гайды, опросы и идеи с сервера"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${syncingCloud ? 'animate-spin' : ''}`} />
          <span className="hidden sm:inline">Обновить</span>
        </button>

        <button
          type="button"
          onClick={onOpenAccessModal}
          className="p-2 rounded-xl border border-[#232F36] bg-[#0E1417] text-[#0BFF11] shrink-0"
          title="Доступ и связь"
        >
          <Settings2 className="w-4 h-4" />
        </button>
      </div>

      {/* Access banner shortcut */}
      <button
        type="button"
        onClick={onOpenAccessModal}
        className="w-full flex items-center justify-between rounded-2xl border border-[#232F36] bg-[#0E1417] px-3.5 py-2.5 hover:border-[#01A824] transition"
      >
        <div className="text-left">
          <p className="text-xs font-extrabold text-white">Доступ, сервер и установка PWA</p>
          <p className="text-[11px] text-[#A7B5BC]">
            {profile.gasUrl ? 'Сервер Google Apps Script подключён' : 'Подключение облака отряда и настройка уведомлений'}
          </p>
        </div>
        <Settings2 className="w-4 h-4 text-[#0BFF11] shrink-0" />
      </button>

      {/* GUIDES SUBTAB */}
      {subTab === 'GUIDES' && (
        <div className="space-y-3">
          <button
            type="button"
            onClick={() => setShowVideoGuide(true)}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#22C55E] px-3 py-3.5 text-sm font-extrabold text-[#070B0D] hover:brightness-110"
          >
            <PlayCircle className="size-5 shrink-0" />
            Смотреть видеогайд (08:52 · таймкоды)
          </button>
          {showVideoGuide && <VideoGuideModal onClose={() => setShowVideoGuide(false)} />}
          {isPrivileged && (
            <button
              type="button"
              onClick={() => setShowGuideModal(true)}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0BFF11] py-2.5 text-xs font-extrabold text-[#070B0D]"
            >
              <Plus className="w-4 h-4" />
              <span>Добавить гайд для бойцов</span>
            </button>
          )}

          {guides.map((g) => {
            const isRead = g.readByNicknames.includes(profile.nickname);
            const isLiked = g.likedByNicknames.includes(profile.nickname);
            return (
              <div
                key={g.id}
                className="rounded-2xl border border-[#232F36] bg-[#0E1417] p-4 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-bold text-[#0BFF11] uppercase tracking-wider">
                      {g.category}
                    </span>
                    <h3 className="text-sm font-extrabold text-white mt-0.5">{g.title}</h3>
                  </div>
                  {isPrivileged && (
                    <button
                      type="button"
                      onClick={() => onDeleteGuide(g.id)}
                      className="p-1.5 rounded-lg text-[#A7B5BC] hover:text-[#FF009D]"
                      aria-label="Удалить гайд"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <p className="text-xs text-[#A7B5BC] whitespace-pre-wrap leading-relaxed">
                  {g.body}
                </p>

                {safeExternalUrl(g.videoUrl) && (
                  <a
                    href={safeExternalUrl(g.videoUrl)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#232F36] bg-[#151D22] px-2.5 py-1.5 text-xs font-bold text-[#0BFF11]"
                  >
                    <span>Видео-инструкция</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}

                <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#232F36]">
                  <button
                    type="button"
                    onClick={() => onToggleGuideRead(g.id)}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold border transition ${
                      isRead
                        ? 'border-[#01A824] bg-[#151D22] text-[#0BFF11]'
                        : 'border-[#232F36] bg-[#070B0D] text-[#A7B5BC]'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{isRead ? 'Изучено ✓' : 'Отметить изученным'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onToggleGuideLike(g.id)}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold border transition ${
                      isLiked
                        ? 'border-[#0BFF11] bg-[#151D22] text-[#0BFF11]'
                        : 'border-[#232F36] bg-[#070B0D] text-[#A7B5BC]'
                    }`}
                  >
                    <ThumbsUp className="w-3.5 h-3.5" />
                    <span>Полезно ({g.likedByNicknames.length})</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* RESOURCES + IDEAS + POLLS SUBTAB */}
      {subTab === 'RESOURCES' && (
        <div className="space-y-4">
          {/* Official links */}
          <div className="rounded-2xl border border-[#232F36] bg-[#0E1417] p-4 space-y-2.5">
            <div className="flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-[#0BFF11]" />
              <h3 className="text-sm font-extrabold text-white">Площадки ССО «Авангард»</h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {[
                { label: 'Группа ВК «Авангард»', url: AVANPOST_PROMPTS.VK_COMMUNITY_URL },
                { label: 'Фотосток-чат ВК', url: AVANPOST_PROMPTS.VK_PHOTOSTOCK_CHAT_URL },
                { label: 'Пресс-секретарь ВК', url: AVANPOST_PROMPTS.VK_PRESS_SECRETARY_URL },
                { label: 'Плейлист отряда ВК', url: AVANPOST_PROMPTS.VK_SONGBOOK_PLAYLIST_URL },
              ].map((link) => {
                const safeUrl = safeExternalUrl(link.url);
                if (!safeUrl) return null;
                return (
                  <a
                    key={link.label}
                    href={safeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2.5 text-xs font-bold text-white hover:border-[#01A824]"
                  >
                    <span>{link.label}</span>
                    <ExternalLink className="w-3.5 h-3.5 text-[#0BFF11]" />
                  </a>
                );
              })}
            </div>

            <button
              type="button"
              onClick={async () => {
                await navigator.clipboard.writeText(AVANPOST_PROMPTS.BIRTHDAY_IMAGE_PROMPT);
                onShowToast('Промт для открыток ко ДР скопирован');
              }}
              className="w-full flex items-center justify-between rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2.5 text-xs font-bold text-[#0BFF11]"
            >
              <span>Скопировать промт для фото-открытки ДР</span>
              <Copy className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Polls */}
          <div className="rounded-2xl border border-[#232F36] bg-[#0E1417] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BarChart2 className="w-4 h-4 text-[#0BFF11]" />
                <h3 className="text-sm font-extrabold text-white">Опросы отряда</h3>
              </div>
              {isPrivileged && (
                <button
                  type="button"
                  onClick={() => setShowPollModal(true)}
                  className="rounded-lg bg-[#0BFF11] px-2.5 py-1 text-[11px] font-extrabold text-[#070B0D]"
                >
                  + Опрос
                </button>
              )}
            </div>

            {polls.length === 0 ? (
              <p className="text-xs text-[#A7B5BC]">Активных голосований пока нет.</p>
            ) : (
              <div className="space-y-3">
                {polls.map((poll) => {
                  const totalVotes = poll.options.reduce((sum, o) => sum + o.votesBy.length, 0);
                  return (
                    <div key={poll.id} className="rounded-xl border border-[#232F36] bg-[#151D22] p-3 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-extrabold text-white">{poll.question}</p>
                        {isPrivileged && (
                          <button
                            type="button"
                            onClick={() => onDeletePoll(poll.id)}
                            className="text-[#A7B5BC] hover:text-[#FF009D]"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      <div className="space-y-1.5">
                        {poll.options.map((opt) => {
                          const voted = opt.votesBy.includes(profile.nickname);
                          const pct = totalVotes ? Math.round((opt.votesBy.length / totalVotes) * 100) : 0;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => onVotePoll(poll.id, opt.id)}
                              className={`w-full relative overflow-hidden rounded-lg border px-3 py-2 text-left text-xs flex items-center justify-between ${
                                voted ? 'border-[#0BFF11] text-white font-bold' : 'border-[#232F36] text-[#A7B5BC]'
                              }`}
                            >
                              <span
                                className="absolute inset-y-0 left-0 bg-[#01A824]/25 pointer-events-none"
                                style={{ width: `${pct}%` }}
                              />
                              <span className="relative z-10">{opt.text}</span>
                              <span className="relative z-10 font-mono text-[11px] text-[#0BFF11]">
                                {opt.votesBy.length} ({pct}%)
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Idea Bank */}
          <div className="rounded-2xl border border-[#232F36] bg-[#0E1417] p-4 space-y-3">
            <div className="flex items-center gap-2">
              <Lightbulb className="w-4 h-4 text-[#0BFF11]" />
              <h3 className="text-sm font-extrabold text-white">Копилка идей постов</h3>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={ideaText}
                onChange={(e) => setIdeaText(e.target.value)}
                placeholder="Предложить тему, мем или рубрику..."
                className="flex-1 rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2 text-xs text-white outline-none focus:border-[#0BFF11]"
              />
              <button
                type="button"
                onClick={() => {
                  if (!ideaText.trim()) return;
                  onAddIdea(ideaText.trim());
                  setIdeaText('');
                  onShowToast('Идея добавлена в копилку');
                }}
                className="rounded-xl bg-[#0BFF11] px-3 py-2 text-xs font-extrabold text-[#070B0D]"
              >
                Добавить
              </button>
            </div>

            {ideas.length === 0 ? (
              <p className="text-xs text-[#A7B5BC]">Пока нет предложенных идей — станьте первым!</p>
            ) : (
              <div className="space-y-2">
                {ideas.map((idea) => (
                  <div
                    key={idea.id}
                    className="rounded-xl border border-[#232F36] bg-[#151D22] p-3 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs text-white leading-relaxed">{idea.text}</p>
                      {(isPrivileged || idea.author === profile.nickname) && (
                        <button
                          type="button"
                          onClick={() => onDeleteIdea(idea.id)}
                          className="text-[#A7B5BC] hover:text-[#FF009D]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-[#A7B5BC]">Предложил: {idea.author}</span>
                      {idea.convertedTaskId ? (
                        <span className="text-[11px] font-bold text-[#0BFF11]">В задачах ✓</span>
                      ) : (
                        isPrivileged && (
                          <button
                            type="button"
                            onClick={() => onConvertIdeaToTask(idea)}
                            className="rounded-lg bg-[#0BFF11] px-2.5 py-1 text-[11px] font-extrabold text-[#070B0D]"
                          >
                            В задачу →
                          </button>
                        )
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* NOTES SUBTAB */}
      {subTab === 'NOTES' && (
        <div className="space-y-3">
          <button
            type="button"
            onClick={() => setShowNoteModal(true)}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0BFF11] py-2.5 text-xs font-extrabold text-[#070B0D]"
          >
            <Plus className="w-4 h-4" />
            <span>Новая личная заметка</span>
          </button>

          {notes.length === 0 ? (
            <div className="rounded-2xl border border-[#232F36] bg-[#0E1417] p-8 text-center space-y-2">
              <StickyNote className="w-8 h-8 text-[#A7B5BC] mx-auto" />
              <p className="text-sm font-bold text-white">Заметок пока нет</p>
              <p className="text-xs text-[#A7B5BC]">
                Храните здесь ссылки на альбомы, черновики тезисов и списки бойцов — работает офлайн.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {notes.map((n) => (
                <div
                  key={n.id}
                  className="rounded-2xl border border-[#232F36] bg-[#0E1417] p-3.5 space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="text-sm font-extrabold text-white">{n.title}</h4>
                    <button
                      type="button"
                      onClick={() => onDeleteNote(n.id)}
                      className="text-[#A7B5BC] hover:text-[#FF009D]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {n.body && <p className="text-xs text-[#A7B5BC] whitespace-pre-wrap">{n.body}</p>}
                  {safeExternalUrl(n.url) && (
                    <a
                      href={safeExternalUrl(n.url)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-bold text-[#0BFF11]"
                    >
                      <span>{n.url}</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* New Guide Modal */}
      {showGuideModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveNewGuide}
            className="w-full max-w-sm rounded-2xl border border-[#232F36] bg-[#0E1417] p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-white">Новый гайд</h3>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="p-1.5 rounded-lg bg-[#151D22] text-[#A7B5BC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              value={guideTitle}
              onChange={(e) => setGuideTitle(e.target.value)}
              placeholder="Заголовок гайда *"
              className="w-full rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2 text-sm text-white"
            />
            <input
              type="text"
              value={guideCategory}
              onChange={(e) => setGuideCategory(e.target.value)}
              placeholder="Раздел (например: Дизайн / ВК)"
              className="w-full rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2 text-sm text-white"
            />
            <textarea
              rows={4}
              value={guideBody}
              onChange={(e) => setGuideBody(e.target.value)}
              placeholder="Пошаговая инструкция..."
              className="w-full rounded-xl border border-[#232F36] bg-[#151D22] p-3 text-xs text-white"
            />
            <input
              type="url"
              value={guideVideo}
              onChange={(e) => setGuideVideo(e.target.value)}
              placeholder="Ссылка на видео (необязательно)"
              className="w-full rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2 text-sm text-white"
            />
            <button
              type="submit"
              className="w-full rounded-xl bg-[#0BFF11] py-2.5 text-sm font-extrabold text-[#070B0D]"
            >
              Опубликовать
            </button>
          </form>
        </div>
      )}

      {/* New Poll Modal */}
      {showPollModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const cleanOpts = pollOpts.map((o) => o.trim()).filter(Boolean);
              if (!pollQuestion.trim() || cleanOpts.length < 2) return;
              onCreatePoll(pollQuestion.trim(), cleanOpts);
              setPollQuestion('');
              setShowPollModal(false);
              onShowToast('Опрос создан');
            }}
            className="w-full max-w-sm rounded-2xl border border-[#232F36] bg-[#0E1417] p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-white">Новый опрос</h3>
              <button
                type="button"
                onClick={() => setShowPollModal(false)}
                className="p-1.5 rounded-lg bg-[#151D22] text-[#A7B5BC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              value={pollQuestion}
              onChange={(e) => setPollQuestion(e.target.value)}
              placeholder="Вопрос опроса *"
              className="w-full rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2 text-sm text-white"
            />
            {pollOpts.map((opt, idx) => (
              <input
                key={idx}
                type="text"
                value={opt}
                onChange={(e) => {
                  const next = [...pollOpts];
                  next[idx] = e.target.value;
                  setPollOpts(next);
                }}
                placeholder={`Вариант ${idx + 1}`}
                className="w-full rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2 text-xs text-white"
              />
            ))}
            <button
              type="submit"
              className="w-full rounded-xl bg-[#0BFF11] py-2.5 text-sm font-extrabold text-[#070B0D]"
            >
              Запустить опрос
            </button>
          </form>
        </div>
      )}

      {/* New Note Modal */}
      {showNoteModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!noteTitle.trim()) return;
              onAddNote(noteTitle.trim(), noteBody.trim(), noteUrl.trim() || undefined);
              setNoteTitle('');
              setNoteBody('');
              setNoteUrl('');
              setShowNoteModal(false);
              onShowToast('Заметка сохранена');
            }}
            className="w-full max-w-sm rounded-2xl border border-[#232F36] bg-[#0E1417] p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-white">Личная заметка</h3>
              <button
                type="button"
                onClick={() => setShowNoteModal(false)}
                className="p-1.5 rounded-lg bg-[#151D22] text-[#A7B5BC]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              value={noteTitle}
              onChange={(e) => setNoteTitle(e.target.value)}
              placeholder="Заголовок *"
              className="w-full rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2 text-sm text-white"
            />
            <textarea
              rows={3}
              value={noteBody}
              onChange={(e) => setNoteBody(e.target.value)}
              placeholder="Текст заметки..."
              className="w-full rounded-xl border border-[#232F36] bg-[#151D22] p-3 text-xs text-white"
            />
            <input
              type="url"
              value={noteUrl}
              onChange={(e) => setNoteUrl(e.target.value)}
              placeholder="Ссылка (необязательно)"
              className="w-full rounded-xl border border-[#232F36] bg-[#151D22] px-3 py-2 text-sm text-white"
            />
            <button
              type="submit"
              className="w-full rounded-xl bg-[#0BFF11] py-2.5 text-sm font-extrabold text-[#070B0D]"
            >
              Сохранить
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
