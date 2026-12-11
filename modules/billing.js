import { toNum, money, formatDateTime } from './utils.js';
import { SettingsModule } from './settings.js';

const TITLES = { RECEIPT: 'RESIT', INVOICE: 'INVOIS', QUOTATION: 'SEBUT HARGA' };

export const BillingModule = {
    // trx: { billNo, type, items[{name,price,qty}], subtotal, discount, total, customer, paymentMethod, createdAt }
    generatePDF(trx, bizInfo, planConfig) {
        try {
            if (!window.jspdf) {
                window.KetickModal?.alert('Library PDF gagal dimuatkan. Pastikan ada internet semasa buka app kali pertama.');
                return false;
            }
            const { jsPDF } = window.jspdf;
            const doc = new jsPDF({ format: 'a5' });
            // BUG LAMA: A5 lebar 148mm tapi teks diletak di x=105/135 -> terkeluar halaman
            const W = doc.internal.pageSize.getWidth();
            const H = doc.internal.pageSize.getHeight();
            const M = 10;
            const R = W - M;
            const type = trx.type || 'RECEIPT';
            let y = 12;

            // --- WATERMARK (pelan dengan hasWatermark) ---
            const drawWatermark = () => {
                if (!planConfig?.hasWatermark) return;
                doc.saveGraphicsState?.();
                doc.setTextColor(235, 235, 235);
                doc.setFontSize(34);
                doc.setFont('helvetica', 'bold');
                doc.text('KETICK4MICRO', W / 2, H / 2, { align: 'center', angle: 35 });
                doc.restoreGraphicsState?.();
                doc.setTextColor(0, 0, 0);
            };
            drawWatermark();

            // --- LOGO ---
            const logo = String(bizInfo?.logo || '');
            if (planConfig?.canUploadLogo && /^data:image\/(jpeg|png)/.test(logo)) {
                try {
                    doc.addImage(logo, logo.includes('png') ? 'PNG' : 'JPEG', M, y - 4, 18, 18);
                } catch (e) { console.warn('Logo gagal:', e); }
            }

            // --- HEADER PERNIAGAAN ---
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(13);
            doc.text(String(bizInfo?.name || 'KETICK'), W / 2, y, { align: 'center' });
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(8);
            y += 5;
            if (bizInfo?.ssm) { doc.text(`(${bizInfo.ssm})`, W / 2, y, { align: 'center' }); y += 4; }
            doc.splitTextToSize(String(bizInfo?.address || ''), W - 50).forEach((line) => {
                doc.text(line, W / 2, y, { align: 'center' }); y += 4;
            });
            if (bizInfo?.phone) { doc.text(`Tel: ${bizInfo.phone}`, W / 2, y, { align: 'center' }); y += 4; }

            y += 3;
            doc.setDrawColor(200);
            doc.line(M, y, R, y);
            y += 7;

            doc.setFont('helvetica', 'bold');
            doc.setFontSize(12);
            doc.text(TITLES[type] || type, W / 2, y, { align: 'center' });
            y += 7;

            doc.setFont('helvetica', 'normal');
            doc.setFontSize(9);
            doc.text(`No. Bil: #${trx.billNo}`, M, y);
            doc.text(`Tarikh: ${formatDateTime(trx.createdAt || trx.date)}`, R, y, { align: 'right' });
            y += 5;
            doc.text(`Pelanggan: ${trx.customer?.name || 'Walk-in'}`, M, y);
            doc.text(`Bayaran: ${trx.paymentMethod || '-'}`, R, y, { align: 'right' });
            y += 5;
            if (trx.customer?.phone) { doc.text(`Tel: ${trx.customer.phone}`, M, y); y += 5; }

            // --- JADUAL ---
            const body = (trx.items || []).map((it, i) => {
                const qty = it.qty || 1;
                return [i + 1, it.name, qty, money(it.price), money(toNum(it.price) * qty)];
            });
            doc.autoTable({
                startY: y + 2,
                head: [['#', 'Item', 'Qty', 'Harga', 'Jumlah']],
                body,
                theme: 'grid',
                margin: { left: M, right: M },
                styles: { fontSize: 8, cellPadding: 1.8 },
                headStyles: { fillColor: [20, 20, 25], textColor: [0, 229, 255] },
                columnStyles: { 0: { cellWidth: 8 }, 2: { halign: 'center', cellWidth: 12 }, 3: { halign: 'right', cellWidth: 22 }, 4: { halign: 'right', cellWidth: 24 } },
                didDrawPage: (data) => { if (data.pageNumber > 1) drawWatermark(); }
            });

            // --- TOTAL ---
            y = doc.lastAutoTable.finalY + 7;
            if (y > H - 40) { doc.addPage(); drawWatermark(); y = 20; }
            const subtotal = toNum(trx.subtotal ?? toNum(trx.total) + toNum(trx.discount));
            const discount = toNum(trx.discount);

            doc.setFontSize(9);
            doc.setFont('helvetica', 'normal');
            doc.text('Subtotal:', R - 35, y, { align: 'right' });
            doc.text(`RM ${money(subtotal)}`, R, y, { align: 'right' });
            y += 5;
            if (discount > 0) {
                doc.setTextColor(255, 87, 34);
                doc.text(`Diskaun${trx.kupon ? ` (${trx.kupon})` : ''}:`, R - 35, y, { align: 'right' });
                doc.text(`-RM ${money(discount)}`, R, y, { align: 'right' });
                doc.setTextColor(0, 0, 0);
                y += 5;
            }
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(12);
            doc.text('JUMLAH:', R - 35, y + 1, { align: 'right' });
            doc.text(`RM ${money(trx.total)}`, R, y + 1, { align: 'right' });
            y += 10;

            // --- MAKLUMAT BANK (Invois / Sebut harga / Hutang) ---
            if ((type !== 'RECEIPT' || trx.paymentMethod === 'HUTANG') && bizInfo?.accNo) {
                doc.setFont('helvetica', 'normal');
                doc.setFontSize(8);
                doc.text('Bayaran ke:', M, y); y += 4;
                doc.text(`${bizInfo.bank} - ${bizInfo.accNo} (${bizInfo.accName})`, M, y); y += 6;
            }
            if (type === 'QUOTATION') {
                doc.setFontSize(7);
                doc.text('Sebut harga sah selama 14 hari dari tarikh di atas.', M, y); y += 5;
            }

            // --- FOOTER ---
            doc.setFontSize(8);
            doc.setFont('helvetica', 'italic');
            doc.text(String(bizInfo?.footer || 'Terima kasih. Sila datang lagi!'), W / 2, H - 14, { align: 'center' });
            const phoneNote = SettingsModule.savePhoneNote(bizInfo);
            if (phoneNote) { doc.setFontSize(7); doc.text(phoneNote, W / 2, H - 19, { align: 'center' }); doc.setFontSize(8); }
            if (planConfig?.hasWatermark) doc.text('Dijana oleh KETICK4MICRO', W / 2, H - 9, { align: 'center' });

            const fileName = `${type}_${trx.billNo}.pdf`;
            doc.save(fileName);
            window.KetickModal?.toast(`${fileName} dimuat turun`);
            return true;
        } catch (error) {
            console.error('Ralat Generate PDF:', error);
            window.KetickModal?.alert('Ralat semasa mencipta PDF: ' + error.message);
            return false;
        }
    }
};
