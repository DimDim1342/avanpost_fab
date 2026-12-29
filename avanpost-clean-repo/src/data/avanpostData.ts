import {
  CollageTemplate,
  PressGuide,
  SquadCalendarEvent,
  SquadSong,
} from '../types';

export const PALETTE = {
  neonGreen: '#0BFF11',
  deepCarbon: '#070B0D',
  emeraldShadow: '#01A824',
  pureWhite: '#FFFFFF',
  neonPink: '#FF009D',
  carbonSurface: '#0E1417',
  carbonElevated: '#151D22',
  carbonBorder: '#232F36',
  textSecondary: '#A7B5BC',
} as const;

export const SAMPLE_PHOTOS = [
  '/assets/img_hero_avangard.jpg',
  '/assets/img_sample_work.jpg',
  '/assets/img_sample_campfire.jpg',
];

export const DEFAULT_CLOUD_REPO_SLUG = 'DimDim1342/avanpost-hub';
export const DEFAULT_ROSTER_URL =
  'https://script.google.com/macros/s/AKfycbynLSdpqV0wcW0CoN3wNIChKT0Yw5Ko_NLLo25JRH5qjG5tthBdBt_6APRYsLZqTdNd/exec';

export const AVATAR_EMOJIS = [
  '⚡', '🛡️', '💚', '🔥', '🧱', '🏔️', '👷', '📸', '🎸', '🚀',
  '🐺', '🦅', '🦁', '🐻', '🦊', '🦈', '🐉', '🦉', '🧭', '⚙️',
  '🔧', '🔨', '🏗️', '🎬', '🎥', '🎙️', '🎧', '✍️', '📢', '🏆',
  '🥇', '🎯', '⭐', '💎', '🌲', '⛺', '🪵', '🔋', '🕶️', '🫡',
];

export const ASPECT_PRESETS: Record<string, { id: string; label: string; w: number; h: number }> = {
  AVANPOST_POSTER: { id: 'AVANPOST_POSTER', label: 'Аванпост 1080×1463', w: 1080, h: 1463 },
  SQUARE_1_1: { id: 'SQUARE_1_1', label: '1:1 Квадрат', w: 1080, h: 1080 },
  PORTRAIT_4_5: { id: 'PORTRAIT_4_5', label: '4:5 Пост ВК', w: 1080, h: 1350 },
  STORY_9_16: { id: 'STORY_9_16', label: '9:16 История', w: 1080, h: 1920 },
};

export const TEXT_FONTS = [
  { id: 'DELA_GOTHIC', label: 'Dela Gothic', family: 'Dela Gothic One' },
  { id: 'MONTSERRAT', label: 'Montserrat', family: 'Montserrat' },
  { id: 'OSWALD', label: 'Oswald', family: 'Oswald' },
  { id: 'PLAYFAIR', label: 'Playfair', family: 'Playfair Display' },
  { id: 'INTER', label: 'Inter', family: 'Inter' },
  { id: 'MONO', label: 'Mono', family: 'JetBrains Mono' },
];

export const TEXT_BACKDROPS = [
  { id: 'PILL_DARK', label: 'Чёрная #070B0D', bg: 'rgba(7,11,13,0.9)' },
  { id: 'PILL_GREEN', label: 'Кислотная #0BFF11', bg: 'rgba(11,255,17,0.94)' },
  { id: 'PILL_EMERALD', label: 'Зелёная #01A824', bg: 'rgba(1,168,36,0.92)' },
  { id: 'PILL_PINK', label: 'Акцент #FF009D', bg: 'rgba(255,0,157,0.92)' },
  { id: 'PILL_LIGHT', label: 'Белая #FFFFFF', bg: 'rgba(255,255,255,0.94)' },
  { id: 'OUTLINE_SHADOW', label: 'Тень / контур', bg: null },
  { id: 'NONE', label: 'Без фона', bg: null },
];

