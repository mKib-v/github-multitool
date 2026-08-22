'use strict';

/**
 * Конфигурация и хранение токена GitHub.
 * Токен хранится локально в файле .ght-token (игнорируется git).
 * Никогда не логируется и не отправляется наружу.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');

const TOKEN_FILE = path.join(process.cwd(), '.ght-token');
const CONFIG_FILE = path.join(os.homedir(), '.ght-config.json');

const DEFAULT_CONFIG = {
  token: null,
  baseUrl: 'https://api.github.com',
  timeout: 15000,
  userAgent: 'github-multitool/1.0.0',
  defaultRepo: null
};

function loadConfig() {
  const cfg = { ...DEFAULT_CONFIG, ...loadUserConfig() };
  // 1. Переменная окружения
  if (process.env.GH_TOKEN || process.env.GITHUB_TOKEN) {
    cfg.token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
  }
  // 2. Файл .ght-token в текущей директории
  if (!cfg.token && fs.existsSync(TOKEN_FILE)) {
    cfg.token = fs.readFileSync(TOKEN_FILE, 'utf8').trim();
  }
  // 3. Файл в домашней директории
  if (!cfg.token) {
    const homeFile = path.join(os.homedir(), '.ght-token');
    if (fs.existsSync(homeFile)) {
      cfg.token = fs.readFileSync(homeFile, 'utf8').trim();
    }
  }
  return cfg;
}

function saveToken(token) {
  fs.writeFileSync(TOKEN_FILE, token.trim(), { mode: 0o600 });
  return TOKEN_FILE;
}

/** Загрузить пользовательские настройки из ~/.ght-config.json и наложить на дефолт. */
function loadUserConfig() {
  try {
    if (fs.existsSync(CONFIG_FILE)) {
      return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
    }
  } catch { /* игнорируем повреждённый файл */ }
  return {};
}

function setConfig(key, value) {
  const cfg = loadUserConfig();
  cfg[key] = value;
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(cfg, null, 2), { mode: 0o600 });
  return CONFIG_FILE;
}

function getConfig(key) {
  return loadUserConfig()[key] ?? null;
}

function clearToken() {
  if (fs.existsSync(TOKEN_FILE)) {
    fs.unlinkSync(TOKEN_FILE);
    return true;
  }
  return false;
}

module.exports = { loadConfig, saveToken, clearToken, TOKEN_FILE, CONFIG_FILE, DEFAULT_CONFIG, setConfig, getConfig };
