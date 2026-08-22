'use strict';

/**
 * GitHub Multitool — CLI с 60+ командами для разработчиков.
 * Без внешних зависимостей: только Node.js built-ins.
 */

const fs = require('fs');
const path = require('path');
const { checkToken, get, post, patch, del, put, paginate, GitHubError, uploadAsset } = require('./api');
const { saveToken, clearToken, loadConfig, getConfig, setConfig } = require('./config');
const gen = require('./generators');
const report = require('./report');
const u = require('./utils');

const VERSION = '1.1.0';

/* ================================================================
 * ВСПОМОГАТЕЛЬНЫЕ
 * ================================================================ */

function arg(name, def) {
  const i = process.argv.indexOf('--' + name);
  return i !== -1 && process.argv[i + 1] !== undefined ? process.argv[i + 1] : def;
}
function flag(name) { return process.argv.includes('--' + name); }
function repoParts(str) {
  const s = str.replace(/^https?:\/\/github\.com\//, '').replace(/\.git$/, '').replace(/\/$/, '');
  const [owner, repo] = s.split('/');
  if (!owner || !repo) throw new Error('Формат: OWNER/REPO или https://github.com/OWNER/REPO');
  return { owner, repo };
}
function fmtList(items) {
  if (!items || !items.length) return '—';
  return items.map(x => x.login || x.name || x).join(', ');
}
function askRepo(label) {
  const inp = process.argv[process.argv.indexOf(label) + 1];
  if (inp && !inp.startsWith('--')) return repoParts(inp);
  // Фолбэк на дефолтный репозиторий из конфига: ght config set repo OWNER/REPO
  const def = getConfig('repo');
  if (def) {
    u.info(`Репозиторий не указан, использую дефолтный: ${def}`);
    return repoParts(def);
  }
  throw new Error('Укажите OWNER/REPO или задайте дефолтный: ght config set repo OWNER/REPO');
}

/* ================================================================
 * КОМАНДЫ — АВТОРИЗАЦИЯ
 * ================================================================ */

async function cmdAuthSet() {
  const i = process.argv.indexOf('set');
  const token = process.argv[i + 1];
  if (!token) return u.error('Использование: ght auth set <ТОКЕН>');
  const file = saveToken(token);
  u.ok(`Токен сохранён в ${file}`);
  u.info('Файл добавлен в .gitignore — токен не попадёт в git.');
}

async function cmdAuthRemove() {
  const removed = clearToken();
  u.ok(removed ? 'Токен удалён.' : 'Токена не было.');
}

async function cmdAuthStatus() {
  const cfg = loadConfig();
  if (cfg.token) {
    u.ok('Токен настроен.');
    try {
      const me = await get('/user');
      u.info(`Вы вошли как: ${me.login} (${me.name || 'без имени'})`);
    } catch (e) {
      u.warn('Токен есть, но запрос /user не прошёл: ' + e.message);
    }
  } else {
    u.warn('Токен не настроен. Используйте: ght auth set <ТОКЕН>');
  }
}

/* ================================================================
 * КОМАНДЫ — ПРОФИЛЬ И СТАТИСТИКА
 * ================================================================ */

async function cmdProfile() {
  const login = arg('user', null);
  if (!login) checkToken();
  const me = login ? null : await get('/user');
  const target = login || me.login;
  const profile = await get('/users/' + target);
  u.title(`Профиль: ${profile.login}`);
  console.log(`  Имя:          ${profile.name || '—'}`);
  console.log(`  Компания:     ${profile.company || '—'}`);
  console.log(`  Блог:         ${profile.blog || '—'}`);
  console.log(`  Локация:      ${profile.location || '—'}`);
  console.log(`  Био:          ${profile.bio || '—'}`);
  console.log(`  Подписчики:   ${u.prettyNumber(profile.followers)}`);
  console.log(`  Подписки:     ${u.prettyNumber(profile.following)}`);
  console.log(`  Репозитории:  ${u.prettyNumber(profile.public_repos)}`);
  console.log(`  Gists:        ${u.prettyNumber(profile.public_gists)}`);
  console.log(`  На GitHub с:  ${profile.created_at ? profile.created_at.slice(0, 10) : '—'}`);
}

async function cmdStats() {
  checkToken();
  const me = await get('/user');
  const login = me.login;
  u.title(`Статистика @${login}`);
  const [repos, events] = await Promise.all([
    paginate('GET', '/users/' + login + '/repos', { params: { per_page: 100, type: 'all' } }, 10),
    paginate('GET', '/users/' + login + '/events', { params: { per_page: 100 } }, 5)
  ]);
  const stars = repos.reduce((a, r) => a + r.stargazers_count, 0);
  const forks = repos.reduce((a, r) => a + r.forks_count, 0);
  const langs = {};
  for (const r of repos) if (r.language) langs[r.language] = (langs[r.language] || 0) + 1;
  const topLangs = Object.entries(langs).sort((a, b) => b[1] - a[1]).slice(0, 5);
  console.log(`  Репозиториев:  ${repos.length}`);
  console.log(`  ⭐ Звёзд всего: ${u.prettyNumber(stars)}`);
  console.log(`  ⑂ Форков всего: ${u.prettyNumber(forks)}`);
  console.log(`  📊 Топ языков:  ${topLangs.map(([l, n]) => `${l} (${n})`).join(', ') || '—'}`);
  const types = {};
  for (const ev of events) types[ev.type] = (types[ev.type] || 0) + 1;
  console.log(`  🕐 Последние события: ${Object.entries(types).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([t, n]) => `${t.replace('Event', '')} ×${n}`).join(', ')}`);
}

/* ================================================================
 * КОМАНДЫ — РЕПОЗИТОРИИ
 * ================================================================ */

async function cmdRepoCreate() {
  checkToken();
  const i = process.argv.indexOf('create');
  const name = process.argv[i + 1];
  if (!name) return u.error('Использование: ght repo create <имя> [--desc "..."] [--private] [--template repo]');
  const body = {
    name,
    description: arg('desc', ''),
    private: flag('private'),
    auto_init: !flag('no-init')
  };
  const tpl = arg('template', null);
  if (tpl) {
    const { owner, repo } = repoParts(tpl);
    body.template_owner = owner; body.template_repo = repo;
  }
  const r = await post('/user/repos', { body });
  u.ok(`Репозиторий создан: ${r.html_url}`);
  if (!flag('no-clone')) {
    u.info(`Клонируйте: git clone ${r.clone_url}`);
  }
}

async function cmdRepoDelete() {
  checkToken();
  const { owner, repo } = askRepo('delete');
  if (!flag('yes')) {
    u.warn(`Это УДАЛИТ навсегда ${owner}/${repo}! Подтвердите: ght repo delete ${owner}/${repo} --yes`);
    return;
  }
  await del('/repos/' + owner + '/' + repo);
  u.ok(`Репозиторий ${owner}/${repo} удалён.`);
}

async function cmdRepoView() {
  const { owner, repo } = askRepo('view');
  const r = await get('/repos/' + owner + '/' + repo);
  u.title(`${r.full_name} — ${r.description || ''}`);
  console.log(`  Язык:         ${r.language || '—'}`);
  console.log(`  Лицензия:     ${r.license ? r.license.spdx_id : '—'}`);
  console.log(`  ⭐ Звёзды:     ${u.prettyNumber(r.stargazers_count)}`);
  console.log(`  ⑂ Форки:      ${u.prettyNumber(r.forks_count)}`);
  console.log(`  👁 Вотчеры:    ${u.prettyNumber(r.watchers_count)}`);
  console.log(`  🐛 Issues:     ${u.prettyNumber(r.open_issues_count)}`);
  console.log(`  Размер:       ${u.prettyBytes(r.size * 1024)}`);
  console.log(`  Создан:       ${r.created_at ? r.created_at.slice(0, 10) : '—'}`);
  console.log(`  Обновлён:     ${r.updated_at ? r.updated_at.slice(0, 10) : '—'}`);
  console.log(`  URL:          ${r.html_url}`);
  if (r.topics && r.topics.length) console.log(`  Темы:         ${r.topics.join(', ')}`);
  if (r.homepage) console.log(`  Сайт:         ${r.homepage}`);
}

async function cmdReposList() {
  checkToken();
  const me = await get('/user');
  const scope = process.argv[process.argv.indexOf('list') + 1] || 'mine';
  const params = { per_page: 100, sort: arg('sort', 'updated') };
  let repos;
  if (scope === 'starred') repos = await paginate('GET', '/user/starred', { params }, 10);
  else if (scope === 'forked') repos = (await paginate('GET', '/user/repos', { params }, 10)).filter(r => r.fork);
  else repos = await paginate('GET', '/user/repos', { params }, 10);
  if (!repos.length) return u.warn('Репозиториев не найдено.');
  u.title(`Репозитории (${repos.length}):`);
  for (const r of repos) {
    console.log(`  ${r.fork ? '⑂' : '📦'} ${u.color(r.full_name, 'cyan').padEnd(38, ' ')} ⭐${r.stargazers_count}  ${r.updated_at ? 'обн. ' + u.relativeTime(r.updated_at) : ''}`);
  }
}

async function cmdReposSearch() {
  const q = process.argv[process.argv.indexOf('search') + 1];
  if (!q) return u.error('Использование: ght repos search <запрос> [--lang js] [--stars >100] [--sort stars]');
  const params = { q: buildQuery(q), per_page: 10, sort: arg('sort', 'best-match') };
  const res = await get('/search/repositories', { params });
  if (!res.items || !res.items.length) return u.warn('Ничего не найдено.');
  u.title(`Найдено репозиториев: ${u.prettyNumber(res.total_count)} (показаны ${res.items.length})`);
  for (const r of res.items) {
    console.log(`  ${u.color(r.full_name, 'cyan')}  ⭐${r.stargazers_count}  ⑂${r.forks_count}`);
    if (r.description) console.log(`    ${u.color(u.truncate(r.description, 90), 'dim')}`);
  }
}

function buildQuery(q) {
  const lang = arg('lang', null);
  const stars = arg('stars', null);
  let s = q;
  if (lang) s += ` language:${lang}`;
  if (stars) s += ` stars:${stars}`;
  return s;
}

async function cmdRepoFork() {
  checkToken();
  const { owner, repo } = askRepo('fork');
  const r = await post('/repos/' + owner + '/' + repo + '/forks');
  u.ok(`Форк создан: ${r.html_url}`);
}

async function cmdRepoTopics() {
  checkToken();
  const { owner, repo } = askRepo('topics');
  const topics = process.argv.slice(process.argv.indexOf('topics') + 2).filter(t => !t.startsWith('--'));
  if (!topics.length) return u.error('Укажите темы: ght repo topics OWNER/REPO topic1 topic2');
  const res = await put('/repos/' + owner + '/' + repo + '/topics', {
    body: { names: topics },
    params: { 'X-GitHub-Api-Version': '2022-11-28' }
  });
  u.ok(`Темы обновлены: ${res.names.join(', ')}`);
}

async function cmdRepoRename() {
  checkToken();
  const { owner, repo } = askRepo('rename');
  const name = arg('name', null);
  if (!name) return u.error('Использование: ght repo rename OWNER/REPO --name новое_имя');
  const r = await patch('/repos/' + owner + '/' + repo, { body: { name } });
  u.ok(`Переименован: ${r.full_name} → ${r.html_url}`);
}

async function cmdRepoClone() {
  const { owner, repo } = askRepo('clone');
  const { execSync } = require('child_process');
  u.info(`Клонирование https://github.com/${owner}/${repo}.git ...`);
  try {
    execSync(`git clone https://github.com/${owner}/${repo}.git`, { stdio: 'inherit' });
    u.ok('Готово.');
  } catch { u.error('Не удалось клонировать (git установлен?).'); }
}

async function cmdRepoContributors() {
  const { owner, repo } = askRepo('contributors');
  const list = await paginate('GET', `/repos/${owner}/${repo}/contributors`, { params: { per_page: 100 } }, 10);
  if (!list.length) return u.warn('Контрибьюторов нет.');
  u.title(`Контрибьюторы ${owner}/${repo}:`);
  list.forEach((c, i) => {
    console.log(`  ${String(i + 1).padStart(2, ' ')}. ${u.color(c.login, 'cyan').padEnd(25)} коммитов: ${c.contributions}`);
  });
}

async function cmdRepoTree() {
  const { owner, repo } = askRepo('tree');
  const defaultBranch = (await get(`/repos/${owner}/${repo}`)).default_branch || 'main';
  const branch = arg('branch', defaultBranch);
  const res = await get(`/repos/${owner}/${repo}/git/trees/${branch}`, { params: { recursive: '1' } });
  if (!res.tree) return u.warn('Не удалось получить дерево (ветка существует?).');
  const paths = res.tree.filter(t => t.path && !t.path.includes('node_modules')).map(t => t.path);
  const dirs = paths.filter(p => p.split('/').length <= 2).sort();
  u.title(`Дерево файлов ${owner}/${repo}@${branch} (${res.truncated ? 'обрезано, ' : ''}${paths.length} объектов):`);
  for (const p of dirs) {
    const depth = p.split('/').length;
    console.log('  ' + '  '.repeat(depth - 1) + (p.endsWith('/') || !p.includes('.') && paths.filter(x => x.startsWith(p + '/')).length ? '📁 ' : '📄 ') + p);
  }
}

/* ================================================================
 * КОМАНДЫ — ISSUES
 * ================================================================ */

async function cmdIssueCreate() {
  checkToken();
  const { owner, repo } = askRepo('create');
  const i = process.argv.indexOf('create');
  const title = process.argv[i + 1];
  if (!title) return u.error('Использование: ght issue create OWNER/REPO "Заголовок" [--body "..."] [--label bug]');
  const body = { title, body: arg('body', ''), labels: arg('label', '').split(',').filter(Boolean) };
  const issue = await post(`/repos/${owner}/${repo}/issues`, { body });
  u.ok(`Issue создан: ${issue.html_url}`);
}

async function cmdIssueList() {
  const { owner, repo } = askRepo('list');
  const state = arg('state', 'open');
  const params = { state, per_page: arg('limit', 20), sort: arg('sort', 'created'), direction: 'desc' };
  const issues = await get(`/repos/${owner}/${repo}/issues`, { params });
  const list = issues.filter(x => !x.pull_request);
  if (!list.length) return u.warn(`Issues (${state}) нет.`);
  u.title(`Issues ${owner}/${repo} (${state}):`);
  for (const it of list) {
    const labels = it.labels.map(l => `[${l.name}]`).join(' ') || '';
    console.log(`  ${u.color('#' + it.number, 'cyan').padEnd(7)} ${it.state === 'open' ? u.color('open', 'green') : u.color('closed', 'red')}  ${u.truncate(it.title, 60)} ${u.color(labels, 'dim')}`);
    if (it.assignees && it.assignees.length) console.log(`         👤 ${fmtList(it.assignees)}`);
  }
}

async function cmdIssueClose() {
  checkToken();
  const { owner, repo } = askRepo('close');
  const num = Number(process.argv[process.argv.indexOf('close') + 1]);
  if (!num) return u.error('Использование: ght issue close OWNER/REPO <номер>');
  const it = await patch(`/repos/${owner}/${repo}/issues/${num}`, { body: { state: 'closed' } });
  u.ok(`Issue #${num} закрыт.`);
}

async function cmdIssueOpen() {
  checkToken();
  const { owner, repo } = askRepo('open');
  const num = Number(process.argv[process.argv.indexOf('open') + 1]);
  if (!num) return u.error('Использование: ght issue open OWNER/REPO <номер>');
  const it = await patch(`/repos/${owner}/${repo}/issues/${num}`, { body: { state: 'open' } });
  u.ok(`Issue #${num} открыт снова.`);
}

async function cmdIssueView() {
  const { owner, repo } = askRepo('view');
  const num = Number(process.argv[process.argv.indexOf('view') + 1]);
  if (!num) return u.error('Использование: ght issue view OWNER/REPO <номер>');
  const it = await get(`/repos/${owner}/${repo}/issues/${num}`);
  console.log(`\n${u.color('#' + it.number, 'cyan')} ${u.color(it.title, 'bold')} [${it.state}]`);
  console.log(`  Автор: ${it.user.login} · создан ${u.relativeTime(it.created_at)}`);
  if (it.labels.length) console.log(`  Метки: ${it.labels.map(l => `[${l.name}]`).join(' ')}`);
  console.log(`\n  ${(it.body || 'Без описания').replace(/\n/g, '\n  ')}\n`);
}

async function cmdIssueComment() {
  checkToken();
  const { owner, repo } = askRepo('comment');
  const num = Number(process.argv[process.argv.indexOf('comment') + 1]);
  const body = arg('body', null);
  if (!num || !body) return u.error('Использование: ght issue comment OWNER/REPO <номер> --body "текст"');
  const c = await post(`/repos/${owner}/${repo}/issues/${num}/comments`, { body: { body } });
  u.ok(`Комментарий добавлен: ${c.html_url}`);
}

async function cmdIssueAssign() {
  checkToken();
  const { owner, repo } = askRepo('assign');
  const num = Number(process.argv[process.argv.indexOf('assign') + 1]);
  const assignee = arg('user', null);
  if (!num || !assignee) return u.error('Использование: ght issue assign OWNER/REPO <номер> --user login');
  await post(`/repos/${owner}/${repo}/issues/${num}/assignees`, { body: { assignees: [assignee] } });
  u.ok(`@${assignee} назначен на issue #${num}.`);
}

async function cmdIssueSearch() {
  const q = process.argv[process.argv.indexOf('search') + 1];
  if (!q) return u.error('Использование: ght issue search <запрос> [--state open] [--limit 10]');
  const params = { q: `is:issue ${q}`, per_page: Number(arg('limit', 10)) };
  const res = await get('/search/issues', { params });
  if (!res.items.length) return u.warn('Ничего не найдено.');
  for (const it of res.items) {
    console.log(`  ${u.color('#' + it.number, 'cyan').padEnd(7)} ${it.state === 'open' ? u.color('open', 'green') : u.color('closed', 'red')}  ${u.truncate(it.title, 55)}  ${u.color(it.html_url, 'dim')}`);
  }
}

/* ================================================================
 * КОМАНДЫ — PULL REQUESTS
 * ================================================================ */

async function cmdPrList() {
  const { owner, repo } = askRepo('list');
  const state = arg('state', 'open');
  const params = { state, per_page: arg('limit', 20) };
  const prs = await get(`/repos/${owner}/${repo}/pulls`, { params });
  if (!prs.length) return u.warn(`PR (${state}) нет.`);
  u.title(`Pull requests ${owner}/${repo} (${state}):`);
  for (const pr of prs) {
    console.log(`  ${u.color('#' + pr.number, 'cyan').padEnd(6)} ${u.truncate(pr.title, 55)}  ${u.color('← ' + pr.head.label + ' → ' + pr.base.label, 'dim')}`);
  }
}

async function cmdPrCreate() {
  checkToken();
  const { owner, repo } = askRepo('create');
  const title = process.argv[process.argv.indexOf('create') + 1];
  if (!title) return u.error('Использование: ght pr create OWNER/REPO "Заголовок" --head ветка [--base main] [--body "..."]');
  const head = arg('head', null);
  if (!head) return u.error('Укажите --head <ветка>');
  const body = { title, head, base: arg('base', 'main'), body: arg('body', ''), draft: flag('draft') };
  const pr = await post(`/repos/${owner}/${repo}/pulls`, { body });
  u.ok(`PR создан: ${pr.html_url}`);
}

async function cmdPrMerge() {
  checkToken();
  const { owner, repo } = askRepo('merge');
  const num = Number(process.argv[process.argv.indexOf('merge') + 1]);
  if (!num) return u.error('Использование: ght pr merge OWNER/REPO <номер> [--method squash|merge|rebase]');
  const method = arg('method', 'merge');
  try {
    const res = await put(`/repos/${owner}/${repo}/pulls/${num}/merge`, { body: { merge_method: method } });
    u.ok(`PR #${num} смёржен (${res.merged ? 'успешно' : 'не удалось'}).`);
  } catch (e) {
    if (e instanceof GitHubError && e.status === 405) u.warn('PR не может быть смёржен (конфликты или уже смёржен).');
    else throw e;
  }
}

async function cmdPrClose() {
  checkToken();
  const { owner, repo } = askRepo('close');
  const num = Number(process.argv[process.argv.indexOf('close') + 1]);
  if (!num) return u.error('Использование: ght pr close OWNER/REPO <номер>');
  await patch(`/repos/${owner}/${repo}/pulls/${num}`, { body: { state: 'closed' } });
  u.ok(`PR #${num} закрыт.`);
}

async function cmdPrReview() {
  checkToken();
  const { owner, repo } = askRepo('review');
  const num = Number(process.argv[process.argv.indexOf('review') + 1]);
  const body = arg('body', '');
  const ev = arg('event', 'APPROVE'); // APPROVE | REQUEST_CHANGES | COMMENT
  if (!num) return u.error('Использование: ght pr review OWNER/REPO <номер> [--event APPROVE] [--body "..."]');
  await post(`/repos/${owner}/${repo}/pulls/${num}/reviews`, { body: { event: ev, body } });
  u.ok(`Ревью отправлено (${ev}).`);
}

async function cmdPrDiff() {
  const { owner, repo } = askRepo('diff');
  const num = Number(process.argv[process.argv.indexOf('diff') + 1]);
  if (!num) return u.error('Использование: ght pr diff OWNER/REPO <номер>');
  const { request } = require('./api');
  const res = await request('GET', `https://api.github.com/repos/${owner}/${repo}/pulls/${num}`, {});
  const r2 = await new Promise((resolve, reject) => {
    const https = require('https');
    https.get('https://github.com/' + owner + '/' + repo + '/pull/' + num + '.diff', (r) => {
      let d = '';
      r.on('data', c => d += c);
      r.on('end', () => resolve(d));
    }).on('error', reject);
  });
  const lines = r2.split('\n').slice(0, 150);
  console.log(lines.join('\n'));
  if (r2.split('\n').length > 150) u.dim('... (diff обрезан, полный — по ссылке ' + res.data.html_url + ')');
}

async function cmdPrCheck() {
  const { owner, repo } = askRepo('check');
  const num = Number(process.argv[process.argv.indexOf('check') + 1]);
  if (!num) return u.error('Использование: ght pr check OWNER/REPO <номер>');
  const head = (await get(`/repos/${owner}/${repo}/pulls/${num}`)).head.sha;
  const runs = await paginate('GET', `/repos/${owner}/${repo}/actions/runs`, { params: { head_sha: head, per_page: 100 } }, 3);
  if (!runs.length) return u.warn('Проверок (checks) нет.');
  u.title(`Checks для PR #${num}:`);
  for (const run of runs) {
    const st = run.conclusion || run.status;
    const icon = st === 'success' ? u.color('✔', 'green') : st === 'failure' ? u.color('✘', 'red') : u.color('●', 'yellow');
    console.log(`  ${icon} ${u.truncate(run.name, 40).padEnd(42)} ${st}  ${u.color(run.html_url, 'dim')}`);
  }
}

/* ================================================================
 * КОМАНДЫ — GISTS
 * ================================================================ */

async function cmdGistCreate() {
  checkToken();
  const files = {};
  const i = process.argv.indexOf('create');
  let rest = process.argv.slice(i + 1).filter(a => !a.startsWith('--'));
  if (!rest.length) return u.error('Использование: ght gist create file1 [file2 ...] [--desc "..."] [--public]');
  for (const f of rest) {
    if (!fs.existsSync(f)) return u.error(`Файл не найден: ${f}`);
    files[path.basename(f)] = { content: fs.readFileSync(f, 'utf8') };
  }
  const g = await post('/gists', { body: { description: arg('desc', ''), public: flag('public'), files } });
  u.ok(`Gist создан: ${g.html_url}`);
}

async function cmdGistList() {
  checkToken();
  const gists = await paginate('GET', '/gists', { params: { per_page: 100 } }, 10);
  if (!gists.length) return u.warn('Gists нет.');
  u.title(`Ваши gists (${gists.length}):`);
  for (const g of gists) {
    const names = Object.keys(g.files).join(', ');
    console.log(`  ${u.color(g.id, 'cyan')}  ${u.truncate(names, 50)}  ${u.color(g.html_url, 'dim')}`);
  }
}

async function cmdGistDelete() {
  checkToken();
  const id = process.argv[process.argv.indexOf('delete') + 1];
  if (!id) return u.error('Использование: ght gist delete <id>');
  await del('/gists/' + id);
  u.ok(`Gist ${id} удалён.`);
}

/* ================================================================
 * КОМАНДЫ — ACTIONS / CI
 * ================================================================ */

async function cmdActionsList() {
  const { owner, repo } = askRepo('list');
  const params = { per_page: arg('limit', 20) };
  const res = await get(`/repos/${owner}/${repo}/actions/runs`, { params });
  if (!res.workflow_runs.length) return u.warn('Запусков Actions нет.');
  u.title(`Последние запуски Actions ${owner}/${repo}:`);
  for (const run of res.workflow_runs) {
    const icon = run.conclusion === 'success' ? u.color('✔', 'green') : run.conclusion === 'failure' ? u.color('✘', 'red') : u.color('●', 'yellow');
    console.log(`  ${icon} ${u.truncate(run.name, 35).padEnd(37)} ${(run.conclusion || run.status).padEnd(9)} ${u.color(run.created_at ? u.relativeTime(run.created_at) : '', 'dim')}`);
  }
}

async function cmdActionsRerun() {
  checkToken();
  const { owner, repo } = askRepo('rerun');
  const id = process.argv[process.argv.indexOf('rerun') + 1];
  if (!id) return u.error('Использование: ght actions rerun OWNER/REPO <run_id>');
  await post(`/repos/${owner}/${repo}/actions/runs/${id}/rerun`);
  u.ok(`Запуск ${id} перезапущен.`);
}

async function cmdActionsCancel() {
  checkToken();
  const { owner, repo } = askRepo('cancel');
  const id = process.argv[process.argv.indexOf('cancel') + 1];
  if (!id) return u.error('Использование: ght actions cancel OWNER/REPO <run_id>');
  await post(`/repos/${owner}/${repo}/actions/runs/${id}/cancel`);
  u.ok(`Запуск ${id} отменён.`);
}

async function cmdActionsLogs() {
  const { owner, repo } = askRepo('logs');
  const id = process.argv[process.argv.indexOf('logs') + 1];
  if (!id) return u.error('Использование: ght actions logs OWNER/REPO <run_id>');
  const res = await get(`/repos/${owner}/${repo}/actions/runs/${id}/logs`, {});
  u.warn('Логи доступны по адресу (открой в браузере):');
  console.log(`  https://github.com/${owner}/${repo}/actions/runs/${id}`);
}

/* ================================================================
 * КОМАНДЫ — РЕЛИЗЫ
 * ================================================================ */

async function cmdReleaseCreate() {
  checkToken();
  const { owner, repo } = askRepo('create');
  const tag = process.argv[process.argv.indexOf('create') + 1];
  if (!tag) return u.error('Использование: ght release create OWNER/REPO <tag> [--name "..."] [--notes "..."] [--draft] [--prerelease]');
  const rel = await post(`/repos/${owner}/${repo}/releases`, {
    body: {
      tag_name: tag,
      name: arg('name', tag),
      body: arg('notes', ''),
      draft: flag('draft'),
      prerelease: flag('prerelease')
    }
  });
  u.ok(`Релиз создан: ${rel.html_url}`);
}

async function cmdReleaseList() {
  const { owner, repo } = askRepo('list');
  const rels = await get(`/repos/${owner}/${repo}/releases`, { params: { per_page: arg('limit', 10) } });
  if (!rels.length) return u.warn('Релизов нет.');
  u.title(`Релизы ${owner}/${repo}:`);
  for (const rel of rels) {
    console.log(`  ${u.color(rel.tag_name, 'cyan').padEnd(20)} ${rel.prerelease ? u.color('pre', 'yellow') + ' ' : ''}${u.truncate(rel.name || '', 40)} ${u.color(u.relativeTime(rel.published_at), 'dim')}`);
    if (rel.assets && rel.assets.length) console.log(`        📎 ${rel.assets.map(a => a.name).join(', ')}`);
  }
}

/* ================================================================
 * КОМАНДЫ — ЗВЁЗДЫ И ВАТЧИНГ
 * ================================================================ */

async function cmdStar() {
  checkToken();
  const { owner, repo } = askRepo('star');
  await put(`/user/starred/${owner}/${repo}`);
  u.ok(`⭐ Звезда поставлена: ${owner}/${repo}`);
}

async function cmdUnstar() {
  checkToken();
  const { owner, repo } = askRepo('unstar');
  await del(`/user/starred/${owner}/${repo}`);
  u.ok(`Звезда убрана: ${owner}/${repo}`);
}

async function cmdWatch() {
  checkToken();
  const { owner, repo } = askRepo('watch');
  await put(`/user/subscriptions/${owner}/${repo}`, { body: { subscribed: true } });
  u.ok(`Подписка оформлена: ${owner}/${repo}`);
}

async function cmdUnwatch() {
  checkToken();
  const { owner, repo } = askRepo('unwatch');
  await del(`/user/subscriptions/${owner}/${repo}`);
  u.ok(`Подписка отменена: ${owner}/${repo}`);
}

/* ================================================================
 * КОМАНДЫ — FOLLOW
 * ================================================================ */

async function cmdFollow() {
  checkToken();
  const user = process.argv[process.argv.indexOf('follow') + 1];
  if (!user) return u.error('Использование: ght follow <логин>');
  await put('/user/following/' + user);
  u.ok(`Вы подписались на @${user}.`);
}

async function cmdUnfollow() {
  checkToken();
  const user = process.argv[process.argv.indexOf('unfollow') + 1];
  if (!user) return u.error('Использование: ght unfollow <логин>');
  await del('/user/following/' + user);
  u.ok(`Отписка от @${user}.`);
}

/* ================================================================
 * КОМАНДЫ — ГЕНЕРАТОРЫ ФАЙЛОВ (без API)
 * ================================================================ */

function cmdInit() {
  const name = process.argv[process.argv.indexOf('init') + 1] || path.basename(process.cwd());
  const files = {
    'README.md': `# ${name}\n\nОписание проекта скоро появится...\n\n## Установка\n\n\`\`\`bash\n# скоро\n\`\`\`\n\n## Лицензия\n\nMIT\n`,
    '.gitignore': gen.GITIGNORE
  };
  for (const [f, c] of Object.entries(files)) {
    if (!fs.existsSync(f)) { fs.writeFileSync(f, c); u.ok(`Создан ${f}`); }
    else u.warn(`${f} уже существует — пропущен.`);
  }
  u.info('Совет: затем выполните git init и сделайте первый коммит.');
}

function cmdGitignore() {
  const name = arg('lang', 'node');
  if (name === 'node') {
    fs.writeFileSync('.gitignore', gen.GITIGNORE);
    u.ok('.gitignore создан (Node.js).');
  } else {
    u.warn(`Готовая база для "${name}" пока не встроена — создан универсальный .gitignore.`);
    fs.writeFileSync('.gitignore', gen.GITIGNORE);
  }
}

function cmdReadme() {
  const name = arg('name', path.basename(process.cwd()));
  const desc = arg('desc', 'Краткое описание проекта.');
  const badges = flag('badges')
    ? `![GitHub stars](https://img.shields.io/github/stars/USER/${name}?style=social)\n![License](https://img.shields.io/github/license/USER/${name})\n\n`
    : '';
  const readme = `# ${name}

${badges}${desc}

## ✨ Возможности

- Функция 1
- Функция 2
- Функция 3

## 🚀 Установка

\`\`\`bash
# пример для npm
npm install ${name}
\`\`\`

## 📖 Использование

\`\`\`bash
# пример использования
\`\`\`

## 🤝 Вклад в проект

Pull requests приветствуются! См. [CONTRIBUTING.md](CONTRIBUTING.md).

## 📄 Лицензия

[MIT](LICENSE)
`;
  fs.writeFileSync('README.md', readme);
  u.ok('README.md создан.');
}

function cmdLicense() {
  const type = arg('type', 'mit').toLowerCase();
  const holder = arg('holder', 'Your Name');
  const year = new Date().getFullYear();
  const licenses = {
    mit: `MIT License

Copyright (c) ${year} ${holder}

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`,
    apache: `Apache License 2.0

Copyright (c) ${year} ${holder}

Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

    http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
See the License for the specific language governing permissions and
limitations under the License.`,
    gpl: `GNU GENERAL PUBLIC LICENSE
Version 3, 29 June 2007

Copyright (c) ${year} ${holder}

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU General Public License as published by
the Free Software Foundation, either version 3 of the License, or
(at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
GNU General Public License for more details.

You should have received a copy of the GNU General Public License
along with this program.  If not, see <https://www.gnu.org/licenses/>.`
  };
  const text = licenses[type] || licenses.mit;
  fs.writeFileSync('LICENSE', text);
  u.ok(`LICENSE создан (${type.toUpperCase()}).`);
}

function cmdIssueTemplates() {
  const dir = '.github/ISSUE_TEMPLATE';
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'bug_report.md'), gen.ISSUE_TEMPLATE_BUG);
  fs.writeFileSync(path.join(dir, 'feature_request.md'), gen.ISSUE_TEMPLATE_FEATURE);
  u.ok('Шаблоны issues созданы в .github/ISSUE_TEMPLATE/');
}

