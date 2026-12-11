// =====================================================
// KETICK4MICRO - App Controller
// Pelan dari PlanManager (token lesen ditandatangani server).
// =====================================================
import { BasicPlan } from '../plans/basic.js';
import { ProPlan } from '../plans/pro.js';
import { Premium } from '../plans/premium.js';
import { LegendPlan } from '../plans/legend.js';
import { initDevTools, isDevAllowed } from './dev-tools.js';

import { InventoryModule } from '../modules/inventory.js';
import { POSModule } from '../modules/pos.js';
import { BillingModule } from '../modules/billing.js';
import { SettingsModule } from '../modules/settings.js';
import { DashboardModule } from '../modules/dashboard.js';
import { SyncModule } from '../modules/sync.js';
import { HistoryModule } from '../modules/history.js';
import { CRMModule } from '../modules/crm.js';
import { KuponModule } from '../modules/kupon.js';
import { Buku555Module } from '../modules/buku555.js';
import { WABlastModule, SEGMENTS } from '../modules/wablast.js';
import { PrinterModule } from '../modules/printer.js';
import { LHDNModule, EXPENSE_CATEGORIES } from '../modules/lhdn.js';
import { PlanManager } from '../modules/plan-manager.js';
import { DocumentsModule } from '../modules/documents.js';
import { escapeHTML, money, toNum, round2, formatDateTime, safeImg, isValidMyPhone, formatMyPhone, PLACEHOLDER_IMG } from '../modules/utils.js';

const PLANS = { BASIC: BasicPlan, PRO: ProPlan, PREMIUM: Premium, LEGEND: LegendPlan };
let currentPlanConfig = BasicPlan;
const $ = (id) => document.getElementById(id);

// ---------------- PWA ----------------
let deferredPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    updateInstallButton();
});

window.installApp = async function () {
    if (deferredPrompt) {
        deferredPrompt.prompt();
        const { outcome } = await deferredPrompt.userChoice;
        if (outcome === 'accepted') KetickModal.toast('Terima kasih memasang KETICK!');
        deferredPrompt = null;
        updateInstallButton();
    } else {
        KetickModal.alert("iPhone: tekan butang 'Share' di Safari, kemudian pilih 'Add to Home Screen'.");
    }
};

function isStandalone() {
    return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
}
function updateInstallButton() {
    $('pwa-install-btn')?.classList.toggle('hidden', isStandalone());
}

function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('./sw.js').then((reg) => {
        reg.addEventListener('updatefound', () => {
            const sw = reg.installing;
            sw?.addEventListener('statechange', () => {
                if (sw.state === 'installed' && navigator.serviceWorker.controller) {
                    KetickModal.toast('Versi baru tersedia. Buka semula app.');
                }
            });
        });
    }).catch((e) => console.warn('[SW] Gagal daftar:', e));
}

// ---------------- AUDIO ----------------
const AudioEngine = {
    ctx: null,
    init() {
        if (!this.ctx) {
            const AC = window.AudioContext || window.webkitAudioContext;
            if (AC) this.ctx = new AC();
        }
        if (this.ctx?.state === 'suspended') this.ctx.resume();
    },
    tone(type, freqs, vol, dur) {
        try {
            this.init();
            if (!this.ctx) return;
            const t = this.ctx.currentTime;
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.connect(gain); gain.connect(this.ctx.destination);
            osc.type = type;
            freqs.forEach((f, i) => osc.frequency.setValueAtTime(f, t + i * 0.1));
            gain.gain.setValueAtTime(vol, t);
            gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
            osc.start(); osc.stop(t + dur);
        } catch (e) { /* senyap */ }
    },
    playBeep() { this.tone('sine', [800], 0.05, 0.1); },
    playError() { this.tone('square', [220], 0.05, 0.2); },
    playSuccess() { this.tone('triangle', [600, 900], 0.1, 0.3); }
};

// ---------------- MODAL & TOAST ----------------
window.KetickModal = {
    _queue: Promise.resolve(),
    // Beratur supaya 2 modal serentak tak saling tindih
    show(type, message, defaultValue = '') {
        const run = () => new Promise((resolve) => {
            const modal = $('custom-modal');
            const titleEl = $('custom-modal-title');
            const inputEl = $('custom-modal-input');
            const btnCancel = $('custom-modal-cancel');
            const btnOk = $('custom-modal-ok');

            $('custom-modal-msg').innerText = message;
            titleEl.innerText = { alert: 'Makluman', confirm: 'Pengesahan', prompt: 'Sila Isi' }[type];
            inputEl.classList.toggle('hidden', type !== 'prompt');
            btnCancel.classList.toggle('hidden', type === 'alert');
            inputEl.value = type === 'prompt' ? (defaultValue ?? '') : '';
            modal.classList.remove('hidden');
            setTimeout(() => (type === 'prompt' ? inputEl.focus() : btnOk.focus()), 50);

            const done = (ok) => {
                modal.classList.add('hidden');
                document.removeEventListener('keydown', onKey);
                if (type === 'prompt') resolve(ok ? inputEl.value : null);
                else resolve(ok);
            };
            const onKey = (e) => {
                if (e.key === 'Enter') { e.preventDefault(); done(true); }
                if (e.key === 'Escape' && type !== 'alert') done(false);
            };
            document.addEventListener('keydown', onKey);
            btnOk.onclick = () => done(true);
            btnCancel.onclick = () => done(false);
        });
        const p = this._queue.then(run);
        this._queue = p.catch(() => {});
        return p;
    },
    alert(msg) { return this.show('alert', msg); },
    confirm(msg) { return this.show('confirm', msg); },
    prompt(msg, def) { return this.show('prompt', msg, def); },

    toast(msg, type = 'success') {
        const container = $('toast-container');
        if (!container) return;
        const el = document.createElement('div');
        const bg = type === 'success' ? 'bg-lime text-black border-lime' : 'bg-orange text-snow border-orange';
        el.className = `${bg} border border-opacity-50 px-4 py-3 rounded-xl text-[10px] font-bold font-mono shadow-2xl transition-all duration-300 transform translate-y-10 opacity-0 flex items-center justify-center text-center uppercase tracking-widest`;
        el.setAttribute('role', 'status');
        el.innerText = msg;
        container.appendChild(el);
        while (container.children.length > 3) container.firstChild.remove();
        setTimeout(() => el.classList.remove('translate-y-10', 'opacity-0'), 10);
        setTimeout(() => {
            el.classList.add('translate-y-10', 'opacity-0');
            setTimeout(() => el.remove(), 300);
        }, 2200);
    }
};
window.alert = (message) => KetickModal.alert(message);

// ---------------- GAMBAR ----------------
function compressImage(file, maxWidth = 400, quality = 0.6) {
    return new Promise((resolve, reject) => {
        if (!file.type.startsWith('image/')) return reject(new Error('Bukan fail gambar.'));
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('Gagal membaca gambar.'));
        reader.onload = (event) => {
            const img = new Image();
            img.onerror = () => reject(new Error('Format gambar tidak disokong.'));
            img.onload = () => {
                const scale = Math.min(1, maxWidth / img.width); // jangan besarkan gambar kecil
                const canvas = document.createElement('canvas');
                canvas.width = Math.round(img.width * scale);
                canvas.height = Math.round(img.height * scale);
                const ctx = canvas.getContext('2d');
                ctx.fillStyle = '#ffffff'; // PNG lutsinar -> latar putih (bukan hitam)
                ctx.fillRect(0, 0, canvas.width, canvas.height);
                ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                resolve(canvas.toDataURL('image/jpeg', quality));
            };
            img.src = event.target.result;
        };
        reader.readAsDataURL(file);
    });
}

// ---------------- PELAN ----------------
function applyPlan() {
    const status = PlanManager.getStatus();
    currentPlanConfig = PLANS[status.plan] || BasicPlan;
    $('auth-status').innerText = `${currentPlanConfig.planName} MODE`;
    updateInstallButton();
}

