import { Storage } from './utils.js';
import { CRMModule } from './crm.js';

const JAIL_KEY = 'ketick_jail';

const buildMessage = (template, name) => {
    const code = WABlastModule.generateKetickCode();
    // split/join = ganti SEMUA [NAMA] (dulu .replace hanya ganti yang pertama)
    const body = String(template).split('[NAMA]').join(name);
    return `${body}\n\nBalas STOP untuk berhenti.\n\nRef: ${code}`;
};

export const WABlastModule = {
    getJail: () => Storage.get(JAIL_KEY, []),
    isJailed: (phone) => WABlastModule.getJail().includes(phone),

    // Dulu hanya boleh tambah; sekarang toggle (STOP <-> AKTIF)
    toggleJail(phone) {
        const jail = WABlastModule.getJail();
        const idx = jail.indexOf(phone);
        if (idx > -1) jail.splice(idx, 1);
        else jail.push(phone);
        Storage.set(JAIL_KEY, jail);
        return idx === -1; // true = kini dalam jail
    },
    addToJail(phone) {
        if (!WABlastModule.isJailed(phone)) WABlastModule.toggleJail(phone);
    },

    generateKetickCode() {
        const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
        const buf = new Uint32Array(19);
        crypto.getRandomValues(buf);
        return 'KETICK' + Array.from(buf, (n) => chars[n % chars.length]).join('');
    },

    getTargets() {
        const jail = WABlastModule.getJail();
        return CRMModule.getCustomers().filter((c) => c.phone && !jail.includes(c.phone));
    },

    // 1. SEMI-AUTO (wa.me)
    generateBlastLinks(message) {
        return WABlastModule.getTargets().map((c) => ({
            name: c.name,
            phone: c.phone,
            link: `https://wa.me/${c.phone}?text=${encodeURIComponent(buildMessage(message, c.name))}`
        }));
    },

    // 2. TURBO (web.whatsapp.com - Kiwi Browser + Extension)
    generateTurboLinks(message) {
        return WABlastModule.getTargets().map((c) => ({
            name: c.name,
            phone: c.phone,
            link: `https://web.whatsapp.com/send?phone=${c.phone}&text=${encodeURIComponent(buildMessage(message, c.name))}`
        }));
    }
};
