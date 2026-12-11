import { Storage, PLACEHOLDER_IMG } from './utils.js';

export const BIZ_KEY = 'ketick_biz_info';

const DEFAULTS = {
    name: 'KETICK BUSINESS',
    ssm: '',
    address: 'Alamat Kedai Anda',
    phone: '012-3456789',
    bank: 'MAYBANK',
    accNo: '1234567890',
    accName: 'NAMA PEMILIK',
    footer: 'Terima kasih. Sila datang lagi!',
    logo: PLACEHOLDER_IMG
};

const FIELD_MAP = {
    'biz-name': 'name',
    'biz-ssm': 'ssm',
    'biz-address': 'address',
    'biz-phone': 'phone',
    'biz-bank': 'bank',
    'biz-acc-no': 'accNo',
    'biz-acc-name': 'accName',
    'biz-footer': 'footer'
};

export const SettingsModule = {
    // Nota "simpan nombor kami" di resit: pelanggan yang simpan nombor kedai kurang
    // berkemungkinan report mesej WA sebagai spam. Kosong jika no. telefon belum diisi.
    savePhoneNote(biz = SettingsModule.getBizInfo()) {
        const phone = String(biz?.phone || '').trim();
        if (!phone || phone === DEFAULTS.phone) return '';
        return `Simpan no. kami ${phone} untuk info & promosi.`;
    },

    getBizInfo() {
        const info = { ...DEFAULTS, ...Storage.get(BIZ_KEY, {}) };
        // Logo lama via.placeholder.com dah mati
        if (!info.logo || String(info.logo).includes('via.placeholder.com')) info.logo = PLACEHOLDER_IMG;
        return info;
    },

    saveBizInfo(data) {
        return Storage.set(BIZ_KEY, { ...SettingsModule.getBizInfo(), ...data });
    },

    // Baca borang -> objek
    readForm() {
        const data = {};
        for (const [id, key] of Object.entries(FIELD_MAP)) {
            const el = document.getElementById(id);
            if (el) data[key] = el.value.trim();
        }
        const logo = document.getElementById('logo-preview');
        if (logo) data.logo = logo.src;
        return data;
    },

    loadToForm() {
        const info = SettingsModule.getBizInfo();
        for (const [id, key] of Object.entries(FIELD_MAP)) {
            const el = document.getElementById(id);
            if (el) el.value = info[key] || '';
        }
        const logo = document.getElementById('logo-preview');
        if (logo) logo.src = info.logo;
    },

    hasCustomLogo() {
        return String(SettingsModule.getBizInfo().logo).startsWith('data:image/jpeg') ||
               String(SettingsModule.getBizInfo().logo).startsWith('data:image/png');
    }
};
