(() => {
  const study = globalThis.A09;
  const key = 'tuxbuddy.a09.v1';
  const el = (id) => document.getElementById(id);
  const each = (selector, callback) => document.querySelectorAll(selector).forEach(callback);
  const blank = () => ({ marks: {}, help: [], ratings: {}, misreads: [] });
  const warn = (message) => {
    el('notice').textContent = message;
    el('notice').classList.add('warning');
  };
  let book = {};
  let saved;
  let writable = true;
  const reloadWarning = '另一窗口已更改记录。请关闭此窗口后只在一个窗口继续。';
  try {
    saved = localStorage.getItem(key);
    book = JSON.parse(saved ?? '{}');
    if (!book || typeof book !== 'object' || Array.isArray(book)) throw new Error('invalid local data');
  } catch {
    book = {};
    writable = false;
    warn('无法读取本机记录，正式记录已锁定。请在支持本地存储的普通窗口打开。');
  }
  let seat = study.seats.find((name) => book[name]?.start && book[name].end == null) ?? 'demo';
  const row = () => {
    book[seat] ??= blank();
    return book[seat];
  };
  const timeText = (value) => {
    if (value == null) return '—';
    const s = Math.floor(value);
    return [Math.floor(s / 60), s % 60].map((n) => String(n).padStart(2, '0')).join(':');
  };
  const choices = (select, title, options) => {
    select.add(new Option(title, ''));
    Object.entries(options).forEach(([code, label]) => select.add(new Option(label, code)));
  };
  const labelled = (id, name, item) => {
    const label = document.createElement('label');
    label.append(name, item);
    el(id).append(label);
    return label;
  };
  function tick() {
    const r = row();
    const t = study.times(r);
    el('clock').textContent = timeText(t.total);
    el('found').textContent = timeText(t.found);
    el('wait').textContent = timeText(t.waiting);
    el('active').textContent = timeText(t.active);
  }
  function render(onChange) {
    const r = row();
    const rehearsal = seat === 'demo';
    const running = Boolean(r.start && r.end == null && (writable || rehearsal));
    const waiting = r.waitStart != null && r.waitEnd == null;
    const exportable = study.report(book).recorded;
    el('current').textContent = rehearsal ? '演练 · 不计入样本' : `${seat  } · 正式记录`;
    el('total').textContent = `${exportable  } / 5 已归档`;
    el('download').disabled = exportable === 0;
    el('confirm').hidden = true;
    each('[data-seat]', (b) => {
      const name = b.dataset.seat;
      b.textContent = name === 'demo' ? '演练' : name;
      if (book[name]?.end != null) b.textContent += ' ✓';
      b.setAttribute('aria-pressed', String(name === seat));
      b.disabled = (running && name !== seat) || (!writable && name !== 'demo');
    });
    let phase = '等待开始';
    if (running) phase = '正在定位';
    if (waiting) phase = '等待复测';
    if (r.waitEnd != null) phase = '解释结果';
    if (r.end != null) phase = `已归档 · ${  study.outcomes[r.outcome]}`;
    el('phase').textContent = phase;
    el('begin').hidden = Boolean(r.start);
    el('archive').hidden = !running;
    el('consentLabel').hidden = rehearsal;
    el('consent').checked = Boolean(r.consent);
    el('consent').disabled = Boolean(r.start);
    el('install').value = (rehearsal ? r.install : book.install) ?? '';
    el('setup').value = r.setup ?? '';
    el('install').disabled = Boolean(r.start) || (!rehearsal && exportable > 0);
    el('setup').disabled = Boolean(r.start);
    el('begin').disabled = !rehearsal && (!writable || !r.consent || book.install == null || r.setup == null);
    el('archive').disabled = Boolean(study.invalid(r));
    el('validation').textContent = running ? study.invalid(r) : '';
    each('[data-mark]', (b) => {
      const at = r.marks[b.dataset.mark];
      b.querySelector('em').textContent = timeText(at);
      b.setAttribute('aria-pressed', String(at != null));
      b.disabled = !running || r.waitStart != null;
    });
    ['helpStep', 'helpReason', 'help', 'outcome'].forEach((id) => { el(id).disabled = !running; });
    el('helps').replaceChildren();
    r.help.forEach((h, index) => {
      const item = document.createElement('li');
      item.textContent = [timeText(h.at), study.steps[h.step], study.reasons[h.reason]].join(' · ');
      if (running) {
        const remove = document.createElement('button');
        remove.textContent = '撤销';
        remove.className = 'text';
        remove.onclick = () => { r.help.splice(index, 1); onChange(); };
        item.append(remove);
      }
      el('helps').append(item);
    });
    el('startWait').disabled = !running || r.waitStart != null;
    el('endWait').disabled = !running || !waiting;
    each('[data-grade]', (item) => {
      item.value = r.ratings[item.dataset.grade] ?? '';
      item.disabled = !running || r.waitEnd == null;
    });
    each('[data-mistake]', (item) => {
      item.checked = r.misreads.includes(item.dataset.mistake);
      item.disabled = !running;
    });
    el('outcome').value = r.outcome ?? '';
    el('exit').value = r.exit ?? '';
    el('exit').disabled = !running || !r.outcome || r.outcome === 'complete';
    tick();
  }
  function save() {
    if (writable) {
      try {
        if (localStorage.getItem(key) !== saved) {
          warn(reloadWarning);
          writable = false;
        } else {
          saved = JSON.stringify(book);
          localStorage.setItem(key, saved);
        }
      } catch {
        writable = false;
        warn('本次无法写入本机。请先导出已归档记录，保留当前窗口。');
      }
    }
    render(save);
  }
  function bind() {
    ['demo', ...study.seats].forEach((name) => {
      const button = document.createElement('button');
      button.dataset.seat = name;
      button.onclick = () => {
        seat = name;
        el('helpStep').value = '';
        el('helpReason').value = '';
        render(save);
      };
      el('slots').append(button);
    });
    choices(el('helpStep'), '求助步骤', study.steps);
    choices(el('helpReason'), '求助原因', study.reasons);
    choices(el('outcome'), '选择结束方式', study.outcomes);
    choices(el('exit'), '退出位置', study.steps);
    Object.entries(study.ratings).forEach(([code, name]) => {
      const input = document.createElement('select');
      choices(input, '待记录', study.grades);
      input.dataset.grade = code;
      input.onchange = () => { row().ratings[code] = input.value; save(); };
      labelled('ratings', name, input);
    });
    Object.entries(study.mistakes).forEach(([code, name]) => {
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.dataset.mistake = code;
      box.onchange = () => {
        let list = row().misreads.filter((item) => item !== code);
        if (box.checked) {
          list = code === 'none' ? [] : list.filter((item) => item !== 'none');
          list.push(code);
        }
        row().misreads = list;
        save();
      };
      const label = labelled('misreads', name, box);
      label.prepend(box);
      label.className = 'check';
    });
    ['install', 'setup'].forEach((id) => {
      el(id).onchange = () => {
        const target = id === 'install' && seat !== 'demo' ? book : row();
        target[id] = study.number(el(id).valueAsNumber);
        save();
      };
    });
    el('consent').onchange = () => { row().consent = el('consent').checked; save(); };
    el('begin').onclick = () => { row().start = Date.now(); save(); };
    each('[data-mark]', (b) => {
      b.onclick = () => {
        const r = row();
        const name = b.dataset.mark;
        r.marks[name] = r.marks[name] == null ? study.elapsed(r) : null;
        save();
      };
    });
    el('help').onclick = () => {
      const step = el('helpStep').value;
      const reason = el('helpReason').value;
      if (!step || !reason) {
        el('validation').textContent = '请先选择求助步骤和原因。';
        el(!step ? 'helpStep' : 'helpReason').focus();
        return;
      }
      row().help.push({ step, reason, at: study.elapsed(row()) });
      el('helpStep').value = '';
      el('helpReason').value = '';
      save();
    };
    el('startWait').onclick = () => { row().waitStart = study.elapsed(row()); save(); };
    el('endWait').onclick = () => { row().waitEnd = study.elapsed(row()); save(); };
    ['outcome', 'exit'].forEach((id) => {
      el(id).onchange = () => {
        row()[id] = el(id).value;
        if (row().outcome === 'complete') delete row().exit;
        save();
      };
    });
    el('archive').onclick = () => {
      if (study.invalid(row())) return;
      row().end = study.elapsed(row());
      save();
    };
    el('erase').onclick = () => { el('confirm').hidden = !el('confirm').hidden; };
    el('confirm').onclick = () => { delete book[seat]; save(); };
    el('download').onclick = () => {
      const report = study.report(book);
      if (!report.recorded) return;
      const link = document.createElement('a');
      const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
      link.href = URL.createObjectURL(blob);
      link.download = `tuxbuddy-a09-${  report.recorded  }.json`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    };
  }
  bind();
  render(save);
  setInterval(tick, 250);
})();
