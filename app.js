(function () {
  'use strict';

  var CORE = window.GPTL_CORE;
  var PROMPTS = window.GPTL_PROMPTS || {};
  var KEYS = { settings: 'gptlang.settings.v1', mode: 'gptlang.mode.v1' };
  var DEFAULT_SETTINGS = { apiKey: '', model: 'deepseek-chat', baseUrl: CORE.API_DEFAULT_BASE };
  var MODES = {
    reply: {
      hint: '对方说了什么？贴进来，生成一条龙语回复。',
      placeholder: '请输入对方的消息…',
      button: '生成龙语',
      promptKey: 'reply'
    },
    translate: {
      hint: '把你自己的话改写成龙语，保留原意和说话人，不回复原文。',
      placeholder: '请输入要翻译成龙语的一段话…',
      button: '翻译成龙语',
      promptKey: 'translate'
    }
  };

  var state = {
    mode: 'reply',
    generating: false,
    reply: '',
    reasoning: '',
    abort: null,
    renderTimer: null,
    toastTimer: null
  };
  var el = {};

  function AppError(message) {
    this.name = 'AppError';
    this.message = message;
  }
  AppError.prototype = Object.create(Error.prototype);
  AppError.prototype.constructor = AppError;

  function $(id) { return document.getElementById(id); }

  function readStorage(key) {
    try { return window.localStorage.getItem(key); } catch (e) { return null; }
  }

  function writeStorage(key, value) {
    try { window.localStorage.setItem(key, value); return true; } catch (e) { return false; }
  }

  function loadSettings() {
    var merged = {
      apiKey: DEFAULT_SETTINGS.apiKey,
      model: DEFAULT_SETTINGS.model,
      baseUrl: DEFAULT_SETTINGS.baseUrl
    };
    var raw = readStorage(KEYS.settings);
    if (raw) {
      try {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          if (typeof parsed.apiKey === 'string') merged.apiKey = parsed.apiKey;
          if (typeof parsed.model === 'string' && parsed.model.trim()) merged.model = parsed.model.trim();
          if (typeof parsed.baseUrl === 'string' && parsed.baseUrl.trim()) merged.baseUrl = parsed.baseUrl.trim();
        }
      } catch (e) {}
    }
    return merged;
  }

  function saveSettings(settings) {
    return writeStorage(KEYS.settings, JSON.stringify(settings));
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function renderMarkdown(text) {
    var html;
    try {
      html = window.marked.parse(text, { gfm: true, breaks: true });
    } catch (e) {
      html = escapeHtml(text).replace(/\n/g, '<br>');
    }
    try {
      html = window.DOMPurify.sanitize(html, {
        FORBID_TAGS: ['style', 'form', 'input', 'button', 'textarea', 'select', 'iframe', 'object', 'embed', 'img'],
        FORBID_ATTR: ['style']
      });
    } catch (e) {
      return '<p>' + escapeHtml(text).replace(/\n/g, '<br>') + '</p>';
    }
    return html;
  }

  function renderCurrent() {
    if (!el.result) return;
    if (state.reply) {
      el.result.innerHTML = renderMarkdown(state.reply);
      var links = el.result.querySelectorAll('a');
      for (var i = 0; i < links.length; i++) {
        if (!links[i].getAttribute('href')) {
          links[i].replaceWith(document.createTextNode(links[i].textContent || ''));
          continue;
        }
        links[i].setAttribute('target', '_blank');
        links[i].setAttribute('rel', 'noopener noreferrer');
      }
    } else if (state.generating) {
      el.result.innerHTML = '<p class="placeholder-text">' + (state.reasoning ? '正在深入思考…' : '正在思考…') + '</p>';
    } else {
      el.result.innerHTML = '';
    }
  }

  function scheduleRender() {
    if (state.renderTimer) return;
    state.renderTimer = window.setTimeout(function () {
      state.renderTimer = null;
      renderCurrent();
    }, 70);
  }

  function flushRender() {
    if (state.renderTimer) {
      window.clearTimeout(state.renderTimer);
      state.renderTimer = null;
    }
    renderCurrent();
  }

  function showToast(text) {
    if (!el.toast) return;
    el.toast.textContent = text;
    el.toast.hidden = false;
    if (state.toastTimer) window.clearTimeout(state.toastTimer);
    state.toastTimer = window.setTimeout(function () {
      el.toast.hidden = true;
      state.toastTimer = null;
    }, 1800);
  }

  function setError(message) {
    if (!message) {
      el.errorBox.hidden = true;
      el.errorBox.textContent = '';
      return;
    }
    el.errorBox.textContent = message;
    el.errorBox.hidden = false;
  }

  function updateCharCount() {
    if (el.charCount) el.charCount.textContent = el.input.value.length + ' 字';
  }

  function autoGrow() {
    var ta = el.input;
    ta.style.height = 'auto';
    var max = Math.round(window.innerHeight * 0.45);
    ta.style.height = Math.max(104, Math.min(ta.scrollHeight, max)) + 'px';
  }

  function applyMode() {
    var meta = MODES[state.mode];
    el.modeHint.textContent = meta.hint;
    el.input.placeholder = meta.placeholder;
    if (!state.generating) el.generateBtn.textContent = meta.button;
    var buttons = el.modeButtons;
    for (var i = 0; i < buttons.length; i++) {
      var active = buttons[i].getAttribute('data-mode') === state.mode;
      buttons[i].classList.toggle('is-active', active);
      buttons[i].setAttribute('aria-selected', active ? 'true' : 'false');
    }
  }

  function setMode(mode) {
    if (!MODES[mode] || state.generating) return;
    state.mode = mode;
    writeStorage(KEYS.mode, mode);
    applyMode();
  }

  function setGeneratingUI(isGenerating) {
    el.generateBtn.classList.toggle('is-stop', isGenerating);
    el.generateBtn.textContent = isGenerating ? '停止生成' : MODES[state.mode].button;
    el.generateBtn.setAttribute('aria-busy', isGenerating ? 'true' : 'false');
    var buttons = el.modeButtons;
    for (var i = 0; i < buttons.length; i++) buttons[i].disabled = isGenerating;
  }

  function updateKeyNotice() {
    var settings = loadSettings();
    el.keyNotice.hidden = !!settings.apiKey.trim();
  }

  function openSettings() {
    var settings = loadSettings();
    el.apiKeyInput.value = settings.apiKey;
    el.apiKeyInput.type = 'password';
    el.toggleKeyBtn.textContent = '显示';
    el.modelInput.value = settings.model;
    el.baseUrlInput.value = settings.baseUrl;
    el.settingsError.hidden = true;
    el.settingsError.textContent = '';
    el.advancedBox.open = settings.baseUrl.replace(/\/+$/, '') !== CORE.API_DEFAULT_BASE;
    el.settingsOverlay.hidden = false;
    document.body.classList.add('sheet-open');
    window.setTimeout(function () {
      try { el.apiKeyInput.focus({ preventScroll: true }); } catch (e) {}
    }, 60);
  }

  function closeSettings() {
    el.settingsOverlay.hidden = true;
    document.body.classList.remove('sheet-open');
  }

  function setSettingsError(text) {
    el.settingsError.textContent = text;
    el.settingsError.hidden = !text;
  }

  function saveSettingsFromForm() {
    var apiKey = el.apiKeyInput.value.trim();
    var model = el.modelInput.value.trim() || 'deepseek-chat';
    var baseUrl = (el.baseUrlInput.value.trim() || CORE.API_DEFAULT_BASE).replace(/\/+$/, '');
    if (!/^https?:\/\//i.test(baseUrl)) {
      setSettingsError('API Base URL 必须以 http:// 或 https:// 开头。');
      return;
    }
    try { new URL(baseUrl); } catch (e) {
      setSettingsError('API Base URL 格式不正确。');
      return;
    }
    var ok = saveSettings({ apiKey: apiKey, model: model, baseUrl: baseUrl });
    if (!ok) {
      setSettingsError('保存失败：浏览器不允许本地存储（隐私模式？）。');
      return;
    }
    closeSettings();
    updateKeyNotice();
    showToast(apiKey ? '设置已保存' : '设置已保存，请填写 API Key');
  }

  function readErrorDetail(text) {
    if (!text) return '';
    try {
      var j = JSON.parse(text);
      if (j && j.error) {
        if (typeof j.error === 'string') return j.error;
        if (typeof j.error.message === 'string') return j.error.message;
      }
      if (j && typeof j.message === 'string') return j.message;
    } catch (e) {}
    var trimmed = String(text).trim();
    return trimmed.length > 300 ? trimmed.slice(0, 300) + '…' : trimmed;
  }

  function httpErrorMessage(status, text) {
    var detail = readErrorDetail(text);
    var friendly;
    if (status === 400) friendly = '请求参数有误（400）';
    else if (status === 401) friendly = 'DeepSeek API Key 无效或已过期（401），请到设置里检查并重新填写。';
    else if (status === 402) friendly = 'DeepSeek 账户余额不足（402），请先到开放平台充值。';
    else if (status === 403) friendly = '没有权限访问（403）';
    else if (status === 404) friendly = '接口地址不存在（404），请检查 API Base URL。';
    else if (status === 422) friendly = '请求参数有误（422）';
    else if (status === 429) friendly = '请求太频繁（429），请稍后再试。';
    else if (status === 500) friendly = 'DeepSeek 服务端出错了（500），请稍后再试。';
    else if (status === 503) friendly = 'DeepSeek 服务繁忙（503），请稍后再试。';
    else friendly = '请求失败（' + status + '）';
    if (detail && status !== 401 && status !== 402 && status !== 429) {
      return friendly + '：' + detail;
    }
    return friendly;
  }

  function describeError(err) {
    if (err instanceof AppError) return err.message;
    var message = err && err.message ? String(err.message) : String(err || '未知错误');
    if (/Failed to fetch|Load failed|NetworkError|network/i.test(message)) {
      return '网络请求失败：请检查手机网络后重试。如果修改过 API Base URL，该接口还需要允许浏览器跨域（CORS）。';
    }
    return '生成失败：' + message;
  }

  async function generate() {
    if (state.generating) {
      if (state.abort) state.abort.abort();
      return;
    }

    var input = el.input.value.trim();
    if (!input) {
      showToast('请先输入内容');
      el.input.focus();
      return;
    }

    var settings = loadSettings();
    var apiKey = settings.apiKey.trim();
    if (!apiKey) {
      openSettings();
      showToast('请先填写 DeepSeek API Key');
      return;
    }

    var promptKey = MODES[state.mode].promptKey;
    var prompt = PROMPTS[promptKey];
    if (!prompt) {
      el.resultCard.hidden = false;
      setError('内置提示词缺失，请重新加载页面。');
      return;
    }

    var request;
    try {
      request = CORE.buildChatRequest({
        mode: state.mode,
        input: input,
        prompt: prompt,
        model: settings.model,
        baseUrl: settings.baseUrl
      });
    } catch (e) {
      el.resultCard.hidden = false;
      setError(describeError(e));
      return;
    }

    state.generating = true;
    state.reply = '';
    state.reasoning = '';
    state.abort = new AbortController();

    el.resultCard.hidden = false;
    setError('');
    el.copyBtn.disabled = true;
    el.copyBtn.textContent = '复制';
    setGeneratingUI(true);
    renderCurrent();
    el.input.blur();
    window.requestAnimationFrame(function () {
      try { el.resultCard.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) {}
    });

    var reader = null;
    try {
      var response = await window.fetch(request.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + apiKey
        },
        body: JSON.stringify(request.body),
        signal: state.abort.signal
      });

      if (!response.ok) {
        var errorText = '';
        try { errorText = await response.text(); } catch (e) {}
        throw new AppError(httpErrorMessage(response.status, errorText));
      }
      if (!response.body) {
        throw new AppError('当前浏览器不支持流式读取，请升级系统或浏览器后再试。');
      }

      reader = response.body.getReader();
      var decoder = new TextDecoder('utf-8');
      var buffer = '';

      while (true) {
        var chunk = await reader.read();
        if (chunk.done) break;
        buffer += decoder.decode(chunk.value, { stream: true });
        var newlineIndex;
        while ((newlineIndex = buffer.indexOf('\n')) >= 0) {
          var line = buffer.slice(0, newlineIndex).replace(/\r$/, '');
          buffer = buffer.slice(newlineIndex + 1);
          if (line.indexOf('data:') !== 0) continue;
          var payload = line.slice(5).trim();
          if (!payload) continue;
          if (payload === '[DONE]') continue;
          var json;
          try { json = JSON.parse(payload); } catch (e) { continue; }
          if (json && json.error) {
            throw new AppError('API 返回错误：' + readErrorDetail(JSON.stringify(json)));
          }
          var choice = json && json.choices && json.choices[0];
          var delta = choice && choice.delta ? choice.delta : {};
          if (typeof delta.reasoning_content === 'string' && delta.reasoning_content) {
            state.reasoning += delta.reasoning_content;
            if (!state.reply) scheduleRender();
          }
          if (typeof delta.content === 'string' && delta.content) {
            state.reply += delta.content;
            scheduleRender();
          }
        }
      }

      buffer += decoder.decode();
      flushRender();

      if (!state.reply.trim()) {
        throw new AppError(state.reasoning ? '模型只返回了思考内容，没有给出最终回答。可以改用 deepseek-chat 再试。' : '模型未返回内容。');
      }
    } catch (err) {
      if (err && err.name === 'AbortError') {
        flushRender();
        if (state.reply.trim()) {
          showToast('已停止生成，保留已生成的部分');
        } else {
          el.result.innerHTML = '';
          setError('已停止生成。');
        }
      } else {
        flushRender();
        if (!state.reply.trim()) el.result.innerHTML = '';
        setError(describeError(err));
      }
    } finally {
      if (reader) { try { reader.releaseLock(); } catch (e) {} }
      state.generating = false;
      state.abort = null;
      setGeneratingUI(false);
      flushRender();
      el.copyBtn.disabled = !state.reply.trim();
    }
  }

  async function copyReply() {
    var text = state.reply;
    if (!text) return;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        var ok = document.execCommand('copy');
        ta.remove();
        if (!ok) throw new Error('copy failed');
      }
      el.copyBtn.textContent = '已复制';
      showToast('已复制到剪贴板');
      window.setTimeout(function () { el.copyBtn.textContent = '复制'; }, 1600);
    } catch (e) {
      showToast('复制失败，请长按结果手动复制');
    }
  }

  function onKeyDown(event) {
    if (event.key === 'Escape' && !el.settingsOverlay.hidden) {
      closeSettings();
    }
  }

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').catch(function () {});
    });
  }

  function init() {
    el = {
      input: $('input'),
      charCount: $('charCount'),
      generateBtn: $('generateBtn'),
      modeHint: $('modeHint'),
      modeReply: $('modeReply'),
      modeTranslate: $('modeTranslate'),
      resultCard: $('resultCard'),
      result: $('result'),
      errorBox: $('errorBox'),
      copyBtn: $('copyBtn'),
      settingsBtn: $('settingsBtn'),
      settingsOverlay: $('settingsOverlay'),
      closeSettingsBtn: $('closeSettingsBtn'),
      saveSettingsBtn: $('saveSettingsBtn'),
      apiKeyInput: $('apiKeyInput'),
      toggleKeyBtn: $('toggleKeyBtn'),
      modelInput: $('modelInput'),
      baseUrlInput: $('baseUrlInput'),
      advancedBox: $('advancedBox'),
      settingsError: $('settingsError'),
      keyNotice: $('keyNotice'),
      keyNoticeBtn: $('keyNoticeBtn'),
      toast: $('toast')
    };
    el.modeButtons = [el.modeReply, el.modeTranslate];

    var savedMode = readStorage(KEYS.mode);
    if (savedMode === 'translate' || savedMode === 'reply') state.mode = savedMode;
    applyMode();
    updateCharCount();
    updateKeyNotice();

    el.modeReply.addEventListener('click', function () { setMode('reply'); });
    el.modeTranslate.addEventListener('click', function () { setMode('translate'); });
    el.input.addEventListener('input', function () { updateCharCount(); autoGrow(); });
    el.generateBtn.addEventListener('click', generate);
    el.copyBtn.addEventListener('click', copyReply);

    el.settingsBtn.addEventListener('click', openSettings);
    el.keyNoticeBtn.addEventListener('click', openSettings);
    el.closeSettingsBtn.addEventListener('click', closeSettings);
    el.saveSettingsBtn.addEventListener('click', saveSettingsFromForm);
    el.settingsOverlay.addEventListener('click', function (event) {
      if (event.target === el.settingsOverlay) closeSettings();
    });
    el.toggleKeyBtn.addEventListener('click', function () {
      var show = el.apiKeyInput.type === 'password';
      el.apiKeyInput.type = show ? 'text' : 'password';
      el.toggleKeyBtn.textContent = show ? '隐藏' : '显示';
    });
    document.addEventListener('keydown', onKeyDown);
    el.input.addEventListener('keydown', function (event) {
      if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        generate();
      }
    });

    window.addEventListener('beforeunload', function () {
      if (state.abort) { try { state.abort.abort(); } catch (e) {} }
    });

    registerServiceWorker();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
