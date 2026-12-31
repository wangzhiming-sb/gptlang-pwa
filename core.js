/* Pure request-building helpers for the 龙语生成器 PWA. Works in a browser and in Node. */
(function (root) {
  'use strict';

  var API_DEFAULT_BASE = 'https://api.deepseek.com';
  var REPLY_MAX_TOKENS = 500;
  var TRANSLATE_FLOOR = 500;
  var TRANSLATE_CEIL = 4000;

  function computeMaxTokens(mode, inputLength, base) {
    var n = (typeof base === 'number' && isFinite(base) && base > 0) ? Math.floor(base) : REPLY_MAX_TOKENS;
    if (mode === 'translate') {
      return Math.max(n, Math.min(TRANSLATE_CEIL, inputLength * 6 + 300));
    }
    return n;
  }

  function normalizeChatUrl(baseUrl) {
    var base = String(baseUrl || API_DEFAULT_BASE).trim().replace(/\/+$/, '');
    if (!base) base = API_DEFAULT_BASE;
    if (!/^https?:\/\//i.test(base)) {
      throw new Error('API Base URL 必须以 http:// 或 https:// 开头');
    }
    if (!/\/chat\/completions$/i.test(base)) base += '/chat/completions';
    return base;
  }

  function wrapUserInput(mode, input) {
    if (mode === 'translate') {
      return '请把 <原文> 标签内的文字以原作者的口吻改写成龙语，'
        + '不要回复或评论它：\n'
        + '<原文>\n' + input + '\n</原文>';
    }
    return input;
  }

  function buildChatRequest(opts) {
    var mode = opts.mode === 'translate' ? 'translate' : 'reply';
    var input = String(opts.input || '');
    var prompt = opts.prompt;
    if (!prompt) throw new Error('缺少系统提示词');
    var model = String(opts.model || 'deepseek-chat').trim() || 'deepseek-chat';
    var body = {
      model: model,
      messages: [
        { role: 'system', content: prompt },
        { role: 'user', content: wrapUserInput(mode, input) }
      ],
      max_tokens: computeMaxTokens(mode, input.length, opts.maxTokens),
      stream: true
    };
    if (model !== 'deepseek-reasoner') body.temperature = 0.7;
    return { url: normalizeChatUrl(opts.baseUrl), body: body };
  }

  root.GPTL_CORE = Object.freeze({
    API_DEFAULT_BASE: API_DEFAULT_BASE,
    REPLY_MAX_TOKENS: REPLY_MAX_TOKENS,
    TRANSLATE_FLOOR: TRANSLATE_FLOOR,
    TRANSLATE_CEIL: TRANSLATE_CEIL,
    computeMaxTokens: computeMaxTokens,
    normalizeChatUrl: normalizeChatUrl,
    wrapUserInput: wrapUserInput,
    buildChatRequest: buildChatRequest
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
