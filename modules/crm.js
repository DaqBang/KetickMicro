import { Storage, uid, formatMyPhone, isValidMyPhone } from './utils.js';

const KEY = 'ketick_crm';

export { formatMyPhone };

export const CRMModule = {
    getCustomers: () => Storage.get(KEY, []),
    saveCustomers: (data) => Storage.set(KEY, data),

    // Cari ikut no telefon (format dulu — dulu "012..." tak jumpa "6012...")
    findByPhone(phone) {
        const p = formatMyPhone(phone);
        return CRMModule.getCustomers().find((c) => c.phone === p) || null;
    },

    saveCustomer(name, phone) {
        const cleanName = String(name || '').trim();
        const formattedPhone = formatMyPhone(phone);
        if (!cleanName) return { success: false, msg: 'Nama pelanggan wajib diisi.' };
        if (!isValidMyPhone(formattedPhone)) return { success: false, msg: 'No. telefon tidak sah. Contoh: 0123456789' };

        const customers = CRMModule.getCustomers();
        const existing = customers.find((c) => c.phone === formattedPhone);
        if (existing) {
            existing.name = cleanName;
            CRMModule.saveCustomers(customers);
            return { success: true, customer: existing, isNew: false, msg: 'Data pelanggan dikemaskini.' };
        }

        const newCust = { id: uid(), name: cleanName, phone: formattedPhone, points: 0, createdAt: new Date().toISOString() };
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
        c[idx].name = name;
        c[idx].phone = phone;
        CRMModule.saveCustomers(c);
        return { success: true };
    },

    deleteCustomer(id) {
        CRMModule.saveCustomers(CRMModule.getCustomers().filter((x) => x.id !== id));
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
                    const rows = XLSX.utils.sheet_to_json(sheet);
                    let count = 0;
                    rows.forEach((row) => {
                        const phone = row.Phone || row.Telefon || row.NoTel || row['No Tel'];
                        const name = row.Name || row.Nama;
                        if (phone && name && CRMModule.saveCustomer(String(name), String(phone)).success) count++;
                    });
                    resolve({ success: true, count });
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
            let count = 0;
            contacts.forEach((c) => {
                if (c.tel?.length && c.name?.length && CRMModule.saveCustomer(c.name[0], c.tel[0]).success) count++;
            });
            return { success: true, count };
        } catch (ex) {
            return { success: false, msg: 'Akses kenalan ditolak atau dibatalkan.' };
        }
    }
};