export const BUILTIN_TEMPLATES: CollageTemplate[] = [
  {
    id: 'avanpost_official_4_film',
    name: 'Плёнка • 4 фото',
    subtitle: 'Рамка ССО «Авангард» с плёнкой и плашкой',
    mode: 'POST_COLLAGE',
    aspectRatio: 'AVANPOST_POSTER',
    slideCount: 1,
    slideWidthPx: 1080,
    slideHeightPx: 1463,
    backgroundColorHex: '#070B0D',
    accentColorHex: '#0BFF11',
    decorStyle: 'CLEAN_MINIMAL',
    badgeTitle: 'ССО «АВАНГАРД»',
    badgeSubtitle: 'ПГУАС • ПЕНЗА',
    overlayUrl: '/assets/tpl_avanpost_4_film.png',
    isOfficialTemplate: true,
    slots: [
      { id: 'slot_1', label: 'Кадр 1', x: 0.031, y: 0.027, width: 0.43, height: 0.522, cornerRadiusDp: 0 },
      { id: 'slot_2', label: 'Кадр 2', x: 0.538, y: 0.027, width: 0.429, height: 0.522, cornerRadiusDp: 0 },
      { id: 'slot_3', label: 'Кадр 3', x: 0.031, y: 0.556, width: 0.43, height: 0.369, cornerRadiusDp: 0 },
      { id: 'slot_4', label: 'Кадр 4', x: 0.538, y: 0.556, width: 0.429, height: 0.369, cornerRadiusDp: 0 },
    ],
    defaultTexts: [],
  },
  {
    id: 'avanpost_official_1_poster',
    name: 'Пост • 1 фото',
    subtitle: 'Обложка с фирменной нижней лентой',
    mode: 'POST_COLLAGE',
    aspectRatio: 'AVANPOST_POSTER',
    slideCount: 1,
    slideWidthPx: 1080,
    slideHeightPx: 1463,
    backgroundColorHex: '#070B0D',
    accentColorHex: '#0BFF11',
    decorStyle: 'CLEAN_MINIMAL',
    badgeTitle: 'ССО «АВАНГАРД»',
    badgeSubtitle: 'ПГУАС • ПЕНЗА',
    overlayUrl: '/assets/tpl_avanpost_1_poster.png',
    isOfficialTemplate: true,
    slots: [
      { id: 'slot_1', label: 'Главное фото', x: 0, y: 0, width: 1, height: 0.928, cornerRadiusDp: 0 },
    ],
    defaultTexts: [],
  },
  {
    id: 'avanpost_official_5_carousel',
    name: 'Карусель • 13 фото',
    subtitle: 'Нарезка на 5 слайдов 4:5 для ВК',
    mode: 'VK_CAROUSEL',
    aspectRatio: 'PORTRAIT_4_5',
    slideCount: 5,
    slideWidthPx: 1080,
    slideHeightPx: 1350,
    backgroundColorHex: '#070B0D',
    accentColorHex: '#0BFF11',
    decorStyle: 'CLEAN_MINIMAL',
    badgeTitle: 'ССО «АВАНГАРД»',
    badgeSubtitle: '5 СЛАЙДОВ ВК',
    overlayUrl: '/assets/tpl_avanpost_5_carousel.png',
    isOfficialTemplate: true,
    slots: [
      { id: 'hole_1', label: 'Кадр 1', x: 0.0, y: 0.0, width: 0.174, height: 0.965, cornerRadiusDp: 0 },
      { id: 'hole_2', label: 'Кадр 2', x: 0.168, y: 0.0, width: 0.072, height: 0.3, cornerRadiusDp: 0 },
      { id: 'hole_3', label: 'Кадр 3', x: 0.163, y: 0.3, width: 0.072, height: 0.392, cornerRadiusDp: 0 },
      { id: 'hole_4', label: 'Кадр 4', x: 0.158, y: 0.692, width: 0.072, height: 0.308, cornerRadiusDp: 0 },
      { id: 'hole_5', label: 'Кадр 5', x: 0.23, y: 0.036, width: 0.168, height: 0.964, cornerRadiusDp: 0 },
      { id: 'hole_6', label: 'Кадр 6', x: 0.388, y: 0.0, width: 0.068, height: 0.3, cornerRadiusDp: 0 },
      { id: 'hole_7', label: 'Кадр 7', x: 0.392, y: 0.3, width: 0.068, height: 0.392, cornerRadiusDp: 0 },
      { id: 'hole_8', label: 'Кадр 8', x: 0.397, y: 0.692, width: 0.068, height: 0.308, cornerRadiusDp: 0 },
      { id: 'hole_9', label: 'Кадр 9', x: 0.455, y: 0.0, width: 0.143, height: 0.285, cornerRadiusDp: 0 },
      { id: 'hole_10', label: 'Кадр 10', x: 0.458, y: 0.295, width: 0.14, height: 0.705, cornerRadiusDp: 0 },
      { id: 'hole_11', label: 'Кадр 11', x: 0.601, y: 0.0, width: 0.197, height: 0.285, cornerRadiusDp: 0 },
      { id: 'hole_12', label: 'Кадр 12', x: 0.601, y: 0.295, width: 0.197, height: 0.682, cornerRadiusDp: 0 },
      { id: 'hole_13', label: 'Кадр 13', x: 0.801, y: 0.0, width: 0.18, height: 1.0, cornerRadiusDp: 0 },
    ],
    defaultTexts: [],
  },
  {
    id: 'avangard_duet_45',
    name: 'Два кадра: Смена и Жизнь',
    subtitle: 'Вертикальный дуэт для ленты ВК (4:5)',
    mode: 'POST_COLLAGE',
    aspectRatio: 'PORTRAIT_4_5',
    slideCount: 1,
    slideWidthPx: 1080,
    slideHeightPx: 1350,
    backgroundColorHex: '#070B0D',
    accentColorHex: '#0BFF11',
    decorStyle: 'BOTTOM_STRIPE',
    badgeTitle: 'АВАНГАРД',
    badgeSubtitle: 'ПГУАС • ПЕНЗА',
    isOfficialTemplate: true,
    slots: [
      { id: 'slot_1', label: 'Кадр 1', x: 0.045, y: 0.04, width: 0.91, height: 0.415, cornerRadiusDp: 14, borderWidthDp: 1.5, borderColorHex: '#01A824' },
      { id: 'slot_2', label: 'Кадр 2', x: 0.045, y: 0.475, width: 0.91, height: 0.415, cornerRadiusDp: 14, borderWidthDp: 1.5, borderColorHex: '#0BFF11' },
    ],
    defaultTexts: [
      { id: 'txt_duet_1', text: 'МУЖИЦКИЕ НОВОСТИ', xFraction: 0.5, yFraction: 0.465, fontSizeSp: 19, colorHex: '#070B0D', fontOption: 'DELA_GOTHIC', backdropStyle: 'PILL_GREEN', rotationDegrees: 0, isBold: true },
    ],
  },
  {
    id: 'avangard_trio_11',
    name: 'Тройка: Репортаж',
    subtitle: '1 большой кадр + 2 детали (1:1)',
    mode: 'POST_COLLAGE',
    aspectRatio: 'SQUARE_1_1',
    slideCount: 1,
    slideWidthPx: 1080,
    slideHeightPx: 1080,
    backgroundColorHex: '#070B0D',
    accentColorHex: '#0BFF11',
    decorStyle: 'AVANGARD_BADGE',
    badgeTitle: 'ССО «АВАНГАРД»',
    badgeSubtitle: 'ФОТООТЧЁТ',
    isOfficialTemplate: true,
    slots: [
      { id: 'slot_1', label: 'Главное фото', x: 0.035, y: 0.035, width: 0.57, height: 0.93, cornerRadiusDp: 14, borderWidthDp: 1.5, borderColorHex: '#0BFF11' },
      { id: 'slot_2', label: 'Деталь сверху', x: 0.625, y: 0.035, width: 0.34, height: 0.455, cornerRadiusDp: 14 },
      { id: 'slot_3', label: 'Деталь снизу', x: 0.625, y: 0.51, width: 0.34, height: 0.455, cornerRadiusDp: 14 },
    ],
    defaultTexts: [],
  },
  {
    id: 'avangard_story_916',
    name: 'История / Клип 9:16',
    subtitle: '3 кадра каскадом для историй ВК',
    mode: 'POST_COLLAGE',
    aspectRatio: 'STORY_9_16',
    slideCount: 1,
    slideWidthPx: 1080,
    slideHeightPx: 1920,
    backgroundColorHex: '#070B0D',
    accentColorHex: '#0BFF11',
    decorStyle: 'AVANGARD_RIBBON',
    badgeTitle: 'ССО «АВАНГАРД»',
    badgeSubtitle: 'LIVE С ОБЪЕКТА',
    isOfficialTemplate: true,
    slots: [
      { id: 'slot_1', label: 'Кадр 1', x: 0.06, y: 0.11, width: 0.88, height: 0.25, cornerRadiusDp: 16 },
      { id: 'slot_2', label: 'Кадр 2', x: 0.06, y: 0.375, width: 0.88, height: 0.25, cornerRadiusDp: 16 },
      { id: 'slot_3', label: 'Кадр 3', x: 0.06, y: 0.64, width: 0.88, height: 0.25, cornerRadiusDp: 16 },
    ],
    defaultTexts: [
      { id: 'txt_story_1', text: 'АВАНГАРД', xFraction: 0.5, yFraction: 0.91, fontSizeSp: 22, colorHex: '#070B0D', fontOption: 'DELA_GOTHIC', backdropStyle: 'PILL_GREEN', rotationDegrees: 0, isBold: true },
    ],
  },
  {
    id: 'carousel_3_seamless',
    name: 'Бесшовная лента • 3 слайда',
    subtitle: 'Фото перетекают через границы (3×1080×1080)',
    mode: 'VK_CAROUSEL',
    aspectRatio: 'SQUARE_1_1',
    slideCount: 3,
    slideWidthPx: 1080,
    slideHeightPx: 1080,
    backgroundColorHex: '#070B0D',
    accentColorHex: '#0BFF11',
    decorStyle: 'BOTTOM_STRIPE',
    badgeTitle: 'ССО «АВАНГАРД»',
    badgeSubtitle: 'ЛИСТАЙ ДАЛЬШЕ →',
    isOfficialTemplate: true,
    slots: [
      { id: 'slot_1', label: 'Панорама 1–2', x: 0.02, y: 0.06, width: 0.42, height: 0.8, cornerRadiusDp: 14, borderWidthDp: 2, borderColorHex: '#0BFF11' },
      { id: 'slot_2', label: 'Стык 2–3', x: 0.46, y: 0.06, width: 0.28, height: 0.46, cornerRadiusDp: 14 },
      { id: 'slot_3', label: 'Деталь 2', x: 0.46, y: 0.55, width: 0.22, height: 0.31, cornerRadiusDp: 12 },
      { id: 'slot_4', label: 'Финал 3', x: 0.7, y: 0.14, width: 0.28, height: 0.72, cornerRadiusDp: 14, borderWidthDp: 2, borderColorHex: '#FF009D' },
    ],
    defaultTexts: [
      { id: 'txt_c3_1', text: 'АВАНГАРД', xFraction: 0.16, yFraction: 0.18, fontSizeSp: 24, colorHex: '#070B0D', fontOption: 'DELA_GOTHIC', backdropStyle: 'PILL_GREEN', rotationDegrees: 0, isBold: true },
      { id: 'txt_c3_2', text: 'ХРОНИКА ЦЕЛИНЫ →', xFraction: 0.5, yFraction: 0.5, fontSizeSp: 20, colorHex: '#FFFFFF', fontOption: 'DELA_GOTHIC', backdropStyle: 'PILL_DARK', rotationDegrees: 0, isBold: true },
    ],
  },
  {
    id: 'carousel_2_bridge',
    name: 'Панорама-мост • 2 слайда',
    subtitle: 'Широкий кадр на стыке двух карточек (4:5)',
    mode: 'VK_CAROUSEL',
    aspectRatio: 'PORTRAIT_4_5',
    slideCount: 2,
    slideWidthPx: 1080,
    slideHeightPx: 1350,
    backgroundColorHex: '#070B0D',
    accentColorHex: '#0BFF11',
    decorStyle: 'AVANGARD_RIBBON',
    badgeTitle: 'ССО «АВАНГАРД»',
    badgeSubtitle: 'СВАЙПАЙ ВПРАВО →',
    isOfficialTemplate: true,
    slots: [
      { id: 'slot_1', label: 'Общая панорама', x: 0.03, y: 0.12, width: 0.94, height: 0.45, cornerRadiusDp: 16, borderWidthDp: 2, borderColorHex: '#0BFF11' },
      { id: 'slot_2', label: 'Слайд 1 низ', x: 0.03, y: 0.595, width: 0.44, height: 0.3, cornerRadiusDp: 14 },
      { id: 'slot_3', label: 'Слайд 2 низ', x: 0.53, y: 0.595, width: 0.44, height: 0.3, cornerRadiusDp: 14 },
    ],
    defaultTexts: [
      { id: 'txt_c2_1', text: 'ОДИН ОТРЯД — ОДНА ЦЕЛЬ', xFraction: 0.5, yFraction: 0.56, fontSizeSp: 20, colorHex: '#070B0D', fontOption: 'DELA_GOTHIC', backdropStyle: 'PILL_GREEN', rotationDegrees: 0, isBold: true },
    ],
  },
];

