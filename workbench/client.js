/* cn-law-workbench — DSH Client 插件（无构建步骤的浏览器模块）。
 * 仅使用宿主模块表里的 react；所有颜色取自 DSH 主题令牌（--dsw-alias-*）。 */
window.__ModuleLoader__.load({
  id: 'cn-law-workbench',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useState, useEffect, useMemo, useRef, useCallback } = React;

    const PANEL_ID = 'lawyer-workbench';
    const MATTER_TYPES = ['诉讼', '仲裁', '非诉专项', '常年法顾', '刑事', '行政', '执行', '其他'];
    const MATTER_STATUSES = ['立项', '在办', '暂停', '结案', '归档'];
    const TERMINAL = ['结案', '归档'];
    const PRIORITIES = ['高', '中', '低'];
    const CONFIDENTIALITY = ['公开', '内部', '秘密', '绝密'];
    const EVENT_TYPES = ['立案', '送达', '举证', '开庭', '裁判', '上诉', '执行', '沟通', '会议', '文书', '检索', '费用', '状态变更', '阶段变更', '资料', '其他'];
    const TASK_STATUSES = ['待办', '进行中', '待确认', '已完成', '已取消'];
    const TASK_OPEN = ['待办', '进行中', '待确认'];
    const DEADLINE_KINDS = ['法定', '约定', '内部'];
    const DEADLINE_RULES = ['自然日', '工作日'];
    const DOC_CATEGORIES = ['证据', '文书', '合同', '客户材料', '检索报告', '庭审记录', '送达材料', '财务', '其他'];
    const DOC_STATUSES = ['草稿', '待审', '定稿', '已提交', '已归档', '作废'];
    const EVIDENCE_FORMS = ['原件', '复印件', '扫描件', '电子数据', '视听资料', '证人证言', '鉴定意见', '勘验笔录', '其他'];
    const EVIDENCE_ADMITTED = ['未质证', '认可', '部分认可', '不认可'];
    const PARTY_ROLES = ['委托人', '对方当事人', '共同原告', '共同被告', '第三人', '代理人', '联系人', '法院', '仲裁机构', '鉴定人', '证人', '其他'];
    const PARTY_KINDS = ['自然人', '法人', '非法人组织', '机构'];
    const NOTE_KINDS = ['会议纪要', '庭审记录', '沟通记录', '办案思路', '待办灵感', '其他'];
    const CONFIDENCE = ['高', '中', '低'];
    const TIME_ACTIVITIES = ['检索', '起草', '审查', '会议', '庭审', '沟通', '调查', '其他'];
    const LINK_KINDS = ['法院公告', '裁判文书', '执行信息', '工商信息', '法规', '其他'];
    const NETWORK_POLICIES = ['禁止', '每次询问', '允许'];
    const ACTIVE = ['立项', '在办', '暂停'];

    /* ───────────── 图标（自绘，currentColor） ───────────── */
    const ICONS = {
      overview: ['M3.2 3.2h3.6v3.6H3.2zM9.2 3.2h3.6v3.6H9.2zM3.2 9.2h3.6v3.6H3.2zM9.2 9.2h3.6v3.6H9.2z'],
      folder: ['M2.2 4.2a1 1 0 0 1 1-1h3.1l1.3 1.5h5.2a1 1 0 0 1 1 1v6.1a1 1 0 0 1-1 1H3.2a1 1 0 0 1-1-1z'],
      clock: ['M8 2.4a5.6 5.6 0 1 0 0 11.2A5.6 5.6 0 0 0 8 2.4zM8 4.8V8l2.2 1.3'],
      file: ['M4.2 2.2h4.7l2.9 2.9v7.7a1 1 0 0 1-1 1H4.2a1 1 0 0 1-1-1V3.2a1 1 0 0 1 1-1zM8.8 2.4V5h2.9M5.3 8h5.4M5.3 10.3h3.8'],
      book: ['M3 3.2a1 1 0 0 1 1-1h3.4A1.6 1.6 0 0 1 9 3.8v9.4a1.4 1.4 0 0 0-1.4-1.4H3zM13 3.2a1 1 0 0 0-1-1H8.6A1.6 1.6 0 0 0 7 3.8v9.4a1.4 1.4 0 0 1 1.4-1.4H13z'],
      sparkles: ['M8 1.8l1.3 3.4a2 2 0 0 0 1.2 1.2l3.4 1.3-3.4 1.3a2 2 0 0 0-1.2 1.2L8 13.9l-1.3-3.4a2 2 0 0 0-1.2-1.2L2.1 8l3.4-1.3a2 2 0 0 0 1.2-1.2z'],
      settings: ['M8 5.4A2.6 2.6 0 1 0 8 10.6 2.6 2.6 0 0 0 8 5.4z', 'M12.6 9.2l1 .8-.9 1.6-1.2-.4-.9.5-.2 1.3H8.4l-.2-1.3-.9-.5-1.2.4-.9-1.6 1-.8v-1.1l-1-.8.9-1.6 1.2.4.9-.5.2-1.3h2l.2 1.3.9.5 1.2-.4.9 1.6-1 .8z'],
      plus: ['M8 3v10M3 8h10'],
      search: ['M7 2.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9zM10.4 10.4l3.1 3.1'],
      refresh: ['M13.3 7.2A5.4 5.4 0 0 0 3.8 4.1M2.7 8.8a5.4 5.4 0 0 0 9.5 3.1M3.8 1.9v2.3h2.3M12.2 14.1v-2.3h-2.3'],
      back: ['M9.7 3.4L5.1 8l4.6 4.6'],
      right: ['M6.3 3.4L10.9 8l-4.6 4.6'],
      close: ['M3.5 3.5l9 9M12.5 3.5l-9 9'],
      check: ['M3.2 8.4l3.1 3.1 6.5-7.1'],
      trash: ['M3.2 4.4h9.6M6.2 4.4V2.9h3.6v1.5M4.5 4.4l.6 8.2h5.8l.6-8.2M6.7 6.8v3.7M9.3 6.8v3.7'],
      edit: ['M10.9 2.5l2.6 2.6-7.6 7.6-3.3.7.7-3.3zM9.4 4l2.6 2.6'],
      calculator: ['M4 2.2h8a1 1 0 0 1 1 1v9.6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V3.2a1 1 0 0 1 1-1zM5.3 4.7h5.4v2.2H5.3zM5.3 9.1h.1M8 9.1h.1M10.7 9.1h.1M5.3 11.3h.1M8 11.3h.1M10.7 11.3h.1'],
      shield: ['M8 1.9l5 1.8v4.1c0 3-2.1 5-5 6.3-2.9-1.3-5-3.3-5-6.3V3.7zM5.8 8l1.6 1.6 2.9-3.1'],
      external: ['M9.2 2.5h4.3v4.3M13.5 2.5L7.4 8.6M7.1 3.4H3.6a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V8.9'],
      alert: ['M8 2.1l6.1 10.8H1.9zM8 6.3v3.1M8 11.2h.1'],
      user: ['M8 2.4a2.7 2.7 0 1 0 0 5.4 2.7 2.7 0 0 0 0-5.4zM2.9 13.6c.4-2.6 2.3-4 5.1-4s4.7 1.4 5.1 4'],
      chevronDown: ['M3.6 5.8L8 10.2l4.4-4.4'],
      link: ['M6.6 9.4a2.8 2.8 0 0 0 4 .1l1.6-1.6a2.8 2.8 0 0 0-3.9-3.9l-.9.9M9.4 6.6a2.8 2.8 0 0 0-4-.1L3.8 8.1a2.8 2.8 0 0 0 3.9 3.9l.9-.9'],
      arrowUp: ['M8 12.8V3.2M4 7l4-4 4 4'],
      copy: ['M5.6 5.6V2.9h7.5v7.5h-2.7M2.9 5.6h7.5v7.5H2.9z'],
      scale: ['M8 2.2v11M4.2 4.2h7.6M8 13.2H5.3M8 13.2h2.7M4.2 4.2L2 8.2h4.4zM11.8 4.2L9.6 8.2h4.4z'],
      play: ['M4.2 2.6l8.2 5.4-8.2 5.4z'],
      calendar: ['M5 1.8v2.2M11 1.8v2.2M2.6 4.3h10.8a.8.8 0 0 1 .8.8v8.1a.8.8 0 0 1-.8.8H2.6a.8.8 0 0 1-.8-.8V5.1a.8.8 0 0 1 .8-.8zM1.8 7.3h12.4M8 10h.1M5.3 12.3h.1M10.7 12.3h.1'],
      users: ['M5.8 2.6a2.3 2.3 0 1 0 0 4.6 2.3 2.3 0 0 0 0-4.6zM1.6 13.4c.3-2.3 1.9-3.6 4.2-3.6s3.9 1.3 4.2 3.6M10.9 3a2 2 0 0 1 0 3.9M11.6 9.8c1.5.3 2.5 1.4 2.8 3.1'],
      left: ['M6.3 3.4L1.7 8l4.6 4.6'],
      gauge: ['M2 12a6 6 0 1 1 12 0M8 12l3-3.6M8 12h.1'],
      award: ['M8 2.2a3.6 3.6 0 1 0 0 7.2 3.6 3.6 0 0 0 0-7.2zM5.6 9.2l-.8 4.6L8 12.2l3.2 1.6-.8-4.6'],
      list: ['M5.5 4h8M5.5 8h8M5.5 12h8M2.5 4h.1M2.5 8h.1M2.5 12h.1'],
      arrowRight: ['M3.2 8h9.6M8.8 4l4 4-4 4'],
    };
    function Icon({ name, size = 16, style }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.45, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, style: { display: 'block', flex: 'none', ...style } }, ...(ICONS[name] || []).map((d, i) => h('path', { key: i, d })));
    }

    /* ───────────── 主题令牌样式 ───────────── */
    const CSS = `
.lcw-root{--lcw-accent:var(--dsw-alias-state-business-primary,var(--dsw-alias-brand-primary));--lcw-accent-soft:color-mix(in srgb,var(--lcw-accent) 10%,transparent);--lcw-ok:var(--dsw-alias-state-success-primary);--lcw-warn:var(--dsw-alias-state-warn-primary);--lcw-danger:var(--dsw-alias-state-error-primary);position:relative;display:flex;width:100%;height:100%;min-width:0;min-height:0;overflow:hidden;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-base);font:var(--dsw-font-s-14);text-align:left;container-type:inline-size;container-name:lcw;isolation:isolate}
.lcw-frame{display:flex;width:100%;height:100%;min-width:0;min-height:0;overflow:hidden}
.lcw-root *,.lcw-modal *{box-sizing:border-box}
.lcw-nav{width:212px;flex:none;display:flex;flex-direction:column;min-height:0;padding:24px 12px 14px;background:var(--dsw-alias-bg-layer-1);border-right:.5px solid var(--dsw-alias-border-l2)}
.lcw-brand{display:flex;align-items:center;gap:11px;padding:0 8px 22px}
.lcw-brand-mark{width:34px;height:34px;border-radius:10px;display:flex;align-items:center;justify-content:center;color:var(--lcw-accent);background:var(--lcw-accent-soft);flex:none}
.lcw-brand-name{font:var(--dsw-font-m-18);color:var(--dsw-alias-label-primary);line-height:22px;font-weight:600}
.lcw-brand-sub{font:var(--dsw-font-xxxs-11);color:var(--dsw-alias-label-tertiary);letter-spacing:.7px;text-transform:uppercase;margin-top:2px}
.lcw-nav-scroll{flex:1;min-height:0;overflow:auto;display:flex;flex-direction:column;gap:2px}
.lcw-nav-group{font:var(--dsw-font-xxxs-11);font-weight:500;color:var(--dsw-alias-label-tertiary);padding:14px 10px 6px;letter-spacing:.4px}
.lcw-nav-item{display:flex;align-items:center;gap:10px;width:100%;height:36px;padding:0 10px;border:0;border-radius:var(--dsw-radius-md,10px);background:transparent;color:var(--dsw-alias-label-secondary);font:var(--dsw-font-s-14);cursor:pointer;text-align:left}
.lcw-nav-item:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.lcw-nav-item[aria-current="page"]{background:var(--lcw-accent-soft);color:var(--dsw-alias-label-primary);font-weight:500;box-shadow:inset 3px 0 0 var(--lcw-accent)}
.lcw-nav-count{margin-left:auto;font:var(--dsw-font-xxs-strong-12,12px/18px var(--dsw-font-family));color:var(--dsw-alias-label-tertiary);padding:0 6px;min-width:20px;text-align:center;border-radius:999px;background:var(--dsw-alias-bg-layer-2)}
.lcw-nav-item[aria-current="page"] .lcw-nav-count{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-1)}
.lcw-nav-foot{margin-top:12px;padding:12px;border-radius:var(--dsw-radius-lg,14px);background:var(--dsw-alias-bg-layer-2);border:.5px solid var(--dsw-alias-border-l1)}
.lcw-nav-foot-title{display:flex;align-items:center;gap:6px;font:var(--dsw-font-xs-strong-13,500 13px/20px var(--dsw-font-family));margin-bottom:4px}
.lcw-dot{width:6px;height:6px;border-radius:50%;background:var(--lcw-ok);display:inline-block;flex:none}
.lcw-dot-warn{background:var(--lcw-warn)}.lcw-dot-danger{background:var(--lcw-danger)}.lcw-dot-idle{background:var(--dsw-alias-state-idle-primary)}
.lcw-nav-foot p{margin:0 0 9px;font:var(--dsw-font-xxs-12);color:var(--dsw-alias-label-secondary);line-height:17px}
.lcw-main{position:relative;flex:1;min-width:0;min-height:0;display:flex;flex-direction:column}
.lcw-scroll{flex:1;min-height:0;overflow:auto;padding:0 clamp(20px,3.2vw,44px);scrollbar-gutter:stable}
.lcw-inner{max-width:1060px;margin:0 auto;padding-bottom:48px}
.lcw-header{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;flex-wrap:wrap;padding-top:26px;margin-bottom:20px}
.lcw-header h1{margin:0;font:var(--dsw-font-l-20);font-weight:500;color:var(--dsw-alias-label-primary)}
.lcw-header-sub{margin-top:5px;font:var(--dsw-font-xs-13);color:var(--dsw-alias-label-secondary);max-width:680px;line-height:20px}
.lcw-header-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.lcw-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:32px;padding:0 12px;border:0;border-radius:var(--dsw-radius-md,10px);font:var(--dsw-font-xs-13);font-weight:500;cursor:pointer;background:transparent;color:var(--dsw-alias-label-primary);white-space:nowrap;transition:background .12s ease}
.lcw-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}
.lcw-btn:disabled{opacity:.45;cursor:not-allowed}
.lcw-btn:focus-visible,.lcw-input:focus-visible,.lcw-select:focus-visible,.lcw-textarea:focus-visible,.lcw-linkbtn:focus-visible{outline:2px solid var(--lcw-accent);outline-offset:1px}
.lcw-btn-primary{background:var(--dsw-alias-button-primary-fill,var(--dsw-alias-brand-primary));color:var(--dsw-alias-label-primary-foreground,#fff)}
.lcw-btn-primary:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover,var(--dsw-alias-brand-primary));opacity:.9}
.lcw-btn-accent{background:var(--dsw-alias-button-primary-fill,var(--dsw-alias-brand-primary));color:var(--dsw-alias-label-primary-foreground,#fff);box-shadow:inset 0 0 0 1.5px var(--lcw-accent)}
.lcw-btn-accent:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover,var(--dsw-alias-brand-primary));opacity:.92}
.lcw-btn-outline{box-shadow:inset 0 0 0 .5px var(--dsw-alias-border-l4);background:var(--dsw-alias-bg-layer-1)}
.lcw-btn-danger{color:var(--lcw-danger)}
.lcw-btn-danger:hover:not(:disabled){background:color-mix(in srgb,var(--lcw-danger) 10%,transparent)}
.lcw-btn-danger-solid{background:var(--dsw-alias-button-primary-fill,var(--dsw-alias-brand-primary));color:var(--dsw-alias-label-primary-foreground,#fff);box-shadow:inset 0 0 0 1.5px var(--lcw-danger)}
.lcw-btn-danger-solid:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover,var(--dsw-alias-brand-primary));opacity:.92}
.lcw-btn-sm{height:28px;padding:0 9px;font-size:12px;border-radius:var(--dsw-radius-sm,8px)}
.lcw-btn-lg{height:36px;padding:0 15px;font-size:14px}
.lcw-icon-btn{width:28px;height:28px;padding:0;border:0;border-radius:var(--dsw-radius-sm,8px);display:inline-flex;align-items:center;justify-content:center;background:transparent;color:var(--dsw-alias-label-tertiary);cursor:pointer;flex:none}
.lcw-icon-btn:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.lcw-icon-btn:disabled{opacity:.35;cursor:not-allowed}
.lcw-icon-btn.lcw-danger:hover{color:var(--lcw-danger);background:color-mix(in srgb,var(--lcw-danger) 10%,transparent)}
.lcw-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-bottom:20px}
.lcw-stat{position:relative;border:.5px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);border-radius:var(--dsw-radius-lg,14px);padding:16px 18px;min-width:0;overflow:hidden}
.lcw-stat-label{font:var(--dsw-font-xs-13);color:var(--dsw-alias-label-secondary);display:flex;align-items:center;gap:6px}
.lcw-stat-value{font:var(--dsw-font-xl-24);font-weight:600;line-height:32px;margin-top:6px;color:var(--dsw-alias-label-primary)}
.lcw-stat-note{font:var(--dsw-font-xxs-12);color:var(--dsw-alias-label-tertiary);margin-top:3px}
.lcw-stat-ico{position:absolute;right:14px;top:15px;color:var(--dsw-alias-label-tertiary);opacity:.65}
/* 统计数值使用主文字色；紧急/提醒语义由图标与左侧色条表达，保证数字可读。 */
.lcw-stat-danger{border-left:3px solid var(--lcw-danger)}.lcw-stat-danger .lcw-stat-ico{color:var(--lcw-danger)}.lcw-stat-warn{border-left:3px solid var(--lcw-warn)}.lcw-stat-warn .lcw-stat-ico{color:var(--lcw-warn)}.lcw-stat-accent{border-left:3px solid var(--lcw-accent)}.lcw-stat-accent .lcw-stat-ico{color:var(--lcw-accent)}
.lcw-grid-2{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);gap:16px;align-items:start}
.lcw-stack{display:flex;flex-direction:column;gap:16px;min-width:0}
.lcw-card{border:.5px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);border-radius:var(--dsw-radius-lg,14px);padding:18px 20px;min-width:0}
.lcw-card-head{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px}
.lcw-card-title{display:flex;align-items:center;gap:8px;font:var(--dsw-font-m-18);font-weight:500;font-size:15px;line-height:24px;margin:0}
.lcw-card-title .lcw-count-pill{font:var(--dsw-font-xxs-12);font-weight:500;color:var(--dsw-alias-label-tertiary);padding:0 7px;height:19px;display:inline-flex;align-items:center;border-radius:999px;background:var(--dsw-alias-bg-layer-2)}
.lcw-card-desc{font:var(--dsw-font-xxs-12);color:var(--dsw-alias-label-tertiary);margin:2px 0 0}
.lcw-tag{display:inline-flex;align-items:center;gap:4px;height:20px;padding:0 8px;border-radius:999px;font:var(--dsw-font-xxxs-11);font-weight:500;white-space:nowrap;max-width:100%;line-height:20px}
.lcw-tag-neutral{background:var(--dsw-alias-bg-module-platform,var(--dsw-alias-bg-layer-2));color:var(--dsw-alias-label-secondary)}
/* 状态标签：以主文字色保证对比度，语义由带色底色与描边表达（避免浅色主题彩色小字对比度不足）。 */
.lcw-tag-info{background:var(--lcw-accent-soft);color:var(--dsw-alias-label-primary);box-shadow:inset 0 0 0 .5px color-mix(in srgb,var(--lcw-accent) 38%,transparent)}
.lcw-tag-success{background:color-mix(in srgb,var(--lcw-ok) 13%,transparent);color:var(--dsw-alias-label-primary);box-shadow:inset 0 0 0 .5px color-mix(in srgb,var(--lcw-ok) 42%,transparent)}
.lcw-tag-warning{background:color-mix(in srgb,var(--lcw-warn) 15%,transparent);color:var(--dsw-alias-label-primary);box-shadow:inset 0 0 0 .5px color-mix(in srgb,var(--lcw-warn) 48%,transparent)}
.lcw-tag-danger{background:color-mix(in srgb,var(--lcw-danger) 13%,transparent);color:var(--dsw-alias-label-primary);box-shadow:inset 0 0 0 .5px color-mix(in srgb,var(--lcw-danger) 42%,transparent)}
.lcw-tag-outline{box-shadow:inset 0 0 0 .5px var(--dsw-alias-border-l4);color:var(--dsw-alias-label-tertiary)}
.lcw-tags{display:flex;gap:5px;align-items:center;flex-wrap:wrap}
.lcw-muted{color:var(--dsw-alias-label-tertiary)}
.lcw-secondary{color:var(--dsw-alias-label-secondary)}
.lcw-empty{padding:26px 16px;text-align:center;color:var(--dsw-alias-label-tertiary);font:var(--dsw-font-xs-13);border:1px dashed var(--dsw-alias-border-l3);border-radius:var(--dsw-radius-md,12px);background:color-mix(in srgb,var(--dsw-alias-bg-layer-2) 50%,transparent)}
.lcw-empty strong{display:block;color:var(--dsw-alias-label-secondary);font-weight:500;margin-bottom:3px}
.lcw-list{display:flex;flex-direction:column}
.lcw-row{display:flex;align-items:center;gap:12px;padding:11px 4px;border-top:.5px solid var(--dsw-alias-border-l1);min-width:0}
.lcw-row:first-child{border-top:0}
.lcw-row-main{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.lcw-row-title{font:var(--dsw-font-s-14);font-weight:500;color:var(--dsw-alias-label-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lcw-row-sub{font:var(--dsw-font-xxs-12);color:var(--dsw-alias-label-secondary);display:flex;gap:8px;align-items:center;flex-wrap:wrap;min-width:0}
.lcw-row-actions{display:flex;align-items:center;gap:4px;flex:none}
.lcw-linkbtn{border:0;background:transparent;padding:0;color:var(--dsw-alias-label-primary);font:inherit;font-weight:500;cursor:pointer;text-align:left;text-decoration:underline;text-decoration-color:color-mix(in srgb,var(--lcw-accent) 60%,var(--dsw-alias-label-primary));text-decoration-thickness:1px;text-underline-offset:3px}
.lcw-linkbtn:hover{text-decoration-color:var(--lcw-accent)}
.lcw-deadline{display:flex;align-items:center;gap:11px;padding:10px 2px;border-top:.5px solid var(--dsw-alias-border-l1);min-width:0}
.lcw-deadline:first-child{border-top:0}
.lcw-datebox{width:46px;height:46px;border-radius:11px;flex:none;display:flex;flex-direction:column;align-items:center;justify-content:center;background:var(--dsw-alias-bg-layer-2);border:.5px solid var(--dsw-alias-border-l2);line-height:1}
.lcw-datebox b{font-size:16px;font-weight:600;color:var(--dsw-alias-label-primary)}
.lcw-datebox span{font-size:10px;color:var(--dsw-alias-label-tertiary);margin-top:3px}
.lcw-datebox.urgent{border-color:color-mix(in srgb,var(--lcw-danger) 35%,transparent);background:color-mix(in srgb,var(--lcw-danger) 8%,var(--dsw-alias-bg-layer-1))}.lcw-datebox.urgent b{color:var(--dsw-alias-label-primary)}
.lcw-datebox.soon{border-color:color-mix(in srgb,var(--lcw-warn) 40%,transparent);background:color-mix(in srgb,var(--lcw-warn) 9%,var(--dsw-alias-bg-layer-1))}.lcw-datebox.soon b{color:var(--dsw-alias-label-primary)}
.lcw-matter-card{display:flex;gap:14px;align-items:flex-start;padding:14px 16px;border:.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-lg,14px);background:var(--dsw-alias-bg-layer-1);cursor:pointer;text-align:left;width:100%;color:inherit;font:inherit;transition:border-color .12s ease,background .12s ease;min-width:0}
.lcw-matter-card:hover{border-color:var(--dsw-alias-border-l4);background:var(--dsw-alias-card-fill-hover,var(--dsw-alias-bg-layer-1))}
.lcw-matter-card:focus-visible{outline:2px solid var(--lcw-accent);outline-offset:1px}
.lcw-matter-glyph{width:38px;height:38px;border-radius:11px;background:var(--lcw-accent-soft);color:var(--lcw-accent);display:flex;align-items:center;justify-content:center;flex:none}
.lcw-matter-info{flex:1;min-width:0}
.lcw-matter-name{font-size:14px;font-weight:500;line-height:22px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:flex;align-items:center;gap:8px}
.lcw-matter-meta{font:var(--dsw-font-xxs-12);color:var(--dsw-alias-label-secondary);margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lcw-progress{height:4px;border-radius:99px;background:var(--dsw-alias-bg-layer-2);overflow:hidden;margin-top:9px}
.lcw-progress>i{display:block;height:100%;border-radius:99px;background:var(--lcw-accent);transition:width .25s ease}
.lcw-progress.ok>i{background:var(--lcw-ok)}
.lcw-toolbar{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:14px}
.lcw-searchbox{position:relative;flex:1;min-width:190px;max-width:360px}
.lcw-searchbox .lcw-input{padding-left:32px}
.lcw-searchbox>svg{position:absolute;left:10px;top:9px;color:var(--dsw-alias-label-tertiary);pointer-events:none}
.lcw-input,.lcw-select,.lcw-textarea{width:100%;height:34px;border:.5px solid var(--dsw-alias-border-l4);border-radius:var(--dsw-radius-md,10px);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:var(--dsw-font-s-14);padding:0 10px;outline:none;min-width:0}
.lcw-input::placeholder,.lcw-textarea::placeholder{color:var(--dsw-alias-label-tertiary)}
.lcw-input:focus,.lcw-select:focus,.lcw-textarea:focus{border-color:var(--lcw-accent)}
.lcw-select{appearance:none;padding-right:26px;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath d='M2.5 4.2L6 7.7l3.5-3.5' fill='none' stroke='%23888' stroke-width='1.3' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");background-repeat:no-repeat;background-position:right 9px center;background-size:12px}
.lcw-textarea{height:auto;min-height:74px;padding:8px 10px;resize:vertical;line-height:21px}
.lcw-select-sm{height:28px;width:auto;font-size:12px;padding-left:8px}
.lcw-pills{display:flex;gap:4px;padding:3px;border-radius:var(--dsw-radius-md,10px);background:var(--dsw-alias-bg-module-platform,var(--dsw-alias-bg-layer-2));flex-wrap:wrap}
.lcw-pill{border:0;height:27px;padding:0 10px;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary);font:var(--dsw-font-xs-13);cursor:pointer;display:inline-flex;align-items:center;gap:5px}
.lcw-pill:hover{color:var(--dsw-alias-label-primary)}
.lcw-pill[aria-pressed="true"],.lcw-pill[aria-selected="true"]{background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-weight:500;box-shadow:var(--dsw-shadow-lv1,0 1px 2px rgba(0,0,0,.06)),0 0 0 .5px var(--dsw-alias-border-l2)}
.lcw-pill small{font-size:11px;color:var(--dsw-alias-label-tertiary)}
.lcw-detail-head{display:flex;align-items:flex-start;gap:12px;margin-bottom:16px}
.lcw-detail-head h1{margin:0;font:var(--dsw-font-l-20);font-weight:500;line-height:28px;word-break:break-word}
.lcw-detail-head .lcw-tags{margin-top:6px}
.lcw-subtabs{display:flex;gap:2px;border-bottom:.5px solid var(--dsw-alias-border-l2);margin-bottom:18px;overflow-x:auto;scrollbar-width:none}
.lcw-subtabs::-webkit-scrollbar{display:none}
.lcw-subtab{flex:none;height:36px;padding:0 11px;border:0;border-bottom:2px solid transparent;background:transparent;color:var(--dsw-alias-label-secondary);font:var(--dsw-font-s-14);cursor:pointer;display:inline-flex;align-items:center;gap:6px;margin-bottom:-.5px}
.lcw-subtab:hover{color:var(--dsw-alias-label-primary)}
.lcw-subtab[aria-selected="true"]{color:var(--dsw-alias-label-primary);border-bottom-color:var(--lcw-accent);font-weight:500;background:var(--lcw-accent-soft);border-radius:8px 8px 0 0}
.lcw-subtab small{font-size:11px;color:var(--dsw-alias-label-tertiary)}
.lcw-kv{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px 22px}
.lcw-kv-item{min-width:0}
.lcw-kv-label{font:var(--dsw-font-xxxs-11);color:var(--dsw-alias-label-tertiary);margin-bottom:2px}
.lcw-kv-value{font:var(--dsw-font-s-14);color:var(--dsw-alias-label-primary);word-break:break-word}
.lcw-kv-item.wide{grid-column:1/-1}
.lcw-next-action{display:flex;gap:10px;align-items:flex-start;padding:12px 14px;border-radius:var(--dsw-radius-md,12px);background:var(--lcw-accent-soft);color:var(--dsw-alias-label-primary);font-size:13px;line-height:21px}
.lcw-next-action>svg{color:var(--lcw-accent);margin-top:2px}
.lcw-timeline{position:relative;padding-left:22px}
.lcw-timeline:before{content:"";position:absolute;left:6px;top:8px;bottom:8px;width:1px;background:var(--dsw-alias-border-l3)}
.lcw-tl-item{position:relative;padding:0 0 16px 4px}
.lcw-tl-item:last-child{padding-bottom:2px}
.lcw-tl-dot{position:absolute;left:-21px;top:5px;width:9px;height:9px;border-radius:50%;background:var(--dsw-alias-bg-layer-1);border:2px solid var(--lcw-accent)}
.lcw-tl-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.lcw-tl-title{font-size:13px;font-weight:500;color:var(--dsw-alias-label-primary)}
.lcw-tl-date{font:var(--dsw-font-xxxs-11);color:var(--dsw-alias-label-tertiary);margin-left:auto;white-space:nowrap}
.lcw-tl-detail{font:var(--dsw-font-xs-13);color:var(--dsw-alias-label-secondary);line-height:21px;margin-top:4px;white-space:pre-wrap;word-break:break-word}
.lcw-timeline.lcw-compact .lcw-tl-item{padding-bottom:12px}
.lcw-check{display:inline-flex;align-items:center;gap:8px;font:var(--dsw-font-xs-13);color:var(--dsw-alias-label-primary);cursor:pointer}
.lcw-check input{accent-color:var(--lcw-accent);width:15px;height:15px;margin:0}
.lcw-table{width:100%;border-collapse:collapse;font:var(--dsw-font-xs-13)}
.lcw-table th{text-align:left;font:var(--dsw-font-xxxs-11);font-weight:500;color:var(--dsw-alias-label-tertiary);padding:8px 10px;border-bottom:.5px solid var(--dsw-alias-border-l2);white-space:nowrap}
.lcw-table td{padding:10px;border-bottom:.5px solid var(--dsw-alias-border-l1);vertical-align:middle;color:var(--dsw-alias-label-primary)}
.lcw-table tr:last-child td{border-bottom:0}
.lcw-table tr:hover td{background:color-mix(in srgb,var(--dsw-alias-interactive-bg-hover) 55%,transparent)}
.lcw-table .lcw-nowrap{white-space:nowrap}
.lcw-table-wrap{overflow-x:auto;margin:0 -6px}
.lcw-path{font-family:var(--ds-font-family-code,ui-monospace,Consolas,monospace);font-size:11px;color:var(--dsw-alias-label-tertiary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:360px;display:block}
.lcw-doc-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:12px}
.lcw-doc-card{border:.5px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);border-radius:var(--dsw-radius-lg,14px);padding:14px 15px;display:flex;flex-direction:column;gap:7px;min-width:0}
.lcw-doc-name{font-size:13px;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lcw-doc-actions{display:flex;align-items:center;gap:4px;margin-top:4px}
.lcw-code{font-family:var(--ds-font-family-code,ui-monospace,Consolas,monospace);font-size:12px;line-height:19px;background:var(--dsw-alias-bg-layer-2);border:.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md,10px);padding:10px 12px;white-space:pre-wrap;word-break:break-word;max-height:240px;overflow:auto;color:var(--dsw-alias-label-primary);margin:0}
.lcw-article{border:.5px solid var(--dsw-alias-border-l2);border-left:3px solid var(--lcw-accent);border-radius:10px;background:var(--dsw-alias-bg-layer-2);padding:11px 13px;margin-top:8px}
.lcw-article-title{font:var(--dsw-font-xs-strong-13,500 13px/20px var(--dsw-font-family));display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:4px}
.lcw-article-text{font-size:13px;line-height:22px;color:var(--dsw-alias-label-primary);white-space:pre-wrap}
.lcw-banner{display:flex;align-items:flex-start;gap:9px;padding:10px 13px;border-radius:var(--dsw-radius-md,12px);font:var(--dsw-font-xs-13);line-height:20px;margin-bottom:14px;border:.5px solid transparent}
.lcw-banner>svg{flex:none;margin-top:2px}
.lcw-banner-info{background:var(--lcw-accent-soft);border-color:color-mix(in srgb,var(--lcw-accent) 20%,transparent);color:var(--dsw-alias-label-primary)}
.lcw-banner-warn{background:color-mix(in srgb,var(--lcw-warn) 10%,transparent);border-color:color-mix(in srgb,var(--lcw-warn) 25%,transparent);color:var(--dsw-alias-label-primary)}
.lcw-banner-danger{background:color-mix(in srgb,var(--lcw-danger) 9%,transparent);border-color:color-mix(in srgb,var(--lcw-danger) 24%,transparent);color:var(--dsw-alias-label-primary)}
.lcw-banner .lcw-banner-body{flex:1;min-width:0}
.lcw-toast{position:absolute;left:50%;bottom:26px;transform:translateX(-50%);z-index:30;max-width:min(620px,calc(100% - 40px));display:flex;align-items:flex-start;gap:9px;padding:11px 14px;border-radius:var(--dsw-radius-md,12px);background:var(--dsw-alias-toast-bg,var(--dsw-alias-bg-overlay));color:var(--dsw-alias-toast-label,var(--dsw-alias-label-primary));box-shadow:var(--dsw-elevation-prominent,0 8px 24px rgba(0,0,0,.18));font:var(--dsw-font-xs-13);line-height:20px}
.lcw-toast.error{background:var(--dsw-alias-toast-bg,var(--dsw-alias-bg-overlay));color:var(--dsw-alias-toast-label,var(--dsw-alias-label-primary));box-shadow:inset 3px 0 0 var(--lcw-danger),var(--dsw-elevation-prominent,0 8px 24px rgba(0,0,0,.18))}
.lcw-toast.error>svg{color:var(--lcw-danger)}
.lcw-toast button{border:0;background:transparent;color:inherit;cursor:pointer;padding:0;display:flex;flex:none;opacity:.8}
.lcw-modal{position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;padding:24px}
.lcw-mask{position:absolute;inset:0;background:color-mix(in srgb,var(--dsw-alias-bg-mask-1,#0b1020) 55%,transparent);backdrop-filter:blur(2px)}
.lcw-dialog{position:relative;z-index:1;width:min(560px,100%);max-height:min(86vh,880px);display:flex;flex-direction:column;background:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-overlay));border:.5px solid var(--dsw-alias-border-l3);border-radius:var(--dsw-radius-xl,18px);box-shadow:var(--dsw-elevation-prominent,0 18px 48px rgba(0,0,0,.2));animation:lcwPop .14s ease}
.lcw-dialog.wide{width:min(760px,100%)}
@keyframes lcwPop{from{opacity:0;transform:translateY(5px) scale(.985)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){.lcw-dialog{animation:none}.lcw-progress>i{transition:none}}
.lcw-dialog-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:18px 22px 10px}
.lcw-dialog-head h2{margin:0;font:var(--dsw-font-m-18);font-weight:600;font-size:16px;line-height:24px}
.lcw-dialog-sub{font:var(--dsw-font-xxs-12);color:var(--dsw-alias-label-secondary);margin-top:2px}
.lcw-dialog-body{padding:8px 22px 4px;overflow:auto;flex:1;min-height:0}
.lcw-dialog-foot{display:flex;align-items:center;justify-content:flex-end;gap:8px;padding:14px 22px 18px;flex:none}
.lcw-form-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px 14px}
.lcw-field{display:flex;flex-direction:column;gap:5px;min-width:0}
.lcw-field.full{grid-column:1/-1}
.lcw-field label{font:var(--dsw-font-xxs-12);font-weight:500;color:var(--dsw-alias-label-secondary)}
.lcw-field label em{color:var(--lcw-danger);font-style:normal;margin-left:2px}
.lcw-field-hint{font:var(--dsw-font-xxxs-11);color:var(--dsw-alias-label-tertiary);line-height:16px}
.lcw-divider{height:.5px;background:var(--dsw-alias-border-l2);margin:14px 0}
.lcw-form-section{grid-column:1/-1;font:var(--dsw-font-xs-strong-13,500 13px/20px var(--dsw-font-family));color:var(--dsw-alias-label-primary);padding-top:4px}
.lcw-skill-layout{display:grid;grid-template-columns:minmax(240px,.85fr) minmax(0,1.35fr);gap:16px;align-items:start}
.lcw-skill-list{max-height:calc(100vh - 250px);min-height:300px;overflow:auto;padding:6px}
.lcw-skill-item{display:flex;align-items:flex-start;gap:9px;width:100%;padding:9px 10px;border:0;border-radius:var(--dsw-radius-md,10px);background:transparent;text-align:left;cursor:pointer;color:inherit;font:inherit}
.lcw-skill-item:hover{background:var(--dsw-alias-interactive-bg-hover)}
.lcw-skill-item[aria-selected="true"]{background:var(--lcw-accent-soft)}
.lcw-skill-ico{width:28px;height:28px;border-radius:8px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);display:flex;align-items:center;justify-content:center;flex:none;margin-top:1px}
.lcw-skill-item[aria-selected="true"] .lcw-skill-ico{color:var(--lcw-accent);background:color-mix(in srgb,var(--lcw-accent) 12%,var(--dsw-alias-bg-layer-1))}
.lcw-skill-name{font:var(--dsw-font-xs-strong-13,500 13px/20px var(--dsw-font-family));word-break:break-word}
.lcw-skill-desc{font:var(--dsw-font-xxs-12);color:var(--dsw-alias-label-secondary);line-height:18px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;margin-top:1px}
.lcw-skill-detail{min-height:360px}
.lcw-skill-detail h2{margin:6px 0 4px;font:var(--dsw-font-base-strong-16,600 16px/24px var(--dsw-font-family))}
.lcw-markdown-plain{white-space:pre-wrap;word-break:break-word;font:var(--dsw-font-s-14);line-height:24px;color:var(--dsw-alias-label-primary);margin:0}
.lcw-policy-card{display:flex;align-items:center;gap:12px;padding:12px;border-radius:var(--dsw-radius-lg,12px);background:var(--dsw-alias-bg-layer-1);border:.5px solid var(--dsw-alias-border-l2);margin-bottom:14px}
.lcw-switch-pills{display:inline-flex;padding:3px;border-radius:var(--dsw-radius-md,10px);background:var(--dsw-alias-bg-layer-2);gap:2px}
.lcw-switch-pills button{height:26px;padding:0 10px;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary);font:var(--dsw-font-xxs-strong-12,12px/18px var(--dsw-font-family));cursor:pointer;display:inline-flex;align-items:center;gap:5px}
.lcw-switch-pills button[aria-pressed="true"]{background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);box-shadow:var(--dsw-shadow-lv1,0 1px 2px rgba(0,0,0,.08))}
.lcw-empty-hero{padding:46px 24px;display:flex;flex-direction:column;align-items:center;text-align:center;gap:6px}
.lcw-empty-art{width:72px;height:72px;border-radius:22px;background:var(--lcw-accent-soft);color:var(--lcw-accent);display:flex;align-items:center;justify-content:center;margin-bottom:8px}
.lcw-empty-hero h3{margin:0;font:var(--dsw-font-base-strong-16,600 16px/24px var(--dsw-font-family))}
.lcw-empty-hero p{margin:0 0 10px;color:var(--dsw-alias-label-secondary);font:var(--dsw-font-xs-13);max-width:440px;line-height:21px}
.lcw-fine{font:var(--dsw-font-xxxs-11);color:var(--dsw-alias-label-tertiary);line-height:17px}
/* ── 响应式：以“工作台面板自身宽度”（容器查询）为准，而不是浏览器视口宽度。主区域常被宿主的左/右侧栏挤压，只有按容器宽度切换才不会溢出或错位。 ── */
.lcw-scroll{scrollbar-gutter:auto;padding:0 clamp(12px,2.6cqw,40px);overflow-x:hidden}
.lcw-inner{width:100%;max-width:1120px}
.lcw-card-head{flex-wrap:wrap}
.lcw-toolbar>*{min-width:0}
.lcw-table-wrap{max-width:100%}
.lcw-article-title{flex-wrap:wrap;row-gap:4px}
.lcw-detail-head{flex-wrap:wrap}
.lcw-doc-grid{grid-template-columns:repeat(auto-fill,minmax(min(250px,100%),1fr))}
/* 较窄（面板 < 1040px）：侧栏收窄；总览与技能库改为单列。 */
@container lcw (max-width:1040px){
  .lcw-nav{width:188px}
  .lcw-grid-2{grid-template-columns:minmax(0,1fr)}
  .lcw-skill-layout{grid-template-columns:minmax(0,1fr)}
  .lcw-skill-list{max-height:260px;min-height:0}
  .lcw-cal-layout{grid-template-columns:minmax(0,1fr)}
}
/* 中等偏窄（面板 < 820px）：统计卡自动换行；侧栏只显图标并保留可访问名称；表单仍为两列。 */
@container lcw (max-width:820px){
  .lcw-stats{grid-template-columns:repeat(2,minmax(0,1fr))}
  .lcw-nav{width:64px;padding:18px 8px 12px}
  .lcw-brand{padding:0 4px 16px;justify-content:center}
  .lcw-brand>div:last-child,.lcw-nav-item span,.lcw-nav-group,.lcw-nav-foot{display:none}
  .lcw-nav-item{justify-content:center;padding:0}
  .lcw-nav-count{display:none}
  .lcw-scroll{padding:0 16px}
}
/* 窄面板（< 640px）：顶部横向可滚动导航（保留文字标签）；统计两列；表单/属性单列；日历改为可用的小格。 */
@container lcw (max-width:640px){
  .lcw-frame{flex-direction:column}
  .lcw-nav{width:100%;flex:none;flex-direction:row;align-items:center;flex-wrap:nowrap;gap:6px;padding:8px 10px;border-right:0;border-bottom:.5px solid var(--dsw-alias-border-l2)}
  .lcw-brand{padding:0 4px 0 0}
  .lcw-brand>div:last-child{display:none}
  .lcw-nav-scroll{flex-direction:row;overflow-x:auto;overflow-y:hidden;gap:4px;scrollbar-width:none}
  .lcw-nav-item{width:auto;flex:none;white-space:nowrap;padding:0 11px;height:34px;justify-content:flex-start}
  .lcw-nav-item span{display:inline}
  .lcw-main{flex:1;min-height:0;min-width:0}
  .lcw-scroll{padding:0 12px}
  .lcw-header{padding-top:16px;margin-bottom:14px}
  .lcw-form-grid{grid-template-columns:minmax(0,1fr)}
  .lcw-kv{grid-template-columns:minmax(0,1fr)}
  .lcw-stats{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
  .lcw-stat{padding:12px 13px}
  .lcw-card{padding:14px 14px}
  .lcw-detail-head h1{font-size:18px;line-height:26px}
  .lcw-subtabs{padding-bottom:2px}
  .lcw-cal-cell{min-height:54px;padding:3px 3px}
  .lcw-cal-chiptext{display:none}
  .lcw-cal-dot{display:inline-block}
  .lcw-cal-weekday{font-size:10px}
  .lcw-cal-toolbar{gap:6px}
  .lcw-cal-title{font-size:15px;min-width:96px}
}
@container lcw (max-width:420px){
  .lcw-stats{grid-template-columns:minmax(0,1fr)}
  .lcw-modal{padding:10px}
  .lcw-dialog{max-height:92vh}
  .lcw-btn{padding:0 9px}
  .lcw-cal-more{display:none}
}
@media (prefers-reduced-motion:reduce){.lcw-btn,.lcw-progress>i{transition:none}}
/* ── 团队与能力画像 ── */
.lcw-avatar{width:38px;height:38px;border-radius:50%;flex:none;display:inline-flex;align-items:center;justify-content:center;font:var(--dsw-font-s-14);font-weight:600;color:var(--dsw-alias-label-primary);background:var(--lcw-accent-soft);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--lcw-accent) 30%,transparent)}
.lcw-avatar.lg{width:56px;height:56px;font-size:22px;border-radius:18px}
.lcw-member-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(300px,100%),1fr));gap:14px}
.lcw-member-card{display:flex;flex-direction:column;gap:10px;text-align:left;padding:16px 17px;border:.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-lg,14px);background:var(--dsw-alias-bg-layer-1);min-width:0;color:inherit;font:inherit;cursor:pointer;transition:border-color .12s ease,background .12s ease}
.lcw-member-card:hover{border-color:var(--dsw-alias-border-l4);background:var(--dsw-alias-card-fill-hover,var(--dsw-alias-bg-layer-1))}
.lcw-member-card:focus-visible{outline:2px solid var(--lcw-accent);outline-offset:1px}
.lcw-member-card.dim{opacity:.78}
.lcw-member-top{display:flex;align-items:flex-start;gap:11px;min-width:0}
.lcw-member-name{font-size:15px;font-weight:600;line-height:22px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lcw-member-sub{font:var(--dsw-font-xxs-12);color:var(--dsw-alias-label-secondary);line-height:18px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lcw-meter{height:6px;border-radius:99px;background:var(--dsw-alias-bg-layer-2);overflow:hidden;position:relative}
.lcw-meter>i{display:block;height:100%;border-radius:99px;background:var(--lcw-accent)}
.lcw-meter.state-light>i{background:var(--lcw-ok)}
.lcw-meter.state-tight>i{background:var(--lcw-warn)}
.lcw-meter.state-overloaded>i{background:var(--lcw-danger)}
.lcw-meter.state-unavailable>i{background:var(--dsw-alias-state-idle-primary)}
.lcw-meter.state-light>i{opacity:.9}
.lcw-rows{display:flex;flex-direction:column;gap:0;min-width:0}
.lcw-krow{display:flex;align-items:flex-start;gap:10px;padding:9px 2px;border-top:.5px solid var(--dsw-alias-border-l1);min-width:0}
.lcw-krow:first-child{border-top:0}
.lcw-krow-main{flex:1;min-width:0}
.lcw-krow-title{font:var(--dsw-font-xs-strong-13,500 13px/20px var(--dsw-font-family));color:var(--dsw-alias-label-primary);overflow-wrap:anywhere}
.lcw-krow-sub{font:var(--dsw-font-xxxs-11);color:var(--dsw-alias-label-tertiary);line-height:17px;margin-top:1px;overflow-wrap:anywhere}
.lcw-cap{display:flex;align-items:center;gap:7px;flex-wrap:wrap;padding:8px 2px;border-top:.5px solid var(--dsw-alias-border-l1);min-width:0}
.lcw-cap:first-child{border-top:0}
.lcw-cap-area{font:var(--dsw-font-xs-strong-13,500 13px/20px var(--dsw-font-family));min-width:0}
.lcw-cap-dots{display:inline-flex;gap:3px;flex:none}
.lcw-cap-dots i{width:7px;height:7px;border-radius:50%;background:var(--dsw-alias-bg-layer-2);box-shadow:inset 0 0 0 1px var(--dsw-alias-border-l3)}
.lcw-cap-dots i.on{background:var(--lcw-accent);box-shadow:none}
.lcw-cap-level{font:var(--dsw-font-xxs-12);font-weight:500;color:var(--dsw-alias-label-primary);white-space:nowrap}
.lcw-cap-note{flex-basis:100%;font:var(--dsw-font-xxs-12);color:var(--dsw-alias-label-secondary);line-height:18px;overflow-wrap:anywhere;padding-left:0}
.lcw-cand{display:flex;gap:11px;align-items:flex-start;padding:11px 12px;border:.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md,12px);background:var(--dsw-alias-bg-layer-1);min-width:0}
.lcw-cand+.lcw-cand{margin-top:8px}
.lcw-cand.lead{border-color:color-mix(in srgb,var(--lcw-accent) 45%,var(--dsw-alias-border-l2));background:var(--dsw-alias-bg-layer-1);box-shadow:inset 3px 0 0 var(--lcw-accent)}
.lcw-score{width:44px;height:44px;border-radius:12px;flex:none;display:flex;flex-direction:column;align-items:center;justify-content:center;background:var(--dsw-alias-bg-layer-2);line-height:1}
.lcw-score b{font-size:17px;font-weight:600;color:var(--dsw-alias-label-primary)}
.lcw-score span{font-size:9px;color:var(--dsw-alias-label-tertiary);margin-top:2px}
.lcw-detail-panel{display:flex;flex-direction:column;gap:14px;min-width:0}
.lcw-section-label{font:var(--dsw-font-xxs-strong-12,600 12px/18px var(--dsw-font-family));color:var(--dsw-alias-label-secondary);letter-spacing:.2px;margin:0 0 6px}
.lcw-cap-editor{display:flex;flex-direction:column;gap:8px;grid-column:1/-1;min-width:0}
.lcw-cap-row{display:grid;grid-template-columns:minmax(120px,1.2fr) 110px 72px minmax(120px,2fr) 28px;gap:6px;align-items:center;min-width:0}
@container lcw (max-width:640px){.lcw-cap-row{grid-template-columns:minmax(0,1fr) minmax(0,1fr) 64px 28px}.lcw-cap-row .lcw-cap-note-input{grid-column:1/-1}.lcw-cap-row .lcw-icon-btn{grid-column:4;grid-row:1}}
/* ── 可视化日程（月 / 周 / 清单） ── */
.lcw-cal-layout{display:grid;grid-template-columns:minmax(0,1fr) minmax(250px,300px);gap:16px;align-items:start}
.lcw-cal-card{padding:14px 14px 12px}
.lcw-cal-toolbar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px}
.lcw-cal-title{font:var(--dsw-font-m-18);font-size:16px;font-weight:600;line-height:24px;min-width:118px;text-align:center;white-space:nowrap}
.lcw-cal-grid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));border:.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md,12px);overflow:hidden;background:var(--dsw-alias-bg-layer-1)}
.lcw-cal-weekday{padding:7px 4px;text-align:center;font:var(--dsw-font-xxs-strong-12,500 12px/18px var(--dsw-font-family));color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-2);border-bottom:.5px solid var(--dsw-alias-border-l2);min-width:0}
.lcw-cal-weekday.weekend{color:var(--dsw-alias-label-tertiary)}
.lcw-cal-cell{position:relative;display:flex;flex-direction:column;align-items:stretch;gap:3px;min-width:0;min-height:96px;padding:5px 5px 6px;border:0;border-top:.5px solid var(--dsw-alias-border-l1);border-left:.5px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:inherit;font:inherit;text-align:left;cursor:pointer;overflow:hidden}
.lcw-cal-cell:nth-child(7n+1){border-left:0}
.lcw-cal-cell:hover{background:var(--dsw-alias-interactive-bg-hover)}
.lcw-cal-cell:focus-visible{outline:2px solid var(--lcw-accent);outline-offset:-2px;z-index:1}
.lcw-cal-cell.other{background:color-mix(in srgb,var(--dsw-alias-bg-layer-2) 55%,var(--dsw-alias-bg-layer-1));color:var(--dsw-alias-label-tertiary)}
.lcw-cal-cell.selected{box-shadow:inset 0 0 0 1.5px var(--lcw-accent);background:var(--lcw-accent-soft)}
.lcw-cal-daynum{font:var(--dsw-font-xxs-strong-12,500 12px/18px var(--dsw-font-family));width:22px;height:22px;display:inline-flex;align-items:center;justify-content:center;border-radius:50%;flex:none;color:inherit}
.lcw-cal-cell.today .lcw-cal-daynum{background:var(--lcw-accent);color:var(--dsw-alias-label-on-color,#fff);font-weight:600}
.lcw-cal-chip{display:flex;align-items:center;gap:4px;min-width:0;width:100%;height:19px;padding:0 5px;border-radius:5px;font:11px/19px var(--dsw-font-family);font-weight:500;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:none;box-shadow:inset 2px 0 0 var(--dsw-alias-border-l4)}
.lcw-cal-chip.deadline{box-shadow:inset 2px 0 0 var(--lcw-warn);background:color-mix(in srgb,var(--lcw-warn) 13%,var(--dsw-alias-bg-layer-1))}
.lcw-cal-chip.deadline.overdue{box-shadow:inset 2px 0 0 var(--lcw-danger);background:color-mix(in srgb,var(--lcw-danger) 13%,var(--dsw-alias-bg-layer-1))}
.lcw-cal-chip.task{box-shadow:inset 2px 0 0 var(--lcw-accent);background:color-mix(in srgb,var(--lcw-accent) 10%,var(--dsw-alias-bg-layer-1))}
.lcw-cal-chip.hearing{box-shadow:inset 2px 0 0 var(--lcw-ok);background:color-mix(in srgb,var(--lcw-ok) 14%,var(--dsw-alias-bg-layer-1))}
.lcw-cal-chip.done{opacity:.55;text-decoration:line-through}
.lcw-cal-chiptext{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.lcw-cal-dot{display:none;width:5px;height:5px;border-radius:50%;flex:none;background:var(--dsw-alias-label-tertiary)}
.lcw-cal-cell.deadline-dot .lcw-cal-dots{display:flex;gap:3px;flex-wrap:wrap}
.lcw-cal-dots{display:flex;gap:3px;flex-wrap:wrap}
.lcw-cal-dots i{width:6px;height:6px;border-radius:50%;background:var(--lcw-accent)}
.lcw-cal-dots i.deadline{background:var(--lcw-warn)}.lcw-cal-dots i.deadline.overdue{background:var(--lcw-danger)}.lcw-cal-dots i.hearing{background:var(--lcw-ok)}
.lcw-cal-more{font:10px/14px var(--dsw-font-family);color:var(--dsw-alias-label-secondary);padding-left:3px;white-space:nowrap}
.lcw-cal-legend{display:flex;gap:12px;flex-wrap:wrap;margin-top:10px;font:var(--dsw-font-xxxs-11);color:var(--dsw-alias-label-secondary)}
.lcw-cal-legend span{display:inline-flex;align-items:center;gap:5px}
.lcw-cal-legend i{width:8px;height:8px;border-radius:3px;display:inline-block}
.lcw-cal-side{position:sticky;top:0}
.lcw-agenda-item{display:flex;gap:9px;align-items:flex-start;padding:11px 12px;border:.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md,12px);background:var(--dsw-alias-bg-layer-1);min-width:0}
.lcw-agenda-item+.lcw-agenda-item{margin-top:8px}
.lcw-agenda-bar{width:3px;align-self:stretch;border-radius:3px;flex:none;background:var(--dsw-alias-border-l4)}
.lcw-agenda-bar.deadline{background:var(--lcw-warn)}.lcw-agenda-bar.deadline.overdue{background:var(--lcw-danger)}.lcw-agenda-bar.task{background:var(--lcw-accent)}.lcw-agenda-bar.hearing{background:var(--lcw-ok)}
.lcw-agenda-date{display:inline-flex;align-items:center;justify-content:center;min-width:44px;height:22px;padding:0 6px;border-radius:6px;background:var(--dsw-alias-bg-layer-2);font:var(--dsw-font-xxxs-11);font-weight:500;color:var(--dsw-alias-label-secondary);white-space:nowrap}
.lcw-week-grid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:8px;align-items:start}
.lcw-week-col{border:.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md,12px);background:var(--dsw-alias-bg-layer-1);min-height:150px;padding:8px;min-width:0;display:flex;flex-direction:column;gap:6px}
.lcw-week-col.today{border-color:var(--lcw-accent)}
.lcw-week-col.selected{box-shadow:inset 0 0 0 1.5px var(--lcw-accent)}
.lcw-week-col.other .lcw-week-head{opacity:.6}
.lcw-week-head{display:flex;align-items:baseline;justify-content:space-between;gap:4px;padding:0 2px 6px;border-bottom:.5px solid var(--dsw-alias-border-l1);min-width:0}
.lcw-week-day{font:var(--dsw-font-xxs-strong-12,500 12px/18px var(--dsw-font-family));white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lcw-week-num{font:var(--dsw-font-m-18);font-size:16px;font-weight:600;line-height:22px;min-width:24px;height:24px;display:inline-flex;align-items:center;justify-content:center;border-radius:50%;flex:none}
.lcw-week-col.today .lcw-week-num{background:var(--lcw-accent);color:var(--dsw-alias-label-on-color,#fff)}
.lcw-week-event{display:flex;flex-direction:column;gap:1px;width:100%;border:0;border-radius:7px;padding:5px 7px;text-align:left;font:inherit;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-2);cursor:pointer;box-shadow:inset 2px 0 0 var(--dsw-alias-border-l4);min-width:0}
.lcw-week-event:hover{filter:brightness(.98);box-shadow:inset 2px 0 0 var(--lcw-accent)}
.lcw-week-event.deadline{background:color-mix(in srgb,var(--lcw-warn) 13%,var(--dsw-alias-bg-layer-1));box-shadow:inset 2px 0 0 var(--lcw-warn)}
.lcw-week-event.deadline.overdue{background:color-mix(in srgb,var(--lcw-danger) 13%,var(--dsw-alias-bg-layer-1));box-shadow:inset 2px 0 0 var(--lcw-danger)}
.lcw-week-event.task{background:color-mix(in srgb,var(--lcw-accent) 10%,var(--dsw-alias-bg-layer-1));box-shadow:inset 2px 0 0 var(--lcw-accent)}
.lcw-week-event.hearing{background:color-mix(in srgb,var(--lcw-ok) 14%,var(--dsw-alias-bg-layer-1));box-shadow:inset 2px 0 0 var(--lcw-ok)}
.lcw-week-event.done{opacity:.55}
.lcw-week-event b{font:var(--dsw-font-xxs-strong-12,500 12px/18px var(--dsw-font-family));overflow-wrap:anywhere}
.lcw-week-event span{font:10px/15px var(--dsw-font-family);color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.lcw-week-empty{font:var(--dsw-font-xxxs-11);color:var(--dsw-alias-label-tertiary);padding:2px}
@container lcw (max-width:760px){.lcw-week-grid{grid-template-columns:repeat(7,minmax(92px,1fr));overflow-x:auto;padding-bottom:4px}}
.lcw-day-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:10px}
.lcw-day-title{font:var(--dsw-font-m-18);font-size:15px;font-weight:600;line-height:24px}
.lcw-agenda-window{margin-bottom:14px}
.lcw-agenda-window-title{display:flex;align-items:center;gap:7px;font:var(--dsw-font-xxs-strong-12,600 12px/18px var(--dsw-font-family));color:var(--dsw-alias-label-secondary);margin:0 0 7px;padding-left:2px}
`;

    /* ───────────── 工具函数 ───────────── */
    const pad = (n) => String(n).padStart(2, '0');
    function todayStr() { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
    function parseDate(value) { if (!value) return null; const d = new Date(`${String(value).slice(0, 10)}T00:00:00`); return Number.isNaN(d.getTime()) ? null : d; }
    function fmtDate(value, withTime = false) {
      if (!value) return '—';
      if (withTime && String(value).includes('T')) { const d = new Date(value); if (!Number.isNaN(d.getTime())) return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`; }
      return String(value).slice(0, 10);
    }
    function relTime(iso) {
      if (!iso) return '';
      const t = new Date(iso).getTime(); if (Number.isNaN(t)) return '';
      const diff = Date.now() - t;
      if (diff < 60_000) return '刚刚';
      if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`;
      if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前`;
      if (diff < 7 * 86_400_000) return `${Math.floor(diff / 86_400_000)} 天前`;
      return fmtDate(iso);
    }
    function fmtMoney(v) { return typeof v === 'number' && Number.isFinite(v) && v !== 0 ? `¥ ${v.toLocaleString('zh-CN', { maximumFractionDigits: 2 })}` : '—'; }
    function fmtSize(bytes) { if (!Number.isFinite(bytes) || bytes <= 0) return '—'; if (bytes < 1024) return `${bytes} B`; if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`; return `${(bytes / 1024 / 1024).toFixed(1)} MB`; }
    function daysLabel(d) {
      if (d.status !== '待办') return d.status;
      if (d.daysLeft < 0) return `逾期 ${Math.abs(d.daysLeft)} 天`;
      if (d.daysLeft === 0) return '今天届满';
      return `剩 ${d.daysLeft} 天`;
    }
    function urgencyTag(d) {
      if (d.status !== '待办') return { tone: 'neutral', text: d.status };
      if (d.urgency === 'overdue') return { tone: 'danger', text: daysLabel(d) };
      if (d.urgency === 'soon') return { tone: 'warning', text: daysLabel(d) };
      return { tone: 'neutral', text: daysLabel(d) };
    }
    function statusTone(status) { return { 在办: 'success', 立项: 'info', 暂停: 'warning', 结案: 'neutral', 归档: 'neutral', 草稿: 'neutral', 待审: 'warning', 定稿: 'info', 已提交: 'success', 已归档: 'neutral', 作废: 'danger', 待核验: 'warning', 已核验: 'success', 有争议: 'danger', 待确认: 'warning', 已批准: 'success', 已驳回: 'neutral', 已完成: 'success', 进行中: 'info', 待办: 'neutral', 已取消: 'neutral' }[status] || 'neutral'; }
    function priorityTone(p) { return p === '高' ? 'danger' : p === '中' ? 'warning' : 'neutral'; }
    function classNames(...xs) { return xs.filter(Boolean).join(' '); }
    function useEscape(onClose) {
      useEffect(() => {
        const fn = (event) => { if (event.key === 'Escape') { event.stopPropagation(); onClose(); } };
        document.addEventListener('keydown', fn);
        return () => document.removeEventListener('keydown', fn);
      }, [onClose]);
    }
    /** 仅绝对本地路径（盘符、UNC、POSIX）可直接交给右侧文档预览；相对路径只登记与复制。 */
    function isAbsoluteLocalPath(p) { return typeof p === 'string' && (/^[A-Za-z]:[\\/]/.test(p) || p.startsWith('\\\\') || p.startsWith('/')); }
    /* ── 团队与日程的纯函数工具 ── */
    const PRACTICE_AREAS = ['民商事诉讼', '仲裁', '劳动争议', '婚姻家事', '刑事辩护', '行政争议', '知识产权', '公司商事与合同', '建设工程与房地产', '金融与资本市场', '破产重整', '执行', '税法', '数据合规与网络安全', '涉外与跨境', '常年法律顾问', '其他'];
    const MEMBER_ROLES = ['合伙人', '资深律师', '执业律师', '实习律师', '律师助理', '顾问', '行政/其他'];
    const MEMBER_STATUSES = ['在职', '试用', '休假', '已离职'];
    const ASSIGNABLE_MEMBER_STATUSES = ['在职', '试用'];
    const ASSIGNMENT_ROLES = ['牵头合伙人', '主办律师', '协办律师', '律师助理', '复核律师', '专家顾问'];
    const ASSIGNMENT_STATUSES = ['在任', '已结束'];
    const CAPABILITY_LABELS = { 1: '了解', 2: '可协助', 3: '能独立', 4: '熟练', 5: '专家' };
    const WORKLOAD_LABELS = { light: '空闲', normal: '正常', tight: '较满', overloaded: '超载', unavailable: '不可分配' };
    const ROLE_DEFAULT_PCT = { 牵头合伙人: 10, 主办律师: 50, 协办律师: 30, 律师助理: 20, 复核律师: 10, 专家顾问: 10 };
    const HEARING_EVENT_TYPES = ['开庭', '举证', '上诉', '执行', '裁判', '会议', '送达', '立案'];
    const AUTO_EVENT_TYPES = ['状态变更', '阶段变更', '人员调配'];
    function ymd(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
    function parseYmd(s) { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || '')); return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null; }
    function addDaysYmd(s, n) { const d = parseYmd(s); if (!d) return s; d.setDate(d.getDate() + n); return ymd(d); }
    function daysBetweenYmd(a, b) { const da = parseYmd(a); const db = parseYmd(b); if (!da || !db) return 0; return Math.round((db.getTime() - da.getTime()) / 86400000); }
    /** 周一为一周第一天。 */
    function mondayOf(d) { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }
    function memberInitials(name) { const s = String(name || '?').trim(); return s ? s.slice(0, 1) : '?'; }
    function workStateTone(state) { return state === 'overloaded' ? 'danger' : state === 'tight' ? 'warning' : state === 'light' ? 'success' : state === 'normal' ? 'info' : 'neutral'; }
    function memberStatusTone(status) { return status === '已离职' ? 'neutral' : status === '休假' ? 'warning' : status === '试用' ? 'info' : 'success'; }
    /** 成员名下在任且进行中的分工（与后端 workloadOf 同口径，仅用于展示）。 */
    function activeWorksOf(memberId, snap) {
      const activeMatter = new Map(snap.matters.filter((m) => m.active).map((m) => [m.id, m]));
      return snap.assignments.filter((a) => a.memberId === memberId && a.status === '在任' && activeMatter.has(a.matterId)).map((a) => ({ assignment: a, matter: activeMatter.get(a.matterId) }));
    }
    function assignedMembersOf(matterId, snap) {
      return snap.assignments.filter((a) => a.matterId === matterId && a.status === '在任').map((a) => ({ assignment: a, member: snap.members.find((m) => m.id === a.memberId) }));
    }
    /** 把期限、任务、开庭等进展汇总为日程条目（均由现有记录派生，没有独立的“日程”数据）。 */
    function buildCalendarEntries(snap) {
      const matters = new Map(snap.matters.map((m) => [m.id, m]));
      const list = [];
      for (const d of snap.deadlines) {
        if (!parseYmd(d.dueDate)) continue;
        list.push({ key: `deadline:${d.id}`, kind: 'deadline', date: d.dueDate, title: d.title, sub: `${d.kind}期限 · ${d.matterName || (matters.get(d.matterId) || {}).name || '未归属项目'}`, tone: d.status !== '待办' ? 'done' : d.urgency === 'overdue' ? 'overdue' : d.urgency === 'soon' ? 'soon' : 'upcoming', done: d.status !== '待办', urgency: d.urgency, daysLeft: d.daysLeft, ref: d, matterId: d.matterId });
      }
      for (const t of snap.tasks) {
        if (!parseYmd(t.due) || t.status === '已取消') continue;
        const m = matters.get(t.matterId);
        list.push({ key: `task:${t.id}`, kind: 'task', date: t.due, title: t.title, sub: `任务 · ${t.status}${t.assignee ? ` · ${t.assignee}` : ''}${m ? ` · ${m.name}` : ''}`, tone: t.status === '已完成' ? 'done' : 'open', done: t.status === '已完成', ref: t, matterId: t.matterId });
      }
      for (const e of snap.events) {
        if (!parseYmd(e.date) || !HEARING_EVENT_TYPES.includes(e.type)) continue;
        const m = matters.get(e.matterId);
        list.push({ key: `event:${e.id}`, kind: 'hearing', subtype: e.type, date: e.date, title: e.title, sub: `${e.type} · ${m ? m.name : '未归属项目'}`, tone: e.type === '开庭' ? 'hearing' : 'info', done: false, ref: e, matterId: e.matterId });
      }
      return list.sort((a, b) => a.date.localeCompare(b.date) || (a.kind === 'deadline' ? -1 : a.kind === 'hearing' ? 1 : 0));
    }
    /** 日历格子的样式类：期限逾期红、近期琥珀、任务蓝、开庭绿、已完成弱化。 */
    function entryChipClass(e) { return `lcw-cal-chip ${e.kind}${e.kind === 'deadline' && e.urgency === 'overdue' ? ' overdue' : ''}${e.kind === 'hearing' ? ' hearing' : ''}${e.done ? ' done' : ''}`; }
    function monthGrid(year, month) {
      const first = new Date(year, month, 1);
      const offset = (first.getDay() + 6) % 7;
      const start = new Date(year, month, 1 - offset);
      return Array.from({ length: 42 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
    }
    function copyText(text) {
      try { if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text); } catch { /* 使用降级 */ }
      const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); } finally { ta.remove(); }
      return Promise.resolve();
    }

    /* ───────────── 基础控件 ───────────── */
    function Tag({ tone = 'neutral', children, title }) { return h('span', { className: `lcw-tag lcw-tag-${tone}`, title }, children); }
    function Btn({ variant = 'ghost', size = 'md', icon, children, className = '', ...rest }) {
      return h('button', { type: 'button', className: `lcw-btn ${variant === 'primary' ? 'lcw-btn-primary' : variant === 'accent' ? 'lcw-btn-accent' : variant === 'outline' ? 'lcw-btn-outline' : variant === 'danger' ? 'lcw-btn-danger' : variant === 'danger-solid' ? 'lcw-btn-danger-solid' : ''} ${size === 'sm' ? 'lcw-btn-sm' : size === 'lg' ? 'lcw-btn-lg' : ''} ${className}`, ...rest }, icon ? h(Icon, { name: icon, size: size === 'sm' ? 13 : 15 }) : null, children);
    }
    function IconBtn({ icon, label, onClick, danger, disabled }) { return h('button', { type: 'button', className: `lcw-icon-btn ${danger ? 'lcw-danger' : ''}`, title: label, 'aria-label': label, onClick, disabled }, h(Icon, { name: icon, size: 15 })); }
    function CountPill({ n }) { return h('span', { className: 'lcw-count-pill' }, String(n)); }
    function Empty({ title, text, action }) { return h('div', { className: 'lcw-empty' }, h('strong', null, title), text ? h('span', null, text) : null, action ? h('div', { style: { marginTop: 10 } }, action) : null); }
    function PageHeader({ title, subtitle, actions }) { return h('header', { className: 'lcw-header' }, h('div', null, h('h1', null, title), subtitle ? h('div', { className: 'lcw-header-sub' }, subtitle) : null), actions ? h('div', { className: 'lcw-header-actions' }, actions) : null); }
    function Modal({ title, subtitle, onClose, children, footer, wide }) {
      useEscape(onClose);
      return h('div', { className: 'lcw-modal' }, h('div', { className: 'lcw-mask', onClick: onClose }), h('div', { className: `lcw-dialog ${wide ? 'wide' : ''}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': title, onClick: (e) => e.stopPropagation() },
        h('div', { className: 'lcw-dialog-head' }, h('div', null, h('h2', null, title), subtitle ? h('div', { className: 'lcw-dialog-sub' }, subtitle) : null), h('button', { type: 'button', className: 'lcw-icon-btn', onClick: onClose, 'aria-label': '关闭' }, h(Icon, { name: 'close', size: 16 }))),
        h('div', { className: 'lcw-dialog-body' }, children),
        footer ? h('div', { className: 'lcw-dialog-foot' }, footer) : h('div', { style: { height: 16 } })));
    }
    function Field({ label, required, hint, full, children }) { return h('div', { className: `lcw-field ${full ? 'full' : ''}` }, h('label', null, label, required ? h('em', null, '*') : null), children, hint ? h('div', { className: 'lcw-field-hint' }, hint) : null); }
    function Progress({ ratio, ok }) { return h('div', { className: `lcw-progress ${ok ? 'ok' : ''}`, role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round((ratio || 0) * 100) }, h('i', { style: { width: `${Math.round((ratio || 0) * 100)}%` } })); }

    /* ───────────── 表单定义 ───────────── */
    const F = {
      matterId: { path: 'matterId', label: '所属项目', type: 'matter', required: true },
      title: { path: 'title', label: '标题', required: true, placeholder: '简明填写' },
      detail: { path: 'detail', label: '说明', type: 'textarea', placeholder: '可选：事实、要点、下一步' },
    };
    const FORMS = {
      matter: { title: '项目', addLabel: '新建项目', fields: [
        { path: 'name', label: '项目名称', required: true, placeholder: '例如：某设备采购合同违约案', full: true },
        { path: 'type', label: '类型', type: 'select', options: MATTER_TYPES, default: '诉讼' },
        { path: 'cause', label: '案由 / 事项', placeholder: '例如：买卖合同纠纷' },
        { path: 'client', label: '委托人' }, { path: 'opposing', label: '对方当事人' },
        { path: 'court', label: '受理法院 / 仲裁机构' }, { path: 'caseNumber', label: '案号' },
        { path: 'amount', label: '标的额（元）', type: 'number', min: 0 }, { path: 'fee', label: '律师费（元）', type: 'number', min: 0 },
        { path: 'priority', label: '优先级', type: 'select', options: PRIORITIES, default: '中' }, { path: 'risk', label: '风险评估', type: 'select', options: PRIORITIES, default: '中' },
        { path: 'confidentiality', label: '密级', type: 'select', options: CONFIDENTIALITY, default: '内部', hint: '绝密项目严禁将内容送出本机。' },
        { path: 'openedAt', label: '立项日期', type: 'date', default: 'today', hint: '创建后不可修改；如需更正请联系管理员或新建项目。' },
        { path: 'dir', label: '案卷目录', placeholder: '本地绝对路径，用于资料扫描', full: true },
        { path: 'tags', label: '标签', type: 'csv', placeholder: '用逗号分隔', full: true },
        { path: 'requiredAreas', label: '需要的专业领域', type: 'areamulti', placeholder: '用于团队人选匹配推荐；不选则推荐时按案由/标签推断', hint: '从词表中选择该项目的必备领域；留空时系统仅在推荐中把推断结果标注为“推断”。', full: true },
        { path: 'summary', label: '案情 / 事项摘要', type: 'textarea', full: true },
        { path: 'nextAction', label: '下一步动作', placeholder: '可选：接下来要做什么', full: true },
      ] },
      event: { title: '进展记录', addLabel: '记录进展', fields: [F.matterId, F.title, { path: 'type', label: '类型', type: 'select', options: EVENT_TYPES, default: '其他' }, { path: 'date', label: '发生日期', type: 'date', default: 'today' }, { ...F.detail, full: true }] },
      task: { title: '任务', addLabel: '新增任务', fields: [F.matterId, { path: 'title', label: '任务', required: true, full: true, placeholder: '要完成的具体动作' }, { path: 'assignee', label: '负责人' }, { path: 'due', label: '截止日期', type: 'date' }, { path: 'priority', label: '优先级', type: 'select', options: PRIORITIES, default: '中' }, { path: 'detail', label: '说明', type: 'textarea', full: true, placeholder: '可选' }] },
      deadline: { title: '期限', addLabel: '新增期限', fields: [F.matterId, { path: 'title', label: '期限事项', required: true, full: true, placeholder: '例如：举证期限届满' }, { path: 'kind', label: '性质', type: 'select', options: DEADLINE_KINDS, default: '法定' }, { path: 'dueDate', label: '届满日', type: 'date', hint: '可直接填写；留空则按起算日 + 天数计算' }, { path: 'baseDate', label: '起算日', type: 'date', hint: '仅计算时使用' }, { path: 'days', label: '期间天数', type: 'number', integer: true, min: 0 }, { path: 'rule', label: '计算口径', type: 'select', options: DEADLINE_RULES, default: '自然日', hint: '工作日口径仅跳过周末，未接入法定节假日与调休。' }, { path: 'note', label: '备注 / 依据', type: 'textarea', full: true, placeholder: '起算依据、送达日期、是否为可变期间等' }] },
      doc: { title: '资料', addLabel: '登记资料', fields: [F.matterId, { path: 'title', label: '名称', required: true, full: true }, { path: 'category', label: '分类', type: 'select', options: DOC_CATEGORIES, default: '其他' }, { path: 'status', label: '状态', type: 'select', options: DOC_STATUSES, default: '草稿' }, { path: 'version', label: '版本', placeholder: '如 v1 / 定稿' }, { path: 'path', label: '本地路径', placeholder: '建议填写绝对路径（仅登记元数据，不改动文件）', hint: '相对路径只能登记与复制；只有绝对路径可在右侧预览/定位。' }, { path: 'pages', label: '页数', type: 'number', integer: true, min: 0 }, { path: 'tags', label: '标签', type: 'csv', placeholder: '逗号分隔' }, { path: 'summary', label: '内容摘要', type: 'textarea', full: true }, { section: '证据属性（仅证据类资料需要）' }, { path: 'evidence.no', label: '证据编号', placeholder: '如 证1' }, { path: 'evidence.source', label: '证据来源' }, { path: 'evidence.form', label: '证据形式', type: 'select', options: EVIDENCE_FORMS, default: '复印件' }, { path: 'evidence.pages', label: '证据页码', placeholder: '如 第12-18页' }, { path: 'evidence.admitted', label: '质证状态', type: 'select', options: EVIDENCE_ADMITTED, default: '未质证' }, { path: 'evidence.purpose', label: '证明目的', type: 'textarea', full: true, placeholder: '拟证明的事实' }, { path: 'evidence.objection', label: '对方质证意见', type: 'textarea', full: true, placeholder: '真实记载对方意见；尚未质证可留空' }] },
      party: { title: '当事人', addLabel: '添加当事人', fields: [F.matterId, { path: 'role', label: '诉讼/项目角色', type: 'select', options: PARTY_ROLES, default: '其他' }, { path: 'name', label: '名称 / 姓名', required: true }, { path: 'kind', label: '主体类型', type: 'select', options: PARTY_KINDS, default: '自然人' }, { path: 'idNumber', label: '证件号 / 统一社会信用代码', hint: '仅存本机；读取时自动脱敏' }, { path: 'contact', label: '联系方式' }, { path: 'address', label: '住所地 / 地址', full: true }, { path: 'note', label: '备注', type: 'textarea', full: true }] },
      note: { title: '笔记', addLabel: '新增笔记', fields: [F.matterId, { path: 'title', label: '标题', required: true, full: true }, { path: 'kind', label: '类型', type: 'select', options: NOTE_KINDS, default: '其他' }, { path: 'date', label: '日期', type: 'date', default: 'today' }, { path: 'content', label: '内容', type: 'textarea', full: true }] },
      research: { title: '检索依据', addLabel: '新增研究笔记', fields: [F.matterId, { path: 'question', label: '法律问题 / 检索命题', required: true, full: true, placeholder: '例如：约定违约金过高的调整标准' }, { path: 'method', label: '检索方法 / 来源', placeholder: '检索词、数据库、文章等' }, { path: 'confidence', label: '把握程度', type: 'select', options: CONFIDENCE, default: '中' }, { path: 'findings', label: '研究结论与理由', type: 'textarea', full: true, placeholder: '区分已核验依据与待核验推断' }, { path: 'sources', label: '参考来源（每行一个链接或出处）', type: 'lines', full: true }], hint: '手工新增的条目为“待核验”。若修改了已核验条目的命题、结论、方法、来源或把握程度，条目将自动退回“待核验”（已保存的法条原文与核验时间作为历史记录保留）。新的法条原文请由 Agent 调用 lawbench_verify.lookup 查询入库。' },
      time: { title: '工时', addLabel: '登记工时', fields: [F.matterId, { path: 'date', label: '日期', type: 'date', default: 'today' }, { path: 'minutes', label: '时长（分钟）', type: 'number', required: true, integer: true, min: 1, placeholder: '如 90' }, { path: 'activity', label: '工作类型', type: 'select', options: TIME_ACTIVITIES, default: '其他' }, { path: 'billable', label: '可计费', type: 'checkbox', default: true }, { path: 'description', label: '工作说明', type: 'textarea', full: true }] },
      link: { title: '外部链接', addLabel: '添加链接', fields: [F.matterId, { path: 'kind', label: '类型', type: 'select', options: LINK_KINDS, default: '其他' }, { path: 'title', label: '标题', required: true }, { path: 'url', label: '链接地址', required: true, placeholder: 'https://…', full: true }, { path: 'note', label: '备注', type: 'textarea', full: true }] },
      member: { title: '人员档案', addLabel: '创建人员档案', fields: [
        { path: 'name', label: '姓名', required: true, placeholder: '真实姓名', full: false },
        { path: 'role', label: '职级 / 身份', type: 'select', options: MEMBER_ROLES, default: '执业律师' },
        { path: 'title', label: '头衔 / 职务', placeholder: '例如：争议解决组授薪合伙人' },
        { path: 'department', label: '部门 / 团队', placeholder: '例如：争议解决组' },
        { path: 'status', label: '在册状态', type: 'select', options: MEMBER_STATUSES, default: '在职', hint: '休假暂不计入可分配；转为「已离职」前必须先结束或移交在任分工。' },
        { path: 'employeeNo', label: '员工编号' },
        { path: 'practiceYears', label: '执业/从业年限（年）', type: 'number', min: 0, max: 80 }, { path: 'capacityPct', label: '案件产能（%，0–100）', type: 'number', integer: true, min: 0, max: 100, default: 100, hint: '可投入案件工作的时间占全职的百分比；合伙人可设低于 100。' },
        { path: 'joinedAt', label: '入职/加入日期', type: 'date' },
        { path: 'supervisorId', label: '指导律师 / 汇报对象', type: 'member' },
        { path: 'office', label: '办公室 / 城市' }, { path: 'contact', label: '联系电话' }, { path: 'email', label: '电子邮件' },
        { path: 'languages', label: '工作语言', type: 'csv', placeholder: '逗号分隔，如 普通话，英语' }, { path: 'certificates', label: '资格 / 证书', type: 'csv', placeholder: '如 法律职业资格A证，注册会计师' },
        { path: 'tags', label: '标签', type: 'csv', placeholder: '逗号分隔，用于检索' },
        { path: 'strengths', label: '优势', type: 'textarea', placeholder: '有依据的长处，如庭审表达、证据组织', full: true },
        { path: 'development', label: '待提升 / 培养方向', type: 'textarea', placeholder: '需要历练的领域与带教建议', full: true },
        { path: 'preferences', label: '工作偏好与发展意愿', type: 'textarea', placeholder: '希望参与的案件类型、培养意向等', full: true },
        { path: 'notes', label: '备注', type: 'textarea', full: true },
      ], hint: '能力画像是工作台中的结构化档案，不是对律师能力的自动结论。等级须有依据（履历、可核对的项目记录、培训或证书），并在“依据说明”写明；没有依据可留空。' },
      assignment: { title: '办案分工', addLabel: '分配人员', fields: [
        { path: 'matterId', label: '项目', type: 'matter', required: true },
        { path: 'memberId', label: '成员', type: 'member', required: true },
        { path: 'role', label: '分工角色', type: 'select', options: ASSIGNMENT_ROLES, default: '主办律师' },
        { path: 'allocationPct', label: '计划投入（%，1–100）', type: 'number', integer: true, min: 1, max: 100, default: 20 },
        { path: 'status', label: '状态', type: 'select', options: ASSIGNMENT_STATUSES, default: '在任' },
        { path: 'note', label: '备注（分工依据、期限）', type: 'textarea', full: true, placeholder: '例如：合伙人会议决定；侧重证据组织' },
      ] },
    };
    function getPath(obj, path) { return path.split('.').reduce((cur, key) => (cur == null ? undefined : cur[key]), obj); }
    function setPath(target, path, value) { const keys = path.split('.'); let cur = target; for (let i = 0; i < keys.length - 1; i++) { if (cur[keys[i]] == null || typeof cur[keys[i]] !== 'object') cur[keys[i]] = {}; cur = cur[keys[i]]; } cur[keys[keys.length - 1]] = value; return target; }
    function formInitial(def, record) {
      const out = {};
      for (const f of def.fields) {
        if (f.section) continue;
        let v = record ? getPath(record, f.path) : undefined;
        if (f.type === 'csv' || f.type === 'areamulti') v = Array.isArray(v) ? v.join('，') : '';
        else if (f.type === 'lines') v = Array.isArray(v) ? v.join('\n') : '';
        else if (v === undefined || v === null) v = f.default === 'today' ? todayStr() : f.default !== undefined ? f.default : '';
        out[f.path] = v;
      }
      return out;
    }
    /** 把能力画像编辑行整理为提交给后端的规范结构：跳过未选择领域的空行；年数留空按 0；等级为 1–5。 */
    function normalizeCapabilityRows(rows, requireAtLeastOne) {
      const out = [];
      for (const [index, row] of (rows || []).entries()) {
        if (!row || !row.area) continue;
        const level = Number(row.level);
        if (!Number.isInteger(level) || level < 1 || level > 5) throw new Error(`能力画像第 ${index + 1} 行：熟练度应为 1–5。`);
        const years = row.years === '' || row.years === undefined || row.years === null ? 0 : Number(row.years);
        if (!Number.isFinite(years) || years < 0) throw new Error(`能力画像第 ${index + 1} 行：年限应为不小于 0 的数字。`);
        if (!PRACTICE_AREAS.includes(row.area)) throw new Error(`能力画像第 ${index + 1} 行：未知专业领域「${row.area}」。`);
        out.push({ area: row.area, level, years, note: String(row.note || '').trim() });
      }
      if (requireAtLeastOne && out.length === 0) throw new Error('请至少为一个专业领域填写能力等级（或删除全部空行后保存为数值为空的档案）。');
      return out;
    }
    function buildPayload(def, values) {
      const payload = {};
      for (const f of def.fields) {
        if (f.section) continue;
        let v = values[f.path];
        if (f.type === 'number') {
          if (v === '' || v === undefined || v === null) {
            if (f.required) throw new Error(`${f.label} 不能为空。`);
            // 可选数字被清空时显式写回 0（后端据此把金额/页数/天数清零），而不是省略字段导致旧值残留。
            v = 0;
          } else {
            v = Number(v);
            if (!Number.isFinite(v)) throw new Error(`${f.label} 应为数字。`);
            if (f.integer && !Number.isInteger(v)) throw new Error(`${f.label} 应为整数。`);
            if (f.min !== undefined && v < f.min) throw new Error(`${f.label} 不能小于 ${f.min}。`);
          }
        }
        else if (f.type === 'checkbox') v = Boolean(v);
        else if (f.type === 'csv' || f.type === 'areamulti') v = String(v ?? '').split(/[,，、]/).map((s) => s.trim()).filter(Boolean);
        else if (f.type === 'member') v = String(v ?? '');
        else if (f.type === 'lines') v = String(v ?? '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
        setPath(payload, f.path, v);
      }
      return payload;
    }

    function RecordForm({ kind, initial, matters, members = [], fixedMatterId, onClose, act, onSaved, busy, onSavedRecord }) {
      const def = FORMS[kind];
      const editing = Boolean(initial && initial.id);
      const firstMatter = fixedMatterId || (initial && initial.matterId) || (matters.find((m) => m.active) || matters[0] || {}).id || '';
      const [values, setValues] = useState(() => {
        const base = formInitial(def, initial);
        if (def.fields.some((f) => f.type === 'matter') && !base.matterId) base.matterId = firstMatter;
        if (kind === 'member') {
          base.__capabilities = Array.isArray(initial && initial.capabilities) && initial.capabilities.length > 0
            ? initial.capabilities.map((c) => ({ area: c.area, level: c.level, years: c.years ?? '', note: c.note ?? '' }))
            : [{ area: '民商事诉讼', level: 3, years: '', note: '' }];
        }
        return base;
      });
      const change = (path, v) => setValues((prev) => ({ ...prev, [path]: v }));
      const capRows = values.__capabilities || [];
      const setCaps = (updater) => setValues((prev) => ({ ...prev, __capabilities: updater(prev.__capabilities || []) }));
      const changeCap = (index, key, value) => setCaps((rows) => rows.map((row, i) => (i === index ? { ...row, [key]: value } : row)));
      const addCap = () => setCaps((rows) => [...rows, { area: PRACTICE_AREAS[0], level: 3, years: '', note: '' }]);
      const removeCap = (index) => setCaps((rows) => rows.filter((_, i) => i !== index));
      const submit = async (event) => {
        event.preventDefault();
        let payload;
        try {
          payload = buildPayload(def, values);
          if (kind === 'member') {
            payload.capabilities = normalizeCapabilityRows(values.__capabilities, false);
            if (payload.joinedAt === '') delete payload.joinedAt;
            if (payload.supervisorId === '') payload.supervisorId = '';
          }
        } catch (error) { await act(async () => { throw error; }); return; }
        let result;
        if (kind === 'matter') {
          if (editing) {
            const patch = { ...payload }; delete patch.openedAt;
            if (!payload.name) { await act(async () => { throw new Error('项目名称不能为空。'); }); return; }
            result = await act(() => window.__lcwApi.execute('matter.update', { id: initial.id, patch }), '项目信息已更新');
          } else result = await act(() => window.__lcwApi.execute('matter.create', payload), (r) => `项目「${r.record.name}」已创建（${r.record.code}）`);
        } else if (editing) {
          result = await act(() => window.__lcwApi.execute(`${kind}.update`, { id: initial.id, patch: payload }), `${def.title}已更新`);
        } else {
          result = await act(() => window.__lcwApi.execute(`${kind}.add`, payload), `${def.title}已添加`);
        }
        if (result) { const saved = result.record || result; onSaved && onSaved(saved); onClose(); if (onSavedRecord) onSavedRecord(saved); }
      };
      const matterOptions = matters.map((m) => ({ value: m.id, label: `${m.code} · ${m.name}${m.status === '归档' ? '（已归档）' : ''}` }));
      const memberSelectOptions = members.filter((m) => !(initial && m.id === initial.id)).map((m) => ({ value: m.id, label: `${m.name} · ${m.role}${m.status === '已离职' ? '（已离职）' : m.status === '休假' ? '（休假）' : ''}` }));
      const subtitle = kind === 'matter' ? '项目编号与立项时间由工作台自动生成；信息可随时补充。' : kind === 'member' ? '人员档案与能力画像是团队级数据，不属于某个项目；保存后立即可用于负荷统计与推荐。' : kind === 'assignment' ? '分工决定成员负荷；由拥有分配权的用户或经其批准后生效。' : '记录将保存在所选项目下，并进入工作台与跨对话上下文。';
      return h(Modal, { title: `${editing ? '编辑' : '新增'}${def.title}`, subtitle, onClose, wide: kind === 'matter' || kind === 'doc' || kind === 'member', footer: [h(Btn, { key: 'cancel', variant: 'ghost', onClick: onClose }, '取消'), h(Btn, { key: 'save', variant: 'primary', icon: 'check', type: 'submit', form: 'lcw-record-form', disabled: busy }, editing ? '保存修改' : def.addLabel)] },
        h('form', { id: 'lcw-record-form', className: 'lcw-form-grid', onSubmit: submit },
          ...def.fields.map((f, i) => {
            if (f.section) return h('div', { key: `s${i}`, className: 'lcw-form-section' }, f.section);
            if (f.type === 'matter') return h(Field, { key: f.path, label: f.label, required: f.required, full: true }, h('select', { className: 'lcw-select', value: values[f.path] || '', onChange: (e) => change(f.path, e.target.value), required: f.required }, matterOptions.length === 0 ? h('option', { value: '' }, '请先创建项目') : null, ...matterOptions.map((o) => h('option', { key: o.value, value: o.value }, o.label))));
            if (f.type === 'member') return h(Field, { key: f.path, label: f.label, hint: f.hint, full: true }, h('select', { className: 'lcw-select', value: values[f.path] || '', onChange: (e) => change(f.path, e.target.value) }, h('option', { value: '' }, '（无）'), ...memberSelectOptions.map((o) => h('option', { key: o.value, value: o.value }, o.label))));
            if (f.type === 'areamulti') {
              const selected = String(values[f.path] ?? '').split(/[,，、]/).map((s) => s.trim()).filter(Boolean);
              const toggleArea = (area) => change(f.path, (selected.includes(area) ? selected.filter((x) => x !== area) : [...selected, area]).join('，'));
              const control = h(React.Fragment, null, h('div', { className: 'lcw-tags', role: 'group', 'aria-label': f.label, style: { gap: 5 } }, ...PRACTICE_AREAS.map((area) => h('button', { key: area, type: 'button', className: 'lcw-pill', 'aria-pressed': selected.includes(area), style: { height: 25, padding: '0 9px', fontSize: 12, boxShadow: selected.includes(area) ? 'inset 0 0 0 1px color-mix(in srgb,var(--lcw-accent) 45%,transparent)' : 'inset 0 0 0 .5px var(--dsw-alias-border-l3)' }, onClick: () => toggleArea(area) }, area, selected.includes(area) ? ' ✓' : ''))));
              return h(Field, { key: f.path, label: f.label, hint: f.hint, full: f.full }, control);
            }
            let control;
            if (f.type === 'textarea') control = h('textarea', { className: 'lcw-textarea', value: values[f.path] ?? '', placeholder: f.placeholder || '', onChange: (e) => change(f.path, e.target.value), rows: kind === 'doc' && f.path === 'evidence.purpose' ? 2 : 3 });
            else if (f.type === 'select') control = h('select', { className: 'lcw-select', value: values[f.path] ?? '', onChange: (e) => change(f.path, e.target.value) }, ...f.options.map((o) => h('option', { key: o, value: o }, o)));
            else if (f.type === 'checkbox') control = h('label', { className: 'lcw-check', style: { height: 34 } }, h('input', { type: 'checkbox', checked: Boolean(values[f.path]), onChange: (e) => change(f.path, e.target.checked) }), '计入可计费工时');
            else if (f.type === 'lines') control = h('textarea', { className: 'lcw-textarea', value: values[f.path] ?? '', placeholder: 'https://…（每行一条）', onChange: (e) => change(f.path, e.target.value), rows: 3 });
            else {
              const locked = editing && f.path === 'openedAt';
              control = h('input', { className: 'lcw-input', type: f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : 'text', value: values[f.path] ?? '', placeholder: f.placeholder || '', required: Boolean(f.required), disabled: locked, readOnly: locked, title: locked ? '立项日期创建后不可修改' : undefined, onChange: (e) => change(f.path, e.target.value), ...(f.type === 'number' ? { step: f.integer ? '1' : 'any', ...(f.min !== undefined ? { min: f.min } : {}) } : {}) });
            }
            return h(Field, { key: f.path, label: f.label, required: f.required, hint: f.hint, full: f.full }, control);
          }),
          kind === 'member' ? h('div', { className: 'lcw-cap-editor', role: 'group', 'aria-label': '能力画像' },
            h('div', { className: 'lcw-form-section', style: { paddingTop: 2 } }, '能力画像（专业领域 × 熟练度 × 依据）'),
            capRows.length === 0 ? h('div', { className: 'lcw-fine' }, '尚未填写任何领域。可点击“添加领域”建立画像；没有依据的领域宁可不填。') : null,
            ...capRows.map((row, index) => h('div', { key: index, className: 'lcw-cap-row' },
              h('select', { className: 'lcw-select', 'aria-label': `第 ${index + 1} 行专业领域`, value: row.area || '', onChange: (e) => changeCap(index, 'area', e.target.value) }, h('option', { value: '' }, '（不填写）'), ...PRACTICE_AREAS.map((a) => h('option', { key: a, value: a }, a))),
              h('select', { className: 'lcw-select', 'aria-label': `第 ${index + 1} 行熟练度`, value: row.level || 3, onChange: (e) => changeCap(index, 'level', Number(e.target.value)) }, ...[1, 2, 3, 4, 5].map((n) => h('option', { key: n, value: n }, `${n} · ${CAPABILITY_LABELS[n]}`))),
              h('input', { className: 'lcw-input', type: 'number', min: 0, step: 0.5, placeholder: '年数', 'aria-label': `第 ${index + 1} 行本年数`, value: row.years ?? '', onChange: (e) => changeCap(index, 'years', e.target.value) }),
              h('input', { className: 'lcw-input lcw-cap-note-input', type: 'text', placeholder: '依据说明：办过的案件、培训、证书等', 'aria-label': `第 ${index + 1} 行依据说明`, value: row.note ?? '', onChange: (e) => changeCap(index, 'note', e.target.value) }),
              h(IconBtn, { icon: 'trash', label: `删除第 ${index + 1} 行领域`, danger: true, disabled: busy, onClick: () => removeCap(index) }))),
            h('div', null, h(Btn, { variant: 'outline', size: 'sm', icon: 'plus', type: 'button', onClick: addCap }, '添加领域')),
            h('div', { className: 'lcw-fine', style: { lineHeight: '18px' } }, '等级：1 了解 · 2 可协助 · 3 能独立 · 4 熟练 · 5 专家。同一领域重复填写时以较高等级为准。画像影响推荐评分，但不构成对律师能力的定论或绩效评价。')) : null,
          def.hint && kind !== 'member' ? h('div', { className: 'lcw-fine', style: { gridColumn: '1/-1', lineHeight: '18px' } }, def.hint) : null,
          kind === 'deadline' ? h('div', { className: 'lcw-fine', style: { gridColumn: '1/-1' } }, '若填写了届满日，以届满日为准、不自动覆盖；留空时由工作台按起算日与天数计算（工作日口径未接入法定节假日）。计算结果与人工录入均需律师核验，界面不显示为“已核验”。') : null));
    }

    /* ───────────── 总览 ───────────── */
    function Stat({ label, value, note, tone, icon }) {
      return h('div', { className: `lcw-stat ${tone ? `lcw-stat-${tone}` : ''}` }, h('div', { className: 'lcw-stat-label' }, label), h('div', { className: 'lcw-stat-value' }, String(value)), h('div', { className: 'lcw-stat-note' }, note || '\u00a0'), icon ? h('div', { className: 'lcw-stat-ico' }, h(Icon, { name: icon, size: 18 })) : null);
    }
    function DeadlineRow({ d, onOpen, onComplete, showMatter = true, busy }) {
      const tone = urgencyTag(d);
      const dt = parseDate(d.dueDate); const day = dt ? pad(dt.getDate()) : '--'; const mon = dt ? `${dt.getMonth() + 1}月` : '';
      const cls = d.status !== '待办' ? '' : d.urgency === 'overdue' ? 'urgent' : d.urgency === 'soon' ? 'soon' : '';
      return h('div', { className: 'lcw-deadline' },
        h('div', { className: `lcw-datebox ${cls}` }, h('b', null, day), h('span', null, mon)),
        h('div', { className: 'lcw-row-main' }, h('button', { type: 'button', className: 'lcw-linkbtn lcw-row-title', onClick: () => onOpen && onOpen(d.matterId, 'deadlines'), style: { color: 'var(--dsw-alias-label-primary)', fontWeight: 500 } }, d.title),
          h('div', { className: 'lcw-row-sub' }, h(Tag, { tone: tone.tone }, tone.text), h('span', null, `${d.kind}期限`), d.verified ? h(Tag, { tone: 'success' }, '已核验') : h(Tag, { tone: 'outline' }, '待核验'), showMatter && d.matterName ? h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 210 } }, d.matterName) : null)),
        h('div', { className: 'lcw-row-actions' }, onComplete && d.status === '待办' ? h(IconBtn, { icon: 'check', label: '标记完成', disabled: busy, onClick: () => onComplete(d) }) : null, h(IconBtn, { icon: 'right', label: '查看项目期限', onClick: () => onOpen && onOpen(d.matterId, 'deadlines') })));
    }
    function ProposalCard({ p, act, busy, matters }) {
      const action = p.payload && p.payload.action ? p.payload.action : '';
      const args = p.payload && p.payload.args ? p.payload.args : {};
      const desc = action === 'matter.delete' ? '删除项目及其全部关联记录' : action === 'matter.setStatus' ? `将状态改为「${args.status}」` : action === 'deadline.update' ? `将期限标记为「${args.patch && args.patch.status}」` : action || '自定义动作';
      // 删除项目不可恢复：批准时必须输入项目名称确认（后端 decideProposal 同样强制校验，不能靠改前端绕过）。
      const isProjectDelete = action === 'matter.delete';
      const target = isProjectDelete ? matters.find((m) => m.id === (args.id || p.matterId)) : null;
      const [typed, setTyped] = useState('');
      const canDelete = isProjectDelete && target && typed === target.name && !busy;
      const rejectBtn = h(Btn, { variant: 'danger', size: 'sm', icon: 'close', disabled: busy, onClick: () => act(() => window.__lcwApi.execute('proposal.reject', { id: p.id }), '已驳回该事项') }, '驳回');
      const approveBtn = h(Btn, isProjectDelete ? { variant: 'danger-solid', size: 'sm', icon: 'trash', disabled: !canDelete, onClick: () => act(() => window.__lcwApi.execute('proposal.approve', { id: p.id, confirmName: typed }), '项目及相关记录已删除') } : { variant: 'primary', size: 'sm', icon: 'check', disabled: busy, onClick: () => act(() => window.__lcwApi.execute('proposal.approve', { id: p.id }), '已批准并执行') }, isProjectDelete ? '批准并永久删除' : '批准并执行');
      return h('div', { className: 'lcw-card', style: { padding: '13px 15px', borderColor: isProjectDelete ? 'color-mix(in srgb,var(--lcw-danger) 40%,var(--dsw-alias-border-l2))' : 'color-mix(in srgb,var(--lcw-warn) 35%,var(--dsw-alias-border-l2))' } },
        h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 5 } }, h(Tag, { tone: isProjectDelete ? 'danger' : 'warning' }, `${p.status === '待确认' ? '待确认' : p.status} · ${p.kind}`), h(Tag, { tone: 'outline' }, action), h('span', { className: 'lcw-fine', style: { marginLeft: 'auto' } }, relTime(p.createdAt))),
        h('div', { style: { fontSize: 13, lineHeight: '21px' } }, p.reason || desc),
        p.matterId ? h('div', { className: 'lcw-fine', style: { marginTop: 3 } }, `关联项目：${(matters.find((m) => m.id === p.matterId) || {}).name || p.matterId} · 提出者：${p.createdBy === 'agent' ? 'Agent' : '用户'}`) : null,
        isProjectDelete ? h('div', { style: { marginTop: 9, display: 'flex', flexDirection: 'column', gap: 6 } },
          h('div', { className: 'lcw-banner lcw-banner-danger', style: { marginBottom: 0 } }, h(Icon, { name: 'alert', size: 16 }), h('div', { className: 'lcw-banner-body' }, target ? h(React.Fragment, null, h('strong', null, `这是不可恢复的删除：「${target.name}」`), ' 及其全部进展、任务、期限、资料登记、当事人、依据、笔记、工时与会话绑定都将被移除。本地原文件与 DSH 对话记录不受影响。') : '找不到要删除的项目（可能已被删除）。')),
          target ? h('input', { className: 'lcw-input', value: typed, placeholder: `请输入项目名称「${target.name}」以启用批准按钮`, 'aria-label': '输入项目名称确认删除', disabled: busy, onChange: (e) => setTyped(e.target.value) }) : null) : null,
        h('div', { style: { display: 'flex', gap: 6, marginTop: 9, alignItems: 'center', flexWrap: 'wrap' } }, rejectBtn, approveBtn, isProjectDelete ? h('span', { className: 'lcw-fine' }, '需逐字输入项目名称后方可批准') : null));
    }
    function Overview({ snap, openMatter, setTab, openModal, act, busy, openSettings }) {
      const pending = snap.deadlines.filter((d) => d.status === '待办');
      const urgent = pending.filter((d) => d.urgency !== 'upcoming');
      const active = snap.matters.filter((m) => m.active);
      const openTasks = snap.tasks.filter((t) => TASK_OPEN.includes(t.status));
      const pendingProposals = snap.proposals.filter((p) => p.status === '待确认');
      const upcoming = pending.filter((d) => d.urgency === 'upcoming').slice(0, 5);
      const dueTasks = [...openTasks].filter((t) => t.due).sort((a, b) => a.due.localeCompare(b.due)).slice(0, 5);
      // 只列出进行中（立项/在办/暂停）的项目；已结案、已归档的项目到“项目”页查看，避免“在办项目”下混入已结案项目。
      const activeMatters = active.slice().sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))).slice(0, 6);
      const net = snap.settings.network;
      return h('div', null,
        h(PageHeader, { title: '工作台总览', subtitle: `今天是 ${snap.today}。所有项目、期限、资料与依据跨对话保存在本机工作台；从这里可以直接进入项目、处理待确认事项或打开律师助手工作模式。`, actions: [h(Btn, { variant: 'outline', icon: 'shield', onClick: openSettings }, '工作策略'), h(Btn, { variant: 'primary', icon: 'plus', onClick: () => openModal({ type: 'record', kind: 'matter' }) }, '新建项目')] }),
        pendingProposals.length > 0 ? h('div', { style: { marginBottom: 16 } }, h('div', { className: 'lcw-banner lcw-banner-warn' }, h(Icon, { name: 'shield', size: 17 }), h('div', { className: 'lcw-banner-body' }, h('strong', null, `有 ${pendingProposals.length} 项 Agent 提请的处分性动作等待你确认。`), ' 在批准之前不会生效；删除类操作不可恢复，请逐项核对。'))) : null,
        h('div', { className: 'lcw-stats' },
          h(Stat, { label: '在办项目', value: active.length, note: `全部 ${snap.matters.length} 个项目`, icon: 'folder', tone: 'accent' }),
          h(Stat, { label: '待办任务', value: openTasks.length, note: `已完成 ${snap.tasks.filter((t) => t.status === '已完成').length} 项`, icon: 'check' }),
          h(Stat, { label: '紧急期限', value: urgent.length, note: `逾期或 3 日内 · 待办共 ${pending.length} 项`, icon: 'clock', tone: urgent.length ? (urgent.some((d) => d.urgency === 'overdue') ? 'danger' : 'warn') : undefined }),
          h(Stat, { label: '已登记资料', value: snap.docs.length, note: `待核验研究 ${snap.research.filter((r) => r.status === '待核验').length} 条`, icon: 'file' })),
        h('div', { className: 'lcw-grid-2' },
          h('div', { className: 'lcw-stack' },
            h('section', { className: 'lcw-card' }, h('div', { className: 'lcw-card-head' }, h('div', null, h('h2', { className: 'lcw-card-title' }, h(Icon, { name: 'folder', size: 16 }), '进行中的项目', active.length ? h(CountPill, { n: active.length }) : null), h('div', { className: 'lcw-card-desc' }, '含立项、在办与暂停的项目；已结案/归档的请到「项目」查看')), h('button', { type: 'button', className: 'lcw-linkbtn', style: { fontSize: 12 }, onClick: () => setTab('matters') }, '查看全部 →')),
              activeMatters.length === 0 ? h('div', { className: 'lcw-empty-hero', style: { padding: '26px 16px' } }, h('div', { className: 'lcw-empty-art' }, h(Icon, { name: 'scale', size: 32 })), h('h3', null, snap.matters.length === 0 ? '工作台还是空的' : '暂无进行中的项目'), h('p', null, snap.matters.length === 0 ? '新建第一个案件/项目后，可以在左侧「律师工作台」里管理进展、期限、任务和资料，也可以在任意会话中让 Agent 通过 lawbench_* 工具读写。' : '已有项目处于结案或归档状态，可在「项目」页查看历史；也可以新建下一个项目。'), h(Btn, { variant: 'primary', icon: 'plus', onClick: () => openModal({ type: 'record', kind: 'matter' }) }, '新建项目')) :
                h('div', { style: { display: 'flex', flexDirection: 'column', gap: 9 } }, ...activeMatters.map((m) => h('button', { key: m.id, type: 'button', className: 'lcw-matter-card', onClick: () => openMatter(m.id) }, h('div', { className: 'lcw-matter-glyph' }, h(Icon, { name: m.type === '常年法顾' ? 'shield' : m.type === '非诉专项' ? 'file' : 'scale', size: 19 })), h('div', { className: 'lcw-matter-info' }, h('div', { className: 'lcw-matter-name' }, m.name, h(Tag, { tone: statusTone(m.status) }, m.status), m.confidentiality === '绝密' ? h(Tag, { tone: 'danger' }, '绝密') : null), h('div', { className: 'lcw-matter-meta' }, `${m.code} · ${m.type}${m.cause ? ` · ${m.cause}` : ''}${m.client ? ` · 委托人 ${m.client}` : ''}`), h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, marginTop: 6 } }, h('div', { style: { flex: 1 } }, h(Progress, { ratio: m.progress.ratio, ok: m.progress.total > 0 && m.progress.done === m.progress.total })), h('span', { className: 'lcw-fine', style: { flex: 'none' } }, `${m.stage} · 任务 ${m.progress.done}/${m.progress.total}`)), m.nextActionResolved ? h('div', { className: 'lcw-fine', style: { marginTop: 5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, `下一步：${m.nextActionResolved}`) : null), m.counts.overdue > 0 ? h(Tag, { tone: 'danger' }, `逾期 ${m.counts.overdue}`) : m.counts.soon > 0 ? h(Tag, { tone: 'warning' }, `临期 ${m.counts.soon}`) : null))))) ,
            pendingProposals.length > 0 ? h('section', { className: 'lcw-card' }, h('div', { className: 'lcw-card-head' }, h('div', null, h('h2', { className: 'lcw-card-title' }, h(Icon, { name: 'shield', size: 16 }), '待你确认的事项', h(CountPill, { n: pendingProposals.length })), h('div', { className: 'lcw-card-desc' }, 'Agent 只能提出建议；批准、驳回与执行由律师完成')), null), h('div', { style: { display: 'flex', flexDirection: 'column', gap: 10 } }, ...pendingProposals.map((p) => h(ProposalCard, { key: p.id, p, act, busy, matters: snap.matters })))) : null),
          h('div', { className: 'lcw-stack' },
            h('section', { className: 'lcw-card' }, h('div', { className: 'lcw-card-head' }, h('div', null, h('h2', { className: 'lcw-card-title' }, h(Icon, { name: 'clock', size: 16 }), '紧急期限', urgent.length ? h(CountPill, { n: urgent.length }) : null), h('div', { className: 'lcw-card-desc' }, '逾期与 3 日内届满的待办期限')), h('button', { type: 'button', className: 'lcw-linkbtn', style: { fontSize: 12 }, onClick: () => setTab('schedule') }, '全部期限 →')),
              urgent.length === 0 ? h('div', { className: 'lcw-empty' }, h('strong', null, '暂无紧急期限'), pending.length ? `其余 ${pending.length} 项待办期限均在 3 日之后。` : '登记期限后，这里会按紧急程度提醒。') : h('div', null, ...urgent.map((d) => h(DeadlineRow, { key: d.id, d, busy, onComplete: (x) => act(() => window.__lcwApi.execute('deadline.complete', { id: x.id }), `期限「${x.title}」已标记完成`), onOpen: (mid, tab) => openMatter(mid, tab) })))),
            h('section', { className: 'lcw-card' }, h('div', { className: 'lcw-card-head' }, h('div', null, h('h2', { className: 'lcw-card-title' }, h(Icon, { name: 'clock', size: 16 }), '即将到来的期限')), h('button', { type: 'button', className: 'lcw-linkbtn', style: { fontSize: 12 }, onClick: () => setTab('schedule') }, '管理 →')),
              upcoming.length === 0 ? h('div', { className: 'lcw-fine', style: { padding: '4px 0 2px' } }, '暂无更多待办期限。') : h('div', null, ...upcoming.map((d) => h(DeadlineRow, { key: d.id, d, onOpen: (mid, tab) => openMatter(mid, tab) }))) ),
            h('section', { className: 'lcw-card' }, h('div', { className: 'lcw-card-head' }, h('div', null, h('h2', { className: 'lcw-card-title' }, h(Icon, { name: 'check', size: 16 }), '待办任务', openTasks.length ? h(CountPill, { n: openTasks.length }) : null)), h('button', { type: 'button', className: 'lcw-linkbtn', style: { fontSize: 12 }, onClick: () => setTab('schedule') }, '任务清单 →')),
              dueTasks.length === 0 ? h('div', { className: 'lcw-fine', style: { padding: '4px 0 2px' } }, openTasks.length ? '待办任务未设置截止日期。' : '暂无待办任务。') : h('div', { className: 'lcw-list' }, ...dueTasks.map((t) => h('div', { key: t.id, className: 'lcw-row', style: { padding: '9px 2px' } }, h('span', { style: { color: t.priority === '高' ? 'var(--lcw-danger)' : 'var(--dsw-alias-label-tertiary)', display: 'flex' } }, h(Icon, { name: 'check', size: 14 })), h('div', { className: 'lcw-row-main' }, h('div', { className: 'lcw-row-title', style: { fontWeight: 400 } }, t.title), h('div', { className: 'lcw-row-sub' }, h(Tag, { tone: statusTone(t.status) }, t.status), t.due ? h('span', null, `截止 ${t.due}`) : null, t.assignee ? h('span', null, t.assignee) : null)), h(Tag, { tone: priorityTone(t.priority) }, `${t.priority}优先`))))),
            h('section', { className: 'lcw-card', style: { background: 'var(--dsw-alias-bg-layer-1)' } }, h('div', { className: 'lcw-card-head', style: { marginBottom: 8 } }, h('h2', { className: 'lcw-card-title' }, h(Icon, { name: 'shield', size: 16 }), '律师助手工作策略'), h('button', { type: 'button', className: 'lcw-linkbtn', style: { fontSize: 12 }, onClick: openSettings }, '调整 →')),
              h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 8 } }, h(Tag, { tone: net === '禁止' ? 'success' : net === '允许' ? 'danger' : 'warning' }, `网络外发：${net}`), h(Tag, { tone: 'info' }, '处分性动作：须律师确认'), snap.runtime.cnLawAvailable ? h(Tag, { tone: 'outline' }, `cn-law-skills 已连接`) : h(Tag, { tone: 'danger' }, 'cn-law-skills 未检测到')),
              h('div', { className: 'lcw-fine' }, net === '禁止' ? '律师助手模式下，联网工具、在线 MCP 与 shell 联网命令会被拒绝；法条核验与期间计算仍可离线使用。' : net === '每次询问' ? '律师助手模式下，每次调用联网工具或联网命令都会弹出 DSH 审批，由律师逐次决定。' : '当前允许律师助手联网；绝密项目与下载即执行仍受限制。请确认符合保密义务。'),
              h('div', { style: { display: 'flex', gap: 8, marginTop: 11 } }, h(Btn, { variant: 'accent', size: 'sm', icon: 'sparkles', onClick: () => window.__lcwApi.startLawyerSession(null) }, '新建律师助手会话'), h(Btn, { variant: 'outline', size: 'sm', icon: 'book', onClick: () => setTab('skills') }, '浏览技能库')))));
    }

    /* ───────────── 项目 ───────────── */
    function MattersView({ snap, selectedId, openMatter, openModal, act, busy }) {
      const [query, setQuery] = useState('');
      // 默认“进行中”包含全部未归档状态（立项/在办/暂停）：新建项目默认为“立项”，若只筛“在办”会让刚建的项目立刻“消失”。
      const [filter, setFilter] = useState('active');
      const counts = { active: snap.matters.filter((m) => ACTIVE.includes(m.status)).length, all: snap.matters.length }; for (const s of MATTER_STATUSES) counts[s] = snap.matters.filter((m) => m.status === s).length;
      const matchesFilter = (m) => filter === 'active' ? ACTIVE.includes(m.status) : filter === 'all' ? true : m.status === filter;
      const list = snap.matters.filter((m) => matchesFilter(m) && (!query || [m.name, m.code, m.client, m.opposing, m.caseNumber, m.cause, ...(m.tags || [])].join(' ').toLowerCase().includes(query.toLowerCase())));
      const filters = [['active', '进行中', counts.active], ['all', '全部', counts.all], ...['立项', '在办', '暂停', '结案', '归档'].filter((s) => counts[s] > 0).map((s) => [s, s, counts[s]])];
      return h('div', null,
        h(PageHeader, { title: '项目', subtitle: '每个项目是一个独立的案件/专项空间：基本信息、阶段、进展、任务、期限、当事人、资料、依据与工时都汇总在这里，并在所有对话间共享。', actions: h(Btn, { variant: 'primary', icon: 'plus', onClick: () => openModal({ type: 'record', kind: 'matter' }) }, '新建项目') }),
        h('div', { className: 'lcw-toolbar' }, h('div', { className: 'lcw-searchbox' }, h(Icon, { name: 'search', size: 15 }), h('input', { className: 'lcw-input', placeholder: '搜索项目名称、编号、委托人、案号、案由、标签…', value: query, onChange: (e) => setQuery(e.target.value), 'aria-label': '搜索项目' })), h('div', { className: 'lcw-pills', role: 'group', 'aria-label': '按状态筛选' }, ...filters.map(([value, label, count]) => h('button', { key: value, type: 'button', className: 'lcw-pill', 'aria-pressed': filter === value, onClick: () => setFilter(value) }, label, h('small', null, count))))),
        list.length === 0 ? h('div', { className: 'lcw-card lcw-empty-hero' }, h('div', { className: 'lcw-empty-art' }, h(Icon, { name: 'folder', size: 32 })), h('h3', null, snap.matters.length === 0 ? '还没有项目' : '没有符合条件的项目'), h('p', null, snap.matters.length === 0 ? '新建项目来集中管理一个案件的进展、期限、任务与资料。你也可以直接在对话中要求律师助手创建。' : '试试更换状态筛选或清空搜索词。'), h(Btn, { variant: 'primary', icon: 'plus', onClick: () => openModal({ type: 'record', kind: 'matter' }) }, '新建项目')) :
          h('div', { style: { display: 'flex', flexDirection: 'column', gap: 9 } }, ...list.map((m) => h('button', { key: m.id, type: 'button', className: 'lcw-matter-card', style: selectedId === m.id ? { borderColor: 'var(--lcw-accent)' } : null, onClick: () => openMatter(m.id) },
            h('div', { className: 'lcw-matter-glyph' }, h(Icon, { name: m.type === '常年法顾' ? 'shield' : m.type === '非诉专项' ? 'file' : 'scale', size: 19 })),
            h('div', { className: 'lcw-matter-info' },
              h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } }, h('span', { className: 'lcw-matter-name' }, m.name), h(Tag, { tone: statusTone(m.status) }, m.status), m.priority === '高' ? h(Tag, { tone: 'danger' }, '高优先') : null, m.confidentiality !== '内部' && m.confidentiality !== '公开' ? h(Tag, { tone: m.confidentiality === '绝密' ? 'danger' : 'outline' }, m.confidentiality) : null),
              h('div', { className: 'lcw-matter-meta' }, `${m.code} · ${m.type}${m.cause ? ` · ${m.cause}` : ''}${m.client ? ` · 委托人 ${m.client}` : ''}${m.opposing ? ` · 对方 ${m.opposing}` : ''}${m.caseNumber ? ` · ${m.caseNumber}` : ''}`),
              h('div', { style: { display: 'flex', alignItems: 'center', gap: 9, marginTop: 7, flexWrap: 'wrap' } }, h('div', { style: { flex: '1 1 140px', maxWidth: 260 } }, h(Progress, { ratio: m.progress.ratio, ok: m.progress.total > 0 && m.progress.done === m.progress.total })), h('span', { className: 'lcw-fine' }, `阶段 ${m.stagePos.index + 1}/${m.stagePos.total} · ${m.stage}`), h('span', { className: 'lcw-fine' }, `任务 ${m.progress.done}/${m.progress.total}`), m.nextDeadline ? h(Tag, { tone: m.nextDeadline.urgency === 'overdue' ? 'danger' : m.nextDeadline.urgency === 'soon' ? 'warning' : 'outline' }, `${m.nextDeadline.title} · ${m.nextDeadline.dueDate}`) : null),
              m.nextActionResolved ? h('div', { className: 'lcw-fine', style: { marginTop: 5 } }, `下一步：${m.nextActionResolved}`) : null),
            h('div', { style: { display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 5, flex: 'none' } }, h('div', { style: { display: 'flex', gap: 4 } }, m.counts.docs ? h(Tag, { tone: 'neutral' }, `资料 ${m.counts.docs}`) : null, m.counts.events ? h(Tag, { tone: 'neutral' }, `进展 ${m.counts.events}`) : null), m.counts.overdue ? h(Tag, { tone: 'danger' }, `逾期 ${m.counts.overdue}`) : m.counts.soon ? h(Tag, { tone: 'warning' }, `临期 ${m.counts.soon}`) : null, h('span', { className: 'lcw-fine' }, relTime(m.lastActivity)))))));
    }

    function MatterDocsPane({ matter, docs, busy, openModal, notify }) {
      const editDoc = (doc) => openModal({ type: 'record', kind: 'doc', initial: doc });
      const removeDoc = (doc) => openModal({ type: 'confirmDelete', kind: 'doc', record: doc, name: doc.title });
      const toolbar = h('div', { className: 'lcw-toolbar', style: { justifyContent: 'space-between' } },
        h('div', { className: 'lcw-fine', style: { maxWidth: 620 } }, '工作台只登记资料元数据与证据属性，不修改文件内容。可从案卷目录批量扫描新增文件，已有路径会自动跳过。'),
        h('div', { style: { display: 'flex', gap: 8 } },
          h(Btn, { variant: 'outline', size: 'sm', icon: 'folder', onClick: () => openModal({ type: 'scan', matter }), disabled: busy }, '扫描案卷目录'),
          h(Btn, { variant: 'primary', size: 'sm', icon: 'plus', onClick: () => openModal({ type: 'record', kind: 'doc', initial: { matterId: matter.id } }) }, '登记资料')));
      if (docs.length === 0) {
        return h(React.Fragment, null, toolbar, h('div', { className: 'lcw-card' }, h(Empty, { title: '尚未登记资料', text: matter.dir ? `已设置案卷目录：${matter.dir}` : '可以直接登记单个文件，或先编辑项目填写案卷目录后用“扫描案卷目录”批量登记。' })));
      }
      const cards = docs.map((doc) => {
        const ev = doc.evidence && doc.category === '证据' ? doc.evidence : null;
        const meta = `${fmtSize(doc.size)}${doc.pages ? ` · ${doc.pages} 页` : ''} · ${relTime(doc.updatedAt)}`;
        return h('div', { key: doc.id, className: 'lcw-doc-card' },
          h('div', { style: { display: 'flex', alignItems: 'flex-start', gap: 8 } },
            h('div', { className: 'lcw-skill-ico' }, h(Icon, { name: doc.category === '证据' ? 'shield' : 'file', size: 15 })),
            h('div', { style: { flex: 1, minWidth: 0 } },
              h('div', { className: 'lcw-doc-name', title: doc.title }, doc.title),
              h('div', { className: 'lcw-fine', style: { marginTop: 2 } }, meta)),
            h('div', { className: 'lcw-row-actions' },
              h(IconBtn, { icon: 'edit', label: '编辑资料', disabled: busy, onClick: () => editDoc(doc) }),
              h(IconBtn, { icon: 'trash', label: '删除资料', danger: true, disabled: busy, onClick: () => removeDoc(doc) }))),
          h('div', { className: 'lcw-tags' },
            h(Tag, { tone: doc.category === '证据' ? 'info' : 'neutral' }, doc.category),
            h(Tag, { tone: statusTone(doc.status) }, doc.status),
            doc.version ? h(Tag, { tone: 'outline' }, doc.version) : null,
            doc.confidentiality === '绝密' ? h(Tag, { tone: 'danger' }, '绝密') : null),
          ev ? h('div', { className: 'lcw-fine', style: { lineHeight: '18px' } },
            [ev.no ? `编号 ${ev.no}` : '', ev.form ? `形式 ${ev.form}` : '', `质证 ${ev.admitted}`].filter(Boolean).join(' · '),
            ev.purpose ? h('div', { style: { marginTop: 2 } }, `证明目的：${ev.purpose}`) : null,
            ev.objection ? h('div', null, `对方意见：${ev.objection}`) : null) : null,
          doc.summary ? h('div', { className: 'lcw-fine', style: { color: 'var(--dsw-alias-label-secondary)', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' } }, doc.summary) : null,
          doc.path ? h('span', { className: 'lcw-path', title: doc.path }, doc.path) : null,
          h('div', { className: 'lcw-doc-actions' },
            doc.path && isAbsoluteLocalPath(doc.path) ? h(Btn, { variant: 'ghost', size: 'sm', icon: 'external', onClick: () => window.__lcwApi.openPath(doc.path, notify) }, '打开/定位') : null,
            doc.path ? h(Btn, { variant: 'ghost', size: 'sm', icon: 'copy', onClick: () => { copyText(doc.path); notify('本地路径已复制'); } }, doc.path && !isAbsoluteLocalPath(doc.path) ? '复制相对路径' : '复制路径') : null));
      });
      return h(React.Fragment, null, toolbar, h('div', { className: 'lcw-doc-grid' }, cards));
    }

    function MatterTeamPane({ matter, snap, activeTeam, allTeam, busy, act, openModal, openMatter }) {
      const ended = allTeam.filter((a) => a.status !== '在任');
      const hasLead = activeTeam.some((a) => a.role === '牵头合伙人' || a.role === '主办律师');
      const totalPct = activeTeam.reduce((sum, a) => sum + a.allocationPct, 0);
      const header = h('div', { className: 'lcw-toolbar', style: { justifyContent: 'space-between' } },
        h('div', { className: 'lcw-fine', style: { maxWidth: 640, lineHeight: '18px' } }, '为本项目分配或调整承办人员。每个人的“计划投入”计入其团队负荷（与其它在手案件累加后对比产能）。分配、调整与移出由拥有分配权的用户执行，并自动记入“进展”时间线。'),
        h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap' } }, h(Btn, { variant: 'outline', size: 'sm', icon: 'sparkles', onClick: () => window.__lcwApi.startLawyerSession(matter, `作为合伙人助手，请为项目「${matter.name}」（${matter.code}，id: ${matter.id}）推荐办案人员。先加载 lawyer-team 技能并调用 lawbench_team.suggest，说明每位候选人的匹配理由、负荷与风险；给出建议后等待我决定，不要直接分配。`) }, '让律师助手推荐人选'), h(Btn, { variant: 'primary', size: 'sm', icon: 'plus', disabled: snap.members.length === 0, onClick: () => openModal({ type: 'assign', matterId: matter.id, role: activeTeam.some((a) => ['牵头合伙人', '主办律师'].includes(a.role)) ? '协办律师' : (activeTeam.some((a) => a.role === '牵头合伙人') ? '主办律师' : '牵头合伙人') }) }, '分配人员')));
      if (snap.members.length === 0) {
        return h('div', { className: 'lcw-stack' }, header, h('div', { className: 'lcw-card' }, h('div', { className: 'lcw-empty-hero' }, h('div', { className: 'lcw-empty-art' }, h(Icon, { name: 'users', size: 32 })), h('h3', null, '团队里还没有成员档案'), h('p', null, '先在“团队与分配”页为律师建立档案与能力画像，然后回到这里分配人员。也可以让律师助手协助建档与推荐人选。'), h(Btn, { variant: 'primary', icon: 'plus', onClick: () => openModal({ type: 'record', kind: 'member' }) }, '新增第一位成员'))));
      }
      const cards = activeTeam.map((a) => { const m = snap.members.find((x) => x.id === a.memberId); const w = m ? m.workload : null; return { a, m, w }; });
      return h('div', { className: 'lcw-stack' },
        header,
        (!matter.active) ? h('div', { className: 'lcw-banner lcw-banner-info' }, h(Icon, { name: 'alert', size: 17 }), h('div', { className: 'lcw-banner-body' }, `项目当前为「${matter.status}」，通常无需再分配新的人员；已有分工不再计入成员负荷。`)) : null,
        activeTeam.length > 0 && !hasLead ? h('div', { className: 'lcw-banner lcw-banner-warn' }, h(Icon, { name: 'alert', size: 17 }), h('div', { className: 'lcw-banner-body' }, '本项目已有人员，但还没有牵头合伙人或主办律师。建议分配一名主办律师负责统筹。')) : null,
        h('section', { className: 'lcw-card' }, h('div', { className: 'lcw-card-head' }, h('div', null, h('h2', { className: 'lcw-card-title' }, h(Icon, { name: 'users', size: 16 }), '在任分工', h(CountPill, { n: activeTeam.length })), h('div', { className: 'lcw-card-desc' }, `计划投入合计 ${totalPct}%（各成员占各自产能的比例，不等同于工时）`))),
          activeTeam.length === 0 ? h(Empty, { title: '尚未分配任何人员', text: '点击“分配人员”，按项目需要的专业领域与成员的能力画像、当前负荷挑选合适人选。', action: h(Btn, { variant: 'primary', size: 'sm', icon: 'plus', onClick: () => openModal({ type: 'assign', matterId: matter.id, role: '牵头合伙人' }) }, '分配人员') }) :
            h('div', { className: 'lcw-rows' }, ...cards.map(({ a, m, w }) => h('div', { key: a.id, className: 'lcw-krow', style: { alignItems: 'center', gap: 12, padding: '11px 2px', flexWrap: 'wrap' } },
              h('span', { className: 'lcw-avatar', 'aria-hidden': true }, memberInitials(m ? m.name : '?')),
              h('div', { className: 'lcw-krow-main' }, h('div', { style: { display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' } }, h('strong', { style: { fontSize: 14, fontWeight: 600 } }, m ? m.name : a.memberId), m ? h(Tag, { tone: m.role === '合伙人' ? 'info' : 'outline' }, m.role) : null, m && m.status !== '在职' ? h(Tag, { tone: memberStatusTone(m.status) }, m.status) : null, h(Tag, { tone: a.role === '牵头合伙人' || a.role === '主办律师' ? 'info' : 'neutral' }, a.role), h(Tag, { tone: 'outline' }, `本项目投入 ${a.allocationPct}%`)),
                m ? h('div', { className: 'lcw-krow-sub' }, [m.title, m.department].filter(Boolean).join(' · '), m.capabilities.length ? ` · 画像：${m.capabilities.slice(0, 3).map((c) => `${c.area} ${CAPABILITY_LABELS[c.level] || c.level}`).join('、')}` : ' · 尚未建立能力画像') : null,
                h('div', { className: 'lcw-krow-sub' }, `分配于 ${a.assignedAt || '—'}${a.note ? ` · ${a.note}` : ''}`)),
              w ? h('div', { style: { width: 136, flex: 'none' } }, h('div', { style: { display: 'flex', justifyContent: 'space-between', font: 'var(--dsw-font-xxs-12)', marginBottom: 4 } }, h('span', { className: 'lcw-secondary' }, '总负荷'), h('strong', { style: { fontWeight: 600 } }, `${w.loadPct}% / ${w.capacityPct}%`)), h('div', { className: `lcw-meter state-${w.state}` }, h('i', { style: { width: `${Math.min(100, Math.round((w.loadPct / Math.max(1, w.capacityPct)) * 100))}%` } })), h('div', { className: 'lcw-fine', style: { marginTop: 3 } }, w.label)) : null,
              h('div', { className: 'lcw-row-actions' },
                h(Btn, { variant: 'outline', size: 'sm', icon: 'edit', disabled: busy, onClick: () => openModal({ type: 'assign', existing: a }) }, '调整'),
                h(Btn, { variant: 'ghost', size: 'sm', icon: 'check', disabled: busy, title: '保留记录并结束该分工，不再计入负荷', onClick: () => act(() => window.__lcwApi.execute('assignment.update', { id: a.id, patch: { status: '已结束' } }), `已结束 ${m ? m.name : ''} 在本项目的分工（保留历史记录）`) }, '结束分工'),
                h(IconBtn, { icon: 'trash', label: '移除分工记录', danger: true, disabled: busy, onClick: () => openModal({ type: 'confirmDelete', kind: 'assignment', record: a, name: `${m ? m.name : a.memberId} 的「${a.role}」分工` }) })))))),
        ended.length > 0 ? h('section', { className: 'lcw-card' }, h('div', { className: 'lcw-card-head' }, h('div', null, h('h2', { className: 'lcw-card-title' }, h(Icon, { name: 'clock', size: 16 }), '已结束的历史分工', h(CountPill, { n: ended.length })), h('div', { className: 'lcw-card-desc' }, '不再计入负荷，仅作留痕；可恢复或删除。'))), h('div', { className: 'lcw-rows' }, ...ended.map((a) => { const m = snap.members.find((x) => x.id === a.memberId); return h('div', { key: a.id, className: 'lcw-krow', style: { alignItems: 'center', gap: 10, flexWrap: 'wrap' } }, h('div', { className: 'lcw-krow-main' }, h('div', { className: 'lcw-krow-title' }, `${m ? m.name : a.memberId} · ${a.role}`), h('div', { className: 'lcw-krow-sub' }, `${a.assignedAt || '—'} 至 ${a.endAt || '—'} · 原计划投入 ${a.allocationPct}%${a.note ? ` · ${a.note}` : ''}`)), h('div', { className: 'lcw-row-actions' }, h(Btn, { variant: 'ghost', size: 'sm', disabled: busy, onClick: () => act(() => window.__lcwApi.execute('assignment.update', { id: a.id, patch: { status: '在任' } }), `已恢复 ${m ? m.name : ''} 的分工为在任`) }, '恢复为在任'), h(IconBtn, { icon: 'trash', label: '删除历史分工记录', danger: true, disabled: busy, onClick: () => openModal({ type: 'confirmDelete', kind: 'assignment', record: a, name: `${m ? m.name : a.memberId} 的「${a.role}」分工` }) }))); }))) : null);
    }

    function MatterDetail({ matter, snap, detailTab, setDetailTab, back, act, busy, openModal, openMatter, notify, fixedMatterId }) {
      const [statusBusy, setStatusBusy] = useState(false);
      const lists = useMemo(() => ({
        events: snap.events.filter((e) => e.matterId === matter.id), tasks: snap.tasks.filter((t) => t.matterId === matter.id), deadlines: snap.deadlines.filter((d) => d.matterId === matter.id),
        docs: snap.docs.filter((d) => d.matterId === matter.id), parties: snap.parties.filter((p) => p.matterId === matter.id), research: snap.research.filter((r) => r.matterId === matter.id),
        notes: snap.notes.filter((n) => n.matterId === matter.id), time: snap.timeEntries.filter((t) => t.matterId === matter.id), eventsAll: snap.events.filter((e) => e.matterId === matter.id), links: snap.links.filter((l) => l.matterId === matter.id), proposals: snap.proposals.filter((p) => p.matterId === matter.id), bindings: snap.bindings.filter((b) => b.matterId === matter.id),
        team: snap.assignments.filter((a) => a.matterId === matter.id).sort((a, b) => Number(b.status === '在任') - Number(a.status === '在任')),
      }), [snap, matter.id]);
      const totalMin = lists.time.reduce((sum, t) => sum + (t.minutes || 0), 0);
      const billableMin = lists.time.filter((t) => t.billable).reduce((sum, t) => sum + (t.minutes || 0), 0);
      const activeTeam = lists.team.filter((a) => a.status === '在任');
      const tabs = [['overview', '概览'], ['team', '团队', activeTeam.length], ['events', '进展', lists.events.length], ['tasks', '任务', lists.tasks.length], ['deadlines', '期限', lists.deadlines.length], ['docs', '资料', lists.docs.length], ['parties', '当事人', lists.parties.length], ['research', '依据', lists.research.length], ['notes', '笔记', lists.notes.length], ['time', '工时', lists.time.length], ['sessions', '会话', lists.bindings.length]];
      const def = FORMS;
      const add = (kind) => openModal({ type: 'record', kind, initial: { matterId: matter.id } });
      const edit = (kind, record) => openModal({ type: 'record', kind, initial: record });
      const del = (kind, record, name) => openModal({ type: 'confirmDelete', kind, record, name });
      const removeBtn = (kind, record, name) => h(IconBtn, { icon: 'trash', label: `删除${name}`, danger: true, disabled: busy, onClick: () => del(kind, record, name) });
      const editBtn = (kind, record, name) => h(IconBtn, { icon: 'edit', label: `编辑${name}`, disabled: busy, onClick: () => edit(kind, record) });
      const nextStage = matter.stages[matter.stages.indexOf(matter.stage) + 1];
      let pane;
      if (detailTab === 'team') {
        pane = h(MatterTeamPane, { matter, snap, activeTeam, allTeam: lists.team, busy, act, openModal, openMatter });
      } else if (detailTab === 'overview') {
        const items = [['案由 / 事项', matter.cause], ['受理法院 / 仲裁机构', matter.court], ['案号', matter.caseNumber], ['委托人', matter.client], ['对方当事人', matter.opposing], ['项目类型', matter.type], ['标的额', fmtMoney(matter.amount)], ['律师费', fmtMoney(matter.fee)], ['优先级', matter.priority], ['风险评估', matter.risk], ['密级', matter.confidentiality], ['立项日期', fmtDate(matter.openedAt)], ['结案日期', matter.closedAt ? fmtDate(matter.closedAt) : '—'], ['利益冲突核查', `${matter.conflict.status}${matter.conflict.date ? ` · ${matter.conflict.date}` : ''}${matter.conflict.note ? ` · ${matter.conflict.note}` : ''}`], ['案卷目录', matter.dir || '—'], ['团队', (matter.team || []).join('、') || '—']];
        pane = h('div', { className: 'lcw-grid-2' },
          h('div', { className: 'lcw-stack' },
            h('section', { className: 'lcw-card' }, h('div', { className: 'lcw-card-head' }, h('h2', { className: 'lcw-card-title' }, '案件概况'), h(Btn, { variant: 'ghost', size: 'sm', icon: 'edit', onClick: () => openModal({ type: 'record', kind: 'matter', initial: matter }), disabled: busy }, '编辑信息')),
              matter.summary ? h('p', { style: { margin: '0 0 14px', fontSize: 14, lineHeight: '23px', whiteSpace: 'pre-wrap' } }, matter.summary) : h('div', { className: 'lcw-fine', style: { marginBottom: 12 } }, '尚未填写案情摘要。可在“编辑信息”中补充，或让律师助手根据你提供的材料整理后写入。'),
              h('div', { className: 'lcw-kv' }, ...items.filter(([, v]) => v !== undefined && v !== '' && v !== '—').map(([k, v], i) => h('div', { key: i, className: `lcw-kv-item ${k === '案卷目录' || k === '案由 / 事项' ? 'wide' : ''}` }, h('div', { className: 'lcw-kv-label' }, k), h('div', { className: 'lcw-kv-value', style: k === '案卷目录' ? { fontFamily: 'var(--ds-font-family-code,monospace)', fontSize: 12, wordBreak: 'break-all' } : null }, v))), (matter.tags || []).length ? h('div', { className: 'lcw-kv-item wide' }, h('div', { className: 'lcw-kv-label' }, '标签'), h('div', { className: 'lcw-tags' }, ...matter.tags.map((t) => h(Tag, { key: t, tone: 'neutral' }, t)))) : null)),
            lists.proposals.filter((p) => p.status === '待确认').length ? h('section', { className: 'lcw-card' }, h('div', { className: 'lcw-card-head' }, h('h2', { className: 'lcw-card-title' }, h(Icon, { name: 'shield', size: 16 }), '待你确认的事项', h(CountPill, { n: lists.proposals.filter((p) => p.status === '待确认').length }))), h('div', { style: { display: 'flex', flexDirection: 'column', gap: 10 } }, ...lists.proposals.filter((p) => p.status === '待确认').map((p) => h(ProposalCard, { key: p.id, p, act, busy, matters: snap.matters })))) : null,
            h('section', { className: 'lcw-card' }, h('div', { className: 'lcw-card-head' }, h('h2', { className: 'lcw-card-title' }, h(Icon, { name: 'clock', size: 16 }), '近期进展'), h(Btn, { variant: 'ghost', size: 'sm', onClick: () => setDetailTab('events') }, '全部进展 →')), lists.events.length === 0 ? h(Empty, { title: '尚无进展记录', text: '记录立案、送达、开庭、沟通等节点，形成可追溯的办案时间线。', action: h(Btn, { variant: 'outline', size: 'sm', icon: 'plus', onClick: () => add('event') }, '记录进展') }) : h('div', { className: 'lcw-timeline lcw-compact' }, ...lists.events.slice(0, 5).map((e) => h(TimelineItem, { key: e.id, e })))) ),
          h('div', { className: 'lcw-stack' },
            h('section', { className: 'lcw-card' }, h('div', { className: 'lcw-card-head', style: { marginBottom: 8 } }, h('h2', { className: 'lcw-card-title' }, h(Icon, { name: 'arrowUp', size: 16 }), '下一步')), h('div', { className: 'lcw-next-action' }, h(Icon, { name: 'arrowUp', size: 15 }), h('div', null, matter.nextActionResolved || '尚未设置下一步动作；可在“编辑信息”中填写，或由任务/期限自动推导。'))),
              h('div', { className: 'lcw-stats', style: { gridTemplateColumns: 'repeat(3,minmax(0,1fr))', gap: 8, margin: '12px 0 0' } }, h('div', { className: 'lcw-stat', style: { padding: '10px 11px' } }, h('div', { className: 'lcw-stat-label' }, '任务完成'), h('div', { className: 'lcw-stat-value', style: { fontSize: 19, lineHeight: '26px' } }, `${matter.progress.done}/${matter.progress.total}`)), h('div', { className: 'lcw-stat', style: { padding: '10px 11px' } }, h('div', { className: 'lcw-stat-label' }, '待办任务'), h('div', { className: 'lcw-stat-value', style: { fontSize: 19, lineHeight: '26px', color: matter.counts.openTasks ? 'var(--lcw-accent)' : undefined } }, matter.counts.openTasks)), h('div', { className: 'lcw-stat', style: { padding: '10px 11px' } }, h('div', { className: 'lcw-stat-label' }, '待办期限'), h('div', { className: 'lcw-stat-value', style: { fontSize: 19, lineHeight: '26px', color: matter.counts.overdue ? 'var(--lcw-danger)' : matter.counts.soon ? 'var(--lcw-warn)' : undefined } }, matter.counts.deadlines)))),
            h('section', { className: 'lcw-card' }, h('div', { className: 'lcw-card-head' }, h('h2', { className: 'lcw-card-title' }, h(Icon, { name: 'clock', size: 16 }), '临近期限'), h(Btn, { variant: 'ghost', size: 'sm', onClick: () => setDetailTab('deadlines') }, '全部期限 →')), lists.deadlines.filter((d) => d.status === '待办').length === 0 ? h('div', { className: 'lcw-fine' }, '暂无待办期限。') : h('div', null, ...lists.deadlines.filter((d) => d.status === '待办').slice(0, 4).map((d) => h(DeadlineRow, { key: d.id, d, showMatter: false, onOpen: () => setDetailTab('deadlines') })))),
            h('section', { className: 'lcw-card' }, h('div', { className: 'lcw-card-head' }, h('h2', { className: 'lcw-card-title' }, h(Icon, { name: 'file', size: 16 }), '最近登记的资料'), h(Btn, { variant: 'ghost', size: 'sm', onClick: () => setDetailTab('docs') }, '全部资料 →')), lists.docs.length === 0 ? h('div', { className: 'lcw-fine' }, '尚无资料。可以在“资料”页从案卷目录批量登记。') : h('div', { className: 'lcw-list' }, ...lists.docs.slice(0, 4).map((d) => h('div', { key: d.id, className: 'lcw-row', style: { padding: '8px 2px' } }, h('div', { className: 'lcw-row-main' }, h('div', { className: 'lcw-row-title', style: { fontWeight: 400 } }, d.title), h('div', { className: 'lcw-row-sub' }, h(Tag, { tone: 'neutral' }, d.category), h('span', null, d.status), d.evidence && d.evidence.no ? h('span', null, d.evidence.no) : null)), h('span', { className: 'lcw-fine' }, relTime(d.updatedAt)))))));
      } else if (detailTab === 'events') {
        pane = h('section', { className: 'lcw-card' }, h('div', { className: 'lcw-card-head' }, h('div', null, h('h2', { className: 'lcw-card-title' }, '进展时间线', h(CountPill, { n: lists.events.length })), h('div', { className: 'lcw-card-desc' }, '按发生日期倒序；状态与阶段变更也会自动记入这里，形成审计轨迹。')), h(Btn, { variant: 'primary', size: 'sm', icon: 'plus', onClick: () => add('event') }, '记录进展')), lists.events.length === 0 ? h(Empty, { title: '尚无进展', text: '记录每一次沟通、送达、开庭、文书与费用，让跨对话协作有共同的事实底板。' }) : h('div', { className: 'lcw-timeline' }, ...lists.events.map((e) => h(TimelineItem, { key: e.id, e, actions: [editBtn('event', e, '进展'), removeBtn('event', e, '进展')] }))));
      } else if (detailTab === 'tasks') {
        pane = h('section', { className: 'lcw-card' }, h('div', { className: 'lcw-card-head' }, h('div', null, h('h2', { className: 'lcw-card-title' }, '任务', h(CountPill, { n: lists.tasks.length })), h('div', { className: 'lcw-card-desc' }, `已完成 ${matter.progress.done} / ${matter.progress.total}`)), h(Btn, { variant: 'primary', size: 'sm', icon: 'plus', onClick: () => add('task') }, '新增任务')), lists.tasks.length === 0 ? h(Empty, { title: '暂无任务', text: '把“下一步”拆成可执行、可指派、有截止日的任务。' }) : h('div', { className: 'lcw-list' }, ...lists.tasks.map((t) => h('div', { key: t.id, className: 'lcw-row' }, h('button', { type: 'button', className: 'lcw-icon-btn', title: t.status === '已完成' ? '重新打开' : '标记完成', style: { color: t.status === '已完成' ? 'var(--lcw-ok)' : undefined }, onClick: () => act(() => window.__lcwApi.execute('task.setStatus', { id: t.id, status: t.status === '已完成' ? '待办' : '已完成' }), t.status === '已完成' ? '任务已重新打开' : '任务已完成'), disabled: busy }, h(Icon, { name: 'check', size: 15 })), h('div', { className: 'lcw-row-main' }, h('div', { className: 'lcw-row-title', style: { textDecoration: t.status === '已完成' ? 'line-through' : 'none', color: t.status === '已完成' ? 'var(--dsw-alias-label-tertiary)' : undefined, whiteSpace: 'normal' } }, t.title), h('div', { className: 'lcw-row-sub' }, h('select', { className: 'lcw-select lcw-select-sm', value: t.status, 'aria-label': '任务状态', onChange: (e) => act(() => window.__lcwApi.execute('task.setStatus', { id: t.id, status: e.target.value }), '任务状态已更新'), disabled: busy }, ...TASK_STATUSES.map((s) => h('option', { key: s, value: s }, s))), h(Tag, { tone: priorityTone(t.priority) }, `${t.priority}优先`), t.due ? h('span', null, `截止 ${t.due}`) : null, t.assignee ? h('span', null, `负责人 ${t.assignee}`) : null), t.detail ? h('div', { className: 'lcw-tl-detail' }, t.detail) : null), h('div', { className: 'lcw-row-actions' }, editBtn('task', t, '任务'), removeBtn('task', t, '任务'))))));
      } else if (detailTab === 'deadlines') {
        pane = h('section', { className: 'lcw-card' }, h('div', { className: 'lcw-card-head' }, h('div', null, h('h2', { className: 'lcw-card-title' }, '期限台账', h(CountPill, { n: lists.deadlines.length })), h('div', { className: 'lcw-card-desc' }, '剩余天数按本机日历日计算；法定期间以律师核验为准，计算结果不会自动标为“已核验”。')), h(Btn, { variant: 'primary', size: 'sm', icon: 'plus', onClick: () => add('deadline') }, '新增期限')), lists.deadlines.length === 0 ? h(Empty, { title: '暂无期限', text: '登记举证、答辩、上诉、申请执行等关键节点，逾期与 3 日内届满会置顶提醒。' }) : h('div', null, ...lists.deadlines.map((d) => h('div', { key: d.id, className: 'lcw-deadline' }, h('div', { className: `lcw-datebox ${d.status === '待办' ? d.urgency === 'overdue' ? 'urgent' : d.urgency === 'soon' ? 'soon' : '' : ''}` }, h('b', null, pad((parseDate(d.dueDate) || new Date()).getDate())), h('span', null, `${(parseDate(d.dueDate) || new Date()).getMonth() + 1}月`)), h('div', { className: 'lcw-row-main' }, h('div', { className: 'lcw-row-title', style: { whiteSpace: 'normal', opacity: d.status === '已完成' ? .65 : 1 } }, d.title), h('div', { className: 'lcw-row-sub' }, h(Tag, { tone: urgencyTag(d).tone }, daysLabel(d)), h('span', null, `${d.kind} · ${d.rule || '自然日'}`), d.computedBy ? h('span', null, `来源：${d.computedBy}`) : null, d.verified ? h(Tag, { tone: 'success' }, '已核验') : h(Tag, { tone: 'outline' }, '待核验')), d.note ? h('div', { className: 'lcw-fine', style: { marginTop: 4, whiteSpace: 'pre-wrap' } }, d.note) : null), h('div', { className: 'lcw-row-actions' }, d.status === '待办' ? h(Btn, { variant: 'outline', size: 'sm', disabled: busy, onClick: () => act(() => window.__lcwApi.execute('deadline.complete', { id: d.id }), `期限「${d.title}」已标记完成`) }, '标记完成') : h(Btn, { variant: 'ghost', size: 'sm', disabled: busy, onClick: () => act(() => window.__lcwApi.execute('deadline.reopen', { id: d.id }), '期限已重新打开') }, '重新打开'), editBtn('deadline', d, '期限'), removeBtn('deadline', d, '期限'))))));
      } else if (detailTab === 'docs') {
        pane = h(MatterDocsPane, { matter, docs: lists.docs, busy, openModal, notify });
      } else if (detailTab === 'parties') {
        pane = h('section', { className: 'lcw-card' }, h('div', { className: 'lcw-card-head' }, h('div', null, h('h2', { className: 'lcw-card-title' }, '当事人与联系人', h(CountPill, { n: lists.parties.length })), h('div', { className: 'lcw-card-desc' }, '证件号在工作台中对 Agent 自动脱敏；请仅在必要范围内记录个人信息。')), h(Btn, { variant: 'primary', size: 'sm', icon: 'plus', onClick: () => add('party') }, '添加当事人')), lists.parties.length === 0 ? h(Empty, { title: '暂无当事人', text: '登记委托人、对方当事人、代理人、法院/仲裁机构与联系人。' }) : h('div', { className: 'lcw-table-wrap' }, h('table', { className: 'lcw-table' }, h('thead', null, h('tr', null, h('th', null, '角色'), h('th', null, '名称'), h('th', null, '主体类型'), h('th', null, '联系方式'), h('th', null, '地址'), h('th', null, '操作'))), h('tbody', null, ...lists.parties.map((p) => h('tr', { key: p.id }, h('td', null, h(Tag, { tone: p.role === '委托人' ? 'info' : p.role === '对方当事人' ? 'warning' : 'neutral' }, p.role)), h('td', null, h('div', { style: { fontWeight: 500 } }, p.name), p.note ? h('div', { className: 'lcw-fine' }, p.note) : null), h('td', null, p.kind), h('td', null, p.contact || '—'), h('td', { style: { maxWidth: 220, wordBreak: 'break-word' } }, p.address || '—'), h('td', null, h('div', { className: 'lcw-row-actions' }, editBtn('party', p, '当事人'), removeBtn('party', p, '当事人')))))))));
      } else if (detailTab === 'research') {
        pane = h('div', { className: 'lcw-stack' }, h('div', { className: 'lcw-toolbar', style: { justifyContent: 'space-between', marginBottom: 0 } }, h('div', { className: 'lcw-fine', style: { maxWidth: 650 } }, '研究条目记录问题、方法与依据。只有经 cn-law-corpus / lawbench_verify 实际查询核验的法条才标为“已核验”；其余手工笔记均为“待核验”。'), h(Btn, { variant: 'primary', size: 'sm', icon: 'plus', onClick: () => add('research') }, '新增研究笔记')), lists.research.length === 0 ? h('div', { className: 'lcw-card' }, h(Empty, { title: '暂无检索依据', text: '可以让律师助手使用 lawbench_verify.lookup 查询法条并入库，或手工记录研究问题与结论。' })) : h('div', { className: 'lcw-stack' }, ...lists.research.map((r) => h('section', { key: r.id, className: 'lcw-card' }, h('div', { className: 'lcw-card-head', style: { alignItems: 'flex-start' } }, h('div', { style: { minWidth: 0 } }, h('h2', { className: 'lcw-card-title', style: { fontSize: 14, lineHeight: '22px', whiteSpace: 'normal' } }, h(Icon, { name: 'book', size: 16 }), r.question), h('div', { className: 'lcw-card-desc', style: { marginTop: 4 } }, `${r.method || '未记录方法'} · 把握程度 ${r.confidence} · ${relTime(r.updatedAt)}`)), h('div', { style: { display: 'flex', gap: 4, alignItems: 'center' } }, h(Tag, { tone: statusTone(r.status) }, r.status), editBtn('research', r, '研究条目'), removeBtn('research', r, '研究条目'))), r.findings ? h('p', { style: { margin: '0 0 6px', fontSize: 13, lineHeight: '22px', whiteSpace: 'pre-wrap' } }, r.findings) : null, ...(r.articles || []).map((a, i) => h('div', { key: i, className: 'lcw-article' }, h('div', { className: 'lcw-article-title' }, h(Icon, { name: 'scale', size: 14 }), `${a.law} ${a.article}`, a.verified ? h(Tag, { tone: 'success' }, '工具已核验') : h(Tag, { tone: 'warning' }, '待核验'), a.validity && a.validity.status ? h(Tag, { tone: a.validity.status === '现行有效' ? 'info' : 'warning' }, a.validity.status) : null, a.verifiedAt ? h('span', { className: 'lcw-fine', style: { fontWeight: 400 } }, fmtDate(a.verifiedAt, true)) : null), a.text ? h('div', { className: 'lcw-article-text' }, a.text) : null, a.validity && a.validity.reason ? h('div', { className: 'lcw-fine', style: { marginTop: 6 } }, `有效性说明：${a.validity.reason}`) : null, h('div', { className: 'lcw-fine', style: { marginTop: 6 } }, [a.tool ? `核验工具：${a.tool}` : '', a.effectiveDate ? `施行 ${a.effectiveDate}` : '', a.docType || '', a.issuer || ''].filter(Boolean).join(' · ')), a.sourceUrl ? h('div', { style: { marginTop: 4 } }, h('button', { type: 'button', className: 'lcw-linkbtn', style: { fontSize: 11 }, onClick: () => window.open(a.sourceUrl, '_blank', 'noopener,noreferrer') }, '官方来源 ↗')) : null)), ...(r.cases || []).map((c, i) => h('div', { key: `c${i}`, className: 'lcw-article', style: { borderLeftColor: c.verified ? 'var(--lcw-ok)' : 'var(--lcw-warn)' } }, h('div', { className: 'lcw-article-title' }, c.caseNumber || '类案', c.court ? ` · ${c.court}` : '', c.verified ? h(Tag, { tone: 'success' }, '已核验') : h(Tag, { tone: 'warning' }, '待核验')), c.gist ? h('div', { className: 'lcw-article-text' }, c.gist) : null)), (r.sources || []).length ? h('div', { className: 'lcw-fine', style: { marginTop: 7, wordBreak: 'break-all' } }, `来源：${r.sources.join(' · ')}`) : null, r.report ? h('details', { style: { marginTop: 8 } }, h('summary', { className: 'lcw-fine', style: { cursor: 'pointer' } }, `查看 cnlaw verify 原始报告（缺陷 ${r.report.defects ?? 0}）`), h('pre', { className: 'lcw-code', style: { marginTop: 6, maxHeight: 260 } }, JSON.stringify(r.report, null, 2))) : null))));
      } else if (detailTab === 'notes') {
        pane = h('section', { className: 'lcw-card' }, h('div', { className: 'lcw-card-head' }, h('h2', { className: 'lcw-card-title' }, '办案笔记', h(CountPill, { n: lists.notes.length })), h(Btn, { variant: 'primary', size: 'sm', icon: 'plus', onClick: () => add('note') }, '新增笔记')), lists.notes.length === 0 ? h(Empty, { title: '暂无笔记', text: '记录会议纪要、庭审要点、沟通记录与办案思路；笔记不会自动成为法律依据。' }) : h('div', { className: 'lcw-stack', style: { gap: 10 } }, ...lists.notes.map((n) => h('article', { key: n.id, style: { padding: '11px 13px', borderRadius: 11, background: 'var(--dsw-alias-bg-layer-2)', border: '.5px solid var(--dsw-alias-border-l1)' } }, h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } }, h(Tag, { tone: 'neutral' }, n.kind), h('strong', { style: { fontSize: 13, fontWeight: 500 } }, n.title), h('span', { className: 'lcw-fine' }, fmtDate(n.date)), h('div', { className: 'lcw-row-actions', style: { marginLeft: 'auto' } }, editBtn('note', n, '笔记'), removeBtn('note', n, '笔记'))), n.content ? h('div', { className: 'lcw-tl-detail' }, n.content) : null))));
      } else if (detailTab === 'time') {
        pane = h('section', { className: 'lcw-card' }, h('div', { className: 'lcw-card-head' }, h('div', null, h('h2', { className: 'lcw-card-title' }, '工时记录', h(CountPill, { n: lists.time.length })), h('div', { className: 'lcw-card-desc' }, `合计 ${(totalMin / 60).toFixed(1)} 小时，其中可计费 ${(billableMin / 60).toFixed(1)} 小时（仅为本地工作量记录，不构成计费依据）`)), h(Btn, { variant: 'primary', size: 'sm', icon: 'plus', onClick: () => add('time') }, '登记工时')), lists.time.length === 0 ? h(Empty, { title: '暂无工时', text: '按日期记录检索、起草、会议、庭审等工作时长，便于复盘与内部管理。' }) : h('div', { className: 'lcw-table-wrap' }, h('table', { className: 'lcw-table' }, h('thead', null, h('tr', null, h('th', null, '日期'), h('th', null, '工作类型'), h('th', null, '说明'), h('th', null, '时长'), h('th', null, '计费'), h('th', null, '操作'))), h('tbody', null, ...lists.time.map((t) => h('tr', { key: t.id }, h('td', { className: 'lcw-nowrap' }, t.date), h('td', null, h(Tag, { tone: 'neutral' }, t.activity)), h('td', { style: { whiteSpace: 'normal', maxWidth: 360 } }, t.description || '—'), h('td', { className: 'lcw-nowrap' }, `${t.minutes} 分钟`), h('td', null, t.billable ? h(Tag, { tone: 'info' }, '可计费') : h(Tag, { tone: 'outline' }, '非计费')), h('td', null, h('div', { className: 'lcw-row-actions' }, editBtn('time', t, '工时'), removeBtn('time', t, '工时')))))))));
      } else if (detailTab === 'sessions') {
        pane = h('div', { className: 'lcw-stack' }, h('div', { className: 'lcw-banner lcw-banner-info' }, h(Icon, { name: 'user', size: 17 }), h('div', { className: 'lcw-banner-body' }, '当某个对话首次读取或写入这个项目时，会自动把该会话绑定到这里。绑定后，Agent 在未指定 matterId 时默认操作本项目；会话记录本身仍留在 DSH 对话中，工作台不复制聊天记录。')), h('section', { className: 'lcw-card' }, h('div', { className: 'lcw-card-head' }, h('h2', { className: 'lcw-card-title' }, h(Icon, { name: 'link', size: 16 }), '关联会话', h(CountPill, { n: lists.bindings.length }))), lists.bindings.length === 0 ? h(Empty, { title: '尚无关联会话', text: '在任意会话中让律师助手读取或记录本项目，或点击右上角“用律师助手处理”新建一个带项目上下文的会话。' }) : h('div', { className: 'lcw-list' }, ...lists.bindings.map((b) => h('div', { key: b.id, className: 'lcw-row' }, h('div', { className: 'lcw-skill-ico' }, h(Icon, { name: 'sparkles', size: 15 })), h('div', { className: 'lcw-row-main' }, h('div', { className: 'lcw-row-title', style: { fontFamily: 'var(--ds-font-family-code,monospace)', fontSize: 12, whiteSpace: 'normal', wordBreak: 'break-all' } }, b.sessionId || b.id), h('div', { className: 'lcw-row-sub' }, `绑定于 ${fmtDate(b.boundAt, true)}`)), h(Btn, { variant: 'outline', size: 'sm', icon: 'external', onClick: () => window.__lcwApi.openSession(b.sessionId, notify) }, '打开会话'))))) );
      }
      return h('div', { className: 'lcw-inner' },
        h('div', { style: { paddingTop: 20 } }, h(Btn, { variant: 'ghost', size: 'sm', icon: 'back', onClick: back, style: { marginLeft: -6 } }, '返回项目列表')),
        h('div', { className: 'lcw-detail-head' }, h('div', { className: 'lcw-matter-glyph', style: { width: 44, height: 44, borderRadius: 13 } }, h(Icon, { name: 'scale', size: 23 })), h('div', { style: { flex: 1, minWidth: 0 } }, h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } }, h('span', { className: 'lcw-fine', style: { fontFamily: 'var(--ds-font-family-code,monospace)' } }, matter.code), h(Tag, { tone: statusTone(matter.status) }, matter.status), h(Tag, { tone: 'outline' }, matter.type), h(Tag, { tone: priorityTone(matter.priority) }, `${matter.priority}优先`), matter.confidentiality === '绝密' ? h(Tag, { tone: 'danger' }, '绝密') : matter.confidentiality === '秘密' ? h(Tag, { tone: 'warning' }, '秘密') : null), h('h1', null, matter.name), h('div', { className: 'lcw-row-sub', style: { marginTop: 4 } }, `阶段 ${matter.stagePos.index + 1}/${matter.stagePos.total} · ${matter.stage}`, matter.client ? h('span', null, `委托人 ${matter.client}`) : null, matter.caseNumber ? h('span', null, matter.caseNumber) : null)),
          h('div', { className: 'lcw-header-actions', style: { marginTop: 8 } }, h('div', { className: 'lcw-switch-pills', role: 'group', 'aria-label': '项目阶段与状态' }, ...matter.stages.map((s, i) => h('button', { key: s, type: 'button', 'aria-pressed': s === matter.stage, title: '切换到阶段：' + s, disabled: busy || i === matter.stagePos.index, onClick: () => act(() => window.__lcwApi.execute('matter.update', { id: matter.id, patch: { stage: s }, reason: '用户在面板切换阶段' }), `阶段已设为「${s}」`) }, s === matter.stage ? `● ${s}` : s)), h('select', { className: 'lcw-select', style: { width: 'auto', height: 32, fontSize: 12, color: matter.status === '在办' ? 'var(--lcw-ok)' : matter.status === '暂停' ? 'var(--lcw-warn)' : undefined }, value: matter.status, 'aria-label': '项目状态', disabled: busy, onChange: (e) => { const v = e.target.value; if (v === matter.status) return; act(() => window.__lcwApi.execute('matter.setStatus', { id: matter.id, status: v, reason: '用户在面板变更状态' }), `项目状态已改为「${v}」`); } }, ...MATTER_STATUSES.map((s) => h('option', { key: s, value: s }, `状态：${s}`))), nextStage ? h(Btn, { variant: 'primary', size: 'sm', icon: 'right', disabled: busy, onClick: () => act(() => window.__lcwApi.execute('matter.advanceStage', { id: matter.id }), `已推进至「${nextStage}」`) }, `推进至${nextStage}`) : null, h(Btn, { variant: 'outline', size: 'sm', icon: 'users', disabled: busy, onClick: () => { setDetailTab('team'); openModal({ type: 'assign', matterId: matter.id, role: activeTeam.length === 0 ? '主办律师' : activeTeam.some((a) => ['牵头合伙人', '主办律师'].includes(a.role)) ? '协办律师' : '主办律师' }); } }, activeTeam.length === 0 ? '分配人员' : '增派人员'), h(Btn, { variant: 'outline', size: 'sm', icon: 'edit', disabled: busy, onClick: () => openModal({ type: 'record', kind: 'matter', initial: matter }) }, '编辑信息'), h(Btn, { variant: 'outline', size: 'sm', accent: true, icon: 'sparkles', onClick: () => window.__lcwApi.startLawyerSession(matter) }, '用律师助手处理'), h(Btn, { variant: 'danger', size: 'sm', icon: 'trash', disabled: busy, onClick: () => openModal({ type: 'deleteMatter', matter }) }, '删除项目')))),
        h('div', { className: 'lcw-subtabs', role: 'tablist' }, ...tabs.map(([id, label, count]) => h('button', { key: id, type: 'button', role: 'tab', className: 'lcw-subtab', 'aria-selected': detailTab === id, onClick: () => setDetailTab(id) }, label, count !== undefined && count > 0 ? h('small', null, count) : null))),
        pane);
    }
    function TimelineItem({ e, actions }) {
      return h('div', { className: 'lcw-tl-item' }, h('span', { className: 'lcw-tl-dot' }), h('div', { className: 'lcw-tl-head' }, h('span', { className: 'lcw-tl-title' }, e.title), e.type && e.type !== '其他' ? h(Tag, { tone: e.type === '状态变更' || e.type === '阶段变更' ? 'info' : 'neutral' }, e.type) : null, actions ? h('div', { className: 'lcw-row-actions' }, ...actions) : null, h('span', { className: 'lcw-tl-date' }, fmtDate(e.date))), e.detail ? h('div', { className: 'lcw-tl-detail' }, e.detail) : null, h('div', { className: 'lcw-fine', style: { marginTop: 3 } }, e.change && e.change.from !== undefined ? `${e.change.from || '（空）'} → ${e.change.to || '（空）'} · ` : '', e.createdBy === 'agent' ? '由 Agent 记录' : '由用户记录'));
    }

    /* ───────────── 期限与任务 ───────────── */
    function ScheduleView({ snap, openModal, openMatter, act, busy }) {
      const [taskFilter, setTaskFilter] = useState('open');
      const [deadlineFilter, setDeadlineFilter] = useState('todo');
      const deadlines = snap.deadlines.filter((d) => deadlineFilter === 'all' ? true : deadlineFilter === 'todo' ? d.status === '待办' : d.status !== '待办');
      const tasks = snap.tasks.filter((t) => taskFilter === 'open' ? TASK_OPEN.includes(t.status) : taskFilter === 'done' ? !TASK_OPEN.includes(t.status) : true);
      const hasMatter = snap.matters.length > 0;
      const nextStage = null;
      return h('div', { className: 'lcw-inner' },
        h(PageHeader, { title: '期限与任务', subtitle: '所有项目的期限台账与任务清单汇总在这里。期限的剩余天数由本机日期计算；计算结果与人工录入均需律师核验，只有律师确认的事实才能记为完成。', actions: [h(Btn, { variant: 'outline', icon: 'clock', disabled: !hasMatter, onClick: () => openModal({ type: 'record', kind: 'deadline' }) }, '新增期限'), h(Btn, { variant: 'primary', icon: 'plus', disabled: !hasMatter, onClick: () => openModal({ type: 'record', kind: 'task' }) }, '新增任务')] }),
        !hasMatter ? h('div', { className: 'lcw-banner lcw-banner-info' }, h(Icon, { name: 'folder', size: 17 }), h('div', { className: 'lcw-banner-body' }, '期限与任务需要归属于一个项目。请先到「项目」新建案件。')) : null,
        h('div', { className: 'lcw-stack', style: { gap: 18 } },
          h('section', { className: 'lcw-card' }, h('div', { className: 'lcw-card-head' }, h('div', null, h('h2', { className: 'lcw-card-title' }, h(Icon, { name: 'clock', size: 16 }), '期限台账', h(CountPill, { n: deadlines.length })), h('div', { className: 'lcw-card-desc' }, '按届满日由近到远排序；逾期红色、3 日内届满琥珀色。')), h('div', { className: 'lcw-pills', role: 'group', 'aria-label': '期限筛选' }, ...[['todo', '待办'], ['done', '已完成/已放弃'], ['all', '全部']].map(([v, l]) => h('button', { key: v, type: 'button', className: 'lcw-pill', 'aria-pressed': deadlineFilter === v, onClick: () => setDeadlineFilter(v) }, l, h('small', null, v === 'all' ? snap.deadlines.length : v === 'todo' ? snap.deadlines.filter((d) => d.status === '待办').length : snap.deadlines.filter((d) => d.status !== '待办').length))))),
            deadlines.length === 0 ? h(Empty, { title: deadlineFilter === 'todo' ? '暂无待办期限' : '没有符合条件的期限', text: '登记法定、约定与内部期限，并记录起算依据。截止日期以律师核验为准。' }) : h('div', null, ...deadlines.map((d) => h('div', { key: d.id, className: 'lcw-deadline' }, h('div', { className: `lcw-datebox ${d.status === '待办' ? d.urgency === 'overdue' ? 'urgent' : d.urgency === 'soon' ? 'soon' : '' : ''}` }, h('b', null, pad((parseDate(d.dueDate) || new Date()).getDate())), h('span', null, `${(parseDate(d.dueDate) || new Date()).getMonth() + 1}月`)), h('div', { className: 'lcw-row-main' }, h('button', { type: 'button', className: 'lcw-linkbtn lcw-row-title', style: { color: 'var(--dsw-alias-label-primary)', fontWeight: 500, opacity: d.status === '已完成' ? .65 : 1 }, onClick: () => d.matterId && openMatter(d.matterId, 'deadlines') }, d.title), h('div', { className: 'lcw-row-sub' }, h(Tag, { tone: urgencyTag(d).tone }, daysLabel(d)), h('span', null, `${d.kind} · ${d.rule || '自然日'}`), d.computedBy ? h('span', null, `来源：${d.computedBy}`) : null, d.verified ? h(Tag, { tone: 'success' }, '已核验') : h(Tag, { tone: 'outline' }, '待核验'), d.matterName ? h('span', null, d.matterName) : null), d.note ? h('div', { className: 'lcw-fine', style: { marginTop: 3, whiteSpace: 'pre-wrap' } }, d.note) : null), h('div', { className: 'lcw-row-actions' }, d.status === '待办' ? h(Btn, { variant: 'outline', size: 'sm', disabled: busy, onClick: () => act(() => window.__lcwApi.execute('deadline.complete', { id: d.id }), `期限「${d.title}」已标记完成`) }, '标记完成') : h(Btn, { variant: 'ghost', size: 'sm', disabled: busy, onClick: () => act(() => window.__lcwApi.execute('deadline.reopen', { id: d.id }), '期限已重新打开') }, '重新打开'), h(IconBtn, { icon: 'edit', label: '编辑期限', disabled: busy, onClick: () => openModal({ type: 'record', kind: 'deadline', initial: d }) }), h(IconBtn, { icon: 'trash', label: '删除期限', danger: true, disabled: busy, onClick: () => openModal({ type: 'confirmDelete', kind: 'deadline', record: d, name: d.title }) })))))),
          h('section', { className: 'lcw-card' }, h('div', { className: 'lcw-card-head' }, h('div', null, h('h2', { className: 'lcw-card-title' }, h(Icon, { name: 'check', size: 16 }), '任务清单', h(CountPill, { n: tasks.length })), h('div', { className: 'lcw-card-desc' }, '按截止日升序；可在行内直接更新状态。')), h('div', { className: 'lcw-pills', role: 'group', 'aria-label': '任务筛选' }, ...[['open', '未完成'], ['done', '已完成/取消'], ['all', '全部']].map(([v, l]) => h('button', { key: v, type: 'button', className: 'lcw-pill', 'aria-pressed': taskFilter === v, onClick: () => setTaskFilter(v) }, l, h('small', null, v === 'all' ? snap.tasks.length : v === 'open' ? snap.tasks.filter((t) => TASK_OPEN.includes(t.status)).length : snap.tasks.filter((t) => !TASK_OPEN.includes(t.status)).length))))), tasks.length === 0 ? h(Empty, { title: taskFilter === 'open' ? '没有未完成任务' : '没有符合条件的任务', text: '把下一步拆成可执行、可指派、有截止日的任务，并在完成后及时更新状态。' }) : h('div', { className: 'lcw-list' }, ...tasks.map((t) => { const m = snap.matters.find((x) => x.id === t.matterId); return h('div', { key: t.id, className: 'lcw-row' }, h('button', { type: 'button', className: 'lcw-icon-btn', title: t.status === '已完成' ? '重新打开' : '标记完成', style: { color: t.status === '已完成' ? 'var(--lcw-ok)' : undefined }, disabled: busy, onClick: () => act(() => window.__lcwApi.execute('task.setStatus', { id: t.id, status: t.status === '已完成' ? '待办' : '已完成' }), t.status === '已完成' ? '任务已重新打开' : '任务已完成') }, h(Icon, { name: 'check', size: 15 })), h('div', { className: 'lcw-row-main' }, h('div', { className: 'lcw-row-title', style: { textDecoration: t.status === '已完成' ? 'line-through' : 'none', color: t.status === '已完成' ? 'var(--dsw-alias-label-tertiary)' : undefined, whiteSpace: 'normal' } }, t.title), h('div', { className: 'lcw-row-sub' }, h('select', { className: 'lcw-select lcw-select-sm', value: t.status, 'aria-label': '任务状态', disabled: busy, onChange: (e) => act(() => window.__lcwApi.execute('task.setStatus', { id: t.id, status: e.target.value }), '任务状态已更新') }, ...TASK_STATUSES.map((s) => h('option', { key: s, value: s }, s))), h(Tag, { tone: priorityTone(t.priority) }, `${t.priority}优先`), t.due ? h('span', null, `截止 ${t.due}`) : null, t.assignee ? h('span', null, t.assignee) : null, m ? h('button', { type: 'button', className: 'lcw-linkbtn', style: { fontSize: 12 }, onClick: () => openMatter(m.id, 'tasks') }, m.name) : null), t.detail ? h('div', { className: 'lcw-tl-detail' }, t.detail) : null), h('div', { className: 'lcw-row-actions' }, h(IconBtn, { icon: 'edit', label: '编辑任务', disabled: busy, onClick: () => openModal({ type: 'record', kind: 'task', initial: t }) }), h(IconBtn, { icon: 'trash', label: '删除任务', danger: true, disabled: busy, onClick: () => openModal({ type: 'confirmDelete', kind: 'task', record: t, name: t.title }) }))); })))));
    }

    /* ───────────── 资料中心 ───────────── */
    function DocsView({ snap, openModal, openMatter, act, busy, notify }) {
      const [category, setCategory] = useState('全部'); const [query, setQuery] = useState(''); const [matterFilter, setMatterFilter] = useState('all');
      const counts = {}; for (const d of snap.docs) counts[d.category] = (counts[d.category] || 0) + 1;
      const cats = ['全部', ...DOC_CATEGORIES.filter((c) => counts[c])];
      const list = snap.docs.filter((d) => (category === '全部' || d.category === category) && (matterFilter === 'all' || d.matterId === matterFilter) && (!query || [d.title, d.summary, d.path, ...(d.tags || []), ...(d.evidence && d.evidence.no ? [d.evidence.no] : [])].join(' ').toLowerCase().includes(query.toLowerCase())));
      return h('div', { className: 'lcw-inner' },
        h(PageHeader, { title: '资料与证据目录', subtitle: '按项目汇总全部资料元数据：证据的属性（编号、来源、形式、证明目的、质证状态）、文书版本与本地路径。工作台不会读取或改动文件内容，也不会推断证据真实性。', actions: [h(Btn, { variant: 'outline', icon: 'folder', disabled: snap.matters.length === 0, onClick: () => openModal({ type: 'scan' }) }, '扫描案卷目录'), h(Btn, { variant: 'primary', icon: 'plus', disabled: snap.matters.length === 0, onClick: () => openModal({ type: 'record', kind: 'doc' }) }, '登记资料')] }),
        h('div', { className: 'lcw-toolbar' }, h('div', { className: 'lcw-searchbox' }, h(Icon, { name: 'search', size: 15 }), h('input', { className: 'lcw-input', placeholder: '搜索名称、摘要、路径、标签、证据编号…', value: query, onChange: (e) => setQuery(e.target.value), 'aria-label': '搜索资料' })), h('select', { className: 'lcw-select', style: { width: 'auto', minWidth: 170 }, value: matterFilter, onChange: (e) => setMatterFilter(e.target.value), 'aria-label': '按项目筛选' }, h('option', { value: 'all' }, '全部项目'), ...snap.matters.map((m) => h('option', { key: m.id, value: m.id }, `${m.code} · ${m.name}`))), h('div', { className: 'lcw-pills', role: 'group', 'aria-label': '按分类筛选' }, ...cats.map((c) => h('button', { key: c, type: 'button', className: 'lcw-pill', 'aria-pressed': category === c, onClick: () => setCategory(c) }, c, c !== '全部' ? h('small', null, counts[c]) : null)))),
        snap.docs.length === 0 ? h('div', { className: 'lcw-card' }, h('div', { className: 'lcw-empty-hero' }, h('div', { className: 'lcw-empty-art' }, h(Icon, { name: 'file', size: 32 })), h('h3', null, '资料库尚未登记内容'), h('p', null, '在项目中填写案卷目录后点击“扫描案卷目录”，即可把已有文件的名称、路径、大小与时间登记到对应项目；也可以手工登记单份文书或证据。'), h(Btn, { variant: 'primary', icon: 'folder', disabled: snap.matters.length === 0, onClick: () => openModal({ type: 'scan' }) }, '扫描案卷目录'))) :
          list.length === 0 ? h('div', { className: 'lcw-card' }, h(Empty, { title: '没有符合条件的资料', text: '尝试更换分类、项目或搜索词。' })) : h('div', { className: 'lcw-doc-grid' }, ...list.map((d) => { const m = snap.matters.find((x) => x.id === d.matterId); return h('div', { key: d.id, className: 'lcw-doc-card' },
            h('div', { style: { display: 'flex', alignItems: 'flex-start', gap: 8 } }, h('div', { className: 'lcw-skill-ico' }, h(Icon, { name: d.category === '证据' ? 'shield' : d.category === '合同' ? 'book' : 'file', size: 15 })), h('div', { style: { flex: 1, minWidth: 0 } }, h('div', { className: 'lcw-doc-name', title: d.title }, d.title), h('div', { className: 'lcw-fine', style: { marginTop: 2 } }, `${fmtSize(d.size)}${d.pages ? ` · ${d.pages} 页` : ''}${d.version ? ` · ${d.version}` : ''}`)), h('div', { className: 'lcw-row-actions' }, h(IconBtn, { icon: 'edit', label: '编辑资料', disabled: busy, onClick: () => openModal({ type: 'record', kind: 'doc', initial: d }) }), h(IconBtn, { icon: 'trash', label: '删除资料登记', danger: true, disabled: busy, onClick: () => openModal({ type: 'confirmDelete', kind: 'doc', record: d, name: d.title }) }))),
            h('div', { className: 'lcw-tags' }, h(Tag, { tone: d.category === '证据' ? 'info' : 'neutral' }, d.category), h(Tag, { tone: statusTone(d.status) }, d.status), d.confidentiality === '绝密' ? h(Tag, { tone: 'danger' }, '绝密') : null, ...(d.tags || []).slice(0, 3).map((t) => h(Tag, { key: t, tone: 'outline' }, t))),
            d.category === '证据' && d.evidence && (d.evidence.no || d.evidence.purpose) ? h('div', { className: 'lcw-fine', style: { lineHeight: '19px' } }, d.evidence.no ? h('strong', { style: { fontWeight: 500, color: 'var(--dsw-alias-label-secondary)' } }, d.evidence.no) : null, d.evidence.no ? ' · ' : '', `${d.evidence.form} · 质证状态：${d.evidence.admitted}`, d.evidence.purpose ? h('div', { style: { marginTop: 2 } }, `证明目的：${d.evidence.purpose}`) : null, d.evidence.objection ? h('div', null, `对方质证意见：${d.evidence.objection}`) : null) : null,
            d.summary ? h('div', { className: 'lcw-fine', style: { color: 'var(--dsw-alias-label-secondary)' } }, d.summary) : null,
            d.path ? h('span', { className: 'lcw-path', title: d.path }, d.path) : null,
            h('div', { style: { display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap', marginTop: 'auto', paddingTop: 3 } }, m ? h('button', { type: 'button', className: 'lcw-linkbtn', style: { fontSize: 12, marginRight: 'auto', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 150 }, title: m.name, onClick: () => openMatter(m.id, 'docs') }, m.name) : h('span', { style: { marginRight: 'auto' } }), d.path && isAbsoluteLocalPath(d.path) ? h(Btn, { variant: 'ghost', size: 'sm', icon: 'external', onClick: () => window.__lcwApi.openPath(d.path, notify) }, '打开') : null, d.path ? h(Btn, { variant: 'ghost', size: 'sm', icon: 'copy', onClick: () => { copyText(d.path); notify('本地路径已复制'); } }, d.path && !isAbsoluteLocalPath(d.path) ? '复制相对路径' : '复制路径') : null)); })));
    }

    /* ───────────── 知识与依据 ───────────── */
    function ArticleBlock({ a }) {
      const tone = a.verified ? 'var(--lcw-ok)' : 'var(--lcw-warn)';
      const metaParts = [];
      if (a.tool) metaParts.push(`核验工具：${a.tool}`);
      if (a.effectiveDate) metaParts.push(`施行日期 ${a.effectiveDate}`);
      if (a.docType) metaParts.push(a.docType);
      if (a.issuer) metaParts.push(a.issuer);
      if (a.status) metaParts.push(`语料状态 ${a.status}`);
      return h('div', { className: 'lcw-article', style: { borderLeftColor: tone } },
        h('div', { className: 'lcw-article-title' },
          h(Icon, { name: 'scale', size: 14 }),
          `${a.law} ${a.article}`,
          a.verified ? h(Tag, { tone: 'success' }, '工具已核验') : h(Tag, { tone: 'warning' }, '待核验'),
          a.validity && a.validity.status ? h(Tag, { tone: a.validity.status === '现行有效' ? 'info' : 'warning' }, a.validity.status) : null,
          a.verifiedAt ? h('span', { className: 'lcw-fine', style: { fontWeight: 400, marginLeft: 'auto' } }, `核验于 ${fmtDate(a.verifiedAt, true)}`) : null),
        a.text ? h('div', { className: 'lcw-article-text' }, a.text) : null,
        a.validity && a.validity.reason ? h('div', { className: 'lcw-fine', style: { marginTop: 6 } }, `有效性说明：${a.validity.reason}`) : null,
        metaParts.length ? h('div', { className: 'lcw-fine', style: { marginTop: 6, display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' } },
          metaParts.join(' · '),
          a.sourceUrl ? h('button', { type: 'button', className: 'lcw-linkbtn', style: { fontSize: 11 }, onClick: () => window.open(a.sourceUrl, '_blank', 'noopener,noreferrer') }, '查看语料记录的来源链接 ↗') : null) : null);
    }

    function ResearchCard({ r, m, openModal, openMatter, busy }) {
      const articles = r.articles || [];
      const cases = r.cases || [];
      const sources = r.sources || [];
      const report = r.report;
      return h('section', { className: 'lcw-card' },
        h('div', { className: 'lcw-card-head', style: { alignItems: 'flex-start' } },
          h('div', { style: { minWidth: 0 } },
            h('div', { style: { display: 'flex', gap: 7, alignItems: 'center', flexWrap: 'wrap' } },
              h(Tag, { tone: statusTone(r.status) }, r.status),
              m ? h('button', { type: 'button', className: 'lcw-linkbtn', style: { fontSize: 12 }, onClick: () => openMatter(m.id, 'research') }, `${m.code} · ${m.name}`) : h('span', { className: 'lcw-fine' }, '未归属项目'),
              h('span', { className: 'lcw-fine' }, `把握程度 ${r.confidence} · ${relTime(r.updatedAt)}`)),
            h('h2', { className: 'lcw-card-title', style: { fontSize: 15, lineHeight: '23px', marginTop: 6, whiteSpace: 'normal', display: 'block' } }, r.question),
            h('div', { className: 'lcw-fine', style: { marginTop: 3 } }, `方法：${r.method || '未记录'}`)),
          h('div', { className: 'lcw-row-actions' },
            h(IconBtn, { icon: 'edit', label: '编辑研究条目', disabled: busy, onClick: () => openModal({ type: 'record', kind: 'research', initial: r }) }),
            h(IconBtn, { icon: 'trash', label: '删除研究条目', danger: true, disabled: busy, onClick: () => openModal({ type: 'confirmDelete', kind: 'research', record: r, name: r.question }) }))),
        r.findings ? h('p', { style: { margin: '0 0 8px', fontSize: 14, lineHeight: '23px', whiteSpace: 'pre-wrap' } }, r.findings) : null,
        articles.map((a, i) => h(ArticleBlock, { key: i, a })),
        cases.map((c, i) => h('div', { key: `c${i}`, className: 'lcw-article', style: { borderLeftColor: c.verified ? 'var(--lcw-ok)' : 'var(--lcw-warn)' } },
          h('div', { className: 'lcw-article-title' }, c.caseNumber || '类案', c.court ? ` · ${c.court}` : '', c.verified ? h(Tag, { tone: 'success' }, '已核验') : h(Tag, { tone: 'warning' }, '待核验')),
          c.gist ? h('div', { className: 'lcw-article-text' }, c.gist) : null)),
        sources.length ? h('div', { className: 'lcw-fine', style: { marginTop: 7, wordBreak: 'break-all' } }, `来源：${sources.join(' · ')}`) : null,
        report ? h('details', { style: { marginTop: 9 } },
          h('summary', { className: 'lcw-fine', style: { cursor: 'pointer' } }, `查看引用核验原始报告（检出引用 ${report.citations_found ?? 0}，缺陷 ${report.defects ?? 0}：P0 ${report.p0 ?? 0} / P1 ${report.p1 ?? 0}）`),
          h('pre', { className: 'lcw-code', style: { marginTop: 6, maxHeight: 280 } }, JSON.stringify(report, null, 2))) : null);
    }

    function NoteCard({ n, m, openModal, openMatter, busy }) {
      return h('article', { key: n.id, className: 'lcw-card', style: { padding: '15px 18px' } },
        h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: n.content ? 8 : 0 } },
          h(Tag, { tone: 'neutral' }, n.kind),
          h('strong', { style: { fontSize: 14, fontWeight: 500 } }, n.title),
          m ? h('button', { type: 'button', className: 'lcw-linkbtn', style: { fontSize: 12 }, onClick: () => openMatter(m.id, 'notes') }, m.name) : null,
          h('span', { className: 'lcw-fine' }, fmtDate(n.date)),
          h('div', { className: 'lcw-row-actions', style: { marginLeft: 'auto' } },
            h(IconBtn, { icon: 'edit', label: '编辑笔记', disabled: busy, onClick: () => openModal({ type: 'record', kind: 'note', initial: n }) }),
            h(IconBtn, { icon: 'trash', label: '删除笔记', danger: true, disabled: busy, onClick: () => openModal({ type: 'confirmDelete', kind: 'note', record: n, name: n.title }) }))),
        n.content ? h('div', { className: 'lcw-tl-detail', style: { fontSize: 14, lineHeight: '24px', marginTop: 0 } }, n.content) : null);
    }

    function KnowledgeView({ snap, openModal, openMatter, busy, act }) {
      const [mode, setMode] = useState('research');
      const [matterFilter, setMatterFilter] = useState('all');
      const [query, setQuery] = useState('');
      const needle = query.trim().toLowerCase();
      const research = snap.research.filter((r) => {
        if (matterFilter !== 'all' && r.matterId !== matterFilter) return false;
        if (!needle) return true;
        const hay = [r.question, r.findings, r.method, ...(r.articles || []).map((a) => `${a.law} ${a.article} ${a.text}`), ...(r.sources || [])].join(' ').toLowerCase();
        return hay.includes(needle);
      });
      const notes = snap.notes.filter((n) => {
        if (matterFilter !== 'all' && n.matterId !== matterFilter) return false;
        return !needle || `${n.title} ${n.content}`.toLowerCase().includes(needle);
      });
      const prompts = {
        search: '请作为律师助手，使用 lawbench_verify 与 cn-law-corpus 帮我核验一个法律问题。请先读取工作台简报，然后询问我具体问题。',
        lookup: '请作为律师助手，使用 lawbench_verify 核验一条法条并保存到工作台。请先读取工作台简报，然后询问我要核验的法规和条号。',
      };
      const headerActions = [
        h(Btn, { key: 'agent', variant: 'outline', icon: 'sparkles', onClick: () => window.__lcwApi.startLawyerSession(null, prompts.search) }, '让律师助手做检索'),
        h(Btn, { key: 'add', variant: 'primary', icon: 'plus', disabled: snap.matters.length === 0, onClick: () => openModal({ type: 'record', kind: mode === 'notes' ? 'note' : 'research' }) }, mode === 'notes' ? '新增笔记' : '新增研究笔记'),
      ];
      const tabs = h('div', { className: 'lcw-pills', role: 'group', 'aria-label': '知识类型' },
        h('button', { type: 'button', className: 'lcw-pill', 'aria-pressed': mode === 'research', onClick: () => setMode('research') }, h(Icon, { name: 'book', size: 13 }), '检索与依据', h('small', null, snap.research.length)),
        h('button', { type: 'button', className: 'lcw-pill', 'aria-pressed': mode === 'notes', onClick: () => setMode('notes') }, h(Icon, { name: 'edit', size: 13 }), '办案笔记', h('small', null, snap.notes.length)));
      const toolbar = h('div', { className: 'lcw-toolbar' }, tabs,
        h('div', { className: 'lcw-searchbox' }, h(Icon, { name: 'search', size: 15 }), h('input', { className: 'lcw-input', placeholder: '搜索问题、法条、结论、笔记…', value: query, onChange: (e) => setQuery(e.target.value), 'aria-label': '搜索知识库' })),
        h('select', { className: 'lcw-select', style: { width: 'auto', minWidth: 170 }, value: matterFilter, onChange: (e) => setMatterFilter(e.target.value), 'aria-label': '按项目筛选' },
          h('option', { value: 'all' }, '全部项目'),
          snap.matters.map((m) => h('option', { key: m.id, value: m.id }, `${m.code} · ${m.name}`))));
      let body;
      if (mode === 'research') {
        if (research.length === 0) {
          body = h('div', { className: 'lcw-card' }, h('div', { className: 'lcw-empty-hero' },
            h('div', { className: 'lcw-empty-art' }, h(Icon, { name: 'book', size: 32 })),
            h('h3', null, snap.research.length === 0 ? '还没有研究依据' : '没有符合条件的研究条目'),
            h('p', null, '在“律师助手”模式中让 Agent 调用 lawbench_verify.lookup 核验法条并入库，或手工记录研究问题与结论。每条核验结果会保留法规全称、条号、原文、来源与基准日。'),
            h(Btn, { variant: 'primary', icon: 'sparkles', onClick: () => window.__lcwApi.startLawyerSession(null, prompts.lookup) }, '让律师助手核验法条')));
        } else {
          body = h('div', { className: 'lcw-stack' }, research.map((r) => h(ResearchCard, { key: r.id, r, m: snap.matters.find((x) => x.id === r.matterId), openModal, openMatter, busy })));
        }
      } else if (notes.length === 0) {
        body = h('div', { className: 'lcw-card' }, h(Empty, { title: snap.notes.length === 0 ? '还没有办案笔记' : '没有符合条件的笔记', text: '记录会议纪要、庭审要点、沟通记录与办案思路。笔记是律师的工作记忆，不会自动成为法律依据。', action: h(Btn, { variant: 'outline', size: 'sm', icon: 'plus', disabled: snap.matters.length === 0, onClick: () => openModal({ type: 'record', kind: 'note' }) }, '新增笔记') }));
      } else {
        body = h('div', { className: 'lcw-stack' }, notes.map((n) => h(NoteCard, { key: n.id, n, m: snap.matters.find((x) => x.id === n.matterId), openModal, openMatter, busy })));
      }
      return h('div', { className: 'lcw-inner' },
        h(PageHeader, { title: '知识与依据', subtitle: '把研究命题、检索方法、已核验法条原文、参考来源与办案笔记沉淀在项目下。核验记录保留来源、基准日与工具告警；未核验的内容不会被包装成结论依据。', actions: headerActions }),
        toolbar,
        body);
    }

    /* ───────────── 团队与分配（合伙人视角） ───────────── */
    function CapabilityRows({ capabilities }) {
      if (!capabilities || capabilities.length === 0) return h('div', { className: 'lcw-fine' }, '尚未填写能力画像。编辑档案可添加“专业领域 × 熟练度 × 依据”。');
      return h('div', { className: 'lcw-rows' }, capabilities.map((cap) => h('div', { key: cap.area, className: 'lcw-cap' },
        h('span', { className: 'lcw-cap-dots', 'aria-hidden': true }, ...[1, 2, 3, 4, 5].map((n) => h('i', { key: n, className: n <= cap.level ? 'on' : '' }))),
        h('span', { className: 'lcw-cap-area' }, cap.area),
        h('span', { className: 'lcw-cap-level' }, `${CAPABILITY_LABELS[cap.level] || cap.level} · ${cap.level}/5${cap.years ? ` · ${cap.years} 年` : ''}`),
        cap.note ? h('span', { className: 'lcw-cap-note' }, `依据：${cap.note}`) : h('span', { className: 'lcw-cap-note lcw-fine' }, '未填写依据说明'))));
    }

    function MemberDetailModal({ member, snap, onClose, busy, openModal, openMatter, act }) {
      const works = activeWorksOf(member.id, snap);
      const supervisor = snap.members.find((m) => m.id === member.supervisorId);
      const openTasks = snap.tasks.filter((t) => TASK_OPEN.includes(t.status) && t.assignee === member.name);
      const endedCount = snap.assignments.filter((a) => a.memberId === member.id && a.status === '已结束').length;
      const w = member.workload || { loadPct: 0, capacityPct: member.capacityPct, remainingPct: member.capacityPct, state: 'normal', label: '正常' };
      const pct = Math.min(100, Math.round((w.loadPct / Math.max(1, w.capacityPct)) * 100));
      const info = [
        ['职级 / 身份', member.role], ['头衔 / 职务', member.title || '—'], ['部门 / 团队', member.department || '—'], ['在册状态', member.status], ['员工编号', member.employeeNo || '—'],
        ['执业/从业年限', `${member.practiceYears} 年`], ['案件产能', `${member.capacityPct}%`], ['当前负荷', `${w.loadPct}%（${w.label}），${w.remainingPct >= 0 ? `剩余 ${w.remainingPct}%` : `超出 ${-w.remainingPct}%`}`],
        ['入职/加入日期', member.joinedAt || '—'], ['指导律师 / 汇报对象', supervisor ? supervisor.name : '—'], ['办公室 / 城市', member.office || '—'], ['联系电话', member.contact || '—'], ['电子邮件', member.email || '—'],
        ['工作语言', (member.languages || []).join('、') || '—'], ['资格 / 证书', (member.certificates || []).join('、') || '—'], ['标签', (member.tags || []).join('、') || '—'],
      ];
      const taskSummary = openTasks.length === 0
        ? '未完成任务（按负责人姓名匹配）：0 项。负荷为账面分派比例之和，不等同于实际工时。'
        : `未完成任务（按负责人姓名匹配）：${openTasks.length} 项：${openTasks.slice(0, 5).map((t) => t.title).join('、')}${openTasks.length > 5 ? ' 等' : ''}。负荷为账面分派比例之和，不等同于实际工时。`;
      const footer = [
        h(Btn, { key: 'del', variant: 'danger', icon: 'trash', disabled: busy, onClick: () => openModal({ type: 'confirmDelete', kind: 'member', record: member, name: member.name }) }, '删除档案'),
        h('span', { key: 'sp', style: { flex: 1 } }),
        h(Btn, { key: 'c', variant: 'ghost', onClick: onClose }, '关闭'),
        h(Btn, { key: 'e', variant: 'primary', icon: 'edit', disabled: busy, onClick: () => openModal({ type: 'record', kind: 'member', initial: member }) }, '编辑档案与画像'),
      ];
      const head = h('div', { style: { display: 'flex', gap: 14, alignItems: 'flex-start', flexWrap: 'wrap' } },
        h('span', { className: 'lcw-avatar lg', 'aria-hidden': true }, memberInitials(member.name)),
        h('div', { style: { flex: 1, minWidth: 140 } },
          h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
            h('span', { style: { fontSize: 18, fontWeight: 600, lineHeight: '26px' } }, member.name),
            h(Tag, { tone: member.role === '合伙人' ? 'info' : 'outline' }, member.role),
            h(Tag, { tone: memberStatusTone(member.status) }, member.status)),
          h('div', { className: 'lcw-secondary', style: { fontSize: 13, marginTop: 3 } }, [member.title, member.department].filter(Boolean).join(' · ') || '未填写头衔与部门')),
        h('div', { style: { width: 160, flex: 'none' } },
          h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: 6, fontSize: 12, marginBottom: 4 } }, h('span', { className: 'lcw-secondary' }, '当前负荷'), h('strong', { style: { fontWeight: 600 } }, `${w.loadPct}% / ${w.capacityPct}%`)),
          h('div', { className: `lcw-meter state-${w.state}` }, h('i', { style: { width: `${pct}%` } })),
          h('div', { className: 'lcw-fine', style: { marginTop: 4 } }, `${w.label}${w.state === 'unavailable' ? '' : w.remainingPct >= 0 ? ` · 余量 ${w.remainingPct}%` : ` · 超出 ${-w.remainingPct}%`}`)));
      const basic = h('div', null,
        h('div', { className: 'lcw-section-label' }, '基本信息'),
        h('div', { className: 'lcw-kv' }, ...info.map(([k, v]) => h('div', { key: k, className: 'lcw-kv-item' },
          h('div', { className: 'lcw-kv-label' }, k), h('div', { className: 'lcw-kv-value', style: { fontSize: 13 } }, String(v))))));
      const narrative = [
        ['优势', member.strengths], ['待提升 / 培养方向', member.development], ['工作偏好与发展意愿', member.preferences], ['备注', member.notes],
      ].filter(([, text]) => Boolean(text));
      const profile = h('div', { className: 'lcw-detail-panel' },
        h('div', null,
          h('div', { className: 'lcw-section-label' }, '能力画像'),
          h('div', { className: 'lcw-card', style: { padding: '6px 12px', background: 'var(--dsw-alias-bg-layer-1)' } }, h(CapabilityRows, { capabilities: member.capabilities }))),
        ...narrative.map(([label, text]) => h('div', { key: label },
          h('div', { className: 'lcw-section-label' }, label),
          h('div', { style: { fontSize: 13, lineHeight: '21px', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' } }, text))));
      const workRows = works.map(({ assignment, matter }) => {
        const sub = `${matter.code} · ${matter.status} · ${matter.stage} · 分配于 ${assignment.assignedAt || '—'}${assignment.note ? ` · ${assignment.note}` : ''}`;
        return h('div', { key: assignment.id, className: 'lcw-krow' },
          h('div', { className: 'lcw-krow-main' },
            h('div', { className: 'lcw-krow-title' }, h('button', { type: 'button', className: 'lcw-linkbtn', style: { fontWeight: 500 }, onClick: () => { onClose(); openMatter(matter.id, 'team'); } }, matter.name)),
            h('div', { className: 'lcw-krow-sub' }, sub)),
          h(Tag, { tone: assignment.role === '牵头合伙人' || assignment.role === '主办律师' ? 'info' : 'neutral' }, assignment.role),
          h(Tag, { tone: 'outline' }, `投入 ${assignment.allocationPct}%`));
      });
      const workSection = h('div', null,
        h('div', { className: 'lcw-section-label' }, `在手案件（在任分工且项目进行中）· ${works.length} 项${endedCount ? ` · 另有 ${endedCount} 项已结束分工` : ''}`),
        works.length === 0 ? h('div', { className: 'lcw-fine' }, '当前没有进行中的在手案件。') : h('div', { className: 'lcw-rows' }, ...workRows));
      const body = h('div', { className: 'lcw-detail-panel' },
        head,
        h('div', { className: 'lcw-grid-2', style: { gap: '14px 22px' } }, basic, profile),
        workSection,
        h('div', { className: 'lcw-fine' }, taskSummary));
      return h(Modal, { title: '人员档案', subtitle: '能力画像是工作台中的档案记录，不是对律师能力的自动定论。', onClose, wide: true, footer }, body);
    }

    function AssignModal({ config = {}, snap, onClose, act, busy }) {
      const existing = config.existing || null;
      const editing = Boolean(existing);
      const activeMatters = snap.matters.filter((m) => m.active);
      const initialMatter = existing ? existing.matterId : (config.matterId || (activeMatters[0] || snap.matters[0] || {}).id || '');
      const [matterId, setMatterId] = useState(initialMatter);
      const [memberId, setMemberId] = useState(existing ? existing.memberId : (config.memberId || ''));
      const [role, setRole] = useState(existing ? existing.role : (config.role || '主办律师'));
      const [allocationPct, setAllocationPct] = useState(existing ? existing.allocationPct : (config.role ? ROLE_DEFAULT_PCT[config.role] : ROLE_DEFAULT_PCT['主办律师']));
      const [status, setStatus] = useState(existing ? existing.status : '在任');
      const [note, setNote] = useState(existing ? existing.note : '');
      // initialSuggest 仅用于测试/预览时注入已取得的推荐结果；正常打开时为 null，由下方 effect 读取。
      const [suggest, setSuggest] = useState({ loading: false, data: config.initialSuggest || null, error: null });
      // 新增分工时，按所选项目与角色实时读取推荐人选（只读 RPC，不修改任何数据）。
      useEffect(() => {
        if (editing || !matterId) { setSuggest({ loading: false, data: null, error: null }); return undefined; }
        let alive = true;
        setSuggest({ loading: true, data: null, error: null });
        Promise.resolve().then(() => window.__lcwApi.execute('team.suggest', { matterId, assignmentRole: role, limit: 5 })).then(
          (data) => { if (alive) setSuggest({ loading: false, data, error: null }); },
          (error) => { if (alive) setSuggest({ loading: false, data: null, error: String(error && error.message ? error.message : error) }); },
        );
        return () => { alive = false; };
      }, [editing, matterId, role]);
      const selectedMember = snap.members.find((m) => m.id === memberId);
      const activeOnMatter = snap.assignments.filter((a) => a.matterId === matterId && a.status === '在任');
      const isAlreadyActive = activeOnMatter.some((a) => a.memberId === memberId && !(editing && a.id === existing.id));
      const currentLoad = selectedMember && selectedMember.workload ? selectedMember.workload.loadPct : 0;
      const projected = selectedMember ? Math.max(0, currentLoad - (editing && existing.status === '在任' ? existing.allocationPct : 0) + (status === '在任' ? Number(allocationPct || 0) : 0)) : null;
      const capacity = selectedMember ? selectedMember.capacityPct : 0;
      const over = projected !== null && status === '在任' && projected > capacity;
      const projectedState = projected === null ? 'normal' : projected > capacity ? 'overloaded' : projected >= capacity * 0.85 ? 'tight' : projected < capacity * 0.4 ? 'light' : 'normal';
      const pickCandidate = (cand) => { setMemberId(cand.memberId); };
      const submit = async (event) => {
        event.preventDefault();
        if (!matterId) { await act(async () => { throw new Error('请选择项目。'); }); return; }
        if (!memberId || !selectedMember) { await act(async () => { throw new Error('请选择一名成员（可从推荐中选用，或在下方手动选择）。'); }); return; }
        const pct = Number(allocationPct);
        if (!Number.isInteger(pct) || pct < 1 || pct > 100) { await act(async () => { throw new Error('计划投入应为 1–100 的整数百分比。'); }); return; }
        let result;
        if (editing) {
          const patch = { role, allocationPct: pct, status, note };
          if (status === '已结束' && existing.status !== '已结束') patch.endAt = snap.today;
          const ending = status === '已结束' && existing.status !== '已结束';
          result = await act(() => window.__lcwApi.execute('assignment.update', { id: existing.id, patch }), ending ? `已结束 ${selectedMember.name} 在本项目的分工` : `已更新 ${selectedMember.name} 的分工`);
        } else {
          result = await act(() => window.__lcwApi.execute('assignment.add', { matterId, memberId, role, allocationPct: pct, note }), (r) => `已分配：${selectedMember.name} 在「${(snap.matters.find((m) => m.id === matterId) || {}).name || ''}」担任 ${r.record.role}，计划投入 ${r.record.allocationPct}%`);
        }
        if (result) onClose();
      };
      const manualOptions = snap.members.filter((m) => (editing ? m.id === existing.memberId : !activeOnMatter.some((a) => a.memberId === m.id)));
      const footer = [
        h(Btn, { key: 'c', variant: 'ghost', type: 'button', onClick: onClose }, '取消'),
        h(Btn, { key: 's', variant: 'primary', icon: 'check', type: 'submit', form: 'lcw-assign-form', disabled: busy || !selectedMember || isAlreadyActive }, editing ? (status === '已结束' && existing.status !== '在任' ? '保存分工' : status === '已结束' ? '保存并结束分工' : '保存分工') : '确认分配'),
      ];
      const children = [];
      children.push(editing
        ? h(Field, { key: 'who', label: '项目 / 成员', full: true }, h('div', { className: 'lcw-card', style: { padding: '9px 12px', display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' } }, h('strong', { style: { fontWeight: 500, fontSize: 13 } }, selectedMember ? selectedMember.name : existing.memberId), selectedMember ? h(Tag, { tone: 'outline' }, selectedMember.role) : null, h('span', { className: 'lcw-secondary', style: { fontSize: 13 } }, (snap.matters.find((m) => m.id === existing.matterId) || {}).name || existing.matterId)))
        : h(Field, { key: 'matter', label: '分配到项目', required: true, full: true }, h('select', { className: 'lcw-select', value: matterId, onChange: (e) => { setMatterId(e.target.value); setMemberId(''); } }, ...snap.matters.map((m) => h('option', { key: m.id, value: m.id }, `${m.code} · ${m.name}${m.active ? '' : `（${m.status}）`}`)))));
      children.push(h(Field, { key: 'role', label: '分工角色', required: true }, h('select', { className: 'lcw-select', value: role, onChange: (e) => { setRole(e.target.value); if (!editing) setAllocationPct(ROLE_DEFAULT_PCT[e.target.value] || 20); } }, ...ASSIGNMENT_ROLES.map((r) => h('option', { key: r, value: r }, r)))));
      children.push(h(Field, { key: 'pct', label: '计划投入（%，1–100）', required: true, hint: '占该成员案件产能的比例，不是工时或计费比例。' }, h('input', { className: 'lcw-input', type: 'number', min: 1, max: 100, step: 1, required: true, value: allocationPct, onChange: (e) => setAllocationPct(e.target.value) })));
      if (editing) children.push(h(Field, { key: 'status', label: '分工状态', required: true, hint: '设为「已结束」后不再计入其负荷，并保留历史记录。' }, h('select', { className: 'lcw-select', value: status, onChange: (e) => setStatus(e.target.value) }, ...ASSIGNMENT_STATUSES.map((s) => h('option', { key: s, value: s }, s)))));
      if (!editing) {
        children.push(h('div', { key: 'member', className: 'lcw-field' }, h('label', null, '从在册成员中选择'), h('select', { className: 'lcw-select', value: memberId, onChange: (e) => setMemberId(e.target.value) }, h('option', { value: '' }, manualOptions.some((m) => ASSIGNABLE_MEMBER_STATUSES.includes(m.status)) ? '请选择（或从上方推荐中选用）' : '暂无在册可分配的成员'), ...manualOptions.map((m) => h('option', { key: m.id, value: m.id, disabled: !ASSIGNABLE_MEMBER_STATUSES.includes(m.status) || activeOnMatter.some((a) => a.memberId === m.id) }, `${m.name} · ${m.role}${m.status !== '在职' ? `（${m.status}）` : ''}${activeOnMatter.some((a) => a.memberId === m.id) ? ' · 已在本项目在任' : ''}`)))));
      }
      children.push(h(Field, { key: 'note', label: '备注（分工依据、侧重、期限）', full: true }, h('input', { className: 'lcw-input', value: note, placeholder: '例如：合伙人会议决定；侧重证据组织与庭审', onChange: (e) => setNote(e.target.value) })));
      if (!editing) {
        const suggestChildren = [];
        if (suggest.loading) suggestChildren.push(h('div', { key: 'loading', className: 'lcw-fine', style: { padding: '8px 2px' } }, '正在读取团队画像与负荷，生成推荐…'));
        if (suggest.error) suggestChildren.push(h('div', { key: 'err', className: 'lcw-banner lcw-banner-warn', style: { marginBottom: 0 } }, h(Icon, { name: 'alert', size: 16 }), h('div', { className: 'lcw-banner-body' }, `推荐暂时不可用：${suggest.error}。仍可在下方手动选择成员分配。`)));
        if (suggest.data) {
          const data = suggest.data;
          const areasText = data.requiredAreas.length ? data.requiredAreas.join('、') : '未标注';
          suggestChildren.push(h('div', { key: 'need', className: 'lcw-fine', style: { marginBottom: 7 } }, `所需领域：${areasText}${data.areasInferred ? '（由案由/标签推断，非项目明确标注）' : ''}。${data.recommendations.length ? '' : '当前没有可推荐的人选。'}`));
          data.recommendations.forEach((cand, index) => {
            const chosen = memberId === cand.memberId;
            suggestChildren.push(h('div', { key: cand.memberId, className: `lcw-cand ${index === 0 ? 'lead' : ''}` },
              h('div', { className: 'lcw-score', title: '参考评分（能力 65% + 负荷余量 25% + 职级匹配 10%）' }, h('b', null, String(cand.score)), h('span', null, '参考分')),
              h('div', { style: { flex: 1, minWidth: 0 } },
                h('div', { style: { display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' } }, h('strong', { style: { fontSize: 14, fontWeight: 600 } }, cand.name), h(Tag, { tone: 'outline' }, `${cand.role}${cand.title ? ` · ${cand.title}` : ''}`), index === 0 ? h(Tag, { tone: 'info' }, '综合首选') : null, chosen ? h(Tag, { tone: 'success' }, '已选用') : null),
                ...cand.reasons.slice(0, 3).map((reason, i) => h('div', { key: `r${i}`, style: { fontSize: 12, lineHeight: '19px', marginTop: 3, color: 'var(--dsw-alias-label-secondary)' } }, `· ${reason}`)),
                ...cand.warnings.map((warn, i) => h('div', { key: `w${i}`, style: { fontSize: 12, lineHeight: '19px', marginTop: 3, display: 'flex', gap: 5, alignItems: 'flex-start' } }, h(Icon, { name: 'alert', size: 13, style: { marginTop: 3 } }), h('span', null, warn))),
                chosen ? h('div', { className: 'lcw-fine', style: { marginTop: 5 } }, `已在下方选用；默认计划投入 ${ROLE_DEFAULT_PCT[role] || 20}%，可按需修改。`) : null),
              h(Btn, { variant: chosen ? 'outline' : 'primary', size: 'sm', type: 'button', icon: chosen ? 'check' : undefined, onClick: () => pickCandidate(cand) }, chosen ? '已选用' : '选用')));
          });
          if (data.excluded && data.excluded.length) suggestChildren.push(h('div', { key: 'excluded', className: 'lcw-fine', style: { marginTop: 6 } }, `未列入推荐：${data.excluded.map((x) => `${x.name}（${x.reason}）`).join('、')}`));
          suggestChildren.push(h('div', { key: 'disc', className: 'lcw-fine', style: { marginTop: 7, lineHeight: '18px' } }, data.disclaimer));
        }
        children.push(h('div', { key: 'suggest', className: 'lcw-cap-editor', style: { marginTop: 2 } },
          h('div', { className: 'lcw-form-section', style: { paddingTop: 0, display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' } }, h(Icon, { name: 'sparkles', size: 15 }), '推荐人选（参考）', h('span', { className: 'lcw-fine', style: { fontWeight: 400 } }, `按项目需求领域、能力画像、当前负荷与职级综合排序 · 拟任 ${role}`)),
          ...suggestChildren));
      }
      if (selectedMember) {
        const remainText = projected > capacity ? `超出产能 ${projected - capacity}%` : `余量 ${capacity - projected}%`;
        const afterText = status === '在任' ? ` 本次调配后预计负荷 ${projected}%（${WORKLOAD_LABELS[projectedState] || ''}），${remainText}。` : ' 分工设为已结束，不计入负荷。';
        children.push(h('div', { key: 'proj', className: 'lcw-banner lcw-banner-info', style: { gridColumn: '1/-1', marginBottom: 0 } }, h(Icon, { name: 'gauge', size: 16 }), h('div', { className: 'lcw-banner-body' }, h('strong', null, `${selectedMember.name}（${selectedMember.role}）`), ` 当前负荷 ${currentLoad}% / 产能 ${capacity}%${editing ? `，其中本项目原投入 ${existing.allocationPct}%（${existing.status}）` : ''}。`, afterText)));
      }
      if (over) children.push(h('div', { key: 'over', className: 'lcw-banner lcw-banner-warn', style: { gridColumn: '1/-1', marginBottom: 0 } }, h(Icon, { name: 'alert', size: 16 }), h('div', { className: 'lcw-banner-body' }, projected > 100 ? `调配后将严重超载（${projected}% / ${capacity}%）。` : `调配后将超载（${projected}% / ${capacity}%）。`, ' 仍可保存，但请确认该律师是否确有足够时间，或考虑改派他人、降低投入比例。')));
      if (isAlreadyActive) children.push(h('div', { key: 'dupe', className: 'lcw-banner lcw-banner-danger', style: { gridColumn: '1/-1', marginBottom: 0 } }, h(Icon, { name: 'alert', size: 17 }), h('div', { className: 'lcw-banner-body' }, '该成员已在本项目有其他在任分工。请在项目“团队”页签编辑现有分工，而不是重复分配。')));
      if (!editing && snap.members.length === 0) children.push(h('div', { key: 'nomember', className: 'lcw-banner lcw-banner-info', style: { gridColumn: '1/-1', marginBottom: 0 } }, h(Icon, { name: 'users', size: 17 }), h('div', { className: 'lcw-banner-body' }, '团队里还没有成员档案。请先关闭本窗口，到“团队与分配”页新建成员并填写能力画像，再回来分配。')));
      return h(Modal, { title: editing ? '调整办案分工' : '分配人员', subtitle: editing ? '调整角色、投入比例或结束分工；已结束的分工不再计入负荷。' : '由你（合伙人/管理者）分配；保存后立即生效，并写入项目的“人员调配”进展。', onClose, wide: true, footer }, h('form', { id: 'lcw-assign-form', className: 'lcw-form-grid', onSubmit: submit }, ...children));
    }

    function TeamView({ snap, act, busy, openModal, openMatter }) {
      const [query, setQuery] = useState(''); const [roleFilter, setRoleFilter] = useState('all'); const [areaFilter, setAreaFilter] = useState('all'); const [availableOnly, setAvailableOnly] = useState(false);
      const [detailId, setDetailId] = useState(null); const [assignOpen, setAssignOpen] = useState(false);
      const members = snap.members;
      const onRoster = members.filter((m) => m.status !== '已离职');
      const stateOf = (m) => (m.workload || {}).state || 'normal';
      const counts = { total: onRoster.length, available: onRoster.filter((m) => ['light', 'normal'].includes(stateOf(m))).length, tight: members.filter((m) => stateOf(m) === 'tight').length, overloaded: members.filter((m) => stateOf(m) === 'overloaded').length, unavailable: onRoster.filter((m) => stateOf(m) === 'unavailable').length };
      const activeMatters = snap.matters.filter((m) => m.active);
      const assignedIds = new Set(snap.assignments.filter((a) => a.status === '在任').map((a) => a.matterId));
      const unassigned = activeMatters.filter((m) => !assignedIds.has(m.id));
      const withoutLead = activeMatters.filter((m) => assignedIds.has(m.id) && !snap.assignments.some((a) => a.matterId === m.id && a.status === '在任' && ['牵头合伙人', '主办律师'].includes(a.role)));
      const needle = query.trim().toLowerCase();
      const list = members.filter((m) => {
        if (roleFilter !== 'all' && m.role !== roleFilter) return false;
        if (areaFilter !== 'all' && !(m.capabilities || []).some((c) => c.area === areaFilter)) return false;
        if (availableOnly && !['light', 'normal'].includes(stateOf(m))) return false;
        if (needle && ![m.name, m.title, m.department, ...(m.tags || []), ...(m.capabilities || []).map((c) => c.area)].join(' ').toLowerCase().includes(needle)) return false;
        return true;
      });
      const detail = detailId ? members.find((m) => m.id === detailId) : null;
      const openAssign = (cfg) => { setAssignOpen(cfg || true); };
      const quickAssign = (matterId) => openAssign({ matterId });
      const headerActions = [h(Btn, { key: 'assign', variant: 'outline', icon: 'user', disabled: activeMatters.length === 0 || members.filter((m) => ASSIGNABLE_MEMBER_STATUSES.includes(m.status)).length === 0, onClick: () => openAssign({}) }, '分配人员'), h(Btn, { key: 'add', variant: 'primary', icon: 'plus', onClick: () => openModal({ type: 'record', kind: 'member' }) }, '新增成员')];
      const statCards = h('div', { className: 'lcw-stats' },
        h(Stat, { label: '在册成员', value: counts.total, note: `含试用/休假 · 可分配 ${members.filter((m) => ASSIGNABLE_MEMBER_STATUSES.includes(m.status)).length} 人`, icon: 'users', tone: 'accent' }),
        h(Stat, { label: '可承接（空闲/正常）', value: counts.available, note: `余量 ≥ 15% 产能 · 休假 ${counts.unavailable} 人`, icon: 'check' }),
        h(Stat, { label: '较满 / 超载', value: `${counts.tight} / ${counts.overloaded}`, note: '较满 ≥ 85% 产能；超载 > 100%', icon: 'gauge', tone: counts.overloaded > 0 ? 'danger' : counts.tight > 0 ? 'warn' : undefined }),
        h(Stat, { label: '待分配进行中项目', value: unassigned.length, note: `${activeMatters.length} 个进行中 · ${withoutLead.length} 个缺牵头/主办`, icon: 'folder', tone: unassigned.length > 0 || withoutLead.length > 0 ? 'warn' : undefined }));
      const alerts = h('div', null,
        unassigned.length > 0 ? h('div', { className: 'lcw-banner lcw-banner-warn' }, h(Icon, { name: 'users', size: 17 }), h('div', { className: 'lcw-banner-body' }, h('strong', null, `${unassigned.length} 个进行中的项目还没有分配任何人员：`), h('div', { className: 'lcw-tags', style: { marginTop: 6 } }, ...unassigned.map((m) => h('button', { key: m.id, type: 'button', className: 'lcw-btn lcw-btn-outline lcw-btn-sm', onClick: () => quickAssign(m.id) }, h(Icon, { name: 'plus', size: 13 }), `${m.code} · ${m.name}${m.priority === '高' ? '（高优先）' : ''}`))))) : null,
        withoutLead.length > 0 ? h('div', { className: 'lcw-banner lcw-banner-info' }, h(Icon, { name: 'alert', size: 17 }), h('div', { className: 'lcw-banner-body' }, h('strong', null, `${withoutLead.length} 个项目已有人手但缺少牵头合伙人或主办律师：`), h('div', { className: 'lcw-tags', style: { marginTop: 6 } }, ...withoutLead.map((m) => h('button', { key: m.id, type: 'button', className: 'lcw-btn lcw-btn-outline lcw-btn-sm', onClick: () => openMatter(m.id, 'team') }, `${m.code} · ${m.name}`))))) : null);
      const toolbar = h('div', { className: 'lcw-toolbar' },
        h('div', { className: 'lcw-searchbox' }, h(Icon, { name: 'search', size: 15 }), h('input', { className: 'lcw-input', placeholder: '搜索姓名、头衔、部门、专长领域、标签…', value: query, onChange: (e) => setQuery(e.target.value), 'aria-label': '搜索成员' })),
        h('select', { className: 'lcw-select', style: { width: 'auto', minWidth: 130 }, value: roleFilter, onChange: (e) => setRoleFilter(e.target.value), 'aria-label': '按职级筛选' }, h('option', { value: 'all' }, '全部职级'), ...MEMBER_ROLES.map((r) => h('option', { key: r, value: r }, r))),
        h('select', { className: 'lcw-select', style: { width: 'auto', minWidth: 150 }, value: areaFilter, onChange: (e) => setAreaFilter(e.target.value), 'aria-label': '按专业领域筛选' }, h('option', { value: 'all' }, '全部专业领域'), ...PRACTICE_AREAS.map((a) => h('option', { key: a, value: a }, a))),
        h('label', { className: 'lcw-check', style: { height: 34, whiteSpace: 'nowrap' } }, h('input', { type: 'checkbox', checked: availableOnly, onChange: (e) => setAvailableOnly(e.target.checked) }), '仅看可承接'));
      let body;
      if (members.length === 0) {
        body = h('div', { className: 'lcw-card' }, h('div', { className: 'lcw-empty-hero' },
          h('div', { className: 'lcw-empty-art' }, h(Icon, { name: 'users', size: 32 })),
          h('h3', null, '还没有团队成员档案'),
          h('p', null, '站在合伙人视角管理团队：为每位律师建立档案与能力画像（专业领域、熟练度与依据），登记其办案分工与计划投入，工作台会自动汇总每人的负荷、在手案件与待办提醒，并为项目推荐合适人选。也可以让律师助手批量导入成员 JSON。'),
          h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' } }, h(Btn, { variant: 'primary', icon: 'plus', onClick: () => openModal({ type: 'record', kind: 'member' }) }, '新增第一位成员'), h(Btn, { variant: 'outline', icon: 'sparkles', onClick: () => window.__lcwApi.startLawyerSession(null, '请作为律师助手，帮我在工作台里建立团队成员档案与能力画像，并演示如何为项目分配合适的人选。请先加载 lawyer-team 与 lawbench-data 技能，读取团队总览，再询问我要录入哪些成员信息。') }, '让律师助手协助建档与推荐'))));
      } else if (list.length === 0) {
        body = h('div', { className: 'lcw-card' }, h(Empty, { title: '没有符合条件的成员', text: '试试更换职级、专业领域筛选，或取消“仅看可承接”。' }));
      } else {
        body = h('div', { className: 'lcw-member-grid' }, ...list.map((m) => {
          const w = m.workload || { loadPct: 0, capacityPct: m.capacityPct, remainingPct: m.capacityPct, state: 'normal', label: '正常' };
          const pct = Math.min(100, Math.round((w.loadPct / Math.max(1, w.capacityPct)) * 100));
          const works = activeWorksOf(m.id, snap);
          const caps = (m.capabilities || []).slice(0, 4);
          const openTasks = snap.tasks.filter((t) => TASK_OPEN.includes(t.status) && t.assignee === m.name);
          const workIds = new Set(works.map((x) => x.matter.id));
          const urgent = snap.deadlines.filter((d) => d.status === '待办' && workIds.has(d.matterId) && (d.urgency === 'overdue' || d.urgency === 'soon'));
          return h('div', { key: m.id, className: `lcw-member-card ${m.status === '已离职' ? 'dim' : ''}`, style: { cursor: 'default' } },
            h('div', { className: 'lcw-member-top' },
              h('span', { className: 'lcw-avatar', 'aria-hidden': true }, memberInitials(m.name)),
              h('div', { style: { flex: 1, minWidth: 0 } },
                h('div', { style: { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' } }, h('span', { className: 'lcw-member-name' }, m.name), h(Tag, { tone: m.role === '合伙人' ? 'info' : 'outline' }, m.role), h(Tag, { tone: memberStatusTone(m.status) }, m.status)),
                h('div', { className: 'lcw-member-sub', title: [m.title, m.department].filter(Boolean).join(' · ') }, [m.title, m.department].filter(Boolean).join(' · ') || `${m.practiceYears} 年从业经验`)),
              h('div', { style: { display: 'flex', gap: 2, flex: 'none' } }, h(IconBtn, { icon: 'edit', label: `编辑 ${m.name} 的档案`, disabled: busy, onClick: () => openModal({ type: 'record', kind: 'member', initial: m }) }), h(IconBtn, { icon: 'trash', label: `删除 ${m.name} 的档案`, danger: true, disabled: busy, onClick: () => openModal({ type: 'confirmDelete', kind: 'member', record: m, name: m.name }) }))),
            h('div', null,
              h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, marginBottom: 5, flexWrap: 'wrap' } }, h('span', { style: { fontSize: 12, fontWeight: 500 } }, `负荷 ${w.loadPct}% / 产能 ${w.capacityPct}%`), h(Tag, { tone: workStateTone(w.state) }, w.state === 'unavailable' ? (m.status === '休假' ? '休假 · 暂不可分配' : m.status === '已离职' ? '已离职' : m.capacityPct === 0 ? '产能为 0' : '不可分配') : `${w.label} · ${w.remainingPct >= 0 ? `余量 ${w.remainingPct}%` : `超出 ${-w.remainingPct}%`}`)),
              h('div', { className: `lcw-meter state-${w.state}`, role: 'progressbar', 'aria-label': `${m.name} 当前负荷 ${w.loadPct}% / 产能 ${w.capacityPct}%`, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': pct }, h('i', { style: { width: `${pct}%` } })),
              h('div', { className: 'lcw-fine', style: { marginTop: 4 } }, `${w.activeMatters} 个在手案件 · ${m.practiceYears} 年从业${m.languages && m.languages.length ? ` · ${m.languages.join('/')}` : ''}`)),
            caps.length ? h('div', { className: 'lcw-tags' }, ...caps.map((c) => h(Tag, { key: c.area, tone: c.level >= 4 ? 'info' : c.level >= 3 ? 'outline' : 'neutral', title: c.note ? `依据：${c.note}` : '未填写依据' }, `${c.area} · ${CAPABILITY_LABELS[c.level] || c.level}${c.level >= 4 ? ` ${c.level}/5` : ''}`)), (m.capabilities || []).length > 4 ? h('span', { className: 'lcw-fine' }, `+${m.capabilities.length - 4}`) : null) : h('div', { className: 'lcw-fine' }, '尚未建立能力画像'),
            h('div', { className: 'lcw-rows', style: { marginTop: 2 } },
              works.length === 0 ? h('div', { className: 'lcw-fine', style: { padding: '3px 0' } }, '当前没有在手案件') : works.slice(0, 3).map(({ assignment, matter: am }) => h('div', { key: assignment.id, className: 'lcw-krow', style: { padding: '6px 0' } }, h('div', { className: 'lcw-krow-main' }, h('button', { type: 'button', className: 'lcw-linkbtn lcw-krow-title', style: { fontWeight: 500 }, title: '进入该项目的团队页签', onClick: () => openMatter(am.id, 'team') }, am.name), h('div', { className: 'lcw-krow-sub' }, `${am.code} · ${am.status} · ${am.stage}`)), h(Tag, { tone: 'neutral' }, assignment.role), h('span', { className: 'lcw-tag lcw-tag-outline', title: '计划投入比例' }, `${assignment.allocationPct}%`))),
              works.length > 3 ? h('div', { className: 'lcw-fine' }, `另有 ${works.length - 3} 个在手案件，查看档案了解全部`) : null),
            (openTasks.length > 0 || urgent.length > 0) ? h('div', { className: 'lcw-tags' }, openTasks.length > 0 ? h(Tag, { tone: 'outline' }, `按姓名指派未完成 ${openTasks.length}`) : null, urgent.length > 0 ? h(Tag, { tone: urgent.some((d) => d.urgency === 'overdue') ? 'danger' : 'warning' }, `在手项目紧急期限 ${urgent.length}`) : null) : null,
            h('div', { style: { display: 'flex', gap: 6, marginTop: 'auto', paddingTop: 2, flexWrap: 'wrap' } }, h(Btn, { variant: 'outline', size: 'sm', icon: 'user', onClick: () => setDetailId(m.id) }, '查看档案与画像'), m.status !== '已离职' ? h(Btn, { variant: 'ghost', size: 'sm', icon: 'plus', disabled: activeMatters.length === 0, onClick: () => quickAssign('') }, '分配项目') : null));
        }));
      }
      return h('div', { className: 'lcw-inner' },
        h(PageHeader, { title: '团队与分配', subtitle: '合伙人视角：谁擅长什么、谁手上有哪些案子、谁还能承接。能力画像来自成员档案（专业领域 × 熟练度 × 依据）；负荷为在任分工的计划投入之和对比案件产能；推荐只是决策参考，分配由你决定并即时生效。', actions: headerActions }),
        statCards, alerts, toolbar, body,
        detail ? h(MemberDetailModal, { member: detail, snap, onClose: () => setDetailId(null), busy, openModal: (m) => { setDetailId(null); openModal(m); }, openMatter: (id, tab) => { setDetailId(null); openMatter(id, tab); }, act }) : null,
        assignOpen ? h(AssignModal, { config: assignOpen === true ? {} : assignOpen, snap, onClose: () => setAssignOpen(false), act, busy }) : null);
    }

    /* ───────────── 可视化日程（由期限/任务/开庭等进展派生） ───────────── */
    const WEEKDAYS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
    function friendlyDate(dateStr, today) {
      const d = parseYmd(dateStr); if (!d) return dateStr;
      const diff = daysBetweenYmd(today, dateStr);
      const rel = diff === 0 ? '今天' : diff === 1 ? '明天' : diff === -1 ? '昨天' : diff === 2 ? '后天' : null;
      return `${d.getMonth() + 1}月${d.getDate()}日 · ${WEEKDAYS[(d.getDay() + 6) % 7]}${rel ? ` · ${rel}` : diff < 0 ? ` · ${-diff} 天前` : diff > 0 ? ` · ${diff} 天后` : ''}`;
    }
    function CalendarView({ snap, openModal, openMatter, act, busy, initialView = 'month', initialSelectedDate }) {
      const today = snap.today;
      const todayDate = parseYmd(today) || new Date();
      const [view, setView] = useState(initialView);
      const [cursor, setCursor] = useState({ y: todayDate.getFullYear(), m: todayDate.getMonth() });
      const [selectedDate, setSelectedDate] = useState(parseYmd(initialSelectedDate) ? initialSelectedDate : today);
      const [matterFilter, setMatterFilter] = useState('all');
      const [kindFilter, setKindFilter] = useState('all');
      const allEntries = useMemo(() => buildCalendarEntries(snap), [snap]);
      const entries = allEntries.filter((e) => (matterFilter === 'all' || e.matterId === matterFilter) && (kindFilter === 'all' || e.kind === kindFilter));
      const byDate = useMemo(() => { const map = new Map(); for (const e of entries) { if (!map.has(e.date)) map.set(e.date, []); map.get(e.date).push(e); } return map; }, [entries]);
      const hasMatter = snap.matters.length > 0;
      const openQuick = (kind) => {
        if (!hasMatter) return;
        if (kind === 'deadline') openModal({ type: 'record', kind: 'deadline', initial: { dueDate: selectedDate } });
        else if (kind === 'task') openModal({ type: 'record', kind: 'task', initial: { due: selectedDate } });
        else openModal({ type: 'record', kind: 'event', initial: { date: selectedDate } });
      };
      const completeEntry = (e) => {
        if (e.kind === 'deadline') return act(() => window.__lcwApi.execute('deadline.complete', { id: e.ref.id }), `期限「${e.ref.title}」已标记完成`);
        if (e.kind === 'task') return act(() => window.__lcwApi.execute('task.setStatus', { id: e.ref.id, status: '已完成' }), `任务「${e.ref.title}」已完成`);
        return undefined;
      };
      const openEntry = (e) => { if (e.matterId) openMatter(e.matterId, e.kind === 'task' ? 'tasks' : 'deadlines'); };
      const shift = (delta) => {
        if (view === 'week') { const next = addDaysYmd(selectedDate, delta * 7); setSelectedDate(next); const d = parseYmd(next); if (d) setCursor({ y: d.getFullYear(), m: d.getMonth() }); }
        else { setCursor((c) => { const d = new Date(c.y, c.m + delta, 1); return { y: d.getFullYear(), m: d.getMonth() }; }); }
      };
      const goToday = () => { setSelectedDate(today); setCursor({ y: todayDate.getFullYear(), m: todayDate.getMonth() }); };
      const wkMonday = mondayOf(parseYmd(selectedDate) || todayDate); const wkSunday = new Date(wkMonday.getFullYear(), wkMonday.getMonth(), wkMonday.getDate() + 6); const title = `${cursor.y}年${cursor.m + 1}月`; const weekTitle = `${wkMonday.getFullYear()}年${wkMonday.getMonth() + 1}月${wkMonday.getDate()}日 – ${wkSunday.getFullYear()}年${wkSunday.getMonth() + 1}月${wkSunday.getDate()}日`;
      const toolbar = h('div', { className: 'lcw-cal-toolbar' },
        view !== 'list' ? h(React.Fragment, null, h(Btn, { variant: 'outline', size: 'sm', icon: 'left', 'aria-label': view === 'week' ? '上一周' : '上个月', onClick: () => shift(-1) }), h('div', { className: 'lcw-cal-title', 'aria-live': 'polite' }, view === 'week' ? weekTitle : title), h(Btn, { variant: 'outline', size: 'sm', 'aria-label': view === 'week' ? '下一周' : '下个月', onClick: () => shift(1) }, '›'), h(Btn, { variant: 'ghost', size: 'sm', onClick: goToday }, '今天')) : h('div', { className: 'lcw-cal-title', style: { textAlign: 'left', minWidth: 0 } }, '日程清单'),
        h('div', { style: { flex: 1 } }),
        h('div', { className: 'lcw-pills', role: 'group', 'aria-label': '日程视图' }, ...[['month', '月', 'calendar'], ['week', '周', 'list'], ['list', '清单', 'overview']].map(([v, label, ic]) => h('button', { key: v, type: 'button', className: 'lcw-pill', 'aria-pressed': view === v, onClick: () => setView(v) }, h(Icon, { name: ic, size: 13 }), label))));
      const filters = h('div', { className: 'lcw-toolbar', style: { marginBottom: 12 } },
        h('select', { className: 'lcw-select', style: { width: 'auto', minWidth: 160, maxWidth: '100%' }, value: matterFilter, onChange: (e) => setMatterFilter(e.target.value), 'aria-label': '按项目筛选日程' }, h('option', { value: 'all' }, '全部项目'), ...snap.matters.map((m) => h('option', { key: m.id, value: m.id }, `${m.code} · ${m.name}`))),
        h('div', { className: 'lcw-pills', role: 'group', 'aria-label': '按日程类型筛选' }, ...[['all', '全部'], ['deadline', '期限'], ['task', '任务'], ['hearing', '开庭/程序']].map(([v, label]) => h('button', { key: v, type: 'button', className: 'lcw-pill', 'aria-pressed': kindFilter === v, onClick: () => setKindFilter(v) }, label))),
        h('span', { className: 'lcw-fine' }, `共 ${entries.length} 项日程${allEntries.length !== entries.length ? `（全部 ${allEntries.length} 项）` : ''}`));
      const renderChip = (e, i) => h('span', { key: `${e.key}:${i}`, className: entryChipClass(e), title: `${e.title} · ${e.sub}` }, h('span', { className: 'lcw-cal-chiptext' }, `${e.kind === 'deadline' ? '期限' : e.kind === 'task' ? '任务' : e.subtype} · ${e.title}`));
      let mainView;
      if (view === 'month') {
        const cells = monthGrid(cursor.y, cursor.m);
        mainView = h('div', { className: 'lcw-cal-grid', role: 'grid', 'aria-label': `${cursor.y}年${cursor.m + 1}月 日程` },
          ...WEEKDAYS.map((d, i) => h('div', { key: d, className: `lcw-cal-weekday ${i >= 5 ? 'weekend' : ''}`, role: 'columnheader' }, d)),
          ...cells.map((dt) => { const ds = ymd(dt); const items = byDate.get(ds) || []; const other = dt.getMonth() !== cursor.m; return h('button', { key: ds, type: 'button', role: 'gridcell', 'aria-selected': selectedDate === ds, 'aria-label': `${dt.getMonth() + 1}月${dt.getDate()}日，${items.length} 项日程`, className: `lcw-cal-cell${other ? ' other' : ''}${ds === today ? ' today' : ''}${ds === selectedDate ? ' selected' : ''}`, onClick: () => { setSelectedDate(ds); if (other) setCursor({ y: dt.getFullYear(), m: dt.getMonth() }); } },
            h('span', { className: 'lcw-cal-daynum' }, String(dt.getDate())),
            h('span', { className: 'lcw-cal-dots', 'aria-hidden': true }, ...items.slice(0, 4).map((e, i) => h('i', { key: i, className: `${e.kind}${e.kind === 'deadline' && e.urgency === 'overdue' ? ' overdue' : ''}${e.done ? ' done' : ''}`, style: e.done ? { opacity: .4 } : null }))),
            ...items.slice(0, 2).map((e, i) => renderChip(e, i)),
            items.length > 2 ? h('span', { className: 'lcw-cal-more' }, `+${items.length - 2}`) : null); }));
      } else if (view === 'week') {
        const base = mondayOf(parseYmd(selectedDate) || todayDate);
        const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + i); return ymd(d); });
        mainView = h('div', { className: 'lcw-week-grid' }, ...days.map((ds, i) => { const items = byDate.get(ds) || []; const d = parseYmd(ds); return h('div', { key: ds, className: `lcw-week-col${ds === today ? ' today' : ''}${ds === selectedDate ? ' selected' : ''}`, onClick: () => setSelectedDate(ds) },
          h('div', { className: 'lcw-week-head' }, h('span', { className: 'lcw-week-day' }, `${WEEKDAYS[i]}${ds === today ? ' · 今天' : ''}`), h('span', { className: 'lcw-week-num' }, String(d.getDate()))),
          items.length === 0 ? h('div', { className: 'lcw-week-empty' }, '—') : items.map((e) => h('button', { key: e.key, type: 'button', className: `lcw-week-event ${e.kind}${e.kind === 'deadline' && e.urgency === 'overdue' ? ' overdue' : ''}${e.done ? ' done' : ''}`, title: `${e.title} · ${e.sub}`, onClick: (ev) => { ev.stopPropagation(); setSelectedDate(ds); openEntry(e); } }, h('b', null, e.title), h('span', null, `${e.kind === 'deadline' ? '期限' : e.kind === 'task' ? '任务' : e.subtype}${e.kind === 'task' && e.ref.assignee ? ` · ${e.ref.assignee}` : ''}`)))); }));
      } else {
        const open = entries.filter((e) => !e.done);
        const buckets = [
          ['已逾期', open.filter((e) => e.date < today).sort((a, b) => a.date.localeCompare(b.date)), 'danger'],
          ['今天', open.filter((e) => e.date === today), 'info'],
          ['未来 7 天', open.filter((e) => e.date > today && daysBetweenYmd(today, e.date) <= 7), 'accent'],
          ['未来 8–30 天', open.filter((e) => daysBetweenYmd(today, e.date) > 7 && daysBetweenYmd(today, e.date) <= 30), 'neutral'],
          ['30 天以后', open.filter((e) => daysBetweenYmd(today, e.date) > 30), 'neutral'],
        ];
        mainView = h('div', { className: 'lcw-card', style: { padding: '16px 18px' } }, buckets.map(([label, list, tone]) => list.length === 0 ? null : h('div', { key: label, className: 'lcw-agenda-window' },
          h('div', { className: 'lcw-agenda-window-title' }, h(Tag, { tone: label === '已逾期' ? 'danger' : label === '今天' ? 'info' : label === '未来 7 天' ? 'warning' : 'neutral' }, label), h('span', null, `${list.length} 项`)),
          ...list.map((e) => h('div', { key: e.key, className: 'lcw-agenda-item' }, h('div', { className: `lcw-agenda-bar ${e.kind}${e.kind === 'deadline' && e.urgency === 'overdue' ? ' overdue' : ''}` }), h('div', { style: { flex: 1, minWidth: 0 } }, h('div', { style: { display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' } }, h('span', { className: 'lcw-agenda-date' }, e.date.slice(5)), h(Tag, { tone: e.kind === 'deadline' ? (e.urgency === 'overdue' ? 'danger' : 'warning') : e.kind === 'task' ? 'info' : 'success' }, e.kind === 'deadline' ? `期限 · ${e.sub.split(' · ')[0]}` : e.kind === 'task' ? '任务' : e.subtype), e.kind === 'deadline' && e.urgency === 'overdue' ? h('span', { className: 'lcw-fine' }, `逾期 ${Math.abs(e.daysLeft)} 天`) : null), h('div', { style: { fontSize: 14, fontWeight: 500, marginTop: 4, overflowWrap: 'anywhere' } }, e.title), h('div', { className: 'lcw-fine', style: { marginTop: 2, overflowWrap: 'anywhere' } }, e.sub)), h('div', { className: 'lcw-row-actions' }, h(Btn, { variant: 'outline', size: 'sm', icon: 'check', disabled: busy, onClick: () => completeEntry(e) }, '完成'), e.matterId ? h(IconBtn, { icon: 'right', label: '打开项目', onClick: () => openEntry(e) }) : null))))), open.length === 0 ? h(Empty, { title: '没有待处理的日程', text: '登记有届满日的期限、有截止日的任务，或“开庭、举证、会议”等进展后，会出现在这里。' }) : null,
          entries.some((e) => e.done) ? h('div', { className: 'lcw-fine', style: { marginTop: 4 } }, '已完成的期限/任务不以清单展示，可在月历中查看。') : null);
      }
      const dayItems = (byDate.get(selectedDate) || []);
      const dayPanel = h('aside', { className: 'lcw-card lcw-cal-side', 'aria-label': '所选日期日程' },
        h('div', { className: 'lcw-day-head' }, h('div', { className: 'lcw-day-title' }, friendlyDate(selectedDate, today)), selectedDate !== today ? h('button', { type: 'button', className: 'lcw-linkbtn', style: { fontSize: 12 }, onClick: goToday }, '回到今天') : null),
        h('div', { style: { display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 } }, h(Btn, { variant: 'outline', size: 'sm', icon: 'clock', disabled: !hasMatter || busy, title: hasMatter ? '为这一天新增期限' : '请先创建项目', onClick: () => openQuick('deadline') }, '期限'), h(Btn, { variant: 'outline', size: 'sm', icon: 'check', disabled: !hasMatter || busy, title: hasMatter ? '为这一天新增任务' : '请先创建项目', onClick: () => openQuick('task') }, '任务'), h(Btn, { variant: 'outline', size: 'sm', icon: 'calendar', disabled: !hasMatter || busy, title: hasMatter ? '为这一天记录进展（如开庭）' : '请先创建项目', onClick: () => openQuick('event') }, '进展')),
        !hasMatter ? h('div', { className: 'lcw-fine', style: { marginBottom: 8 } }, '还没有项目，无法安排日程。请先到“项目”页新建案件。') : null,
        dayItems.length === 0 ? h('div', { className: 'lcw-fine', style: { padding: '8px 0' } }, '这一天暂无期限、任务或开庭安排。可用上方按钮直接为这一天登记。') : h('div', null, ...dayItems.map((e) => h('div', { key: e.key, className: 'lcw-agenda-item' },
          h('div', { className: `lcw-agenda-bar ${e.kind}${e.kind === 'deadline' && e.urgency === 'overdue' ? ' overdue' : ''}${e.done ? ' done' : ''}`, style: e.done ? { opacity: .4 } : null }),
          h('div', { style: { flex: 1, minWidth: 0 } },
            h('div', { style: { display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' } }, h(Tag, { tone: e.kind === 'deadline' ? (e.done ? 'neutral' : e.urgency === 'overdue' ? 'danger' : e.urgency === 'soon' ? 'warning' : 'outline') : e.kind === 'task' ? (e.done ? 'neutral' : 'info') : 'success' }, e.kind === 'deadline' ? (e.done ? e.ref.status : e.urgency === 'overdue' ? `逾期 ${Math.abs(e.daysLeft)} 天` : e.urgency === 'soon' ? (e.daysLeft === 0 ? '今天届满' : `剩 ${e.daysLeft} 天`) : `剩 ${e.daysLeft} 天`) : e.kind === 'task' ? (e.done ? '已完成' : '任务') : e.subtype), e.kind === 'deadline' && !e.done && !e.ref.verified ? h(Tag, { tone: 'outline' }, '待核验') : null),
            h('div', { style: { fontSize: 13, fontWeight: 500, marginTop: 4, textDecoration: e.done ? 'line-through' : 'none', opacity: e.done ? .65 : 1, overflowWrap: 'anywhere' } }, e.title),
            h('div', { className: 'lcw-fine', style: { marginTop: 2, overflowWrap: 'anywhere' } }, e.sub)),
          h('div', { style: { display: 'flex', flexDirection: 'column', gap: 4, flex: 'none' } }, !e.done && e.kind !== 'hearing' ? h(IconBtn, { icon: 'check', label: e.kind === 'deadline' ? '标记期限已完成' : '标记任务已完成', disabled: busy, onClick: () => completeEntry(e) }) : null, e.matterId ? h(IconBtn, { icon: 'right', label: '打开所属项目', onClick: () => openEntry(e) }) : null)))),
        h('div', { className: 'lcw-fine', style: { marginTop: 10, lineHeight: '17px' } }, '日程由期限届满日、任务截止日与“开庭/举证/上诉/执行/会议/送达”等进展的日期自动汇总；完成期限需律师确认，代理人不得代填。'));
      return h('div', { className: 'lcw-inner' },
        h(PageHeader, { title: '日程表', subtitle: `今天 ${snap.today}。把每个项目的期限届满、任务截止、开庭等程序事项放在同一张日历上看：红色为逾期期限或已过期事项，琥珀色为期限，蓝色为任务，绿色为开庭/程序进展。点击日期查看当日事项并可直接为那天登记。`, actions: [h(Btn, { key: 'd', variant: 'outline', icon: 'clock', disabled: !hasMatter, onClick: () => openQuick('deadline') }, '新增期限'), h(Btn, { key: 't', variant: 'primary', icon: 'plus', disabled: !hasMatter, onClick: () => openQuick('task') }, '新增任务')] }),
        h('div', { className: 'lcw-cal-layout' },
          h('div', { style: { minWidth: 0 } }, h('section', { className: 'lcw-card lcw-cal-card' }, toolbar, filters, mainView,
            h('div', { className: 'lcw-cal-legend' }, h('span', null, h('i', { style: { background: 'var(--lcw-danger)' } }), '逾期/过期'), h('span', null, h('i', { style: { background: 'var(--lcw-warn)' } }), '期限'), h('span', null, h('i', { style: { background: 'var(--lcw-accent)' } }), '任务'), h('span', null, h('i', { style: { background: 'var(--lcw-ok)' } }), '开庭/程序进展'), h('span', null, h('i', { style: { background: 'var(--dsw-alias-state-idle-primary)' } }), '已完成（划线）')))),
          dayPanel));
    }


    /* ───────────── 技能库 ───────────── */
    const SKILL_CATEGORY = (name) => { if (name.startsWith('cn-law-')) return 'cn-law 实务技能'; if (name.startsWith('prc-legal') || name.startsWith('yuandian')) return '法律数据检索'; if (name === 'lawyer-workbench' || name === 'lawyer-assistant-mode') return '律师工作台'; return 'DSH 通用能力'; };
    function SkillsView({ snap, busy, notify }) {
      const [query, setQuery] = useState(''); const [selected, setSelected] = useState(null); const [detail, setDetail] = useState(null); const [loading, setLoading] = useState(false); const [onlyLegal, setOnlyLegal] = useState(true);
      const filtered = snap.skills.filter((s) => (!onlyLegal || s.legal || SKILL_CATEGORY(s.name) !== 'DSH 通用能力') && (!query || [s.name, s.description, s.whenToUse].join(' ').toLowerCase().includes(query.toLowerCase())));
      const groups = {}; for (const s of filtered) { const c = SKILL_CATEGORY(s.name); (groups[c] = groups[c] || []).push(s); }
      useEffect(() => { if (selected === null && filtered.length > 0) setSelected(filtered[0].name); }, [filtered.length, selected]);
      useEffect(() => {
        let cancelled = false; if (!selected) { setDetail(null); return; }
        setLoading(true); window.__lcwApi.readSkill(selected).then((d) => { if (!cancelled) setDetail(d); }, (error) => { if (!cancelled) { setDetail(null); notify(`读取技能失败：${error.message || error}`, 'error'); } }).finally(() => { if (!cancelled) setLoading(false); });
        return () => { cancelled = true; };
      }, [selected]);
      const hasPreset = snap.presets.some((p) => p.id === 'lawyer-assistant');
      const cnCount = snap.skills.filter((s) => s.name.startsWith('cn-law-')).length;
      return h('div', { className: 'lcw-inner' },
        h(PageHeader, { title: '技能库与工作模式', subtitle: '工作台把「律师助手工作模式」、实务技能与确定性工具组合在一起：预设决定工作准则与工具护栏，技能提供任务方法，工作台保存事实与产出。', actions: h(Btn, { variant: 'primary', icon: 'sparkles', onClick: () => window.__lcwApi.startLawyerSession(null) }, '新建律师助手会话') }),
        h('div', { className: 'lcw-policy-card' }, h('div', { className: 'lcw-empty-art', style: { width: 46, height: 46, borderRadius: 13, margin: 0, flex: 'none' } }, h(Icon, { name: 'scale', size: 23 })), h('div', { style: { flex: 1, minWidth: 0 } }, h('div', { style: { display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' } }, h('strong', { style: { fontSize: 14, fontWeight: 600 } }, '律师助手 · 工作模式'), hasPreset ? h(Tag, { tone: 'success' }, '已安装并可用') : h(Tag, { tone: 'danger' }, '本次未在预设清单中发现')), h('div', { className: 'lcw-fine', style: { marginTop: 3, lineHeight: '18px' } }, '严谨 · 管理清晰 · 不越权 · 有依据。新建或切换会话时，在模式选择器中选择「律师助手」。它默认禁止联网外发，高风险命令被拦截，结案/归档/删除需你在工作台确认。')),
          h('div', { style: { display: 'flex', gap: 6, flexWrap: 'wrap' } }, h(Tag, { tone: 'info' }, `已连接 ${cnCount} 个 cn-law 技能`), h(Tag, { tone: 'neutral' }, `共 ${snap.skills.length} 个技能`), snap.runtime.cnLawAvailable ? h(Tag, { tone: 'success' }, '离线语料脚本可用') : h(Tag, { tone: 'danger' }, '未找到 cn-law-skills 目录'))),
        snap.runtime.cnLawAvailable ? null : h('div', { className: 'lcw-banner lcw-banner-warn' }, h(Icon, { name: 'alert', size: 17 }), h('div', { className: 'lcw-banner-body' }, '尚未检测到 cn-law-skills 的脚本目录，lawbench_verify 的法条核验与计算会失败。请确认已安装 cn-law-skills，或在「设置」中填写其目录（包含 assets 的仓库根目录）。')),
        h('div', { className: 'lcw-skill-layout' },
          h('section', { className: 'lcw-card lcw-skill-list' }, h('div', { className: 'lcw-searchbox', style: { maxWidth: 'none', marginBottom: 8 } }, h(Icon, { name: 'search', size: 15 }), h('input', { className: 'lcw-input', placeholder: '搜索技能名称、用途…', value: query, onChange: (e) => setQuery(e.target.value), 'aria-label': '搜索技能' })), h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, gap: 8 } }, h('span', { className: 'lcw-fine' }, `显示 ${filtered.length} 个`), h('label', { className: 'lcw-check', style: { fontSize: 12 } }, h('input', { type: 'checkbox', checked: onlyLegal, onChange: (e) => setOnlyLegal(e.target.checked) }), '仅法律相关')),
            filtered.length === 0 ? h('div', { className: 'lcw-fine', style: { padding: 16, textAlign: 'center' } }, '没有匹配的技能。') : Object.entries(groups).map(([cat, items]) => h('div', { key: cat }, h('div', { className: 'lcw-nav-group', style: { padding: '10px 8px 4px' } }, `${cat} · ${items.length}`), ...items.map((s) => h('button', { key: s.name, type: 'button', className: 'lcw-skill-item', 'aria-selected': selected === s.name, onClick: () => setSelected(s.name) }, h('span', { className: 'lcw-skill-ico' }, h(Icon, { name: s.name.startsWith('cn-law-') ? 'scale' : s.name.startsWith('lawyer-') ? 'sparkles' : s.name.startsWith('prc-') ? 'book' : 'file', size: 15 })), h('span', { style: { flex: 1, minWidth: 0 } }, h('div', { className: 'lcw-skill-name' }, s.name), h('div', { className: 'lcw-skill-desc' }, s.description || '无描述'))))))),
          h('section', { className: 'lcw-card lcw-skill-detail' }, !selected ? h(Empty, { title: '选择一个技能', text: '左侧列出已安装的技能提供方；点击即可查看说明与指令正文。' }) : loading && !detail ? h('div', { className: 'lcw-fine', style: { padding: 24 } }, '正在读取技能正文…') : detail ? h('div', null, h('div', { style: { display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' } }, h(Tag, { tone: 'info' }, detail.provider || '未知提供方'), h(Tag, { tone: 'outline' }, detail.source || 'unknown'), h('span', { className: 'lcw-fine', style: { marginLeft: 'auto' } }, '供 Agent 按需加载的技能说明')), h('h2', null, detail.name), h('div', { className: 'lcw-secondary', style: { fontSize: 13, lineHeight: '21px' } }, detail.description), detail.whenToUse ? h('div', { className: 'lcw-banner lcw-banner-info', style: { marginTop: 12, marginBottom: 12 } }, h(Icon, { name: 'sparkles', size: 16 }), h('div', { className: 'lcw-banner-body' }, h('strong', null, '何时使用：'), detail.whenToUse)) : null, h('div', { className: 'lcw-divider' }), h('pre', { className: 'lcw-markdown-plain', style: { fontFamily: 'inherit' } }, detail.content || '（无正文）')) : h(Empty, { title: '无法读取', text: '技能可能刚被卸载。' }))));
    }

    /* ───────────── 设置 ───────────── */
    function SettingsView({ snap, act, busy, notify }) {
      const s = snap.settings;
      const toValues = (settings) => ({ network: settings.network, writeScope: settings.writeScope, remindDays: (settings.remindDays || []).join(', '), defaultDir: settings.defaultDir || '', cnLawSkillsDir: settings.cnLawSkillsDir || '', pythonPath: settings.pythonPath || '', evidencePrefix: settings.evidencePrefix || '证', matterCodePrefix: settings.matterCodePrefix || '', networkNote: settings.networkNote || '' });
      const [values, setValues] = useState(() => toValues(s));
      // 仅在表单“干净”（无未保存修改）时跟随外部快照刷新，避免 Agent/其他窗口写入时覆盖律师正在编辑的授权说明等草稿。
      const [dirty, setDirty] = useState(false);
      useEffect(() => { if (!dirty) setValues(toValues(snap.settings)); }, [snap.revision, dirty]);
      const change = (k, v) => { setDirty(true); setValues((prev) => ({ ...prev, [k]: v })); };
      const discard = () => { setDirty(false); setValues(toValues(snap.settings)); };
      const save = async (event) => {
        event.preventDefault();
        const remindDays = String(values.remindDays ?? '').split(/[,，\s]+/).map((x) => x.trim()).filter((x) => x !== '').map((x) => Number(x)).filter((n) => Number.isFinite(n) && n >= 0);
        const ok = await act(() => window.__lcwApi.execute('settings.update', { patch: { ...values, remindDays } }), '设置已保存，新的网络策略立即生效');
        if (ok) setDirty(false);
      };
      const netDesc = values.network === '禁止' ? '律师助手模式下拒绝 web_search / web_fetch、在线 MCP、connector、桌面自动化，以及 shell 中的 curl、Invoke-WebRequest、ssh 等联网命令。离线法条核验、期间与利息计算不受影响。' : values.network === '每次询问' ? '每次调用联网/外发工具或联网 shell 命令时弹出 DSH 审批，律师可逐次允许或拒绝。' : '律师助手可自由使用联网工具与联网命令（下载即执行仍被拦截）。这可能把案件信息发送给第三方，请确认符合保密义务。';
      return h('div', { className: 'lcw-inner' }, h(PageHeader, { title: '工作台设置', subtitle: '这些设置保存在本机工作台存储域，对所有会话与律师助手模式生效。修改后需点击“保存设置”才会写入；网络策略保存后立即影响工具护栏。', actions: dirty ? h(Tag, { tone: 'warning' }, '有未保存的修改') : null }),
        h('form', { onSubmit: save }, h('div', { className: 'lcw-stack' },
          h('section', { className: 'lcw-card' }, h('div', { className: 'lcw-card-head' }, h('div', null, h('h2', { className: 'lcw-card-title' }, h(Icon, { name: 'shield', size: 16 }), '保密与联网策略')), h(Tag, { tone: values.network === '禁止' ? 'success' : values.network === '允许' ? 'danger' : 'warning' }, values.network)),
            h('div', { className: 'lcw-form-grid' }, h(Field, { label: '律师助手模式的网络外发策略', full: true, hint: netDesc }, h('div', { className: 'lcw-pills', role: 'group', 'aria-label': '网络外发策略' }, ...NETWORK_POLICIES.map((p) => h('button', { key: p, type: 'button', className: 'lcw-pill', 'aria-pressed': values.network === p, onClick: () => change('network', p) }, p === '禁止' ? '禁止（推荐）' : p === '每次询问' ? '每次询问' : '允许')))), h(Field, { label: '策略备注 / 授权说明（可选）', full: true }, h('input', { className: 'lcw-input', value: values.networkNote, placeholder: '例如：本案已取得客户书面同意使用某在线数据库；日期…', onChange: (e) => change('networkNote', e.target.value) })))),
          h('section', { className: 'lcw-card' }, h('div', { className: 'lcw-card-head' }, h('h2', { className: 'lcw-card-title' }, h(Icon, { name: 'clock', size: 16 }), '提醒偏好')), h('div', { className: 'lcw-form-grid' }, h(Field, { label: '提前提醒天数', hint: '逗号分隔，如 7, 3, 1。当前版本面板以“逾期 / 3 日内 / 3 日后”分级展示，并保留此偏好供后续提醒调度使用。' }, h('input', { className: 'lcw-input', value: values.remindDays, onChange: (e) => change('remindDays', e.target.value), placeholder: '7, 3, 1' })), h(Field, { label: '默认扫描目录（可选）', hint: '新建项目未填写案卷目录时的参考；资料扫描仍以项目 dir 或导入时指定目录为准。' }, h('input', { className: 'lcw-input', value: values.defaultDir, placeholder: '绝对路径', onChange: (e) => change('defaultDir', e.target.value) })))),
          h('section', { className: 'lcw-card' }, h('div', { className: 'lcw-card-head' }, h('div', null, h('h2', { className: 'lcw-card-title' }, h(Icon, { name: 'book', size: 16 }), 'cn-law-skills 技能包连接'), h('div', { className: 'lcw-card-desc' }, snap.runtime.cnLawAvailable ? `已检测到脚本目录：${snap.runtime.assetsDir}` : '尚未检测到。请安装 cn-law-skills 或手工指定目录。')), snap.runtime.cnLawAvailable ? h(Tag, { tone: 'success' }, '已连接') : h(Tag, { tone: 'danger' }, '未找到')),
            h('div', { className: 'lcw-form-grid' }, h(Field, { label: 'cn-law-skills 目录（可选）', hint: '填写包含 assets 的仓库根目录，或直接填写 assets 目录。留空则自动在 DSH 配置目录与常见位置查找。', full: true }, h('input', { className: 'lcw-input', value: values.cnLawSkillsDir, placeholder: '例如 D:\\tools\\cn-law-skills', onChange: (e) => change('cnLawSkillsDir', e.target.value) })), h(Field, { label: 'Python 解释器（可选）', hint: '仅使用 Python 标准库。Windows 默认调用 py，其他平台默认 python3。' }, h('input', { className: 'lcw-input', value: values.pythonPath, placeholder: '留空自动检测', onChange: (e) => change('pythonPath', e.target.value) })))),
          h('section', { className: 'lcw-card' }, h('div', { className: 'lcw-card-head' }, h('h2', { className: 'lcw-card-title' }, h(Icon, { name: 'folder', size: 16 }), '编号与命名')), h('div', { className: 'lcw-form-grid' }, h(Field, { label: '项目编号前缀', hint: '自动生成 M-年份-序号；例如前缀 ABC 得到 ABC-2026-001。' }, h('input', { className: 'lcw-input', value: values.matterCodePrefix, placeholder: 'M', onChange: (e) => change('matterCodePrefix', e.target.value) })), h(Field, { label: '证据编号前缀', hint: '预留给后续证据编号辅助；当前不自动分配证据编号，避免与案卷实际编号冲突。' }, h('input', { className: 'lcw-input', value: values.evidencePrefix, onChange: (e) => change('evidencePrefix', e.target.value) })))),
          h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' } }, h('div', { className: 'lcw-fine', style: { maxWidth: 640, lineHeight: '18px' } }, '数据存储：本机 DSH 存储域 lawyer_workbench（每条记录独立文件，写入原子替换）。当前为单机本地工作台：没有多用户并发写锁，也不替代律所案件管理系统、计时计费或利益冲突检索；请按执业规范做好备份与权限管理。'), h('div', { style: { display: 'flex', gap: 8, alignItems: 'center' } }, dirty ? h(Btn, { variant: 'ghost', icon: 'refresh', type: 'button', disabled: busy, onClick: discard }, '放弃修改') : null, h(Btn, { variant: 'primary', icon: 'check', type: 'submit', disabled: busy }, '保存设置'))))));
    }

    /* ───────────── 确认与扫描弹窗 ───────────── */
    function ConfirmModal({ config, onClose, act, busy, notify }) {
      const [text, setText] = useState('');
      // 弹窗可从项目内或全局资料页打开：默认选中带案卷目录的项目，并把其目录预填到输入框，避免留空被 required 拦住。
      const initialScan = config.matter || (config.matters || []).find((m) => m.dir) || (config.matters || [])[0];
      const [scanMatter, setScanMatter] = useState((initialScan && initialScan.id) || '');
      const [dir, setDir] = useState((initialScan && initialScan.dir) || '');
      if (config.type === 'deleteMatter') {
        const m = config.matter; const ok = text === m.name;
        return h(Modal, { title: '删除项目（不可恢复）', onClose, footer: [h(Btn, { key: 'c', onClick: onClose }, '取消'), h(Btn, { key: 'd', variant: 'danger-solid', icon: 'trash', disabled: !ok || busy, onClick: async () => { const r = await act(() => window.__lcwApi.execute('matter.delete', { id: m.id, confirmName: text }), `项目「${m.name}」已删除`); if (r) { onClose(); window.__lcwApi.deleted(m.id); } } }, '永久删除项目及关联记录')] },
          h('div', { className: 'lcw-banner lcw-banner-danger' }, h(Icon, { name: 'alert', size: 17 }), h('div', { className: 'lcw-banner-body' }, h('strong', null, `你即将删除「${m.name}」（${m.code}）。`), ` 将同时删除该项目的 ${m.counts.events} 条进展、${m.counts.docs} 条资料登记、${m.counts.openTasks} 个待办任务、${m.counts.deadlines} 条待办期限以及当事人、依据、笔记、工时与会话绑定。已产生的本地文件与 DSH 对话记录不会被删除。此操作不可撤销。`)),
          h(Field, { label: '请输入项目名称以确认', required: true }, h('input', { className: 'lcw-input', value: text, autoFocus: true, placeholder: m.name, onChange: (e) => setText(e.target.value) })));
      }
      if (config.type === 'confirmDelete') {
        const { kind, record, name } = config; const label = FORMS[kind].title;
        return h(Modal, { title: `删除${label}`, onClose, footer: [h(Btn, { key: 'c', onClick: onClose }, '取消'), h(Btn, { key: 'd', variant: 'danger-solid', icon: 'trash', disabled: busy, onClick: async () => { const r = await act(() => window.__lcwApi.execute(`${kind}.delete`, { id: record.id }), `${label}已删除`); if (r) onClose(); } }, `删除${label}`)] },
          h('p', { style: { margin: '4px 0 0', fontSize: 14, lineHeight: '23px' } }, `确定删除${label}「${name}」吗？`, h('span', { className: 'lcw-secondary' }, kind === 'doc' ? ' 只删除工作台中的登记记录，不会删除本地文件。' : ' 该记录将从项目与检索结果中移除。')));
      }
      if (config.type === 'scan') {
        const matterList = config.matters || [config.matter]; const chosen = matterList.find((m) => m.id === scanMatter);
        const submit = async (event) => { event.preventDefault(); const r = await act(() => window.__lcwApi.execute('doc.importDirectory', { matterId: scanMatter, dir: dir || undefined }), null); if (r) { notify(`已扫描 ${r.scanned} 个文件，新增登记 ${r.added} 份${r.skipped ? `，跳过已登记 ${r.skipped} 份` : ''}${r.truncated ? '（达到数量上限，部分文件未扫描）' : ''}`, 'success'); onClose(); } };
        return h(Modal, { title: '扫描案卷目录', subtitle: '只读取文件名、路径、大小与修改时间并登记为资料元数据；不会打开、移动、复制或修改任何文件内容。', onClose, footer: [h(Btn, { key: 'c', onClick: onClose }, '取消'), h(Btn, { key: 's', variant: 'primary', icon: 'folder', type: 'submit', form: 'lcw-scan-form', disabled: busy || !scanMatter }, '开始扫描')] }, h('form', { id: 'lcw-scan-form', className: 'lcw-form-grid', onSubmit: submit },
          h(Field, { label: '登记到项目', required: true, full: true }, h('select', { className: 'lcw-select', value: scanMatter, onChange: (e) => { const id = e.target.value; setScanMatter(id); const found = matterList.find((m) => m.id === id); if (found) setDir(found.dir || ''); } }, ...matterList.map((m) => h('option', { key: m.id, value: m.id }, `${m.code} · ${m.name}`)))),
          h(Field, { label: '目录（绝对路径）', required: !(chosen && chosen.dir), hint: chosen && chosen.dir ? '已预填所选项目的案卷目录；可修改或清空以沿用项目目录。仅登记元数据，最多 2000 个文件。' : '所选项目尚未设置案卷目录，请填写一个本地绝对路径。仅登记元数据，不读取内容、不移动不复制。', full: true }, h('input', { className: 'lcw-input', value: dir, placeholder: '例如 D:\\案卷\\2026\\某合同纠纷', onChange: (e) => setDir(e.target.value), required: !(chosen && chosen.dir) })),
          h('div', { className: 'lcw-fine', style: { gridColumn: '1/-1' } }, '文件按名称启发式归入证据/文书/合同/庭审记录/送达材料/财务等分类，仅为整理建议，可手动修改；工作台不会判断证据真实性、合法性或关联性。')));
      }
      return null;
    }

    /* ───────────── 主应用 ───────────── */
    function App({ host, initialSnapshot }) {
      // initialSnapshot 仅用于测试/预览时提供首帧；正常运行时为 null，由 snapshot() 拉取。
      const [snap, setSnap] = useState(initialSnapshot || null); const [tab, setTab] = useState('overview'); const [selectedId, setSelectedId] = useState(null); const [detailTab, setDetailTab] = useState('overview');
      const [modal, setModal] = useState(null); const [toast, setToast] = useState(null); const [busy, setBusy] = useState(false); const [fatal, setFatal] = useState(null);
      const revRef = useRef(initialSnapshot ? initialSnapshot.revision : -1); const aliveRef = useRef(true); const hasSnapRef = useRef(Boolean(initialSnapshot));
      const notify = useCallback((text, tone = 'success') => { setToast({ text, tone, id: Date.now() + Math.random() }); }, []);
      useEffect(() => { if (!toast) return undefined; const timer = setTimeout(() => setToast(null), toast.tone === 'error' ? 7000 : 4500); return () => clearTimeout(timer); }, [toast]);
      const load = useCallback(async (force = false) => {
        try { const res = await window.__lcwApi.snapshot(); if (!aliveRef.current) return; if (force || res.revision !== revRef.current) { revRef.current = res.revision; hasSnapRef.current = true; setSnap(res); } setFatal(null); } catch (error) { if (aliveRef.current) { if (!hasSnapRef.current) setFatal(error.message || String(error)); } }
      }, []);
      useEffect(() => { aliveRef.current = true; load(true); const timer = setInterval(() => { if (document.visibilityState !== 'hidden') load(false); }, 1800); const onFocus = () => load(false); window.addEventListener('focus', onFocus); return () => { aliveRef.current = false; clearInterval(timer); window.removeEventListener('focus', onFocus); }; }, [load]);
      const refresh = useCallback(async () => { try { const res = await window.__lcwApi.snapshot(); revRef.current = res.revision; if (aliveRef.current) { hasSnapRef.current = true; setSnap(res); setFatal(null); } return res; } catch (error) { if (aliveRef.current) notify(error.message || String(error), 'error'); return null; } }, [notify]);
      const act = useCallback(async (fn, okMsg) => {
        setBusy(true);
        try { const res = await fn(); if (res && res.pending) notify(res.message || '已登记待确认事项，等待律师在工作台批准。', 'info'); else if (okMsg) notify(typeof okMsg === 'function' ? okMsg(res) : okMsg, 'success'); await refresh(); return res || true; }
        catch (error) { notify(`操作未完成：${error.message || String(error)}`, 'error'); return undefined; }
        finally { if (aliveRef.current) setBusy(false); }
      }, [refresh, notify]);
      // 注意：下面这个 effect 的依赖数组会读取 openMatter，因此 openMatter 必须在它之前初始化（避免暂时性死区）。
      const openMatter = useCallback((id, subTab) => { if (!id) return; setSelectedId(id); setDetailTab(subTab || 'overview'); setTab('matters'); }, []);
      useEffect(() => { window.__lcwApi.setHandlers({ refresh, setMatter: (id) => openMatter(id), deleted: (id) => { if (selectedId === id) { setSelectedId(null); setDetailTab('overview'); } } }); }, [refresh, openMatter, selectedId]);
      const openModal = useCallback((m) => {
        // TaskView 等页面的编辑成员入口直接传 {type:'record', kind:'member'}；从团队卡片打开档案用 memberDetail。
        setModal(m);
      }, []);
      const closeModal = useCallback(() => setModal(null), []);
      const back = () => { setSelectedId(null); setDetailTab('overview'); };
      const currentMatter = snap ? snap.matters.find((m) => m.id === selectedId) : null;
      useEffect(() => { if (snap && selectedId && !snap.matters.some((m) => m.id === selectedId)) { setSelectedId(null); setDetailTab('overview'); } }, [snap, selectedId]);
      if (!snap) return h('div', { className: 'lcw-root' }, h('style', null, CSS), h('div', { style: { flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 12, padding: 30 } }, fatal ? h(React.Fragment, null, h('div', { className: 'lcw-empty-art' }, h(Icon, { name: 'alert', size: 32 })), h('h3', { style: { margin: 0 } }, '无法连接律师工作台'), h('div', { className: 'lcw-secondary', style: { maxWidth: 520, textAlign: 'center', fontSize: 13, lineHeight: '21px' } }, fatal), h(Btn, { variant: 'primary', icon: 'refresh', onClick: () => { setFatal(null); load(true); } }, '重试')) : h(React.Fragment, null, h('div', { className: 'lcw-empty-art' }, h(Icon, { name: 'scale', size: 32 })), h('div', { className: 'lcw-secondary' }, '正在读取本机工作台…'))));
      const pending = snap.deadlines.filter((d) => d.status === '待办'); const urgent = pending.filter((d) => d.urgency !== 'upcoming'); const openTasks = snap.tasks.filter((t) => TASK_OPEN.includes(t.status)); const proposals = snap.proposals.filter((p) => p.status === '待确认');
      const navItems = [['overview', 'overview', '总览', null], ['calendar', 'calendar', '日程表', null], ['matters', 'folder', '项目', snap.matters.length], ['team', 'users', '团队与分配', snap.members.length || null], ['schedule', 'clock', '期限与任务', urgent.length ? urgent.length : openTasks.length], ['docs', 'file', '资料与证据', snap.docs.length || null], ['knowledge', 'book', '知识与依据', snap.research.length + snap.notes.length || null], ['skills', 'sparkles', '技能库', null]];
      const activeNav = selectedId ? 'matters' : tab;
      let content;
      if (selectedId && currentMatter) content = h(MatterDetail, { matter: currentMatter, snap, detailTab, setDetailTab, back, act, busy, openModal, openMatter, notify, fixedMatterId: selectedId });
      else if (tab === 'matters') content = h('div', { className: 'lcw-inner' }, h(MattersView, { snap, selectedId, openMatter, openModal, act, busy }));
      else if (tab === 'calendar') content = h(CalendarView, { snap, openModal, openMatter, act, busy });
      else if (tab === 'team') content = h(TeamView, { snap, act, busy, openModal, openMatter });
      else if (tab === 'schedule') content = h(ScheduleView, { snap, openModal, openMatter, act, busy });
      else if (tab === 'docs') content = h(DocsView, { snap, openModal, openMatter, act, busy, notify });
      else if (tab === 'knowledge') content = h(KnowledgeView, { snap, openModal, openMatter, busy, act });
      else if (tab === 'skills') content = h(SkillsView, { snap, busy, notify });
      else if (tab === 'settings') content = h(SettingsView, { snap, act, busy, notify });
      else content = h('div', { className: 'lcw-inner' }, h(Overview, { snap, openMatter: (id, sub) => openMatter(id, sub), setTab, openModal, act, busy, openSettings: () => setTab('settings') }));
      const net = snap.settings.network;
      return h('div', { className: 'lcw-root' }, h('style', null, CSS), h('div', { className: 'lcw-frame' },
        h('nav', { className: 'lcw-nav', 'aria-label': '律师工作台导航' },
          h('div', { className: 'lcw-brand' }, h('div', { className: 'lcw-brand-mark' }, h(Icon, { name: 'scale', size: 21 })), h('div', null, h('div', { className: 'lcw-brand-name' }, '律师工作台'), h('div', { className: 'lcw-brand-sub' }, 'Lawyer Workbench'))),
          h('div', { className: 'lcw-nav-scroll' }, h('div', { className: 'lcw-nav-group' }, '工作空间'), ...navItems.map(([id, icon, label, count]) => h('button', { key: id, type: 'button', className: 'lcw-nav-item', 'aria-current': activeNav === id || (activeNav === 'matters' && id === 'matters') ? 'page' : undefined, title: label, onClick: () => { if (id === 'matters' && activeNav === 'matters') { back(); } else { setSelectedId(null); setDetailTab('overview'); setTab(id); } } }, h(Icon, { name: icon, size: 16 }), h('span', null, label), count ? h('span', { className: 'lcw-nav-count' }, String(count)) : null)), h('div', { className: 'lcw-nav-group' }, '配置'), h('button', { type: 'button', className: 'lcw-nav-item', 'aria-current': tab === 'settings' && !selectedId ? 'page' : undefined, title: '设置', onClick: () => { setSelectedId(null); setTab('settings'); } }, h(Icon, { name: 'settings', size: 16 }), h('span', null, '设置与策略'))),
          h('div', { className: 'lcw-nav-foot' }, h('div', { className: 'lcw-nav-foot-title' }, h('span', { className: `lcw-dot ${net === '允许' ? 'lcw-dot-danger' : net === '每次询问' ? 'lcw-dot-warn' : ''}` }), '律师助手模式'), h('p', null, net === '禁止' ? '默认禁止联网外发；处分性动作须律师确认。' : net === '每次询问' ? '联网前逐次询问；处分性动作须律师确认。' : '已允许联网，请注意保密。'), h(Btn, { variant: 'outline', size: 'sm', icon: 'play', style: { width: '100%' }, onClick: () => window.__lcwApi.startLawyerSession(null) }, '新建律师助手会话'))),
        h('main', { className: 'lcw-main' }, h('div', { className: 'lcw-scroll' }, content),
          toast ? h('div', { className: `lcw-toast ${toast.tone === 'error' ? 'error' : ''}`, role: toast.tone === 'error' ? 'alert' : 'status', 'aria-live': 'polite' }, h(Icon, { name: toast.tone === 'error' ? 'alert' : toast.tone === 'info' ? 'shield' : 'check', size: 16 }), h('div', { style: { flex: 1 } }, toast.text), h('button', { type: 'button', onClick: () => setToast(null), 'aria-label': '关闭提示' }, h(Icon, { name: 'close', size: 14 }))) : null),
        modal ? (modal.type === 'record'
          ? h(RecordForm, { kind: modal.kind, initial: modal.initial, matters: snap.matters, members: snap.members, fixedMatterId: modal.kind === 'matter' || modal.kind === 'member' ? null : (modal.initial && modal.initial.matterId) || null, onClose: closeModal, act, busy, onSavedRecord: (record) => {
              if (!record || !record.id) return;
              // 新建项目后直接进入该项目；新建或编辑成员后打开其档案详情（便于确认能力画像与负荷）。
              if (modal.kind === 'matter' && (!modal.initial || !modal.initial.id) && window.__lcwApi.setMatter) window.__lcwApi.setMatter(record.id);
              if (modal.kind === 'member') setModal({ type: 'memberDetail', memberId: record.id });
            } })
          : modal.type === 'assign' ? h(AssignModal, { config: modal, snap, onClose: closeModal, act, busy })
          : modal.type === 'memberDetail' ? (() => { const m = snap.members.find((x) => x.id === modal.memberId); return m ? h(MemberDetailModal, { member: m, snap, onClose: closeModal, busy, openModal: (next) => setModal(next), openMatter: (id, tab) => { closeModal(); openMatter(id, tab); }, act }) : null; })()
          : h(ConfirmModal, { config: modal.type === 'scan' ? { type: 'scan', matter: modal.matter, matters: snap.matters } : modal, onClose: closeModal, act, busy, notify })) : null));
    }

    /* ───────────── 插件入口 ───────────── */
    function makeApi(ctx) {
      let handlers = {};
      async function rpc(method, args) {
        const connection = ctx.get('connection');
        if (!connection || !connection.rpc || typeof connection.rpc.call !== 'function') throw new Error('DSH 连接服务不可用，请刷新页面后重试。');
        const result = await connection.rpc.call('/api', `lawyerWorkbench/${method}`, { args }, new AbortController().signal);
        if (result && result.ok) return result.value;
        const error = result && result.error ? result.error : { message: '未知错误' };
        throw new Error(error.message || error.code || '工作台调用失败');
      }
      const api = {
        setHandlers(h) { handlers = h || {}; },
        snapshot: () => rpc('snapshot', {}),
        execute: (action, payload) => rpc('execute', { request: { action, payload: payload || {} } }),
        readSkill: (name) => rpc('readSkill', { request: { name } }),
        refresh: () => handlers.refresh && handlers.refresh(),
        setMatter(id) { handlers.setMatter && handlers.setMatter(id); },
        deleted(id) { handlers.deleted && handlers.deleted(id); },
        startLawyerSession(matter, customPrompt) {
          try {
            const prompt = customPrompt || (matter ? `请作为律师助手处理项目「${matter.name}」（${matter.code}，id: ${matter.id}）。先调用 lawbench_matter 的 context 读取本项目工作台上下文，简要回报现状与待办，然后等待我的具体指令。` : '请以律师助手工作模式开始。先调用 lawbench_matter 的 brief 读取工作台简报，简要告诉我今天需要关注的期限、任务与待确认事项，然后询问我要处理什么。');
            ctx.uiWorkspace.startSession(undefined, { agentPreset: 'lawyer-assistant', prompt, whenDraftExists: 'append' });
          } catch (error) { throw new Error(`无法新建律师助手会话：${error.message || error}`); }
        },
        openSession(sessionId, notify) {
          try {
            if (!sessionId) throw new Error('缺少会话编号');
            const state = ctx.sessions.list.getSnapshot();
            const exists = state && Array.isArray(state.ids) && state.ids.includes(sessionId);
            if (!exists) { copyText(sessionId); notify('该会话当前不在会话列表中（可能已归档或来自其他工作区）；会话编号已复制。', 'info'); return; }
            ctx.uiWorkspace.openSession(sessionId);
          } catch (error) { notify(`无法打开会话：${error.message || error}`, 'error'); }
        },
        openPath(path, notify) {
          try {
            if (!isAbsoluteLocalPath(path)) throw new Error('相对路径仅作登记，无法直接预览');
            const sb = ctx.get('sidebarRight');
            if (!sb || typeof sb.openResource !== 'function') throw new Error('当前界面未提供右侧预览');
            const normalized = String(path).replace(/\\/g, '/');
            const parts = normalized.split('/').filter(Boolean).map((p, i) => (i === 0 && /^[A-Za-z]:$/.test(p)) ? p : encodeURIComponent(p));
            sb.openResource(`dsh-resource://file/absolute/${parts.join('/')}`, { destination: 'float', revealIfOpened: true });
          } catch (error) {
            copyText(String(path));
            notify(`无法直接预览（${error.message || error}），本地路径已复制，可在文件管理器中粘贴定位。`, 'info');
          }
        },
      };
      return api;
    }

    function PanelIcon({ size, active }) {
      return h(Icon, { name: 'scale', size: size || 16, style: { opacity: active ? 1 : 0.86 } });
    }

    return {
      inject: ['slots', 'layout', 'uiWorkspace', 'sessions'],
      apply(ctx) {
        const api = makeApi(ctx);
        window.__lcwApi = api;
        ctx.effect(() => { const previous = { api: window.__lcwApi }; return () => { if (window.__lcwApi === api) { try { delete window.__lcwApi; } catch { window.__lcwApi = undefined; } } void previous; }; }, 'cn-law-workbench: api');
        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: PANEL_ID, inject: () => ({ host: api }) }, App));
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name: 'sidebar.panellist', id: PANEL_ID, order: 5, label: () => '律师工作台', inject: () => ({}) }, PanelIcon));
      },
    };
  },
});
