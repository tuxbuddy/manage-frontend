'use strict';

const $ = (q) => document.querySelector(q);
const scenario = $('#scenario');
const content = $('#content');
const labels = { critical: '严重', high: '高', medium: '中', low: '低', warning: '警告' };
const tones = { critical: 'danger', high: 'warn', medium: '', low: 'neutral', warning: 'warn' };
const size = 3;
const shield = '<svg viewBox="0 0 76 76" fill="none" stroke="currentColor" stroke-width="2.3" aria-hidden="true"><circle cx="38" cy="38" r="37" fill="#edf5ff" stroke="none"/><path d="M38 12 60 21v14c0 14-8 23-22 29-14-6-22-15-22-29V21Z"/><path d="M32 34v-4a6 6 0 0 1 12 0v4M28 34h20v15H28zM38 39v5"/></svg>';
const messages = {
  off: ['安全事件尚未启用', '采集与入账开关默认关闭。启用前需核对节点条件和项目权限。可在这里查看一组已授权的合成记录。'],
  denied: ['无项目权限', '当前身份无法查看安全事件。切换到有权访问的项目后再试。'],
  degraded: ['节点能力不足', 'node-d 缺少检测引擎，已进入 C 档。没有可用的运行时观测，仍可按原流程检查安全基线。'],
  empty: ['没有符合条件的记录', '当前时间范围内没有匹配结果。可调整筛选条件后重试。'],
  unavailable: ['暂时无法查询', '服务暂时不可用。已清除上次查询的记录，请稍后重试。'],
  pending: ['正在读取授权范围…', '切换场景会使这次查询失效。'],
};
const clock = value => value.slice(11, 19);
const badge = severity => `<span class="tag ${tones[severity]}">${labels[severity]}</span>`;
let generation = 0;
let page = 0;
let records = [];

function change() {
  const token = ++generation;
  const mode = scenario.value;
  records = [];
  page = 0;
  content.replaceChildren();
  if (messages[mode]) {
    const [title, message] = messages[mode];
    content.innerHTML = `<section class="blank">${shield}<h2>${title}</h2><p>${message}</p>
      ${mode === "off" ? '<button class="primary" id="explore">查看授权样例</button>' : ""}</section>`;
    if (mode === 'off') $('#explore').onclick = () => { scenario.value = 'ops'; change(); };
    if (mode === 'pending') setTimeout(() => {
      if (generation === token) { scenario.value = 'ops'; change(); }
    }, 450);
    return;
  }
  if (!['ops', 'noalerts'].includes(mode)) return;
  records = structuredClone(fixture.rows);
  if (mode === 'noalerts') for (const row of records) {
    delete row.alert_ref;
    delete row.external_severity;
  }
  content.innerHTML = `<div id="ledger">
    <div class="row spread source"><b>项目　ops</b><span>2026-12-20　10:00 – 10:02 UTC</span></div>
    <div class="summary"></div>
    <p class="notice"><b>部分节点降级</b>　node-d 缺少检测引擎，C 档不提供运行时事件。</p>
    ${mode === "noalerts" ? '<p class="muted">告警联动已关闭，仅展示事件。</p>' : ""}
    <section class="book">
      <div class="filters">
        <input id="query" aria-label="搜索编号或规则" type="search" placeholder="搜索事件编号或规则" maxlength="60">
        <select aria-label="节点" id="node"><option value="">全部节点</option></select>
        <select aria-label="严重度" id="severity"><option value="">全部严重度</option></select>
        <select aria-label="发生时间" id="period"><option value="">完整时间窗</option><option value="before">10:00:30 之前</option><option value="after">10:00:30 起</option></select>
        <button id="reset">重置</button>
      </div>
      <div id="list"></div>
      <div class="row spread pagination"><span class="muted" id="status"></span>
        <div class="row"><button id="prev">上一页</button><button id="next">下一页</button></div>
      </div>
    </section>
  </div><aside id="detail" aria-label="事件详情" hidden></aside>`;
  for (const n of new Set(records.map(r => r.node))) $('#node').add(new Option(n, n));
  for (const k of ['critical', 'high', 'medium', 'low']) $('#severity').add(new Option(labels[k], k));
  const count = fn => records.filter(fn).length;
  const cards = [
    ['事件总数', records.length, '已按事件编号去重'],
    ['高及以上', count(r => ['critical', 'high'].includes(r.event.severity)), '仅统计原始严重度'],
    ['关联告警', count(r => r.alert_ref), mode === 'ops' ? '可从事件查看' : '联动关闭'],
    ['检测引擎', new Set(records.map(r => r.event.engine)).size, 'Falco 与 auditd'],
  ];
  for (const [label, number, note] of cards) {
    $('.summary').insertAdjacentHTML('beforeend', `<div class="card"><span>${label}</span><strong>${number}</strong><small>${note}</small></div>`);
  }
  $('.filters').oninput = () => { page = 0; draw(); };
  $('#reset').onclick = () => {
    for (const control of document.querySelectorAll('.filters input,.filters select')) control.value = '';
    page = 0;
    draw();
  };
  $('#prev').onclick = () => { page--; draw(); };
  $('#next').onclick = () => { page++; draw(); };
  draw();
}

