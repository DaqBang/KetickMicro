// =====================================================
// KETICK4MICRO - Edge Function: license
// Awam (tiada JWT). Pengguna aktifkan / segarkan lesen.
// POST { action: 'activate' | 'refresh', code, device_id }
// Balas: { ok, token, plan, expiresAt } atau { ok:false, reason, msg }
// =====================================================
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'content-type, authorization, apikey, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false }
});

const CODE_RE = /^KTK-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/;
const DEVICE_RE = /^[a-zA-Z0-9-]{16,64}$/;

const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const fail = (reason: string, msg: string, status = 200) => json({ ok: false, reason, msg }, status);

// ---------- Kunci tandatangan ----------
const ALG = { name: 'ECDSA', namedCurve: 'P-256' } as const;
let signKey: CryptoKey | null = null;

async function getSignKey(): Promise<CryptoKey> {
    if (signKey) return signKey;
    let { data } = await db.from('app_keys').select('private_jwk').eq('id', 1).maybeSingle();
    if (!data) {
        // Kali pertama: jana pasangan kunci dan simpan
        const pair = await crypto.subtle.generateKey(ALG, true, ['sign', 'verify']) as CryptoKeyPair;
        const private_jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
        const public_jwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
        await db.from('app_keys').upsert({ id: 1, private_jwk, public_jwk }, { onConflict: 'id', ignoreDuplicates: true });
        ({ data } = await db.from('app_keys').select('private_jwk').eq('id', 1).single());
    }
    signKey = await crypto.subtle.importKey('jwk', data!.private_jwk, ALG, false, ['sign']);
    return signKey;
}

const b64url = (bytes: Uint8Array) =>
    btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function makeToken(lic: { code: string; plan: string; device_id: string; expires_at: string }) {
    const payload = {
        c: lic.code,
        p: lic.plan,
        d: lic.device_id,
        e: new Date(lic.expires_at).getTime(),
        i: Date.now()
    };
    const body = b64url(new TextEncoder().encode(JSON.stringify(payload)));
    const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, await getSignKey(), new TextEncoder().encode(body));
    return `${body}.${b64url(new Uint8Array(sig))}`;
}

// ---------- Handler ----------
Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
    if (req.method !== 'POST') return fail('METHOD', 'Kaedah tidak dibenarkan.', 405);

    let input: { action?: string; code?: string; device_id?: string };
    try { input = await req.json(); } catch { return fail('BAD_REQUEST', 'Permintaan tidak sah.', 400); }

    const action = input.action;
    const code = String(input.code || '').trim().toUpperCase();
    const device = String(input.device_id || '').trim();

    if (action !== 'activate' && action !== 'refresh') return fail('BAD_REQUEST', 'Tindakan tidak sah.', 400);
    if (!CODE_RE.test(code)) return fail('INVALID', 'Format kod tidak sah. Contoh: KTK-ABCD-EFGH-JKLM');
    if (!DEVICE_RE.test(device)) return fail('BAD_REQUEST', 'ID peranti tidak sah.', 400);

    const { data: lic, error } = await db.from('licenses').select('*').eq('code', code).maybeSingle();
    if (error) return fail('SERVER', 'Ralat pelayan. Cuba lagi sebentar.', 500);
    if (!lic) return fail('INVALID', 'Kod aktivasi tidak dijumpai.');
    if (lic.status === 'REVOKED') return fail('REVOKED', 'Lesen ini telah dibatalkan. Sila hubungi admin.');

    let row = lic;

    if (lic.status === 'NEW') {
        if (action === 'refresh') return fail('INVALID', 'Lesen belum diaktifkan.');
        const now = new Date();
        const expires = new Date(now.getTime() + lic.duration_days * 86400000);
        // Syarat status='NEW' elak dua peranti aktifkan serentak
        const { data: upd } = await db.from('licenses')
            .update({ status: 'ACTIVE', device_id: device, activated_at: now.toISOString(), expires_at: expires.toISOString(), last_seen_at: now.toISOString() })
            .eq('code', code).eq('status', 'NEW')
            .select('*').maybeSingle();
        if (!upd) return fail('USED', 'Kod ini baru sahaja digunakan pada peranti lain.');
        row = upd;
    } else {
        // ACTIVE
        if (row.device_id && row.device_id !== device) {
            return fail('DEVICE', 'Kod ini sudah digunakan pada peranti lain. Hubungi admin untuk reset.');
        }
        if (new Date(row.expires_at).getTime() < Date.now()) {
            return fail('EXPIRED', 'Lesen telah tamat tempoh. Sila perbaharui langganan.');
        }
        // Selepas admin reset (device_id kosong): ikat semula pada peranti ini, tamat tempoh kekal
        const patch: Record<string, string> = { last_seen_at: new Date().toISOString() };
        if (!row.device_id) {
            if (action === 'refresh') return fail('DEVICE', 'Lesen telah di-reset. Sila masukkan kod semula.');
            patch.device_id = device;
        }
        const q = db.from('licenses').update(patch).eq('code', code);
        const { data: upd } = await (row.device_id ? q : q.is('device_id', null)).select('*').maybeSingle();
        if (!upd) return fail('USED', 'Kod ini baru sahaja digunakan pada peranti lain.');
        row = upd;
    }

    const token = await makeToken(row);
    return json({ ok: true, token, plan: row.plan, expiresAt: new Date(row.expires_at).getTime() });
});
