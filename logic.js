/* Phần tính toán: không đụng tới giao diện, có thể kiểm thử bằng Node. */
(function (root) {
  'use strict';

  const MAX_AMOUNT = 999999999999;

  /* Chia đều số nguyên; phần dư cộng 1 đồng cho từng người đầu danh sách. */
  function splitEven(amount, count) {
    const base = Math.floor(amount / count);
    const extra = amount % count;
    return Array.from({ length: count }, (_, i) => base + (i < extra ? 1 : 0));
  }

  /* Người được chia, luôn theo thứ tự danh sách thành viên. */
  function sharersOf(trip, expense) {
    return trip.members.filter((m) => expense.sharedBy.includes(m.id));
  }

  /* Số dư = Đã trả − Phải chịu + Đã chuyển đi − Đã nhận về */
  function balances(trip) {
    const rows = trip.members.map((m) => ({
      id: m.id, name: m.name, paid: 0, owed: 0, sent: 0, received: 0, balance: 0,
    }));
    const byId = new Map(rows.map((r) => [r.id, r]));
    for (const e of trip.expenses) {
      byId.get(e.payerId).paid += e.amount;
      const sharers = sharersOf(trip, e);
      const parts = splitEven(e.amount, sharers.length);
      sharers.forEach((m, i) => { byId.get(m.id).owed += parts[i]; });
    }
    for (const p of trip.payments) {
      byId.get(p.from).sent += p.amount;
      byId.get(p.to).received += p.amount;
    }
    for (const r of rows) r.balance = r.paid - r.owed + r.sent - r.received;
    return rows;
  }

  /* Dòng tổng của bảng số dư. Tổng đã trả = tổng phải chịu, tổng số dư = 0. */
  function sumRows(rows) {
    const total = { paid: 0, owed: 0, balance: 0 };
    for (const r of rows) {
      total.paid += r.paid;
      total.owed += r.owed;
      total.balance += r.balance;
    }
    return total;
  }

  /* Ghép người nợ nhiều nhất với người được nhận nhiều nhất đến khi hết nợ. */
  function suggestTransfers(rows) {
    const left = rows.map((r) => ({ id: r.id, value: r.balance }));
    const result = [];
    for (;;) {
      let debtor = null;
      let creditor = null;
      for (const x of left) {
        if (x.value < 0 && (!debtor || x.value < debtor.value)) debtor = x;
        if (x.value > 0 && (!creditor || x.value > creditor.value)) creditor = x;
      }
      if (!debtor || !creditor) return result;
      const amount = Math.min(-debtor.value, creditor.value);
      result.push({ from: debtor.id, to: creditor.id, amount });
      debtor.value += amount;
      creditor.value -= amount;
    }
  }

  function totalSpent(trip) {
    return trip.expenses.reduce((sum, e) => sum + e.amount, 0);
  }

  /* ---------- Kiểm tra nhập liệu. Hàm ...Error trả về câu báo lỗi, rỗng là hợp lệ. ---------- */

  /* Đọc số tiền người dùng nhập. Thà báo lỗi còn hơn tự đoán ra một số khác. */
  function parseAmount(text) {
    const s = String(text).replace(/\s/g, '').replace(/(đ|vnd|vnđ)$/i, '');
    if (!s) return { error: 'Hãy nhập số tiền.' };
    if (/^[-−–]/.test(s)) return { error: 'Số tiền không được âm.' };
    if (!/^(\d+|\d{1,3}(\.\d{3})+|\d{1,3}(,\d{3})+)$/.test(s)) {
      return { error: 'Số tiền chỉ gồm số nguyên, ví dụ 1.000.000.' };
    }
    const value = Number(s.replace(/[.,]/g, ''));
    if (value === 0) return { error: 'Số tiền phải lớn hơn 0.' };
    if (value > MAX_AMOUNT) return { error: 'Số tiền quá lớn, tối đa 999.999.999.999.' };
    return { value };
  }

  const cleanName = (text) => String(text).normalize('NFC').trim().replace(/\s+/g, ' ');
  const nameKey = (text) => cleanName(text).toLocaleLowerCase('vi');
  const nameTaken = (list, name, exceptId) => list.some((x) => x.id !== exceptId && nameKey(x.name) === nameKey(name));

  function memberNameError(trip, name, exceptId) {
    if (!cleanName(name)) return 'Hãy nhập tên thành viên.';
    return nameTaken(trip.members, name, exceptId)
      ? 'Đã có người tên này. Hãy thêm họ hoặc biệt danh để phân biệt.' : '';
  }

  function tripNameError(trips, name, exceptId) {
    if (!cleanName(name)) return 'Hãy nhập tên chuyến đi.';
    return nameTaken(trips, name, exceptId) ? 'Đã có chuyến đi tên này. Hãy đặt tên khác.' : '';
  }

  /* Trả về { data } để lưu, hoặc { field, error } chỉ ra ô bị sai đầu tiên. */
  function checkExpense(trip, input) {
    const amount = parseAmount(input.amount);
    const title = cleanName(input.title);
    const isMember = (id) => trip.members.some((m) => m.id === id);
    if (amount.error) return { field: 'amount', error: amount.error };
    if (!title) return { field: 'title', error: 'Hãy nhập nội dung chi.' };
    if (!isMember(input.payerId)) return { field: 'payer', error: 'Hãy chọn người trả.' };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) return { field: 'date', error: 'Hãy chọn ngày.' };
    const sharedBy = trip.members.map((m) => m.id).filter((id) => input.sharedBy.includes(id));
    if (!sharedBy.length) return { field: 'sharedBy', error: 'Hãy chọn ít nhất một người để chia.' };
    return { data: { title, amount: amount.value, date: input.date, payerId: input.payerId, sharedBy } };
  }

  function removeMemberError(trip, id) {
    const expenses = trip.expenses.filter((e) => e.payerId === id || e.sharedBy.includes(id)).length;
    const payments = trip.payments.filter((p) => p.from === id || p.to === id).length;
    const used = [expenses && expenses + ' khoản chi', payments && payments + ' lần chuyển tiền'].filter(Boolean);
    return used.length ? 'Không xóa được vì người này đã có trong ' + used.join(' và ') + '.' : '';
  }

  /* Kiểm tra dữ liệu đọc từ bộ nhớ hoặc file sao lưu; sai cấu trúc thì báo lỗi. */
  function validateData(data) {
    const need = (ok, what) => { if (!ok) throw new Error('Dữ liệu không hợp lệ: ' + what); };
    const isId = (v) => typeof v === 'string' && /^[\w-]{1,64}$/.test(v);
    const isText = (v) => typeof v === 'string' && v.trim() !== '';
    const isAmount = (v) => Number.isSafeInteger(v) && v > 0 && v <= MAX_AMOUNT;
    const isDate = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
    const unique = (list) => new Set(list).size === list.length;

    need(data && data.version === 1 && Array.isArray(data.trips), 'không phải file của ứng dụng này');
    const trips = data.trips.map((t) => {
      need(t && isId(t.id) && isText(t.name), 'chuyến đi');
      need([t.members, t.expenses, t.payments].every(Array.isArray), t.name);
      const members = t.members.map((m) => {
        need(m && isId(m.id) && isText(m.name), 'thành viên của ' + t.name);
        return { id: m.id, name: m.name };
      });
      const ids = members.map((m) => m.id);
      need(unique(ids), 'thành viên trùng trong ' + t.name);
      const expenses = t.expenses.map((e) => {
        need(e && isId(e.id) && isText(e.title) && isAmount(e.amount) && isDate(e.date)
          && ids.includes(e.payerId) && Array.isArray(e.sharedBy) && e.sharedBy.length > 0
          && unique(e.sharedBy) && e.sharedBy.every((id) => ids.includes(id)), 'khoản chi của ' + t.name);
        return { id: e.id, title: e.title, amount: e.amount, date: e.date, payerId: e.payerId, sharedBy: e.sharedBy.slice() };
      });
      const payments = t.payments.map((p) => {
        need(p && isId(p.id) && isAmount(p.amount) && isDate(p.date)
          && ids.includes(p.from) && ids.includes(p.to) && p.from !== p.to, 'lần chuyển tiền của ' + t.name);
        return { id: p.id, from: p.from, to: p.to, amount: p.amount, date: p.date };
      });
      need(unique(expenses.map((e) => e.id)) && unique(payments.map((p) => p.id)), 'mã trùng trong ' + t.name);
      return { id: t.id, name: t.name, members, expenses, payments };
    });
    need(unique(trips.map((t) => t.id)), 'chuyến đi trùng');
    return { version: 1, trips };
  }

  /* Tên trùng trong file sao lưu: trả về câu báo lỗi đầu tiên. */
  function importNamesError(trips) {
    for (const t of trips) {
      const twin = t.members.find((m) => nameTaken(t.members, m.name, m.id));
      if (twin) return 'Không nhập được: chuyến ' + t.name + ' có hai người cùng tên ' + twin.name + '.';
    }
    return '';
  }

  const Logic = {
    MAX_AMOUNT, splitEven, sharersOf, balances, sumRows, suggestTransfers, totalSpent,
    parseAmount, cleanName, memberNameError, tripNameError, checkExpense, removeMemberError,
    importNamesError, validateData,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Logic;
  else root.Logic = Logic;
})(typeof window !== 'undefined' ? window : globalThis);
