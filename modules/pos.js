import { InventoryModule } from './inventory.js';
import { KuponModule } from './kupon.js';
import { Storage, toInt, round2, money, escapeHTML, safeImg } from './utils.js';

const BILL_KEY = 'ketick_bill_no';

export const POSModule = {
    // Baris troli: { id, name, price, qty }  (dulu setiap unit = 1 baris berasingan)
    cart: [],
    appliedKupon: null,

    get nextBillNo() {
        return toInt(Storage.getRaw(BILL_KEY), 1001) || 1001;
    },

    incrementBillNo() {
        Storage.setRaw(BILL_KEY, this.nextBillNo + 1);
    },

    // Tambah ke troli. Semak stok tolak apa yang sudah ada dalam troli (elak terjual lebih)
    addItem(productId) {
        const p = InventoryModule.getById(productId);
        if (!p) return { success: false, msg: 'Produk tidak dijumpai.' };
        const line = this.cart.find((l) => l.id === p.id);
        const inCart = line ? line.qty : 0;
        if (inCart >= p.qty) return { success: false, msg: p.qty <= 0 ? 'Stok Habis!' : `Stok ${p.name} tinggal ${p.qty} unit sahaja.` };
        if (line) line.qty++;
        else this.cart.push({ id: p.id, name: p.name, price: p.price, qty: 1 });
        return { success: true, product: p };
    },

    // Kurang 1 unit; buang baris bila 0
    removeItem(index) {
        const line = this.cart[index];
        if (!line) return;
        line.qty--;
        if (line.qty <= 0) this.cart.splice(index, 1);
        if (this.cart.length === 0) this.appliedKupon = null;
    },

    clearCart() {
        this.cart = [];
        this.appliedKupon = null;
    },

    getSubtotal() {
        return round2(this.cart.reduce((sum, l) => sum + l.price * l.qty, 0));
    },

    // Diskaun dikira semula setiap kali (dulu nilai lama kekal bila troli berubah)
    getDiscount() {
        if (!this.appliedKupon) return 0;
        const check = KuponModule.verifyKupon(this.appliedKupon, this.getSubtotal());
        return check.valid ? check.discount : 0;
    },

    getTotal() {
        return round2(Math.max(0, this.getSubtotal() - this.getDiscount()));
    },

    renderPOSSelect(containerId) {
        const container = document.getElementById(containerId);
        if (!container) return;
        const products = InventoryModule.getProducts();

        if (products.length === 0) {
            container.innerHTML = `
                <div class="col-span-3 flex flex-col items-center justify-center py-6 opacity-30">
                    <p class="text-[10px] font-mono text-gray-400 uppercase tracking-widest">Tiada Produk Dalam Stok</p>
                </div>`;
            return;
        }

        container.innerHTML = products.map((p) => {
            const inCart = this.cart.find((l) => l.id === p.id)?.qty || 0;
            const left = p.qty - inCart;
            const out = left <= 0;
            return `
            <button onclick="window.addToCart(${p.id})"
                class="pos-item-btn relative flex flex-col items-center justify-center bg-darkCard border ${out ? 'border-red-500/30 opacity-50' : 'border-darkBorder hover:border-primary'} p-2 rounded-xl transition shadow-sm active:scale-95"
                ${out ? 'disabled' : ''}>
                ${inCart ? `<span class="absolute top-1 right-1 bg-fluxCyan text-black text-[8px] font-bold rounded-full w-4 h-4 flex items-center justify-center">${inCart}</span>` : ''}
                <img src="${escapeHTML(safeImg(p.img))}" alt="" loading="lazy" class="w-10 h-10 rounded object-cover mb-2 border border-darkBorder">
                <div class="text-[9px] font-bold text-white truncate w-full text-center">${escapeHTML(p.name)}</div>
                <div class="text-[10px] font-mono ${out ? 'text-red-500' : 'text-lime'} mt-1">RM ${money(p.price)}</div>
                <div class="text-[8px] ${out ? 'text-red-500 font-bold' : 'text-gray-500'} mt-1">${p.qty <= 0 ? 'HABIS STOK' : left + ' unit'}</div>
            </button>`;
        }).join('');
    },

    renderCart(containerId, totalId) {
        const container = document.getElementById(containerId);
        const totalContainer = document.getElementById(totalId);
        if (!container || !totalContainer) return;

        if (this.cart.length === 0) {
            container.innerHTML = `<div class="text-center text-[10px] text-gray-500 py-4 uppercase tracking-widest border-2 border-dashed border-darkBorder rounded-xl">Troli Kosong</div>`;
            totalContainer.innerHTML = `<span class="text-xs uppercase tracking-widest opacity-70 font-bold">Total:</span><span class="text-2xl font-bold font-mono text-lime">RM 0.00</span>`;
            return;
        }

        container.innerHTML = this.cart.map((item, index) => `
            <div class="flex justify-between items-center bg-darkCard p-2 rounded-lg border border-darkBorder mb-1 shadow-sm">
                <div class="flex-1 min-w-0">
                    <div class="text-xs text-white font-bold truncate">${escapeHTML(item.name)}</div>
                    <div class="text-[9px] text-lime font-mono">${item.qty} x RM ${money(item.price)} = RM ${money(item.price * item.qty)}</div>
                </div>
                <button onclick="window.removeFromCart(${index})" aria-label="Kurang" class="text-orange text-xl hover:text-red-500 px-3 transition font-bold">&minus;</button>
            </div>
        `).join('');

        const subtotal = this.getSubtotal();
        const discount = this.getDiscount();
        const total = this.getTotal();

        let left = `<span class="text-xs uppercase tracking-widest opacity-70 font-bold">Total:</span>`;
        if (discount > 0) {
            left = `<div class="flex flex-col items-start">
                        <div class="text-[10px] text-orange line-through font-mono">RM ${money(subtotal)}</div>
                        <div class="text-[10px] text-lime font-bold">${escapeHTML(this.appliedKupon)}: -RM ${money(discount)}</div>
                    </div>`;
        }
        totalContainer.innerHTML = `${left}<span class="text-2xl font-bold font-mono text-lime">RM ${money(total)}</span>`;
    }
};
