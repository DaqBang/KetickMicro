import { Storage, uid, toNum, round2 } from './utils.js';

const KEY = 'ketick_555';

export const Buku555Module = {
    getDebts: () => Storage.get(KEY, []),
    saveDebts: (data) => Storage.set(KEY, data),

    getTotalOutstanding() {
        return round2(Buku555Module.getDebts().reduce((s, d) => s + toNum(d.amount), 0));
    },

    addDebt(customer, amount, billNo) {
        const debts = Buku555Module.getDebts();
        const now = new Date().toISOString();
        debts.push({
            id: uid(),
            name: customer.name,
            phone: customer.phone,
            amount: round2(amount),
            original: round2(amount),
            billNo,
            createdAt: now,
            date: now,
            payments: []
        });
        Buku555Module.saveDebts(debts);
    },

    payDebt(id, payAmount) {
        const pay = round2(payAmount);
        if (!(pay > 0)) return { success: false, msg: 'Jumlah bayaran mesti lebih dari 0.' };

        const debts = Buku555Module.getDebts();
        const idx = debts.findIndex((x) => x.id === id);
        if (idx < 0) return { success: false, msg: 'Rekod hutang tidak dijumpai.' };

        const d = debts[idx];
        const current = round2(d.amount);
        if (pay > current) return { success: false, msg: `Bayaran melebihi baki (RM${current.toFixed(2)}).` };

        d.payments = d.payments || [];
        d.payments.push({ amount: pay, at: new Date().toISOString() });
        d.amount = round2(current - pay);

        const settled = d.amount <= 0;
        if (settled) debts.splice(idx, 1); // langsai -> buang dari senarai
        Buku555Module.saveDebts(debts);
        return { success: true, settled, remaining: settled ? 0 : d.amount };
    }
};
