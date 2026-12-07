import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { Sale, ShopSettings } from '../types';
import { formatQty } from './calculations';

function pdfMoney(amount: number): string {
  // jsPDF built-in Helvetica does not render ₹ glyph reliably across all viewers; Rs. renders crisply everywhere
  const safe = Number.isFinite(amount) ? amount : 0;
  return `Rs. ${new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe)}`;
}

export function downloadInvoicePDF(sale: Sale, settings: ShopSettings): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Header band
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 34, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text(settings.shop_name, 14, 14);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(settings.address || '', 14, 20);
  const contactLine = [
    settings.phone ? `Phone: ${settings.phone}` : '',
    settings.gstin ? `GSTIN: ${settings.gstin}` : '',
  ]
    .filter(Boolean)
    .join('  |  ');
  doc.text(contactLine, 14, 26);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('TAX INVOICE', pageWidth - 14, 14, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Invoice #: ${sale.invoice_number}`, pageWidth - 14, 21, { align: 'right' });
  doc.text(
    `Date: ${new Date(sale.created_at).toLocaleString('en-IN')}`,
    pageWidth - 14,
    27,
    { align: 'right' }
  );

  // Customer & Billing Meta
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text('Billed To:', 14, 44);
  doc.setFont('helvetica', 'normal');
  doc.text(sale.customer_name || 'Walk-in Customer', 14, 50);

  doc.setFont('helvetica', 'bold');
  doc.text('Payment Info:', pageWidth - 75, 44);
  doc.setFont('helvetica', 'normal');
  doc.text(`Method: ${sale.payment_method}`, pageWidth - 75, 50);
  doc.text(`Cashier: ${sale.cashier_name}`, pageWidth - 75, 56);

  const items = sale.items || [];
  autoTable(doc, {
    startY: 63,
    head: [['#', 'Item Description', 'Qty', 'Rate', 'GST %', 'GST Amt', 'Total']],
    body: items.map((item, idx) => [
      String(idx + 1),
      `${item.product_name}\nSKU: ${item.sku}`,
      formatQty(item.quantity, item.unit),
      pdfMoney(item.selling_price),
      `${item.gst_rate}%`,
      pdfMoney(item.gst_amount),
      pdfMoney(item.line_total),
    ]),
    styles: { fontSize: 9, cellPadding: 3 },
    headStyles: { fillColor: [22, 163, 74], textColor: 255, fontStyle: 'bold' },
    columnStyles: {
      0: { cellWidth: 10 },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right' },
      6: { halign: 'right', fontStyle: 'bold' },
    },
  });

  const finalY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;

  // Totals box on right
  const rightX = pageWidth - 14;
  const labelX = pageWidth - 75;
  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');

  let y = finalY;
  doc.text('Subtotal:', labelX, y);
  doc.text(pdfMoney(sale.subtotal), rightX, y, { align: 'right' });

  if (sale.discount_amount > 0) {
    y += 6;
    doc.text('Discount:', labelX, y);
    doc.text(`-${pdfMoney(sale.discount_amount)}`, rightX, y, { align: 'right' });
  }

  if (sale.gst_amount > 0) {
    y += 6;
    doc.text('CGST + SGST:', labelX, y);
    doc.text(pdfMoney(sale.gst_amount), rightX, y, { align: 'right' });
  }

  y += 8;
  doc.setFillColor(240, 253, 244);
  doc.rect(labelX - 3, y - 5, 80, 9, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('Grand Total:', labelX, y + 1);
  doc.text(pdfMoney(sale.total_amount), rightX, y + 1, { align: 'right' });

  y += 9;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Amount Paid: ${pdfMoney(sale.amount_paid)}`, labelX, y);
  if (sale.change_returned > 0) {
    y += 5;
    doc.text(`Change Returned: ${pdfMoney(sale.change_returned)}`, labelX, y);
  }

  // Footer
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(settings.invoice_footer || 'Thank you for shopping with us!', pageWidth / 2, 282, {
    align: 'center',
  });

  doc.save(`${sale.invoice_number}.pdf`);
}

export function exportReportToPDF(
  title: string,
  subtitle: string,
  headers: string[],
  rows: (string | number)[][],
  summaryLines: string[],
  shopName: string,
  filename: string
): void {
  const doc = new jsPDF({ orientation: headers.length > 6 ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 24, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(shopName, 14, 11);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`${title}  —  ${subtitle}`, 14, 18);
  doc.text(`Generated: ${new Date().toLocaleString('en-IN')}`, pageWidth - 14, 18, { align: 'right' });

  let startY = 30;
  if (summaryLines.length > 0) {
    doc.setTextColor(15, 23, 42);
    doc.setFontSize(9.5);
    doc.setFont('helvetica', 'bold');
    summaryLines.forEach((line, i) => {
      doc.text(line.replace(/₹/g, 'Rs. '), 14, startY + i * 5.5);
    });
    startY += summaryLines.length * 5.5 + 4;
  }

  const sanitizedRows = rows.map((r) =>
    r.map((cell) => (typeof cell === 'string' ? cell.replace(/₹/g, 'Rs. ') : cell))
  );

  autoTable(doc, {
    startY,
    head: [headers],
    body: sanitizedRows,
    styles: { fontSize: 8.5, cellPadding: 2.5 },
    headStyles: { fillColor: [22, 163, 74], textColor: 255, fontStyle: 'bold' },
  });

  doc.save(`${filename}.pdf`);
}

export function exportRowsToExcel(
  sheetName: string,
  rows: Record<string, string | number>[],
  filename: string
): void {
  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName.slice(0, 31));
  XLSX.writeFile(workbook, `${filename}.xlsx`);
}

export function downloadProductImportTemplate(): void {
  const sampleRows = [
    {
      name: 'Tata Tea Gold (500 g)',
      barcode: '8901030712000',
      sku: 'TEA-GLD-500',
      category: 'Snacks & Beverages',
      purchase_price: 225,
      selling_price: 265,
      stock_quantity: 30,
      min_stock_level: 8,
      unit: 'packet',
      gst_rate: 5,
      expiry_date: '2027-06-30',
    },
    {
      name: 'Moong Dal Yellow (Loose)',
      barcode: '8904043902222',
      sku: 'PUL-MNG-001',
      category: 'Pulses & Dal',
      purchase_price: 112,
      selling_price: 136,
      stock_quantity: 45,
      min_stock_level: 10,
      unit: 'kg',
      gst_rate: 0,
      expiry_date: '',
    },
  ];
  exportRowsToExcel('Products', sampleRows, 'grocery_products_template');
}
