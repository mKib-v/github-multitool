'use strict';

const test = require('node:test');
const assert = require('node:assert');
const api = require('../src/api');

// Тестируем только чистые вспомогательные части API-модуля без сети.
// Для сетевых запросов потребовался бы настоящий токен — здесь их не вызываем.

test('модуль экспортирует все нужные функции', () => {
  for (const fn of ['api', 'paginate', 'get', 'post', 'patch', 'del', 'put', 'checkToken', 'uploadAsset', 'request', 'GitHubError']) {
    assert.ok(fn in api, `отсутствует экспорт ${fn}`);
  }
});

test('GitHubError — корректный класс', () => {
  const err = new api.GitHubError(404, 'Not Found', { foo: 'bar' });
  assert.strictEqual(err.status, 404);
  assert.strictEqual(err.message, 'Not Found');
  assert.deepStrictEqual(err.details, { foo: 'bar' });
});