export function buildGridTemplate(params: {
  name?: string;
  isCarousel: boolean;
  slideCount: number;
  aspectId: string;
  slotsPerSlide: number;
  variant: 'CLASSIC_CARDS' | 'SEAMLESS_FLOW' | 'HERO_ACCENT';
}): CollageTemplate {
  const preset = ASPECT_PRESETS[params.aspectId] || ASPECT_PRESETS.PORTRAIT_4_5;
  const slides = params.isCarousel ? Math.max(2, Math.min(5, params.slideCount)) : 1;
  const perSlide = Math.max(1, Math.min(9, params.slotsPerSlide));
  const gap = params.variant === 'SEAMLESS_FLOW' ? 0 : 0.018;
  const radius = params.variant === 'SEAMLESS_FLOW' ? 0 : 12;
  const slots = [];
  let idx = 1;
  for (let s = 0; s < slides; s++) {
    const sx = s / slides;
    const sw = 1 / slides;
    const cols = perSlide <= 1 ? 1 : perSlide <= 4 ? 2 : 3;
    const rows = Math.ceil(perSlide / cols);
    const padX = gap * sw;
    const padY = gap;
    const innerW = sw - padX * 2;
    const innerH = 1 - padY * 2;
    const cellW = (innerW - padX * (cols - 1)) / cols;
    const cellH = (innerH - padY * (rows - 1)) / rows;
    for (let i = 0; i < perSlide; i++) {
      const r = Math.floor(i / cols);
      const c = i % cols;
      slots.push({
        id: `slot_${idx}`,
        label: `Кадр ${idx}`,
        x: sx + padX + c * (cellW + padX),
        y: padY + r * (cellH + padY),
        width: cellW,
        height: cellH,
        cornerRadiusDp: radius,
        borderWidthDp: params.variant === 'HERO_ACCENT' && i === 0 ? 2 : 0,
        borderColorHex: '#0BFF11',
      });
      idx++;
    }
  }
  return {
    id: `custom_grid_${Date.now()}`,
    name: (params.name || '').trim() || (params.isCarousel ? `Сетка-карусель ${slides}×${perSlide}` : `Сетка ${perSlide} фото`),
    subtitle: params.isCarousel ? `Сетка ${slides} сл. • ${slots.length} кадров` : `Сетка ${perSlide} кадров (${preset.label})`,
    mode: params.isCarousel ? 'VK_CAROUSEL' : 'POST_COLLAGE',
    aspectRatio: preset.id,
    slideCount: slides,
    slideWidthPx: preset.w,
    slideHeightPx: preset.h,
    backgroundColorHex: '#070B0D',
    accentColorHex: '#0BFF11',
    decorStyle: 'CLEAN_MINIMAL',
    badgeTitle: 'ССО «АВАНГАРД»',
    badgeSubtitle: 'ПГУАС • ПЕНЗА',
    slots,
    defaultTexts: [],
    isUserCustomTemplate: true,
  };
}

export const AVANPOST_PROMPTS = {
  CHATGPT_PROJECT_URL: 'https://chatgpt.com/g/g-p-6aa306e3e5608191ae2d480e7c92a08b-napisanie-tekstov-dlia-postov/project',
  BIRTHDAY_CHATGPT_CARDS_URL: 'https://chatgpt.com/g/g-p-6ae5fc61942c819187a82721a4f9ddf3/project',
  VK_COMMUNITY_URL: 'https://vk.ru/avangard_sso',
  VK_PHOTOSTOCK_CHAT_URL: 'https://vk.me/join/d8YvRGguzWALu/QgemS9NRz0cpZTmpelNHw=',
  VK_PRESS_SECRETARY_URL: 'https://vk.ru/kirstrayfe',
  VK_SONGBOOK_PLAYLIST_URL: 'https://vk.ru/music/playlist/555896818_437_f2a1402a95a7c0c75d',
  BIRTHDAY_IMAGE_PROMPT: 'Сделай картинку 3:4 на зелёных тонах в реализме, не меняя никак самого человека, просто сделай ему поздравительное окружение, фон с надписью из шаров «С днём рождения».',
  BASE_HASHTAGS: '#ОтрядыПФО\n#ПензаРСО\n#МужицкиеНовости',
  SIGNATURE_TEMPLATE: 'Ваш [прилагательное] и [прилагательное]\n💚Авангард🖤',
  FULL_POST_PROMPT: `# ПРОМТ ДЛЯ НАПИСАНИЯ ПОСТОВ В СТИЛЕ МУЖСКОГО ССО «АВАНГАРД»

**Роль и задача**
Ты — SMM-копирайтер студенческого строительного отряда. Пиши живые, естественные и энергичные посты для ВКонтакте, опираясь на стиль мужского ССО «Авангард» ПГУАС (Пенза).

## 1. ГОЛОС И ПОДАЧА
- По-братски, энергично, уверенно и с уважением.
- Простым человеческим языком, без канцелярита.
- С лексикой РСО: бойцы, кандидаты, комсостав, комиссар, целина, боёвка, мастер.

## 2. ГЛАВНОЕ ПРАВИЛО
Не выдумывай факты, имена, результаты и детали, которых нет в исходных данных.

## 3. СТРУКТУРА ПОСТА
1. Заголовок — 1–4 слова, тематические эмодзи в начале и конце.
2. Основной текст — 2–4 небольших абзаца.
3. Финал — вывод, пожелание, вопрос или шутка.
4. Фирменная подпись строго в две строки:
Ваш [прилагательное] и [прилагательное]
💚Авангард🖤
5. Хештеги (каждый с новой строки):
#ОтрядыПФО
#ПензаРСО
#МужицкиеНовости

---ТРЕКИ---
6. Пять музыкальных композиций (строго после строки ---ТРЕКИ---):
- 2 отрядные песни из нашей базы (по смыслу поста)
- 3 трека других артистов (только если текст трека подходит по теме, СТРОГО без мата, алкоголя, курения и темы смерти).`,
};

export const DEFAULT_TRAINING_CONTEXT = `## РОЛЬ И КОНТЕКСТ
Ты — SMM-копирайтер мужского ССО «Авангард» ПГУАС, Пенза. Пиши посты для ВК уверенно, по-братски, живо, без канцелярита и выдуманных фактов.

## СТРУКТУРА КАЖДОГО ПОСТА
1. Заголовок (1–4 слова с эмодзи по краям).
2. Основной текст (2–4 коротких абзаца с живыми деталями).
3. Финал (пожелание, итог или обращение к подписчикам).
4. Подпись строго в 2 строки:
Ваш [прилагательное] и [прилагательное]
💚Авангард🖤
5. Хештеги с новой строки:
#ОтрядыПФО
#ПензаРСО
#МужицкиеНовости

## ПРАВИЛА ФОРМАТА ОТВЕТА И МУЗЫКИ (СТРОГО)
1. Никаких вступлений вроде «Вот ваш пост:». Сразу пиши сам пост.
2. После хештегов обязательно поставь отдельную строку-разделитель:
---ТРЕКИ---
3. После разделителя выведи ровно 5 песен (нумерованный список 1–5 в формате: Исполнитель — Название):
   - 2 трека выбери строго из переданной базы отрядных песен, ориентируясь на их тему и настроение.
   - 3 трека выбери среди популярных исполнителей, предварительно убедившись, что текст и тема песни реально подходят под сюжет поста.
4. КАТЕГОРИЧЕСКИ ЗАПРЕЩЕНЫ треки с матом, упоминанием алкоголя, сигарет/наркотиков и темы смерти/суицида.`;