function cmdSecurity() {
  fs.writeFileSync('SECURITY.md', gen.SECURITY);
  u.ok('SECURITY.md создан.');
}

function cmdContributing() {
  const c = `# Вклад в проект

Спасибо, что хотите помочь! 🙌

## Как начать

1. Форкните репозиторий
2. Создайте ветку: \`git checkout -b feature/amazing\`
3. Внесите изменения
4. Запустите тесты
5. Создайте Pull Request

## Правила

- Следуйте стилю кода проекта
- Добавляйте тесты для новых функций
- Описывайте изменения в PR

## Кодекс поведения

Будьте доброжелательны и уважайте других участников.
`;
  fs.writeFileSync('CONTRIBUTING.md', c);
  u.ok('CONTRIBUTING.md создан.');
}

function cmdWorkflow() {
  const name = arg('name', 'ci');
  const workflows = {
    ci: `name: CI

on:
  push:
    branches: [ main ]
  pull_request:

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
      - run: npm ci
      - run: npm test
`,
    publish: `name: Publish

on:
  release:
    types: [created]

jobs:
  publish:
    runs-on: ubuntu-latest
    permissions:
      contents: read
      packages: write
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
          registry-url: 'https://registry.npmjs.org'
      - run: npm ci
      - run: npm publish
        env:
          NODE_AUTH_TOKEN: \${{ secrets.NPM_TOKEN }}
`,
    stale: `name: Close stale issues

on:
  schedule:
    - cron: '30 1 * * *'

permissions:
  issues: write

jobs:
  stale:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/stale@v9
        with:
          days-before-issue-stale: 60
          days-before-issue-close: 14
`
  };
  const text = workflows[name] || workflows.ci;
  const dir = '.github/workflows';
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, name + '.yml');
  fs.writeFileSync(file, text);
  u.ok(`Workflow создан: ${file}`);
}

