// =====================================================
// KETICK4MICRO - Edge Function: backup
// Backup awan untuk pelan berbayar. Pengesahan guna token lesen
// (ditandatangani oleh function "license").
// POST { action: 'save', token, data }  -> simpan backup
// POST { action: 'load', token }        -> ambil backup
// POST { action: 'info', token }        -> tarikh & saiz backup sahaja
// =====================================================
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'content-type, authorization, apikey, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

const MAX_BYTES = 8 * 1024 * 1024; // 8 MB setiap backup

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false }
});

const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const fail = (reason: string, msg: string, status = 200) => json({ ok: false, reason, msg }, status);

const ALG = { name: 'ECDSA', namedCurve: 'P-256' } as const;
let verifyKey: CryptoKey | null = null;

async function getVerifyKey(): Promise<CryptoKey> {
    if (verifyKey) return verifyKey;
    const { data, error } = await db.from('app_keys').select('public_jwk').eq('id', 1).single();
    if (error || !data) throw new Error('Kunci tiada');
    verifyKey = await crypto.subtle.importKey('jwk', data.public_jwk, ALG, false, ['verify']);
    return verifyKey;
}

function b64urlToBytes(s: string): Uint8Array {
    const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4);
    return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

// Sahkan token + semak lesen masih aktif pada peranti yang sama
async function authorize(token: unknown) {
    const [body, sig] = String(token || '').split('.');
    if (!body || !sig) return null;
    const ok = await crypto.subtle.verify(
        { name: 'ECDSA', hash: 'SHA-256' }, await getVerifyKey(), b64urlToBytes(sig), new TextEncoder().encode(body)
    );
    if (!ok) return null;
    const p = JSON.parse(new TextDecoder().decode(b64urlToBytes(body)));
    const { data: lic } = await db.from('licenses').select('code, status, device_id, expires_at').eq('code', p.c).maybeSingle();
    if (!lic || lic.status !== 'ACTIVE' || lic.device_id !== p.d) return null;
    if (new Date(lic.expires_at).getTime() < Date.now()) return null;
    return lic.code as string;
}

Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
    if (req.method !== 'POST') return fail('METHOD', 'Kaedah tidak dibenarkan.', 405);

    const raw = await req.text();
    if (raw.length > MAX_BYTES + 4096) return fail('TOO_LARGE', 'Data terlalu besar untuk backup awan (maks 8 MB). Kurangkan gambar produk.', 413);

    let input: { action?: string; token?: string; data?: unknown };
    try { input = JSON.parse(raw); } catch { return fail('BAD_REQUEST', 'Permintaan tidak sah.', 400); }

    let code: string | null;
    try { code = await authorize(input.token); }
    catch { return fail('SERVER', 'Ralat pelayan. Cuba lagi.', 500); }
    if (!code) return fail('AUTH', 'Lesen tidak sah atau telah tamat. Backup awan hanya untuk pakej berbayar.', 401);

    switch (input.action) {
        case 'save': {
            const d = input.data as Record<string, unknown> | null;
            if (!d || typeof d !== 'object' || !Array.isArray(d.products)) return fail('BAD_REQUEST', 'Format data tidak sah.', 400);
            const size = new TextEncoder().encode(JSON.stringify(d)).length;
            const updated_at = new Date().toISOString();
            const { error } = await db.from('backups').upsert({ code, data: d, size_bytes: size, updated_at });
            if (error) return fail('SERVER', 'Gagal simpan backup.', 500);
            return json({ ok: true, updatedAt: updated_at, size });
        }
        case 'load': {
            const { data, error } = await db.from('backups').select('data, size_bytes, updated_at').eq('code', code).maybeSingle();
            if (error) return fail('SERVER', 'Gagal ambil backup.', 500);
            if (!data) return fail('NONE', 'Tiada backup awan untuk lesen ini.');
            return json({ ok: true, data: data.data, updatedAt: data.updated_at, size: data.size_bytes });
        }
        case 'info': {
            const { data } = await db.from('backups').select('size_bytes, updated_at').eq('code', code).maybeSingle();
            return json({ ok: true, exists: !!data, updatedAt: data?.updated_at ?? null, size: data?.size_bytes ?? 0 });
        }
        default:
            return fail('BAD_REQUEST', 'Tindakan tidak sah.', 400);
    }
});