export const DEFAULT_SONGS: SquadSong[] = [
  { id: 'sq_1', artist: 'ССО «Авангард»', title: 'Гимн строителей Авангарда', category: 'Отрядная', mood: 'Стройка, целина, братство', tags: ['целина', 'стройка', 'гимна', 'перевыборы', 'победа'], lyricsHint: 'Песня о верности отряду, плече товарища и работе на стройке', isSquadSong: true },
  { id: 'sq_2', artist: 'РСО / Отрядная гитара', title: 'Костёр целинный', category: 'Отрядная', mood: 'Душевно, вечер, спевка', tags: ['костёр', 'вечер', 'гитара', 'душевно', 'встреча'], lyricsHint: 'Тёплая песня у костра о лете на целине и песнях в кругу друзей', isSquadSong: true },
  { id: 'sq_3', artist: 'ССО ПГУАС', title: 'Боёвка на плечах', category: 'Отрядная', mood: 'Старт сезона, сборы, энергия', tags: ['сборы', 'открытие', 'боёвка', 'кандидаты', 'посвящение'], lyricsHint: 'Бодрый стройотрядовский мотив про гордость за зелёную куртку', isSquadSong: true },
  { id: 'sq_4', artist: 'Стройотряды ПФО', title: 'Дорога на объект', category: 'Отрядная', mood: 'Выезд, дорога, работа', tags: ['выезд', 'дорога', 'работа', 'смена', 'волонтёрство'], lyricsHint: 'О раннем подъёме, поезде на целину и командной смене', isSquadSong: true },
  { id: 'ext_1', artist: 'Баста', title: 'Сансара', category: 'Традиции / Наставники', mood: 'Традиции, смена поколений', tags: ['др', 'юбилей', 'перевыборы', 'комсостав', 'наставник'], lyricsHint: 'О преемственности поколений, учителях и движении вперёд', isSquadSong: false },
  { id: 'ext_2', artist: 'Кино', title: 'Группа крови', category: 'Мощь / Старт', mood: 'Драйв, уверенность, сборы', tags: ['старт', 'работа', 'проект', 'целина'], lyricsHint: 'Сильный ритм и настрой на важное дело', isSquadSong: false },
  { id: 'ext_3', artist: 'ДДТ', title: 'Просвистела', category: 'Гитара / Душа', mood: 'Костёр, дорога, тёплая встреча', tags: ['костёр', 'встреча', 'гитара', 'вечер'], lyricsHint: 'Лирическая гитарная баллада', isSquadSong: false },
  { id: 'ext_4', artist: 'Чайф', title: 'Оранжевое настроение', category: 'Позитив', mood: 'Улыбки, выезд, команда', tags: ['позитив', 'др', 'праздник', 'отдых'], lyricsHint: 'Бодрое, светлое и тёплое настроение', isSquadSong: false },
  { id: 'ext_5', artist: 'Imagine Dragons', title: 'Believer', category: 'Спорт / Победа', mood: 'Спартакиада, турнир, рывок', tags: ['спорт', 'турнир', 'киберспорт', 'победа'], lyricsHint: 'Энергичный трек о преодолении и победе', isSquadSong: false },
  { id: 'ext_6', artist: 'The Score', title: 'Unstoppable', category: 'Спорт / Победа', mood: 'Награждение, знамя, команда', tags: ['награда', 'знамя', 'спартакиада', 'спорт'], lyricsHint: 'Мотивирующий трек о силе команды', isSquadSong: false },
  { id: 'ext_7', artist: 'Звери', title: 'Всё, что тебя касается', category: 'Праздник / ДР', mood: 'Дружеское поздравление', tags: ['др', 'поздравление', 'дружба'], lyricsHint: 'Лёгкий дружеский драйв для поздравления', isSquadSong: false },
  { id: 'ext_8', artist: 'Макс Корж', title: 'Жить в кайф', category: 'Молодёжь / Движ', mood: 'Энергия, студенты, победа', tags: ['студвесна', 'движ', 'молодёжь', 'др'], lyricsHint: 'Про молодость, дружбу и активную жизнь без запрещёнки', isSquadSong: false },
];

export const DEFAULT_GUIDES: PressGuide[] = [
  {
    id: 'guide_1',
    title: '1. Быстрая сборка поста (Лайт и Про)',
    category: 'Дизайн и Шаблоны',
    body: '• Во вкладке «Шаблоны» выбирай «Базовый» макет от пресс-службы или «Свой».\n• Нажми на кадр для загрузки фото, свайпай для зума и перестановки кадров.\n• Из карточки задачи нажми «В шаблон» — контекст поста подтянется автоматически.',
    author: 'Пресс-центр',
    readByNicknames: [],
    likedByNicknames: [],
    updatedAtMs: Date.now() - 86400000 * 3,
  },
  {
    id: 'guide_2',
    title: '2. ИИ-редакция, Отрядные треки и Отложка ВК',
    category: 'Тексты и ВК',
    body: '• После экспорта картинки нажми «Текст в ИИ» — нейросеть увидит само фото и напишет пост.\n• Кнопка «Копировать» берёт только чистый текст поста без блока песен.\n• Кнопка «В отложку ВК» сразу отправляет фото и текст в отложенные записи группы.',
    author: 'Пресс-центр',
    readByNicknames: [],
    likedByNicknames: [],
    updatedAtMs: Date.now() - 86400000 * 2,
  },
  {
    id: 'guide_3',
    title: '3. Установка на iPhone и перенос на планшет по QR',
    category: 'Устройства',
    body: '• На iPhone открой ссылку в Safari → «Поделиться» → «На экран Домой».\n• Чтобы перенести профиль на планшет без дубля в Штабе: открой свой профиль в правом верхнем углу → «Перенести по QR» → введи свой 4-значный PIN.',
    author: 'Пресс-центр',
    readByNicknames: [],
    likedByNicknames: [],
    updatedAtMs: Date.now() - 86400000,
  },
];

export const MONTHS_NOM = [
  'Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
  'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь',
];

export const MONTHS_GEN = [
  'января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
  'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря',
];

export const WEEKDAYS_SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

function computeOrthodoxEaster(year: number) {
  const a = year % 4;
  const b = year % 7;
  const c = year % 19;
  const d = (19 * c + 15) % 30;
  const e = (2 * a + 4 * b - d + 34) % 7;
  const monthJul = Math.floor((d + e + 114) / 31);
  const dayJul = ((d + e + 114) % 31) + 1;
  const dt = new Date(year, monthJul - 1, dayJul + 13);
  return { month: dt.getMonth() + 1, day: dt.getDate() };
}

function nthWeekdayOfMonth(year: number, monthZero: number, dowSunZero: number, nth: number) {
  const first = new Date(year, monthZero, 1);
  const delta = (dowSunZero - first.getDay() + 7) % 7;
  return 1 + delta + (nth - 1) * 7;
}

function lastWeekdayOfMonth(year: number, monthZero: number, dowSunZero: number) {
  const last = new Date(year, monthZero + 1, 0);
  const back = (last.getDay() - dowSunZero + 7) % 7;
  return last.getDate() - back;
}