window.addEventListener('ketick:plan-changed', (e) => {
    applyPlan();
    refreshAllUI();
    if (!$('account-page')?.classList.contains('hidden')) window.openAccountPage();
    if (!$('settings-page')?.classList.contains('hidden')) renderCloudBackup();
    SyncModule.showLastBackup();
    if (e.detail?.msg) KetickModal.alert(e.detail.msg);
    else if (!e.detail?.silent) KetickModal.toast(`Pelan: ${currentPlanConfig.planName}`);
});

function setupDevTrigger() {
    if (!isDevAllowed()) return;
    // Tekan logo KETICK 5 kali dalam 2 saat
    let taps = 0, timer = null;
    $('secret-trigger')?.addEventListener('click', () => {
        taps++;
        clearTimeout(timer);
        timer = setTimeout(() => (taps = 0), 2000);
        if (taps >= 5) { taps = 0; initDevTools(currentPlanConfig); }
    });
}

// ---------------- INIT ----------------
function initApp() {
    console.log('[KETICK4MICRO] Sistem bermula.');
    PlanManager.init();
    SyncModule.init();
    applyPlan();
    populateExpenseCategories();
    refreshAllUI();
    setupEventListeners();
    setupDevTrigger();
    registerServiceWorker();

    window.addEventListener('online', () => SyncModule.updateUI('Online'));
    window.addEventListener('offline', () => SyncModule.updateUI('Offline - data selamat di telefon'));

    // Getaran + bunyi klik
    document.body.addEventListener('click', (e) => {
        if (e.target.closest('button:not([disabled])')) {
            if (navigator.vibrate) navigator.vibrate(15);
        }
    });
}

function populateExpenseCategories() {
    const sel = $('exp-cat');
    if (sel) sel.innerHTML = EXPENSE_CATEGORIES.map((c) => `<option value="${c}" class="bg-darkBg">${c}</option>`).join('');
}

// ---------------- NAVIGASI ----------------
window.switchTab = function (tabId) {
    document.querySelectorAll('.tab-content').forEach((tab) => {
        tab.classList.add('hidden');
        tab.classList.remove('fade-in-up');
    });
    document.querySelectorAll('.tab-btn').forEach((btn) => {
        btn.classList.remove('active-tab', 'text-white');
        btn.classList.add('text-gray-400');
        btn.setAttribute('aria-selected', 'false');
    });
    const active = $(tabId);
    if (!active) return;
    active.classList.remove('hidden');
    void active.offsetWidth;
    active.classList.add('fade-in-up');

    const btn = $(tabId.replace('tab-', 'btn-'));
    if (btn) {
        btn.classList.add('active-tab', 'text-white');
        btn.classList.remove('text-gray-400');
        btn.setAttribute('aria-selected', 'true');
    }
    refreshAllUI();
};

const openPage = (id) => { $(id)?.classList.remove('hidden'); document.body.style.overflow = 'hidden'; };
const closePage = (id) => { $(id)?.classList.add('hidden'); document.body.style.overflow = ''; };

// ---------------- HARGA & BAYARAN (DuitNow QR) ----------------
const ADMIN_WA = '601123266755';
const PRICING = [
    { plan: 'PRO', color: 'text-white', btn: 'bg-fluxCyan text-black', border: '',
      features: '20 produk · Kupon · Logo sendiri',
      options: [{ id: 'PRO-1M', label: 'Bulanan', price: 29, per: '/bulan' }] },
    { plan: 'PREMIUM', color: 'text-fluxPurple', btn: 'bg-fluxPurple text-snow', border: 'border border-fluxPurple/40',
      features: '50 produk · CRM · Buku 555 · Cetak Bluetooth',
      options: [{ id: 'PREMIUM-1M', label: 'Bulanan', price: 59, per: '/bulan' }] },
    { plan: 'LEGEND', color: 'text-lime', btn: 'bg-lime text-black', border: 'border border-lime/40',
      features: 'Tanpa had produk · LHDN & e-Invois · WA Blast · Tiada watermark',
      options: [
          { id: 'LEGEND-1M', label: 'Bulanan', price: 89, per: '/bulan' },
          { id: 'LEGEND-LIFE', label: 'Seumur Hidup', price: 199, per: ' sekali bayar', badge: 'TAWARAN' }
      ] }
];
let selectedOffer = null;

function renderPricingList() {
    $('pricing-list').innerHTML = PRICING.map((p) => `
        <div class="glass-panel p-4 rounded-xl ${p.border}">
            <b class="${p.color}">${p.plan}</b>
            <p class="text-[10px] text-gray-400 mt-1 mb-3">${p.features}</p>
            <div class="space-y-2">
                ${p.options.map((o) => `
                <button onclick="selectOffer('${o.id}')" class="w-full ${p.btn} px-4 py-2.5 rounded-lg text-[11px] font-bold flex justify-between items-center">
                    <span>${o.label}${o.badge ? ` <span class="ml-1 text-[8px] bg-black/30 px-1.5 py-0.5 rounded">${o.badge}</span>` : ''}</span>
                    <span class="font-mono">RM${o.price}<span class="text-[9px] font-normal">${o.per}</span></span>
                </button>`).join('')}
            </div>
        </div>`).join('') +
        '<p class="text-[9px] text-gray-500 text-center pt-1">Bayaran terus ke akaun DuitNow QR DB Smarthome &amp; Security. Kod aktivasi dihantar melalui WhatsApp.<br>' +
        'Dengan melanggan, anda bersetuju dengan <a href="terma.html" class="text-fluxCyan underline">Terma &amp; Syarat</a> dan <a href="privasi.html" class="text-fluxCyan underline">Polisi Privasi</a>.</p>';
}

window.showPricingList = function () {
    selectedOffer = null;
    renderPricingList();
    $('pricing-list').classList.remove('hidden');
    $('pay-panel').classList.add('hidden');
};

window.selectOffer = function (id) {
    for (const p of PRICING) {
        const o = p.options.find((x) => x.id === id);
        if (o) selectedOffer = { plan: p.plan, ...o };
    }
    if (!selectedOffer) return;
    $('pay-plan').innerText = `PAKEJ ${selectedOffer.plan} · ${selectedOffer.label}`;
    $('pay-amount').innerText = `RM ${selectedOffer.price}.00`;
    $('pricing-list').classList.add('hidden');
    $('pay-panel').classList.remove('hidden');
    $('pricing-page').scrollTop = 0;
};

