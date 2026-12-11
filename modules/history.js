import { Storage, toNum, money, escapeHTML, recordDate, formatDateTime, monthKey } from './utils.js';

const KEY = 'ketick_history';
// Dulu hanya 100 -> laporan LHDN & dashboard hilang data. Sekarang 5000.
const MAX_RECORDS = 5000;

// Rekod lama tiada 'type' dianggap RESIT
export const isSale = (trx) => (trx.type || 'RECEIPT') === 'RECEIPT';

const MONTHS_MS = ['Jan', 'Feb', 'Mac', 'Apr', 'Mei', 'Jun', 'Jul', 'Ogo', 'Sep', 'Okt', 'Nov', 'Dis'];

export const HistoryModule = {
    getHistory: () => Storage.get(KEY, []).map((t) => ({ ...t, total: toNum(t.total) })),

    getByBillNo(billNo) {
        return HistoryModule.getHistory().find((h) => String(h.billNo) === String(billNo)) || null;
    },

    saveTransaction(trx) {
        const history = HistoryModule.getHistory();
        history.unshift(trx);
        if (history.length > MAX_RECORDS) history.length = MAX_RECORDS;
        return Storage.set(KEY, history);
    },

    // Kemaskini sebahagian medan rekod sedia ada (cth: tanda sebut harga sudah ditukar ke invois)
    updateTransaction(billNo, patch) {
        const history = Storage.get(KEY, []);
        const idx = history.findIndex((h) => String(h.billNo) === String(billNo));
        if (idx < 0) return false;
        history[idx] = { ...history[idx], ...patch };
        return Storage.set(KEY, history);
    },

    // Ringkasan bulanan — JUALAN (RESIT) sahaja. Dulu sebut harga & invois turut dikira.
    getMonthlySummary() {
        const summary = {};
        HistoryModule.getHistory().filter(isSale).forEach((trx) => {
            const d = recordDate(trx);
            if (!d) return;
            const key = monthKey(d);
            if (!summary[key]) summary[key] = { label: `${MONTHS_MS[d.getMonth()]} ${d.getFullYear()}`, totalSales: 0, count: 0 };
            summary[key].totalSales += trx.total;
            summary[key].count += 1;
        });
        return Object.keys(summary).sort().reverse().map((k) => ({ key: k, ...summary[k] }));
    },

    search(query) {
        const q = String(query || '').toLowerCase().trim();
        if (!q) return HistoryModule.getHistory();
        return HistoryModule.getHistory().filter((h) =>
            String(h.customer?.name || '').toLowerCase().includes(q) ||
            String(h.customer?.phone || '').includes(q) ||
            String(h.billNo).includes(q) ||
            String(h.type || '').toLowerCase().includes(q) ||
            formatDateTime(h.createdAt || h.date).includes(q)
        );
    },

    render(containerId, planConfig, searchQuery = '') {
        const container = document.getElementById(containerId);
        if (!container) return;

        const history = HistoryModule.search(searchQuery);
        if (history.length === 0) {
            container.innerHTML = `<div class="text-center py-10 opacity-30 text-xs italic text-white">Tiada rekod ditemui.</div>`;
            return;
        }

        let html = '';
        if (!searchQuery) {
            const months = HistoryModule.getMonthlySummary().slice(0, 6);
            if (months.length) {
                html += `<div class="grid grid-cols-2 gap-2 mb-6">` + months.map((m) => `
                    <div class="glass-panel p-3 rounded-2xl text-center">
                        <p class="text-[8px] opacity-60 uppercase font-bold text-indigo">${m.label}</p>
                        <p class="text-xs font-bold text-white">RM ${money(m.totalSales)}</p>
                        <p class="text-[7px] opacity-40 text-gray-400">${m.count} Jualan</p>
                    </div>`).join('') + `</div>`;
            }
        }

        const typeColor = { RECEIPT: 'text-lime', INVOICE: 'text-fluxPurple', QUOTATION: 'text-fluxCyan' };
        const shown = history.slice(0, 200); // elak DOM berat
        html += shown.map((h) => {
            const itemCount = (h.items || []).reduce((s, i) => s + (i.qty || 1), 0);
            const type = h.type || 'RECEIPT';
            const link = h.convertedTo ? ` → #${escapeHTML(h.convertedTo)}` : h.sourceBillNo ? ` (dari #${escapeHTML(h.sourceBillNo)})` : '';
            return `
            <div class="glass-panel p-4 rounded-3xl mb-3">
                <div class="flex justify-between items-center border-b border-white/10 pb-3 mb-2">
                    <div>
                        <span class="text-xs font-bold text-white">#${escapeHTML(h.billNo)}</span>
                        <span class="text-[8px] bg-white/10 ${typeColor[type] || 'text-white'} px-2 py-0.5 rounded-full ml-2 font-bold">${escapeHTML(type)}</span>
                        ${link ? `<span class="text-[8px] text-gray-400 font-mono">${link}</span>` : ''}
                    </div>
                    <span class="text-sm font-bold text-indigo font-mono">RM ${money(h.total)}</span>
                </div>
                <div class="flex justify-between items-center text-[10px]">
                    <div class="opacity-70 text-white min-w-0">
                        <p class="font-bold truncate">${escapeHTML(h.customer?.name || 'Walk-in')} · ${itemCount} item</p>
                        <p class="text-[8px] opacity-50">${escapeHTML(formatDateTime(h.createdAt || h.date))} · ${escapeHTML(h.paymentMethod || '-')}</p>
                    </div>
                    <div class="flex items-center gap-1 shrink-0">
                        <button onclick="window.reprintBill('${escapeHTML(h.billNo)}')" class="bg-white/10 text-white px-2 py-1 rounded-lg text-[8px] font-bold">PDF</button>
                        <button onclick="window.generateEInvoiceJSON('${escapeHTML(h.billNo)}')" class="bg-emerald-500/10 text-emerald-700 border border-emerald-500/50 px-2 py-1 rounded-lg text-[8px] font-bold">e-Invois</button>
                    </div>
                </div>
            </div>`;
        }).join('');
        if (history.length > shown.length) {
            html += `<p class="text-center text-[9px] text-gray-500 py-2">+${history.length - shown.length} rekod lagi. Guna carian.</p>`;
        }
        container.innerHTML = html;
    }
};
