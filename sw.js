// Naikkan versi setiap kali deploy supaya cache lama dibuang
const CACHE_NAME = 'ketick-pwa-v35';

// Fail app (precache) — supaya app boleh buka OFFLINE sepenuhnya
const APP_SHELL = [
    './',
    './index.html',
    './manifest.json',
    './icon-001.png',
    './payment-qr.jpg',
    './terma.html',
    './privasi.html',
    './css/style.css',
    './js/app.js',
    './js/dev-tools.js',
    './plans/basic.js',
    './plans/pro.js',
    './plans/premium.js',
    './plans/legend.js',
    './modules/utils.js',
    './modules/plan-manager.js',
    './modules/inventory.js',
    './modules/pos.js',
    './modules/billing.js',
    './modules/settings.js',
    './modules/dashboard.js',
    './modules/sync.js',
    './modules/history.js',
    './modules/documents.js',
    './modules/crm.js',
    './modules/kupon.js',
    './modules/buku555.js',
    './modules/wablast.js',
    './modules/printer.js',
    './modules/lhdn.js'
];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME)
            // Satu fail gagal tak patut gagalkan semua install
            .then((cache) => Promise.allSettled(APP_SHELL.map((url) => cache.add(url))))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys()
            .then((names) => Promise.all(names.filter((n) => n !== CACHE_NAME).map((n) => caches.delete(n))))
            .then(() => self.clients.claim())
    );
});

// Network First, fallback ke Cache
self.addEventListener('fetch', (event) => {
    const req = event.request;
    // BUG LAMA: cache.put() pada POST / chrome-extension -> ralat
    if (req.method !== 'GET' || !req.url.startsWith('http')) return;
    // Jangan cache pautan bayaran / WhatsApp
    if (/supabase\.co|whatsapp|wa\.me/.test(req.url)) return;

    event.respondWith(
        fetch(req)
            .then((res) => {
                // Simpan hanya respons berjaya (atau CDN opaque)
                if (res && (res.ok || res.type === 'opaque')) {
                    const copy = res.clone();
                    caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
                }
                return res;
            })
            .catch(async () => {
                const cached = await caches.match(req, { ignoreSearch: req.mode === 'navigate' });
                if (cached) return cached;
                if (req.mode === 'navigate') return caches.match('./index.html');
                return new Response('', { status: 504, statusText: 'Offline' });
            })
    );
});
