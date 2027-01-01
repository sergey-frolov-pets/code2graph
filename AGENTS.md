# AGENTS.md — code2graph

Лимит 80 строк. Глобальные правила — `~/.picoclaw/workspace/AGENT.md`.
Карточка проекта — `projects/code2graph/CONTEXT.md`. Индекс кода —
`python3 ~/.picoclaw/workspace/scripts/repo_index.py find code2graph "<слова>"`.

## Установка и проверки

```bash
npm ci
npm run typecheck:all      # vue-tsc + server tsc + packages/mcp
npm run test:all           # vitest: root, server, packages/mcp
npm run build              # vue-tsc --noEmit && vite build && build-single-html
```

Точечные: `npm run test:ext` (расширения Mermaid), `npm run lint`, `npm run golden:check`
(сравнение golden-наборов; `golden:update` — только осознанно).

## Структура

- `src/` — SPA (Vue 3, Vite, TS). `server/` — Node/TS-сервис. `packages/mcp/` — MCP-сервер.
- `apps/billing-admin/` — админка биллинга. `sandbox/` — песочница, скрипты golden.
- `deploy/`, `Dockerfile` — выкладка. `dist/` — артефакты сборки.

## Границы

- `scripts/copy-*.mjs` и вендорные копии (`public/`, `src/services/mermaid/ext`) — генерируются
  `prebuild`; руками не править, обновлять через `ext:refresh` (+ `ext:refresh:verify`).
- `dist-analýze/`, `dist-before/` — локальные сравнения, не код, в коммит не тащить.
- Бейдж и gate качества SVG в панели предпросмотра откатены (`0f20857d`); не возвращать без запроса.

## Ветки и коммиты

- `bash ~/.picoclaw/workspace/scripts/session_branch.sh check code2graph` → `start code2graph <тема>`,
  дерево `/root/work/code2graph-<тема>`. В чужом дереве не править.
- Одна тема — один коммит; сообщение по существу (`feat|fix|revert(область): ...`).
- Правки >3 или файл >200 строк — через `patch_review.py diff|apply`.

## Отчёт

Файлы, проверки (какие скрипты прогнаны и что показали), что осталось. Перед отчётом —
`check_code.py` по изменённым файлам.
