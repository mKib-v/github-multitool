# 🛠 GitHub Multitool

**60+ команд в одном CLI для разработчиков GitHub.** Репозитории, issues, pull requests, Actions, релизы, генераторы файлов, HTML-отчёты и многое другое — без единой внешней зависимости, только Node.js.

[![License](https://img.shields.io/github/license/yourname/github-multitool)](LICENSE)
[![Node](https://img.shields.io/badge/node-%3E%3D18-green)](package.json)
![Без зависимостей](https://img.shields.io/badge/dependencies-0-brightgreen)

---

## ✨ Возможности

| Категория | Команды |
|---|---|
| 🔐 Авторизация | `auth set`, `auth remove`, `auth status` |
| 👤 Профиль и статистика | `profile`, `stats`, `events`, `report user` |
| 📦 Репозитории | `repo create/delete/view/list/search/fork/topics/rename/clone/contributors/tree` |
| 🐛 Issues | `issue create/list/close/open/view/comment/assign/search` |
| 🔀 Pull requests | `pr list/create/merge/close/review/diff/check` |
| 📝 Gists | `gist create/list/delete` |
| ⚙️ Actions | `actions list/rerun/cancel/logs` |
| 🏷 Релизы | `release create/list` |
| ⭐ Соц. функции | `star`, `unstar`, `watch`, `unwatch`, `follow`, `unfollow` |
| 📄 Генераторы файлов | `init`, `gitignore`, `readme`, `license`, `issue-templates`, `security`, `contributing`, `workflow` |
| 📊 Отчёты | `report repo`, `report user`, `report top` (HTML) |
| 🔍 Поиск и тренды | `trending`, `code search`, `contributors find` |
| 🧹 Уборка | `cleanup-branches`, `branches-delete`, `todo` |
| ⚡ Полезное | `rate-limit`, `rate-reset`, `weekly`, `badge` |

## 🚀 Установка

```bash
# 1. Склонируйте
git clone https://github.com/yourname/github-multitool.git
cd github-multitool

# 2. Сделайте команду доступной (опционально)
npm link        # или: npm install -g .
```

## 🔑 Авторизация

Получите токен: **GitHub → Settings → Developer settings → Personal access tokens → Generate new token** (нужны права `repo`, `workflow`, `gist`).

```bash
ght auth set ghp_ваш_токен     # сохранит токен в .ght-token (в .gitignore)
ght auth status                # проверка
```

> ⚠️ Никогда не публикуйте токен в коде или коммитах! Файл `.ght-token` уже в `.gitignore`.

## 📖 Примеры использования

```bash
# Создать репозиторий
ght repo create my-app --desc "Моё приложение" --private

# Найти что-нибудь интересное
ght repos search "machine learning" --lang python --stars ">500"

# Создать issue
ght issue create owner/repo "Найден баг" --body "При воспроизведении..." --label bug

# Смёржить PR squash-ом
ght pr merge owner/repo 12 --method squash

# Создать релиз
ght release create owner/repo v1.0.0 --name "Первый релиз" --notes "Много фиксов"

# Сгенерировать README и лицензию
ght readme --name my-app --desc "Крутой проект" --badges
ght license --type mit --holder "Ваше Имя"

# HTML-отчёт по репозиторию
ght report repo owner/repo     # → report-repo.html

# Тренды GitHub за неделю
ght trending --period weekly

# Удалить смёрженные ветки
ght cleanup-branches owner/repo
ght branches-delete owner/repo old-branch-1 old-branch-2
```

## 🤝 Как внести вклад

1. Форкните репозиторий
2. Создайте ветку: `git checkout -b feature/awesome`
3. Внесите изменения и добавьте команду в `COMMANDS` (src/cli.js)
4. Откройте Pull Request

## 📄 Лицензия

MIT — свободно используйте, модифицируйте и распространяйте.
