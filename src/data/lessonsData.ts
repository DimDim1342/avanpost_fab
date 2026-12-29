import { UserRole } from '../types';

export interface GuideStep {
  id: string;
  title: string;
  text: string;
  targetSelector?: string; // CSS / [data-guide="..."]
  fallbackPath?: string;
  durationMs: number;
  sceneVariant:
    | 'PICK_PHOTOS'
    | 'PICK_FRAME'
    | 'ADJUST_FRAME'
    | 'EXPORT_FILE'
    | 'AI_FORM'
    | 'AI_TO_COLLAGE'
    | 'TASK_FREE'
    | 'TASK_SUBMIT'
    | 'PIN_LOGIN'
    | 'QR_TRANSFER'
    | 'INSTALL_PWA'
    | 'PUSH_ENABLE'
    | 'STAFF_REVIEW';
}

export interface LessonCatalogItem {
  id: string;
  version: number;
  title: string;
  category: 'START' | 'CREATE' | 'AI' | 'TASKS' | 'AUTH' | 'PWA' | 'STAFF';
  subtitle: string;
  roles: UserRole[];
  launchPoint: string;
  videoChapterId?: string;
  steps: GuideStep[];
}

export interface VideoChapterRef {
  id: string;
  title: string;
  timeSec: number;
  timeLabel: string;
  legacyUiWarning: boolean;
  linkedLessonId: string;
}

export interface DailyTipItem {
  id: string;
  text: string;
  actionLabel: string;
  lessonId?: string;
  targetTab?: 'HOME' | 'CREATE' | 'TASKS' | 'MATERIALS';
  requiresRole?: UserRole[];
}

export interface WhatsNewItem {
  featureKey: string;
  version: string;
  title: string;
  description: string;
  ctaLabel: string;
  targetTab?: 'HOME' | 'CREATE' | 'TASKS' | 'MATERIALS';
  lessonId?: string;
}

export const VIDEO_GUIDE_CHAPTERS: VideoChapterRef[] = [
  { id: 'ch_first_login', title: 'Первый вход и PIN', timeSec: 0, timeLabel: '00:00', legacyUiWarning: true, linkedLessonId: 'relogin_pin' },
  { id: 'ch_push', title: 'Уведомления на телефоне', timeSec: 45, timeLabel: '00:45', legacyUiWarning: true, linkedLessonId: 'push_android' },
  { id: 'ch_lite_pro', title: 'Режимы Лайт и Про', timeSec: 92, timeLabel: '01:32', legacyUiWarning: true, linkedLessonId: 'first_collage' },
  { id: 'ch_editor', title: 'Редактор коллажей и каруселей', timeSec: 138, timeLabel: '02:18', legacyUiWarning: false, linkedLessonId: 'photo_frame' },
  { id: 'ch_png', title: 'Загрузка PNG-рамки', timeSec: 210, timeLabel: '03:30', legacyUiWarning: false, linkedLessonId: 'staff_frame' },
  { id: 'ch_ai', title: 'Помощник пресс-службы (ИИ)', timeSec: 265, timeLabel: '04:25', legacyUiWarning: true, linkedLessonId: 'ai_post' },
  { id: 'ch_tasks', title: 'Задачи и календарь', timeSec: 330, timeLabel: '05:30', legacyUiWarning: false, linkedLessonId: 'take_task' },
  { id: 'ch_staff', title: 'Управление Штабом и QR', timeSec: 405, timeLabel: '06:45', legacyUiWarning: false, linkedLessonId: 'transfer_qr' },
];

