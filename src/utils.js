'use strict';

/**
 * Общие утилиты: цвета, форматирование, вывод, ошибки.
 */

const COLORS = {
  reset: '\x1b[0m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  magenta: '\x1b[35m',
  cyan: '\x1b[36m',
  dim: '\x1b[2m',
  bold: '\x1b[1m'
};

const noColor = process.env.NO_COLOR !== undefined || !process.stdout.isTTY;

function color(text, c) {
  if (noColor) return text;
  const code = COLORS[c] || '';
  return code + text + COLORS.reset;
}

function ok(msg)   { console.log(color('✓ ' + msg, 'green')); }
function info(msg) { console.log(color('ℹ ' + msg, 'cyan')); }
function warn(msg) { console.log(color('⚠ ' + msg, 'yellow')); }
function error(msg){ console.log(color('✖ ' + msg, 'red')); }
function title(msg){ console.log(color(color(msg, 'bold'), 'blue')); }
function dim(msg)  { console.log(color(msg, 'dim')); }

function prettyNumber(n) {
  if (n === undefined || n === null) return '—';
  return n.toLocaleString('en-US');
}

function prettyBytes(n) {
  if (n === undefined || n === null) return '—';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  let v = n;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return v.toFixed(v >= 10 || i === 0 ? 0 : 1) + ' ' + units[i];
}

function prettyDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleDateString('ru-RU', { year: 'numeric', month: 'short', day: 'numeric' }) +
    ' ' + d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
}

function relativeTime(iso) {
  if (!iso) return '—';
  const diff = Date.now() - new Date(iso).getTime();
  const sec = Math.floor(diff / 1000);
  if (sec < 60) return sec + 's назад';
  const min = Math.floor(sec / 60);
  if (min < 60) return min + 'm назад';
  const hr = Math.floor(min / 60);
  if (hr < 24) return hr + 'h назад';
  const days = Math.floor(hr / 24);
  if (days < 30) return days + 'd назад';
  const months = Math.floor(days / 30);
  if (months < 12) return months + 'mo назад';
  return Math.floor(months / 12) + 'y назад';
}

function truncate(s, max = 80) {
  if (!s) return '';
  s = String(s).replace(/\s+/g, ' ').trim();
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
}

function bar(value, max, width = 20) {
  if (!max) return color('∅', 'dim');
  const filled = Math.round((value / max) * width);
  const empty = Math.max(0, width - filled);
  return color('█'.repeat(filled), 'green') + color('░'.repeat(empty), 'dim');
}

function languageColor(lang) {
  const map = {
    JavaScript: '#f1e05a', TypeScript: '#3178c6', Python: '#3572A5', Java: '#b07219',
    'C++': '#f34b7d', C: '#555555', 'C#': '#178600', Go: '#00ADD8', Rust: '#dea584',
    Ruby: '#701516', PHP: '#4F5D95', Swift: '#F05138', Kotlin: '#A97BFF', Dart: '#00B4AB',
    HTML: '#e34c26', CSS: '#563d7c', Shell: '#89e051', Vue: '#41b883', 'Jupyter Notebook': '#DA5B0B'
  };
  return map[lang] || '#8b949e';
}

function repoUrl(owner, repo) {
  return `https://github.com/${owner}/${repo}`;
}

function pick(obj, keys) {
  const out = {};
  for (const k of keys) if (obj[k] !== undefined) out[k] = obj[k];
  return out;
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

module.exports = {
  color, ok, info, warn, error, title, dim,
  prettyNumber, prettyBytes, prettyDate, relativeTime,
  truncate, bar, languageColor, repoUrl, pick, sleep
};
