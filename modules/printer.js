// Cetakan resit terma Bluetooth (ESC/POS) melalui Web Bluetooth.
// Sokongan: Chrome Android / Desktop. TIDAK disokong di iPhone (Safari).
import { toNum, money, formatDateTime } from './utils.js';
import { SettingsModule } from './settings.js';

// Servis BLE yang biasa digunakan pencetak terma murah (58mm/80mm)
const SERVICES = [
    '000018f0-0000-1000-8000-00805f9b34fb',
    '0000ff00-0000-1000-8000-00805f9b34fb',
    '0000ffe0-0000-1000-8000-00805f9b34fb',
    '49535343-fe7d-4ae5-8fa9-9fafd205e455',
    'e7810a71-73ae-499d-8c15-faa9aef0c3f2'
];
const CHUNK = 100;     // sesetengah pencetak perlu 20; turunkan jika cetakan terputus
const WIDTH = 32;      // 58mm = 32 aksara, 80mm = 48

const ESC = 0x1b, GS = 0x1d;
const CMD = {
    init: [ESC, 0x40],
    left: [ESC, 0x61, 0], center: [ESC, 0x61, 1],
    boldOn: [ESC, 0x45, 1], boldOff: [ESC, 0x45, 0],
    big: [GS, 0x21, 0x11], normal: [GS, 0x21, 0x00],
    feed: (n) => [ESC, 0x64, n],
    cut: [GS, 0x56, 0x42, 0x00]
};

let conn = { device: null, char: null };

// Buang aksara bukan ASCII (pencetak murah tak sokong UTF-8)
const ascii = (s) => String(s ?? '').normalize('NFKD').replace(/[^\x20-\x7E]/g, '');
const pad = (l, r, w = WIDTH) => {
    l = ascii(l); r = ascii(r);
    const space = w - l.length - r.length;
    if (space >= 1) return l + ' '.repeat(space) + r;
    return l.slice(0, Math.max(0, w - r.length - 1)) + ' ' + r;
};

export const PrinterModule = {
    isSupported: () => !!navigator.bluetooth,

    async connect() {
        if (conn.device?.gatt?.connected && conn.char) return conn.char;
        const device = conn.device || await navigator.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: SERVICES });
        const server = await device.gatt.connect();
        for (const uuid of SERVICES) {
            try {
                const svc = await server.getPrimaryService(uuid);
                const chars = await svc.getCharacteristics();
                const c = chars.find((x) => x.properties.write || x.properties.writeWithoutResponse);
                if (c) {
                    conn = { device, char: c };
                    device.addEventListener('gattserverdisconnected', () => (conn.char = null), { once: true });
                    return c;
                }
            } catch (e) { /* cuba servis seterusnya */ }
        }
        throw new Error('Pencetak tidak menyokong servis cetakan yang dikenali.');
    },

    build(trx, biz) {
        const out = [];
        const push = (arr) => out.push(...arr);
        const line = (txt = '') => push([...new TextEncoder().encode(ascii(txt) + '\n')]);
        const hr = () => line('-'.repeat(WIDTH));

        push(CMD.init); push(CMD.center);
        push(CMD.boldOn); push(CMD.big); line(biz?.name || 'KETICK'); push(CMD.normal); push(CMD.boldOff);
        if (biz?.ssm) line(`(${biz.ssm})`);
        if (biz?.address) line(biz.address);
        if (biz?.phone) line(`Tel: ${biz.phone}`);
        hr();
        push(CMD.left);
        line(`Bil : #${trx.billNo}`);
        line(`Tarikh: ${formatDateTime(trx.createdAt || trx.date)}`);
        line(`Pelanggan: ${trx.customer?.name || 'Walk-in'}`);
        hr();
        (trx.items || []).forEach((it) => {
            const qty = it.qty || 1;
            line(it.name);
            line(pad(`  ${qty} x ${money(it.price)}`, money(toNum(it.price) * qty)));
        });
        hr();
        line(pad('Subtotal', money(trx.subtotal ?? trx.total)));
        if (toNum(trx.discount) > 0) line(pad('Diskaun', '-' + money(trx.discount)));
        push(CMD.boldOn); line(pad('JUMLAH (RM)', money(trx.total))); push(CMD.boldOff);
        line(pad('Bayaran', trx.paymentMethod || '-'));
        hr();
        push(CMD.center);
        line(biz?.footer || 'Terima kasih!');
        const note = SettingsModule.savePhoneNote(biz);
        if (note) line(note);
        push(CMD.feed(4)); push(CMD.cut);
        return new Uint8Array(out);
    },

    async printReceipt(trx, bizInfo) {
        if (!PrinterModule.isSupported()) {
            return { success: false, msg: 'Browser ini tidak menyokong Bluetooth (iPhone tidak disokong). Guna PDF.' };
        }
        try {
            const char = await PrinterModule.connect();
            const data = PrinterModule.build(trx, bizInfo);
            for (let i = 0; i < data.length; i += CHUNK) {
                const part = data.slice(i, i + CHUNK);
                if (char.properties.writeWithoutResponse && char.writeValueWithoutResponse) await char.writeValueWithoutResponse(part);
                else await char.writeValue(part);
                await new Promise((r) => setTimeout(r, 20));
            }
            return { success: true, msg: `Dicetak ke ${conn.device?.name || 'pencetak'}` };
        } catch (err) {
            console.error('[PRINTER]', err);
            if (err.name === 'NotFoundError') return { success: false, msg: 'Tiada pencetak dipilih.' };
            conn.char = null;
            return { success: false, msg: 'Gagal mencetak: ' + err.message };
        }
    }
};
