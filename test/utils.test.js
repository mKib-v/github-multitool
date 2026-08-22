'use strict';

const test = require('node:test');
const assert = require('node:assert');
const u = require('../src/utils');

test('prettyNumber форматирует числа', () => {
  assert.strictEqual(u.prettyNumber(1000), '1,000');
  assert.strictEqual(u.prettyNumber(undefined), '—');
  assert.strictEqual(u.prettyNumber(0), '0');
});

test('prettyBytes переводит байты в читаемый вид', () => {
  assert.strictEqual(u.prettyBytes(500), '500 B');
  assert.strictEqual(u.prettyBytes(2048), '2.0 KB');
  assert.strictEqual(u.prettyBytes(undefined), '—');
});

test('truncate обрезает длинные строки', () => {
  assert.strictEqual(u.truncate('короткая строка', 100), 'короткая строка');
  const long = 'a'.repeat(50);
  assert.ok(u.truncate(long, 10).length <= 10);
  assert.strictEqual(u.truncate('', 10), '');
});

test('bar возвращает строку без ошибок', () => {
  assert.strictEqual(typeof u.bar(5, 10), 'string');
  assert.strictEqual(u.bar(5, 0), '∅');
});

test('languageColor возвращает цвет для известного языка и fallback', () => {
  assert.strictEqual(u.languageColor('JavaScript'), '#f1e05a');
  assert.strictEqual(u.languageColor('Несуществующий'), '#8b949e');
});

test('pick выбирает только переданные ключи', () => {
  const obj = { a: 1, b: 2, c: 3 };
  assert.deepStrictEqual(u.pick(obj, ['a', 'c']), { a: 1, c: 3 });
  assert.deepStrictEqual(u.pick(obj, ['x']), {});
});

test('repoUrl строит корректный URL', () => {
  assert.strictEqual(u.repoUrl('owner', 'repo'), 'https://github.com/owner/repo');
});

test('relativeTime корректно обрабатывает пустые значения', () => {
  assert.strictEqual(u.relativeTime(null), '—');
  assert.strictEqual(u.relativeTime(''), '—');
});