const FIXED_EVENTS: SquadCalendarEvent[] = [
  { id: 'hol_0101', month: 1, day: 1, title: 'Новый год', subtitle: 'Общий праздник', category: 'HOLIDAY_RSO', sourceTag: 'С+А+Р' },
  { id: 'hol_2501', month: 1, day: 25, title: 'День студента (Татьянин день)', subtitle: 'Студенческий праздник', category: 'HOLIDAY_RSO', sourceTag: 'С+А+Р' },
  { id: 'hol_1402', month: 2, day: 14, title: 'День всех влюблённых', subtitle: 'Тематический пост', category: 'HOLIDAY_RSO', sourceTag: 'С+А' },
  { id: 'hol_1702', month: 2, day: 17, title: 'День РСО', subtitle: 'День Российских студенческих отрядов', category: 'HOLIDAY_RSO', sourceTag: 'С+А+Р' },
  { id: 'hol_2102', month: 2, day: 21, title: 'День родного языка', subtitle: 'Международный день родного языка', category: 'HOLIDAY_RSO', sourceTag: 'Авангард' },
  { id: 'hol_2302', month: 2, day: 23, title: 'День защитника Отечества', subtitle: 'Поздравление мужского отряда', category: 'HOLIDAY_RSO', sourceTag: 'С+А+Р' },
  { id: 'hol_0803', month: 3, day: 8, title: 'Международный женский день', subtitle: 'Поздравление девушек отрядов', category: 'HOLIDAY_RSO', sourceTag: 'С+А+Р' },
  { id: 'hol_1204', month: 4, day: 12, title: 'День космонавтики', subtitle: 'Тематический пост', category: 'HOLIDAY_RSO', sourceTag: 'С+А' },
  { id: 'hol_2404', month: 4, day: 24, title: 'День пензенского бойца', subtitle: 'Региональный праздник ПензаРСО', category: 'HOLIDAY_RSO', sourceTag: 'С+А+Р' },
  { id: 'hol_0105', month: 5, day: 1, title: 'Праздник Весны и Труда', subtitle: '1 Мая • Труд крут', category: 'HOLIDAY_RSO', sourceTag: 'С+А+Р' },
  { id: 'hol_0905', month: 5, day: 9, title: 'День Победы', subtitle: '9 Мая • Памятный пост', category: 'HOLIDAY_RSO', sourceTag: 'С+А+Р' },
  { id: 'hol_1305', month: 5, day: 13, title: 'День семьи', subtitle: 'Тематический праздник', category: 'HOLIDAY_RSO', sourceTag: 'Авангард' },
  { id: 'hol_0606', month: 6, day: 6, title: 'День русского языка', subtitle: 'Пушкинский день России', category: 'HOLIDAY_RSO', sourceTag: 'Авангард' },
  { id: 'hol_1206', month: 6, day: 12, title: 'День России', subtitle: 'День города и День России', category: 'HOLIDAY_RSO', sourceTag: 'С+А+Р' },
  { id: 'hol_2206', month: 6, day: 22, title: 'День памяти и скорби', subtitle: 'Памятная дата', category: 'HOLIDAY_RSO', sourceTag: 'С+Р' },
  { id: 'hol_2706', month: 6, day: 27, title: 'День молодёжи', subtitle: 'Пост от молодёжи РСО', category: 'HOLIDAY_RSO', sourceTag: 'С+Р' },
  { id: 'hol_0807', month: 7, day: 8, title: 'День семьи, любви и верности', subtitle: 'Праздничный пост', category: 'HOLIDAY_RSO', sourceTag: 'С+Р' },
  { id: 'hol_1208', month: 8, day: 12, title: 'День молодёжи (Международный)', subtitle: 'Пост молодёжи и студотрядов', category: 'HOLIDAY_RSO', sourceTag: 'Авангард' },
  { id: 'hol_1708', month: 8, day: 17, title: 'День ударного труда', subtitle: 'Трудовая традиция РСО', category: 'HOLIDAY_RSO', sourceTag: 'С+Р' },
  { id: 'hol_0109', month: 9, day: 1, title: 'День знаний', subtitle: 'Начало учебного года в ПГУАС', category: 'HOLIDAY_RSO', sourceTag: 'С+А' },
  { id: 'hol_1209', month: 9, day: 12, title: 'День города Пензы', subtitle: 'Праздник родного города', category: 'HOLIDAY_RSO', sourceTag: 'С+А+Р' },
  { id: 'hol_0411', month: 11, day: 4, title: 'День народного единства', subtitle: 'Государственный праздник', category: 'HOLIDAY_RSO', sourceTag: 'С+А+Р' },
  { id: 'hol_1011', month: 11, day: 10, title: 'Всемирный день молодёжи', subtitle: 'Праздник молодёжного движения', category: 'HOLIDAY_RSO', sourceTag: 'Авангард' },
  { id: 'hol_1511', month: 11, day: 15, title: 'Международный мужской день', subtitle: 'По календарю пресс-центра', category: 'HOLIDAY_RSO', sourceTag: 'Авангард' },
  { id: 'hol_0512', month: 12, day: 5, title: 'День добровольца', subtitle: 'Волонтёрство и отряды', category: 'HOLIDAY_RSO', sourceTag: 'С+Р' },
  { id: 'hol_0912', month: 12, day: 9, title: 'День Героев Отечества', subtitle: 'Памятная дата', category: 'HOLIDAY_RSO', sourceTag: 'С+Р' },
  { id: 'hol_1212', month: 12, day: 12, title: 'День Конституции РФ', subtitle: 'Государственный праздник', category: 'HOLIDAY_RSO', sourceTag: 'С+А+Р' },
  { id: 'uniq_0701', month: 1, day: 7, title: 'Рождество Христово', subtitle: 'Праздничное поздравление', category: 'HOLIDAY_RSO', sourceTag: 'Авангард' },
  { id: 'uniq_1401', month: 1, day: 14, title: 'Старый Новый год', subtitle: 'Лёгкий зимний пост', category: 'HOLIDAY_RSO', sourceTag: 'Спектр' },
  { id: 'uniq_0104', month: 4, day: 1, title: 'День смеха («Арьергард»)', subtitle: 'Шуточный пост про переименование в «Арьергард»', category: 'HOLIDAY_RSO', sourceTag: 'Авангард' },
  { id: 'uniq_2004', month: 4, day: 20, title: 'Национальный день донора', subtitle: 'Акция / донорский пост', category: 'HOLIDAY_RSO', sourceTag: 'ПензаРСО' },
  { id: 'uniq_2804', month: 4, day: 28, title: 'Всемирный день охраны труда', subtitle: 'Актуально для стройотряда и ТБ', category: 'HOLIDAY_RSO', sourceTag: 'ПензаРСО' },
  { id: 'hon_0512', month: 12, day: 5, title: 'Евгений Геннадьевич Рылякин', subtitle: 'Руководитель ПГУАС', category: 'BIRTHDAY_HONORED', sourceTag: 'С+А' },
  { id: 'av_2301', month: 1, day: 23, title: 'Алексей Голиков', subtitle: 'Экс-командир ССО «Авангард»', category: 'BIRTHDAY_FIGHTER', sourceTag: 'Авангард' },
  { id: 'av_1702', month: 2, day: 17, title: 'Илья Дубровин', subtitle: 'Боец ССО «Авангард»', category: 'BIRTHDAY_FIGHTER', sourceTag: 'Авангард' },
  { id: 'av_1902', month: 2, day: 19, title: 'Никита Прохоров', subtitle: 'Боец ССО «Авангард»', category: 'BIRTHDAY_FIGHTER', sourceTag: 'Авангард' },
  { id: 'av_2202', month: 2, day: 22, title: 'Дмитрий Семакин', subtitle: 'Пресс-секретарь ССО «Авангард»', category: 'BIRTHDAY_FIGHTER', sourceTag: 'Авангард' },
  { id: 'av_2103', month: 3, day: 21, title: 'Илья Киляков', subtitle: 'Боец ССО «Авангард»', category: 'BIRTHDAY_FIGHTER', sourceTag: 'Авангард' },
  { id: 'av_3103', month: 3, day: 31, title: 'Динар', subtitle: 'Боец ССО «Авангард»', category: 'BIRTHDAY_FIGHTER', sourceTag: 'Авангард' },
  { id: 'av_1604', month: 4, day: 16, title: 'Егор Зверев', subtitle: 'Боец ССО «Авангард»', category: 'BIRTHDAY_FIGHTER', sourceTag: 'Авангард' },
  { id: 'av_1405', month: 5, day: 14, title: 'Дмитрий Птицын', subtitle: 'Боец ССО «Авангард»', category: 'BIRTHDAY_FIGHTER', sourceTag: 'Авангард' },
  { id: 'av_3006', month: 6, day: 30, title: 'Данила Янкин', subtitle: 'Командир ССО «Авангард»', category: 'BIRTHDAY_FIGHTER', sourceTag: 'Авангард' },
  { id: 'av_1807', month: 7, day: 18, title: 'Сергей Ивойлочев', subtitle: 'Мастер ССО «Авангард»', category: 'BIRTHDAY_FIGHTER', sourceTag: 'Авангард' },
  { id: 'av_2407', month: 7, day: 24, title: 'Андрей Шмаков', subtitle: 'Боец ССО «Авангард»', category: 'BIRTHDAY_FIGHTER', sourceTag: 'Авангард' },
  { id: 'av_1608', month: 8, day: 16, title: 'Александр «Саня»', subtitle: 'Боец ССО «Авангард»', category: 'BIRTHDAY_FIGHTER', sourceTag: 'Авангард' },
  { id: 'av_2508', month: 8, day: 25, title: 'Александр Середнев', subtitle: 'Боец ССО «Авангард»', category: 'BIRTHDAY_FIGHTER', sourceTag: 'Авангард' },
  { id: 'av_1409', month: 9, day: 14, title: 'Антон Костригин', subtitle: 'Комиссар ССО «Авангард»', category: 'BIRTHDAY_FIGHTER', sourceTag: 'Авангард' },
  { id: 'av_2510', month: 10, day: 25, title: 'Дмитрий Жильцов', subtitle: 'Боец ССО «Авангард»', category: 'BIRTHDAY_FIGHTER', sourceTag: 'Авангард' },
  { id: 'av_1611', month: 11, day: 16, title: 'Никита Усатый', subtitle: 'Боец ССО «Авангард»', category: 'BIRTHDAY_FIGHTER', sourceTag: 'Авангард' },
  { id: 'av_1711', month: 11, day: 17, title: 'Ильдар Исаев', subtitle: 'Боец ССО «Авангард»', category: 'BIRTHDAY_FIGHTER', sourceTag: 'Авангард' },
  { id: 'av_1012', month: 12, day: 10, title: 'Егор Кожевников', subtitle: 'Боец ССО «Авангард»', category: 'BIRTHDAY_FIGHTER', sourceTag: 'Авангард' },
  { id: 'av_2412', month: 12, day: 24, title: 'Владимир Тихонов', subtitle: 'Экс-командир ССО «Авангард»', category: 'BIRTHDAY_FIGHTER', sourceTag: 'Авангард' },
  { id: 'av_2512', month: 12, day: 25, title: 'Руслан Мехтиев', subtitle: 'Экс-мастер ССО «Авангард»', category: 'BIRTHDAY_FIGHTER', sourceTag: 'Авангард' },
];

