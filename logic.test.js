// Chạy: node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const Logic = require('./logic.js');

/* Thành viên và người được chia ghi bằng tên cho dễ đọc; mã thành viên = tên. */
function trip(names, expenses = [], payments = []) {
  return {
    id: 't', name: 'Chuyến thử',
    members: names.map((name) => ({ id: name, name })),
    expenses: expenses.map(([payerId, amount, sharedBy], i) => ({
      id: 'e' + i, title: 'Khoản ' + i, amount, date: '2026-01-01', payerId, sharedBy,
    })),
    payments: payments.map((p, i) => ({ id: 'p' + i, date: '2026-01-01', ...p })),
  };
}
const balanceOf = (t) => Object.fromEntries(Logic.balances(t).map((r) => [r.id, r.balance]));
const owedOf = (t) => Object.fromEntries(Logic.balances(t).map((r) => [r.id, r.owed]));
const transfersOf = (t) => Logic.suggestTransfers(Logic.balances(t));
const sum = (obj) => Object.values(obj).reduce((a, b) => a + b, 0);

test('chia đều: một khoản cho cả nhóm', () => {
  const t = trip(['An', 'Binh', 'Chi'], [['An', 900000, ['An', 'Binh', 'Chi']]]);
  assert.deepEqual(balanceOf(t), { An: 600000, Binh: -300000, Chi: -300000 });
  assert.deepEqual(transfersOf(t), [
    { from: 'Binh', to: 'An', amount: 300000 },
    { from: 'Chi', to: 'An', amount: 300000 },
  ]);
});

test('chia đều: nhiều khoản, có khoản chỉ chia cho một số người', () => {
  const t = trip(['An', 'Binh', 'Chi'], [
    ['An', 900000, ['An', 'Binh', 'Chi']],
    ['Binh', 200000, ['Binh', 'Chi']],
  ]);
  assert.deepEqual(balanceOf(t), { An: 600000, Binh: -200000, Chi: -400000 });
  assert.deepEqual(transfersOf(t), [
    { from: 'Chi', to: 'An', amount: 400000 },
    { from: 'Binh', to: 'An', amount: 200000 },
  ]);
});

test('ví dụ minh họa trong README', () => {
  const all = ['An', 'Binh', 'Chi'];
  const t = trip(all, [['An', 900000, all], ['Binh', 200000, ['Binh', 'Chi']], ['Chi', 100000, all]]);
  assert.deepEqual(owedOf(t), { An: 333334, Binh: 433333, Chi: 433333 });
  assert.deepEqual(balanceOf(t), { An: 566666, Binh: -233333, Chi: -333333 });
  assert.deepEqual(Logic.sumRows(Logic.balances(t)), { paid: 1200000, owed: 1200000, balance: 0 });
  assert.deepEqual(transfersOf(t), [
    { from: 'Chi', to: 'An', amount: 333333 },
    { from: 'Binh', to: 'An', amount: 233333 },
  ]);
});

test('số lẻ: dư 1 đồng cho người đầu, dư 2 đồng cho hai người đầu', () => {
  const all = ['An', 'Binh', 'Chi'];
  assert.deepEqual(owedOf(trip(all, [['An', 100000, all]])), { An: 33334, Binh: 33333, Chi: 33333 });
  assert.deepEqual(owedOf(trip(all, [['An', 200000, all]])), { An: 66667, Binh: 66667, Chi: 66666 });
  assert.equal(sum(balanceOf(trip(all, [['An', 100000, all]]))), 0);
});

test('số lẻ: theo thứ tự danh sách thành viên, không theo thứ tự tích chọn', () => {
  const t = trip(['An', 'Binh', 'Chi'], [['An', 101, ['Chi', 'Binh']]]);
  assert.deepEqual(owedOf(t), { An: 0, Binh: 51, Chi: 50 });
});

test('số lẻ: số tiền nhỏ hơn số người', () => {
  const all = ['An', 'Binh', 'Chi'];
  assert.deepEqual(owedOf(trip(all, [['Chi', 2, all]])), { An: 1, Binh: 1, Chi: 0 });
});

test('người trả không tham gia chia: được nhận lại toàn bộ', () => {
  const t = trip(['An', 'Binh', 'Chi'], [['An', 500000, ['Binh', 'Chi']]]);
  assert.deepEqual(balanceOf(t), { An: 500000, Binh: -250000, Chi: -250000 });
  assert.equal(owedOf(t).An, 0);
  assert.deepEqual(transfersOf(t), [
    { from: 'Binh', to: 'An', amount: 250000 },
    { from: 'Chi', to: 'An', amount: 250000 },
  ]);
});

