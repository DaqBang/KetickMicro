import { InventoryModule } from './inventory.js';
import { HistoryModule, isSale } from './history.js';
import { LHDNModule } from './lhdn.js';
import { Buku555Module } from './buku555.js';
import { money, recordDate, toNum } from './utils.js';

export const DashboardModule = {
    render(containerId, planConfig) {
        const container = document.getElementById(containerId);
        if (!container) return;

        const products = InventoryModule.getProducts();
        const totalStockUnits = products.reduce((s, p) => s + p.qty, 0);
        const lowStock = products.filter((p) => p.qty <= 5).length;

        // Jualan = RESIT sahaja (dulu sebut harga & invois turut dikira -> untung palsu)
        const sales = HistoryModule.getHistory().filter(isSale);
        const totalSales = sales.reduce((s, t) => s + t.total, 0);

        const today = new Date().toDateString();
        const todaySales = sales.filter((t) => recordDate(t)?.toDateString() === today);
        const todayTotal = todaySales.reduce((s, t) => s + t.total, 0);

        const totalExpenses = LHDNModule.getExpenses().reduce((s, e) => s + toNum(e.amount), 0);
        const netProfit = totalSales - totalExpenses;
        const debt = Buku555Module.getTotalOutstanding();

        container.innerHTML = `
            <div class="grid grid-cols-2 gap-3 mb-3">
                <div class="bg-gradient-to-br from-purple-900/60 to-black p-5 rounded-3xl border border-white/20 text-white relative overflow-hidden">
                    <div class="absolute top-0 right-0 bg-white/20 px-2 py-1 rounded-bl-lg text-[8px] font-bold">REAL-TIME</div>
                    <h3 class="text-[10px] opacity-80 font-bold tracking-widest uppercase mb-1">Untung Bersih</h3>
                    <p class="text-xl font-bold font-mono ${netProfit < 0 ? 'text-red-400' : ''}">RM ${money(netProfit)}</p>
                </div>
                <div class="bg-white/5 p-5 rounded-3xl border border-white/10 text-white">
                    <h3 class="text-[10px] opacity-70 font-bold tracking-widest uppercase mb-1">Jualan Hari Ini</h3>
                    <p class="text-xl font-bold font-mono text-lime">RM ${money(todayTotal)}</p>
                    <p class="text-[9px] opacity-50">${todaySales.length} transaksi</p>
                </div>
            </div>
            <div class="grid grid-cols-3 gap-2 mb-3">
                <div class="bg-white/5 p-3 rounded-2xl border border-white/10 text-white text-center">
                    <h3 class="text-[8px] opacity-70 font-bold uppercase">Stok</h3>
                    <p class="text-sm font-bold">${totalStockUnits}</p>
                    ${lowStock ? `<p class="text-[8px] text-orange">${lowStock} hampir habis</p>` : ''}
                </div>
                <div class="bg-white/5 p-3 rounded-2xl border border-white/10 text-white text-center">
                    <h3 class="text-[8px] opacity-70 font-bold uppercase">Hutang Luar</h3>
                    <p class="text-sm font-bold text-orange font-mono">RM ${money(debt)}</p>
                </div>
                <div class="bg-white/5 p-3 rounded-2xl border border-white/10 text-white text-center">
                    <h3 class="text-[8px] opacity-70 font-bold uppercase">Produk</h3>
                    <p class="text-sm font-bold">${products.length}${Number.isFinite(planConfig?.maxProducts) ? `<span class="text-[9px] opacity-50">/${planConfig.maxProducts}</span>` : ''}</p>
                </div>
            </div>
            <div class="bg-white/5 p-4 rounded-3xl border border-white/10 flex justify-between items-center text-white">
                <div>
                    <h3 class="text-[9px] opacity-70 font-bold tracking-widest uppercase">Jualan Kasar</h3>
                    <p class="text-sm font-bold text-purple-400 font-mono">RM ${money(totalSales)}</p>
                </div>
                <div class="text-right">
                    <h3 class="text-[9px] opacity-70 font-bold tracking-widest uppercase">Kos & Belanja</h3>
                    <p class="text-sm font-bold text-red-500 font-mono">- RM ${money(totalExpenses)}</p>
                </div>
            </div>
        `;
    }
};
