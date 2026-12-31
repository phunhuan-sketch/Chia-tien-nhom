// Chạy: node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const Sync = require('./sync.js');
const Logic = require('./logic.js');

const base = () => ({
  id: 't', name: 'Huế',
  members: [{ id: 'a', name: 'An' }, { id: 'b', name: 'Bình' }, { id: 'c', name: 'Chi' }],
  expenses: [{ id: 'e1', title: 'Phở', amount: 90000, date: '2026-01-01', payerId: 'a', sharedBy: ['a', 'b'] }],
  payments: [],
});
const edit = (fn) => { const t = base(); fn(t); return Sync.diff(Sync.toCloud(base()), Sync.toCloud(t)); };
const expense = (id, amount, payerId, sharedBy) => ({ id, title: id, amount, date: '2026-01-02', payerId, sharedBy });

test('đưa lên mạng rồi lấy về: dữ liệu giữ nguyên', () => {
  assert.deepEqual(Sync.fromCloud(Sync.toCloud(base())), base());
});

test('chỉ gửi mục vừa sửa', () => {
  assert.deepEqual(edit(() => {}), {});
  assert.deepEqual(Object.keys(edit((t) => { t.expenses[0].amount = 100000; })), ['expenses/e1']);
  assert.deepEqual(edit((t) => { t.expenses = []; t.name = 'Đà Nẵng'; }), { name: 'Đà Nẵng', 'expenses/e1': null });
});

test('hai máy cùng thêm khoản chi: giữ cả hai', () => {
  const one = edit((t) => t.expenses.push(expense('e2', 10000, 'a', ['a', 'c'])));
  const two = edit((t) => t.expenses.push(expense('e3', 20000, 'b', ['b', 'c'])));
  const ab = Sync.fromCloud(Sync.apply(Sync.apply(Sync.toCloud(base()), one), two));
  const ba = Sync.fromCloud(Sync.apply(Sync.apply(Sync.toCloud(base()), two), one));
  assert.deepEqual(ab.expenses.map((e) => e.id), ['e1', 'e2', 'e3']);
  assert.deepEqual(ab, ba);
});

test('một máy xóa Chi trong khi máy khác chia tiền cho Chi: Chi hiện lại, tổng vẫn bằng 0', () => {
  const removed = edit((t) => t.members.pop());
  const doc = Sync.apply(Sync.toCloud(base()), removed);
  assert.deepEqual(Sync.fromCloud(doc).members.map((m) => m.name), ['An', 'Bình']);
  const used = edit((t) => t.expenses.push(expense('e2', 10000, 'a', ['a', 'c'])));
  const trip = Sync.fromCloud(Sync.apply(doc, used));
  assert.deepEqual(trip.members.map((m) => m.name), ['An', 'Bình', 'Chi']);
  Logic.validateData({ version: 1, trips: [trip] });
  assert.equal(Logic.sumRows(Logic.balances(trip)).balance, 0);
});

test('hai máy cùng bấm "Đã chuyển": mã giống nhau nên chỉ ghi một lần', () => {
  const t = base();
  const move = { from: 'b', to: 'a', amount: 45000 };
  const id = Sync.paymentId(t, move);
  assert.equal(Sync.paymentId(base(), move), id);
  assert.match(id, /^[\w-]{1,64}$/);
  t.payments.push({ id, ...move, date: '2026-01-01' });
  assert.notEqual(Sync.paymentId(t, move), id);
});

/* Trạng thái ứng dụng ở mức tối thiểu cho tài liệu nhóm. */
const c1 = 'A'.repeat(22);
const c2 = 'B'.repeat(22);
const group = (members, trips) => ({ members, group: { trips } });
const people = [{ id: 'a', name: 'An' }, { id: 'b', name: 'Bình' }];

test('nhóm: đưa lên mạng rồi lấy về, dữ liệu giữ nguyên', () => {
  assert.deepEqual(Sync.groupFromCloud(Sync.groupToCloud(group(people, { [c1]: { id: 't1' } }))), { members: people, trips: { [c1]: { id: 't1' } } });
});

test('nhóm: hai máy cùng thêm chuyến và thêm người thì giữ cả hai', () => {
  const start = Sync.groupToCloud(group(people, {}));
  const one = Sync.diff(start, Sync.groupToCloud(group(people, { [c1]: { id: 't1' } })));
  const two = Sync.diff(start, Sync.groupToCloud(group([...people, { id: 'c', name: 'Chi' }], { [c2]: { id: 't2' } })));
  assert.deepEqual(Object.keys(one), ['trips/' + c1]);
  const all = Sync.groupFromCloud(Sync.apply(Sync.apply(start, one), two));
  assert.deepEqual(all.members.map((m) => m.name), ['An', 'Bình', 'Chi']);
  assert.deepEqual(Object.keys(all.trips), [c1, c2]);
});

test('nhóm: xóa chuyến, xóa người chỉ đánh dấu, không ảnh hưởng mục khác', () => {
  const start = Sync.groupToCloud(group(people, { [c1]: { id: 't1' }, [c2]: { id: 't2' } }));
  const changes = Sync.diff(start, Sync.groupToCloud(group([people[0]], { [c2]: { id: 't2' } })));
  assert.deepEqual(changes, { 'members/b': { name: 'Bình', deleted: true }, ['trips/' + c1]: { id: 't1', deleted: true } });
  assert.deepEqual(Sync.groupFromCloud(Sync.apply(start, changes)), { members: [people[0]], trips: { [c2]: { id: 't2' } } });
});

test('nhóm: cùng một chuyến có hai mã thì mọi máy chọn mã nhỏ nhất', () => {
  assert.deepEqual([...Sync.mainCodes({ [c2]: { id: 't1' }, [c1]: { id: 't1' } })], [['t1', c1]]);
});

test('nhóm: thông tin nhóm được giữ khi đọc lại từ máy, sai thì báo lỗi', () => {
  const g = { code: c1, trips: { [c2]: { id: 't' } }, outbox: {} };
  const data = { version: 1, members: people, group: g, trips: [{ ...base(), cloud: { code: c2, outbox: {} } }, { ...base(), id: 't9', pending: c1 }] };
  assert.deepEqual(Logic.validateData(data), data);
  assert.throws(() => Logic.validateData({ ...data, group: { ...g, code: 'x' } }), /không hợp lệ/);
});

test('link nhóm: đọc được mã, từ chối link sai', () => {
  const code = Sync.newCode();
  assert.match(code, /^[A-Za-z0-9]{22}$/);
  assert.notEqual(Sync.newCode(), code);
  assert.equal(Sync.readCode('Vào đây nhé: https://x.github.io/chia-tien-nhom/#/nhom/' + code + ' '), code);
  assert.equal(Sync.readCode(code), code);
  for (const s of ['', 'abc', 'https://x.github.io/#/nhom/' + code + 'Z', 'https://x.github.io/#/t/' + code]) assert.equal(Sync.readCode(s), '', s);
});
