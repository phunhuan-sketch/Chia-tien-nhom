(function () {
  'use strict';

  const STORAGE_KEY = 'chia-tien-nhom';
  const $app = document.getElementById('app');
  const $dialog = document.getElementById('dialog');
  const $toast = document.getElementById('toast');

  /* ---------- Tiện ích ---------- */

  const numberFormat = new Intl.NumberFormat('vi-VN', { useGrouping: 'always', maximumFractionDigits: 0 });
  const number = (n) => numberFormat.format(Math.abs(n));
  const money = (n) => number(n) + '\u00a0đ';
  const sign = (n) => (n > 0 ? '+' : n < 0 ? '−' : '');
  const tone = (n) => (n > 0 ? 'pos' : n < 0 ? 'neg' : 'zero');
  const dateText = (iso) => iso.split('-').reverse().join('/');
  const clean = Logic.cleanName;
  const newId = () => Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);

  function today() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  /* Tạo phần tử DOM. Nội dung luôn là văn bản thuần nên tên nhập vào không thể chèn mã. */
  function h(tag, attrs, ...children) {
    const el = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs || {})) {
      if (value === false || value == null) continue;
      if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
      else el.setAttribute(key, value === true ? '' : value);
    }
    el.append(...children.flat().filter((c) => c !== false && c != null));
    return el;
  }

  let toastTimer;
  function toast(message) {
    $toast.textContent = message;
    $toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $toast.classList.remove('show'), 3500);
  }

  /* Hộp thoại dùng chung. Có `label` thì hỏi một ô chữ; `check` trả về câu báo lỗi nếu có. */
  function ask({ title, text, ok, danger, label, value = '', check }) {
    return new Promise((resolve) => {
      let result = null;
      const error = h('p', { class: 'error', role: 'alert' });
      const input = label && h('input', { type: 'text', id: 'dialog-input', value, maxlength: 60, autocomplete: 'off' });
      const form = h('form', {
        novalidate: true,
        onsubmit(event) {
          event.preventDefault();
          if (input) {
            const answer = clean(input.value);
            const problem = check(answer);
            if (problem) { error.textContent = problem; input.focus(); return; }
            result = answer;
          } else result = true;
          $dialog.close();
        },
      },
      h('h2', { id: 'dialog-title' }, title),
      text && h('p', {}, text),
      input && h('label', { for: 'dialog-input' }, label), input, error,
      h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'btn', onclick: () => $dialog.close() }, 'Hủy'),
        h('button', { type: 'submit', class: 'btn ' + (danger ? 'danger' : 'primary') }, ok)));
      $dialog.setAttribute('aria-labelledby', 'dialog-title');
      $dialog.replaceChildren(form);
      $dialog.addEventListener('close', () => resolve(result), { once: true });
      $dialog.showModal();
      if (input) { input.focus(); input.select(); }
    });
  }

  /* ---------- Lưu trữ ---------- */

  let state = { version: 1, trips: [] };

  function load() {
    let raw = null;
    try {
      raw = localStorage.getItem(STORAGE_KEY);
      state = raw ? Logic.validateData(JSON.parse(raw)) : { version: 1, trips: [] };
    } catch (err) {
      state = { version: 1, trips: [] };
      // Giữ lại bản gốc để không ghi đè mất dữ liệu bị lỗi.
      try { if (raw) localStorage.setItem(STORAGE_KEY + '-loi-' + Date.now(), raw); } catch (e) { /* bỏ qua */ }
      toast('Không đọc được dữ liệu đã lưu.');
    }
  }

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      return true;
    } catch (err) {
      toast('Chưa lưu được vào máy. Hãy xuất file sao lưu ngay.');
      return false;
    }
  }

  const findTrip = (id) => state.trips.find((t) => t.id === id);
  const nameOf = (trip, id) => trip.members.find((m) => m.id === id).name;

  /* ---------- Điều hướng: #/  |  #/t/<id>/<tab>  |  #/t/<id>/khoan/<moi|id> ---------- */

  const go = (path) => { location.hash = path; };
  const back = (path) => { location.replace('#' + path); };

  function render() {
    const [, id, page = 'chi', expenseId] = location.hash.replace(/^#\/?/, '').split('/');
    const trip = id && findTrip(id);
    if (!trip) {
      document.title = 'Chia tiền nhóm';
      $app.replaceChildren(...viewTrips());
      return;
    }
    document.title = trip.name + ' – Chia tiền nhóm';
    if (page === 'khoan') $app.replaceChildren(...viewExpenseForm(trip, expenseId));
    else $app.replaceChildren(...viewTrip(trip, page));
  }

  function commit(message) {
    if (save() && message) toast(message);
    render();
  }

  /* ---------- Danh sách chuyến đi ---------- */

  function viewTrips() {
    const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, id: 'import-file', onchange: importFile });
    return [
      h('header', { class: 'bill' }, h('div', { class: 'wrap' },
        h('h1', {}, 'Chia tiền nhóm'),
        h('p', {}, 'Ghi khoản chi, xem ai trả ai bao nhiêu.'))),
      h('main', { class: 'wrap with-cta' },
        state.trips.length
          ? h('ul', { class: 'list' }, state.trips.map((t) => h('li', {},
            h('a', { class: 'row', href: '#/t/' + t.id + '/chi' },
              h('span', { class: 'grow' }, h('strong', {}, t.name),
                h('small', {}, t.members.length + ' người, ' + t.expenses.length + ' khoản chi')),
              h('span', { class: 'num' }, money(Logic.totalSpent(t)))))))
          : h('p', { class: 'empty' }, 'Chưa có chuyến đi nào. Tạo chuyến đầu tiên, rồi thêm thành viên và khoản chi.'),
        h('section', { class: 'backup' },
          h('h2', {}, 'Sao lưu'),
          h('p', { class: 'note' }, 'Dữ liệu chỉ nằm trên máy này. Xuất file để phòng mất dữ liệu hoặc chuyển sang máy khác.'),
          h('div', { class: 'actions' },
            h('button', { class: 'btn', type: 'button', disabled: !state.trips.length, onclick: exportFile }, 'Xuất file'),
            h('button', { class: 'btn', type: 'button', onclick: () => file.click() }, 'Nhập file'), file))),
      h('div', { class: 'cta' }, h('button', { class: 'btn primary', type: 'button', onclick: createTrip }, 'Tạo chuyến đi')),
    ];
  }

  async function createTrip() {
    const name = await ask({ title: 'Tạo chuyến đi', label: 'Tên chuyến đi', ok: 'Tạo', check: (v) => Logic.tripNameError(state.trips, v) });
    if (!name) return;
    const trip = { id: newId(), name, members: [], expenses: [], payments: [] };
    state.trips.unshift(trip);
    save();
    go('/t/' + trip.id + '/nguoi');
  }

  async function exportFile() {
    const fileName = 'chia-tien-nhom-' + today() + '.json';
    const file = new File([JSON.stringify(state, null, 2)], fileName, { type: 'application/json' });
    // Trên iPhone, bảng chia sẻ cho phép "Lưu vào Tệp", ổn định hơn tải xuống.
    if (/iPhone|iPad|iPod/.test(navigator.userAgent) && navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return; }
      catch (err) { if (err.name === 'AbortError') return; }
    }
    const url = URL.createObjectURL(file);
    const link = h('a', { href: url, download: fileName });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    toast('Đã xuất ' + fileName);
  }

  async function importFile(event) {
    const input = event.target;
    const file = input.files[0];
    input.value = '';
    if (!file) return;
    let data;
    try { data = Logic.validateData(JSON.parse(await file.text())); }
    catch (err) {
      toast(err instanceof SyntaxError ? 'File không đúng định dạng sao lưu.' : err.message);
      return;
    }
    const twins = Logic.importNamesError(data.trips);
    if (twins) { toast(twins); return; }
    const replaced = data.trips.filter((t) => findTrip(t.id));
    const added = data.trips.length - replaced.length;
    const yes = await ask({
      title: 'Nhập file sao lưu?',
      text: 'Thêm mới ' + added + ' chuyến đi. '
        + (replaced.length ? 'Thay bằng bản trong file: ' + replaced.map((t) => t.name).join(', ') + '. ' : '')
        + 'Các chuyến đi khác giữ nguyên.',
      ok: 'Nhập', danger: replaced.length > 0,
    });
    if (!yes) return;
    const incoming = new Map(data.trips.map((t) => [t.id, t]));
    const kept = state.trips.map((t) => {
      const next = incoming.get(t.id) || t;
      incoming.delete(t.id);
      return next;
    });
    state.trips = [...incoming.values(), ...kept];
    commit('Đã nhập ' + data.trips.length + ' chuyến đi');
  }

  /* ---------- Chi tiết chuyến đi ---------- */

  function viewTrip(trip, tab) {
    const tabs = [['chi', 'Khoản chi'], ['so-du', 'Số dư'], ['nguoi', 'Thành viên']];
    const body = { chi: tabExpenses, 'so-du': tabBalances, nguoi: tabMembers }[tab] || tabExpenses;
    return [
      h('header', { class: 'bill' }, h('div', { class: 'wrap' },
        h('a', { class: 'back', href: '#/' }, '‹ Các chuyến đi'),
        h('h1', {}, trip.name),
        h('p', { class: 'total' }, h('span', {}, 'Tổng chi'), h('b', {}, money(Logic.totalSpent(trip)))))),
      h('nav', { class: 'tabs wrap', 'aria-label': 'Mục của chuyến đi' }, tabs.map(([key, label]) =>
        h('a', {
          href: '#/t/' + trip.id + '/' + key,
          'aria-current': key === tab && 'page',
          onclick(event) { event.preventDefault(); back('/t/' + trip.id + '/' + key); },
        }, label))),
      ...body(trip),
    ];
  }

  function tabExpenses(trip) {
    if (!trip.members.length) {
      return [h('main', { class: 'wrap' }, h('div', { class: 'empty' },
        h('p', {}, 'Cần có thành viên trước khi ghi khoản chi.'),
        h('a', { class: 'btn primary', href: '#/t/' + trip.id + '/nguoi' }, 'Thêm thành viên')))];
    }
    // Ngày mới nhất lên đầu; cùng ngày thì khoản ghi sau lên trước.
    const list = trip.expenses.map((e, i) => [e, i])
      .sort(([a, i], [b, j]) => b.date.localeCompare(a.date) || j - i).map(([e]) => e);
    return [
      h('main', { class: 'wrap with-cta' }, list.length
        ? h('ul', { class: 'list' }, list.map((e) => h('li', {},
          h('a', { class: 'row', href: '#/t/' + trip.id + '/khoan/' + e.id },
            h('span', { class: 'grow' }, h('strong', {}, e.title),
              h('small', {}, nameOf(trip, e.payerId) + ' trả, chia '
                + (e.sharedBy.length === trip.members.length ? 'cả nhóm' : e.sharedBy.length + ' người')),
              h('small', {}, dateText(e.date))),
            h('span', { class: 'num' }, money(e.amount))))))
        : h('p', { class: 'empty' }, 'Chưa có khoản chi nào.')),
      h('div', { class: 'cta' }, h('a', { class: 'btn primary', href: '#/t/' + trip.id + '/khoan/moi' }, 'Thêm khoản chi')),
    ];
  }

  function tabBalances(trip) {
    if (!trip.expenses.length && !trip.payments.length) {
      return [h('main', { class: 'wrap' }, h('p', { class: 'empty' }, 'Số dư sẽ hiện khi có khoản chi đầu tiên.'))];
    }
    const rows = Logic.balances(trip);
    const transfers = Logic.suggestTransfers(rows);
    return [h('main', { class: 'wrap' },
      h('h2', {}, 'Cần chuyển'),
      transfers.length
        ? h('ul', { class: 'list' }, transfers.map((t) => h('li', { class: 'row' },
          h('span', { class: 'grow' },
            h('strong', {}, nameOf(trip, t.from) + ' → ' + nameOf(trip, t.to)),
            h('span', { class: 'num' }, money(t.amount))),
          h('button', {
            class: 'btn small', type: 'button',
            onclick() {
              trip.payments.push({ id: newId(), from: t.from, to: t.to, amount: t.amount, date: today() });
              commit('Đã ghi nhận chuyển tiền');
            },
          }, 'Đã chuyển'))))
        : h('p', { class: 'done' }, 'Đã xong, không ai nợ ai.'),
      h('h2', { id: 'balance-title' }, 'Bảng số dư (đ)'),
      balanceTable(rows),
      h('p', { class: 'note' }, 'Số dương được nhận lại, số âm còn phải trả.'),
      h('button', { class: 'btn primary wide', type: 'button', onclick: () => copySummary(trip) }, 'Sao chép tóm tắt'),
      trip.payments.length > 0 && h('h2', {}, 'Đã chuyển'),
      trip.payments.length > 0 && h('ul', { class: 'list' }, trip.payments.map((p) => h('li', { class: 'row' },
        h('span', { class: 'grow' }, h('strong', {}, nameOf(trip, p.from) + ' → ' + nameOf(trip, p.to)),
          h('small', {}, dateText(p.date)), h('span', { class: 'num' }, money(p.amount))),
        h('button', {
          class: 'btn small', type: 'button',
          async onclick() {
            const yes = await ask({
              title: 'Hủy lần chuyển này?', ok: 'Hủy lần chuyển', danger: true,
              text: nameOf(trip, p.from) + ' → ' + nameOf(trip, p.to) + ': ' + money(p.amount) + '. Số dư sẽ tính lại.',
            });
            if (!yes) return;
            trip.payments = trip.payments.filter((x) => x.id !== p.id);
            commit('Đã hủy lần chuyển');
          },
        }, 'Hoàn tác'))))
    )];
  }

  function balanceTable(rows) {
    const total = Logic.sumRows(rows);
    const cell = (n) => h('td', {}, number(n));
    const balanceCell = (n) => h('td', { class: 'num ' + tone(n) }, sign(n) + number(n));
    return h('div', { class: 'table-box', role: 'region', 'aria-labelledby': 'balance-title', tabindex: '0' },
      h('table', {},
        h('thead', {}, h('tr', {}, ['Đã trả', 'Phải chịu', 'Số dư'].map((t) => h('th', { scope: 'col' }, t)))),
        // Tên nằm dòng riêng để ba cột số đủ chỗ trên điện thoại.
        rows.map((r) => h('tbody', {},
          h('tr', {}, h('th', { scope: 'rowgroup', colspan: 3 }, r.name,
            r.sent > 0 && h('small', {}, 'Đã chuyển đi ' + number(r.sent)),
            r.received > 0 && h('small', {}, 'Đã nhận về ' + number(r.received)))),
          h('tr', {}, cell(r.paid), cell(r.owed), balanceCell(r.balance)))),
        h('tfoot', {},
          h('tr', {}, h('th', { scope: 'rowgroup', colspan: 3 }, 'Tổng cộng')),
          h('tr', {}, cell(total.paid), cell(total.owed), balanceCell(total.balance)))));
  }

  function summaryText(trip) {
    const rows = Logic.balances(trip);
    const transfers = Logic.suggestTransfers(rows);
    const arrow = (t) => nameOf(trip, t.from) + ' → ' + nameOf(trip, t.to) + ': ' + money(t.amount);
    const lines = [
      '💰 ' + trip.name,
      'Tổng chi: ' + money(Logic.totalSpent(trip)) + ' (' + trip.members.length + ' người)',
      '', 'SỐ DƯ',
      ...rows.map((r) => '• ' + r.name + ': '
        + (r.balance > 0 ? 'được nhận lại ' + money(r.balance) : r.balance < 0 ? 'còn phải trả ' + money(r.balance) : 'đã đủ')),
      '', 'CẦN CHUYỂN',
      ...(transfers.length ? transfers.map((t, i) => (i + 1) + '. ' + arrow(t)) : ['Đã xong, không ai nợ ai.']),
    ];
    if (trip.payments.length) lines.push('', 'ĐÃ CHUYỂN', ...trip.payments.map((p) => '✓ ' + arrow(p)));
    return lines.join('\n');
  }

  async function copySummary(trip) {
    const text = summaryText(trip);
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; }
    catch (err) {
      // Dự phòng khi trình duyệt chặn clipboard (ví dụ mở file trực tiếp).
      const area = h('textarea', { readonly: true, class: 'offscreen' });
      area.value = text;
      document.body.append(area);
      area.select();
      ok = document.execCommand('copy');
      area.remove();
    }
    toast(ok ? 'Đã sao chép. Dán vào Zalo hoặc Messenger.' : 'Trình duyệt không cho sao chép.');
  }

  function tabMembers(trip) {
    const error = h('p', { class: 'error', role: 'alert' });
    const input = h('input', { type: 'text', id: 'member-name', maxlength: 60, autocomplete: 'off', enterkeyhint: 'done' });
    return [h('main', { class: 'wrap' },
      h('form', {
        novalidate: true,
        onsubmit(event) {
          event.preventDefault();
          const name = clean(input.value);
          const problem = Logic.memberNameError(trip, name);
          if (problem) { error.textContent = problem; input.focus(); return; }
          trip.members.push({ id: newId(), name });
          commit(trip.expenses.length ? 'Đã thêm ' + name + '. Các khoản chi cũ không tự chia cho người này.' : '');
          document.getElementById('member-name').focus();
        },
      },
      h('label', { for: 'member-name' }, 'Tên thành viên'),
      h('div', { class: 'inline' }, input, h('button', { class: 'btn primary', type: 'submit' }, 'Thêm')), error),
      trip.members.length > 0 && h('ul', { class: 'list' }, trip.members.map((m) => h('li', { class: 'row' },
        h('strong', { class: 'grow' }, m.name),
        h('button', {
          class: 'btn small', type: 'button', 'aria-label': 'Đổi tên ' + m.name,
          async onclick() {
            const name = await ask({ title: 'Đổi tên', label: 'Tên thành viên', value: m.name, ok: 'Lưu', check: (v) => Logic.memberNameError(trip, v, m.id) });
            if (name) { m.name = name; commit('Đã đổi tên'); }
          },
        }, 'Đổi tên'),
        h('button', {
          class: 'btn small', type: 'button', 'aria-label': 'Xóa ' + m.name,
          async onclick() {
            const problem = Logic.removeMemberError(trip, m.id);
            if (problem) { toast(m.name + ': ' + problem); return; }
            if (!await ask({ title: 'Xóa ' + m.name + '?', ok: 'Xóa', danger: true })) return;
            trip.members = trip.members.filter((x) => x.id !== m.id);
            commit('Đã xóa ' + m.name);
          },
        }, 'Xóa')))),
      h('h2', {}, 'Chuyến đi'),
      h('div', { class: 'actions' },
        h('button', {
          class: 'btn', type: 'button',
          async onclick() {
            const name = await ask({ title: 'Đổi tên chuyến đi', label: 'Tên chuyến đi', value: trip.name, ok: 'Lưu', check: (v) => Logic.tripNameError(state.trips, v, trip.id) });
            if (name) { trip.name = name; commit('Đã đổi tên'); }
          },
        }, 'Đổi tên chuyến đi'),
        h('button', {
          class: 'btn danger-text', type: 'button',
          async onclick() {
            const yes = await ask({
              title: 'Xóa chuyến ' + trip.name + '?', ok: 'Xóa chuyến đi', danger: true,
              text: 'Mất toàn bộ ' + trip.members.length + ' thành viên và ' + trip.expenses.length + ' khoản chi. Không khôi phục được nếu chưa xuất file sao lưu.',
            });
            if (!yes) return;
            state.trips = state.trips.filter((t) => t.id !== trip.id);
            if (save()) toast('Đã xóa chuyến đi');
            back('/');
          },
        }, 'Xóa chuyến đi')))];
  }

  /* ---------- Form khoản chi ---------- */

  /* Thêm dấu chấm khi gõ mà vẫn giữ đúng vị trí con trỏ.
     Chỉ định dạng khi chắc chắn là số; nội dung khác để nguyên cho người dùng sửa. */
  function formatAmount(input, pasted) {
    const digits = input.value.replace(/\./g, '');
    const typing = !pasted && input.dataset.odd !== '1' && /^\d{1,15}$/.test(digits);
    const parsed = Logic.parseAmount(input.value);
    if (!typing && !parsed.value) {
      input.dataset.odd = input.value ? '1' : '';
      return;
    }
    input.dataset.odd = '';
    const after = input.value.slice(input.selectionStart).replace(/\D/g, '').length;
    input.value = number(typing ? Number(digits) : parsed.value);
    let pos = input.value.length;
    for (let left = after; left > 0 && pos > 0;) {
      pos -= 1;
      if (/\d/.test(input.value[pos])) left -= 1;
    }
    input.setSelectionRange(pos, pos);
  }

  function viewExpenseForm(trip, expenseId) {
    const home = '/t/' + trip.id + '/chi';
    const old = trip.expenses.find((e) => e.id === expenseId);
    if (!trip.members.length || (!old && expenseId !== 'moi')) return viewTrip(trip, 'chi');
    const last = trip.expenses[trip.expenses.length - 1];
    const payerId = old ? old.payerId : last ? last.payerId : trip.members[0].id;

    const title = h('input', { type: 'text', id: 'title', maxlength: 80, autocomplete: 'off', value: old ? old.title : '' });
    const amount = h('input', {
      type: 'text', id: 'amount', inputmode: 'numeric', autocomplete: 'off', class: 'amount', placeholder: '0',
      value: old ? number(old.amount) : '',
      oninput(event) {
        // Bàn phím Android có thể dán bằng insertText nhiều ký tự một lúc.
        const pasted = /^insertFrom/.test(event.inputType) || (event.data || '').length > 1;
        formatAmount(amount, pasted);
        updateShare();
      },
    });
    const date = h('input', { type: 'date', id: 'date', value: old ? old.date : today() });
    const payer = h('select', { id: 'payer' }, trip.members.map((m) => h('option', { value: m.id, selected: m.id === payerId }, m.name)));
    const boxes = trip.members.map((m) => h('input', {
      type: 'checkbox', value: m.id, checked: !old || old.sharedBy.includes(m.id), onchange: () => updateShare(),
    }));
    const share = h('p', { class: 'note', 'aria-live': 'polite' });
    const error = h('p', { class: 'error', role: 'alert', id: 'expense-error' });
    let saved = false;

    function updateShare() {
      const count = boxes.filter((b) => b.checked).length;
      const { value, error: problem } = Logic.parseAmount(amount.value);
      if (!count) { share.textContent = 'Chưa chọn người chia.'; return; }
      if (!value) { share.textContent = amount.value ? problem : 'Chia cho ' + count + ' người.'; return; }
      const parts = Logic.splitEven(value, count);
      const extra = parts.filter((x) => x > parts[count - 1]).length;
      share.textContent = 'Mỗi người ' + money(parts[count - 1]) + (extra ? '; ' + extra + ' người đầu thêm 1 đ do chia lẻ.' : '.');
    }
    const setAll = (on) => { boxes.forEach((b) => { b.checked = on; }); updateShare(); };
    const quick = h('div', { class: 'quick' },
      h('button', { class: 'btn small', type: 'button', onclick: () => setAll(true) }, 'Chọn tất cả'),
      h('button', { class: 'btn small', type: 'button', onclick: () => setAll(false) }, 'Bỏ chọn'));
    updateShare();

    return [
      h('header', { class: 'bill' }, h('div', { class: 'wrap' },
        h('a', { class: 'back', href: '#' + home }, '‹ ' + trip.name),
        h('h1', {}, old ? 'Sửa khoản chi' : 'Thêm khoản chi'))),
      h('main', { class: 'wrap' }, h('form', {
        class: 'expense', novalidate: true,
        onsubmit(event) {
          event.preventDefault();
          if (saved) return; // Bấm nhanh hai lần không ghi thành hai khoản.
          const result = Logic.checkExpense(trip, {
            amount: amount.value, title: title.value, date: date.value, payerId: payer.value,
            sharedBy: boxes.filter((b) => b.checked).map((b) => b.value),
          });
          for (const el of [amount, title, date, payer, boxes[0]]) {
            el.removeAttribute('aria-invalid');
            el.removeAttribute('aria-describedby');
          }
          error.textContent = '';
          if (result.error) {
            // Đặt câu báo lỗi ngay dưới ô bị sai để luôn nhìn thấy trên điện thoại.
            const [field, anchor] = {
              amount: [amount, amount.parentNode], title: [title, title], payer: [payer, payer],
              date: [date, date], sharedBy: [boxes[0], quick],
            }[result.field];
            anchor.after(error);
            error.textContent = result.error;
            field.setAttribute('aria-invalid', 'true');
            field.setAttribute('aria-describedby', error.id);
            field.focus();
            return;
          }
          saved = true;
          const { data } = result;
          if (old) Object.assign(old, data);
          else trip.expenses.push({ id: newId(), ...data });
          if (save()) toast(old ? 'Đã lưu khoản chi' : 'Đã thêm khoản chi');
          back(home);
        },
      },
      h('label', { for: 'amount' }, 'Số tiền (đ)'),
      h('div', { class: 'inline' }, amount, h('button', {
        class: 'btn', type: 'button', 'aria-label': 'Thêm ba số 0',
        onclick() {
          const next = Logic.parseAmount(amount.value + (/[.,]/.test(amount.value) ? '.000' : '000'));
          if (next.value) { amount.value = number(next.value); amount.dataset.odd = ''; updateShare(); }
        },
      }, '000')),
      h('label', { for: 'title' }, 'Nội dung'), title,
      h('div', { class: 'two' },
        h('div', {}, h('label', { for: 'payer' }, 'Người trả'), payer),
        h('div', {}, h('label', { for: 'date' }, 'Ngày'), date)),
      h('fieldset', {},
        h('legend', {}, 'Chia cho'),
        quick,
        h('div', { class: 'checks' }, trip.members.map((m, i) => h('label', {}, boxes[i], h('span', {}, m.name)))),
        share),
      h('button', { class: 'btn primary wide', type: 'submit' }, old ? 'Lưu' : 'Thêm khoản chi'),
      old && h('button', {
        class: 'btn danger-text wide', type: 'button',
        async onclick() {
          if (!await ask({ title: 'Xóa khoản chi?', text: old.title + ': ' + money(old.amount), ok: 'Xóa', danger: true })) return;
          trip.expenses = trip.expenses.filter((e) => e.id !== old.id);
          if (save()) toast('Đã xóa khoản chi');
          back(home);
        },
      }, 'Xóa khoản chi'))),
    ];
  }

  /* ---------- Khởi động ---------- */

  window.addEventListener('hashchange', () => { if ($dialog.open) $dialog.close(); render(); window.scrollTo(0, 0); });
  // Mở ở hai thẻ cùng lúc: cập nhật để thẻ này không ghi đè dữ liệu của thẻ kia.
  window.addEventListener('storage', (event) => {
    if (event.key !== STORAGE_KEY && event.key !== null) return;
    if ($dialog.open) $dialog.close();
    load();
    render();
  });
  load();
  render();
})();
