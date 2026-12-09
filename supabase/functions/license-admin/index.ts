// =====================================================
// KETICK4MICRO - Edge Function: license-admin
// Untuk admin sahaja. Wajib header: x-admin-secret = ADMIN_SECRET
// POST { action, ... }
//   create  { plan, days, qty?, note? }  -> jana kod baru
//   list    { search?, limit? }           -> senarai lesen
//   reset   { code }                      -> lepaskan peranti (pelanggan tukar phone)
//   revoke  { code }                      -> batalkan lesen
//   extend  { code, days }                -> tambah tempoh
// =====================================================
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'content-type, x-admin-secret, authorization, apikey, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false }
});

const PLANS = ['PRO', 'PREMIUM', 'LEGEND'];
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // tiada I, O, 0, 1 (elak keliru)
const CODE_RE = /^KTK-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/;

const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

function newCode(): string {
    const bytes = crypto.getRandomValues(new Uint8Array(12));
    const chars = Array.from(bytes, (b) => ALPHABET[b % 32]).join(''); // 256 % 32 = 0, tiada bias
    return `KTK-${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;
}

// Banding rahsia tanpa bocor masa
async function safeEqual(a: string, b: string): Promise<boolean> {
    const enc = new TextEncoder();
    const [ha, hb] = await Promise.all([
        crypto.subtle.digest('SHA-256', enc.encode(a)),
        crypto.subtle.digest('SHA-256', enc.encode(b))
    ]);
    const x = new Uint8Array(ha), y = new Uint8Array(hb);
    let diff = 0;
    for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
    return diff === 0;
}

Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
    if (req.method !== 'POST') return json({ ok: false, msg: 'Kaedah tidak dibenarkan.' }, 405);

    const secret = Deno.env.get('ADMIN_SECRET') || '';
    if (secret.length < 12) return json({ ok: false, msg: 'ADMIN_SECRET belum ditetapkan di Supabase.' }, 500);
    if (!(await safeEqual(req.headers.get('x-admin-secret') || '', secret))) {
        await new Promise((r) => setTimeout(r, 800)); // perlahankan teka kata laluan
        return json({ ok: false, msg: 'Kata laluan admin salah.' }, 401);
    }

    let b: Record<string, unknown>;
    try { b = await req.json(); } catch { return json({ ok: false, msg: 'Permintaan tidak sah.' }, 400); }

    const code = String(b.code || '').trim().toUpperCase();
    const needCode = () => (CODE_RE.test(code) ? null : json({ ok: false, msg: 'Format kod tidak sah.' }, 400));

    switch (b.action) {
        case 'create': {
            const plan = String(b.plan || '').toUpperCase();
            const days = parseInt(String(b.days), 10);
            const qty = Math.min(50, Math.max(1, parseInt(String(b.qty ?? 1), 10) || 1));
            const note = String(b.note || '').slice(0, 200) || null;
            if (!PLANS.includes(plan)) return json({ ok: false, msg: 'Pelan tidak sah.' }, 400);
            if (!Number.isFinite(days) || days < 1 || days > 36500) return json({ ok: false, msg: 'Tempoh tidak sah (1-36500 hari).' }, 400);
            const rows = Array.from({ length: qty }, () => ({ code: newCode(), plan, duration_days: days, note }));
            const { data, error } = await db.from('licenses').insert(rows).select('code, plan, duration_days, note');
            if (error) return json({ ok: false, msg: error.message }, 500);
            return json({ ok: true, codes: data });
        }
        case 'list': {
            const limit = Math.min(500, Math.max(1, parseInt(String(b.limit ?? 100), 10) || 100));
            let q = db.from('licenses').select('*').order('created_at', { ascending: false }).limit(limit);
            const s = String(b.search || '').trim();
            if (s) q = q.or(`code.ilike.%${s.replace(/[^A-Za-z0-9-]/g, '')}%,note.ilike.%${s.replace(/[%,()]/g, '')}%`);
            const { data, error } = await q;
            if (error) return json({ ok: false, msg: error.message }, 500);
            return json({ ok: true, licenses: data });
        }
        case 'reset': {
            const bad = needCode(); if (bad) return bad;
            const { data, error } = await db.from('licenses').update({ device_id: null }).eq('code', code).select('*').maybeSingle();
            if (error || !data) return json({ ok: false, msg: 'Kod tidak dijumpai.' }, 404);
            return json({ ok: true, license: data });
        }
        case 'revoke': {
            const bad = needCode(); if (bad) return bad;
            const { data, error } = await db.from('licenses').update({ status: 'REVOKED' }).eq('code', code).select('*').maybeSingle();
            if (error || !data) return json({ ok: false, msg: 'Kod tidak dijumpai.' }, 404);
            return json({ ok: true, license: data });
        }
        case 'extend': {
            const bad = needCode(); if (bad) return bad;
            const days = parseInt(String(b.days), 10);
            if (!Number.isFinite(days) || days < 1 || days > 36500) return json({ ok: false, msg: 'Tempoh tidak sah.' }, 400);
            const { data: lic } = await db.from('licenses').select('*').eq('code', code).maybeSingle();
            if (!lic) return json({ ok: false, msg: 'Kod tidak dijumpai.' }, 404);
            const patch = lic.status === 'NEW'
                ? { duration_days: lic.duration_days + days }
                : { expires_at: new Date(Math.max(Date.now(), new Date(lic.expires_at).getTime()) + days * 86400000).toISOString(), status: 'ACTIVE' };
            const { data, error } = await db.from('licenses').update(patch).eq('code', code).select('*').single();
            if (error) return json({ ok: false, msg: error.message }, 500);
            return json({ ok: true, license: data });
        }
        default:
            return json({ ok: false, msg: 'Tindakan tidak sah.' }, 400);
    }
});
