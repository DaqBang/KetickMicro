import { PlanManager, VALID_PLANS } from '../modules/plan-manager.js';
import { Storage } from '../modules/utils.js';

// Dev Panel hanya untuk pembangun:
//  - Automatik di localhost / 127.0.0.1 (cth: preview Acode)
//  - Atau buka app dengan ?dev=1 sekali (disimpan), ?dev=0 untuk tutup
// AMARAN: Sementara sistem aktivasi baru belum siap, sesiapa yang tahu ?dev=1 boleh tukar pelan.
const DEV_FLAG = 'ketick_dev';

export function isDevAllowed() {
    const params = new URLSearchParams(location.search);
    if (params.get('dev') === '1') Storage.setRaw(DEV_FLAG, '1');
    if (params.get('dev') === '0') Storage.remove(DEV_FLAG);
    return ['localhost', '127.0.0.1', ''].includes(location.hostname) || Storage.getRaw(DEV_FLAG) === '1';
}

export function initDevTools(currentPlanConfig) {
    if (document.getElementById('dev-panel')) return;

    const devDiv = document.createElement('div');
    devDiv.id = 'dev-panel';
    devDiv.className = 'fixed bottom-4 right-4 z-[999] bg-red-950/90 text-white p-3 rounded-2xl shadow-2xl border border-red-500/50 backdrop-blur-md text-[10px] font-mono w-44';
    devDiv.innerHTML = `
        <div class="font-bold mb-2 text-red-400 flex justify-between uppercase tracking-tighter">
            <span>🛠️ Dev Panel</span>
            <button id="dev-close" aria-label="Tutup">✕</button>
        </div>
        <div class="grid grid-cols-2 gap-1 mb-2">
            ${VALID_PLANS.map((p) => `<button data-plan="${p}" class="${p === currentPlanConfig.planName ? 'bg-yellow-600/60 border-yellow-400' : 'bg-black/50 border-white/5'} p-1 rounded hover:bg-white/10 border">${p}</button>`).join('')}
        </div>
        <div class="opacity-50 text-[8px] leading-tight">Pelan semasa: <b class="text-white">${currentPlanConfig.planName}</b></div>
    `;
    document.body.appendChild(devDiv);

    devDiv.querySelector('#dev-close').onclick = () => devDiv.remove();
    devDiv.querySelectorAll('[data-plan]').forEach((btn) => {
        btn.onclick = () => {
            PlanManager.setPlan(btn.dataset.plan);
            window.dispatchEvent(new CustomEvent('ketick:plan-changed'));
            devDiv.remove();
        };
    });
}
