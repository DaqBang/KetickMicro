// =====================================================
// KETICK4MICRO - Pengurus Pelan (Sistem Aktivasi v2)
// -----------------------------------------------------
// Pelan berbayar hanya dibuka oleh TOKEN yang ditandatangani server
// (Supabase Edge Function "license", ECDSA P-256).
//  - Token terikat pada ID peranti ini + tarikh tamat.
//  - Disemak secara offline dengan kunci awam di bawah.
//  - Disegarkan dengan server setiap 24 jam bila online
//    (lesen dibatalkan / di-reset oleh admin akan tertutup).
// Tukar localStorage 'ketick_plan' TIDAK lagi membuka pelan.
// =====================================================
import { Storage } from './utils.js';

const API_URL = 'https://ycymwqsoijrvtarpskce.supabase.co/functions/v1/license';

// Kunci AWAM sahaja (selamat didedahkan). Kunci peribadi kekal di server.
const PUBLIC_JWK = {
    kty: 'EC',
    crv: 'P-256',
    x: 'ZwqoTKzE2m4A3b1a8a2UGgrYJDzBbzHMqK2Xe6YBjUQ',
    y: '2cWaqIkByWydh8bnK_C09sOUA_qM_eymJYeLnJ6WCMU'
};

const TOKEN_KEY = 'ketick_license';
const DEVICE_KEY = 'ketick_device_id';
const CHECKED_KEY = 'ketick_license_checked';
const DEV_PLAN_KEY = 'ketick_plan'; // override pelan untuk pembangun (localhost sahaja)
const LEGACY_KEYS = ['ketick_sys_cfg', 'ketick_mock_user']; // sisa sistem lesen & mock auth lama
const REFRESH_EVERY = 24 * 60 * 60 * 1000;
const CLOCK_SLACK = 24 * 60 * 60 * 1000; // toleransi jam telefon tak tepat

export const VALID_PLANS = ['BASIC', 'PRO', 'PREMIUM', 'LEGEND'];

const isDevHost = () => ['localhost', '127.0.0.1', ''].includes(location.hostname);

let state = { plan: 'BASIC', expiresAt: null, code: null, source: 'none' };
let pubKeyPromise = null;

// ---------- Bantuan ----------
function b64urlToBytes(s) {
    const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4);
    return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

function getPublicKey() {
    if (!pubKeyPromise) {
        pubKeyPromise = crypto.subtle.importKey('jwk', PUBLIC_JWK, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    }
    return pubKeyPromise;
}

function emit(detail = {}) {
    window.dispatchEvent(new CustomEvent('ketick:plan-changed', { detail }));
}

// Semak token: tandatangan sah + peranti sama + belum tamat. Pulang payload atau null.
async function verifyToken(token) {
    try {
        if (!token || !crypto?.subtle) return null;
        const [body, sig] = String(token).split('.');
        if (!body || !sig) return null;
        const ok = await crypto.subtle.verify(
            { name: 'ECDSA', hash: 'SHA-256' },
            await getPublicKey(),
            b64urlToBytes(sig),
            new TextEncoder().encode(body)
        );
        if (!ok) return null;
        const p = JSON.parse(new TextDecoder().decode(b64urlToBytes(body)));
        const now = Date.now();
        if (p.d !== PlanManager.getDeviceId()) return null;
        if (!VALID_PLANS.includes(p.p) || p.p === 'BASIC') return null;
        if (!(p.e > now)) return null;
        if (now < p.i - CLOCK_SLACK) return null; // jam telefon diundur
        return p;
    } catch (e) {
        console.warn('[PLAN] Token tidak sah:', e);
        return null;
    }
}

function setState(p) {
    state = p
        ? { plan: p.p, expiresAt: p.e, code: p.c, source: 'server' }
        : { plan: 'BASIC', expiresAt: null, code: null, source: 'none' };
}

async function callServer(action, code) {
    const res = await fetch(API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, code, device_id: PlanManager.getDeviceId() })
    });
    return res.json();
}

