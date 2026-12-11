// =====================================================
// KETICK4MICRO - WA Blast "Mod Barisan"
// -----------------------------------------------------
// Hantar mesej satu-satu melalui wa.me (setiap hantar = klik pengguna).
// Tiada automasi tersembunyi, tiada gateway tak rasmi.
// Kurangkan risiko nombor peniaga diban dengan:
//  - hanya hantar kepada pelanggan yang pernah beli ATAU setuju terima promosi
//  - senarai STOP (jail) dihormati, boleh ditanda terus dari barisan
//  - had harian
//  - mesej peribadi ([NAMA], [KEDAI], [KUPON])
// =====================================================
import { Storage, recordDate, toNum } from './utils.js';
import { CRMModule } from './crm.js';
import { HistoryModule, isSale } from './history.js';
import { Buku555Module } from './buku555.js';

const JAIL_KEY = 'ketick_jail';
const QUEUE_KEY = 'ketick_blast_queue';
const DAILY_KEY = 'ketick_blast_daily';
const CAP_KEY = 'ketick_blast_cap';

export const DEFAULT_CAP = 50;
export const MIN_CAP = 10;
export const MAX_CAP = 200;
const DAY_MS = 86400000;

export const SEGMENTS = {
    all: 'Semua pelanggan layak',
    buyers: 'Pernah beli',
    optin: 'Setuju terima promosi',
    vip: 'VIP (20% belanja tertinggi)',
    dormant: 'Lama tak datang (30+ hari)',
    new: 'Pelanggan baru (30 hari)',
    debt: 'Ada hutang'
};

const todayStr = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

// Statistik pembelian setiap no. telefon dari sejarah resit
function purchaseStats() {
    const stats = new Map();
    HistoryModule.getHistory().filter(isSale).forEach((t) => {
        const phone = t.customer?.phone;
        if (!phone) return;
        const d = recordDate(t);
        const s = stats.get(phone) || { spend: 0, visits: 0, last: 0 };
        s.spend += toNum(t.total);
        s.visits += 1;
        if (d && d.getTime() > s.last) s.last = d.getTime();
        stats.set(phone, s);
    });
    return stats;
}

export function buildMessage(template, { name, kedai, kupon }) {
    // split/join = ganti SEMUA kemunculan
    const body = String(template)
        .split('[NAMA]').join(name || '')
        .split('[KEDAI]').join(kedai || '')
        .split('[KUPON]').join(kupon || '');
    return `${body}\n\nBalas STOP untuk berhenti terima mesej.`;
}