test('không có khoản chi: số dư bằng 0, không cần chuyển tiền', () => {
  const t = trip(['An', 'Binh']);
  assert.deepEqual(balanceOf(t), { An: 0, Binh: 0 });
  assert.deepEqual(transfersOf(t), []);
  assert.equal(Logic.totalSpent(t), 0);
  assert.deepEqual(Logic.balances(trip([])), []);
  assert.deepEqual(transfersOf(trip([])), []);
});

test('dòng tổng: đã trả bằng phải chịu, số dư bằng 0', () => {
  const t = trip(['An', 'Binh', 'Chi'], [['An', 100000, ['An', 'Binh', 'Chi']], ['Binh', 50000, ['Chi']]],
    [{ from: 'Chi', to: 'An', amount: 10000 }]);
  assert.deepEqual(Logic.sumRows(Logic.balances(t)), { paid: 150000, owed: 150000, balance: 0 });
});

test('đã chuyển một phần: số dư và gợi ý giảm tương ứng', () => {
  const t = trip(['An', 'Binh'], [['An', 100000, ['An', 'Binh']]], [{ from: 'Binh', to: 'An', amount: 20000 }]);
  assert.deepEqual(balanceOf(t), { An: 30000, Binh: -30000 });
  assert.deepEqual(transfersOf(t), [{ from: 'Binh', to: 'An', amount: 30000 }]);
});

test('3.000 chuyến ngẫu nhiên: tổng bằng 0, tối đa N − 1 lần chuyển, chuyển xong hết nợ', () => {
  // Bộ sinh số có hạt giống cố định để lỗi (nếu có) luôn lặp lại được.
  let seed = 20260101;
  const random = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
  for (let k = 0; k < 3000; k++) {
    const names = Array.from({ length: 1 + random(10) }, (_, i) => 'N' + i);
    const expenses = Array.from({ length: random(15) }, () => {
      const shared = names.filter(() => random(10) < 6);
      return [names[random(names.length)], 1 + random(5000000), shared.length ? shared : [names[0]]];
    });
    const t = trip(names, expenses);
    assert.equal(sum(balanceOf(t)), 0);
    const moves = transfersOf(t);
    assert.ok(moves.length <= names.length - 1);
    assert.ok(moves.every((m) => Number.isInteger(m.amount) && m.amount > 0 && m.from !== m.to));
    const settled = trip(names, expenses, moves);
    assert.ok(Object.values(balanceOf(settled)).every((v) => v === 0));
    Logic.validateData({ version: 1, trips: [settled] });
  }
});

test('từ chối dữ liệu sao lưu sai', () => {
  const rejects = (t) => assert.throws(() => Logic.validateData({ version: 1, trips: [t] }), /không hợp lệ/);
  assert.throws(() => Logic.validateData({}), /không hợp lệ/);
  rejects(trip(['An'], [['An', 1.5, ['An']]]));
  rejects(trip(['An'], [['An', 0, ['An']]]));
  rejects(trip(['An'], [['Binh', 100, ['An']]]));
  rejects(trip(['An'], [['An', 100, []]]));
  rejects(trip(['An'], [], [{ from: 'An', to: 'An', amount: 1 }]));
});

/* ---------- Lỗi nhập liệu ---------- */

const input = (over = {}) => ({ amount: '90.000', title: 'Ăn trưa', date: '2026-01-01', payerId: 'An', sharedBy: ['An', 'Binh'], ...over });

test('số tiền hợp lệ: nhận dấu chấm hoặc dấu phẩy ngăn cách hàng nghìn', () => {
  for (const s of ['1000000', '1.000.000', '1,000,000', ' 1.000.000 đ ', '1000000 VND', '01000000']) {
    assert.deepEqual(Logic.parseAmount(s), { value: 1000000 }, s);
  }
  assert.deepEqual(Logic.parseAmount('999.999.999.999'), { value: Logic.MAX_AMOUNT });
});

test('số tiền âm bị từ chối, không tự đổi thành số dương', () => {
  for (const s of ['-50000', '−50.000', '- 50.000', '-0']) assert.match(Logic.parseAmount(s).error, /không được âm/, s);
});