export const LESSONS_CATALOG: LessonCatalogItem[] = [
  {
    id: 'first_collage',
    version: 2,
    title: 'Первый коллаж',
    category: 'START',
    subtitle: 'От выбора фото до готового файла за 4 шага',
    roles: ['MEMBER', 'TRUSTED', 'ADMIN'],
    launchPoint: 'Главная · Создать · Материалы',
    videoChapterId: 'ch_editor',
    steps: [
      {
        id: 'fc_1',
        title: 'Открой «Коллаж»',
        text: 'Нажми «Коллаж» и отметь от 1 до 9 фотографий из галереи. Порядок можно сразу поправить.',
        targetSelector: '[data-guide="create-collage"]',
        fallbackPath: 'Нижнее меню → Создать → Коллаж',
        durationMs: 2000,
        sceneVariant: 'PICK_PHOTOS',
      },
      {
        id: 'fc_2',
        title: 'Выбери рамку отряда',
        text: 'В разделе «Все шаблоны» собраны фирменные рамки отряда и конструктор сеток под нужное число снимков.',
        targetSelector: '[data-guide="create-all-templates"]',
        fallbackPath: 'Создать → Все шаблоны',
        durationMs: 2500,
        sceneVariant: 'PICK_FRAME',
      },
      {
        id: 'fc_3',
        title: 'Поправь кадр и сохрани',
        text: 'Все черновики сохраняются в «Мои проекты» — можно вернуться к любому кадру и поправить его.',
        targetSelector: '[data-guide="create-projects"]',
        fallbackPath: 'Создать → Мои проекты',
        durationMs: 2500,
        sceneVariant: 'ADJUST_FRAME',
      },
      {
        id: 'fc_4',
        title: 'Выгрузи в телефон',
        text: 'На шаге 3 нажми «Сохранить фото» или «Готово и экспорт» в редакторе, чтобы скачать файл для ВК.',
        targetSelector: '[data-guide="nav-create"]',
        fallbackPath: 'Мастер (шаг 3) → Сохранить фото',
        durationMs: 2000,
        sceneVariant: 'EXPORT_FILE',
      },
    ],
  },
  {
    id: 'photo_frame',
    version: 1,
    title: 'Фото в рамке',
    category: 'CREATE',
    subtitle: 'Точное кадрирование, зум и проверка краёв',
    roles: ['MEMBER', 'TRUSTED', 'ADMIN'],
    launchPoint: 'Создать · Редактор',
    videoChapterId: 'ch_editor',
    steps: [
      { id: 'pf_1', title: 'Коснись фото', text: 'Выбери нужное окно на холсте нажатием.', durationMs: 2000, sceneVariant: 'PICK_PHOTOS' },
      { id: 'pf_2', title: 'Сдвинь одним пальцем', text: 'Перетащи кадр, чтобы лица бойцов не упирались в край.', durationMs: 2300, sceneVariant: 'ADJUST_FRAME' },
      { id: 'pf_3', title: 'Увеличь масштаб', text: 'Ползунок зума или жест двумя пальцами приближает деталь.', durationMs: 2200, sceneVariant: 'ADJUST_FRAME' },
      { id: 'pf_4', title: 'Проверь края', text: 'Убедись, что нет пустых полос и надписи читаются.', durationMs: 2000, sceneVariant: 'EXPORT_FILE' },
    ],
  },
  {
    id: 'vk_carousel',
    version: 1,
    title: 'Карусель для ВК',
    category: 'CREATE',
    subtitle: 'Несколько слайдов с бесшовными стыками',
    roles: ['MEMBER', 'TRUSTED', 'ADMIN'],
    launchPoint: 'Создать → Карусель',
    videoChapterId: 'ch_editor',
    steps: [
      { id: 'vc_1', title: 'Выбери слайды', text: 'Укажи от 2 до 5 слайдов 4:5 или 1:1 под историю.', durationMs: 2200, sceneVariant: 'PICK_FRAME' },
      { id: 'vc_2', title: 'Расставь фото', text: 'Заполни кадры в нужном порядке слева направо.', durationMs: 2200, sceneVariant: 'PICK_PHOTOS' },
      { id: 'vc_3', title: 'Пролистай стыки', text: 'Проверь границы слайдов перед экспортом.', durationMs: 2200, sceneVariant: 'ADJUST_FRAME' },
      { id: 'vc_4', title: 'Сохрани по порядку', text: 'Сохрани все слайды разом или по одному с номерами.', durationMs: 2200, sceneVariant: 'EXPORT_FILE' },
    ],
  },
  {
    id: 'ai_post',
    version: 1,
    title: 'Пост с ИИ',
    category: 'AI',
    subtitle: 'Живой текст поста и 5 треков за минуту',
    roles: ['MEMBER', 'TRUSTED', 'ADMIN'],
    launchPoint: 'Главная · Создать → Написать пост',
    videoChapterId: 'ch_ai',
    steps: [
      { id: 'ai_1', title: 'Выбери «Написать пост»', text: 'Открой помощника с Главной или из вкладки «Создать».', targetSelector: '[data-guide="quick-ai"]', durationMs: 2000, sceneVariant: 'AI_FORM' },
      { id: 'ai_2', title: 'Введи факты', text: 'Напиши, что произошло и кто участвовал — без выдумки.', durationMs: 2300, sceneVariant: 'AI_FORM' },
      { id: 'ai_3', title: 'Задай тон', text: 'Выбери подачу: Официально, Живо или Юмор.', durationMs: 2000, sceneVariant: 'AI_FORM' },
      { id: 'ai_4', title: 'Проверь и скопируй', text: 'Сократи при необходимости и скопируй чистый текст без треков.', durationMs: 2200, sceneVariant: 'AI_TO_COLLAGE' },
    ],
  },
  {
    id: 'text_to_collage',
    version: 1,
    title: 'Из текста в коллаж',
    category: 'AI',
    subtitle: 'Перенос заголовка или подписи прямо на макет',
    roles: ['MEMBER', 'TRUSTED', 'ADMIN'],
    launchPoint: 'Помощник пресс-службы',
    videoChapterId: 'ch_ai',
    steps: [
      { id: 'tc_1', title: 'Выбери фрагмент', text: 'Нажми «В коллаж» под готовым постом.', durationMs: 2200, sceneVariant: 'AI_TO_COLLAGE' },
      { id: 'tc_2', title: 'Открой проект', text: 'Выбери текущий черновик или создай новый макет.', durationMs: 2200, sceneVariant: 'PICK_FRAME' },
      { id: 'tc_3', title: 'Размести текст', text: 'Подвигай заголовок на свободную зону снимка.', durationMs: 2200, sceneVariant: 'ADJUST_FRAME' },
      { id: 'tc_4', title: 'Сохрани', text: 'Сохрани проект и выгрузи картинку в телефон.', durationMs: 2000, sceneVariant: 'EXPORT_FILE' },
    ],
  },
  {
    id: 'take_task',
    version: 1,
    title: 'Взять задание',
    category: 'TASKS',
    subtitle: 'Как найти свободную задачу и забрать в работу',
    roles: ['MEMBER', 'TRUSTED', 'ADMIN'],
    launchPoint: 'Задачи → Свободные',
    videoChapterId: 'ch_tasks',
    steps: [
      { id: 'tt_1', title: 'Открой «Свободные»', text: 'Перейди в Задачи и выбери фильтр «Свободные».', targetSelector: '[data-guide="nav-tasks"]', durationMs: 2000, sceneVariant: 'TASK_FREE' },
      { id: 'tt_2', title: 'Прочитай срок', text: 'Убедись, что успеваешь до указанного дедлайна.', durationMs: 2200, sceneVariant: 'TASK_FREE' },
      { id: 'tt_3', title: 'Возьми задание', text: 'Нажми «Взять задачу» — сервер закрепит её за тобой.', durationMs: 2200, sceneVariant: 'TASK_FREE' },
      { id: 'tt_4', title: 'Найди в «Моих»', text: 'Теперь задание всегда видно на Главной и во вкладке «Мои».', durationMs: 2200, sceneVariant: 'TASK_SUBMIT' },
    ],
  },
  {
    id: 'submit_task',
    version: 1,
    title: 'Сдать работу',
    category: 'TASKS',
    subtitle: 'Прикрепление ссылки ВК и отправка на проверку',
    roles: ['MEMBER', 'TRUSTED', 'ADMIN'],
    launchPoint: 'Задачи → Мои',
    videoChapterId: 'ch_tasks',
    steps: [
      { id: 'st_1', title: 'Открой задачу', text: 'Перейди в карточку своего задания.', durationMs: 2000, sceneVariant: 'TASK_SUBMIT' },
      { id: 'st_2', title: 'Вставь ссылку', text: 'Добавь ссылку на пост или черновик ВК вручную.', durationMs: 2200, sceneVariant: 'TASK_SUBMIT' },
      { id: 'st_3', title: 'Отправь', text: 'Нажми «Отправить на проверку» или «Отметить готовой».', durationMs: 2200, sceneVariant: 'TASK_SUBMIT' },
      { id: 'st_4', title: 'Проверь статус', text: 'Если комсостав попросит правки, комментарий появится в карточке.', durationMs: 2200, sceneVariant: 'STAFF_REVIEW' },
    ],
  },
  {
    id: 'resume_project',
    version: 1,
    title: 'Вернуться в проект',
    category: 'CREATE',
    subtitle: 'Продолжение работы после перерыва или закрытия',
    roles: ['MEMBER', 'TRUSTED', 'ADMIN'],
    launchPoint: 'Главная · Создать → Мои проекты',
    steps: [
      { id: 'rp_1', title: 'Сохрани проект', text: 'Нажми «Сохранить проект» в верхней панели редактора.', durationMs: 2000, sceneVariant: 'ADJUST_FRAME' },
      { id: 'rp_2', title: 'Открой Главную', text: 'В блоке «Продолжить» появятся твои последние макеты.', targetSelector: '[data-guide="nav-home"]', durationMs: 2200, sceneVariant: 'PICK_FRAME' },
      { id: 'rp_3', title: 'Выбери миниатюру', text: 'Нажми на проект — все кадры и подписи восстановятся.', durationMs: 2200, sceneVariant: 'ADJUST_FRAME' },
    ],
  },
  {
    id: 'save_result',
    version: 1,
    title: 'Сохранить результат',
    category: 'CREATE',
    subtitle: 'Выбор формата и сохранение в галерею телефона',
    roles: ['MEMBER', 'TRUSTED', 'ADMIN'],
    launchPoint: 'Редактор → Готово и экспорт',
    steps: [
      { id: 'sr_1', title: 'Открой экспорт', text: 'Нажми «Готово и экспорт» внизу редактора.', durationMs: 2000, sceneVariant: 'EXPORT_FILE' },
      { id: 'sr_2', title: 'Выбери способ', text: 'Поделись через меню телефона или скачай каждый слайд.', durationMs: 2200, sceneVariant: 'EXPORT_FILE' },
      { id: 'sr_3', title: 'Где найти файл', text: 'Картинка сохраняется в «Загрузки» или «Фото» телефона.', durationMs: 2200, sceneVariant: 'EXPORT_FILE' },
    ],
  },
  {
    id: 'relogin_pin',
    version: 1,
    title: 'Войти снова',
    category: 'AUTH',
    subtitle: 'Быстрый возврат по PIN без повторной регистрации',
    roles: ['MEMBER', 'TRUSTED', 'ADMIN'],
    launchPoint: 'Экран входа',
    videoChapterId: 'ch_first_login',
    steps: [
      { id: 'rl_1', title: 'Знакомый профиль', text: 'После перерыва приложение узнает твой профиль на этом телефоне.', durationMs: 2200, sceneVariant: 'PIN_LOGIN' },
      { id: 'rl_2', title: 'Введи 4 цифры PIN', text: 'Укажи свой PIN — откроется Главная со всеми черновиками.', durationMs: 2200, sceneVariant: 'PIN_LOGIN' },
    ],
  },
  {
    id: 'transfer_qr',
    version: 1,
    title: 'Перенести профиль',
    category: 'AUTH',
    subtitle: 'Перенос аккаунта на новый телефон без дубля',
    roles: ['MEMBER', 'TRUSTED', 'ADMIN'],
    launchPoint: 'Профиль → Перенести профиль по QR',
    videoChapterId: 'ch_staff',
    steps: [
      { id: 'tq_1', title: 'Профиль старого телефона', text: 'Открой аватарку в правом верхнем углу и выбери «Перенести по QR».', targetSelector: '[data-guide="header-profile"]', durationMs: 2200, sceneVariant: 'QR_TRANSFER' },
      { id: 'tq_2', title: 'Сканер нового телефона', text: 'На новом телефоне нажми «Сканировать QR-код» и наведи камеру.', durationMs: 2200, sceneVariant: 'QR_TRANSFER' },
      { id: 'tq_3', title: 'Действующий PIN', text: 'Подтверди свой 4-значный PIN — история и права переедут целиком.', durationMs: 2200, sceneVariant: 'PIN_LOGIN' },
    ],
  },
  {
    id: 'forgot_pin',
    version: 1,
    title: 'Забыл PIN',
    category: 'AUTH',
    subtitle: 'Восстановление через одноразовый код Штаба',
    roles: ['MEMBER', 'TRUSTED', 'ADMIN'],
    launchPoint: 'Экран входа → Забыл PIN',
    steps: [
      { id: 'fp_1', title: 'Попроси код у Штаба', text: 'Напиши админу или доверенному — он выдаст одноразовый QR.', durationMs: 2200, sceneVariant: 'QR_TRANSFER' },
      { id: 'fp_2', title: 'Отсканируй или вставь', text: 'Отсканируй QR или нажми «Ввести код вручную».', durationMs: 2200, sceneVariant: 'QR_TRANSFER' },
      { id: 'fp_3', title: 'Задай новый PIN', text: 'Введи новый PIN дважды и вернись к своим задачам.', durationMs: 2200, sceneVariant: 'PIN_LOGIN' },
    ],
  },
  {
    id: 'staff_frame',
    version: 1,
    title: 'Новая рамка Штаба',
    category: 'STAFF',
    subtitle: 'Загрузка PNG с прозрачными окнами для всего отряда',
    roles: ['TRUSTED', 'ADMIN'],
    launchPoint: 'Создать → Ещё инструменты → Загрузить PNG',
    videoChapterId: 'ch_png',
    steps: [
      { id: 'sf_1', title: 'Выбери PNG', text: 'Загрузи PNG с прозрачными вырезами под фото.', durationMs: 2200, sceneVariant: 'PICK_FRAME' },
      { id: 'sf_2', title: 'Проверь окна', text: 'Убедись, что автопоиск нашёл все прозрачные области.', durationMs: 2200, sceneVariant: 'ADJUST_FRAME' },
      { id: 'sf_3', title: 'Сохрани шаблон', text: 'Опубликуй шаблон, чтобы бойцы видели его в «Шаблонах отряда».', durationMs: 2200, sceneVariant: 'EXPORT_FILE' },
    ],
  },
  {
    id: 'install_iphone',
    version: 1,
    title: 'Установка на iPhone',
    category: 'PWA',
    subtitle: 'Safari → Поделиться → На экран Домой (Пример)',
    roles: ['MEMBER', 'TRUSTED', 'ADMIN'],
    launchPoint: 'Профиль → Установить на телефон',
    steps: [
      { id: 'ii_1', title: 'Открой в Safari', text: 'Если открыл из ВК, сначала нажми «Открыть в браузере».', durationMs: 2200, sceneVariant: 'INSTALL_PWA' },
      { id: 'ii_2', title: 'Нажми «Поделиться»', text: 'Кнопка со стрелкой вверх на нижней панели Safari.', durationMs: 2200, sceneVariant: 'INSTALL_PWA' },
      { id: 'ii_3', title: 'На экран Домой', text: 'Выбери «На экран Домой» и запускай АВАНПОСТ со значка.', durationMs: 2200, sceneVariant: 'INSTALL_PWA' },
    ],
  },
  {
    id: 'install_android',
    version: 1,
    title: 'Установка на Android',
    category: 'PWA',
    subtitle: 'Chrome → Установить приложение (Пример)',
    roles: ['MEMBER', 'TRUSTED', 'ADMIN'],
    launchPoint: 'Профиль → Установить на телефон',
    steps: [
      { id: 'ia_1', title: 'Нажми «Установить»', text: 'В профиле или меню Chrome (три точки) выбери «Установить приложение».', durationMs: 2200, sceneVariant: 'INSTALL_PWA' },
      { id: 'ia_2', title: 'Открой с экрана телефона', text: 'Иконка появится рядом с обычными приложениями и заработает офлайн.', durationMs: 2200, sceneVariant: 'INSTALL_PWA' },
    ],
  },
  {
    id: 'push_iphone',
    version: 1,
    title: 'Уведомления iPhone',
    category: 'PWA',
    subtitle: 'Только при запуске с иконки на экране «Домой» (iOS 16.4+)',
    roles: ['MEMBER', 'TRUSTED', 'ADMIN'],
    launchPoint: 'Профиль → Уведомления',
    videoChapterId: 'ch_push',
    steps: [
      { id: 'pi_1', title: 'Открой с иконки', text: 'На iOS Web Push работает только из установленной PWA.', durationMs: 2200, sceneVariant: 'INSTALL_PWA' },
      { id: 'pi_2', title: 'Разреши уведомления', text: 'В Профиле → Уведомления нажми «Включить уведомления» и подтверди.', durationMs: 2200, sceneVariant: 'PUSH_ENABLE' },
      { id: 'pi_3', title: 'Проверь доставку', text: 'Нажми «Проверить доставку» — придёт тестовое уведомление.', durationMs: 2200, sceneVariant: 'PUSH_ENABLE' },
    ],
  },
  {
    id: 'push_android',
    version: 1,
    title: 'Уведомления Android',
    category: 'PWA',
    subtitle: 'Включение напоминаний о задачах и дедлайнах',
    roles: ['MEMBER', 'TRUSTED', 'ADMIN'],
    launchPoint: 'Профиль → Уведомления',
    videoChapterId: 'ch_push',
    steps: [
      { id: 'pa_1', title: 'Открой «Уведомления»', text: 'Зайди в Профиль → Уведомления или нажми на баннер после задачи.', durationMs: 2200, sceneVariant: 'PUSH_ENABLE' },
      { id: 'pa_2', title: 'Разреши в Chrome', text: 'Нажми «Включить уведомления» и дай разрешение браузеру.', durationMs: 2200, sceneVariant: 'PUSH_ENABLE' },
      { id: 'pa_3', title: 'Тест доставки', text: 'Отметь нужные категории и нажми «Проверить доставку».', durationMs: 2200, sceneVariant: 'PUSH_ENABLE' },
    ],
  },
  {
    id: 'recover_push',
    version: 1,
    title: 'Вернуть уведомления',
    category: 'PWA',
    subtitle: 'Что делать, если случайно нажал «Запретить» (Пример)',
    roles: ['MEMBER', 'TRUSTED', 'ADMIN'],
    launchPoint: 'Профиль → Уведомления',
    steps: [
      { id: 'rpu_1', title: 'Настройки сайта / ОС', text: 'Открой значок настроек слева от адреса сайта или «Приложения → АВАНПОСТ».', durationMs: 2400, sceneVariant: 'PUSH_ENABLE' },
      { id: 'rpu_2', title: 'Включи переключатель', text: 'Переведи «Уведомления» в состояние «Разрешено».', durationMs: 2200, sceneVariant: 'PUSH_ENABLE' },
      { id: 'rpu_3', title: 'Заверши подключение', text: 'Вернись в профиль АВАНПОСТА и нажми «Завершить подключение».', durationMs: 2200, sceneVariant: 'PUSH_ENABLE' },
    ],
  },
  {
    id: 'review_work',
    version: 1,
    title: 'Проверить работу',
    category: 'STAFF',
    subtitle: 'Приёмка результата или возврат на доработку',
    roles: ['TRUSTED', 'ADMIN'],
    launchPoint: 'Главная · Задачи → На проверке',
    steps: [
      { id: 'rw_1', title: 'Открой результат', text: 'Перейди в задачу со статусом «На проверке» и посмотри ссылку ВК.', durationMs: 2200, sceneVariant: 'STAFF_REVIEW' },
      { id: 'rw_2', title: 'Прими или верни', text: 'Нажми «Принять» или опиши, что поправить, и верни на доработку.', durationMs: 2400, sceneVariant: 'STAFF_REVIEW' },
    ],
  },
];

