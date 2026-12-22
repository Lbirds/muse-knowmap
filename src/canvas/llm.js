/* muse-knowmap · src/canvas/llm.js
 * 地图内回答：可插拔 LLM Provider 接口（对标 DataProvider 的"API 单独可设置"）。
 * 默认实现 openai-compatible：POST {baseUrl}/v1/chat/completions，
 * 覆盖 DeepSeek / OpenAI / Moonshot / 本地 Ollama 等。
 *
 * 重要边界：这里的回答来自用户自己配置的模型，不是 Muse。
 * Muse 本人的回答走"复制提问 → 对话里问 → 粘贴回来"。
 * API Key 只存在用户浏览器 localStorage，不上传任何地方。
 */
(function () {
  'use strict';
  window.Synapse = window.Synapse || {};

  var LS_KEY = 'muse-synapse.llm.v1';
  var providers = {};
  var current = null;

  function loadCfg() {
    try {
      var raw = localStorage.getItem(LS_KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) {}
    return null;
  }
  function saveCfg(cfg) {
    try { localStorage.setItem(LS_KEY, JSON.stringify(cfg || {})); } catch (e) {}
  }

  var LLM = {
    registerProvider: function (name, factory) {
      providers[name] = factory;
    },
    setProvider: function (name, options) {
      if (!providers[name]) throw new Error('未知 LLM provider：' + name);
      current = providers[name](options || {});
      current._name = name;
      return current;
    },
    getProvider: function () { return current; },
    listProviders: function () { return Object.keys(providers); },
    getConfig: loadCfg,
    saveConfig: saveCfg,
    /* 用已保存的配置初始化；无 Key 返回 null（不抛错） */
    initFromSaved: function () {
      var cfg = loadCfg();
      if (!cfg || !cfg.apiKey) return null;
      try {
        return this.setProvider(cfg.provider || 'openai-compatible', cfg);
      } catch (e) { return null; }
    }
  };
  Synapse.LLM = LLM;

  /* 默认 provider：OpenAI 兼容接口 */
  LLM.registerProvider('openai-compatible', function (options) {
    var baseUrl = String(options.baseUrl || 'https://api.deepseek.com').replace(/\/+$/, '');
    var apiKey = options.apiKey || '';
    var model = options.model || 'deepseek-chat';
    function ep(path) { return baseUrl + '/v1' + path; }

    async function chat(messages, opts) {
      opts = opts || {};
      var res;
      try {
        res = await fetch(ep('/chat/completions'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': 'Bearer ' + apiKey
          },
          body: JSON.stringify({
            model: model,
            messages: messages,
            temperature: opts.temperature != null ? opts.temperature : 0.7,
            max_tokens: opts.maxTokens || 2000,
            stream: false
          })
        });
      } catch (e) {
        throw new Error('网络请求失败（可能是跨域被拦或断网）：' + (e.message || e));
      }
      if (!res.ok) {
        var t = '';
        try { t = await res.text(); } catch (e2) {}
        var hint = res.status === 401 ? '（API Key 不对或已失效）' :
                   res.status === 429 ? '（触发限流，稍后再试）' : '';
        throw new Error('API 错误 ' + res.status + hint + '：' + t.slice(0, 200));
      }
      var data = await res.json();
      var text = data && data.choices && data.choices[0] &&
        data.choices[0].message && data.choices[0].message.content;
      if (!text) throw new Error('API 返回为空');
      return text;
    }

    async function ping() {
      var res;
      try {
        res = await fetch(ep('/models'), {
          headers: { 'Authorization': 'Bearer ' + apiKey }
        });
      } catch (e) {
        throw new Error('网络请求失败（可能是跨域被拦或断网）');
      }
      if (!res.ok) throw new Error('连接失败：HTTP ' + res.status + '（Key 可能不对）');
      return true;
    }

    return { chat: chat, ping: ping, model: model, baseUrl: baseUrl };
  });
})();
