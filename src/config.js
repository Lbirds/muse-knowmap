/* muse-knowmap · src/config.js
 * 全局配置。对标 dsh-synapse 的 cordis.patch.yml `config` 段：
 *   dataFile               -> dataSource / dataSourceOptions.dataUrl
 *   autoProjection         -> 保留键（快照版在构建时投影）
 *   projectionWorkspaceTitle -> 同名
 *   trustedHosts           -> 不适用（无自建 HTTP 服务），故无此键
 * 修改后重新运行 build.py 即可生效。
 */
(function () {
  'use strict';
  window.Synapse = window.Synapse || {};

  Synapse.config = {
    /* 数据源：provider 注册名。换数据源只需改这里 + 注册对应的 provider，
       画布代码一行不改。 */
    dataSource: 'snapshot',
    dataSourceOptions: {
      /* 快照 JSON 的外部地址；为 null 则使用打包时内嵌的 __SYNAPSE_DATA__ */
      dataUrl: null
    },

    autoProjection: true,
    projectionWorkspaceTitle: 'Muse 对话',

    /* 卡片正文截断（字符数），对标原项目 MAX_PROJECTION_LENGTH=8000 */
    cardCharLimit: 8000,

    /* 画布缩放范围，对标原项目 0.6x–4x */
    minZoom: 0.6,
    maxZoom: 4,

    /* 子分支横向偏移（像素），对标原项目 layoutConversationGraph 的 x+365 */
    branchOffsetX: 365,

    /* 快捷追问短语：可编辑、上限 12 条、每条上限 16 字（对标原项目） */
    quickPhrases: ['继续展开', '举个例子', '换个角度看', '一句话总结'],
    quickPhraseMax: 12,
    quickPhraseLen: 16
  };
})();
