import { useEffect, useState } from 'react';
import { Download, Printer, X, CheckCircle2 } from 'lucide-react';
import { Sale, ShopSettings } from '../types';
import { formatINR, formatQty } from '../lib/calculations';
import { downloadInvoicePDF } from '../lib/exportUtils';

interface ThermalReceiptModalProps {
  sale: Sale;
  settings: ShopSettings;
  onClose: () => void;
  title?: string;
  autoPrint?: boolean;
}

export function ThermalReceiptModal({
  sale,
  settings,
  onClose,
  title = 'Invoice & Receipt',
  autoPrint = false,
}: ThermalReceiptModalProps) {
  const [paperWidth, setPaperWidth] = useState<'58mm' | '80mm'>(
    settings.thermal_width || '80mm'
  );

  useEffect(() => {
    if (autoPrint && settings.auto_print) {
      const timer = setTimeout(() => window.print(), 250);
      return () => clearTimeout(timer);
    }
  }, [autoPrint, settings.auto_print]);

  const handlePrint = () => {
    window.print();
  };

  const items = sale.items || [];
  const cgst = Math.round((sale.gst_amount / 2) * 100) / 100;
  const sgst = Math.round((sale.gst_amount - cgst) * 100) / 100;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-2xl w-full max-h-[92vh] flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50 no-print">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-emerald-600" />
            <div>
              <h3 className="font-semibold text-slate-900">{title}</h3>
              <p className="text-xs text-slate-500 font-mono">{sale.invoice_number}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex rounded-lg border border-slate-200 bg-white p-0.5 text-xs font-medium">
              <button
                type="button"
                onClick={() => setPaperWidth('58mm')}
                className={`px-2.5 py-1 rounded-md transition ${
                  paperWidth === '58mm'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                58mm
              </button>
              <button
                type="button"
                onClick={() => setPaperWidth('80mm')}
                className={`px-2.5 py-1 rounded-md transition ${
                  paperWidth === '80mm'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                80mm
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-200/60"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Receipt Preview Area */}
        <div className="flex-1 overflow-y-auto bg-slate-100 p-6 flex justify-center">
          <div
            id="thermal-print-area"
            className={`bg-white text-black font-mono shadow-md border border-slate-200 p-4 transition-all ${
              paperWidth === '58mm'
                ? 'thermal-58mm w-[240px] text-[10.5px]'
                : 'thermal-80mm w-[320px] text-[12px]'
            }`}
          >
            {/* Shop Header */}
            <div className="text-center border-b border-dashed border-slate-400 pb-2.5 mb-2.5">
              {settings.shop_logo && (
                <img
                  src={settings.shop_logo}
                  alt={settings.shop_name}
                  className="h-10 mx-auto mb-1.5 object-contain"
                />
              )}
              <div className="font-bold text-sm uppercase tracking-tight leading-tight">
                {settings.shop_name}
              </div>
              {settings.invoice_header && (
                <div className="text-[10px] text-slate-600 mt-0.5">{settings.invoice_header}</div>
              )}
              {settings.address && <div className="text-[10px] mt-1">{settings.address}</div>}
              {settings.phone && <div className="text-[10px]">Ph: {settings.phone}</div>}
              {settings.gstin && (
                <div className="text-[10px] font-semibold mt-0.5">GSTIN: {settings.gstin}</div>
              )}
            </div>

            {/* Bill Metadata */}
            <div className="text-[10.5px] space-y-0.5 border-b border-dashed border-slate-400 pb-2 mb-2">
              <div className="flex justify-between">
                <span>Bill No:</span>
                <span className="font-bold">{sale.invoice_number}</span>
              </div>
              <div className="flex justify-between">
                <span>Date:</span>
                <span>{new Date(sale.created_at).toLocaleString('en-IN')}</span>
              </div>
              <div className="flex justify-between">
                <span>Customer:</span>
                <span className="truncate max-w-[150px]">{sale.customer_name}</span>
              </div>
              <div className="flex justify-between">
                <span>Cashier:</span>
                <span>{sale.cashier_name}</span>
              </div>
            </div>

            {/* Items */}
            <table className="w-full text-left border-b border-dashed border-slate-400 pb-2 mb-2">
              <thead>
                <tr className="border-b border-slate-300 text-[10px] uppercase">
                  <th className="py-1">Item</th>
                  <th className="py-1 text-right">Qty</th>
                  <th className="py-1 text-right">Rate</th>
                  <th className="py-1 text-right">Amt</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id} className="align-top">
                    <td className="py-1 pr-1 leading-tight">
                      <div>{item.product_name}</div>
                      {item.gst_rate > 0 && (
                        <div className="text-[9px] text-slate-500">GST {item.gst_rate}%</div>
                      )}
                    </td>
                    <td className="py-1 text-right whitespace-nowrap">
                      {formatQty(item.quantity)}
                    </td>
                    <td className="py-1 text-right whitespace-nowrap">
                      {item.selling_price.toFixed(2)}
                    </td>
                    <td className="py-1 text-right font-semibold whitespace-nowrap">
                      {item.line_total.toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Totals */}
            <div className="space-y-1 text-[11px] border-b border-dashed border-slate-400 pb-2 mb-2">
              <div className="flex justify-between">
                <span>Subtotal ({items.length} items)</span>
                <span>{formatINR(sale.subtotal, settings.currency_symbol)}</span>
              </div>
              {sale.discount_amount > 0 && (
                <div className="flex justify-between">
                  <span>Discount</span>
                  <span>-{formatINR(sale.discount_amount, settings.currency_symbol)}</span>
                </div>
              )}
              {sale.gst_amount > 0 && (
                <>
                  <div className="flex justify-between text-[10px]">
                    <span>CGST</span>
                    <span>{formatINR(cgst, settings.currency_symbol)}</span>
                  </div>
                  <div className="flex justify-between text-[10px]">
                    <span>SGST</span>
                    <span>{formatINR(sgst, settings.currency_symbol)}</span>
                  </div>
                </>
              )}
              <div className="flex justify-between font-bold text-sm pt-1 border-t border-slate-300">
                <span>TOTAL</span>
                <span>{formatINR(sale.total_amount, settings.currency_symbol)}</span>
              </div>
            </div>

            {/* Payment Info */}
            <div className="space-y-0.5 text-[10.5px] border-b border-dashed border-slate-400 pb-2 mb-2.5">
              <div className="flex justify-between">
                <span>Payment Mode:</span>
                <span className="font-bold">{sale.payment_method}</span>
              </div>
              <div className="flex justify-between">
                <span>Paid:</span>
                <span>{formatINR(sale.amount_paid, settings.currency_symbol)}</span>
              </div>
              {sale.change_returned > 0 && (
                <div className="flex justify-between font-semibold">
                  <span>Change Returned:</span>
                  <span>{formatINR(sale.change_returned, settings.currency_symbol)}</span>
                </div>
              )}
              {sale.payment_reference && (
                <div className="flex justify-between text-[9.5px]">
                  <span>Ref:</span>
                  <span>{sale.payment_reference}</span>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="text-center text-[10px] leading-snug">
              <p className="font-medium">{settings.invoice_footer}</p>
              <p className="text-[9px] text-slate-500 mt-1">*** Computer Generated Bill ***</p>
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="px-6 py-4 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 no-print">
          <button
            type="button"
            onClick={() => downloadInvoicePDF(sale, settings)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 font-medium text-sm hover:bg-slate-50 transition"
          >
            <Download className="w-4 h-4" />
            Download PDF Invoice
          </button>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm shadow-sm transition"
            >
              <Printer className="w-4 h-4" />
              Print Thermal ({paperWidth})
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-medium text-sm transition"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