// ---------- API awam ----------
export const PlanManager = {
    // Dipanggil sekali semasa app mula. Pelan sebenar dimuat secara async,
    // kemudian event 'ketick:plan-changed' (silent) dihantar.
    init() {
        LEGACY_KEYS.forEach((k) => Storage.remove(k));
        if (!isDevHost()) Storage.remove(DEV_PLAN_KEY);
        this.ready = this._load();
        window.addEventListener('online', () => this.refresh());
        return this.ready;
    },

    async _load() {
        const p = await verifyToken(Storage.getRaw(TOKEN_KEY));
        setState(p);
        if (p) emit({ silent: true });
        await this.refresh();
    },

    getDeviceId() {
        let id = Storage.getRaw(DEVICE_KEY);
        if (!id) {
            id = crypto.randomUUID ? crypto.randomUUID()
                : Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
            Storage.setRaw(DEVICE_KEY, id);
        }
        return id;
    },

    getPlan() {
        if (isDevHost()) {
            const dev = String(Storage.getRaw(DEV_PLAN_KEY) || '').toUpperCase();
            if (VALID_PLANS.includes(dev)) return dev;
        }
        return state.plan;
    },

    // Status seragam untuk UI
    getStatus() {
        const plan = this.getPlan();
        const dev = plan !== state.plan;
        return {
            plan,
            source: dev ? 'dev' : state.source,
            expiresAt: dev ? null : state.expiresAt,
            code: dev ? null : state.code
        };
    },

    // Token lesen sah (untuk backup awan). null jika pelan percuma.
    getToken() {
        return state.source === 'server' ? Storage.getRaw(TOKEN_KEY) : null;
    },

    // Override pelan untuk Dev Panel. Hanya berkesan di localhost.
    setPlan(planName) {
        if (!isDevHost()) return false;
        const p = String(planName || '').toUpperCase();
        if (!VALID_PLANS.includes(p)) return false;
        return Storage.setRaw(DEV_PLAN_KEY, p);
    },

    // Aktifkan kod dari admin (contoh: KTK-ABCD-EFGH-JKLM)
    async activate(code) {
        const clean = String(code || '').trim().toUpperCase().replace(/\s+/g, '');
        if (!/^KTK-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(clean)) {
            return { success: false, msg: 'Format kod tidak sah. Contoh: KTK-ABCD-EFGH-JKLM' };
        }
        if (!navigator.onLine) return { success: false, msg: 'Perlu internet untuk aktifkan kod.' };

        let r;
        try { r = await callServer('activate', clean); }
        catch (e) { return { success: false, msg: 'Gagal hubungi server. Cuba lagi.' }; }
        if (!r?.ok) return { success: false, msg: r?.msg || 'Pengaktifan gagal.' };

        const p = await verifyToken(r.token);
        if (!p) return { success: false, msg: 'Token dari server tidak sah. Semak tarikh & masa telefon.' };

        Storage.setRaw(TOKEN_KEY, r.token);
        Storage.setRaw(CHECKED_KEY, String(Date.now()));
        setState(p);
        emit();
        return { success: true, plan: p.p, expiresAt: p.e };
    },

    // Segarkan dengan server (maks sekali sehari, atau paksa)
    async refresh(force = false) {
        if (!state.code || !navigator.onLine) return;
        const last = parseInt(Storage.getRaw(CHECKED_KEY) || '0', 10);
        if (!force && Date.now() - last < REFRESH_EVERY) return;

        let r;
        try { r = await callServer('refresh', state.code); }
        catch (e) { return; } // tiada rangkaian: kekal guna token sedia ada

        if (r?.ok) {
            const p = await verifyToken(r.token);
            if (p) {
                Storage.setRaw(TOKEN_KEY, r.token);
                Storage.setRaw(CHECKED_KEY, String(Date.now()));
                const changed = p.p !== state.plan || p.e !== state.expiresAt;
                setState(p);
                if (changed) emit({ silent: true });
            }
        } else if (['REVOKED', 'EXPIRED', 'DEVICE', 'INVALID'].includes(r?.reason)) {
            this.deactivate(r.msg);
        }
    },

    // Buang lesen dari peranti ini
    deactivate(msg) {
        Storage.remove(TOKEN_KEY);
        Storage.remove(CHECKED_KEY);
        setState(null);
        emit(msg ? { msg } : {});
    }
};
