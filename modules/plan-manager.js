// =====================================================
// KETICK4MICRO - Pengurus Pelan (Ganti license.js)
// -----------------------------------------------------
// Sistem activation key lama TELAH DIBUANG.
// Fail ini satu-satunya "pintu" untuk tentukan pelan pengguna.
// Bila sistem aktivasi baru siap, ubah getStatus()/activate() sahaja —
// app.js dan modul lain tak perlu disentuh.
// =====================================================
import { Storage } from './utils.js';

const PLAN_KEY = 'ketick_plan';
const LEGACY_KEYS = ['ketick_sys_cfg', 'ketick_mock_user']; // sisa sistem lesen & mock auth lama
export const VALID_PLANS = ['BASIC', 'PRO', 'PREMIUM', 'LEGEND'];

export const PlanManager = {
    init() {
        // Bersihkan kunci lesen lama dari telefon pengguna
        LEGACY_KEYS.forEach((k) => Storage.remove(k));
    },

    getPlan() {
        const p = String(Storage.getRaw(PLAN_KEY) || 'BASIC').toUpperCase();
        return VALID_PLANS.includes(p) ? p : 'BASIC';
    },

    // Status seragam untuk UI. Sistem aktivasi baru nanti boleh isi expiresAt/source.
    getStatus() {
        return {
            plan: this.getPlan(),
            source: 'local',   // nanti: 'server' / 'voucher' / dsb.
            expiresAt: null    // nanti: timestamp tamat langganan
        };
    },

    // TEMPAT SAMBUNG SISTEM AKTIVASI BARU
    // Sekarang hanya dipanggil oleh Dev Panel.
    setPlan(planName) {
        const p = String(planName || '').toUpperCase();
        if (!VALID_PLANS.includes(p)) return false;
        return Storage.setRaw(PLAN_KEY, p);
    },

    // Placeholder supaya UI tak pecah. Ganti dengan logik baru nanti.
    async activate(/* code */) {
        return { success: false, msg: 'Sistem pengaktifan baru sedang dibina. Sila hubungi admin.' };
    }
};
