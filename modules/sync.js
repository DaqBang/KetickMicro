// NOTA: Masih SIMULASI. Tiada server sebenar lagi.
// Bila backend siap, ganti bahagian setTimeout dengan fetch() ke API.
import { Storage } from './utils.js';
import { BIZ_KEY } from './settings.js';

export const SyncModule = {
    isSyncing: false,

    collect() {
        return {
            products: Storage.get('ketick_products', []),
            bizInfo: Storage.get(BIZ_KEY, {}),      // BUG LAMA: baca 'ketick_biz' (kunci salah)
            customers: Storage.get('ketick_crm', []),
            history: Storage.get('ketick_history', []),
            expenses: Storage.get('ketick_expenses', []),
            debts: Storage.get('ketick_555', []),
            lastBill: Storage.getRaw('ketick_bill_no') || '1001',
            timestamp: new Date().toISOString()
        };
    },

    async uploadData() {
        if (SyncModule.isSyncing) return false;
        if (!navigator.onLine) {
            SyncModule.updateUI('Offline - data disimpan di telefon');
            return false;
        }
        SyncModule.isSyncing = true;
        SyncModule.updateUI('Syncing...');

        const payload = SyncModule.collect();
        console.log('[SYNC] (simulasi) saiz data:', JSON.stringify(payload).length, 'bait');

        await new Promise((r) => setTimeout(r, 1200));
        SyncModule.isSyncing = false;
        const now = new Date().toLocaleTimeString('ms-MY', { hour: '2-digit', minute: '2-digit' });
        SyncModule.updateUI(`Disimpan ${now}`);
        return true;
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
    },

    importBackup(file) {
        return new Promise((resolve) => {
            const reader = new FileReader();
            reader.onerror = () => resolve({ success: false, msg: 'Gagal membaca fail.' });
            reader.onload = () => {
                try {
                    const d = JSON.parse(reader.result);
                    if (!d || typeof d !== 'object' || !Array.isArray(d.products)) throw new Error('format');
                    Storage.set('ketick_products', d.products);
                    if (d.bizInfo) Storage.set(BIZ_KEY, d.bizInfo);
                    if (Array.isArray(d.customers)) Storage.set('ketick_crm', d.customers);
                    if (Array.isArray(d.history)) Storage.set('ketick_history', d.history);
                    if (Array.isArray(d.expenses)) Storage.set('ketick_expenses', d.expenses);
                    if (Array.isArray(d.debts)) Storage.set('ketick_555', d.debts);
                    if (d.lastBill) Storage.setRaw('ketick_bill_no', d.lastBill);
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