export const CATEGORY_META: Record<string, { label: string; badge: string; isBirthday: boolean }> = {
  BIRTHDAY_FIGHTER: { label: 'День рождения', badge: 'ДР отряда', isBirthday: true },
  BIRTHDAY_HONORED: { label: 'День рождения', badge: 'ДР РСО/вуза', isBirthday: true },
  BIRTHDAY_ORG: { label: 'День рождения', badge: 'ДР организации', isBirthday: true },
  HOLIDAY_RSO: { label: 'Праздник', badge: 'Праздник', isBirthday: false },
  TRADITION: { label: 'Традиция', badge: 'Традиция', isBirthday: false },
  CUSTOM: { label: 'Своя дата', badge: 'Событие', isBirthday: false },
};

export function computeEventsForYear(year: number): SquadCalendarEvent[] {
  const easter = computeOrthodoxEaster(year);
  const maslenitsa = new Date(year, easter.month - 1, easter.day - 55);
  const radonitsa = new Date(year, easter.month - 1, easter.day + 9);
  const buildersDay = nthWeekdayOfMonth(year, 7, 0, 2);
  const fathersDay = nthWeekdayOfMonth(year, 9, 0, 3);
  const mothersDay = lastWeekdayOfMonth(year, 10, 0);
  const pguasAge = Math.max(1, year - 1958);
  const dynamic: SquadCalendarEvent[] = [
    { id: 'org_shtab_pguas', month: 3, day: 19, title: 'Штаб студенческих отрядов ПГУАС', subtitle: 'День рождения штаба ПГУАС', category: 'BIRTHDAY_ORG', sourceTag: 'ПГУАС' },
    { id: 'org_pguas', month: 4, day: 1, title: 'День рождения ПГУАС', subtitle: `Основан в 1958 г. (в ${year} г. — ${pguasAge} лет)`, category: 'BIRTHDAY_ORG', sourceTag: 'Вуз' },
    { id: 'org_avangard', month: 11, day: 27, title: 'День рождения ССО «Авангард»', subtitle: 'Главный отрядный день рождения', category: 'BIRTHDAY_ORG', sourceTag: 'ССО «Авангард»' },
    { id: `flt_maslenitsa_${year}`, month: maslenitsa.getMonth() + 1, day: maslenitsa.getDate(), title: 'Масленица (начало)', subtitle: `Плавающая неделя • ${year} г.`, category: 'HOLIDAY_RSO', sourceTag: 'Общий', isFloating: true },
    { id: `flt_easter_${year}`, month: easter.month, day: easter.day, title: 'Пасха', subtitle: `Плавающий праздник • ${year} г.`, category: 'HOLIDAY_RSO', sourceTag: 'С+А', isFloating: true },
    { id: `flt_radonitsa_${year}`, month: radonitsa.getMonth() + 1, day: radonitsa.getDate(), title: 'Радоница', subtitle: `Плавающий день памяти • ${year} г.`, category: 'HOLIDAY_RSO', sourceTag: 'Авангард', isFloating: true },
    { id: `flt_builders_${year}`, month: 8, day: buildersDay, title: 'День строителя', subtitle: '2-е воскресенье августа — профильный праздник ССО', category: 'HOLIDAY_RSO', sourceTag: 'С+А', isFloating: true },
    { id: `flt_fathers_${year}`, month: 10, day: fathersDay, title: 'День отца', subtitle: '3-е воскресенье октября', category: 'HOLIDAY_RSO', sourceTag: 'Спектр', isFloating: true },
    { id: `flt_mothers_${year}`, month: 11, day: mothersDay, title: 'День матери', subtitle: `Последнее воскресенье ноября (${year} г.)`, category: 'HOLIDAY_RSO', sourceTag: 'С+А', isFloating: true },
  ];
  return [...FIXED_EVENTS, ...dynamic].sort(
    (a, b) => a.month - b.month || a.day - b.day || a.title.localeCompare(b.title, 'ru')
  );
}

export function normalizePassphrase(input: string): string {
  return String(input || '')
    .normalize('NFC')
    .replace(/[ёЁ]/g, 'е')
    .toLowerCase()
    .replace(/[^a-zа-я0-9]/gi, '');
}

export function verifyAccessPhrase(input: string): 'UNLOCK_ADMIN' | 'UNLOCK_MEMBER' | 'INVALID' {
  const trimmed = String(input || '').trim();
  if (trimmed === 'Ебалуга2025' || trimmed.toLowerCase() === 'ебалуга2025') {
    return 'UNLOCK_ADMIN';
  }
  if (normalizePassphrase(input) === 'воинживетвечно') {
    return 'UNLOCK_MEMBER';
  }
  return 'INVALID';
}