window.sendPaymentProof = function () {
    if (!selectedOffer) return;
    const biz = SettingsModule.getBizInfo();
    const msg = [
        'Salam Admin Ketick4Micro, saya sudah buat bayaran.',
        `Pakej: ${selectedOffer.plan} (${selectedOffer.label})`,
        `Jumlah: RM${selectedOffer.price}.00`,
        `Nama perniagaan: ${biz.name || '-'}`,
        '',
        'Resit bayaran dilampirkan. Mohon kod aktivasi. Terima kasih.'
    ].join('\n');
    window.open(`https://wa.me/${ADMIN_WA}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener');
};

window.openPricingPage = () => { window.showPricingList(); openPage('pricing-page'); };
window.closePricingPage = () => closePage('pricing-page');

// Serasi dengan panggilan lama
window.buyPlan = (planName) => { window.openPricingPage(); window.selectOffer(`${planName}-1M`); };

window.openSettings = function () {
    openPage('settings-page');
    SettingsModule.loadToForm();
    $('logo-upload-wrap')?.classList.toggle('opacity-40', !currentPlanConfig.canUploadLogo);
    renderCloudBackup();
};
window.closeSettings = () => closePage('settings-page');

window.saveSettings = function () {
    const data = SettingsModule.readForm();
    if (!data.name) return KetickModal.alert('Nama perniagaan wajib diisi.');
    if (SettingsModule.saveBizInfo(data)) {
        KetickModal.toast('Tetapan disimpan!');
        window.closeSettings();
        SyncModule.uploadData();
    }
};

window.previewLogo = async function (input) {
    if (!currentPlanConfig.canUploadLogo) {
        input.value = '';
        return KetickModal.alert(`Pakej ${currentPlanConfig.planName} tidak menyokong logo sendiri.`);
    }
    const file = input.files?.[0];
    if (!file) return;
    try {
        $('logo-preview').src = await compressImage(file, 300, 0.7);
    } catch (e) {
        KetickModal.alert(e.message);
    }
};

window.resetLogo = () => { $('logo-preview').src = PLACEHOLDER_IMG; };

window.exportBackup = () => { SyncModule.exportBackup(); KetickModal.toast('Backup dimuat turun'); };
// ---------------- BACKUP AWAN ----------------
const fmtSize = (b) => (b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

async function renderCloudBackup() {
    const cloud = SyncModule.hasCloud();
    $('cloud-backup-wrap')?.classList.toggle('hidden', !cloud);
    $('backup-note').innerText = cloud
        ? 'Data dibackup ke awan secara automatik. Tukar telefon? Minta admin reset kod, aktifkan semula, kemudian Pulihkan Awan.'
        : 'Data disimpan dalam telefon ini sahaja. Buat backup sebelum clear cache / tukar telefon. Pakej berbayar dapat backup awan automatik.';
    if (!cloud) return;
    const info = $('cloud-backup-info');
    info.innerText = '☁ Backup awan: menyemak...';
    const r = await SyncModule.cloudInfo();
    info.innerText = r.exists
        ? `☁ Backup awan terakhir: ${formatDateTime(r.updatedAt)} (${fmtSize(r.size)})`
        : '☁ Belum ada backup awan.';
}

window.backupNow = async function () {
    if (!(await SyncModule.uploadNow())) return KetickModal.alert('Backup gagal. Semak internet dan cuba lagi.');
    KetickModal.toast('Backup awan berjaya');
    renderCloudBackup();
};

window.restoreCloud = async function (skipConfirm = false) {
    if (!skipConfirm && !(await KetickModal.confirm('Pulihkan data dari backup awan? Data dalam telefon ini akan DIGANTI.'))) return;
    const r = await SyncModule.restoreFromCloud();
    if (!r.success) return KetickModal.alert(r.msg);
    await KetickModal.alert(`Data dipulihkan (backup ${formatDateTime(r.updatedAt)}). App akan dimuat semula.`);
    location.reload();
};

// Lepas aktifkan kod: tawar pulihkan backup awan (cth. pelanggan tukar telefon)
async function offerCloudRestore() {
    const info = await SyncModule.cloudInfo();
    if (!info.exists) return SyncModule.uploadData();
    const msg = SyncModule.hasLocalData()
        ? `Ada backup awan (${formatDateTime(info.updatedAt)}). Pulihkan? Data dalam telefon ini akan DIGANTI.`
        : `Ada backup awan (${formatDateTime(info.updatedAt)}). Pulihkan data anda sekarang?`;
    if (await KetickModal.confirm(msg)) window.restoreCloud(true);
}

window.importBackup = async (input) => {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (!(await KetickModal.confirm('Pulihkan backup? Data semasa akan DIGANTI.'))) return;
    const r = await SyncModule.importBackup(file);
    if (r.success) { KetickModal.toast('Backup dipulihkan'); refreshAllUI(); }
    else KetickModal.alert(r.msg);
};

// ---------------- AKAUN ----------------
window.openAccountPage = function () {
    const status = PlanManager.getStatus();
    openPage('account-page');
    $('acc-plan-name').innerText = `PAKEJ ${status.plan}`;
    $('acc-code').innerText = status.code ? `Kod: ${status.code}` : '';
    $('acc-activate-wrap')?.classList.toggle('hidden', status.source === 'server' && status.plan === 'LEGEND');
    const days = $('acc-days-left');
    if (status.expiresAt) {
        const diff = Math.ceil((status.expiresAt - Date.now()) / 86400000);
        days.innerText = `${Math.max(0, diff)} Hari Lagi`;
        days.className = `text-lg font-bold font-mono ${diff > 14 ? 'text-lime' : diff > 3 ? 'text-orange' : 'text-red-500 animate-pulse'}`;
    } else {
        days.innerText = status.plan === 'BASIC' ? 'Percuma' : 'Aktif';
        days.className = 'text-lg font-bold text-gray-400 font-mono';
    }
    const p = currentPlanConfig;
    const yes = (v) => (v ? '✅' : '🔒');
    $('acc-features').innerHTML = `
        <li>Had Produk: <b>${Number.isFinite(p.maxProducts) ? p.maxProducts : 'Tanpa Had'}</b></li>
        <li>${yes(p.enableKupon)} Kupon</li>
        <li>${yes(p.enableCRM)} CRM</li>
        <li>${yes(p.enableBuku555)} Buku 555</li>
        <li>${yes(p.enableBluetoothPrint)} Cetak Bluetooth</li>
        <li>${yes(p.enableLHDN)} LHDN</li>
        <li>${yes(p.enableWABlast)} WA Blast</li>
        <li>${yes(p.canUploadLogo)} Logo Sendiri</li>`;
};
window.closeAccountPage = () => closePage('account-page');

let isActivating = false;
window.activateLicense = async function () {
    if (isActivating) return;
    const input = $('acc-code-input');
    const btn = $('acc-activate-btn');
    isActivating = true;
    btn.disabled = true;
    btn.innerText = 'MENYEMAK...';
    try {
        const r = await PlanManager.activate(input.value);
        if (!r.success) {
            AudioEngine.playError();
            return KetickModal.alert(r.msg);
        }
        input.value = '';
        AudioEngine.playSuccess();
        await KetickModal.alert(`Berjaya! Pakej ${r.plan} aktif sehingga ${new Date(r.expiresAt).toLocaleDateString('ms-MY')}.`);
        offerCloudRestore();
    } finally {
        isActivating = false;
        btn.disabled = false;
        btn.innerText = 'AKTIFKAN';
    }
};

window.contactSupport = function () {
    const msg = encodeURIComponent(`Salam Admin Ketick. Saya pengguna Ketick4Micro (pakej ${currentPlanConfig.planName}) dan perlukan bantuan.`);
    window.open(`https://wa.me/${ADMIN_WA}?text=${msg}`, '_blank', 'noopener');
};

// ---------------- RENDER ----------------
function refreshAllUI() {
    $('next-bill-no-display').innerText = `#${POSModule.nextBillNo}`;
    InventoryModule.renderList('inventory-list');
    POSModule.renderPOSSelect('pos-select-list');
    POSModule.renderCart('cart-items', 'total-price');
    DocumentsModule.render('doc-list');
    DashboardModule.render('dashboard-container', currentPlanConfig);
    HistoryModule.render('history-list', currentPlanConfig, $('history-search')?.value);
    renderCRM();
    renderBuku555();
    renderKuponManager();
    renderLHDNExpenses();
    renderInventoryLimit();
}
window.refreshAllUI = refreshAllUI;

const lockMsg = (modul) => `<div class="opacity-60 text-xs text-center py-10 text-gray-400">🔒 Pakej ${currentPlanConfig.planName} tidak menyokong ${modul}.<br><br><button onclick="openPricingPage()" class="text-fluxCyan underline">Lihat pakej</button></div>`;

const emptyState = (text) => `
    <div class="flex flex-col items-center justify-center py-10 opacity-30">
        <svg class="w-14 h-14 text-indigo mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4"></path>
        </svg>
        <p class="text-[10px] font-mono text-gray-400 uppercase tracking-widest">${text}</p>
    </div>`;

function renderInventoryLimit() {
    const el = $('inv-limit');
    if (!el) return;
    const n = InventoryModule.getProducts().length;
    const max = currentPlanConfig.maxProducts;
    el.innerText = Number.isFinite(max) ? `${n}/${max} produk` : `${n} produk`;
}

function renderLHDNExpenses() {
    const container = $('lhdn-expenses-list');
    if (!container) return;
    $('lhdn-form-wrap')?.classList.toggle('hidden', !currentPlanConfig.enableLHDN);
    if (!currentPlanConfig.enableLHDN) return (container.innerHTML = lockMsg('Modul LHDN / Cukai'));

    const expenses = LHDNModule.getExpenses();
    if (!expenses.length) return (container.innerHTML = emptyState('Tiada Rekod Perbelanjaan'));

    container.innerHTML = expenses.map((e) => `
        <div class="bg-darkCard p-3 rounded-xl border border-darkBorder mb-2 flex justify-between items-center">
            <div class="flex gap-3 items-center min-w-0">
                ${e.img ? `<img src="${escapeHTML(safeImg(e.img))}" alt="" class="w-10 h-10 rounded-lg object-cover border border-darkBorder">` : `<div class="w-10 h-10 bg-white/10 flex items-center justify-center text-[8px] opacity-50 rounded-lg">Tiada</div>`}
                <div class="min-w-0"><div class="font-bold text-xs text-white truncate">${escapeHTML(e.desc)}</div>
                <div class="text-[9px] opacity-60 text-gray-400 font-mono">${escapeHTML(e.category)} · ${escapeHTML(formatDateTime(e.createdAt || e.date))}</div></div>
            </div>
            <div class="text-right shrink-0">
                <div class="font-bold text-sm text-orange font-mono">-RM${money(e.amount)}</div>
                <button onclick="deleteExpense(${e.id})" class="text-[8px] text-gray-500 hover:text-orange uppercase tracking-widest">Padam</button>
            </div>
        </div>`).join('');
}

function renderCRM() {
    const container = $('crm-list');
    if (!container) return;
    $('crm-tools')?.classList.toggle('hidden', !currentPlanConfig.enableCRM);
    $('wablast-panel')?.classList.toggle('hidden', !currentPlanConfig.enableWABlast);
    if (!currentPlanConfig.enableCRM) return (container.innerHTML = lockMsg('Modul CRM'));
    renderBlast();

    const customers = CRMModule.getCustomers();
    if (!customers.length) return (container.innerHTML = emptyState('Tiada Rekod Pelanggan'));
    const jail = WABlastModule.getJail();

    container.innerHTML = `<p class="text-[9px] text-gray-500 mb-2 px-1">${customers.length} pelanggan</p>` + customers.map((c) => {
        const jailed = jail.includes(c.phone);
        return `
        <div class="bg-darkCard border border-darkBorder p-3 rounded-xl flex justify-between items-center mb-2 ${jailed ? 'opacity-50' : ''}">
            <div class="min-w-0"><div class="font-bold text-xs text-white truncate">${escapeHTML(c.name)}</div><div class="text-[10px] text-primary font-mono">${escapeHTML(c.phone)}</div></div>
            <div class="flex items-center gap-2 shrink-0">
                <button onclick="editCustomer(${c.id})" class="text-[10px] bg-white/10 text-white px-2 py-1 rounded">Edit</button>
                ${currentPlanConfig.enableWABlast && !jailed ? `<button onclick="toggleOptIn(${c.id})" class="text-[8px] ${c.optIn ? 'text-lime' : 'text-gray-500'} uppercase tracking-widest font-bold" title="Setuju terima promosi">${c.optIn ? '✓ Promo' : 'Promo?'}</button>` : ''}
                ${currentPlanConfig.enableWABlast ? `<button onclick="toggleJail('${escapeHTML(c.phone)}')" class="text-[8px] ${jailed ? 'text-lime' : 'text-orange'} uppercase tracking-widest font-bold">${jailed ? 'Aktif' : 'Stop'}</button>` : ''}
                <button onclick="deleteCustomer(${c.id})" class="text-[8px] text-gray-500 uppercase">Padam</button>
            </div>
        </div>`;
    }).join('');
}

function renderBuku555() {
    const container = $('buku555-list');
    if (!container) return;
    if (!currentPlanConfig.enableBuku555) return (container.innerHTML = lockMsg('Buku 555 (Hutang)'));

    const debts = Buku555Module.getDebts();
    if (!debts.length) return (container.innerHTML = emptyState('Tiada Rekod Pemiutang'));

    container.innerHTML = `
        <div class="glass-panel p-3 rounded-xl mb-3 flex justify-between text-xs"><span class="text-gray-400">Jumlah tertunggak</span><b class="text-orange font-mono">RM ${money(Buku555Module.getTotalOutstanding())}</b></div>` +
        debts.map((d) => `
        <div class="bg-orange/5 p-3 rounded-xl border border-orange/20 flex justify-between items-center mb-2">
            <div class="min-w-0"><div class="font-bold text-xs text-orange truncate">${escapeHTML(d.name)}</div>
            <div class="text-[9px] opacity-70 text-gray-300 font-mono">Bil #${escapeHTML(d.billNo)} | ${escapeHTML(formatDateTime(d.createdAt || d.date))}</div></div>
            <div class="text-right shrink-0">
                <div class="font-bold text-sm text-white mb-1 font-mono">RM ${money(d.amount)}</div>
                <div class="flex gap-1 justify-end">
                    <button onclick="remindDebt(${d.id})" class="text-[8px] bg-white/10 text-white px-2 py-1 rounded font-bold">WA</button>
                    <button onclick="payBuku555(${d.id})" class="text-[8px] bg-orange text-snow px-2 py-1 rounded font-bold uppercase tracking-widest">Bayar</button>
                </div>
            </div>
        </div>`).join('');
}

function renderKuponManager() {
    const container = $('kupon-manager-list');
    if (!container) return;
    $('kupon-form')?.classList.toggle('hidden', !currentPlanConfig.enableKupon);
    if (!currentPlanConfig.enableKupon) return (container.innerHTML = lockMsg('Pengurusan Kupon'));

    const kupons = KuponModule.getKupons();
    if (!kupons.length) return (container.innerHTML = emptyState('Tiada Kupon Aktif'));

    container.innerHTML = kupons.map((k) => `
        <div class="bg-darkCard p-3 rounded-xl border border-darkBorder flex justify-between items-center mb-2">
            <div><div class="font-bold text-xs text-lime uppercase">${escapeHTML(k.code)}</div>
            <div class="text-[9px] opacity-60 text-white font-mono">${k.type === 'PERCENT' ? `${toNum(k.value)}%` : `RM${money(k.value)}`} | Min: RM${money(k.minSpend)}</div></div>
            <div class="text-right flex flex-col items-end gap-1">
                <div class="text-[10px] font-bold text-gray-400 font-mono">${k.qty} baki · ${k.used || 0} guna</div>
                <div class="flex gap-2">
                    <button onclick="editKupon(${k.id})" class="text-[8px] bg-white/10 text-white px-2 rounded">Edit</button>
                    <button onclick="deleteKupon(${k.id})" class="text-[8px] text-orange uppercase tracking-widest">Padam</button>
                </div>
            </div>
        </div>`).join('');
}

// ---------------- INVENTORI ----------------
window.editingProductId = null;
window.editInventory = function (id) {
    const p = InventoryModule.getById(id);
    if (!p) return;
    $('p-name').value = p.name;
    $('p-desc').value = p.desc || '';
    $('p-price').value = p.price;
    $('p-qty').value = p.qty;
    window.editingProductId = p.id;
    $('btn-save-inv').innerText = 'KEMASKINI DATA';
    $('btn-cancel-inv')?.classList.remove('hidden');
    $('add-product-form').scrollIntoView({ behavior: 'smooth' });
};

window.cancelEditInventory = function () {
    window.editingProductId = null;
    $('add-product-form').reset();
    $('btn-save-inv').innerText = 'SAHKAN STOK';
    $('btn-cancel-inv')?.classList.add('hidden');
};

window.deleteInventoryProduct = async function (id) {
    if (!(await KetickModal.confirm('Padam produk ini secara kekal?'))) return;
    InventoryModule.deleteProduct(id);
    // Buang juga dari troli jika ada
    POSModule.cart = POSModule.cart.filter((l) => l.id !== id);
    if (window.editingProductId === id) window.cancelEditInventory();
    KetickModal.toast('Produk dipadam', 'error');
    refreshAllUI();
};

// ---------------- KUPON ----------------
window.editingKuponId = null;
window.editKupon = function (id) {
    if (!currentPlanConfig.enableKupon) return KetickModal.alert('Pakej anda tidak menyokong Kupon.');
    const k = KuponModule.getKupons().find((x) => x.id === id);
    if (!k) return;
    $('kp-code').value = k.code;
    $('kp-type').value = k.type;
    $('kp-value').value = k.value;
    $('kp-min').value = k.minSpend;
    $('kp-qty').value = k.qty;
    window.editingKuponId = k.id;
    $('btn-save-kupon').innerText = 'KEMASKINI KUPON';
};

// BUG LAMA: onclick panggil KuponModule terus -> ReferenceError (modul ES tak global)
window.deleteKupon = async function (id) {
    if (!(await KetickModal.confirm('Padam kupon ini?'))) return;
    KuponModule.deleteKupon(id);
    if (window.editingKuponId === id) {
        window.editingKuponId = null;
        $('kupon-form').reset();
        $('btn-save-kupon').innerText = 'SIMPAN KUPON';
    }
    KetickModal.toast('Kupon dibuang', 'error');
    refreshAllUI();
};

window.createNewKupon = async function () {
    if (!currentPlanConfig.enableKupon) return KetickModal.alert('Pakej anda tidak menyokong Kupon.');
    const data = {
        code: $('kp-code').value, type: $('kp-type').value, value: $('kp-value').value,
        minSpend: $('kp-min').value, qty: $('kp-qty').value
    };
    const res = window.editingKuponId ? KuponModule.updateKupon(window.editingKuponId, data) : KuponModule.addKupon(data);
    if (!res.success) return KetickModal.alert(res.msg);
    KetickModal.toast(window.editingKuponId ? 'Kupon dikemaskini' : 'Kupon baru dicipta');
    window.editingKuponId = null;
    $('btn-save-kupon').innerText = 'SIMPAN KUPON';
    $('kupon-form').reset();
    refreshAllUI();
};

window.applyKupon = async function () {
    if (!currentPlanConfig.enableKupon) return KetickModal.alert('Fungsi Kupon dikunci untuk pakej anda.');
    if (!POSModule.cart.length) return KetickModal.alert('Troli kosong.');
    const code = $('pos-kupon').value.trim();
    if (!code) return KetickModal.alert('Sila taip kod kupon.');

    const check = KuponModule.verifyKupon(code, POSModule.getSubtotal());
    if (!check.valid) {
        POSModule.appliedKupon = null;
        refreshAllUI();
        AudioEngine.playError();
        return KetickModal.toast(`Gagal: ${check.msg}`, 'error');
    }
    POSModule.appliedKupon = check.kupon.code;
    refreshAllUI();
    AudioEngine.playSuccess();
    KetickModal.toast(`Kupon sah! -RM${money(check.discount)}`);
};

// ---------------- CRM ----------------
window.editCustomer = async function (id) {
    if (!currentPlanConfig.enableCRM) return KetickModal.alert('Pakej anda tidak menyokong CRM.');
    // BUG LAMA: nama dengan ' (cth "D'Cruz") pecahkan onclick. Kini hantar ID sahaja.
    const c = CRMModule.getCustomers().find((x) => x.id === id);
    if (!c) return;
    const newName = await KetickModal.prompt('Kemaskini Nama:', c.name);
    if (newName === null) return;
    const newPhone = await KetickModal.prompt('Kemaskini No Telefon:', c.phone);
    if (newPhone === null) return;
    const res = CRMModule.updateCustomerDetails(id, newName, newPhone);
    if (!res.success) return KetickModal.alert(res.msg);
    KetickModal.toast('Data pelanggan dikemaskini');
    refreshAllUI();
};

window.deleteCustomer = async function (id) {
    if (!currentPlanConfig.enableCRM) return KetickModal.alert('Modul CRM dikunci.');
    if (!(await KetickModal.confirm('Padam pelanggan ini?'))) return;
    CRMModule.deleteCustomer(id);
    KetickModal.toast('Pelanggan dipadam', 'error');
    refreshAllUI();
};

window.toggleOptIn = function (id) {
    if (!currentPlanConfig.enableWABlast) return KetickModal.alert('Pakej tidak menyokong fungsi ini.');
    const v = CRMModule.toggleOptIn(id);
    if (v === null) return;
    KetickModal.toast(v ? 'Pelanggan setuju terima promosi' : 'Persetujuan promosi dibuang');
    refreshAllUI();
};

window.toggleJail = function (phone) {
    if (!currentPlanConfig.enableWABlast) return KetickModal.alert('Pakej tidak menyokong fungsi ini.');
    const jailed = WABlastModule.toggleJail(phone);
    KetickModal.toast(jailed ? 'Pelanggan dikecualikan dari blast' : 'Pelanggan diaktifkan semula');
    refreshAllUI();
};

window.addManualCustomer = function () {
    if (!currentPlanConfig.enableCRM) return KetickModal.alert('Modul CRM dikunci.');
    const res = CRMModule.saveCustomer($('crm-manual-name').value, $('crm-manual-phone').value);
    if (!res.success) return KetickModal.alert(res.msg);
    $('crm-manual-name').value = '';
    $('crm-manual-phone').value = '';
    KetickModal.toast(res.isNew ? 'Pelanggan ditambah' : 'Pelanggan sedia ada dikemaskini');
    refreshAllUI();
};

function showImportResult({ added = 0, existing = 0, failed = 0 }) {
    const extra = [existing && `${existing} sedia ada`, failed && `${failed} gagal (nama/no. tidak sah)`].filter(Boolean).join(', ');
    if (failed) KetickModal.alert(`${added} pelanggan baru diimport.\n${extra}.`);
    else KetickModal.toast(`${added} pelanggan baru diimport${extra ? ` · ${extra}` : ''}`);
}

window.importPhoneContacts = async function () {
    if (!currentPlanConfig.enableCRM) return KetickModal.alert('Fungsi Import dikunci.');
    const result = await CRMModule.importFromContacts();
    if (!result.success) return KetickModal.alert(result.msg);
    AudioEngine.playSuccess();
    showImportResult(result);
    refreshAllUI();
};

window.importExcelContacts = async function (input) {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (!currentPlanConfig.enableCRM) return KetickModal.alert('Fungsi Import dikunci.');
    const result = await CRMModule.importFromExcel(file);
    if (!result.success) return KetickModal.alert(result.msg);
    showImportResult(result);
    refreshAllUI();
};

// ---------------- POS: DATA PELANGGAN ----------------
// No. telefon disemak dengan CRM semasa ditaip. Pelanggan baru boleh terus
// disimpan ke CRM dengan butang "Simpan ke CRM" (tak perlu tunggu transaksi).
let posAutoName = '';   // nama yang diisi automatik dari CRM (dibuang jika no. telefon berubah)
let phoneTimer = null;

const CUST_STATUS = {
    found: ['✓ Dalam CRM', 'text-lime border-lime/40 bg-lime/10'],
    changed: ['Nama berbeza dari CRM', 'text-orange border-orange/40 bg-orange/10'],
    new: ['Pelanggan baru', 'text-orange border-orange/40 bg-orange/10']
};

function setPosCustomerStatus(state) {
    const badge = $('pos-cust-status');
    const btn = $('pos-save-crm');
    if (!badge || !btn) return;
    if (!CUST_STATUS[state]) {
        $('pos-name')?.classList.remove('input-error');
        badge.classList.add('hidden');
        btn.classList.add('hidden');
        return;
    }
    const [text, cls] = CUST_STATUS[state];
    badge.className = `text-[8px] font-bold px-2 py-0.5 rounded-full border ${cls}`;
    badge.innerText = text;
    btn.innerText = '💾 Simpan ke CRM';
    btn.classList.toggle('hidden', state !== 'new');
    $('pos-name')?.classList.toggle('input-error', state === 'changed');
}

// Tolak nama yang berbeza dari CRM: medan nama merah + bergetar
function rejectPosName(crmName) {
    const el = $('pos-name');
    el.classList.add('input-error');
    el.classList.remove('shake');
    void el.offsetWidth; // ulang animasi
    el.classList.add('shake');
    el.focus();
    AudioEngine.playError();
    KetickModal.toast(`Nama tak sama dengan CRM: "${crmName}". Guna nama CRM atau tukar di tab CRM.`, 'error');
}

// Pakej tanpa CRM: data tetap disimpan, tapi hanya boleh dilihat selepas naik taraf
function upgradeNoteCRM() {
    if (currentPlanConfig.enableCRM) return;
    KetickModal.toast('Pelanggan disimpan. Naik taraf ke PREMIUM untuk lihat & guna data CRM.');
}

// Semak input semasa dengan CRM. fillName = isi nama bila pelanggan dijumpai.
function checkPosCustomer(fillName = true) {
    const phone = $('pos-phone').value.trim();
    const nameEl = $('pos-name');
    if (!isValidMyPhone(phone)) {
        setPosCustomerStatus(null);
        return null;
    }
    const found = CRMModule.findByPhone(phone);
    if (found) {
        if (fillName) {
            nameEl.value = found.name;
            posAutoName = found.name;
            if ($('pos-optin')) $('pos-optin').checked = found.optIn === true;
        }
        setPosCustomerStatus(nameEl.value.trim() === found.name ? 'found' : 'changed');
    } else {
        // Nombor bertukar selepas auto-isi -> buang nama pelanggan lama
        if (posAutoName && nameEl.value === posAutoName) nameEl.value = '';
        posAutoName = '';
        setPosCustomerStatus('new');
    }
    return found;
}

function resetPosCustomer() {
    $('pos-phone').value = '';
    $('pos-name').value = '';
    if ($('pos-optin')) $('pos-optin').checked = false;
    posAutoName = '';
    setPosCustomerStatus(null);
}

window.onPosPhoneInput = function () {
    clearTimeout(phoneTimer);
    phoneTimer = setTimeout(() => checkPosCustomer(true), 300);
};

window.onPosNameInput = function () {
    if ($('pos-phone').value.trim()) checkPosCustomer(false);
};

window.searchCustomer = function () {
    const phone = $('pos-phone').value.trim();
    if (!phone) return KetickModal.alert('Sila masukkan no telefon.');
    if (!isValidMyPhone(phone)) return KetickModal.alert('No. telefon tidak sah. Contoh: 0123456789');
    clearTimeout(phoneTimer);
    const found = checkPosCustomer(true);
    if (found) {
        KetickModal.toast(`Ditemui: ${found.name}`);
    } else {
        $('pos-name').focus();
        KetickModal.toast('Pelanggan baru. Taip nama & tekan Simpan ke CRM.', 'error');
    }
};

window.saveCustomerToCRM = function () {
    // Nama berbeza untuk no. telefon yang sama ditolak (tukar nama melalui Edit di tab CRM)
    const existing = CRMModule.findByPhone($('pos-phone').value);
    if (existing && existing.name !== $('pos-name').value.trim()) return rejectPosName(existing.name);
    const res = CRMModule.saveCustomer($('pos-name').value, $('pos-phone').value, { updateName: false, optIn: $('pos-optin')?.checked });
    if (!res.success) return KetickModal.alert(res.msg);
    if (res.isNew) upgradeNoteCRM();
    posAutoName = res.customer.name;
    checkPosCustomer(false);
    renderCRM();
    SyncModule.uploadData();
    AudioEngine.playSuccess();
    KetickModal.toast(res.isNew ? `${res.customer.name} disimpan ke CRM` : 'Nama pelanggan dikemaskini');
};

// ---------------- BUKU 555 ----------------
window.payBuku555 = async function (id) {
    if (!currentPlanConfig.enableBuku555) return KetickModal.alert('Pakej tidak menyokong Buku 555.');
    const d = Buku555Module.getDebts().find((x) => x.id === id);
    if (!d) return;
    const amt = await KetickModal.prompt(`Baki hutang ${d.name}: RM${money(d.amount)}\nMasukkan jumlah bayaran:`, money(d.amount));
    if (amt === null || amt === '') return;
    const res = Buku555Module.payDebt(id, amt);
    if (!res.success) return KetickModal.alert(res.msg);
    AudioEngine.playSuccess();
    KetickModal.toast(res.settled ? 'Hutang LANGSAI!' : `Baki: RM${money(res.remaining)}`);
    refreshAllUI();
};

window.remindDebt = function (id) {
    const d = Buku555Module.getDebts().find((x) => x.id === id);
    if (!d?.phone) return;
    const biz = SettingsModule.getBizInfo();
    const msg = `Salam ${d.name}, ini peringatan mesra dari ${biz.name}. Baki bil #${d.billNo} ialah RM${money(d.amount)}.` +
        (biz.accNo ? ` Bayaran boleh dibuat ke ${biz.bank} ${biz.accNo} (${biz.accName}).` : '') + ' Terima kasih.';
    window.open(`https://wa.me/${d.phone}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener');
};

// ---------------- POS / TRANSAKSI ----------------
window.addToCart = function (productId) {
    const res = POSModule.addItem(productId);
    if (!res.success) {
        AudioEngine.playError();
        return KetickModal.toast(res.msg, 'error');
    }
    AudioEngine.playBeep();
    refreshAllUI();
};

window.removeFromCart = function (index) {
    POSModule.removeItem(index);
    if (!POSModule.appliedKupon) $('pos-kupon').value = '';
    refreshAllUI();
};

let isProcessing = false; // elak tekan dua kali -> bil berganda
window.processTransaction = async function (type, printMethod = 'PDF') {
    if (isProcessing) return;
    if (!POSModule.cart.length) return KetickModal.alert('Troli kosong!');

    const phone = $('pos-phone').value.trim();
    let name = $('pos-name').value.trim();
    const payMethod = $('pos-payment-method').value;

    // Maklumat pelanggan TIDAK wajib (Walk-in). Hanya Hutang perlukan nama & telefon
    // (untuk rekod Buku 555 dan peringatan WA).
    if (payMethod === 'HUTANG' && (!phone || !name)) {
        return KetickModal.alert('Hutang perlukan Nama & No Telefon pelanggan.');
    }
    if (phone && !isValidMyPhone(phone)) return KetickModal.alert('No. telefon tidak sah. Contoh: 0123456789');
    const crmMatch = phone ? CRMModule.findByPhone(phone) : null;
    if (crmMatch && name && crmMatch.name !== name) return rejectPosName(crmMatch.name);
    if (crmMatch && !name) name = crmMatch.name; // no. dikenali, nama kosong -> guna nama CRM
    if (payMethod === 'HUTANG' && !currentPlanConfig.enableBuku555) {
        return KetickModal.alert('Pakej anda tidak menyokong HUTANG (Buku 555). Sila guna Tunai/Transfer.');
    }
    if (printMethod === 'BT' && !currentPlanConfig.enableBluetoothPrint) {
        return KetickModal.alert(`Cetak Bluetooth tidak tersedia untuk pakej ${currentPlanConfig.planName}. Sila guna PDF.`);
    }

    // Semak stok semula (stok mungkin berubah selepas item masuk troli)
    if (type === 'RECEIPT') {
        for (const line of POSModule.cart) {
            const p = InventoryModule.getById(line.id);
            if (!p || p.qty < line.qty) return KetickModal.alert(`Stok ${line.name} tidak mencukupi (baki ${p ? p.qty : 0}).`);
        }
    }

    isProcessing = true;
    try {
        // Pelanggan untuk bil (null = Walk-in). Jika ada nama + telefon, simpan ke CRM untuk
        // SEMUA pakej; pakej tanpa CRM dapat nota naik taraf. Nama CRM tidak pernah ditimpa.
        let customer = null;
        if (name || phone) {
            customer = { id: null, name, phone: phone ? formatMyPhone(phone) : '' };
            if (name && phone) {
                const crmResult = CRMModule.saveCustomer(name, phone, { updateName: false, optIn: $('pos-optin')?.checked });
                if (!crmResult.success) return KetickModal.alert(crmResult.msg);
                customer.id = crmResult.customer.id;
                if (crmResult.isNew) upgradeNoteCRM();
            }
        }

        const subtotal = POSModule.getSubtotal();
        let discount = 0;
        if (POSModule.appliedKupon) {
            const check = KuponModule.verifyKupon(POSModule.appliedKupon, subtotal);
            if (!check.valid) {
                POSModule.appliedKupon = null;
                refreshAllUI();
                return KetickModal.alert(`Kupon batal: ${check.msg}`);
            }
            discount = check.discount;
        }
        const total = round2(Math.max(0, subtotal - discount));
        const now = new Date();

        const trx = {
            billNo: POSModule.nextBillNo,
            createdAt: now.toISOString(),       // format standard (untuk laporan)
            date: now.toLocaleString('ms-MY'),  // paparan / keserasian lama
            items: POSModule.cart.map((l) => ({ ...l })),
            subtotal,
            discount,
            kupon: POSModule.appliedKupon,
            total,
            customer,
            paymentMethod: payMethod,
            type
        };

        if (!HistoryModule.saveTransaction(trx)) return KetickModal.alert('Gagal simpan transaksi (storan penuh).');

        if (type === 'RECEIPT') {
            InventoryModule.decrementStock(trx.items);
            if (trx.kupon) KuponModule.decrementKupon(trx.kupon);
            if (payMethod === 'HUTANG') Buku555Module.addDebt(customer, total, trx.billNo);
        }
        POSModule.incrementBillNo();

        const biz = SettingsModule.getBizInfo();
        if (printMethod === 'BT') {
            const pr = await PrinterModule.printReceipt(trx, biz);
            if (pr.success) KetickModal.toast(pr.msg);
            else if (await KetickModal.confirm(`${pr.msg}\n\nJana PDF sebagai ganti?`)) {
                BillingModule.generatePDF(trx, biz, currentPlanConfig);
            }
        } else {
            BillingModule.generatePDF(trx, biz, currentPlanConfig);
        }

        POSModule.clearCart();
        resetPosCustomer();
        $('pos-kupon').value = '';
        DocumentsModule.activeType = type; // tunjuk dokumen yang baru dibuat dalam senarai
        refreshAllUI();
        SyncModule.uploadData();
        AudioEngine.playSuccess();
        KetickModal.toast(`Bil #${trx.billNo} direkodkan!`);
    } finally {
        isProcessing = false;
    }
};

window.cancelBill = async function () {
    if (!POSModule.cart.length) return;
    if (await KetickModal.confirm('Batalkan transaksi ini?')) {
        POSModule.clearCart();
        $('pos-kupon').value = '';
        refreshAllUI();
        KetickModal.toast('Troli dibersihkan', 'error');
    }
};

window.reprintBill = function (billNo) {
    const trx = HistoryModule.getByBillNo(billNo);
    if (!trx) return KetickModal.alert('Rekod tidak dijumpai.');
    BillingModule.generatePDF(trx, SettingsModule.getBizInfo(), currentPlanConfig);
};

// ---------------- DOKUMEN JUALAN (Sebut Harga -> Invois -> Resit) ----------------
window.switchDocTab = function (type) {
    DocumentsModule.activeType = type;
    DocumentsModule.render('doc-list');
};

// Modal pilih cara bayaran semasa tukar Invois -> Resit. Pulang null jika batal.
function pickPaymentMethod(trx) {
    return new Promise((resolve) => {
        const modal = $('pay-modal');
        const sel = $('pay-modal-method');
        $('pay-modal-msg').innerText = `Invois #${trx.billNo} · RM ${money(trx.total)}\n${trx.customer?.name || 'Walk-in'}`;
        sel.value = ['TUNAI', 'QR PAY', 'TRANSFER'].includes(trx.paymentMethod) ? trx.paymentMethod : 'TUNAI';
        modal.classList.remove('hidden');
        setTimeout(() => sel.focus(), 50);

        const done = (value) => {
            modal.classList.add('hidden');
            document.removeEventListener('keydown', onKey);
            resolve(value);
        };
        const onKey = (e) => { if (e.key === 'Escape') done(null); };
        document.addEventListener('keydown', onKey);
        $('pay-modal-ok').onclick = () => done(sel.value);
        $('pay-modal-cancel').onclick = () => done(null);
    });
}

let isConverting = false; // elak tekan dua kali -> dokumen berganda
window.convertDocument = async function (billNo) {
    if (isConverting) return;
    const src = HistoryModule.getByBillNo(billNo);
    if (!src) return KetickModal.alert('Dokumen tidak dijumpai.');
    if (src.convertedTo) return KetickModal.alert(`Dokumen ini sudah ditukar ke #${src.convertedTo}.`);

    const type = src.type || 'RECEIPT';
    let paymentMethod = null;
    if (type === 'QUOTATION') {
        const msg = DocumentsModule.isQuoteExpired(src)
            ? `Sebut Harga #${src.billNo} sudah melebihi 14 hari. Harga mungkin sudah berubah.\n\nTeruskan tukar ke Invois?`
            : `Tukar Sebut Harga #${src.billNo} (RM ${money(src.total)}) kepada Invois?`;
        if (!(await KetickModal.confirm(msg))) return;
    } else if (type === 'INVOICE') {
        paymentMethod = await pickPaymentMethod(src);
        if (!paymentMethod) return;
    } else {
        return;
    }

    isConverting = true;
    try {
        const res = DocumentsModule.convert(billNo, { paymentMethod });
        if (!res.success) {
            AudioEngine.playError();
            return KetickModal.alert(res.msg);
        }
        BillingModule.generatePDF(res.trx, SettingsModule.getBizInfo(), currentPlanConfig);
        DocumentsModule.activeType = res.trx.type;
        refreshAllUI();
        SyncModule.uploadData();
        AudioEngine.playSuccess();
        KetickModal.toast(`${DocumentsModule.label(res.trx.type)} #${res.trx.billNo} dicipta`);
    } finally {
        isConverting = false;
    }
};

// ---------------- SEJARAH ----------------
let searchTimer = null;
window.filterHistory = () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => HistoryModule.render('history-list', currentPlanConfig, $('history-search')?.value), 200);
};

