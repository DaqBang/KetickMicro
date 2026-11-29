import { Storage, toNum, toInt, uid, round2 } from './utils.js';

const KEY = 'ketick_kupon';
const cleanCode = (c) => String(c || '').trim().toUpperCase();

export const KuponModule = {
    getKupons: () => Storage.get(KEY, []),
    saveKupons: (data) => Storage.set(KEY, data),

    validate(data, ignoreId = null) {
        const code = cleanCode(data.code);
        if (!code) return 'Kod kupon wajib diisi.';
        if (!/^[A-Z0-9_-]{2,20}$/.test(code)) return 'Kod hanya huruf/nombor (2-20 aksara).';
        const value = toNum(data.value, NaN);
        if (!Number.isFinite(value) || value <= 0) return 'Nilai diskaun mesti lebih dari 0.';
        if (data.type === 'PERCENT' && value > 100) return 'Diskaun peratus maksimum 100%.';
        if (toInt(data.qty, NaN) < 1 || !Number.isFinite(toInt(data.qty, NaN))) return 'Had kuantiti minimum 1.';
        const dup = KuponModule.getKupons().find((k) => k.code === code && k.id !== ignoreId);
        if (dup) return `Kod ${code} sudah wujud.`;
        return null;
    },

    addKupon(data) {
        const err = KuponModule.validate(data);
        if (err) return { success: false, msg: err };
        const k = KuponModule.getKupons();
        k.push({
            id: uid(),
            code: cleanCode(data.code),
            type: data.type === 'FIXED' ? 'FIXED' : 'PERCENT',
            value: toNum(data.value),
            minSpend: Math.max(0, toNum(data.minSpend)),
            qty: toInt(data.qty),
            used: 0
        });
        KuponModule.saveKupons(k);
        return { success: true };
    },

    updateKupon(id, data) {
        const err = KuponModule.validate(data, id);
        if (err) return { success: false, msg: err };
        const k = KuponModule.getKupons();
        const idx = k.findIndex((x) => x.id === id);
        if (idx < 0) return { success: false, msg: 'Kupon tidak dijumpai.' };
        // BUG LAMA: kod tidak di-uppercase semasa edit -> kupon tak boleh dituntut
        k[idx] = {
            ...k[idx],
            code: cleanCode(data.code),
            type: data.type === 'FIXED' ? 'FIXED' : 'PERCENT',
            value: toNum(data.value),
            minSpend: Math.max(0, toNum(data.minSpend)),
            qty: toInt(data.qty)
        };
        KuponModule.saveKupons(k);
        return { success: true };
    },

    deleteKupon(id) {
        KuponModule.saveKupons(KuponModule.getKupons().filter((x) => x.id !== id));
    },

    verifyKupon(code, subtotal) {
        const k = KuponModule.getKupons().find((x) => x.code === cleanCode(code));
        if (!k) return { valid: false, msg: 'Kupon tidak wujud.' };
        if (k.qty <= 0) return { valid: false, msg: 'Kupon telah habis ditebus.' };
        const min = toNum(k.minSpend);
        if (subtotal < min) return { valid: false, msg: `Belanja minimum ialah RM${min.toFixed(2)}.` };

        let disc = k.type === 'PERCENT' ? subtotal * (toNum(k.value) / 100) : toNum(k.value);
        disc = round2(Math.min(disc, subtotal)); // diskaun tak boleh melebihi subtotal
        return { valid: true, discount: disc, kupon: k };
    },

    decrementKupon(code) {
        const k = KuponModule.getKupons();
        const target = k.find((x) => x.code === cleanCode(code));
        if (target && target.qty > 0) {
            target.qty -= 1;
            target.used = toInt(target.used) + 1;
            KuponModule.saveKupons(k);
        }
    }
};
