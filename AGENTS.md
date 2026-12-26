# AGENTS.md — Инструкция для всех ИИ-ассистентов проекта «АВАНПОСТ»

## 1. О проекте
- **Название:** АВАНПОСТ — пресс-студия и рабочий хаб ССО «Авангард» (ПГУАС, Пенза).
- **Стек:** React 19 + TypeScript + Vite 8 (`vite-plugin-pwa`) + Tailwind CSS 4 + Express (`server.ts`).
- **Язык интерфейса:** строго русский, с терминологией студенческих отрядов РСО (бойцы, кандидаты, комсостав, целина, боёвка, Штаб).

## 2. Визуальный стиль и UI
- **Цвета:** глубокий тёмный фон `#070B0D`, карточки `#0E1417`, приподнятые элементы `#151D22`, рамки `#232F36`, главный акцент `#0BFF11` и `#01A824`, предупреждения/опасность `#FF009D`, второстепенный текст `#A7B5BC`.
- **Шрифты:** `Dela Gothic One` для заголовков, `Inter` для интерфейса, `JetBrains Mono` для PIN/кодов.
- **Приоритет:** mobile-first PWA для телефонов и планшетов. Не добавляй в UI технические логи, телеметрию и лишние статус-панели.

## 3. Архитектура данных (КРИТИЧНО)
- **База данных отряда** хранится НЕ на хостинге, а в отдельном GitHub-репозитории `DimDim1342/avanpost-hub` (`manifest.json`, `users.json`, `deleted_users.json`, `tasks.json`, `songs.json`, `guides.json`, `ideas.json`, `polls.json`).
- **Облачная запись** идёт через Google Apps Script (`gasUrl`, ссылка подтягивается из `manifest.json -> bridgeWebhookUrl`).
- **Локальный кэш:** IndexedDB и `localStorage` (`src/lib/storage.ts`) + очередь офлайн-синхронизации.
- **Идентификация и QR-перенос:** `profileId`, `deviceId`, `linkedDeviceIds`, 4-значный `pinHash`, QR-форматы `AVANPOST_INVITE_V1` и `AVANPOST_PROFILE_V1`.

## 4. Хостинг на Render (НЕ ЛОМАТЬ)
- Сайт хостится на **Render.com** с автодеплоем из ветки `main`.
- **Build Command:** `npm install --include=dev --legacy-peer-deps && npm run build`
- **Start Command:** `NODE_ENV=production npx tsx server.ts`
- **`server.ts`** при `NODE_ENV=production` раздаёт папку `dist/` и обрабатывает два обязательных роута:
  - `GET /api/health` — проверка живости сервера (используется для мониторинга 24/7, удалять нельзя).
  - `POST /api/ai/generate` — серверный прокси к ИИ (Gemini, Groq, OpenRouter, Mistral через переменные окружения).

## 5. Карта ключевых файлов (`src/`)
- `src/App.tsx` — основное состояние, вкладки, синхронизация `syncWithCloud`.
- `src/lib/cloudSync.ts` — запросы к Google Apps Script и GitHub Contents API.
- `src/lib/storage.ts` — IndexedDB, `localStorage`, очередь офлайн-синхронизации.
- `src/lib/canvasEditor.ts` и `src/components/CollageEditor.tsx` — редактор коллажей/каруселей.
- `src/data/avanpostData.ts` — встроенные шаблоны, календарь РСО/отряда, песни, гайды, промпты, шаблон GAS.
- `src/components/AuthGateScreen.tsx` и `src/components/QrModal.tsx` — вход, QR-сканер и перенос профиля.
- `src/components/TasksHubScreen.tsx`, `TemplatesScreen.tsx`, `AiChatScreen.tsx`, `MaterialsScreen.tsx`, `Modals.tsx`.

## 6. Правила параллельной работы для разных нейросетей
1. **Единственная точка правды — ветка `main`.** Перед любой правкой читай актуальные файлы из `main`, не опирайся на старый контекст.
2. **Разделение задач:**
   - Сложная логика, синхронизация, `server.ts`, баги → **Google Jules / Codex / Cline**.
   - Дизайн, кнопки, тексты, модалки → **Bolt.new / GitHub Copilot**.
3. **Ограничения:**
   - Делай точечные правки только под поставленную задачу; не переписывай целиком работающие модули.
   - Не вставляй API-ключи, токены GitHub и пароли в клиентский код (`src/`).
   - Не удаляй `server.ts`, `vite.config.ts` и рабочие зависимости в `package.json`.
   - По возможности проверяй типы (`npm run lint`) и сборку (`npm run build`).
   - После крупного обновления кратко обнови блок «Текущее состояние» ниже (2–3 строки).

## 7. Текущее состояние проекта
- Администратор публикует свои PNG-рамки и сетки через template_publish в Code.gs. Каждый официальный шаблон хранится отдельно в templates/ репозитория Штаба.
- При синхронизации бойцы получают список шаблонов и скачивают недостающие через template_get. Для публикации требуется обновить развёртывание Code.gs.
- Сайт успешно развёрнут на Render.com, сборка и `/api/health` работают.
- Скрипт синхронизации вынесен в Google Apps Script (без автопостинга в ВК).
- Локальная версия использует Code.gs и VITE_ROSTER_URL для входа по PIN и управления составом. Регистрация по JOIN_PHRASE или одноразовому приглашению. Проверка ролей выполняется на сервере.
- Для первого администратора создайте одноразовый код в activate:<profileId> (случайная строка от 20 символов). Сверьте проект с рабочим развёртыванием перед публикацией.