test('số tiền bằng 0 hoặc bỏ trống bị từ chối', () => {
  for (const s of ['0', '000', '0.000']) assert.match(Logic.parseAmount(s).error, /lớn hơn 0/, s);
  for (const s of ['', '   ', 'đ']) assert.match(Logic.parseAmount(s).error, /Hãy nhập/, s);
});

test('số tiền lẻ, có chữ hoặc quá lớn bị từ chối, không tự đoán', () => {
  for (const s of ['100000.50', '50,5', '1.5', '1.000,50', '1,000.000', '1.00.000', '100k', '1e6', '5-3']) {
    assert.match(Logic.parseAmount(s).error, /số nguyên/, s);
  }
  assert.match(Logic.parseAmount('9999999999999').error, /quá lớn/);
});

test('tên thành viên trùng: bỏ qua hoa thường, khoảng trắng thừa và kiểu mã Unicode', () => {
  const t = trip(['Bình', 'Lan Anh']);
  for (const s of ['Bình', '  bÌNH ', 'Bình'.normalize('NFD'), 'lan   anh']) assert.match(Logic.memberNameError(t, s), /Đã có người/, s);
  for (const s of ['', '   ']) assert.match(Logic.memberNameError(t, s), /Hãy nhập/);
  for (const s of ['Binh', 'Lan', 'Bình Trần']) assert.equal(Logic.memberNameError(t, s), '', s);
});

test('đổi tên: giữ nguyên tên mình thì được, lấy tên người khác thì không', () => {
  const t = trip(['An', 'Bình']);
  assert.equal(Logic.memberNameError(t, 'AN', 'An'), '');
  assert.match(Logic.memberNameError(t, 'bình', 'An'), /Đã có người/);
});

test('tên chuyến đi trùng hoặc bỏ trống bị từ chối', () => {
  const trips = [{ id: '1', name: 'Huế' }];
  assert.match(Logic.tripNameError(trips, 'huế '), /Đã có chuyến đi/);
  assert.match(Logic.tripNameError(trips, ' '), /Hãy nhập/);
  assert.equal(Logic.tripNameError(trips, 'Huế', '1'), '');
  assert.equal(Logic.tripNameError(trips, 'Huế 2027'), '');
});

test('khoản chi không chọn người chia bị từ chối', () => {
  const t = trip(['An', 'Binh']);
  assert.equal(Logic.checkExpense(t, input({ sharedBy: [] })).field, 'sharedBy');
  assert.equal(Logic.checkExpense(t, input({ sharedBy: ['nguoi-la'] })).field, 'sharedBy');
});

test('khoản chi: chỉ đúng ô bị sai, hợp lệ thì trả về dữ liệu để lưu', () => {
  const t = trip(['An', 'Binh']);
  assert.equal(Logic.checkExpense(t, input({ amount: '-1' })).field, 'amount');
  assert.equal(Logic.checkExpense(t, input({ title: '  ' })).field, 'title');
  assert.equal(Logic.checkExpense(t, input({ date: '' })).field, 'date');
  assert.equal(Logic.checkExpense(t, input({ payerId: 'nguoi-la' })).field, 'payer');
  assert.deepEqual(Logic.checkExpense(t, input({ sharedBy: ['Binh', 'An'] })), {
    data: { title: 'Ăn trưa', amount: 90000, date: '2026-01-01', payerId: 'An', sharedBy: ['An', 'Binh'] },
  });
});

test('không xóa được thành viên đã trả, đã được chia hoặc đã chuyển tiền', () => {
  const t = trip(['An', 'Binh', 'Chi', 'Dung'], [['An', 1000, ['Binh']]], [{ from: 'Chi', to: 'An', amount: 10 }]);
  assert.match(Logic.removeMemberError(t, 'An'), /1 khoản chi và 1 lần chuyển tiền/);
  assert.match(Logic.removeMemberError(t, 'Binh'), /1 khoản chi/);
  assert.match(Logic.removeMemberError(t, 'Chi'), /1 lần chuyển tiền/);
  assert.equal(Logic.removeMemberError(t, 'Dung'), '');
});

