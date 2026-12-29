'use strict';

// A fixed C05 review example. Nothing here authorizes access or sends a request.
(() => {
  const $ = id => document.getElementById(id);
  const layout = $('layout').content;
  $('layout').remove();
  const data = structuredClone(fixture.example);
  const ids = ['ev_001', 'ev_002', 'ev_003'];
  const names = ['调度等待 P95', '节流周期增量', '宿主 CPU 均值'];
  const units = ['ms', '次', '%'];
  const labels = { accept: '采纳排查方向', reject: '驳回建议', supplement: '补充根因' };
  const steps = { read_quota_history: '查阅配额历史', read_concurrency_history: '核对并发变化' };
  const byId = id => data.snapshot.records.find(r => r.evidence_id === id);
  const ref = id => data.references[id];
  const name = id => names[ids.indexOf(id)];
  const value = id => byId(id).value + ' ' + units[ids.indexOf(id)];
  const time = date => date.slice(11, 19);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  let epoch = 0;
  let mode;
  let phase;
  let selected;
  let request;
  let inspection;
  let expired;
  let feedback = structuredClone(fixture.after_stop.feedback);

  function element(tag, text, className) {
    const el = document.createElement(tag);
    if (text !== undefined) el.textContent = text;
    if (className) el.className = className;
    return el;
  }

  function button(id, label, action, className) {
    const b = element('button', label, className);
    b.id = id;
    b.type = 'button';
    b.onclick = action;
    return b;
  }

  function authorize() {
    return mode === $('scenario').value && ['off', 'ready', 'timeout', 'slow', 'stale'].includes(mode)
      && same(fixture.example.binding, data.binding) && fixture.example.session === data.session;
  }

  function deny() {
    epoch++;
    request = inspection = undefined;
    selected = new Set();
    feedback = [];
    phase = 'denied';
    const empty = element('section', '', 'blank');
    empty.append(element('h2', '当前无法访问该告警'),
      element('p', '上下文已变化。已清空原诊断、建议、人工记录与复测，请重新确认访问范围。'));
    $('app').replaceChildren(empty);
  }

  function allowed() {
    if (!authorize()) { deny(); return false; }
    return true;
  }

  function recordIssue(id, snapshot) {
    if (!snapshot.records.some(r => r.evidence_id === id)) return '未在本次确认范围内';
    if (expired && id === 'ev_002') return '引用已过期，等待新样本';
    const live = fixture.example.snapshot;
    const entries = live.records.filter(r => r.evidence_id === id);
    const window = live.observed_window;
    if (!byId(id) || entries.length !== 1 || !same(window, data.snapshot.observed_window)
        || live.target !== data.snapshot.target || live.attempt_ref !== data.snapshot.attempt_ref
        || fixture.example.references[id] !== ref(id)) return '对象、尝试或引用关系已变化';
    const [record] = entries;
    if (record.quality !== 'valid' || !(Date.parse(window.start) <= Date.parse(record.observed_at)
        && Date.parse(record.observed_at) < Date.parse(window.end))) return '观测失效或超出时间窗';
    if (!same(record, byId(id))) return '记录与确认快照不一致';
    return '';
  }

  function updateEvidence() {
    if (!allowed()) return;
    $('evidence').replaceChildren();
    $('record').replaceChildren();
    $('record').hidden = true;
    for (const id of ids) {
      const why = recordIssue(id, data.snapshot);
      const b = button('show-' + id, '', () => {
        if (!allowed()) return;
        if (recordIssue(id, data.snapshot)) { invalidate(); return; }
        showRecord(id);
      });
      const title = element('span', name(id));
      title.append(element('small', why || byId(id).resource_id));
      b.append(element('span', ref(id), 'tag neutral'), title,
        element('span', why ? '不可用' : value(id), 'num'));
      b.setAttribute('aria-expanded', 'false');
      b.disabled = Boolean(why);
      $('evidence').append(b);
    }
  }

  function showRecord(id) {
    const target = $('record');
    const r = byId(id);
    const window = data.snapshot.observed_window;
    const title = element('h3', ref(id) + ' · ' + name(id));
    const list = element('dl');
    for (const [key, text] of [
      ['关联', data.binding.case_ref + ' · D / 2 · ' + data.binding.snapshot],
      ['对象', r.resource_id + ' · ' + r.kind],
      ['前窗 UTC', window.start.slice(0, 10) + ' ' + time(window.start) + '–' + time(window.end)],
      ['观测 UTC', time(r.observed_at) + ' · ' + r.labels.samples + ' 个采样'],
      ['读数', value(id) + ' · ' + r.labels.statistic + ' · ' + r.quality],
    ]) list.append(element('dt', key), element('dd', text));
    target.replaceChildren(title, list, button('close-record', '收起证据', () => {
      updateEvidence();
      $('show-' + id)?.focus();
    }, 'link'));
    target.hidden = false;
    title.tabIndex = -1;
    for (const key of ids) $('show-' + key).setAttribute('aria-expanded', String(key === id));
    title.focus();
  }

  function retest() {
    if (!allowed()) return;
    const index = Number($('retest').value);
    const choices = fixture.comparisons.filter(c => c.attempt === index && c.task === 'T'
      && c.case_ref === data.binding.case_ref && c.diagnosis === data.binding.diagnosis
      && c.diagnosis_attempt === data.binding.attempt);
    const result = $('comparison');
    result.replaceChildren();
    const [c] = choices;
    if (choices.length !== 1 || !same(c, originals[index - 1])) {
      result.append(element('p', '无法判定，比较对象或尝试不一致。', 'notice'));
      return;
    }
    const caption = element('p', '处置完成 ' + time(c.action_completed_at)
      + ' · 后窗 ' + c.window.map(time).join('–') + ' UTC', 'muted');
    if (c.verdict === 'inconclusive') {
      const reason = c.samples === 0 ? '后窗缺少观测。' : '处置在后窗开始后才完成。';
      result.append(element('p', '无法判定。' + reason, 'notice'), caption);
      return;
    }
    const row = element('div', '', 'row');
    row.append(element('span', c.before_ms + ' → ' + c.after_ms + ' ms', 'num'),
      element('span', c.change_percent === 0 ? '未改善' : '下降 ' + c.change_percent + '%', 'tag neutral'));
    result.append(row, element('p', '后窗 ' + c.samples + ' 个采样，P95 仍高于 10 ms 阈值。'), caption);
  }

  function history() {
    $('history').replaceChildren();
    for (const entry of feedback) {
      const li = element('li');
      li.append(element('span', entry.id + ' · ' + entry.advice, 'tag neutral'),
        element('b', labels[entry.decision], 'decision'));
      if (entry.correction) li.append(element('span', entry.correction));
      $('history').append(li);
    }
    if (!feedback.length) $('history').append(element('li', '当前会话暂无意见。', 'muted'));
  }

  function reviewForm() {
    const select = element('select');
    select.id = 'decision';
    for (const [key, text] of Object.entries(labels)) select.add(new Option(text, key));
    const label = element('label', '对 V1 的判断');
    label.append(select);
    const note = element('textarea');
    note.id = 'correction';
    note.placeholder = '补充根因时请写明理由，仅用脱敏信息';
    note.setAttribute('aria-label', '人工意见');
    note.maxLength = 180;
    const message = element('p', '', 'muted');
    message.id = 'feedback-status';
    message.setAttribute('role', 'status');
    const save = button('save', '记录判断', () => {
      if (!checkRequest()) return;
      const decision = select.value;
      const correction = note.value.trim();
      if (!(Object.hasOwn(labels, decision)) || (decision === 'supplement' && !correction)) {
        message.textContent = '请填写补充理由。';
        return;
      }
      const last = feedback.at(-1);
      if (last && last.decision === decision && last.correction === correction) {
        message.textContent = '这条意见已记录。';
        return;
      }
      feedback.push({ id: 'F' + (feedback.length + 1), advice: data.advice,
        decision, correction, previous: last?.id ?? null });
      history();
      message.textContent = '已追加人工判断，建议原文和告警状态保持不变。';
    });
    $('feedback').replaceChildren(label, note, save, message);
  }

  function checkRequest() {
    if (!allowed() || mode === 'off' || !request || request.epoch !== epoch) return false;
    const snapshot = request.snapshot;
    const errors = ids.map(id => recordIssue(id, snapshot));
    if (errors.some(Boolean) || !same(fixture.example.original, data.original)
        || fixture.example.config !== data.config || fixture.example.advice !== data.advice) {
      invalidate(errors);
      return false;
    }
    return true;
  }

  function invalidate(issues) {
    if (!allowed()) return;
    const errors = issues || ids.map(id => recordIssue(id, request?.snapshot ?? data.snapshot));
    phase = 'invalid';
    const count = errors.filter(Boolean).length;
    request = undefined;
    inspection = undefined;
    updateEvidence();
    $('feedback').replaceChildren();
    $('state').textContent = '引用未通过';
    $('advice').replaceChildren(element('p', fixture.refused.root_cause, 'notice'));
    for (const [i, reason] of errors.entries()) {
      if (reason) $('advice').append(element('p', ref(ids[i]) + ' · ' + reason));
    }
    if (!count) $('advice').append(element('p', '原文版本或引用关系已变化。'));
    $('status').textContent = '可核验 ' + (count ? 3 - count : 0) + ' / 3 · 建议与反馈入口已隐藏。';
  }

  function showAdvice() {
    if (!checkRequest()) return;
    phase = 'answered';
    const { conclusion, claims, missing, next_checks: stepsToCheck } = data.original;
    const box = element('div', '', 'box');
    box.id = 'original';
    box.append(element('h3', '建议原文 V1 · 低置信度'), element('p', conclusion.phenomenon),
      element('p', conclusion.root_cause));
    $('advice').replaceChildren(box);
    $('state').textContent = '仅供核对';
    $('status').textContent = '可核验 3 / 3 · Q1 仅模拟提交一次。';
    const [claim] = claims;
    const statement = element('p', claim.hypothesis);
    $('advice').append(statement);
    for (const [label, keys, style] of [
      ['支持', claim.supporting_ids, 'green'], ['反证', claim.opposing_ids, 'warn'],
    ]) {
      const group = element('div', '', 'reference');
      group.append(element('span', label, 'tag ' + style));
      for (const id of keys) {
        group.append(button('cite-' + id, ref(id) + ' · ' + name(id) + ' ' + value(id), () => {
          if (checkRequest()) showRecord(id);
        }, 'link'));
      }
      $('advice').append(group);
    }
    for (const [title, text] of [['缺少证据', missing.join('、')],
      ['下一步由人工核对', stepsToCheck.map(k => steps[k]).join('、')]]) {
      const block = element('div', '', 'group');
      block.append(element('h3', title), element('p', text));
      $('advice').append(block);
    }
    reviewForm();
  }

  function submit() {
    if (!allowed() || phase !== 'preview' || request || !$('consent').checked) return;
    const snapshot = chosenSnapshot();
    if (!snapshot.records.length || !same(snapshot, inspection)) return;
    if (snapshot.records.some(r => recordIssue(r.evidence_id, snapshot))
        || fixture.example.config !== data.config) {
      invalidate(ids.map(id => recordIssue(id, snapshot)));
      return;
    }
    phase = 'pending';
    const job = { epoch, snapshot };
    request = job;
    inspection = undefined;
    $('advice').replaceChildren(element('p', '正在核对本次确认的快照…'));
    $('state').textContent = '核对中';
    $('status').textContent = 'Q1 已模拟提交一次。';
    if (mode === 'timeout') {
      phase = 'unknown';
      $('state').textContent = '超时';
      $('advice').replaceChildren(element('p', '结果未知。可继续诊断和复测，不会自动重发。', 'notice'),
        button('query', '查看原请求状态', () => {
          if (allowed() && request === job) $('status').textContent = 'Q1 结果仍未知，未重新提交。';
        }, 'link'));
    }
    setTimeout(() => {
      if (epoch !== job.epoch || request !== job || phase !== 'pending') return;
      expired = mode === 'stale';
      showAdvice();
    }, mode === 'slow' ? 1200 : 80);
  }

  function chosenSnapshot() {
    return { ...data.snapshot, records: data.snapshot.records.filter(r => selected.has(r.evidence_id)) };
  }

  function preview() {
    if (!allowed() || mode === 'off' || phase !== 'idle') return;
    phase = 'preview';
    selected = new Set(ids);
    const info = element('p', '仅预览这次诊断的代号、对象、前窗和所选证据摘要。实际发送 0 次。');
    const list = element('div', '', 'box');
    const pre = element('pre');
    pre.id = 'payload';
    const consent = element('input');
    consent.id = 'consent';
    consent.type = 'checkbox';
    const confirm = button('confirm', '确认模拟解读', submit, 'primary');
    const update = () => {
      if (!allowed()) return;
      if (ids.some(id => selected.has(id) && recordIssue(id, data.snapshot))) { invalidate(); return; }
      inspection = chosenSnapshot();
      pre.textContent = JSON.stringify(inspection, null, 2);
      consent.checked = false;
      consent.disabled = !selected.size;
      confirm.disabled = true;
      $('status').textContent = '已选 ' + selected.size + ' / 3 项。更改范围后请重新确认。';
    };
    for (const id of ids) {
      const input = element('input');
      input.type = 'checkbox';
      input.id = 'include-' + id;
      input.checked = true;
      input.onchange = () => {
        if (input.checked) selected.add(id);
        else selected.delete(id);
        update();
      };
      const label = element('label');
      label.append(input, element('span', id + ' · ' + name(id) + ' ' + value(id)));
      list.append(label);
    }
    consent.onchange = () => { confirm.disabled = !consent.checked || !selected.size; };
    const agreement = element('label');
    agreement.append(consent, element('span', '已核对发送范围与字段'));
    const details = element('details');
    details.open = true;
    details.append(element('summary', '模拟发送的全部字段'), pre);
    const actions = element('div', '', 'row buttons');
    actions.append(confirm, button('cancel', '取消', reset));
    $('state').textContent = '提交前预览';
    $('advice').replaceChildren(info, list, details, agreement, actions);
    update();
  }

  function reset() {
    epoch++;
    mode = $('scenario').value;
    if (!allowed()) return;
    phase = 'idle';
    request = inspection = undefined;
    expired = false;
    selected = new Set();
    $('app').replaceChildren(layout.cloneNode(true));
    $('retest').onchange = retest;
    updateEvidence();
    retest();
    history();
    const off = mode === 'off';
    $('state').textContent = off ? '未启用' : '已授权';
    const box = element('div', '', 'off');
    box.append(element('p', off ? '可独立核对三条诊断记录和复测分支。选择已授权场景后可预览示例。'
      : '仅回放已核对的固定样本。提交前可检查每个字段，删减后需要重新确认。'));
    if (!off) box.append(button('start', '预览本次解读', preview, 'primary'));
    $('advice').append(box);
  }

  const originals = structuredClone(fixture.comparisons);
  $('scenario').onchange = reset;
  reset();
})();
