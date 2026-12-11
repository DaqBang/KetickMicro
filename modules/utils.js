// =====================================================
// KETICK4MICRO - Utiliti Kongsi (Storage, Nombor, Tarikh, Keselamatan)
// =====================================================

// --- STORAGE SELAMAT (tak crash bila data rosak / storan penuh) ---
export const Storage = {
    // Dipanggil selepas setiap tulisan berjaya (digunakan oleh SyncModule untuk auto-backup)
    onChange: null,
    _changed(key) {
        try { Storage.onChange?.(key); } catch (e) { /* abaikan */ }
    },
    get(key, fallback = null) {
        try {
            const raw = localStorage.getItem(key);
            if (raw === null) return fallback;
            const val = JSON.parse(raw);
            return val === null ? fallback : val;
        } catch (e) {
            console.warn(`[KETICK] Data '${key}' rosak, guna nilai asal.`, e);
            return fallback;
        }
    },
    set(key, value) {
        try {
            localStorage.setItem(key, JSON.stringify(value));
            Storage._changed(key);
            return true;
        } catch (e) {
            console.error(`[KETICK] Gagal simpan '${key}':`, e);
            window.KetickModal?.toast('Storan telefon penuh! Padam gambar/rekod lama.', 'error');
            return false;
        }
    },
    getRaw(key) {
        try { return localStorage.getItem(key); } catch (e) { return null; }
    },
    setRaw(key, value) {
        try { localStorage.setItem(key, String(value)); Storage._changed(key); return true; } catch (e) { return false; }
    },
    remove(key) {
        try { localStorage.removeItem(key); } catch (e) { /* abaikan */ }
    }
};

// --- NOMBOR & WANG ---
export const toNum = (v, fallback = 0) => {
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : fallback;
};
export const toInt = (v, fallback = 0) => {
    const n = parseInt(v, 10);
    return Number.isFinite(n) ? n : fallback;
};
// Elak ralat terapung (0.1 + 0.2 = 0.30000000000000004)
export const round2 = (n) => Math.round((toNum(n) + Number.EPSILON) * 100) / 100;
export const money = (n) => round2(n).toFixed(2);

// --- ID UNIK (Date.now() sahaja boleh bertindih bila import banyak dalam 1ms) ---
let _lastId = 0;
export function uid() {
    let id = Date.now() * 1000;
    if (id <= _lastId) id = _lastId + 1;
    _lastId = id;
    return id;
}

// --- KESELAMATAN: Elak XSS bila papar data pengguna dalam innerHTML ---
export function escapeHTML(str) {
    return String(str ?? '').replace(/[&<>"']/g, (c) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
}

// Hanya benarkan gambar data:image atau https (elak javascript: dll)
export function safeImg(src) {
    const s = String(src || '');
    if (s.startsWith('data:image/') || s.startsWith('https://') || s.startsWith('./') || s.startsWith('icon-')) return s;
    return PLACEHOLDER_IMG;
}

// Placeholder offline (via.placeholder.com dah ditutup)
export const PLACEHOLDER_IMG = 'data:image/svg+xml;utf8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100">' +
    '<rect width="100" height="100" fill="#E8EEF7"/>' +
    '<path d="M30 65l12-15 9 11 7-8 12 12z" fill="#2563EB" opacity=".45"/>' +
    '<circle cx="38" cy="38" r="6" fill="#0D9488" opacity=".55"/></svg>'
);

// --- TARIKH ---
// Rekod baru simpan ISO. Rekod lama simpan toLocaleString() (cth "30/11/2026, 12:28:00 AM")
// yang gagal dibaca oleh new Date() -> fungsi ini baca kedua-dua format.
export function parseDate(v) {
    if (!v) return null;
    if (v instanceof Date) return isNaN(v) ? null : v;
    const s = String(v);
    // ISO / format standard dulu
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
        const d = new Date(s);
        return isNaN(d) ? null : d;
    }
    // Format tempatan d/m/y (Malaysia)
    const m = s.match(/(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})(?:[,\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp][Mm])?)?/);
    if (m) {
        let [, dd, mm, yyyy, hh = 0, mi = 0, ss = 0, ap] = m;
        hh = parseInt(hh, 10);
        if (ap) {
            ap = ap.toLowerCase();
            if (ap === 'pm' && hh < 12) hh += 12;
            if (ap === 'am' && hh === 12) hh = 0;
        }
        let day = parseInt(dd, 10), month = parseInt(mm, 10);
        // Jika "bulan" > 12, ia sebenarnya format m/d/y (en-US)
        if (month > 12 && day <= 12) [day, month] = [month, day];
        const d = new Date(parseInt(yyyy, 10), month - 1, day, hh, parseInt(mi, 10), parseInt(ss, 10));
        return isNaN(d) ? null : d;
    }
    const d = new Date(s);
    return isNaN(d) ? null : d;
}

// Ambil tarikh dari rekod (createdAt baru, atau date lama)
export const recordDate = (rec) => parseDate(rec?.createdAt) || parseDate(rec?.date);

export function formatDateTime(v) {
    const d = parseDate(v);
    if (!d) return String(v || '-');
    return d.toLocaleString('ms-MY', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export const monthKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

// --- TELEFON MALAYSIA ---
export function formatMyPhone(phone) {
    if (!phone) return '';
    let p = String(phone).replace(/\D/g, '');
    if (p.startsWith('0')) p = '6' + p;          // 012... -> 6012...
    else if (p.startsWith('1') && p.length >= 9) p = '60' + p; // 12... -> 6012...
    return p;
}
export const isValidMyPhone = (p) => /^60\d{8,10}$/.test(formatMyPhone(p));

// --- CSV ---
export function csvCell(v) {
    let s = String(v ?? '');
    // Elak CSV/Excel formula injection
    if (/^[=+\-@]/.test(s)) s = "'" + s;
    return `"${s.replace(/"/g, '""')}"`;
}

// --- MUAT TURUN FAIL ---
export function downloadBlob(content, filename, mime) {
    const blob = content instanceof Blob ? content : new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}
