import { HistoryModule, isSale } from './history.js';
import { SettingsModule } from './settings.js';
import { Storage, uid, toNum, round2, money, recordDate, formatDateTime, csvCell, downloadBlob } from './utils.js';

const KEY = 'ketick_expenses';

export const EXPENSE_CATEGORIES = ['Bahan Mentah', 'Sewa', 'Utiliti', 'Gaji', 'Pengangkutan', 'Pemasaran', 'Peralatan', 'Lain-lain'];

export const LHDNModule = {
    getExpenses: () => Storage.get(KEY, []).map((e) => ({ ...e, amount: toNum(e.amount) })),

    saveExpense(desc, amount, category, imgBase64) {
        const amt = round2(amount);
        if (!String(desc || '').trim()) return { success: false, msg: 'Penerangan wajib diisi.' };
        if (!(amt > 0)) return { success: false, msg: 'Amaun mesti lebih dari 0.' };
        const expenses = LHDNModule.getExpenses();
        const now = new Date().toISOString();
        expenses.unshift({
            id: uid(),
            createdAt: now,
            date: now,
            desc: String(desc).trim(),
            amount: amt,
            category: EXPENSE_CATEGORIES.includes(category) ? category : 'Lain-lain',
            img: imgBase64 || null
        });
        if (!Storage.set(KEY, expenses)) return { success: false, msg: 'Storan penuh. Cuba tanpa gambar resit.' };
        return { success: true };
    },

    deleteExpense(id) {
        Storage.set(KEY, LHDNModule.getExpenses().filter((e) => e.id !== id));
    },

    // Format e-Invois ASAS (bukan format UBL rasmi MyInvois — hanya untuk rujukan/eksport)
    generateEInvoiceJSON(billNo) {
        const trx = HistoryModule.getByBillNo(billNo);
        if (!trx) return { success: false, msg: 'Transaksi tidak dijumpai.' };
        const biz = SettingsModule.getBizInfo();
        const d = recordDate(trx) || new Date();

        const doc = {
            _version: '1.1',
            invoiceTypeCode: '01',
            invoiceNo: String(trx.billNo),
            issueDate: d.toISOString().split('T')[0],
            issueTime: d.toISOString().split('T')[1].slice(0, 8) + 'Z',
            currency: 'MYR',
            issuer: { name: biz.name, registrationNo: biz.ssm || '', address: biz.address, contact: biz.phone },
            buyer: { name: trx.customer?.name || 'General Public', contact: trx.customer?.phone || '' },
            paymentMeans: trx.paymentMethod,
            lines: (trx.items || []).map((item) => ({
                productName: item.name,
                quantity: item.qty || 1,
                unitPrice: money(item.price),
                lineTotal: money(toNum(item.price) * (item.qty || 1))
            })),
            subtotal: money(trx.subtotal ?? trx.total),
            discount: money(trx.discount || 0),
            totalAmount: money(trx.total)
        };
        downloadBlob(JSON.stringify(doc, null, 2), `eInvoice_${trx.billNo}.json`, 'application/json');
        return { success: true };
    },

    // type: 'MONTH' (value 'MM-YYYY') atau 'YEAR' (value 'YYYY')
    downloadTaxReport(type, value) {
        let match;
        if (type === 'MONTH') {
            const m = String(value).trim().match(/^(\d{1,2})[-\/](\d{4})$/);
            if (!m || +m[1] < 1 || +m[1] > 12) return { success: false, msg: 'Format bulan salah. Contoh: 04-2026' };
            match = (d) => d && d.getMonth() + 1 === +m[1] && d.getFullYear() === +m[2];
        } else {
            const y = String(value).trim();
            if (!/^\d{4}$/.test(y)) return { success: false, msg: 'Format tahun salah. Contoh: 2026' };
            match = (d) => d && d.getFullYear() === +y;
        }

        // Tarikh rekod lama (toLocaleString) dulu gagal dibaca -> laporan kosong. Kini guna recordDate().
        const sales = HistoryModule.getHistory().filter(isSale).filter((h) => match(recordDate(h)));
        const expenses = LHDNModule.getExpenses().filter((e) => match(recordDate(e)));

        const totalSales = sales.reduce((s, x) => s + x.total, 0);
        const totalExpenses = expenses.reduce((s, x) => s + x.amount, 0);

        const byCat = {};
        expenses.forEach((e) => (byCat[e.category] = (byCat[e.category] || 0) + e.amount));

        const biz = SettingsModule.getBizInfo();
        const rows = [];
        rows.push([`LAPORAN KEWANGAN (${type === 'MONTH' ? 'BULAN' : 'TAHUN'}: ${value})`]);
        rows.push([biz.name, biz.ssm || '']);
        rows.push([]);
        rows.push(['RINGKASAN']);
        rows.push(['Total Pendapatan (Jualan)', money(totalSales)]);
        rows.push(['Total Perbelanjaan', money(totalExpenses)]);
        rows.push(['UNTUNG BERSIH', money(totalSales - totalExpenses)]);
        rows.push([]);
        rows.push(['PERBELANJAAN IKUT KATEGORI']);
        Object.entries(byCat).forEach(([c, v]) => rows.push([c, money(v)]));
        rows.push([]);
        rows.push(['REKOD PENDAPATAN (JUALAN)']);
        rows.push(['Tarikh', 'No_Bil', 'Pelanggan', 'Amaun(RM)', 'Kaedah']);
        sales.forEach((s) => rows.push([formatDateTime(s.createdAt || s.date), s.billNo, s.customer?.name || 'Walk-in', money(s.total), s.paymentMethod]));
        rows.push([]);
        rows.push(['REKOD PERBELANJAAN (KOS)']);
        rows.push(['Tarikh', 'Kategori', 'Penerangan', 'Amaun(RM)']);
        expenses.forEach((e) => rows.push([formatDateTime(e.createdAt || e.date), e.category, e.desc, money(e.amount)]));

        // BOM supaya Excel baca UTF-8 dengan betul
        const csv = '﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\n');
        downloadBlob(csv, `Laporan_${type}_${String(value).replace('/', '-')}.csv`, 'text/csv;charset=utf-8;');
        return { success: true, sales: sales.length, expenses: expenses.length };
    }
};