// ---------------- LHDN ----------------
window.deleteExpense = async function (id) {
    if (!(await KetickModal.confirm('Padam perbelanjaan ini?'))) return;
    LHDNModule.deleteExpense(id);
    KetickModal.toast('Rekod dipadam', 'error');
    refreshAllUI();
};

window.saveNewExpense = async function () {
    if (!currentPlanConfig.enableLHDN) return KetickModal.alert('Modul LHDN dikunci.');
    const desc = $('exp-desc').value;
    const amount = $('exp-amount').value;
    const cat = $('exp-cat').value;
    const file = $('exp-img')?.files?.[0]; // BUG LAMA: #exp-img tiada dalam HTML -> crash

    let img = null;
    if (file) {
        try { img = await compressImage(file, 600, 0.5); }
        catch (e) { return KetickModal.alert(e.message); }
    }
    const res = LHDNModule.saveExpense(desc, amount, cat, img);
    if (!res.success) return KetickModal.alert(res.msg);
    AudioEngine.playSuccess();
    KetickModal.toast('Perbelanjaan direkodkan!');
    $('lhdn-expense-form').reset();
    refreshAllUI();
};

window.generateTaxReport = async function (type) {
    if (!currentPlanConfig.enableLHDN) return KetickModal.alert('Fungsi Export LHDN dikunci.');
    const now = new Date();
    const def = type === 'MONTH' ? `${String(now.getMonth() + 1).padStart(2, '0')}-${now.getFullYear()}` : String(now.getFullYear());
    const val = await KetickModal.prompt(type === 'MONTH' ? 'Bulan (MM-YYYY):' : 'Tahun (YYYY):', def);
    if (!val) return;
    const res = LHDNModule.downloadTaxReport(type, val);
    if (!res.success) return KetickModal.alert(res.msg);
    KetickModal.toast(`Laporan: ${res.sales} jualan, ${res.expenses} belanja`);
};

