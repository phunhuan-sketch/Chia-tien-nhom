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
  function ask({ title, text, ok, cancel = 'Hủy', danger, label, value = '', check, maxlength = 60 }) {
    return new Promise((resolve) => {
      let result = null;
      const error = h('p', { class: 'error', role: 'alert' });
      const input = label && h('input', { type: 'text', id: 'dialog-input', value, maxlength, autocomplete: 'off' });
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
        h('button', { type: 'button', class: 'btn', onclick: () => $dialog.close() }, cancel),
        h('button', { type: 'submit', class: 'btn ' + (danger ? 'danger' : 'primary') }, ok)));
      $dialog.setAttribute('aria-labelledby', 'dialog-title');
      $dialog.replaceChildren(form);
      $dialog.addEventListener('close', () => resolve(result), { once: true });
      $dialog.showModal();
      if (input) { input.focus(); input.select(); }
    });
  }

  /* ---------- Lưu trữ ---------- */

  let state = { version: 1, members: [], trips: [] };

  function load() {
    let raw = null;
    try {
      raw = localStorage.getItem(STORAGE_KEY);
      state = raw ? Logic.validateData(JSON.parse(raw)) : { version: 1, members: [], trips: [] };
    } catch (err) {
      state = { version: 1, members: [], trips: [] };
      // Giữ lại bản gốc để không ghi đè mất dữ liệu bị lỗi.
      try { if (raw) localStorage.setItem(STORAGE_KEY + '-loi-' + Date.now(), raw); } catch (e) { /* bỏ qua */ }
      toast('Không đọc được dữ liệu đã lưu.');
    }
  }

  function save() {
    Sync.record();
    const ok = store();
    Sync.flush();
    return ok;
  }

  function store() {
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

  /* ---------- Điều hướng: #/  |  #/nhom/<mã>  |  #/nguoi  |  #/t/<id>/<tab>  |  #/t/<id>/khoan/<moi|id> ---------- */

  const go = (path) => { location.hash = path; };
  const back = (path) => { location.replace('#' + path); };

  let stale = false; // Có dữ liệu mới từ máy khác nhưng đang nhập dở nên chưa vẽ lại.

  function render() {
    const [section, tripId, page = 'chi', expenseId] = location.hash.replace(/^#\/?/, '').split('/');
    const id = section === 't' && tripId;
    stale = false;

    if (section === 'nguoi') {
      document.title = 'Thành viên chung – Chia tiền nhóm';
      $app.replaceChildren(...viewRoster());
      return;
    }
    const trip = id && findTrip(id);
    if (!trip) {
      document.title = 'Chia tiền nhóm';
      $app.replaceChildren(...viewTrips());
      if (section === 'nhom' && (!state.group || state.group.code !== tripId)) joinGroup(tripId || 'x');
      // Trang chủ luôn mang mã nhóm, để thêm vào Màn hình chính trên iPhone vẫn vào đúng nhóm.
      else if (state.group && !joining) history.replaceState(null, '', '#/nhom/' + state.group.code);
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

  /* Trong nhóm: chuyến tạo sau lên trước, theo mã, để mọi máy thấy cùng thứ tự. */
  const orderedTrips = () => (state.group ? [...state.trips].sort((a, b) => (a.id < b.id ? 1 : -1)) : state.trips);

  function viewTrips() {
    const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, id: 'import-file', onchange: importFile });
    return [
      h('header', { class: 'bill' }, h('div', { class: 'wrap' },
        h('h1', {}, 'Chia tiền nhóm'),
        h('p', {}, 'Ghi khoản chi, xem ai trả ai bao nhiêu.'),
        state.group && h('p', { id: 'sync-status', role: 'status' }, groupStatus()))),
      h('main', { class: 'wrap with-cta' },
        state.trips.length
          ? h('ul', { class: 'list' }, orderedTrips().map((t) => h('li', {},
            h('a', { class: 'row', href: '#/t/' + t.id + '/chi' },
              h('span', { class: 'grow' }, h('strong', {}, t.name),
                h('small', {}, (t.pending ? 'Chờ đưa lên nhóm, ' : isPrivate(t) ? 'Chỉ trên máy này, ' : '') + t.members.length + ' người, ' + t.expenses.length + ' khoản chi')),
              h('span', { class: 'num' }, money(Logic.totalSpent(t)))))))
          : h('p', { class: 'empty' }, 'Chưa có chuyến đi nào. Tạo chuyến đầu tiên, rồi thêm thành viên và khoản chi.'),
        ...groupPanel(),
        h('h2', {}, 'Thành viên chung'),
        h('div', { class: 'list' }, h('a', { class: 'row', href: '#/nguoi' },
          h('span', { class: 'grow' }, state.members.length
            ? h('strong', {}, state.members.map((m) => m.name).join(', '))
            : 'Thêm một lần, dùng cho mọi chuyến đi.'),
          h('span', { 'aria-hidden': 'true' }, '›'))),
        h('section', { class: 'backup' },
          h('h2', {}, 'Sao lưu'),
          h('p', { class: 'note' }, state.group
            ? 'Dữ liệu nhóm nằm trên Firebase và trên máy này. Nên xuất file sau mỗi chuyến đi để phòng có người xóa nhầm.'
            : 'Dữ liệu chỉ nằm trên máy này. Xuất file để phòng mất dữ liệu hoặc chuyển sang máy khác.'),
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
    Logic.joinMembers(trip, state.members);
    if (state.group) trip.pending = Sync.newCode();
    state.trips.unshift(trip);
    if (save() && trip.members.length) toast('Đã thêm sẵn ' + trip.members.length + ' thành viên chung. Ai không đi thì bấm Xóa.');
    go('/t/' + trip.id + '/nguoi');
    syncTrips();
  }

  async function exportFile() {
    const fileName = 'chia-tien-nhom-' + today() + '.json';
    // Không đưa mã nhóm, mã chuyến vào file, vì ai có mã đều sửa được.
    const plain = { version: 1, members: state.members, trips: state.trips.map(({ cloud, pending, ...t }) => t) };
    const file = new File([JSON.stringify(plain, null, 2)], fileName, { type: 'application/json' });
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
    const shared = data.trips.filter((t) => (findTrip(t.id) || {}).cloud).map((t) => t.name);
    data.trips = data.trips.filter((t) => !(findTrip(t.id) || {}).cloud).map(({ cloud, pending, ...t }) => t);
    if (!data.trips.length) {
      toast(shared.length ? 'Chuyến ' + shared.join(', ') + ' đang dùng chung trong nhóm nên không nhập đè.' : 'File không có chuyến đi nào.');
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
        + (shared.length ? 'Bỏ qua vì đang dùng chung: ' + shared.join(', ') + '. ' : '')
        + 'Các chuyến đi khác giữ nguyên.' + (state.group ? ' Chuyến nhập vào sẽ được đưa lên nhóm.' : ''),
      ok: 'Nhập', danger: replaced.length > 0,
    });
    if (!yes) return;
    if (state.group) for (const t of data.trips) t.pending = Sync.newCode();
    const incoming = new Map(data.trips.map((t) => [t.id, t]));
    const kept = state.trips.map((t) => {
      const next = incoming.get(t.id) || t;
      incoming.delete(t.id);
      return next;
    });
    state.trips = [...incoming.values(), ...kept];
    Logic.addToRoster(state.members, data.members);
    commit('Đã nhập ' + data.trips.length + ' chuyến đi');
    syncTrips();
  }

  /* ---------- Nhóm dùng chung: một link cho mọi chuyến đi ----------
     state.group = { code, trips: { <mã chuyến>: { id } }, outbox }.
     trip.cloud: đã ở trên mạng. trip.pending: mã dành sẵn, đang chờ đưa lên nhóm. Không có cả hai: chỉ trên máy này. */

  const SYNC_TEXT = {
    connecting: 'Đang kết nối…', ok: 'Đã đồng bộ', pending: 'Đang gửi thay đổi…',
    offline: 'Chưa có mạng, thay đổi sẽ tự gửi sau', error: 'Lỗi đồng bộ, dữ liệu vẫn còn trên máy này',
    gone: 'Không còn trên mạng, dữ liệu vẫn còn trên máy này',
  };

  const syncProblem = (err) => ({
    unavailable: 'Không kết nối được. Hãy kiểm tra mạng rồi thử lại.',
    'permission-denied': 'Firebase từ chối. Hãy kiểm tra lại phần Rules (xem DONG-BO.md).',
    'resource-exhausted': 'Đã hết hạn mức miễn phí hôm nay của Firebase.',
  }[err.code] || 'Không kết nối được với Firebase. Hãy kiểm tra mạng và cấu hình.');

  const hasTrip = (code) => state.trips.some((t) => t.cloud && t.cloud.code === code);
  const isPrivate = (trip) => Boolean(state.group && !trip.cloud && !trip.pending);

  function tripStatus(trip) {
    if (!state.group) return '';
    if (trip.pending) return 'Đang chờ đưa lên nhóm';
    return trip.cloud ? SYNC_TEXT[Sync.statusOf(trip)] || '' : 'Chỉ trên máy này';
  }

  const brokenTrips = new Set(); // Mã chuyến không đọc được, không tải lại liên tục.

  function groupStatus() {
    const loading = [...Sync.mainCodes(state.group.trips).values()].filter((c) => !hasTrip(c) && !brokenTrips.has(c)).length;
    const waiting = state.trips.filter((t) => t.pending).length;
    return [SYNC_TEXT[Sync.groupStatus(state.group)], loading && 'Đang tải ' + loading + ' chuyến',
      waiting && waiting + ' chuyến chờ gửi'].filter(Boolean).join('. ');
  }

  function showStatus() {
    const line = document.getElementById('sync-status');
    if (!line) return;
    const trip = location.hash.startsWith('#/t/') && findTrip(location.hash.split('/')[2]);
    line.textContent = trip ? tripStatus(trip) : state.group ? groupStatus() : '';
  }

  function redraw() { stale = true; refresh(); showStatus(); }

  /* Giữ bản trên máy thành chuyến riêng khi nhóm đã có một chuyến cùng mã. */
  function privateCopy({ cloud, pending, ...trip }) {
    return { ...trip, id: newId(), name: trip.name.slice(0, 40) + ' (bản trên máy)' };
  }

  /* Danh sách chuyến của nhóm vừa đổi: bỏ chuyến đã bị xóa khỏi nhóm. */
  function settleTrips() {
    const main = Sync.mainCodes(state.group.trips);
    const open = location.hash.startsWith('#/t/') && findTrip(location.hash.split('/')[2]);
    state.trips = state.trips.flatMap((t) => {
      if (!t.cloud) return [t];
      if (!state.group.trips[t.cloud.code]) return [];
      return main.get(t.id) === t.cloud.code ? [t] : [privateCopy(t)];
    });
    store();
    Sync.attachAll(state);
    if (open && !findTrip(open.id)) {
      if ($dialog.open) $dialog.close();
      back('/');
      toast('Chuyến ' + open.name + ' đã bị xóa khỏi nhóm.');
    }
  }

  /* Đưa các chuyến đang chờ lên nhóm và tải các chuyến còn thiếu. Lỗi mạng thì tự thử lại. */
  let working = false;
  let again = false;
  let retryTimer;
  async function syncTrips() {
    if (working) { again = true; return; }
    working = true;
    clearTimeout(retryTimer);
    let done = false;
    try {
      do { again = false; done = await syncPass(); } while (again);
    } finally { working = false; }
    if (!done) retryTimer = setTimeout(syncTrips, 30000);
  }

  async function syncPass() {
    if (!state.group || !Sync.configured()) return true;
    if (navigator.onLine === false) return false;
    const group = state.group.code;
    const left = () => !state.group || state.group.code !== group;
    let done = true;
    for (const { id, pending: code } of state.trips.filter((t) => t.pending)) {
      const trip = findTrip(id);
      if (!trip || trip.pending !== code) continue;
      if (Sync.mainCodes(state.group.trips).has(id)) { delete trip.pending; store(); continue; }
      let sent;
      try { sent = await Sync.share(trip, code); }
      catch (err) { done = false; if (err.code !== 'unavailable') toast(syncProblem(err)); break; }
      if (left()) return true;
      const live = findTrip(id); // Có thể đã sửa hoặc xóa trong lúc gửi.
      if (!live || live.pending !== code) continue;
      delete live.pending;
      live.cloud = { code, outbox: Sync.diff(sent, Sync.toCloud(live)) };
      state.group.trips[code] = { id };
      save();
      Sync.attachAll(state);
      redraw();
    }
    for (const [id, code] of Sync.mainCodes(state.group.trips)) {
      if (hasTrip(code) || brokenTrips.has(code)) continue;
      let trip;
      try { trip = await Sync.fetchTrip(code); }
      catch (err) {
        if (err.code) { done = false; break; }
        trip = null;
      }
      if (left()) return true;
      if (!trip || trip.id !== id) { brokenTrips.add(code); showStatus(); continue; }
      if (!state.group.trips[code] || hasTrip(code)) continue;
      const mine = findTrip(id);
      const twin = mine && JSON.stringify(Sync.toCloud(mine)) !== JSON.stringify(Sync.toCloud(trip)) ? [privateCopy(mine)] : [];
      state.trips = [trip, ...twin, ...state.trips.filter((t) => t.id !== id)];
      store();
      Sync.attachAll(state);
      redraw();
    }
    return done;
  }

  /* Bắt đầu dùng nhóm. `found` là nội dung nhóm trên mạng; `upload`: đưa dữ liệu máy này lên cùng. */
  function startGroup(code, found, upload) {
    const names = state.members;
    state.group = { code, trips: found.trips, outbox: {} };
    state.members = found.members;
    for (const t of state.trips) {
      delete t.cloud;
      if (upload) t.pending = Sync.newCode();
      else delete t.pending;
    }
    Sync.attachAll(state); // Lấy bản trên mạng làm mốc, rồi mới thêm phần của máy này.
    if (upload) Logic.addToRoster(state.members, names);
    save();
    syncTrips();
  }

  /* Gỡ nhóm khỏi máy này; chuyến chưa lên nhóm thì giữ lại. */
  function dropGroup() {
    delete state.group;
    brokenTrips.clear();
    state.trips = state.trips.filter((t) => !t.cloud);
    for (const t of state.trips) delete t.pending;
    state.members = Logic.addToRoster([], state.trips.flatMap((t) => t.members));
    store();
    Sync.attachAll(state);
  }

  const unsentWarning = () => ([state.group, ...state.trips.map((t) => t.cloud)].some((c) => c && Object.keys(c.outbox).length)
    ? ' Có thay đổi chưa gửi lên mạng, làm bây giờ sẽ mất.' : '');

  async function createGroup(event) {
    const button = event.currentTarget;
    const yes = await ask({
      title: 'Tạo link nhóm?', ok: 'Tạo',
      text: 'Mọi chuyến đi và tên thành viên trên máy này sẽ được đưa lên Firebase của bạn. Ai có link đều xem và sửa được.',
    });
    if (!yes) return;
    button.disabled = true;
    button.textContent = 'Đang tạo…';
    const code = Sync.newCode();
    try { await Sync.createGroup(code, state.members); }
    catch (err) { toast(syncProblem(err)); render(); return; }
    if (!state.group) startGroup(code, { members: state.members.slice(), trips: {} }, true);
    render();
    toast('Đã tạo nhóm. Hãy sao chép link gửi cho mọi người.');
  }

  let joining = false;
  async function joinGroup(given) {
    if (joining) return;
    joining = true;
    try { await enterGroup(given); }
    finally {
      joining = false;
      if (location.hash.startsWith('#/nhom/')) history.replaceState(null, '', '#/');
      render();
    }
  }

  async function enterGroup(given) {
    if (!Sync.configured()) { toast('Ứng dụng này chưa bật đồng bộ (xem DONG-BO.md).'); return; }
    const pasted = given || await ask({
      title: 'Vào nhóm', label: 'Dán link nhóm', ok: 'Vào', maxlength: 500,
      check: (v) => (Sync.readCode(v) ? '' : 'Link nhóm không đúng. Hãy sao chép lại nguyên link.'),
    });
    if (!pasted) return;
    const code = Sync.readCode(pasted);
    if (!code) { toast('Link nhóm không đúng.'); return; }
    if (state.group && state.group.code === code) return;
    toast('Đang tải dữ liệu nhóm…');
    let found;
    try { found = await Sync.fetchGroup(code); }
    catch (err) { toast(syncProblem(err)); return; }
    if (!found) { toast('Không tìm thấy nhóm này.'); return; }
    if (state.group) {
      const yes = await ask({
        title: 'Chuyển sang nhóm khác?', ok: 'Chuyển', danger: true,
        text: 'Dữ liệu của nhóm đang dùng sẽ được gỡ khỏi máy này. Muốn xem lại, bạn cần link của nhóm đó.' + unsentWarning(),
      });
      if (!yes) return;
      dropGroup();
    }
    const names = Logic.missingMembers({ members: found.members }, state.members);
    let upload = false;
    if (state.trips.length || names.length) {
      upload = Boolean(await ask({
        title: 'Đưa dữ liệu máy này lên nhóm?', ok: 'Đưa lên nhóm', cancel: 'Để riêng',
        text: 'Máy này đang có ' + state.trips.length + ' chuyến đi và ' + names.length + ' tên thành viên chưa có trong nhóm. '
          + 'Để riêng thì các chuyến đó chỉ hiện trên máy này.',
      }));
    }
    startGroup(code, found, upload);
    toast('Đã vào nhóm');
  }

  async function copyGroupLink() {
    const link = location.href.split('#')[0] + '#/nhom/' + state.group.code;
    toast(await copyText(link) ? 'Đã sao chép link nhóm. Gửi cho nhóm qua Zalo hoặc Messenger.' : 'Trình duyệt không cho sao chép.');
  }

  async function leaveGroup() {
    const yes = await ask({
      title: 'Rời nhóm?', ok: 'Rời nhóm', danger: true,
      text: 'Chỉ gỡ dữ liệu nhóm khỏi máy này, người khác vẫn dùng bình thường. Muốn vào lại, bạn cần link nhóm.' + unsentWarning(),
    });
    if (!yes || !state.group) return;
    dropGroup();
    history.replaceState(null, '', '#/');
    render();
    toast('Đã rời nhóm');
  }

  function groupPanel() {
    if (!Sync.configured()) return [];
    if (!state.group) {
      return [h('h2', {}, 'Dùng chung cả nhóm'),
        h('p', { class: 'note' }, 'Một link duy nhất, ai mở cũng thấy cùng chuyến đi, thành viên và số dư.'),
        h('div', { class: 'actions' },
          h('button', { class: 'btn', type: 'button', onclick: createGroup }, 'Tạo link nhóm'),
          h('button', { class: 'btn', type: 'button', onclick: () => joinGroup('') }, 'Vào nhóm'))];
    }
    return [h('h2', {}, 'Link nhóm'),
      h('p', { class: 'note' }, 'Ai có link đều xem và sửa được mọi chuyến đi. Chỉ gửi cho người trong nhóm.'),
      h('div', { class: 'actions' },
        h('button', { class: 'btn', type: 'button', onclick: copyGroupLink }, 'Sao chép link nhóm'),
        h('button', { class: 'btn danger-text', type: 'button', onclick: leaveGroup }, 'Rời nhóm'))];
  }

  function sharePanel(trip) {
    if (!isPrivate(trip) || !Sync.configured()) return [];
    return [h('h2', {}, 'Dùng chung'),
      h('p', { class: 'note' }, 'Chuyến này chỉ hiện trên máy của bạn.'),
      h('button', {
        class: 'btn wide', type: 'button',
        onclick() {
          trip.pending = Sync.newCode();
          commit('Đang đưa chuyến này lên nhóm');
          syncTrips();
        },
      }, 'Đưa vào nhóm')];
  }

  /* ---------- Chi tiết chuyến đi ---------- */

  function viewTrip(trip, tab) {
    const tabs = [['chi', 'Khoản chi'], ['so-du', 'Số dư'], ['nguoi', 'Thành viên'], ['nhan-tien', 'Nhận tiền']];
    const body = { chi: tabExpenses, 'so-du': tabBalances, nguoi: tabMembers, 'nhan-tien': tabAccounts }[tab] || tabExpenses;
    return [
      h('header', { class: 'bill' }, h('div', { class: 'wrap' },
        h('a', { class: 'back', href: '#/' }, '‹ Các chuyến đi'),
        h('h1', {}, trip.name),
        h('p', { class: 'total' }, h('span', {}, 'Tổng chi'), h('b', {}, money(Logic.totalSpent(trip)))),
        state.group && h('p', { id: 'sync-status', role: 'status' }, tripStatus(trip)))),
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
      return [h('main', { class: 'wrap' },
        h('p', { class: 'empty' }, 'Số dư sẽ hiện khi có khoản chi đầu tiên.'), extrasForm(trip))];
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
              trip.payments.push({ id: Sync.paymentId(trip, t), from: t.from, to: t.to, amount: t.amount, date: today() });
              commit('Đã ghi nhận chuyển tiền');
            },
          }, 'Đã chuyển'))))
        : h('p', { class: 'done' }, 'Đã xong, không ai nợ ai.'),
      h('h2', { id: 'balance-title' }, 'Bảng số dư (đ)'),
      balanceTable(rows),
      h('p', { class: 'note' }, 'Số dương được nhận lại, số âm còn phải trả.'),
      extrasForm(trip),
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

  /* Cộng tiền riêng: mỗi người một ô, ô bỏ trống thì bỏ qua. Lưu thành khoản chi để sửa, xóa được ở tab Khoản chi.
     Phần tử có data-draft và đang có nội dung thì chưa vẽ lại màn hình (xem busy). */
  function extrasForm(trip) {
    if (trip.members.length < 2) return null;
    const last = trip.expenses[trip.expenses.length - 1];
    const payerId = last ? last.payerId : trip.members[0].id;
    const error = h('p', { class: 'error', role: 'alert', id: 'extras-error' });
    const payer = h('select', {
      id: 'extras-payer',
      onchange() { payer.setAttribute('data-draft', ''); showPayer(); },
    }, trip.members.map((m) => h('option', { value: m.id, selected: m.id === payerId }, m.name)));
    const title = h('input', { type: 'text', id: 'extras-title', maxlength: 80, autocomplete: 'off', 'data-draft': true, placeholder: 'Ví dụ: đồ uống, vé riêng' });
    const fields = trip.members.map((m) => {
      const input = amountInput({ id: 'extra-' + m.id, 'data-draft': true, placeholder: '0' });
      const row = h('li', { class: 'row' }, h('label', { class: 'grow', for: input.id }, m.name), input);
      return { id: m.id, input, row };
    });
    // Người trả hộ tự chịu tiền của mình nên không cần ô nhập.
    function showPayer() { for (const f of fields) f.row.hidden = f.id === payer.value; }
    showPayer();
    let saved = false;
    return h('form', {
      class: 'extras', novalidate: true,
      onsubmit(event) {
        event.preventDefault();
        if (saved) return;
        const result = Logic.checkExtras(trip, {
          payerId: payer.value, title: title.value, date: today(),
          amounts: Object.fromEntries(fields.map((f) => [f.id, f.input.value])),
        });
        for (const f of fields) { f.input.removeAttribute('aria-invalid'); f.input.removeAttribute('aria-describedby'); }
        if (result.error) {
          const bad = fields.find((f) => f.id === result.id);
          const field = bad ? bad.input : result.field === 'payer' ? payer : fields.find((f) => !f.row.hidden).input;
          error.textContent = result.error;
          field.setAttribute('aria-invalid', 'true');
          field.setAttribute('aria-describedby', error.id);
          field.focus();
          return;
        }
        saved = true;
        for (const data of result.data) trip.expenses.push({ id: newId(), ...data });
        commit('Đã cộng tiền riêng cho ' + result.data.length + ' người');
      },
    },
    h('h2', {}, 'Cộng tiền riêng'),
    h('p', { class: 'note' }, 'Khoản chỉ một người chịu, do người khác trả hộ. Ai không có thì bỏ trống.'),
    h('div', { class: 'two' },
      h('div', {}, h('label', { for: payer.id }, 'Người trả hộ'), payer),
      h('div', {}, h('label', { for: title.id }, 'Nội dung (nếu có)'), title)),
    h('ul', { class: 'list' }, fields.map((f) => f.row)),
    error,
    h('button', { class: 'btn wide', type: 'submit' }, 'Cộng tiền riêng'),
    h('p', { class: 'note' }, 'Muốn sửa hoặc xóa, mở khoản đó ở tab Khoản chi.'));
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
            r.own > 0 && h('small', {}, 'Phải chịu gồm tiền riêng ' + number(r.own)),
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

  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; }
    catch (err) {
      // Dự phòng khi trình duyệt chặn clipboard (ví dụ mở file trực tiếp).
      const area = h('textarea', { readonly: true, class: 'offscreen' });
      area.value = text;
      document.body.append(area);
      area.select();
      const ok = document.execCommand('copy');
      area.remove();
      return ok;
    }
  }

  async function copySummary(trip) {
    toast(await copyText(summaryText(trip)) ? 'Đã sao chép. Dán vào Zalo hoặc Messenger.' : 'Trình duyệt không cho sao chép.');
  }

  /* ---------- Thành viên ---------- */

  /* Ô thêm tên, dùng cho cả danh sách chung và từng chuyến. `add` nhận tên đã kiểm tra, trả về câu thông báo. */
  function nameForm(check, add) {
    const error = h('p', { class: 'error', role: 'alert' });
    const input = h('input', { type: 'text', id: 'member-name', maxlength: 60, autocomplete: 'off', enterkeyhint: 'done', 'data-draft': true });
    return h('form', {
      novalidate: true,
      onsubmit(event) {
        event.preventDefault();
        const name = clean(input.value);
        const problem = check(name);
        if (problem) { error.textContent = problem; input.focus(); return; }
        commit(add(name));
        document.getElementById('member-name').focus();
      },
    },
    h('label', { for: 'member-name' }, 'Tên thành viên'),
    h('div', { class: 'inline' }, input, h('button', { class: 'btn primary', type: 'submit' }, 'Thêm')), error);
  }

  function renameButton(m) {
    return h('button', {
      class: 'btn small', type: 'button', 'aria-label': 'Đổi tên ' + m.name,
      async onclick() {
        const person = { id: m.id, name: m.name };
        const name = await ask({
          title: 'Đổi tên', text: 'Tên mới áp dụng cho mọi chuyến đi.', label: 'Tên thành viên', value: m.name, ok: 'Lưu',
          check: (v) => Logic.renameMemberError(state, person, v),
        });
        if (name) { Logic.renameMember(state, person, name); commit('Đã đổi tên'); }
      },
    }, 'Đổi tên');
  }

  /* Danh sách thành viên dùng chung cho mọi chuyến đi. */
  function viewRoster() {
    return [
      h('header', { class: 'bill' }, h('div', { class: 'wrap' },
        h('a', { class: 'back', href: '#/' }, '‹ Các chuyến đi'),
        h('h1', {}, 'Thành viên chung'),
        h('p', {}, 'Chuyến đi mới tự có sẵn những người này.'))),
      h('main', { class: 'wrap' },
        nameForm((name) => Logic.memberNameError({ members: state.members }, name), (name) => {
          state.members.push({ id: newId(), name });
          return 'Đã thêm ' + name;
        }),
        state.members.length > 0 && h('ul', { class: 'list' }, state.members.map((m) => h('li', { class: 'row' },
          h('strong', { class: 'grow' }, m.name),
          renameButton(m),
          h('button', {
            class: 'btn small', type: 'button', 'aria-label': 'Xóa ' + m.name,
            async onclick() {
              const yes = await ask({
                title: 'Xóa ' + m.name + '?', ok: 'Xóa', danger: true,
                text: 'Chuyến đi mới sẽ không có sẵn người này. Các chuyến đã tạo giữ nguyên.',
              });
              if (!yes) return;
              state.members = state.members.filter((x) => x.id !== m.id);
              commit('Đã xóa ' + m.name);
            },
          }, 'Xóa'))))),
    ];
  }

  function tabMembers(trip) {
    const missing = Logic.missingMembers(trip, state.members);
    const late = trip.expenses.length ? '. Các khoản chi cũ không tự chia cho người mới.' : '';
    const join = (people) => {
      Logic.joinMembers(trip, people);
      return 'Đã thêm ' + people.map((p) => p.name).join(', ') + late;
    };
    return [h('main', { class: 'wrap' },
      nameForm((name) => Logic.memberNameError(trip, name), (name) => {
        // Tên đã có trong danh sách chung thì dùng lại, trừ khi mã đó đang là người khác trong chuyến này.
        const known = missing.find((p) => Logic.memberNameError({ members: [p] }, name));
        const person = known || { id: newId(), name };
        Logic.addToRoster(state.members, [person]);
        return join([person]);
      }),
      trip.members.length > 0 && h('ul', { class: 'list' }, trip.members.map((m) => h('li', { class: 'row' },
        h('strong', { class: 'grow' }, m.name),
        renameButton(m),
        h('button', {
          class: 'btn small', type: 'button', 'aria-label': 'Xóa ' + m.name,
          async onclick() {
            const problem = Logic.removeMemberError(trip, m.id);
            if (problem) { toast(m.name + ': ' + problem); return; }
            const text = 'Chỉ xóa khỏi chuyến này. Danh sách thành viên chung giữ nguyên.';
            if (!await ask({ title: 'Xóa ' + m.name + '?', text, ok: 'Xóa', danger: true })) return;
            const used = Logic.removeMemberError(trip, m.id);
            if (used) { toast(m.name + ': ' + used); return; }
            trip.members = trip.members.filter((x) => x.id !== m.id);
            commit('Đã xóa ' + m.name + ' khỏi chuyến này');
          },
        }, 'Xóa')))),
      missing.length > 0 && h('h2', {}, 'Chưa có trong chuyến này'),
      missing.length > 0 && h('ul', { class: 'list' }, missing.map((p) => h('li', { class: 'row' },
        h('span', { class: 'grow' }, p.name),
        h('button', { class: 'btn small', type: 'button', 'aria-label': 'Thêm ' + p.name, onclick: () => commit(join([p])) }, 'Thêm')))),
      missing.length > 1 && h('button', { class: 'btn wide', type: 'button', onclick: () => commit(join(missing)) }, 'Thêm tất cả'),
      ...sharePanel(trip),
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
            const yes = await ask(trip.cloud ? {
              title: 'Xóa chuyến ' + trip.name + ' của cả nhóm?', ok: 'Xóa với cả nhóm', danger: true,
              text: 'Mọi người trong nhóm đều không còn thấy chuyến này, gồm ' + trip.expenses.length + ' khoản chi. Nên xuất file sao lưu trước.',
            } : {
              title: 'Xóa chuyến ' + trip.name + '?', ok: 'Xóa chuyến đi', danger: true,
              text: 'Mất toàn bộ ' + trip.members.length + ' thành viên và ' + trip.expenses.length + ' khoản chi. Không khôi phục được nếu chưa xuất file sao lưu.',
            });
            if (!yes) return;
            state.trips = state.trips.filter((t) => t.id !== trip.id);
            if (state.group && trip.cloud) delete state.group.trips[trip.cloud.code];
            if (save()) toast('Đã xóa chuyến đi');
            Sync.attachAll(state);
            back('/');
          },
        }, 'Xóa chuyến đi')))];
  }

  /* ---------- Tài khoản nhận tiền (khai báo trong tai-khoan.js) ---------- */

  function tabAccounts() {
    const accounts = window.TAI_KHOAN || [];
    if (!accounts.length) return [h('main', { class: 'wrap' }, h('p', { class: 'empty' }, 'Chưa khai báo tài khoản trong tai-khoan.js.'))];
    return [h('main', { class: 'wrap' }, accounts.map((a) => {
      const full = /^[A-Za-z0-9 ]+$/.test(a.number || ''); // Số còn dấu * là số đã che, sao chép cũng không dùng được.
      return h('section', { class: 'account' },
        h('h2', {}, a.bank),
        a.qr && h('img', { src: a.qr, alt: 'Mã QR chuyển tiền cho ' + a.name, width: 332, height: 352 }),
        h('strong', {}, a.name),
        a.number && h('p', { class: 'num' }, a.number),
        h('div', { class: 'actions' },
          full && h('button', {
            class: 'btn', type: 'button',
            async onclick() { toast(await copyText(a.number.replace(/ /g, '')) ? 'Đã sao chép số tài khoản' : 'Trình duyệt không cho sao chép.'); },
          }, 'Sao chép số tài khoản'),
          a.qr && h('a', { class: 'btn', href: a.qr, download: a.qr }, 'Lưu ảnh QR')));
    }),
    h('p', { class: 'note' }, 'Quét bằng ứng dụng ngân hàng hoặc MoMo. Kiểm tra đúng tên người nhận trước khi chuyển.'))];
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

  function amountInput(attrs, changed = () => {}) {
    const input = h('input', {
      type: 'text', inputmode: 'numeric', autocomplete: 'off', class: 'amount', ...attrs,
      oninput(event) {
        // Bàn phím Android có thể dán bằng insertText nhiều ký tự một lúc.
        formatAmount(input, /^insertFrom/.test(event.inputType) || (event.data || '').length > 1);
        changed();
      },
    });
    return input;
  }

  function viewExpenseForm(trip, expenseId) {
    const home = '/t/' + trip.id + '/chi';
    const old = trip.expenses.find((e) => e.id === expenseId);
    if (!trip.members.length || (!old && expenseId !== 'moi')) return viewTrip(trip, 'chi');
    const last = trip.expenses[trip.expenses.length - 1];
    const payerId = old ? old.payerId : last ? last.payerId : trip.members[0].id;

    const title = h('input', { type: 'text', id: 'title', maxlength: 80, autocomplete: 'off', value: old ? old.title : '' });
    const amount = amountInput({ id: 'amount', placeholder: '0', value: old ? number(old.amount) : '' }, () => updateShare());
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
          const at = old ? trip.expenses.findIndex((e) => e.id === old.id) : -1;
          if (at >= 0) Object.assign(trip.expenses[at], data);
          else if (old) trip.expenses.push({ id: old.id, ...data });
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
    if (event.newValue === JSON.stringify(state)) return;
    if ($dialog.open) $dialog.close();
    load();
    Sync.attachAll(state);
    render();
    syncTrips();
  });

  /* Đang gõ dở hoặc mở hộp thoại thì không vẽ lại, tránh mất nội dung đang nhập. */
  function busy() {
    return $dialog.open || /\/khoan\//.test(location.hash)
      || [...document.querySelectorAll('[data-draft]')].some((el) => el.value);
  }
  function refresh() {
    if (!stale || busy()) return;
    const y = window.scrollY;
    const typing = document.activeElement && document.activeElement.id;
    render();
    window.scrollTo(0, y);
    if (typing && document.getElementById(typing)) document.getElementById(typing).focus();
  }
  $dialog.addEventListener('close', () => setTimeout(refresh));
  document.addEventListener('focusout', () => setTimeout(refresh));
  Sync.init({
    onRemote(kind, changed) {
      store();
      if (!changed) return;
      if (kind === 'groups') { settleTrips(); syncTrips(); }
      redraw();
    },
    onStatus: showStatus,
  });
  window.addEventListener('online', syncTrips);

  load();
  Sync.attachAll(state);
  render();
  syncTrips();
})();