function draw() {
  closeDetail();
  const query = $('#query').value.trim().toLowerCase();
  const node = $('#node').value;
  const severity = $('#severity').value;
  const period = $('#period').value;
  const found = records.filter(({event_id, event, node: source}) =>
    (event_id + ' ' + event.kind).toLowerCase().includes(query) &&
    (!node || node === source) && (!severity || severity === event.severity) &&
    (!period || (clock(event.observed_at) < '10:00:30') === (period === 'before')));
  const rows = found.slice(page * size, (page + 1) * size);
  $('#list').innerHTML = rows.length ? `<table><thead><tr>${["发生时间", "事件", "原始级别", "规则", "节点", "引擎", "告警"].map(x => "<th>" + x + "</th>").join("")}</tr></thead><tbody></tbody></table>` :
    '<div class="blank"><h2>没有符合条件的记录</h2><p>更改条件或重置筛选。</p></div>';
  for (const r of rows) {
    const tr = $('tbody').insertRow();
    tr.dataset.id = r.event_id;
    const values = [
      `<time>${clock(r.event.observed_at)}</time>`,
      `<button class="link open">${r.event_id}</button>`, badge(r.event.severity),
      `<code>${r.event.kind}</code>`, r.node, r.event.engine,
      r.alert_ref ? '<button class="link alert">查看告警 ↗</button>' : '<span class="muted">未关联</span>',
    ];
    for (const [i, val] of values.entries()) {
      const cell = tr.insertCell();
      cell.dataset.label = $('thead').rows[0].cells[i].textContent;
      cell.innerHTML = val;
    }
    const open = tr.querySelector('.open');
    open.onclick = () => show(r.event_id, false, open);
    const alert = tr.querySelector('.alert');
    if (alert) alert.onclick = () => show(r.event_id, true, alert);
  }
  $('#status').textContent = '匹配 ' + found.length + ' 条　·　第 ' + (page + 1) + ' 页';
  $('#prev').disabled = page === 0;
  $('#next').disabled = (page + 1) * size >= found.length;
}

function closeDetail() {
  const panel = $('#detail');
  if (!panel) return;
  $('#ledger').inert = false;
  panel.hidden = true;
  panel.replaceChildren();
}

function show(id, alert, trigger) {
  const r = records.find(x => x.event_id === id);
  if (!r || (alert && !r.alert_ref)) return;
  const panel = $('#detail');
  const e = r.event;
  const late = (Date.parse(r.received_at) - Date.parse(e.observed_at)) / 1000;
  const entries = [
    ['事件编号', id], ['规则', e.kind], ['来源', r.node + ' · ' + e.engine + ' / ' + r.tier + ' 档'],
    ['发生时间', clock(e.observed_at) + ' UTC'], ['接收时间', clock(r.received_at) + ' UTC　+' + late + ' 秒'],
  ];
  panel.hidden = false;
  $('#ledger').inert = true;
  panel.innerHTML = `<div class="row spread"><h2>${alert ? "关联告警" : "事件详情"}</h2><button id="close">关闭</button></div>
    <div class="row detail-title"><h2>${alert ? r.alert_ref : id}</h2>${badge(alert ? r.external_severity : e.severity)}</div>
    <dl></dl>
    <p class="notice" id="explain"></p>
    <div id="action"></div>`;
  for (const [label, value] of entries) {
    const dt = document.createElement('dt');
    const dd = document.createElement('dd');
    dt.textContent = label;
    dd.textContent = value;
    panel.querySelector('dl').append(dt, dd);
  }
  $('#explain').textContent = alert ?
    `原始事件为${labels[e.severity]}级（${e.severity}），告警中心显示为${labels[r.external_severity]}（${r.external_severity}）。` :
    (r.alert_ref ? '已关联一条告警，重复上报未创建新告警。' :
      scenario.value === 'noalerts' ? '本次演练已关闭告警联动。' : '未达到高等级，保留事件记录。');
  if (r.alert_ref) {
    const btn = document.createElement('button');
    btn.className = 'primary';
    btn.textContent = alert ? '返回原事件' : '查看关联告警';
    btn.onclick = () => show(id, !alert, trigger);
    $('#action').append(btn);
  }
  if (!alert) {
    panel.insertAdjacentHTML('beforeend', '<h3>授权字段 · JSON</h3><pre></pre>');
    panel.querySelector('pre').textContent = JSON.stringify(e, null, 2);
  }
  $('#close').onclick = () => { closeDetail(); trigger.focus(); };
  $('#close').focus({ preventScroll: true });
  panel.scrollTop = 0;
}

scenario.onchange = change;
document.addEventListener('keydown', event => { if (event.key === 'Escape') $('#close')?.click(); });
change();