window.generateEInvoiceJSON = function (billNo) {
    if (!currentPlanConfig.enableLHDN) return KetickModal.alert('E-Invois tersedia untuk pakej LEGEND.');
    const res = LHDNModule.generateEInvoiceJSON(billNo);
    if (!res.success) KetickModal.alert(res.msg);
};

// ---------------- WA BLAST (MOD BARISAN) ----------------
// Satu pelanggan pada satu masa. Setiap "Hantar" ialah klik pengguna -> tiada popup disekat,
// tiada automasi yang melanggar terma WhatsApp.
function renderBlast() {
    if (!currentPlanConfig.enableWABlast || !$('wablast-panel')) return;
    $('blast-today').innerText = `Hari ini: ${WABlastModule.sentToday()}/${WABlastModule.getCap()}`;
    const cur = WABlastModule.current();
    const active = !!cur?.item;
    $('blast-setup').classList.toggle('hidden', active);
    $('blast-queue').classList.toggle('hidden', !active);

    if (!active) {
        if (cur && !cur.item) { // barisan habis
            KetickModal.toast(`Barisan selesai: ${cur.q.sent} dihantar, ${cur.q.skipped} dilangkau`);
            WABlastModule.clearQueue();
        }
        const seg = $('blast-segment');
        if (!seg.options.length) seg.innerHTML = Object.entries(SEGMENTS).map(([k, v]) => `<option value="${k}">${escapeHTML(v)}</option>`).join('');
        const kup = $('blast-kupon');
        const prevKup = kup.value;
        kup.innerHTML = '<option value="">Tiada kupon</option>' + KuponModule.getKupons().filter((k) => toNum(k.qty) > 0)
            .map((k) => `<option value="${escapeHTML(k.code)}">Kupon: ${escapeHTML(k.code)}</option>`).join('');
        kup.value = prevKup;
        $('blast-cap').value = WABlastModule.getCap();
        updateBlastPreview();
        return;
    }

    const { q, item, text } = cur;
    $('blast-progress').innerText = `${q.pos + 1} / ${q.items.length}`;
    $('blast-counts').innerText = `✓${q.sent} · ⤼${q.skipped}`;
    $('blast-bar').style.width = `${Math.round((q.pos / q.items.length) * 100)}%`;
    $('blast-cur-name').innerText = item.name;
    $('blast-cur-phone').innerText = item.phone;
    $('blast-cur-text').innerText = text;
}