test('tiền riêng: cộng đúng người, tổng số dư vẫn bằng 0', () => {
  const t = trip(['An', 'Binh', 'Chi'], [['An', 300000, ['An', 'Binh', 'Chi']]]);
  const { data } = Logic.checkExtras(t, { payerId: 'An', title: '', date: '2026-01-01', amounts: { An: '5.000', Binh: '50.000', Chi: ' ' } });
  assert.deepEqual(data, [{ title: 'Tiền riêng của Binh', amount: 50000, date: '2026-01-01', payerId: 'An', sharedBy: ['Binh'] }]);
  t.expenses.push({ id: 'x', ...data[0] });
  assert.deepEqual(balanceOf(t), { An: 250000, Binh: -150000, Chi: -100000 });
  assert.deepEqual(Logic.balances(t).map((r) => r.own), [0, 50000, 0]);
  assert.equal(Logic.sumRows(Logic.balances(t)).balance, 0);
});

test('tiền riêng: một ô sai thì không cộng ô nào, bỏ trống hết thì báo lỗi', () => {
  const t = trip(['An', 'Binh', 'Chi']);
  const check = (amounts, payerId = 'An') => Logic.checkExtras(t, { payerId, title: 'Bia', date: '2026-01-01', amounts });
  const bad = check({ Binh: '1.000', Chi: '-5' });
  assert.deepEqual([bad.id, bad.field, bad.data], ['Chi', 'amount', undefined]);
  assert.match(check({}).error, /ít nhất một người/);
  assert.equal(check({ Binh: '1000' }, 'la').field, 'payer');
  assert.equal(check({ Binh: '1000' }).data[0].title, 'Bia');
});

test('dữ liệu bản cũ: danh sách chung gom từ các chuyến, không trùng tên', () => {
  const a = { ...trip(['An', 'Binh']), id: 't1' };
  const b = { ...trip([]), id: 't2', members: [{ id: 'khac', name: 'an' }, { id: 'c', name: 'Chi' }] };
  const names = (data) => Logic.validateData(data).members.map((m) => m.name);
  assert.deepEqual(names({ version: 1, trips: [a, b] }), ['An', 'Binh', 'Chi']);
  // Đã có danh sách chung thì giữ nguyên, người đã xóa không tự hiện lại.
  assert.deepEqual(names({ version: 1, members: [], trips: [a, b] }), []);
  assert.throws(() => Logic.validateData({ version: 1, members: [{ id: 'x' }], trips: [] }), /không hợp lệ/);
});

test('đưa thành viên chung vào chuyến: không thêm trùng, xếp theo mã', () => {
  const t = { ...trip([]), members: [{ id: 'm2', name: 'An' }] };
  const roster = [{ id: 'm9', name: 'an' }, { id: 'm3', name: 'Chi' }, { id: 'm1', name: 'Bình' }];
  assert.deepEqual(Logic.missingMembers(t, roster).map((m) => m.id), ['m3', 'm1']);
  Logic.joinMembers(t, roster);
  assert.deepEqual(t.members.map((m) => m.id), ['m1', 'm2', 'm3']);
  t.members[0].name = 'Khác';
  assert.equal(roster[2].name, 'Bình');
});

test('đổi tên áp dụng cho mọi chuyến, kể cả khi mã khác nhau; trùng tên thì từ chối', () => {
  const data = {
    members: [{ id: 'm1', name: 'An' }, { id: 'm2', name: 'Bình' }],
    trips: [
      { name: 'Huế', members: [{ id: 'm1', name: 'An' }] },
      { name: 'Đà Lạt', members: [{ id: 'z', name: 'An' }, { id: 'y', name: 'Dũng' }] },
    ],
  };
  assert.match(Logic.renameMemberError(data, data.members[0], 'bình'), /Đã có người/);
  assert.match(Logic.renameMemberError(data, data.members[0], 'Dũng'), /Đà Lạt/);
  assert.match(Logic.renameMemberError(data, data.members[0], ' '), /Hãy nhập/);
  assert.equal(Logic.renameMemberError(data, data.members[0], 'An Trần'), '');
  Logic.renameMember(data, data.members[0], 'An Trần');
  assert.deepEqual([data.members, ...data.trips.map((t) => t.members)].map((l) => l[0].name), ['An Trần', 'An Trần', 'An Trần']);
});

test('file sao lưu có hai người cùng tên bị từ chối', () => {
  assert.match(Logic.importNamesError([trip(['An', 'an'])]), /cùng tên/);
  assert.equal(Logic.importNamesError([trip(['An', 'Binh']), trip(['An'])]), '');
});
