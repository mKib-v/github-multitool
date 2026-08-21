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

const DEFAULT_CONFIG = {
  token: null,
  baseUrl: 'https://api.github.com',
  timeout: 15000,
  userAgent: 'github-multitool/1.0.0'
};

function loadConfig() {
  const cfg = { ...DEFAULT_CONFIG };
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

function clearToken() {
  if (fs.existsSync(TOKEN_FILE)) {
    fs.unlinkSync(TOKEN_FILE);
    return true;
  }
  return false;
}

module.exports = { loadConfig, saveToken, clearToken, TOKEN_FILE, DEFAULT_CONFIG };
