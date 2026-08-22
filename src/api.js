'use strict';

/**
 * Тонкий клиент GitHub REST API (без внешних зависимостей).
 * Поддерживает авторизацию по токену, пагинацию и rate-limit.
 */

const https = require('https');
const { loadConfig } = require('./config');
const { warn, error } = require('./utils');

class GitHubError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

function request(method, url, opts = {}) {
  const cfg = loadConfig();
  return new Promise((resolve, reject) => {
    const headers = {
      'User-Agent': cfg.userAgent,
      'Accept': 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28'
    };
    if (cfg.token) headers['Authorization'] = `Bearer ${cfg.token}`;
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
    else if (opts.rawBody !== undefined) headers['Content-Type'] = opts.contentType || 'application/octet-stream';

    const parsed = new URL(url.startsWith('http') ? url : cfg.baseUrl + url);
    const req = https.request(
      { hostname: parsed.hostname, path: parsed.pathname + parsed.search, method, headers, timeout: cfg.timeout },
      (res) => {
        let data = '';
        res.on('data', c => { data += c; });
        res.on('end', () => {
          let json = null;
          try { json = data ? JSON.parse(data) : null; } catch { json = data; }
          const remaining = res.headers['x-ratelimit-remaining'];
          if (remaining !== undefined && Number(remaining) < 50) {
            warn(`Осталось мало запросов к API: ${remaining}`);
          }
          if (res.statusCode >= 400) {
            const msg = (json && (json.message || json.error)) || `HTTP ${res.statusCode}`;
            reject(new GitHubError(res.statusCode, msg, json));
          } else {
            resolve({ status: res.statusCode, data: json, headers: res.headers });
          }
        });
      }
    );
    req.on('timeout', () => req.destroy(new Error('Таймаут запроса к API GitHub')));
    req.on('error', reject);
    if (opts.rawBody !== undefined) req.write(opts.rawBody);
    else if (opts.body !== undefined) req.write(JSON.stringify(opts.body));
    req.end();
  });
}

async function api(method, path, opts = {}) {
  let url = path;
  if (opts.params) {
    const usp = new URLSearchParams();
    for (const [k, v] of Object.entries(opts.params)) {
      if (v !== undefined && v !== null && v !== '') usp.set(k, v);
    }
    const qs = usp.toString();
    url += (url.includes('?') ? '&' : '?') + qs;
  }
  const res = await request(method, url, { body: opts.body });
  return res.data;
}

/** Получить ВСЕ страницы результата (пагинация) */
async function paginate(method, path, opts = {}, maxPages = 10) {
  const all = [];
  for (let page = 1; page <= maxPages; page++) {
    const params = { ...(opts.params || {}), per_page: opts.params?.per_page || 100, page };
    const data = await api(method, path, { ...opts, params });
    if (!Array.isArray(data)) return data;
    all.push(...data);
    if (data.length < (params.per_page || 100)) break;
  }
  return all;
}

function get(path, opts)   { return api('GET', path, opts); }
function post(path, opts)  { return api('POST', path, opts); }
function patch(path, opts) { return api('PATCH', path, opts); }
function del(path, opts)   { return api('DELETE', path, opts); }
function put(path, opts)   { return api('PUT', path, opts); }

function checkToken() {
  const cfg = loadConfig();
  if (!cfg.token) {
    error('Токен GitHub не найден.');
    console.log('\nКак получить токен:');
    console.log('  1. GitHub → Settings → Developer settings → Personal access tokens');
    console.log('  2. Generate new token (classic), отметь нужные права');
    console.log('  3. Сохрани токен одной из команд:\n');
    console.log('     ght auth set <ТОКЕН>');
    console.log('     # или переменная окружения:');
    console.log('     export GH_TOKEN=<ТОКЕН>');
    process.exit(1);
  }
  return cfg.token;
}

/** Загрузить файл как ассет релиза (raw body, multipart не требуется). */
async function uploadAsset(owner, repo, releaseId, filePath) {
  const fs = require('fs');
  const path = require('path');
  const name = path.basename(filePath);
  const buf = fs.readFileSync(filePath);
  const url = `/repos/${owner}/${repo}/releases/${releaseId}/assets?name=${encodeURIComponent(name)}`;
  const res = await request('POST', url, { rawBody: buf, contentType: 'application/octet-stream' });
  return res.data;
}

module.exports = { GitHubError, request, api, paginate, get, post, patch, del, put, checkToken, uploadAsset };
