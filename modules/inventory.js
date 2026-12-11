import { Storage, toNum, toInt, uid, escapeHTML, money, safeImg, PLACEHOLDER_IMG } from './utils.js';

const KEY = 'ketick_products';

// Pastikan harga & kuantiti sentiasa NOMBOR (dulu disimpan sebagai string -> total jadi "05.003")
const normalize = (p) => ({
    ...p,
    name: String(p.name || '').trim(),
    desc: String(p.desc || ''),
    price: Math.max(0, toNum(p.price)),
    qty: Math.max(0, toInt(p.qty)),
    img: p.img || PLACEHOLDER_IMG
});

export const InventoryModule = {
    getProducts() {
        return Storage.get(KEY, []).map(normalize);
    },
    saveProducts(products) {
        return Storage.set(KEY, products.map(normalize));
    },
    getById(id) {
        return this.getProducts().find((p) => p.id === id) || null;
    },

    validate(data) {
        if (!String(data.name || '').trim()) return 'Nama produk wajib diisi.';
        if (!Number.isFinite(parseFloat(data.price)) || parseFloat(data.price) < 0) return 'Harga tidak sah.';
        if (!Number.isFinite(parseInt(data.qty, 10)) || parseInt(data.qty, 10) < 0) return 'Kuantiti tidak sah.';
        return null;
    },

    addProduct(data, planConfig) {
        const err = this.validate(data);
        if (err) return { success: false, msg: err };

        const products = this.getProducts();
        // Gatekeeper pakej (Infinity = tiada had)
        if (planConfig && Number.isFinite(planConfig.maxProducts) && products.length >= planConfig.maxProducts) {
            return { success: false, msg: `Pakej ${planConfig.planName} terhad kepada ${planConfig.maxProducts} produk. Sila naik taraf pakej.` };
        }
        const product = normalize({ ...data, id: uid() });
        products.push(product);
        if (!this.saveProducts(products)) return { success: false, msg: 'Storan penuh. Cuba gambar lebih kecil.' };
        return { success: true, product };
    },

    updateProduct(id, data) {
        const err = this.validate(data);
        if (err) return { success: false, msg: err };
        const products = this.getProducts();
        const idx = products.findIndex((p) => p.id === id);
        if (idx < 0) return { success: false, msg: 'Produk tidak dijumpai.' };
        products[idx] = normalize({ ...products[idx], ...data, id });
        if (!this.saveProducts(products)) return { success: false, msg: 'Storan penuh.' };
        return { success: true, product: products[idx] };
    },

    deleteProduct(id) {
        this.saveProducts(this.getProducts().filter((p) => p.id !== id));
    },

    // Tolak stok ikut kuantiti sebenar setiap baris troli
    decrementStock(items) {
        const products = this.getProducts();
        items.forEach((it) => {
            const p = products.find((x) => x.id === it.id);
            if (p) p.qty = Math.max(0, p.qty - toInt(it.qty, 1));
        });
        this.saveProducts(products);
    },

    renderList(containerId) {
        const container = document.getElementById(containerId);
        if (!container) return;
        const products = this.getProducts();

        if (products.length === 0) {
            container.innerHTML = `
                <div class="flex flex-col items-center justify-center py-10 opacity-30">
                    <svg class="w-14 h-14 text-indigo mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4"></path>
                    </svg>
                    <p class="text-[10px] font-mono text-gray-400 uppercase tracking-widest">Tiada Rekod Inventori</p>
                </div>`;
            return;
        }

        container.innerHTML = products.map((p) => `
            <div class="bg-darkCard p-3 rounded-xl border border-darkBorder mb-2 flex gap-3 shadow-sm items-center">
                <img src="${escapeHTML(safeImg(p.img))}" alt="" loading="lazy" class="w-12 h-12 rounded-lg object-cover border border-darkBorder">
                <div class="flex-1 min-w-0">
                    <div class="font-bold text-xs text-white truncate">${escapeHTML(p.name)}</div>
                    ${p.desc ? `<div class="text-[9px] text-gray-500 truncate">${escapeHTML(p.desc)}</div>` : ''}
                    <div class="text-[10px] text-lime font-mono mt-1">RM ${money(p.price)}</div>
                </div>
                <div class="text-right flex flex-col items-end gap-2">
                    <div class="text-[10px] font-bold font-mono ${p.qty > 5 ? 'text-gray-400' : 'text-orange bg-orange/10 px-2 py-0.5 rounded'}">${p.qty} unit</div>
                    <div class="flex gap-2">
                        <button onclick="window.editInventory(${p.id})" class="text-[8px] bg-white/10 text-white px-3 py-1 rounded hover:bg-white/20 transition uppercase tracking-widest">Edit</button>
                        <button onclick="window.deleteInventoryProduct(${p.id})" class="text-[8px] text-orange hover:text-red-500 transition uppercase tracking-widest px-2 py-1">Padam</button>
                    </div>
                </div>
            </div>
        `).join('');
    }
};