window.updateBlastPreview = function () {
    const segment = $('blast-segment').value || 'all';
    const sum = WABlastModule.targetSummary(segment);
    $('blast-target-info').innerText =
        `${sum.targets} pelanggan layak dalam segmen ini. Hanya pelanggan yang pernah beli atau setuju terima promosi dihantar` +
        (sum.stopped ? ` (${sum.stopped} STOP dikecualikan).` : '.');
    const msg = $('blast-msg').value.trim();
    const pv = $('blast-preview');
    pv.classList.toggle('hidden', !msg);
    if (msg) {
        pv.innerText = 'Contoh: ' + WABlastModule.previewText(msg, { name: 'Aminah', kedai: SettingsModule.getBizInfo().name, kupon: $('blast-kupon').value });
    }
};

window.saveBlastCap = function () {
    $('blast-cap').value = WABlastModule.setCap($('blast-cap').value);
    renderBlast();
};

window.startBlastQueue = async function () {
    if (!currentPlanConfig.enableWABlast) return KetickModal.alert('WA Blast dikunci.');
    const message = $('blast-msg').value.trim();
    if (!message) return KetickModal.alert('Isi mesej terlebih dahulu.');
    const kupon = $('blast-kupon').value;
    if (message.includes('[KUPON]') && !kupon) return KetickModal.alert('Mesej guna [KUPON]. Sila pilih kupon.');
    const segment = $('blast-segment').value || 'all';
    const count = WABlastModule.getTargets(segment).length;
    if (!count) return KetickModal.alert('Tiada pelanggan layak dalam segmen ini.');
    const left = WABlastModule.remainingToday();
    if (!(await KetickModal.confirm(`Mula barisan untuk ${count} pelanggan?\nBaki had hari ini: ${left}. Selebihnya boleh disambung esok.`))) return;
    WABlastModule.createQueue({ message, segment, kupon, kedai: SettingsModule.getBizInfo().name });
    renderBlast();
};