export const WABlastModule = {
    previewText: (template, vars) => buildMessage(template, vars),

    // ---------- STOP / jail (ikut no. telefon) ----------
    getJail: () => Storage.get(JAIL_KEY, []),
    isJailed: (phone) => WABlastModule.getJail().includes(phone),
    toggleJail(phone) {
        const jail = WABlastModule.getJail();
        const idx = jail.indexOf(phone);
        if (idx > -1) jail.splice(idx, 1);
        else jail.push(phone);
        Storage.set(JAIL_KEY, jail);
        return idx === -1; // true = kini dalam jail
    },
    addToJail(phone) {
        if (!WABlastModule.isJailed(phone)) WABlastModule.toggleJail(phone);
    },

    // ---------- Had harian ----------
    getCap: () => Math.min(MAX_CAP, Math.max(MIN_CAP, parseInt(Storage.get(CAP_KEY, DEFAULT_CAP), 10) || DEFAULT_CAP)),
    setCap(n) {
        const v = Math.min(MAX_CAP, Math.max(MIN_CAP, parseInt(n, 10) || DEFAULT_CAP));
        Storage.set(CAP_KEY, v);
        return v;
    },
    sentToday() {
        const d = Storage.get(DAILY_KEY, null);
        return d && d.date === todayStr() ? d.count : 0;
    },
    remainingToday: () => Math.max(0, WABlastModule.getCap() - WABlastModule.sentToday()),
    _countSent() {
        Storage.set(DAILY_KEY, { date: todayStr(), count: WABlastModule.sentToday() + 1 });
    },

    // ---------- Sasaran ----------
    // Layak = bukan STOP, no. sah, DAN (pernah beli ATAU setuju terima promosi)
    getTargets(segment = 'all') {
        const jail = new Set(WABlastModule.getJail());
        const stats = purchaseStats();
        const now = Date.now();
        const debtPhones = new Set(Buku555Module.getDebts().filter((d) => toNum(d.amount) > 0).map((d) => d.phone));

        const eligible = CRMModule.getCustomers().filter((c) =>
            c.phone && !jail.has(c.phone) && (c.optIn === true || stats.has(c.phone)));

        let vipMin = Infinity;
        if (segment === 'vip') {
            const spends = eligible.map((c) => stats.get(c.phone)?.spend || 0).filter((x) => x > 0).sort((a, b) => b - a);
            if (spends.length) vipMin = spends[Math.max(0, Math.ceil(spends.length * 0.2) - 1)];
        }

        const pick = {
            all: () => true,
            buyers: (c) => stats.has(c.phone),
            optin: (c) => c.optIn === true,
            vip: (c) => (stats.get(c.phone)?.spend || 0) >= vipMin,
            dormant: (c) => stats.has(c.phone) && now - stats.get(c.phone).last > 30 * DAY_MS,
            new: (c) => now - new Date(c.createdAt).getTime() <= 30 * DAY_MS,
            debt: (c) => debtPhones.has(c.phone)
        }[segment] || (() => true);

        return eligible.filter(pick);
    },

    // Untuk paparan: berapa pelanggan tidak layak & kenapa
    targetSummary(segment = 'all') {
        const all = CRMModule.getCustomers();
        const jail = new Set(WABlastModule.getJail());
        return {
            total: all.length,
            stopped: all.filter((c) => jail.has(c.phone)).length,
            targets: WABlastModule.getTargets(segment).length
        };
    },

    // ---------- Barisan ----------
    getQueue: () => Storage.get(QUEUE_KEY, null),
    clearQueue: () => Storage.set(QUEUE_KEY, null),

    createQueue({ message, segment, kupon, kedai }) {
        const items = WABlastModule.getTargets(segment).map((c) => ({ id: c.id, name: c.name, phone: c.phone }));
        if (!items.length) return null;
        const q = { message, segment, kupon: kupon || '', kedai: kedai || '', items, pos: 0, sent: 0, skipped: 0, createdAt: new Date().toISOString() };
        Storage.set(QUEUE_KEY, q);
        return q;
    },

    // Pelanggan semasa (langkau automatik yang telah ditanda STOP)
    current() {
        const q = WABlastModule.getQueue();
        if (!q) return null;
        const jail = new Set(WABlastModule.getJail());
        const start = q.pos;
        while (q.pos < q.items.length && jail.has(q.items[q.pos].phone)) { q.pos++; q.skipped++; }
        if (q.pos !== start) Storage.set(QUEUE_KEY, q);
        if (q.pos >= q.items.length) return { q, item: null };
        const item = q.items[q.pos];
        const text = buildMessage(q.message, { name: item.name, kedai: q.kedai, kupon: q.kupon });
        return { q, item, text, link: `https://wa.me/${item.phone}?text=${encodeURIComponent(text)}` };
    },

    // Tanda dihantar & maju. Pulangkan pautan untuk dibuka, atau { blocked } jika had harian penuh.
    send() {
        const cur = WABlastModule.current();
        if (!cur?.item) return { done: true };
        if (WABlastModule.remainingToday() <= 0) return { blocked: true };
        cur.q.pos++;
        cur.q.sent++;
        Storage.set(QUEUE_KEY, cur.q);
        WABlastModule._countSent();
        return { link: cur.link };
    },

    skip() {
        const q = WABlastModule.getQueue();
        if (!q || q.pos >= q.items.length) return;
        q.pos++;
        q.skipped++;
        Storage.set(QUEUE_KEY, q);
    },

    stopCurrent() {
        const cur = WABlastModule.current();
        if (!cur?.item) return;
        WABlastModule.addToJail(cur.item.phone);
        WABlastModule.skip();
    }
};
