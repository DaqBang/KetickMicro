// =====================================================
// KETICK4MICRO - Dokumen Jualan
// Aliran: SEBUT HARGA -> INVOIS -> RESIT
// Setiap tukaran cipta bil baru (no. bil seterusnya) dan pautkan kedua-dua rekod:
//   sumber.convertedTo = bil baru,  bil baru.sourceBillNo = sumber
// Stok & kupon HANYA ditolak bila jadi RESIT (sama seperti aliran POS).
// =====================================================
import { HistoryModule } from './history.js';
import { InventoryModule } from './inventory.js';
import { KuponModule } from './kupon.js';
import { POSModule } from './pos.js';
import { toNum, toInt, money, escapeHTML, recordDate, formatDateTime } from './utils.js';

const LABEL = { QUOTATION: 'Sebut Harga', INVOICE: 'Invois', RECEIPT: 'Resit' };
const SHORT = { QUOTATION: 'SH', INVOICE: 'INV', RECEIPT: 'RESIT' };
const NEXT = { QUOTATION: 'INVOICE', INVOICE: 'RECEIPT' };
const QUOTE_VALID_DAYS = 14; // sepadan dengan nota dalam PDF sebut harga
const MAX_SHOWN = 30;        // senarai POS ringkas; rekod penuh di tab Sejarah

const fail = (msg) => ({ success: false, msg });
const typeOf = (trx) => trx.type || 'RECEIPT';

const badge = (text, cls) =>
    `<span class="text-[8px] font-bold px-2 py-0.5 rounded-full border ${cls}">${escapeHTML(text)}</span>`;

