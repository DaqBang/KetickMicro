// =====================================================
// KETICK4MICRO - Sync & Backup
// -----------------------------------------------------
// - Pakej berbayar: auto-backup ke awan (Supabase Edge Function "backup")
//   beberapa saat selepas data berubah. Terikat pada kod lesen.
// - Semua pakej: backup manual ke fail JSON (Export / Pulihkan).
// =====================================================
import { Storage } from './utils.js';
import { BIZ_KEY } from './settings.js';
import { PlanManager } from './plan-manager.js';

const API_URL = 'https://ycymwqsoijrvtarpskce.supabase.co/functions/v1/backup';
const CLOUD_AT_KEY = 'ketick_cloud_at';
const DEBOUNCE_MS = 5000;

// Kunci data yang dibackup -> nama medan dalam fail backup
const DATA_KEYS = {
    ketick_products: 'products',
    [BIZ_KEY]: 'bizInfo',
    ketick_crm: 'customers',
    ketick_history: 'history',
    ketick_expenses: 'expenses',
    ketick_555: 'debts',
    ketick_kupon: 'kupons',
    ketick_jail: 'waJail'
};
const BILL_KEY = 'ketick_bill_no';

let timer = null;
let pending = false;
let applying = false;

const timeStr = (d) => new Date(d).toLocaleTimeString('ms-MY', { hour: '2-digit', minute: '2-digit' });

async function callServer(body) {
    const res = await fetch(API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
    });
    return res.json();
}

export const SyncModule = {
    isSyncing: false,

    // Mula dengar perubahan data (dipanggil sekali dari app.js)
    init() {
        Storage.onChange = (key) => {
            if (applying) return;
            if (key in DATA_KEYS || key === BILL_KEY) SyncModule.schedule();
        };
        window.addEventListener('online', () => { if (pending) SyncModule.schedule(1000); });
        SyncModule.showLastBackup();
    },

    collect() {
        const out = {};
        for (const [key, field] of Object.entries(DATA_KEYS)) {
            out[field] = Storage.get(key, field === 'bizInfo' ? {} : []);
        }
        out.lastBill = Storage.getRaw(BILL_KEY) || '1001';
        out.timestamp = new Date().toISOString();
        return out;
    },

    // Tulis data backup ke telefon (dari fail atau awan)
    applyData(d) {
        if (!d || typeof d !== 'object' || !Array.isArray(d.products)) return false;
        applying = true;
        try {
            for (const [key, field] of Object.entries(DATA_KEYS)) {
                const v = d[field];
                if (field === 'bizInfo' ? v && typeof v === 'object' : Array.isArray(v)) Storage.set(key, v);
            }
            if (d.lastBill) Storage.setRaw(BILL_KEY, d.lastBill);
        } finally {
            applying = false;
        }
        return true;
    },

    hasCloud: () => !!PlanManager.getToken(),

    // Jadualkan backup awan (debounce supaya banyak perubahan = satu upload)
    schedule(ms = DEBOUNCE_MS) {
        if (!SyncModule.hasCloud()) return;
        pending = true;
        clearTimeout(timer);
        timer = setTimeout(() => SyncModule.uploadNow(), ms);
    },

    // Serasi dengan panggilan lama dalam app.js
    uploadData() {
        SyncModule.schedule(1500);
        return true;
    },

    async uploadNow() {
        if (!SyncModule.hasCloud()) return false;
        if (SyncModule.isSyncing) { SyncModule.schedule(); return false; }
        if (!navigator.onLine) {
            SyncModule.updateUI('Offline - backup bila online');
            return false;
        }
        SyncModule.isSyncing = true;
        pending = false;
        SyncModule.updateUI('Backup awan...');
        try {
            const r = await callServer({ action: 'save', token: PlanManager.getToken(), data: SyncModule.collect() });
            if (!r?.ok) {
                SyncModule.updateUI('Backup gagal');
                if (r?.reason === 'TOO_LARGE') window.KetickModal?.toast(r.msg, 'error');
                return false;
            }
            Storage.setRaw(CLOUD_AT_KEY, r.updatedAt);
            SyncModule.updateUI(`Backup awan ${timeStr(r.updatedAt)}`);
            return true;
        } catch (e) {
            pending = true;
            SyncModule.updateUI('Backup gagal - cuba semula');
            return false;
        } finally {
            SyncModule.isSyncing = false;
        }
    },

    // Maklumat backup awan: { exists, updatedAt, size }
    async cloudInfo() {
        if (!SyncModule.hasCloud() || !navigator.onLine) return { exists: false };
        try {
            const r = await callServer({ action: 'info', token: PlanManager.getToken() });
            return r?.ok ? r : { exists: false };
        } catch (e) {
            return { exists: false };
        }
    },

    async restoreFromCloud() {
        if (!SyncModule.hasCloud()) return { success: false, msg: 'Backup awan hanya untuk pakej berbayar.' };
        if (!navigator.onLine) return { success: false, msg: 'Perlu internet untuk pulihkan backup awan.' };
        try {
            const r = await callServer({ action: 'load', token: PlanManager.getToken() });
            if (!r?.ok) return { success: false, msg: r?.msg || 'Gagal ambil backup.' };
            if (!SyncModule.applyData(r.data)) return { success: false, msg: 'Data backup rosak.' };
            Storage.setRaw(CLOUD_AT_KEY, r.updatedAt);
            return { success: true, updatedAt: r.updatedAt };
        } catch (e) {
            return { success: false, msg: 'Gagal hubungi server. Cuba lagi.' };
        }
    },

    // Ada data penting dalam telefon ini?
    hasLocalData() {
        const d = SyncModule.collect();
        return d.products.length + d.customers.length + d.history.length + d.expenses.length + d.debts.length > 0;
    },

    showLastBackup() {
        const at = Storage.getRaw(CLOUD_AT_KEY);
        if (SyncModule.hasCloud() && at) SyncModule.updateUI(`Backup awan ${timeStr(at)}`);
    },

    // Backup manual ke fail JSON (selamat sebelum tukar telefon / clear cache)
    exportBackup() {
        const blob = new Blob([JSON.stringify(SyncModule.collect(), null, 2)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `ketick-backup-${new Date().toISOString().slice(0, 10)}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    },

    importBackup(file) {
        return new Promise((resolve) => {
            const reader = new FileReader();
            reader.onerror = () => resolve({ success: false, msg: 'Gagal membaca fail.' });
            reader.onload = () => {
                try {
                    if (!SyncModule.applyData(JSON.parse(reader.result))) throw new Error('format');
                    SyncModule.schedule(1000); // naikkan ke awan juga
                    resolve({ success: true });
                } catch (e) {
                    resolve({ success: false, msg: 'Fail backup tidak sah.' });
                }
            };
            reader.readAsText(file);
        });
    },

    updateUI(status) {
        const el = document.getElementById('sync-status');
        if (!el) return;
        el.innerText = status;
        el.classList.toggle('animate-pulse', SyncModule.isSyncing);
        el.classList.toggle('text-yellow-500', SyncModule.isSyncing);
    }
};
