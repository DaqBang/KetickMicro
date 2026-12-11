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
                <div class="hero-card p-4 rounded-[28px] -translate-y-1 flex flex-col gap-1">
                    <span class="self-start text-[10px] font-extrabold tracking-wider px-2 py-0.5 rounded-full bg-black/20">REAL-TIME</span>
                    <h3 class="text-[13px] font-semibold opacity-90 mt-1">Untung Bersih</h3>
                    <p class="text-2xl font-extrabold tracking-tight font-mono">RM ${money(netProfit)}</p>
                </div>
                <div class="glass-panel p-4 rounded-[28px] flex flex-col gap-1 justify-end">
                    <h3 class="text-[13px] font-semibold text-gray-400">Jualan Hari Ini</h3>
                    <p class="text-2xl font-extrabold tracking-tight font-mono text-lime">RM ${money(todayTotal)}</p>
                    <p class="text-xs text-gray-400">${todaySales.length} transaksi</p>
                </div>
            </div>
            <div class="grid grid-cols-3 gap-2.5 mb-3">
                <div class="glass-panel p-3 rounded-3xl text-center flex flex-col gap-0.5">
                    <h3 class="text-xs font-semibold text-gray-400">Stok</h3>
                    <p class="text-xl font-extrabold">${totalStockUnits}</p>
                    ${lowStock ? `<p class="text-[11px] font-bold text-orange">${lowStock} hampir habis</p>` : ''}
                </div>
                <div class="glass-panel p-3 rounded-3xl text-center flex flex-col gap-0.5">
                    <h3 class="text-xs font-semibold text-gray-400">Hutang Luar</h3>
                    <p class="text-base font-extrabold text-orange font-mono whitespace-nowrap">RM ${money(debt)}</p>
                </div>
                <div class="glass-panel p-3 rounded-3xl text-center flex flex-col gap-0.5">
                    <h3 class="text-xs font-semibold text-gray-400">Produk</h3>
                    <p class="text-xl font-extrabold">${products.length}${Number.isFinite(planConfig?.maxProducts) ? `<span class="text-xs text-gray-500">/${planConfig.maxProducts}</span>` : ''}</p>
                </div>
            </div>
            <div class="glass-panel p-4 rounded-[28px] flex justify-between items-center">
                <div class="flex flex-col gap-0.5">
                    <h3 class="text-xs font-semibold text-gray-400">Jualan Kasar</h3>
                    <p class="text-lg font-extrabold text-primary font-mono">RM ${money(totalSales)}</p>
                </div>
                <div class="text-right flex flex-col gap-0.5">
                    <h3 class="text-xs font-semibold text-gray-400">Kos &amp; Belanja</h3>
                    <p class="text-lg font-extrabold text-red-600 font-mono">- RM ${money(totalExpenses)}</p>
                </div>
            </div>
        `;
    }
};
