import { Storage, uid, formatMyPhone, isValidMyPhone } from './utils.js';

const KEY = 'ketick_crm';
const JAIL_KEY = 'ketick_jail'; // senarai opt-out WA Blast (dikongsi dengan wablast.js)

// Header Excel dinormalkan: huruf kecil, buang simbol/ruang ("No. Tel" -> "notel")
const normKey = (k) => String(k).toLowerCase().replace(/[^a-z0-9]/g, '');
const NAME_COLS = ['nama', 'name', 'namapelanggan', 'customer', 'customername', 'pelanggan'];
const PHONE_COLS = ['phone', 'telefon', 'notel', 'notelefon', 'nophone', 'tel', 'handphone', 'hp', 'nohp', 'mobile', 'phonenumber'];
const pickCol = (row, cols) => {
    for (const [k, v] of Object.entries(row)) if (cols.includes(normKey(k)) && String(v ?? '').trim()) return v;
    return null;
};

export { formatMyPhone };

export const CRMModule = {
    getCustomers: () => Storage.get(KEY, []),
    saveCustomers: (data) => Storage.set(KEY, data),

    // Cari ikut no telefon (format dulu — dulu "012..." tak jumpa "6012...")
    findByPhone(phone) {
        const p = formatMyPhone(phone);
        return CRMModule.getCustomers().find((c) => c.phone === p) || null;
    },

    // opts.updateName = false: jika no. telefon sudah wujud, nama dalam CRM TIDAK ditukar
    // (elak typo di POS / import menimpa nama pelanggan secara senyap)
    saveCustomer(name, phone, opts = {}) {
        // opts.optIn = true: pelanggan setuju terima promosi (tidak pernah ditukar ke false di sini)
        const { updateName = true, optIn = false } = opts;
        const cleanName = String(name || '').trim();
        const formattedPhone = formatMyPhone(phone);
        if (!cleanName) return { success: false, msg: 'Nama pelanggan wajib diisi.' };
        if (!isValidMyPhone(formattedPhone)) return { success: false, msg: 'No. telefon tidak sah. Contoh: 0123456789' };

        const customers = CRMModule.getCustomers();
        const existing = customers.find((c) => c.phone === formattedPhone);
        if (existing) {
            if (optIn && existing.optIn !== true) {
                existing.optIn = true;
                CRMModule.saveCustomers(customers);
            }
            if (!updateName || existing.name === cleanName) {
                return { success: true, customer: existing, isNew: false, msg: 'Pelanggan sedia ada.' };
            }
            existing.name = cleanName;
            CRMModule.saveCustomers(customers);
            return { success: true, customer: existing, isNew: false, msg: 'Data pelanggan dikemaskini.' };
        }

        const newCust = { id: uid(), name: cleanName, phone: formattedPhone, points: 0, optIn: !!optIn, createdAt: new Date().toISOString() };
        customers.push(newCust);
        CRMModule.saveCustomers(customers);
        return { success: true, customer: newCust, isNew: true, msg: 'Berjaya daftar.' };
    },

    updateCustomerDetails(id, newName, newPhone) {
        const name = String(newName || '').trim();
        const phone = formatMyPhone(newPhone);
        if (!name || !isValidMyPhone(phone)) return { success: false, msg: 'Nama atau no. telefon tidak sah.' };
        const c = CRMModule.getCustomers();
        if (c.some((x) => x.phone === phone && x.id !== id)) return { success: false, msg: 'No. telefon sudah digunakan pelanggan lain.' };
        const idx = c.findIndex((x) => x.id === id);
        if (idx < 0) return { success: false, msg: 'Pelanggan tidak dijumpai.' };
        const oldPhone = c[idx].phone;
        c[idx].name = name;
        c[idx].phone = phone;
        CRMModule.saveCustomers(c);
        // Pindahkan status opt-out (STOP) ke nombor baru supaya pelanggan tak kena blast semula
        if (oldPhone !== phone) {
            const jail = Storage.get(JAIL_KEY, []);
            if (jail.includes(oldPhone)) {
                Storage.set(JAIL_KEY, [...new Set(jail.map((p) => (p === oldPhone ? phone : p)))]);
            }
        }
        return { success: true };
    },

    // Togol persetujuan terima promosi WA. Pulangkan nilai baru.
    toggleOptIn(id) {
        const c = CRMModule.getCustomers();
        const x = c.find((v) => v.id === id);
        if (!x) return null;
        x.optIn = x.optIn !== true;
        CRMModule.saveCustomers(c);
        return x.optIn;
    },

    // Nota: status opt-out (jail) sengaja TIDAK dibuang bila pelanggan dipadam,
    // supaya jika nombor sama didaftar semula, permintaan STOP masih dihormati.
    deleteCustomer(id) {
        CRMModule.saveCustomers(CRMModule.getCustomers().filter((x) => x.id !== id));
    },

    // Import pukal: satu baca + satu tulis (dulu setiap baris tulis semula seluruh senarai).
    // Nama pelanggan sedia ada tidak ditimpa. Pulangkan { added, existing, failed }.
    importMany(entries) {
        const customers = CRMModule.getCustomers();
        const byPhone = new Map(customers.map((c) => [c.phone, c]));
        let added = 0, existing = 0, failed = 0;
        for (const { name, phone } of entries) {
            const cleanName = String(name || '').trim();
            const p = formatMyPhone(phone);
            if (!cleanName || !isValidMyPhone(p)) { failed++; continue; }
            if (byPhone.has(p)) { existing++; continue; }
            const c = { id: uid(), name: cleanName, phone: p, points: 0, createdAt: new Date().toISOString() };
            customers.push(c);
            byPhone.set(p, c);
            added++;
        }
        if (added) CRMModule.saveCustomers(customers);
        return { added, existing, failed };
    },

    importFromExcel(file) {
        return new Promise((resolve) => {
            if (!window.XLSX) return resolve({ success: false, msg: 'Library Excel gagal dimuatkan. Semak internet.' });
            const reader = new FileReader();
            reader.onerror = () => resolve({ success: false, msg: 'Gagal membaca fail.' });
            reader.onload = (e) => {
                try {
                    const workbook = XLSX.read(new Uint8Array(e.target.result), { type: 'array' });
                    const sheet = workbook.Sheets[workbook.SheetNames[0]];
                    // raw:false = nombor dibaca sebagai teks (kekalkan 0 di depan jika sel format teks)
                    const rows = XLSX.utils.sheet_to_json(sheet, { raw: false, defval: '' });
                    if (!rows.length) return resolve({ success: false, msg: 'Fail kosong.' });
                    const headers = Object.keys(rows[0]).map(normKey);
                    if (!headers.some((h) => NAME_COLS.includes(h)) || !headers.some((h) => PHONE_COLS.includes(h))) {
                        return resolve({ success: false, msg: 'Lajur Nama & Telefon tidak dijumpai. Guna header "Nama" dan "Telefon".' });
                    }
                    const res = CRMModule.importMany(rows.map((row) => ({
                        name: pickCol(row, NAME_COLS),
                        phone: pickCol(row, PHONE_COLS)
                    })));
                    resolve({ success: true, ...res, count: res.added });
                } catch (err) {
                    resolve({ success: false, msg: 'Format fail tidak sah. Perlu lajur Nama & Telefon.' });
                }
            };
            reader.readAsArrayBuffer(file);
        });
    },

    async importFromContacts() {
        // Web Contact Picker API (Chrome Android sahaja)
        if (!('contacts' in navigator && 'ContactsManager' in window)) {
            return { success: false, msg: 'Browser tidak menyokong fungsi ini (Guna Google Chrome di Android).' };
        }
        try {
            const contacts = await navigator.contacts.select(['name', 'tel'], { multiple: true });
            const res = CRMModule.importMany(contacts.map((c) => ({
                name: c.name?.[0],
                // Ambil nombor pertama yang sah (kenalan boleh ada beberapa nombor)
                phone: (c.tel || []).find((t) => isValidMyPhone(t)) || c.tel?.[0]
            })));
            return { success: true, ...res, count: res.added };
        } catch (ex) {
            return { success: false, msg: 'Akses kenalan ditolak atau dibatalkan.' };
        }
    }
};