export const DocumentsModule = {
    activeType: 'QUOTATION',

    label: (type) => LABEL[type] || type,
    nextType: (type) => NEXT[type] || null,

    isQuoteExpired(trx) {
        const d = recordDate(trx);
        return !!d && Date.now() - d.getTime() > QUOTE_VALID_DAYS * 86400000;
    },

    // Tukar dokumen ke peringkat seterusnya. opts.paymentMethod wajib untuk INVOIS -> RESIT
    convert(billNo, opts = {}) {
        const src = HistoryModule.getByBillNo(billNo);
        if (!src) return fail('Dokumen tidak dijumpai.');
        const toType = NEXT[typeOf(src)];
        if (!toType) return fail('Resit tidak boleh ditukar lagi.');
        if (src.convertedTo) return fail(`Dokumen ini sudah ditukar ke #${src.convertedTo}.`);

        const items = (src.items || []).map((it) => ({ ...it, qty: toInt(it.qty, 1) }));
        if (!items.length) return fail('Dokumen tiada item.');

        if (toType === 'RECEIPT') {
            if (!opts.paymentMethod) return fail('Sila pilih cara bayaran.');
            // Semak stok semasa (stok mungkin berubah sejak invois dikeluarkan)
            for (const line of items) {
                const p = InventoryModule.getById(line.id);
                if (!p) return fail(`Produk "${line.name}" sudah tiada dalam inventori.`);
                if (p.qty < line.qty) return fail(`Stok ${line.name} tidak mencukupi (baki ${p.qty}, perlu ${line.qty}).`);
            }
        }

        const now = new Date();
        const trx = {
            billNo: POSModule.nextBillNo,
            createdAt: now.toISOString(),
            date: now.toLocaleString('ms-MY'),
            items,
            // Harga dibekukan ikut dokumen asal (diskaun kupon dikekalkan)
            subtotal: toNum(src.subtotal ?? toNum(src.total) + toNum(src.discount)),
            discount: toNum(src.discount),
            kupon: src.kupon || null,
            total: toNum(src.total),
            customer: src.customer ? { ...src.customer } : null,
            paymentMethod: toType === 'RECEIPT' ? opts.paymentMethod : src.paymentMethod,
            type: toType,
            sourceBillNo: src.billNo
        };

        if (!HistoryModule.saveTransaction(trx)) return fail('Gagal simpan dokumen (storan penuh).');
        HistoryModule.updateTransaction(src.billNo, { convertedTo: trx.billNo, convertedAt: trx.createdAt });

        if (toType === 'RECEIPT') {
            InventoryModule.decrementStock(items);
            if (trx.kupon) KuponModule.decrementKupon(trx.kupon);
        }
        POSModule.incrementBillNo();
        return { success: true, trx };
    },

    render(containerId) {
        const container = document.getElementById(containerId);
        if (!container) return;

        const byType = { QUOTATION: [], INVOICE: [], RECEIPT: [] };
        HistoryModule.getHistory().forEach((h) => byType[typeOf(h)]?.push(h));

        Object.keys(byType).forEach((t) => {
            const active = t === this.activeType;
            const tab = document.getElementById(`doc-tab-${t}`);
            if (tab) {
                tab.classList.toggle('active-tab', active);
                tab.classList.toggle('text-gray-400', !active);
                tab.setAttribute('aria-selected', String(active));
            }
            const count = document.getElementById(`doc-count-${t}`);
            if (count) count.innerText = byType[t].length ? `(${byType[t].length})` : '';
        });

        const list = byType[this.activeType] || [];
        if (!list.length) {
            container.innerHTML = `<div class="text-center text-[10px] text-gray-500 py-6 uppercase tracking-widest border-2 border-dashed border-white/10 rounded-xl">Tiada ${escapeHTML(LABEL[this.activeType])}</div>`;
            return;
        }
        const shown = list.slice(0, MAX_SHOWN);
        container.innerHTML = shown.map((h) => this.card(h)).join('') +
            (list.length > shown.length
                ? `<p class="text-center text-[9px] text-gray-500 py-2">+${list.length - shown.length} lagi. Lihat tab Sejarah.</p>`
                : '');
    },

    card(h) {
        const type = typeOf(h);
        const next = NEXT[type];
        const bill = escapeHTML(h.billNo);
        const itemCount = (h.items || []).reduce((s, i) => s + toInt(i.qty, 1), 0);

        let status = '';
        if (h.convertedTo) status += badge(`→ ${SHORT[next]} #${h.convertedTo}`, 'text-lime border-lime/40 bg-lime/10');
        else if (type === 'QUOTATION' && this.isQuoteExpired(h)) status += badge('Tamat tempoh', 'text-orange border-orange/40 bg-orange/10');
        else if (next) status += badge('Belum ditukar', 'text-gray-400 border-white/10');
        if (h.sourceBillNo) status += badge(`dari #${h.sourceBillNo}`, 'text-fluxCyan border-fluxCyan/40 bg-fluxCyan/10');

        const convertBtn = next && !h.convertedTo
            ? `<button onclick="window.convertDocument('${bill}')" class="bg-fluxCyan hover:bg-cyan-400 text-black px-2 py-1 rounded-lg text-[8px] font-bold uppercase">→ ${LABEL[next]}</button>`
            : '';

        return `
        <div class="glass-panel p-3 rounded-xl">
            <div class="flex justify-between items-start gap-2">
                <div class="min-w-0">
                    <div class="text-xs font-bold text-white truncate">#${bill} <span class="text-[10px] font-normal text-gray-300">${escapeHTML(h.customer?.name || 'Walk-in')}</span></div>
                    <div class="text-[8px] text-gray-500 font-mono">${escapeHTML(formatDateTime(h.createdAt || h.date))} · ${itemCount} item${type === 'RECEIPT' ? ` · ${escapeHTML(h.paymentMethod || '-')}` : ''}</div>
                </div>
                <div class="text-sm font-bold font-mono text-lime shrink-0">RM ${money(h.total)}</div>
            </div>
            <div class="flex justify-between items-center mt-2 gap-2">
                <div class="flex flex-wrap gap-1">${status}</div>
                <div class="flex gap-1 shrink-0">
                    <button onclick="window.reprintBill('${bill}')" class="bg-white/10 text-white px-2 py-1 rounded-lg text-[8px] font-bold">PDF</button>
                    ${convertBtn}
                </div>
            </div>
        </div>`;
    }
};
