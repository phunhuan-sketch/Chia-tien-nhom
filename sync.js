/* Đồng bộ cả nhóm qua Firebase Firestore bằng một link có mã bí mật.
   groups/<mã nhóm>: danh sách thành viên chung và danh sách chuyến đi của nhóm.
   trips/<mã chuyến>: một chuyến đi. Từng thành viên, khoản chi, lần chuyển tiền là một mục riêng,
   nên hai người sửa hai khoản khác nhau cùng lúc không ghi đè nhau.
   Thay đổi chưa gửi được nằm trong trip.cloud.outbox và state.group.outbox (lưu cùng localStorage), tự gửi khi có mạng. */
(function (root) {
  'use strict';

  /* ---------- Phần thuần dữ liệu, kiểm thử được bằng Node ---------- */

  const TRIP_PARTS = ['members', 'expenses', 'payments'];
  const PARTS = [...TRIP_PARTS, 'trips'];
  const FIELDS = {
    members: ['name', 'deleted'],
    expenses: ['title', 'amount', 'date', 'payerId', 'sharedBy'],
    payments: ['from', 'to', 'amount', 'date'],
    trips: ['id', 'deleted'],
  };
  const CODE = /^[A-Za-z0-9]{22}$/;

  /* Giữ đúng các trường cần thiết, theo thứ tự cố định để so sánh được. */
  function pick(group, item) {
    const out = {};
    for (const f of FIELDS[group]) if (item[f] !== undefined) out[f] = item[f];
    return out;
  }
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  function toCloud(trip) {
    const doc = { v: 1, id: trip.id, name: trip.name };
    for (const g of TRIP_PARTS) {
      doc[g] = {};
      for (const item of trip[g]) doc[g][item.id] = pick(g, item);
    }
    return doc;
  }

  /* Mã bắt đầu bằng thời điểm tạo, nên xếp theo mã là theo thứ tự tạo, giống nhau trên mọi máy. */
  function fromCloud(doc) {
    const list = (g) => Object.keys(doc[g]).sort().map((id) => ({ id, ...pick(g, doc[g][id]) }));
    const expenses = list('expenses');
    const payments = list('payments');
    const used = new Set();
    expenses.forEach((e) => [e.payerId, ...e.sharedBy].forEach((id) => used.add(id)));
    payments.forEach((p) => used.add(p.from).add(p.to));
    // Người đã xóa ở máy này nhưng vừa được máy khác ghi vào khoản chi thì hiện lại.
    const members = list('members').filter((m) => !m.deleted || used.has(m.id)).map((m) => ({ id: m.id, name: m.name }));
    return { id: doc.id, name: doc.name, members, expenses, payments };
  }

  /* Tài liệu nhóm. group.trips có dạng { <mã chuyến>: { id } }. */
  function groupToCloud(state) {
    const doc = { v: 1, members: {}, trips: {} };
    for (const m of state.members) doc.members[m.id] = pick('members', m);
    for (const [code, t] of Object.entries(state.group.trips)) doc.trips[code] = pick('trips', t);
    return doc;
  }

  function groupFromCloud(doc) {
    const isId = (v) => typeof v === 'string' && /^[\w-]{1,64}$/.test(v);
    const members = Object.keys(doc.members).sort()
      .filter((id) => isId(id) && !doc.members[id].deleted && String(doc.members[id].name || '').trim())
      .map((id) => ({ id, name: String(doc.members[id].name) }));
    const trips = {};
    for (const code of Object.keys(doc.trips).sort()) {
      if (CODE.test(code) && !doc.trips[code].deleted && isId(doc.trips[code].id)) trips[code] = { id: doc.trips[code].id };
    }
    return { members, trips };
  }

  /* Hai máy cùng đưa lên một chuyến (nhập chung file sao lưu): mọi máy đều dùng mã nhỏ nhất. Trả về Map id → mã. */
  function mainCodes(trips) {
    const codes = new Map();
    for (const code of Object.keys(trips).sort()) if (!codes.has(trips[code].id)) codes.set(trips[code].id, code);
    return codes;
  }

  /* Thay đổi giữa hai bản, dạng { 'expenses/<id>': mục mới hoặc null nếu xóa, name: ... } */
  function diff(before, after) {
    const changes = {};
    if (before.name !== after.name) changes.name = after.name;
    for (const g of PARTS.filter((p) => before[p])) {
      for (const id of Object.keys(after[g])) {
        if (!before[g][id] || !same(before[g][id], after[g][id])) changes[g + '/' + id] = after[g][id];
      }
      for (const id of Object.keys(before[g])) {
        if (after[g][id]) continue;
        // Xóa thành viên, xóa chuyến chỉ đánh dấu, vì máy khác có thể đang dùng.
        changes[g + '/' + id] = g === 'members' || g === 'trips' ? { ...before[g][id], deleted: true } : null;
      }
    }
    return changes;
  }

  function apply(doc, changes) {
    const out = { ...doc };
    for (const g of PARTS) if (doc[g]) out[g] = { ...doc[g] };
    for (const [key, value] of Object.entries(changes)) {
      if (key === 'name') { out.name = value; continue; }
      const [g, id] = key.split('/');
      if (value === null) delete out[g][id];
      else out[g][id] = value;
    }
    return out;
  }

  /* Mã lần chuyển tiền suy ra từ nội dung: hai máy cùng bấm "Đã chuyển" chỉ ghi một lần. */
  function paymentId(trip, t) {
    const n = trip.payments.filter((p) => p.from === t.from && p.to === t.to).length;
    return ['p', t.from, t.to, t.amount.toString(36), n].join('_');
  }

  function newCode() {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    let code = '';
    while (code.length < 22) {
      for (const b of root.crypto.getRandomValues(new Uint8Array(32))) {
        if (b < 248 && code.length < 22) code += chars[b % 62];
      }
    }
    return code;
  }

  /* Lấy mã từ link nhóm hoặc từ mã dán trực tiếp. */
  function readCode(text) {
    const s = String(text).trim();
    const match = /#\/nhom\/([A-Za-z0-9]{22})(?![A-Za-z0-9])/.exec(s);
    return match ? match[1] : CODE.test(s) ? s : '';
  }

  /* ---------- Kết nối Firestore ---------- */

  /* Hai loại tài liệu. `target` là đối tượng đang dùng trong ứng dụng: một chuyến đi, hoặc cả state. */
  const KINDS = {
    trips: {
      box: (trip) => trip.cloud,
      to: toCloud,
      from: (doc) => root.Logic.validateData({ version: 1, trips: [fromCloud(doc)] }).trips[0],
      assign: (trip, next) => Object.assign(trip, { name: next.name, members: next.members, expenses: next.expenses, payments: next.payments }),
    },
    groups: {
      box: (state) => state.group,
      to: groupToCloud,
      from: groupFromCloud,
      assign(state, next) { state.members = next.members; state.group.trips = next.trips; },
    },
  };

  const sessions = new Map(); // <loại>/<mã> → { kind, code, target, shown, status, stop, sending, blocked }
  let hooks = { onRemote() {}, onStatus() {} };
  let connecting = null;

  const configured = () => Boolean(root.FIREBASE_CONFIG && root.FIREBASE_CONFIG.projectId);
  const boxOf = (s) => KINDS[s.kind].box(s.target).outbox;
  const docOf = (s) => KINDS[s.kind].to(s.target);

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const el = document.createElement('script');
      el.src = src;
      el.onload = resolve;
      el.onerror = () => { el.remove(); reject(new Error('Không tải được ' + src)); };
      document.head.append(el);
    });
  }

  function connect() {
    if (!connecting) {
      connecting = (async () => {
        if (!root.firebase) await loadScript('firebase-app-compat.js');
        if (!root.firebase.firestore) await loadScript('firebase-firestore-compat.js');
        return root.firebase.initializeApp(root.FIREBASE_CONFIG).firestore();
      })();
      connecting.catch(() => { connecting = null; });
    }
    return connecting;
  }

  const withTimeout = (promise) => Promise.race([promise, new Promise((resolve, reject) => {
    setTimeout(() => reject(Object.assign(new Error('timeout'), { code: 'unavailable' })), 15000);
  })]);

  function setStatus(s, status) {
    if (s.status === status) return;
    s.status = status;
    hooks.onStatus();
  }

  const hasOutbox = (s) => Object.keys(boxOf(s)).length > 0;

  async function send(s) {
    if (s.stopped || s.sending || s.blocked || !s.ready || !hasOutbox(s)) return;
    s.sending = true;
    setStatus(s, 'pending');
    const batch = { ...boxOf(s) };
    const { FieldPath, FieldValue } = root.firebase.firestore;
    const args = [];
    for (const [key, value] of Object.entries(batch)) {
      args.push(new FieldPath(...key.split('/')), value === null ? FieldValue.delete() : value);
    }
    try {
      await s.ref.update(...args);
      if (s.stopped) return;
      const box = boxOf(s);
      for (const key of Object.keys(batch)) if (same(box[key], batch[key])) delete box[key];
      hooks.onRemote(s.kind, false);
      if (!hasOutbox(s)) setStatus(s, 'ok');
    } catch (err) {
      s.blocked = true; // Bị từ chối: giữ lại thay đổi, thử lại ở lần sửa sau hoặc khi mở lại.
      setStatus(s, 'error');
    }
    s.sending = false;
    send(s);
  }

  function receive(s, snap) {
    if (s.stopped) return;
    if (!snap.exists) {
      if (!snap.metadata.fromCache) setStatus(s, 'gone');
      else if (s.status !== 'gone') setStatus(s, 'offline');
      return;
    }
    s.ready = true;
    const kind = KINDS[s.kind];
    let changed;
    try {
      const next = kind.from(apply(snap.data(), boxOf(s)));
      changed = !same(kind.from(docOf(s)), next);
      // Sửa ngay trên đối tượng cũ để form đang mở vẫn trỏ đúng chuyến đi.
      if (changed) kind.assign(s.target, next);
    } catch (err) { setStatus(s, 'error'); return; }
    if (changed) {
      s.shown = docOf(s);
      hooks.onRemote(s.kind, true);
      if (s.stopped) return;
    }
    if (!s.blocked) {
      setStatus(s, snap.metadata.fromCache ? 'offline' : snap.metadata.hasPendingWrites || hasOutbox(s) ? 'pending' : 'ok');
    }
    send(s);
  }

  function listen(s) {
    connect().then((db) => {
      if (s.stopped || s.stop) return;
      s.ref = db.collection(s.kind).doc(s.code);
      s.stop = s.ref.onSnapshot({ includeMetadataChanges: true }, (snap) => receive(s, snap), () => {
        s.stop = null;
        setStatus(s, 'error');
      });
    }, () => setStatus(s, 'offline'));
  }

  /* Gọi khi mở ứng dụng, khi vào hoặc rời nhóm, khi danh sách chuyến đi thay đổi.
     Phải lưu (record) các thay đổi của người dùng trước, vì ở đây lấy bản hiện tại làm mốc so sánh. */
  function attachAll(state) {
    if (!configured()) return;
    const wanted = new Map(state.trips.filter((t) => t.cloud).map((t) => ['trips/' + t.cloud.code, t]));
    if (state.group) wanted.set('groups/' + state.group.code, state);
    for (const [key, s] of sessions) {
      if (wanted.has(key)) continue;
      s.stopped = true;
      if (s.stop) s.stop();
      sessions.delete(key);
    }
    for (const [key, target] of wanted) {
      const [kind, code] = key.split('/');
      const old = sessions.get(key);
      if (old) { old.target = target; old.shown = docOf(old); continue; }
      const fresh = { kind, code, target, status: 'connecting' };
      fresh.shown = docOf(fresh);
      sessions.set(key, fresh);
      listen(fresh);
    }
  }

  /* Trước khi lưu: ghi thay đổi của người dùng vào hàng chờ. */
  function record() {
    for (const s of sessions.values()) {
      const now = docOf(s);
      const changes = diff(s.shown, now);
      if (!Object.keys(changes).length) continue;
      Object.assign(boxOf(s), changes);
      s.shown = now;
      s.blocked = false;
    }
  }

  function flush() { for (const s of sessions.values()) send(s); }

  async function create(kind, code, doc) {
    const db = await withTimeout(connect());
    await withTimeout(db.collection(kind).doc(code).set(doc));
    return doc;
  }

  /* Đưa một chuyến lên mạng, trả về bản đã gửi. */
  const share = (trip, code) => create('trips', code, toCloud(trip));
  const createGroup = (code, members) => create('groups', code, groupToCloud({ members, group: { trips: {} } }));

  /* Tải tài liệu theo mã; trả về null nếu mã không tồn tại. */
  async function fetchDoc(kind, code) {
    const db = await withTimeout(connect());
    const snap = await withTimeout(db.collection(kind).doc(code).get({ source: 'server' }));
    return snap.exists ? KINDS[kind].from(snap.data()) : null;
  }
  async function fetchTrip(code) {
    const trip = await fetchDoc('trips', code);
    if (trip) trip.cloud = { code, outbox: {} };
    return trip;
  }
  const fetchGroup = (code) => fetchDoc('groups', code);

  const status = (key) => (sessions.has(key) ? sessions.get(key).status : '');
  const statusOf = (trip) => (trip.cloud ? status('trips/' + trip.cloud.code) : '');
  const groupStatus = (group) => status('groups/' + group.code);

  if (root.addEventListener) {
    root.addEventListener('online', () => {
      for (const s of sessions.values()) if (!s.stop) listen(s);
    });
  }

  const Sync = {
    toCloud, fromCloud, groupToCloud, groupFromCloud, mainCodes, diff, apply, paymentId, readCode, newCode,
    configured, attachAll, record, flush, share, createGroup, fetchTrip, fetchGroup, statusOf, groupStatus,
    init(h) { hooks = h; },
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Sync;
  else root.Sync = Sync;
})(typeof window !== 'undefined' ? window : globalThis);
