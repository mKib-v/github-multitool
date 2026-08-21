'use strict';

/**
 * Генераторы полезных файлов: README, .gitignore, LICENSE, ISSUE_TEMPLATE, SECURITY, CONTRIBUTING.
 * Всё создаётся без обращений к API — работает без токена.
 */

const fs = require('fs');
const path = require('path');

const GITIGNORE = `# Зависимости
node_modules/
vendor/
__pycache__/
*.pyc

# Сборки и артефакты
dist/
build/
out/
*.class
*.o
*.exe
*.dll
*.so

# Окружение и секреты
.env
.env.*
!.env.example
*.pem
*.key
*.p12

# Логи
*.log
npm-debug.log*
yarn-debug.log*
pnpm-debug.log*

# Системное
.DS_Store
Thumbs.db
.idea/
.vscode/
*.swp
*.swo

# Тесты и покрытие
coverage/
.nyc_output/
junit.xml

# IDE
*.iml
.project
.classpath

# OSX
.DS_Store
.AppleDouble
.LSOverride

# Windows
desktop.ini
`;

const ISSUE_TEMPLATE_BUG = `---
name: "🐛 Bug report"
about: "Сообщить об ошибке"
title: "bug: "
labels: bug
---

**Опишите ошибку**
Чёткое описание проблемы.

**Как воспроизвести**
1. Шаги...
2. ...

**Ожидаемое поведение**
Что должно было произойти.

**Окружение**
- ОС: [e.g. Ubuntu 22.04]
- Версия: [e.g. 1.0.0]
`;

const ISSUE_TEMPLATE_FEATURE = `---
name: "✨ Feature request"
about: "Предложить новую функцию"
title: "feat: "
labels: enhancement
---

**Проблема, которую решает функция**
...

**Предлагаемое решение**
...

**Альтернативы**
...

**Дополнительный контекст**
...
`;

const SECURITY = `# Политика безопасности

## Поддерживаемые версии

| Версия | Поддержка |
| ------ | --------- |
| 1.x   | ✅        |

## Сообщение об уязвимости

Пожалуйста, НЕ создавайте публичный issue для уязвимостей.

Напишите приватно на: security@example.com

Ожидайте ответ в течение 72 часов.`;

module.exports = { GITIGNORE, ISSUE_TEMPLATE_BUG, ISSUE_TEMPLATE_FEATURE, SECURITY };