window.blastSend = function () {
    const r = WABlastModule.send();
    if (r.blocked) return KetickModal.alert(`Had ${WABlastModule.getCap()} mesej sehari dicapai. Sambung esok untuk lindungi nombor anda.`);
    if (r.link) window.open(r.link, '_blank', 'noopener');
    renderBlast();
};

window.blastSkip = function () { WABlastModule.skip(); renderBlast(); };

window.blastStop = async function () {
    const cur = WABlastModule.current();
    if (!cur?.item) return;
    if (!(await KetickModal.confirm(`Tanda ${cur.item.name} sebagai STOP? Pelanggan ini tidak akan menerima blast lagi.`))) return;
    WABlastModule.stopCurrent();
    refreshAllUI();
};

window.blastEnd = async function () {
    if (!(await KetickModal.confirm('Tamatkan barisan ini? Pelanggan yang belum dihantar akan dibuang dari barisan.'))) return;
    WABlastModule.clearQueue();
    renderBlast();
};

// ---------------- BORANG INVENTORI ----------------
function setupEventListeners() {
    const form = $('add-product-form');
    if (!form) return;
    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const data = {
            name: $('p-name').value,
            desc: $('p-desc').value,
            price: $('p-price').value,
            qty: $('p-qty').value
        };
        const file = $('p-img').files?.[0];
        if (file) {
            try { data.img = await compressImage(file); }
            catch (err) { return KetickModal.alert(err.message); }
        }

        let res;
        if (window.editingProductId) {
            res = InventoryModule.updateProduct(window.editingProductId, data);
        } else {
            data.img = data.img || PLACEHOLDER_IMG;
            res = InventoryModule.addProduct(data, currentPlanConfig);
        }
        // BUG LAMA: toast "berjaya" keluar walaupun had pakej menghalang
        if (!res.success) return KetickModal.alert(res.msg);

        KetickModal.toast(window.editingProductId ? 'Produk dikemaskini!' : 'Stok baru ditambah!');
        window.cancelEditInventory();
        refreshAllUI();
        SyncModule.uploadData();
    });
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initApp);
else initApp();
