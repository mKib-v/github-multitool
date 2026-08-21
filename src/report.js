'use strict';

/**
 * Генератор красивых HTML-отчётов (без внешних зависимостей).
 */

const fs = require('fs');
const path = require('path');
const { languageColor } = require('./utils');

const CSS = `
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: -apple-system, 'Segoe UI', Roboto, sans-serif; background: #0d1117; color: #c9d1d9; padding: 32px; }
.container { max-width: 960px; margin: 0 auto; }
h1 { font-size: 28px; margin-bottom: 4px; color: #fff; }
h2 { font-size: 20px; margin: 32px 0 12px; color: #58a6ff; border-bottom: 1px solid #21262d; padding-bottom: 8px; }
.sub { color: #8b949e; margin-bottom: 24px; font-size: 14px; }
.card { background: #161b22; border: 1px solid #21262d; border-radius: 8px; padding: 16px; margin-bottom: 12px; }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 12px; }
.stat { text-align: center; padding: 20px 12px; }
.stat .num { font-size: 32px; font-weight: 700; color: #58a6ff; }
.stat .lbl { color: #8b949e; font-size: 13px; margin-top: 4px; }
.repo h3 { font-size: 16px; }
.repo h3 a { color: #58a6ff; text-decoration: none; }
.repo h3 a:hover { text-decoration: underline; }
.repo .desc { color: #8b949e; font-size: 13px; margin: 6px 0; }
.meta { color: #8b949e; font-size: 12px; display: flex; gap: 14px; flex-wrap: wrap; }
.badge { display: inline-block; padding: 2px 8px; border-radius: 12px; font-size: 12px; background: #21262d; color: #c9d1d9; margin-right: 6px; }
.lang-dot { display: inline-block; width: 10px; height: 10px; border-radius: 50%; margin-right: 4px; vertical-align: middle; }
table { width: 100%; border-collapse: collapse; font-size: 14px; }
th { text-align: left; color: #8b949e; font-weight: 600; padding: 8px; border-bottom: 1px solid #21262d; }
td { padding: 10px 8px; border-bottom: 1px solid #21262d; vertical-align: top; }
a { color: #58a6ff; }
.footer { margin-top: 40px; color: #484f58; font-size: 12px; text-align: center; }
.tag-open { color: #3fb950; } .tag-closed { color: #f85149; }
.status { display: inline-block; padding: 2px 10px; border-radius: 12px; font-size: 12px; font-weight: 600; }
.status.open { background: rgba(63,185,80,.15); color: #3fb950; }
.status.closed { background: rgba(248,81,73,.15); color: #f85149; }
.status.merged { background: rgba(163,113,247,.15); color: #a371f7; }
`;

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function wrap(title, subtitle, bodyHtml) {
  return `<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(title)}</title>
<style>${CSS}</style>
</head>
<body>
<div class="container">
  <h1>${esc(title)}</h1>
  <div class="sub">${esc(subtitle)} · сгенерировано github-multitool · ${new Date().toLocaleString('ru-RU')}</div>
  ${bodyHtml}
  <div class="footer">Создано с 🛠 github-multitool</div>
</div>
</body>
</html>`;
}

function repoCard(r) {
  const lang = r.language;
  return `<div class="card repo">
  <h3><a href="${esc(r.html_url)}">${esc(r.full_name)}</a> ${r.fork ? '<span class="badge">fork</span>' : ''}</h3>
  ${r.description ? `<div class="desc">${esc(r.description)}</div>` : ''}
  <div class="meta">
    ${lang ? `<span><span class="lang-dot" style="background:${languageColor(lang)}"></span>${esc(lang)}</span>` : ''}
    <span>⭐ ${r.stargazers_count ?? 0}</span>
    <span>⑂ ${r.forks_count ?? 0}</span>
    <span>👁 ${r.watchers_count ?? 0}</span>
    <span>🐛 ${r.open_issues_count ?? 0}</span>
    <span>${r.updated_at ? 'обновлён ' + esc(String(r.updated_at).slice(0, 10)) : ''}</span>
  </div>
</div>`;
}

function writeReport(reportName, title, subtitle, bodyHtml) {
  const file = `report-${reportName}.html`;
  fs.writeFileSync(path.join(process.cwd(), file), wrap(title, subtitle, bodyHtml));
  return file;
}

module.exports = { esc, wrap, repoCard, writeReport };
