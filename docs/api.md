# muse-knowmap 数据接口（DataProvider API）

> v0.2 起，画布与数据源彻底解耦。画布只依赖本页定义的契约，
> 不依赖任何具体数据源。换数据源 = 注册一个新的 provider，
> 画布代码一行不改。

## 选用数据源

```js
// 注册（通常在 src/providers/*.js 里做）
Synapse.API.registerProvider('my-source', function (options) {
  return { /* 见下契约 */ };
});

// 选用：在 src/config.js 里改
Synapse.config.dataSource = 'my-source';
Synapse.config.dataSourceOptions = { /* 传给 factory 的 options */ };

// 或在运行时切换（控制台 / 扩展脚本）
Synapse.API.setProvider('my-source', { dataUrl: 'https://…/data.json' });
Synapse.API.listProviders();   // ['snapshot', 'my-source']
Synapse.API.currentName();     // 当前数据源名
```

## DataProvider 契约

除 `subscribe` 外所有方法返回 Promise。

| 方法 | 返回 | 说明 |
|---|---|---|
| `id` | string | provider 标识 |
| `capabilities` | `{live, writeback, fulltext}` | `live` 是否实时流；`writeback`: `'native'`/`'copy'`/`'none'`；`fulltext`: `getThread` 是否返回全文 |
| `listWorkspaces()` | `[{id, title, threadCount, lastActiveTs}]` | 工作区（总览 lane） |
| `listThreads(workspaceId)` | `[{id, title, messageCount, turnCount, lastActiveTs, parentThreadId\|null}]` | 会话摘要，按最后活跃倒序 |
| `getThread(threadId)` | `{id, title, workspaceId, parentThreadId\|null, messages}` | `messages`: `[{mid, role:'user'\|'assistant', seq, ts, epoch, text, len, parent\|null, reply_to\|null}]`，按时间升序 |
| `subscribe(cb)` | `unsubscribe` | 实时更新；无实时能力的 provider 返回空取消函数 |
| `createThread(workspaceId, {title, prompt})` | `{degraded:'copy', text}` 或原生结果 | 画布起草新对话 |
| `forkThread(threadId, atSeq, note)` | 同上 | 从指定 turn 创建分支 |
| `sendMessage(threadId, text)` | 同上 | 向会话发送消息 |
| `openThread(threadId)` | `{degraded:'manual', hint}` 或原生结果 | 回到原生对话 |

### 写回降级约定

没有可写后端的 provider（如 `snapshot`），写回操作**必须**返回
`{ degraded: 'copy', text }`——`text` 是带上下文的提问 prompt
（用 `Synapse.buildPrompt(kind, ctx)` 构造），调用方（画布）负责展示给用户复制。
绝不伪装成"已发送"。

## 内置 provider

### snapshot（默认）

读取构建时导出的快照 JSON：优先 `dataSourceOptions.dataUrl`
指向的外部文件，否则使用打包时内嵌的 `window.__SYNAPSE_DATA__`。

- `capabilities`: `{ live: false, writeback: 'copy', fulltext: true }`
- 写回：`createThread` / `forkThread` / `sendMessage` → `{degraded:'copy', text}`；
  `openThread` → `{degraded:'manual', hint}`。
- `subscribe()`：no-op，返回空取消函数。

快照格式（`build.py` 生成，`version: 4`）：

```json
{
  "version": 4,
  "generated_at": "2026-01-01 09:00",
  "provider": "snapshot",
  "workspaces": [
    { "id": "pinned", "title": "📌 置顶", "threads": [
      { "id": "<cid>", "title": "…", "updated_ts": 17915…,
        "parentThreadId": "<cid>" | null,
        "messages": [
          { "mid": "…", "role": "user", "seq": 1, "ts": "10-09 10:48",
            "epoch": 17915…, "text": "全文", "len": 123,
            "parent": null, "reply_to": null }
        ] }
    ] }
  ]
}
```

## 写一个新 provider（示例骨架）

```js
Synapse.API.registerProvider('my-live', function (options) {
  return {
    id: 'my-live',
    capabilities: { live: true, writeback: 'native', fulltext: true },
    listWorkspaces: async () => (await fetch(options.base + '/workspaces')).json(),
    listThreads: async (wsId) => (await fetch(options.base + '/ws/' + wsId)).json(),
    getThread: async (tid) => (await fetch(options.base + '/thread/' + tid)).json(),
    subscribe(cb) {
      const es = new EventSource(options.base + '/stream');
      es.onmessage = e => cb(JSON.parse(e.data));
      return () => es.close();
    },
    createThread: async (wsId, opts) => post('/threads', { wsId, ...opts }),
    forkThread: async (tid, atSeq, note) => post('/threads/' + tid + '/branch', { atSeq, note }),
    sendMessage: async (tid, text) => post('/threads/' + tid + '/messages', { text }),
    openThread: async (tid) => { /* 跳转原生对话 */ return { ok: true }; }
  };
  function post(u, b) { return fetch(options.base + u,
    { method: 'POST', body: JSON.stringify(b) }).then(r => r.json()); }
});
```

然后 `Synapse.config.dataSource = 'my-live'`，重新 `build.py` 打包即可。
