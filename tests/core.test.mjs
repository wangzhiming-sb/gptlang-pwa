import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
vm.runInThisContext(fs.readFileSync(path.join(root, 'core.js'), 'utf8'));
const CORE = globalThis.GPTL_CORE;

const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(root, 'prompts.js'), 'utf8'), sandbox);
const PROMPTS = sandbox.window.GPTL_PROMPTS;

const sha256 = (s) => crypto.createHash('sha256').update(s, 'utf8').digest('hex');

// Prompts must be byte-identical to the desktop app's prompts (hashes checked against main.py).
assert.equal(PROMPTS.reply.length, 2408);
assert.equal(PROMPTS.translate.length, 1750);
assert.equal(sha256(PROMPTS.reply), 'a8b63fe8e911b3a9a2947f76c6b7440fce284117b3493a9242925aa8d8865a1b');
assert.equal(sha256(PROMPTS.translate), '42696253f206aa1fb401bea9d53aeaa0cc0e2e5019756bf542b82868bce1e14d');

// max_tokens: same rule as the desktop app.
assert.equal(CORE.computeMaxTokens('reply', 10000, 500), 500);
assert.equal(CORE.computeMaxTokens('translate', 10, 500), 500);
assert.equal(CORE.computeMaxTokens('translate', 100, 500), 900);
assert.equal(CORE.computeMaxTokens('translate', 1000, 500), 4000);
assert.equal(CORE.computeMaxTokens('translate', 50, 800), 800);
assert.equal(CORE.computeMaxTokens('translate', 50, NaN), 600);

// Base URL handling.
assert.equal(CORE.normalizeChatUrl(''), 'https://api.deepseek.com/chat/completions');
assert.equal(CORE.normalizeChatUrl('https://api.deepseek.com'), 'https://api.deepseek.com/chat/completions');
assert.equal(CORE.normalizeChatUrl('https://api.deepseek.com/v1/'), 'https://api.deepseek.com/v1/chat/completions');
assert.equal(CORE.normalizeChatUrl('https://api.deepseek.com/chat/completions'), 'https://api.deepseek.com/chat/completions');
assert.equal(CORE.normalizeChatUrl('http://127.0.0.1:8123/mock/v1'), 'http://127.0.0.1:8123/mock/v1/chat/completions');
assert.throws(() => CORE.normalizeChatUrl('ftp://example.com'));

// User-input wrapping, copied from main.py's translate mode.
assert.equal(CORE.wrapUserInput('reply', '你好'), '你好');
assert.equal(
  CORE.wrapUserInput('translate', '你好'),
  '请把 <原文> 标签内的文字以原作者的口吻改写成龙语，不要回复或评论它：\n<原文>\n你好\n</原文>'
);

// Reply request.
let req = CORE.buildChatRequest({
  mode: 'reply', input: '我朋友不回我消息', prompt: PROMPTS.reply,
  model: 'deepseek-chat', baseUrl: 'https://api.deepseek.com'
});
assert.equal(req.url, 'https://api.deepseek.com/chat/completions');
assert.equal(req.body.model, 'deepseek-chat');
assert.equal(req.body.temperature, 0.7);
assert.equal(req.body.max_tokens, 500);
assert.equal(req.body.stream, true);
assert.equal(req.body.messages.length, 2);
assert.equal(req.body.messages[0].role, 'system');
assert.equal(req.body.messages[0].content, PROMPTS.reply);
assert.equal(req.body.messages[1].content, '我朋友不回我消息');

// Translate request.
const longText = '啊'.repeat(100);
req = CORE.buildChatRequest({
  mode: 'translate', input: longText, prompt: PROMPTS.translate,
  model: 'deepseek-chat', baseUrl: 'https://api.deepseek.com/v1'
});
assert.equal(req.url, 'https://api.deepseek.com/v1/chat/completions');
assert.equal(req.body.messages[0].content, PROMPTS.translate);
assert.ok(req.body.messages[1].content.includes('<原文>\n' + longText + '\n</原文>'));
assert.equal(req.body.max_tokens, 900);

// deepseek-reasoner ignores temperature, so it is omitted.
req = CORE.buildChatRequest({
  mode: 'reply', input: 'x', prompt: PROMPTS.reply,
  model: 'deepseek-reasoner', baseUrl: 'https://api.deepseek.com'
});
assert.equal(req.body.temperature, undefined);
assert.equal(req.body.model, 'deepseek-reasoner');

// Missing prompt is rejected.
assert.throws(() => CORE.buildChatRequest({ mode: 'reply', input: 'x', prompt: '' }));

console.log('core tests passed: ' + 24 + ' assertions / checks');
