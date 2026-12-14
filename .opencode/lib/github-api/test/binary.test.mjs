import { test } from 'node:test';
import assert from 'node:assert/strict';

import { isBinaryPath, looksBinary, shouldCommitAsBinary } from '../dist/binary.js';

test('isBinaryPath recognises image and media extensions', () => {
  assert.equal(isBinaryPath('screenshot_20261213_231139_13.png'), true);
  assert.equal(isBinaryPath('assets/photo.JPG'), true);
  assert.equal(isBinaryPath('sound.ogg'), true);
  assert.equal(isBinaryPath('font.woff2'), true);
  assert.equal(isBinaryPath('archive.tar.gz'), true);
  assert.equal(isBinaryPath('image.png?raw=true'), true);
});

test('isBinaryPath keeps text extensions and extensionless files textual', () => {
  assert.equal(isBinaryPath('index.html'), false);
  assert.equal(isBinaryPath('buglist_230049.txt'), false);
  assert.equal(isBinaryPath('gdd.md'), false);
  assert.equal(isBinaryPath('README'), false);
  assert.equal(isBinaryPath('data.json'), false);
});

test('looksBinary detects a PNG signature with NUL bytes', () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
  assert.equal(looksBinary(png), true);
});

test('looksBinary detects invalid UTF-8 even without NUL bytes', () => {
  // 0xFF is never valid UTF-8; the decode/re-encode round trip changes bytes.
  assert.equal(looksBinary(Buffer.from([0xff, 0xfe, 0xfd])), true);
});

test('looksBinary accepts real UTF-8 text including umlauts and CRLF', () => {
  const text = Buffer.from('Sleigh Getaway — Grüße\r\nline 2\r\n', 'utf8');
  assert.equal(looksBinary(text), false);
});

test('looksBinary treats an empty buffer as text', () => {
  assert.equal(looksBinary(Buffer.alloc(0)), false);
});

test('shouldCommitAsBinary combines extension and byte sniffing', () => {
  assert.equal(shouldCommitAsBinary('a.png', Buffer.from('plain text')), true);
  assert.equal(shouldCommitAsBinary('notes.txt', Buffer.from([0x00, 0x01])), true);
  assert.equal(shouldCommitAsBinary('notes.txt', Buffer.from('hello', 'utf8')), false);
});