export const DAILY_TIPS: DailyTipItem[] = [
  {
    id: 'tip_zoom',
    text: 'Двумя пальцами или ползунком внизу можно приблизить фото внутри рамки.',
    actionLabel: 'Посмотреть пример',
    lessonId: 'photo_frame',
  },
  {
    id: 'tip_draft',
    text: 'Незавершённый коллаж можно сохранить в проект и продолжить позже с Главной.',
    actionLabel: 'Посмотреть пример',
    lessonId: 'resume_project',
  },
  {
    id: 'tip_ai_collage',
    text: 'Готовый текст из Помощника пресс-службы можно сразу отправить в текущий коллаж.',
    actionLabel: 'Посмотреть пример',
    lessonId: 'text_to_collage',
  },
  {
    id: 'tip_ai_short',
    text: 'Если пост получился длинным, нажми «Короче» под ответом ИИ — стиль отряда сохранится.',
    actionLabel: 'Открыть Помощника',
    targetTab: 'CREATE',
    lessonId: 'ai_post',
  },
  {
    id: 'tip_carousel',
    text: 'Для серии снимков выбирай «Карусель» — слайды стыкуются ровно без обрезки краёв.',
    actionLabel: 'Посмотреть пример',
    lessonId: 'vk_carousel',
  },
  {
    id: 'tip_free_tasks',
    text: 'Во вкладке «Задачи → Свободные» можно забрать готовый инфоповод из календаря РСО.',
    actionLabel: 'Посмотреть пример',
    lessonId: 'take_task',
  },
  {
    id: 'tip_video_chapters',
    text: 'В «Материалах» видеогайд разбит по главам — можно сразу открыть нужный таймкод.',
    actionLabel: 'Открыть Материалы',
    targetTab: 'MATERIALS',
  },
];

export const WHATS_NEW_RELEASES: WhatsNewItem[] = [
  {
    featureKey: 'ux_studio_v3',
    version: '3.0',
    title: 'Что нового в АВАНПОСТЕ?',
    description:
      'Появилась Главная с твоей текущей задачей, быстрый 3-шаговый мастер коллажей и каруселей, а рамки теперь подбираются по числу фото.',
    ctaLabel: 'Попробовать',
    targetTab: 'CREATE',
    lessonId: 'first_collage',
  },
];