export function buildCombinedPromptRequest(params: {
  postType: string;
  whatHappened: string;
  whoParticipated: string;
  detailsOrResult: string;
  songs: SquadSong[];
}): string {
  const lines = ['--- ИСХОДНЫЕ ДАННЫЕ ДЛЯ ПОСТА ---', `Формат поста: ${params.postType}`];
  if (params.whatHappened.trim()) lines.push(`Что произошло / повод: ${params.whatHappened.trim()}`);
  if (params.whoParticipated.trim()) lines.push(`Участники / именинник: ${params.whoParticipated.trim()}`);
  if (params.detailsOrResult.trim()) lines.push(`Итог / живая деталь: ${params.detailsOrResult.trim()}`);
  const squadSongs = params.songs
    .filter((s) => s.isSquadSong)
    .map((s) => `• ${s.artist} — ${s.title} (${s.mood})`)
    .join('\n');
  const songBlock = squadSongs
    ? `\n\n--- НАШИ ОТРЯДНЫЕ ПЕСНИ (выбери 2 подходящие) ---\n${squadSongs}`
    : '';
  return `${AVANPOST_PROMPTS.FULL_POST_PROMPT}\n\n${lines.join('\n')}${songBlock}`;
}

export const GOOGLE_APPS_SCRIPT_FULL_TEMPLATE = `// 1. Откройте script.google.com -> Ваш проект
// 2. В настройках проекта (Шестерёнка -> Свойства скрипта) добавьте переменные:
//    GITHUB_REPO  = DimDim1342/avanpost-hub
//    GITHUB_TOKEN = ваш_токен_GitHub (только здесь, на сервере Google!)
//    VK_TOKEN     = пользовательский токен редактора ВК (права: wall,photos,offline)
//    VK_GROUP_ID  = ID группы ВК со знаком минус (например -123456789)
// 3. Нажмите "Развернуть" -> "Новое развертывание" -> "Веб-приложение" (Доступ: Все)

function listGitHubTemplateIds_(repo, token) {
  try {
    var url = "https://api.github.com/repos/" + repo + "/contents/templates";
    var resp = UrlFetchApp.fetch(url, {
      headers: { "Authorization": "Bearer " + token, "Accept": "application/vnd.github+json" },
      muteHttpExceptions: true
    });
    if (resp.getResponseCode() !== 200) return [];
    var items = JSON.parse(resp.getContentText() || "[]");
    if (!Array.isArray(items)) return [];
    return items
      .map(function(it) { return String((it && it.name) || "").replace(/\\.json$/i, ""); })
      .filter(function(id) { return /^custom_(png|grid)_\\d{1,16}$/.test(id); });
  } catch (err) {
    return [];
  }
}

function buildFetchAllPayload_(repo, token) {
  var files = ["manifest.json", "users.json", "deleted_users.json", "tasks.json", "songs.json", "guides.json", "video_guides.json", "ideas.json", "polls.json"];
  var out = { ok: true };
  files.forEach(function(path) {
    out[path] = readGitHubJson_(repo, token, path);
  });
  out.templateIds = listGitHubTemplateIds_(repo, token);
  return out;
}

function doGet(e) {
  var props = PropertiesService.getScriptProperties();
  var repo = props.getProperty("GITHUB_REPO");
  var token = props.getProperty("GITHUB_TOKEN");
  var out = buildFetchAllPayload_(repo, token);
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function addUniqueIds_(list, ids) {
  var next = Array.isArray(list) ? list.slice() : [];
  (ids || []).forEach(function(rawId) {
    var id = String(rawId || "").trim();
    if (id && next.indexOf(id) === -1) next.push(id);
  });
  return next.slice(-500);
}

function isUserInDeletedList_(user, deletedList) {
  if (!user || !Array.isArray(deletedList) || deletedList.length === 0) return false;
  var pId = String(user.profileId || "").trim();
  var dId = String(user.deviceId || "").trim();
  if (pId && deletedList.indexOf(pId) !== -1) return true;
  if (dId && deletedList.indexOf(dId) !== -1) return true;
  if (Array.isArray(user.linkedDeviceIds)) {
    for (var i = 0; i < user.linkedDeviceIds.length; i++) {
      var ld = String(user.linkedDeviceIds[i] || "").trim();
      if (ld && deletedList.indexOf(ld) !== -1) return true;
    }
  }
  return false;
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(12000);
  try {
    var data = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    var action = data.action || "";
    var props = PropertiesService.getScriptProperties();
    var repo = props.getProperty("GITHUB_REPO");
    var token = props.getProperty("GITHUB_TOKEN");

    if (action === "fetch_all") {
      return ContentService.createTextOutput(JSON.stringify(buildFetchAllPayload_(repo, token))).setMimeType(ContentService.MimeType.JSON);
    } else if (action === "ping_user" && data.user) {
      var deletedRaw = readGitHubJson_(repo, token, "deleted_users.json");
      var deletedIds = Array.isArray(deletedRaw) ? deletedRaw : [];
      if (isUserInDeletedList_(data.user, deletedIds)) {
        return ContentService.createTextOutput(JSON.stringify({ ok: false, deleted: true })).setMimeType(ContentService.MimeType.JSON);
      }
      updateJsonList_(repo, token, "users.json", function(list) {
        var u = data.user;
        var idx = list.findIndex(function(item) {
          return item.profileId === u.profileId || item.deviceId === u.deviceId;
        });
        if (idx >= 0) {
          u.role = list[idx].role || u.role;
          u.isBlocked = !!list[idx].isBlocked;
          list[idx] = u;
        } else {
          list.unshift(u);
        }
        return list;
      });
    } else if (action === "user_delete") {
      var idsToDelete = [];
      if (data.profileId) idsToDelete.push(String(data.profileId));
      if (data.deviceId) idsToDelete.push(String(data.deviceId));
      if (Array.isArray(data.linkedDeviceIds)) {
        data.linkedDeviceIds.forEach(function(id) { if (id) idsToDelete.push(String(id)); });
      }
      updateJsonList_(repo, token, "deleted_users.json", function(list) {
        return addUniqueIds_(list, idsToDelete);
      });
      updateJsonList_(repo, token, "users.json", function(list) {
        return list.filter(function(item) {
          return !isUserInDeletedList_(item, idsToDelete);
        });
      });
      return ContentService.createTextOutput(JSON.stringify({ ok: true, deleted: true })).setMimeType(ContentService.MimeType.JSON);
    } else if (action === "users_replace" && Array.isArray(data.users)) {
      var deletedForReplace = Array.isArray(readGitHubJson_(repo, token, "deleted_users.json")) ? readGitHubJson_(repo, token, "deleted_users.json") : [];
      if (Array.isArray(data.deletedIds) && data.deletedIds.length > 0) {
        deletedForReplace = addUniqueIds_(deletedForReplace, data.deletedIds);
        writeGitHubJson_(repo, token, "deleted_users.json", deletedForReplace, "Update deleted_users.json");
      }
      var cleanUsers = data.users.filter(function(item) {
        return !isUserInDeletedList_(item, deletedForReplace);
      });
      writeGitHubJson_(repo, token, "users.json", cleanUsers, "Update users roster");
    } else if (action === "task_claim" && data.taskId && data.assigneeProfileId) {
      var claimResult = { ok: true, conflict: false, task: null };
      updateJsonList_(repo, token, "tasks.json", function(list) {
        var idx = list.findIndex(function(t) { return t.id === data.taskId; });
        if (idx < 0) {
          claimResult = { ok: false, conflict: true, error: "Задача была удалена" };
          return list;
        }
        var cur = list[idx];
        if (cur.status !== "Свободна" && cur.assigneeProfileId && cur.assigneeProfileId !== data.assigneeProfileId) {
          claimResult = { ok: false, conflict: true, task: cur, error: "Задачу уже взял " + (cur.assigneeNickname || "другой боец") };
          return list;
        }
        cur.status = "Взял";
        cur.assigneeProfileId = data.assigneeProfileId;
        cur.assigneeNickname = data.assigneeNickname || "";
        cur.updatedAtMs = Date.now();
        list[idx] = cur;
        claimResult.task = cur;
        return list;
      });
      return ContentService.createTextOutput(JSON.stringify(claimResult)).setMimeType(ContentService.MimeType.JSON);
    } else if (action === "task_review_update" && data.task) {
      var reviewRes = { ok: true, conflict: false, task: null };
      updateJsonList_(repo, token, "tasks.json", function(list) {
        var idx = list.findIndex(function(t) { return t.id === data.task.id; });
        if (idx < 0) {
          list.unshift(data.task);
          reviewRes.task = data.task;
          return list;
        }
        var cur = list[idx];
        if (data.expectedVersion && Number(cur.submissionVersion || 0) !== Number(data.expectedVersion)) {
          reviewRes = { ok: false, conflict: true, task: cur, error: "Статус сдачи уже обновился" };
          return list;
        }
        list[idx] = data.task;
        reviewRes.task = data.task;
        return list;
      });
      return ContentService.createTextOutput(JSON.stringify(reviewRes)).setMimeType(ContentService.MimeType.JSON);
    } else if (action === "task_update" && data.task) {
      updateJsonList_(repo, token, "tasks.json", function(list) {
        var idx = list.findIndex(function(t) { return t.id === data.task.id; });
        if (idx >= 0) list[idx] = data.task;
        else list.unshift(data.task);
        return list;
      });
    } else if (action === "task_delete" && data.taskId) {
      updateJsonList_(repo, token, "tasks.json", function(list) {
        return list.filter(function(t) { return t.id !== data.taskId; });
      });
    } else if (action === "songs_replace" && Array.isArray(data.songs)) {
      writeGitHubJson_(repo, token, "songs.json", data.songs, "Update songs.json");
    } else if (action === "guides_replace" && Array.isArray(data.guides)) {
      writeGitHubJson_(repo, token, "guides.json", data.guides, "Update guides.json");
    } else if (action === "video_guides_replace" && Array.isArray(data.videoGuides)) {
      writeGitHubJson_(repo, token, "video_guides.json", data.videoGuides, "Update video_guides.json");
    } else if (action === "ideas_replace" && Array.isArray(data.ideas)) {
      writeGitHubJson_(repo, token, "ideas.json", data.ideas, "Update ideas.json");
    } else if (action === "polls_replace" && Array.isArray(data.polls)) {
      writeGitHubJson_(repo, token, "polls.json", data.polls, "Update polls.json");
    } else if (action === "template_publish" && data.template && data.template.id) {
      var tplId = String(data.template.id || "");
      if (!/^custom_(png|grid)_\\d{1,16}$/.test(tplId)) {
        return ContentService.createTextOutput(JSON.stringify({ ok: false, error: "Некорректный ID официального шаблона" })).setMimeType(ContentService.MimeType.JSON);
      }
      writeGitHubJson_(repo, token, "templates/" + tplId + ".json", data.template, "Publish official template " + tplId);
      return ContentService.createTextOutput(JSON.stringify({ ok: true, id: tplId })).setMimeType(ContentService.MimeType.JSON);
    } else if (action === "template_get" && data.templateId) {
      var reqTplId = String(data.templateId || "");
      if (!/^custom_(png|grid)_\\d{1,16}$/.test(reqTplId)) {
        return ContentService.createTextOutput(JSON.stringify({ ok: false, error: "Некорректный ID шаблона" })).setMimeType(ContentService.MimeType.JSON);
      }
      var tplObj = readGitHubJson_(repo, token, "templates/" + reqTplId + ".json");
      return ContentService.createTextOutput(JSON.stringify({ ok: !!tplObj, template: tplObj || null })).setMimeType(ContentService.MimeType.JSON);
    } else if (action === "announcement_push" && data.announcement) {
      var manifest = readGitHubJson_(repo, token, "manifest.json") || {};
      var existingAnn = Array.isArray(manifest.announcements) ? manifest.announcements : [];
      existingAnn.unshift(data.announcement);
      manifest.announcements = existingAnn.slice(0, 30);
      writeGitHubJson_(repo, token, "manifest.json", manifest, "Push announcement");
    } else if (action === "publish_vk_deferred") {
      var vkRes = publishToVkDeferred_(props, data.text || "", data.imageBase64 || "", data.author || "");
      return ContentService.createTextOutput(JSON.stringify(vkRes)).setMimeType(ContentService.MimeType.JSON);
    }

    return ContentService.createTextOutput(JSON.stringify({ ok: true })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ ok: false, error: String(err) })).setMimeType(ContentService.MimeType.JSON);
  } finally {
    lock.releaseLock();
  }
}

function publishToVkDeferred_(props, postText, imageBase64, author) {
  var vkToken = props.getProperty("VK_TOKEN");
  var groupIdRaw = props.getProperty("VK_GROUP_ID"); // например -123456789
  if (!vkToken || !groupIdRaw) {
    return { ok: false, error: "Не заданы VK_TOKEN или VK_GROUP_ID в свойствах Google Script" };
  }
  var absGroupId = String(groupIdRaw).replace("-", "");
  var attachments = "";

  if (imageBase64) {
    var cleanB64 = imageBase64.replace(/^data:image\\/[a-zA-Z+]+;base64,/, "");
    var uploadUrlResp = UrlFetchApp.fetch("https://api.vk.com/method/photos.getWallUploadServer?group_id=" + absGroupId + "&v=5.131&access_token=" + encodeURIComponent(vkToken));
    var uploadServer = JSON.parse(uploadUrlResp.getContentText()).response;
    var blob = Utilities.newBlob(Utilities.base64Decode(cleanB64), "image/jpeg", "avanpost.jpg");
    var upResp = UrlFetchApp.fetch(uploadServer.upload_url, { method: "post", payload: { photo: blob } });
    var upData = JSON.parse(upResp.getContentText());
    var saveResp = UrlFetchApp.fetch("https://api.vk.com/method/photos.saveWallPhoto", {
      method: "post",
      payload: {
        group_id: absGroupId,
        photo: upData.photo,
        server: upData.server,
        hash: upData.hash,
        v: "5.131",
        access_token: vkToken
      }
    });
    var saved = JSON.parse(saveResp.getContentText()).response[0];
    attachments = "photo" + saved.owner_id + "_" + saved.id;
  }

  var publishDate = Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60; // +30 дней (в отложку)
  var fullMessage = postText + (author ? "\\n\\n[Черновик • " + author + "]" : "");
  var postResp = UrlFetchApp.fetch("https://api.vk.com/method/wall.post", {
    method: "post",
    payload: {
      owner_id: groupIdRaw,
      from_group: "1",
      message: fullMessage,
      attachments: attachments,
      publish_date: String(publishDate),
      v: "5.131",
      access_token: vkToken
    }
  });
  var postJson = JSON.parse(postResp.getContentText());
  if (postJson.error) return { ok: false, error: postJson.error.error_msg };
  return { ok: true, postId: postJson.response.post_id };
}

function readGitHubJson_(repo, token, path) {
  var url = "https://api.github.com/repos/" + repo + "/contents/" + path;
  var resp = UrlFetchApp.fetch(url, {
    headers: { "Authorization": "Bearer " + token, "Accept": "application/vnd.github+json" },
    muteHttpExceptions: true
  });
  if (resp.getResponseCode() !== 200) return null;
  var body = JSON.parse(resp.getContentText());
  var decoded = Utilities.newBlob(Utilities.base64Decode(body.content.replace(/\\n/g, ""))).getDataAsString("UTF-8");
  return JSON.parse(decoded || "null");
}

function writeGitHubJson_(repo, token, path, data, msg) {
  var url = "https://api.github.com/repos/" + repo + "/contents/" + path;
  var headers = { "Authorization": "Bearer " + token, "Accept": "application/vnd.github+json" };
  var resp = UrlFetchApp.fetch(url, { headers: headers, muteHttpExceptions: true });
  var sha = resp.getResponseCode() === 200 ? JSON.parse(resp.getContentText()).sha : null;
  var payload = {
    message: msg || ("Avanpost update " + path),
    content: Utilities.base64Encode(JSON.stringify(data, null, 2), Utilities.Charset.UTF_8)
  };
  if (sha) payload.sha = sha;
  UrlFetchApp.fetch(url, { method: "put", contentType: "application/json", headers: headers, payload: JSON.stringify(payload) });
}

function updateJsonList_(repo, token, path, mutator) {
  var current = readGitHubJson_(repo, token, path);
  var list = Array.isArray(current) ? current : [];
  var nextList = mutator(list);
  writeGitHubJson_(repo, token, path, nextList, "Avanpost bridge update " + path);
}`;