/* ================================================================
 * КОМАНДЫ — ОТЧЁТЫ
 * ================================================================ */

async function cmdReportRepo() {
  checkToken();
  const { owner, repo } = askRepo('repo');
  const r = await get(`/repos/${owner}/${repo}`);
  const [issues, prs, releases, contributors] = await Promise.all([
    get(`/repos/${owner}/${repo}/issues`, { params: { state: 'open', per_page: 5 } }),
    get(`/repos/${owner}/${repo}/pulls`, { params: { state: 'open', per_page: 5 } }),
    get(`/repos/${owner}/${repo}/releases`, { params: { per_page: 5 } }),
    paginate('GET', `/repos/${owner}/${repo}/contributors`, { params: { per_page: 100 } }, 3)
  ]);
  const bodyHtml = `
<div class="grid">
  <div class="card stat"><div class="num">${r.stargazers_count}</div><div class="lbl">⭐ Звёзды</div></div>
  <div class="card stat"><div class="num">${r.forks_count}</div><div class="lbl">⑂ Форки</div></div>
  <div class="card stat"><div class="num">${r.open_issues_count}</div><div class="lbl">🐛 Открытые issues</div></div>
  <div class="card stat"><div class="num">${(contributors || []).length}</div><div class="lbl">👥 Контрибьюторы</div></div>
</div>
<div class="card">
  <p><strong>Язык:</strong> ${r.language || '—'} · <strong>Лицензия:</strong> ${r.license ? r.license.spdx_id : '—'} · <strong>Размер:</strong> ${u.prettyBytes(r.size * 1024)}</p>
  <p>${report.esc(r.description || '')}</p>
  <p><a href="${r.html_url}">${r.html_url}</a></p>
</div>
<h2>Открытые issues</h2>
${issues.filter(i => !i.pull_request).map(i => `<div class="card"><a href="${i.html_url}">#${i.number}</a> ${report.esc(i.title)}</div>`).join('') || '<p>Нет открытых issues</p>'}
<h2>Открытые PR</h2>
${prs.map(p => `<div class="card"><a href="${p.html_url}">#${p.number}</a> ${report.esc(p.title)} ← ${report.esc(p.head.ref)}</div>`).join('') || '<p>Нет открытых PR</p>'}
<h2>Релизы</h2>
${releases.map(rel => `<div class="card"><strong>${report.esc(rel.tag_name)}</strong> — ${report.esc(rel.name || '')}<br><small>${report.esc(String(rel.published_at || '').slice(0, 10))}</small></div>`).join('') || '<p>Релизов нет</p>'}
<h2>Топ контрибьюторов</h2>
<table><tr><th>#</th><th>Логин</th><th>Коммиты</th></tr>
${(contributors || []).slice(0, 10).map((c, i) => `<tr><td>${i + 1}</td><td><a href="${c.html_url}">${report.esc(c.login)}</a></td><td>${c.contributions}</td></tr>`).join('')}
</table>`;
  const file = report.writeReport('repo', `Отчёт по репозиторию ${owner}/${repo}`, `${owner}/${repo}`, bodyHtml);
  u.ok(`Отчёт сохранён: ${file}`);
}

async function cmdReportUser() {
  checkToken();
  const login = arg('user', null) || (await get('/user')).login;
  const [repos, events] = await Promise.all([
    paginate('GET', `/users/${login}/repos`, { params: { per_page: 100, sort: 'updated' } }, 10),
    paginate('GET', `/users/${login}/events`, { params: { per_page: 100 } }, 5)
  ]);
  const stars = repos.reduce((a, r) => a + r.stargazers_count, 0);
  const forks = repos.reduce((a, r) => a + r.forks_count, 0);
  const bodyHtml = `
<div class="grid">
  <div class="card stat"><div class="num">${repos.length}</div><div class="lbl">Репозитории</div></div>
  <div class="card stat"><div class="num">${stars}</div><div class="lbl">⭐ Всего звёзд</div></div>
  <div class="card stat"><div class="num">${forks}</div><div class="lbl">⑂ Всего форков</div></div>
  <div class="card stat"><div class="num">${events.length}</div><div class="lbl">🕐 Недавние события</div></div>
</div>
<h2>Репозитории</h2>
${repos.slice(0, 20).map(report.repoCard).join('')}`;
  const file = report.writeReport('user', `Отчёт по пользователю @${login}`, `@${login}`, bodyHtml);
  u.ok(`Отчёт сохранён: ${file}`);
}

async function cmdReportTop() {
  checkToken();
  const me = await get('/user');
  const repos = await paginate('GET', '/user/repos', { params: { per_page: 100, sort: 'stars' } }, 10);
  repos.sort((a, b) => b.stargazers_count - a.stargazers_count);
  const top = repos.slice(0, 10);
  const bodyHtml = `
<div class="grid">
  <div class="card stat"><div class="num">${repos.length}</div><div class="lbl">Репозитории</div></div>
  <div class="card stat"><div class="num">${repos.reduce((a, r) => a + r.stargazers_count, 0)}</div><div class="lbl">⭐ Звёзды</div></div>
  <div class="card stat"><div class="num">${repos.reduce((a, r) => a + r.forks_count, 0)}</div><div class="lbl">⑂ Форки</div></div>
</div>
<h2>Топ-10 по звёздам</h2>
${top.map((r, i) => `<div class="card repo"><h3>${i + 1}. <a href="${r.html_url}">${report.esc(r.full_name)}</a></h3><div class="meta"><span>⭐ ${r.stargazers_count}</span><span>⑂ ${r.forks_count}</span><span>${r.language ? report.esc(r.language) : ''}</span></div>${r.description ? `<div class="desc">${report.esc(r.description)}</div>` : ''}</div>`).join('')}`;
  const file = report.writeReport('top', 'Топ репозиториев по звёздам', `@${me.login}`, bodyHtml);
  u.ok(`Отчёт сохранён: ${file}`);
}

/* ================================================================
 * КОМАНДЫ — РАЗНОЕ / MISC
 * ================================================================ */

async function cmdTrending() {
  const period = arg('period', 'daily');
  const since = { daily: 'daily', weekly: 'weekly', monthly: 'monthly' }[period] || 'daily';
  const params = { q: `created:>${daysAgo(since)}`, sort: 'stars', order: 'desc', per_page: 10 };
  const res = await get('/search/repositories', { params });
  u.title(`Тренды GitHub (${since}):`);
  res.items.forEach((r, i) => {
    console.log(`  ${String(i + 1).padStart(2, ' ')}. ${u.color(r.full_name, 'cyan').padEnd(40)} ⭐${r.stargazers_count}  ${u.color(u.truncate(r.description || '', 50), 'dim')}`);
  });
}

function daysAgo(since) {
  const d = new Date();
  const n = since === 'monthly' ? 30 : since === 'weekly' ? 7 : 1;
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
}

async function cmdCodeSearch() {
  checkToken();
  const q = process.argv[process.argv.indexOf('search') + 1];
  if (!q) return u.error('Использование: ght code search "<запрос>" [--lang js]');
  const lang = arg('lang', null);
  let query = q;
  if (lang) query += ` language:${lang}`;
  const res = await get('/search/code', { params: { q: query, per_page: 10 } });
  if (!res.items.length) return u.warn('Ничего не найдено.');
  u.title('Результаты поиска по коду:');
  for (const it of res.items) {
    console.log(`  ${u.color(it.repository.full_name, 'cyan')}  ${it.path}`);
  }
}

async function cmdRateLimit() {
  const res = await get('/rate_limit', {});
  const core = res.resources.core;
  console.log(`Core:       ${core.used}/${core.limit} (сброс: ${new Date(core.reset * 1000).toLocaleTimeString('ru-RU')})`);
  console.log(`Search:     ${res.resources.search.used}/${res.resources.search.limit}`);
  console.log(`GraphQL:    ${res.resources.graphql.used}/${res.resources.graphql.limit}`);
  const remaining = core.limit - core.used;
  if (remaining < 10) u.error(`Осталось всего ${remaining} запросов — подождите или используйте токен.`);
  else if (remaining < 50) u.warn(`Осталось ${remaining} запросов.`);
  else u.ok(`Лимит в порядке (осталось ${remaining} запросов).`);
}

async function cmdRateReset() {
  const res = await get('/rate_limit', {});
  const core = res.resources.core;
  const d = new Date((core.reset + 10) * 1000);
  u.info(`Лимит core сбросится: ${d.toLocaleString('ru-RU')}`);
  u.info('Настроить переменную окружения GH_TOKEN для другой учётной записи — и лимит будет отдельным.');
}

async function cmdContributorsFind() {
  const q = process.argv[process.argv.indexOf('find') + 1];
  if (!q) return u.error('Использование: ght contributors find <запрос>');
  const res = await get('/search/repositories', { params: { q: `good-first-issues:>0 ${q}`, per_page: 10 } });
  u.title('Проекты с задачами для новичков (good first issues):');
  for (const r of res.items) {
    console.log(`  ${u.color(r.full_name, 'cyan').padEnd(42)} 🐛 good-first: ${r.open_issues_count}  ⭐${r.stargazers_count}`);
  }
}

async function cmdWeekly() {
  const { owner, repo } = askRepo('weekly');
  let res = await get(`/repos/${owner}/${repo}/stats/commit_activity`, {});
  // GitHub считает статистику на лету и может вернуть пустой ответ (202) — пробуем ещё раз
  for (let i = 0; i < 3 && !Array.isArray(res); i++) {
    u.info('GitHub считает статистику, ждём 3 секунды...');
    await u.sleep(3000);
    res = await get(`/repos/${owner}/${repo}/stats/commit_activity`, {});
  }
  if (!Array.isArray(res) || !res.length) return u.warn('Нет данных (подождите или проект неактивен).');
  u.title(`Коммиты за последние 52 недели: ${owner}/${repo}`);
  const last = res.slice(-12).reverse();
  for (const w of last) {
    const d = new Date(w.week * 1000);
    const label = d.toLocaleDateString('ru-RU', { month: 'short' });
    console.log(`  ${label.padEnd(8)} ${u.bar(w.total, 200)} ${w.total}`);
  }
}

async function cmdBadge() {
  const { owner, repo } = askRepo('badge');
  const label = arg('label', 'github');
  console.log(`\nMarkdown-бейджи для ${owner}/${repo}:\n`);
  console.log(`Звёзды:      [![GitHub stars](https://img.shields.io/github/stars/${owner}/${repo}?style=social)](https://github.com/${owner}/${repo})`);
  console.log(`Форки:       [![GitHub forks](https://img.shields.io/github/forks/${owner}/${repo}?style=social)](https://github.com/${owner}/${repo})`);
  console.log(`Лицензия:    [![License](https://img.shields.io/github/license/${owner}/${repo})](https://github.com/${owner}/${repo})`);
  console.log(`Issues:      [![GitHub issues](https://img.shields.io/github/issues/${owner}/${repo})](https://github.com/${owner}/${repo})`);
  console.log(`Релизы:      [![Release](https://img.shields.io/github/v/release/${owner}/${repo})](https://github.com/${owner}/${repo})`);
}

async function cmdTodo() {
  const { owner, repo } = askRepo('todo');
  const label = arg('label', 'TODO');
  const issues = await get(`/repos/${owner}/${repo}/issues`, { params: { state: 'all', per_page: 100 } });
  const found = issues.filter(i => (i.title + ' ' + (i.body || '')).includes(label));
  if (!found.length) return u.warn(`Issues с "${label}" не найдены.`);
  u.title(`Issues с меткой "${label}" (${found.length}):`);
  for (const it of found) {
    console.log(`  ${u.color('#' + it.number, 'cyan').padEnd(7)} [${it.state}] ${u.truncate(it.title, 60)}`);
  }
}

async function cmdCleanupBranches() {
  const { owner, repo } = askRepo('branches');
  const merged = await get(`/repos/${owner}/${repo}/branches`, { params: { merged: 'true', per_page: 100 } });
  if (!merged.length) return u.warn('Смёрженных веток нет.');
  u.title(`Смёрженные ветки (${merged.length}):`);
  for (const b of merged) console.log(`  ${b.name}`);
  u.info(`Для удаления: ght branches-delete ${owner}/${repo}`);
}

async function cmdBranchesDelete() {
  checkToken();
  const { owner, repo } = askRepo('branches-delete');
  const branches = process.argv.slice(process.argv.indexOf('branches-delete') + 2).filter(a => !a.startsWith('--'));
  if (!branches.length) return u.error('Использование: ght branches-delete OWNER/REPO branch1 branch2 ...');
  for (const b of branches) {
    try {
      await del(`/repos/${owner}/${repo}/git/refs/heads/${b}`);
      u.ok(`Ветка ${b} удалена.`);
    } catch (e) { u.warn(`Не удалось удалить ${b}: ${e.message}`); }
  }
}

async function cmdEvents() {
  checkToken();
  const login = arg('user', null) || (await get('/user')).login;
  const events = await paginate('GET', `/users/${login}/events`, { params: { per_page: 100 } }, 3);
  if (!events.length) return u.warn('Событий нет.');
  u.title(`Последние события @${login}:`);
  const icons = {
    PushEvent: '⬆', PullRequestEvent: '🔀', IssuesEvent: '🐛',
    IssueCommentEvent: '💬', WatchEvent: '⭐', ForkEvent: '⑂', CreateEvent: '✨', DeleteEvent: '🗑'
  };
  for (const ev of events.slice(0, 20)) {
    const icon = icons[ev.type] || '•';
    let desc = ev.type.replace('Event', '');
    if (ev.payload && ev.payload.commits && ev.payload.commits.length) {
      desc += ` (${ev.payload.commits.length} коммитов в ${ev.repo.name})`;
    } else if (ev.payload && ev.payload.action) {
      desc += ` ${ev.payload.action} в ${ev.repo.name}`;
    }
    console.log(`  ${icon} ${u.color(u.relativeTime(ev.created_at), 'dim').padEnd(10)} ${u.color(desc, 'cyan')}`);
  }
}

/* ================================================================
 * КОМАНДЫ — ACTIONS (расширение)
 * ================================================================ */

async function cmdActionsDispatch() {
  checkToken();
  const { owner, repo } = askRepo('dispatch');
  const id = process.argv[process.argv.indexOf('dispatch') + 1];
  if (!id) return u.error('Использование: ght actions dispatch OWNER/REPO <workflow_id|file> [--ref main] [--inputs JSON]');
  let ref = arg('ref', 'main');
  let workflowId = id;
  if (!/^\d+$/.test(id)) {
    const wfs = await get(`/repos/${owner}/${repo}/actions/workflows`, { params: { per_page: 100 } });
    const wf = wfs.workflows.find(w => w.path === id || w.name === id);
    if (!wf) return u.error('Workflow "' + id + '" не найден.');
    workflowId = wf.id;
  }
  let inputs = {};
  const raw = arg('inputs', '');
  if (raw) { try { inputs = JSON.parse(raw); } catch { return u.error('--inputs должен быть JSON-строкой.'); } }
  await post(`/repos/${owner}/${repo}/actions/workflows/${workflowId}/dispatches`, { body: { ref, inputs } });
  u.ok(`Workflow ${id} запущен на ветке ${ref}.`);
}

async function cmdActionsArtifacts() {
  const { owner, repo } = askRepo('artifacts');
  const res = await get(`/repos/${owner}/${repo}/actions/artifacts`, { params: { per_page: arg('limit', 30) } });
  const arts = res.artifacts || [];
  if (!arts.length) return u.warn('Артефактов нет.');
  u.title(`Артефакты ${owner}/${repo}:`);
  for (const a of arts) {
    const expired = a.expired ? u.color('(expired)', 'red') : '';
    console.log(`  ${u.color(a.id, 'cyan')}  ${u.truncate(a.name, 40).padEnd(42)} ${u.prettyBytes(a.size_in_bytes)} ${u.color(u.relativeTime(a.created_at), 'dim')} ${expired}`);
  }
}

async function cmdActionsWorkflows() {
  const { owner, repo } = askRepo('workflows');
  const res = await get(`/repos/${owner}/${repo}/actions/workflows`, { params: { per_page: 100 } });
  const wfs = res.workflows || [];
  if (!wfs.length) return u.warn('Workflow-файлов нет.');
  u.title(`Workflows ${owner}/${repo}:`);
  for (const w of wfs) {
    const state = w.state === 'active' ? u.color('active', 'green') : u.color(w.state, 'yellow');
    console.log(`  ${u.color(w.id, 'cyan')}  ${u.truncate(w.name, 30).padEnd(32)} ${state.padEnd(10)} ${u.color(w.path, 'dim')}`);
  }
}

async function cmdActionsSecretsList() {
  const { owner, repo } = askRepo('secrets');
  const res = await get(`/repos/${owner}/${repo}/actions/secrets`, { params: { per_page: 100 } });
  const secs = res.secrets || [];
  if (!secs.length) return u.warn('Секретов нет.');
  u.title(`Секреты Actions ${owner}/${repo}:`);
  for (const s of secs) {
    console.log(`  ${u.color(s.name, 'cyan').padEnd(30)} обновлён ${u.color(u.relativeTime(s.updated_at), 'dim')}`);
  }
}

async function cmdActionsSecretsSet() {
  checkToken();
  const { owner, repo } = askRepo('set');
  const name = arg('name', null);
  const value = arg('value', null);
  if (!name || !value) return u.error('Использование: ght actions secrets set OWNER/REPO --name NAME --value VALUE');
  await put(`/repos/${owner}/${repo}/actions/secrets/${name}`, { body: { encrypted_value: Buffer.from(value).toString('base64'), key_id: null } });
  u.ok(`Секрет ${name} установлен.`);
}

async function cmdActionsDownload() {
  const { owner, repo } = askRepo('download');
  const id = process.argv[process.argv.indexOf('download') + 1];
  if (!id) return u.error('Использование: ght actions download OWNER/REPO <artifact_id> [--out файл.zip]');
  const res = await get(`/repos/${owner}/${repo}/actions/artifacts/${id}/zip`, {});
  const out = arg('out', `artifact-${id}.zip`);
  fs.writeFileSync(out, Buffer.from(res));
  u.ok(`Артефакт сохранён: ${out}`);
}

/* ================================================================
 * КОМАНДЫ — ТЕГИ И ВЕТКИ
 * ================================================================ */

async function cmdTagList() {
  const { owner, repo } = askRepo('list');
  const tags = await paginate('GET', `/repos/${owner}/${repo}/tags`, { params: { per_page: 100 } }, 5);
  if (!tags.length) return u.warn('Тегов нет.');
  u.title(`Теги ${owner}/${repo}:`);
  for (const t of tags) {
    console.log(`  ${u.color(t.name, 'cyan')}  ${u.color(t.commit.sha.slice(0, 7), 'dim')}`);
  }
}

async function cmdTagCreate() {
  checkToken();
  const { owner, repo } = askRepo('create');
  const tag = process.argv[process.argv.indexOf('create') + 1];
  if (!tag) return u.error('Использование: ght tag create OWNER/REPO <tag> [--sha <sha>]');
  const sha = arg('sha', null);
  let target = sha;
  if (!target) {
    const r = await get(`/repos/${owner}/${repo}`);
    const ref = await get(`/repos/${owner}/${repo}/git/ref/heads/${r.default_branch}`);
    target = ref.object.sha;
  }
  await post(`/repos/${owner}/${repo}/git/refs`, { body: { ref: `refs/tags/${tag}`, sha: target } });
  u.ok(`Тег ${tag} создан (${target.slice(0, 7)}).`);
}

async function cmdBranchCreate() {
  checkToken();
  const { owner, repo } = askRepo('create');
  const name = process.argv[process.argv.indexOf('create') + 1];
  if (!name) return u.error('Использование: ght branch create OWNER/REPO <name> [--from main]');
  const from = arg('from', 'main');
  const ref = await get(`/repos/${owner}/${repo}/git/ref/heads/${from}`);
  await post(`/repos/${owner}/${repo}/git/refs`, { body: { ref: `refs/heads/${name}`, sha: ref.object.sha } });
  u.ok(`Ветка ${name} создана от ${from}.`);
}

async function cmdBranchList() {
  const { owner, repo } = askRepo('list');
  const branches = await paginate('GET', `/repos/${owner}/${repo}/branches`, { params: { per_page: 100 } }, 5);
  if (!branches.length) return u.warn('Веток нет.');
  u.title(`Ветки ${owner}/${repo}:`);
  for (const b of branches) {
    const prot = b.protected ? u.color('🔒', 'yellow') : '';
    console.log(`  ${prot} ${u.color(b.name, 'cyan')}  ${u.color(b.commit.sha.slice(0, 7), 'dim')}`);
  }
}

/* ================================================================
 * КОМАНДЫ — РЕЛИЗЫ (расширение)
 * ================================================================ */

async function cmdReleaseView() {
  const { owner, repo } = askRepo('view');
  const tag = process.argv[process.argv.indexOf('view') + 1];
  if (!tag) return u.error('Использование: ght release view OWNER/REPO <tag>');
  const rels = await get(`/repos/${owner}/${repo}/releases`, { params: { per_page: 100 } });
  const rel = rels.find(r => r.tag_name === tag);
  if (!rel) return u.error(`Релиз ${tag} не найден.`);
  u.title(`Релиз ${tag}`);
  console.log(`  Имя:         ${rel.name || '—'}`);
  console.log(`  Опубликован: ${u.prettyDate(rel.published_at)}`);
  console.log(`  Draft:       ${rel.draft ? 'да' : 'нет'}`);
  console.log(`  Prerelease:  ${rel.prerelease ? 'да' : 'нет'}`);
  if (rel.body) console.log(`\n  Описание:\n${rel.body.split('\n').map(l => '    ' + l).join('\n')}`);
  if (rel.assets && rel.assets.length) {
    console.log(`\n  Ассеты (${rel.assets.length}):`);
    for (const a of rel.assets) console.log(`    📎 ${a.name} (${u.prettyBytes(a.size)})`);
  }
}

async function cmdReleaseUpload() {
  checkToken();
  const { owner, repo } = askRepo('upload');
  const tag = process.argv[process.argv.indexOf('upload') + 1];
  const files = process.argv.slice(process.argv.indexOf('upload') + 2).filter(a => !a.startsWith('--'));
  if (!tag || !files.length) return u.error('Использование: ght release upload OWNER/REPO <tag> file1 file2 ...');
  const rels = await get(`/repos/${owner}/${repo}/releases`, { params: { per_page: 100 } });
  const rel = rels.find(r => r.tag_name === tag);
  if (!rel) return u.error(`Релиз ${tag} не найден.`);
  for (const f of files) {
    if (!fs.existsSync(f)) { u.warn(`Файл не найден: ${f}`); continue; }
    const asset = await uploadAsset(owner, repo, rel.id, f);
    u.ok(`Загружен ${asset.name} (${u.prettyBytes(asset.size)}).`);
  }
}

async function cmdReleaseDelete() {
  checkToken();
  const { owner, repo } = askRepo('delete');
  const tag = process.argv[process.argv.indexOf('delete') + 1];
  if (!tag) return u.error('Использование: ght release delete OWNER/REPO <tag>');
  const rels = await get(`/repos/${owner}/${repo}/releases`, { params: { per_page: 100 } });
  const rel = rels.find(r => r.tag_name === tag);
  if (!rel) return u.error(`Релиз ${tag} не найден.`);
  await del(`/repos/${owner}/${repo}/releases/${rel.id}`);
  u.ok(`Релиз ${tag} удалён.`);
}

/* ================================================================
 * КОМАНДЫ — PR (расширение)
 * ================================================================ */

async function cmdPrFiles() {
  const { owner, repo } = askRepo('files');
  const n = process.argv[process.argv.indexOf('files') + 1];
  if (!n) return u.error('Использование: ght pr files OWNER/REPO <номер>');
  const files = await paginate('GET', `/repos/${owner}/${repo}/pulls/${n}/files`, { params: { per_page: 100 } }, 5);
  if (!files.length) return u.warn('Файлов нет.');
  u.title(`Файлы в PR #${n}:`);
  let add = 0, del2 = 0;
  for (const f of files) {
    const status = u.color(f.status, f.status === 'added' ? 'green' : f.status === 'removed' ? 'red' : 'cyan');
    console.log(`  ${status.padEnd(8)} +${f.additions} -${f.deletions}  ${f.filename}`);
    add += f.additions; del2 += f.deletions;
  }
  console.log(`\n  Итого: +${add} -${del2}`);
}

async function cmdPrCheckout() {
  const { owner, repo } = askRepo('checkout');
  const n = process.argv[process.argv.indexOf('checkout') + 1];
  if (!n) return u.error('Использование: ght pr checkout OWNER/REPO <номер>');
  const execSync = require('child_process').execSync;
  const branch = `pr-${n}`;
  u.info(`Переключаюсь на PR #${n} (ветка ${branch})...`);
  try {
    execSync(`git fetch origin pull/${n}/head:${branch}`, { stdio: 'inherit' });
    execSync(`git checkout ${branch}`, { stdio: 'inherit' });
    u.ok(`Готово: вы на ветке ${branch} (PR #${n}).`);
  } catch (e) {
    u.error('Не удалось переключиться. Проверьте, что вы в git-репозитории и есть remote origin.');
  }
}

async function cmdPrReviewers() {
  checkToken();
  const { owner, repo } = askRepo('reviewers');
  const n = process.argv[process.argv.indexOf('reviewers') + 1];
  const adds = (arg('add', '') || '').split(',').filter(Boolean);
  if (!n || !adds.length) return u.error('Использование: ght pr reviewers OWNER/REPO <номер> --add login1,login2');
  await post(`/repos/${owner}/${repo}/pulls/${n}/requested_reviewers`, { body: { reviewers: adds } });
  u.ok(`Запрошено ревью от: ${adds.join(', ')}`);
}

/* ================================================================
 * КОМАНДЫ — МЕТКИ
 * ================================================================ */

async function cmdLabelCreate() {
  checkToken();
  const { owner, repo } = askRepo('create');
  const name = process.argv[process.argv.indexOf('create') + 1];
  if (!name) return u.error('Использование: ght label create OWNER/REPO <имя> [--color hex] [--desc "..."]');
  await post(`/repos/${owner}/${repo}/labels`, { body: { name, color: arg('color', 'd73a4a'), description: arg('desc', '') } });
  u.ok(`Метка ${name} создана.`);
}

async function cmdIssueLabel() {
  checkToken();
  const { owner, repo } = askRepo('label');
  const n = process.argv[process.argv.indexOf('label') + 1];
  const labels = (arg('add', '') || '').split(',').filter(Boolean);
  if (!n || !labels.length) return u.error('Использование: ght issue label OWNER/REPO <номер> --add bug,urgent');
  await post(`/repos/${owner}/${repo}/issues/${n}/labels`, { body: labels });
  u.ok(`Метки добавлены: ${labels.join(', ')}`);
}

async function cmdIssueUnlabel() {
  checkToken();
  const { owner, repo } = askRepo('unlabel');
  const n = process.argv[process.argv.indexOf('unlabel') + 1];
  const labels = (arg('remove', '') || '').split(',').filter(Boolean);
  if (!n || !labels.length) return u.error('Использование: ght issue unlabel OWNER/REPO <номер> --remove bug');
  for (const l of labels) {
    await del(`/repos/${owner}/${repo}/issues/${n}/labels/${encodeURIComponent(l)}`);
  }
  u.ok(`Метки удалены: ${labels.join(', ')}`);
}

/* ================================================================
 * КОМАНДЫ — ORGANIZATIONS
 * ================================================================ */

async function cmdOrgRepos() {
  const org = process.argv[process.argv.indexOf('repos') + 1];
  if (!org) return u.error('Использование: ght org repos <org>');
  const repos = await paginate('GET', `/orgs/${org}/repos`, { params: { per_page: 100, type: 'all' } }, 10);
  if (!repos.length) return u.warn('Репозиториев нет.');
  u.title(`Репозитории ${org} (${repos.length}):`);
  for (const r of repos) {
    const priv = r.private ? u.color('(private)', 'yellow') : '';
    console.log(`  ${u.color(r.name, 'cyan').padEnd(30)} ⭐${r.stargazers_count} ${priv}`);
  }
}

async function cmdOrgMembers() {
  const org = process.argv[process.argv.indexOf('members') + 1];
  if (!org) return u.error('Использование: ght org members <org>');
  const members = await paginate('GET', `/orgs/${org}/members`, { params: { per_page: 100 } }, 10);
  if (!members.length) return u.warn('Участников нет.');
  u.title(`Участники ${org} (${members.length}):`);
  for (const m of members) console.log(`  ${u.color('@' + m.login, 'cyan')}`);
}

async function cmdOrgTeams() {
  const org = process.argv[process.argv.indexOf('teams') + 1];
  if (!org) return u.error('Использование: ght org teams <org>');
  const teams = await paginate('GET', `/orgs/${org}/teams`, { params: { per_page: 100 } }, 10);
  if (!teams.length) return u.warn('Команд нет.');
  u.title(`Команды ${org} (${teams.length}):`);
  for (const t of teams) console.log(`  ${u.color(t.name, 'cyan').padEnd(30)} 👥 ${t.members_count || '?'} участников`);
}

/* ================================================================
 * КОМАНДЫ — PAGES, ПОЛЬЗОВАТЕЛИ, РАЗНОЕ
 * ================================================================ */

async function cmdPagesEnable() {
  checkToken();
  const { owner, repo } = askRepo('enable');
  const branch = arg('branch', 'gh-pages');
  await post(`/repos/${owner}/${repo}/pages`, { body: { source: { branch, path: '/' } } });
  u.ok(`GitHub Pages включены (${branch}).`);
}

async function cmdPagesStatus() {
  const { owner, repo } = askRepo('status');
  const p = await get(`/repos/${owner}/${repo}/pages`);
  console.log(`  Статус:     ${u.color(p.status, 'green')}`);
  console.log(`  Ветка:      ${p.source ? p.source.branch : '—'}`);
  console.log(`  URL:        ${p.html_url || '—'}`);
}

async function cmdUserSearch() {
  const q = process.argv.slice(process.argv.indexOf('search') + 1).filter(a => !a.startsWith('--')).join(' ');
  if (!q) return u.error('Использование: ght user search "<запрос>"');
  const res = await get('/search/users', { params: { q, per_page: arg('limit', 15) } });
  const items = res.items || [];
  if (!items.length) return u.warn('Никого не найдено.');
  u.title(`Пользователи по запросу "${q}":`);
  for (const usr of items) console.log(`  ${u.color('@' + usr.login, 'cyan').padEnd(28)} ⭐${usr.score || 0}`);
}

async function cmdRepoArchive() {
  checkToken();
  const { owner, repo } = askRepo('archive');
  await patch(`/repos/${owner}/${repo}`, { body: { archived: true } });
  u.ok(`${owner}/${repo} заархивирован.`);
}

async function cmdRepoUnarchive() {
  checkToken();
  const { owner, repo } = askRepo('unarchive');
  await patch(`/repos/${owner}/${repo}`, { body: { archived: false } });
  u.ok(`${owner}/${repo} разархивирован.`);
}

async function cmdNotifications() {
  checkToken();
  const res = await get('/notifications', { params: { per_page: arg('limit', 20) } });
  if (!res.length) return u.warn('Уведомлений нет.');
  u.title(`Уведомления (${res.length}):`);
  for (const n of res) {
    const reason = u.color('(' + n.reason + ')', 'dim');
    console.log(`  ${u.color(n.subject.type, 'cyan').padEnd(12)} ${u.truncate(n.subject.title, 55).padEnd(57)} ${reason}  ${u.color(n.repository.full_name, 'dim')}`);
  }
}

async function cmdConfigSet() {
  const key = process.argv[process.argv.indexOf('set') + 1];
  const value = process.argv[process.argv.indexOf('set') + 2];
  if (!key || !value) return u.error('Использование: ght config set repo OWNER/REPO');
  setConfig(key, value);
  u.ok(`Сохранено: ${key} = ${value}`);
}

async function cmdConfigShow() {
  const cfg = loadConfig();
  console.log('  token:        ' + (cfg.token ? '✓ задан' : '— (не задан)'));
  console.log('  baseUrl:      ' + cfg.baseUrl);
  console.log('  default repo: ' + (getConfig('repo') || '—'));
}

/* ================================================================
 * HELP & DISPATCH
 * ================================================================ */

const COMMANDS = [
  ['auth set <TOKEN>', 'сохранить токен GitHub'],
  ['auth remove', 'удалить сохранённый токен'],
  ['auth status', 'проверить авторизацию'],
  ['profile [--user login]', 'информация о пользователе'],
  ['stats', 'статистика аккаунта (звёзды, языки, активность)'],
  ['repo create <имя> [--desc] [--private]', 'создать репозиторий'],
  ['repo delete OWNER/REPO --yes', 'удалить репозиторий'],
  ['repo view OWNER/REPO', 'детальная информация о репозитории'],
  ['repo list [mine|starred|forked]', 'список репозиториев'],
  ['repo search <запрос> [--lang] [--stars]', 'поиск репозиториев'],
  ['repo fork OWNER/REPO', 'форкнуть репозиторий'],
  ['repo topics OWNER/REPO t1 t2', 'установить темы (topics)'],
  ['repo rename OWNER/REPO --name X', 'переименовать репозиторий'],
  ['repo clone OWNER/REPO', 'клонировать репозиторий'],
  ['repo contributors OWNER/REPO', 'список контрибьюторов'],
  ['repo tree OWNER/REPO [--branch]', 'дерево файлов репозитория'],
  ['issue create OWNER/REPO "title" [--body] [--label]', 'создать issue'],
  ['issue list OWNER/REPO [--state]', 'список issues'],
  ['issue close OWNER/REPO <n>', 'закрыть issue'],
  ['issue open OWNER/REPO <n>', 'открыть issue заново'],
  ['issue view OWNER/REPO <n>', 'просмотр issue'],
  ['issue comment OWNER/REPO <n> --body "..."', 'комментировать issue'],
  ['issue assign OWNER/REPO <n> --user login', 'назначить исполнителя'],
  ['issue search <запрос>', 'поиск по issues'],
  ['pr list OWNER/REPO [--state]', 'список pull requests'],
  ['pr create OWNER/REPO "title" --head b [--base]', 'создать PR'],
  ['pr merge OWNER/REPO <n> [--method]', 'смёржить PR'],
  ['pr close OWNER/REPO <n>', 'закрыть PR'],
  ['pr review OWNER/REPO <n> [--event]', 'оставить ревью'],
  ['pr diff OWNER/REPO <n>', 'показать diff PR'],
  ['pr check OWNER/REPO <n>', 'проверки (checks) PR'],
  ['gist create file1 [file2] [--desc] [--public]', 'создать gist'],
  ['gist list', 'список ваших gists'],
  ['gist delete <id>', 'удалить gist'],
  ['actions list OWNER/REPO', 'последние запуски Actions'],
  ['actions rerun OWNER/REPO <run_id>', 'перезапустить workflow'],
  ['actions cancel OWNER/REPO <run_id>', 'отменить запуск'],
  ['actions logs OWNER/REPO <run_id>', 'ссылка на логи'],
  ['actions dispatch OWNER/REPO <workflow> [--ref] [--inputs]', 'запустить workflow вручную'],
  ['actions workflows OWNER/REPO', 'список workflow-файлов'],
  ['actions artifacts OWNER/REPO', 'список артефактов'],
  ['actions download OWNER/REPO <id> [--out]', 'скачать артефакт'],
  ['actions secrets list OWNER/REPO', 'список секретов Actions'],
  ['actions secrets set OWNER/REPO --name --value', 'установить секрет Actions'],
  ['tag list OWNER/REPO', 'список тегов'],
  ['tag create OWNER/REPO <tag> [--sha]', 'создать тег'],
  ['branch create OWNER/REPO <name> [--from]', 'создать ветку'],
  ['branch list OWNER/REPO', 'список веток'],
  ['release create OWNER/REPO <tag> [--name] [--notes]', 'создать релиз'],
  ['release list OWNER/REPO', 'список релизов'],
  ['release view OWNER/REPO <tag>', 'просмотр релиза'],
  ['release upload OWNER/REPO <tag> file...', 'загрузить файлы в релиз'],
  ['release delete OWNER/REPO <tag>', 'удалить релиз'],
  ['pr files OWNER/REPO <n>', 'файлы, изменённые в PR'],
  ['pr checkout OWNER/REPO <n>', 'переключиться на ветку PR'],
  ['pr reviewers OWNER/REPO <n> --add login', 'запросить ревьюеров'],
  ['label create OWNER/REPO <имя> [--color]', 'создать метку'],
  ['issue label OWNER/REPO <n> --add a,b', 'добавить метки к issue'],
  ['issue unlabel OWNER/REPO <n> --remove a', 'убрать метки с issue'],
  ['org repos <org>', 'репозитории организации'],
  ['org members <org>', 'участники организации'],
  ['org teams <org>', 'команды организации'],
  ['pages enable OWNER/REPO [--branch]', 'включить GitHub Pages'],
  ['pages status OWNER/REPO', 'статус GitHub Pages'],
  ['user search "<запрос>"', 'поиск пользователей'],
  ['repo archive OWNER/REPO', 'архивировать репозиторий'],
  ['repo unarchive OWNER/REPO', 'разархивировать репозиторий'],
  ['notifications', 'лента уведомлений'],
  ['config set repo OWNER/REPO', 'сохранить дефолтный репозиторий'],
  ['config show', 'показать настройки'],
  ['star OWNER/REPO', 'поставить звезду'],
  ['unstar OWNER/REPO', 'убрать звезду'],
  ['watch OWNER/REPO', 'подписаться на репозиторий'],
  ['unwatch OWNER/REPO', 'отписаться от репозитория'],
  ['follow <логин>', 'подписаться на пользователя'],
  ['unfollow <логин>', 'отписаться от пользователя'],
  ['init', 'инициализировать проект (README + .gitignore)'],
  ['gitignore [--lang node]', 'создать .gitignore'],
  ['readme [--name] [--desc] [--badges]', 'сгенерировать README.md'],
  ['license [--type mit|apache|gpl] [--holder]', 'создать LICENSE'],
  ['issue-templates', 'шаблоны issues (.github/ISSUE_TEMPLATE)'],
  ['security', 'создать SECURITY.md'],
  ['contributing', 'создать CONTRIBUTING.md'],
  ['workflow [--name ci|publish|stale]', 'создать GitHub Actions workflow'],
  ['report repo OWNER/REPO', 'HTML-отчёт по репозиторию'],
  ['report user [--user login]', 'HTML-отчёт по пользователю'],
  ['report top', 'HTML-отчёт: топ ваших репозиториев'],
  ['trending [--period daily|weekly|monthly]', 'тренды GitHub'],
  ['code search "<запрос>" [--lang]', 'поиск по коду'],
  ['rate-limit', 'статус лимита API'],
  ['rate-reset', 'когда сбросится лимит'],
  ['contributors find <запрос>', 'проекты с задачами для новичков'],
  ['weekly OWNER/REPO', 'график коммитов за 52 недели'],
  ['badge OWNER/REPO', 'сгенерировать бейджи для README'],
  ['todo OWNER/REPO [--label TODO]', 'найти issues по метке'],
  ['cleanup-branches OWNER/REPO', 'найти смёрженные ветки'],
  ['branches-delete OWNER/REPO b1 b2', 'удалить ветки'],
  ['events [--user login]', 'лента активности'],
  ['help', 'показать помощь'],
  ['version', 'версия инструмента']
];

function showHelp() {
  console.log(u.color('\n🛠  GitHub Multitool v' + VERSION + ' — 90+ команд для разработчиков\n', 'bold'));
  console.log('Использование: ght <команда> [аргументы]\n');
  console.log(u.color('АВТОРИЗАЦИЯ', 'blue'));
  console.log('  ght auth set <TOKEN>    # токен из GitHub → Settings → Developer settings');
  console.log('  ght auth status\n');
  console.log(u.color('ПОЛНЫЙ СПИСОК КОМАНД (' + COMMANDS.length + ')', 'blue'));
  for (const [cmd, desc] of COMMANDS) {
    console.log(`  ${u.color(cmd.padEnd(42), 'cyan')} ${desc}`);
  }
  console.log(u.color('\nПримеры:', 'blue'));
  console.log('  ght repo create my-app --desc "Моё приложение"');
  console.log('  ght issue create owner/repo "Найден баг" --body "Описание" --label bug');
  console.log('  ght pr merge owner/repo 12 --method squash');
  console.log('  ght report repo owner/repo    # → report-repo.html\n');
}

async function main(argv) {
  const cmd = argv[0];
  if (!cmd || cmd === 'help' || cmd === '--help' || cmd === '-h') return showHelp();
  if (cmd === 'version' || cmd === '--version' || cmd === '-v') {
    console.log('github-multitool v' + VERSION);
    return;
  }
  const table = {
    'auth': { set: cmdAuthSet, remove: cmdAuthRemove, status: cmdAuthStatus },
    'profile': cmdProfile,
    'stats': cmdStats,
    'repo': {
      'create': cmdRepoCreate, 'delete': cmdRepoDelete, 'view': cmdRepoView,
      'list': cmdReposList, 'search': cmdReposSearch, 'fork': cmdRepoFork,
      'topics': cmdRepoTopics, 'rename': cmdRepoRename, 'clone': cmdRepoClone,
      'contributors': cmdRepoContributors, 'tree': cmdRepoTree,
      'archive': cmdRepoArchive, 'unarchive': cmdRepoUnarchive
    },
    'repos': { // алиас для repo (repo list / repos list — оба работают)
      'create': cmdRepoCreate, 'delete': cmdRepoDelete, 'view': cmdRepoView,
      'list': cmdReposList, 'search': cmdReposSearch, 'fork': cmdRepoFork,
      'topics': cmdRepoTopics, 'rename': cmdRepoRename, 'clone': cmdRepoClone,
      'contributors': cmdRepoContributors, 'tree': cmdRepoTree,
      'archive': cmdRepoArchive, 'unarchive': cmdRepoUnarchive
    },
    'issue': {
      'create': cmdIssueCreate, 'list': cmdIssueList, 'close': cmdIssueClose,
      'open': cmdIssueOpen, 'view': cmdIssueView, 'comment': cmdIssueComment,
      'assign': cmdIssueAssign, 'search': cmdIssueSearch,
      'label': cmdIssueLabel, 'unlabel': cmdIssueUnlabel
    },
    'org': { 'repos': cmdOrgRepos, 'members': cmdOrgMembers, 'teams': cmdOrgTeams },
    'pages': { 'enable': cmdPagesEnable, 'status': cmdPagesStatus },
    'user': { 'search': cmdUserSearch },
    'notifications': cmdNotifications,
    'config': { 'set': cmdConfigSet, 'show': cmdConfigShow },
    'pr': {
      'list': cmdPrList, 'create': cmdPrCreate, 'merge': cmdPrMerge,
      'close': cmdPrClose, 'review': cmdPrReview, 'diff': cmdPrDiff, 'check': cmdPrCheck,
      'files': cmdPrFiles, 'checkout': cmdPrCheckout, 'reviewers': cmdPrReviewers
    },
    'label': { 'create': cmdLabelCreate },
    'gist': { 'create': cmdGistCreate, 'list': cmdGistList, 'delete': cmdGistDelete },
    'actions': {
      'list': cmdActionsList, 'rerun': cmdActionsRerun, 'cancel': cmdActionsCancel, 'logs': cmdActionsLogs,
      'dispatch': cmdActionsDispatch, 'workflows': cmdActionsWorkflows,
      'artifacts': cmdActionsArtifacts, 'download': cmdActionsDownload,
      'secrets': { 'list': cmdActionsSecretsList, 'set': cmdActionsSecretsSet }
    },
    'tag': { 'list': cmdTagList, 'create': cmdTagCreate },
    'branch': { 'list': cmdBranchList, 'create': cmdBranchCreate },
    'release': { 'create': cmdReleaseCreate, 'list': cmdReleaseList, 'view': cmdReleaseView, 'upload': cmdReleaseUpload, 'delete': cmdReleaseDelete },
    'star': cmdStar, 'unstar': cmdUnstar, 'watch': cmdWatch, 'unwatch': cmdUnwatch,
    'follow': cmdFollow, 'unfollow': cmdUnfollow,
    'init': cmdInit, 'gitignore': cmdGitignore, 'readme': cmdReadme,
    'license': cmdLicense, 'issue-templates': cmdIssueTemplates, 'security': cmdSecurity,
    'contributing': cmdContributing, 'workflow': cmdWorkflow,
    'report': { 'repo': cmdReportRepo, 'user': cmdReportUser, 'top': cmdReportTop },
    'trending': cmdTrending, 'code': { 'search': cmdCodeSearch },
    'rate-limit': cmdRateLimit, 'rate-reset': cmdRateReset,
    'contributors': { 'find': cmdContributorsFind },
    'weekly': cmdWeekly, 'badge': cmdBadge, 'todo': cmdTodo,
    'cleanup-branches': cmdCleanupBranches, 'branches-delete': cmdBranchesDelete,
    'events': cmdEvents
  };

  try {
    let handler = table[cmd];
    if (typeof handler === 'object') {
      const sub = argv[1];
      handler = handler[sub];
      if (!handler) {
        u.error(`Неизвестная подкоманда: ght ${cmd} ${sub || ''}`);
        u.info('Список команд: ght help');
        return;
      }
    }
    if (typeof handler !== 'function') {
      u.error(`Неизвестная команда: ght ${cmd}`);
      u.info('Список команд: ght help');
      return;
    }
    await handler();
  } catch (e) {
    if (e instanceof GitHubError) {
      u.error(`GitHub API (${e.status}): ${e.message}`);
      if (e.status === 401) u.info('Проверьте токен: ght auth set <TOKEN>');
      if (e.status === 403) u.info('Возможно, исчерпан лимит запросов: ght rate-limit');
      if (e.status === 404) u.info('Не найдено — проверьте владельца/имя/права доступа.');
    } else {
      u.error(e.message || String(e));
    }
    process.exitCode = 1;
  }
}

module.exports = { main, VERSION };
