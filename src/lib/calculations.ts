import { CartItem, Product, ShopSettings } from '../types';

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function round3(value: number): number {
  return Math.round((value + Number.EPSILON) * 1000) / 1000;
}

export function formatINR(amount: number, symbol = '₹'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(safe));
  return `${safe < 0 ? '-' : ''}${symbol}${formatted}`;
}

export function formatQty(qty: number, unit?: string): string {
  const clean = Number.isInteger(qty) ? qty.toString() : Number(qty.toFixed(3)).toString();
  return unit ? `${clean} ${unit}` : clean;
}

export interface ComputedLineItem {
  product: Product;
  quantity: number;
  unitPrice: number;
  itemDiscount: number;
  taxableAmount: number;
  gstRate: number;
  gstAmount: number;
  lineTotal: number;
}

export interface ComputedBill {
  lines: ComputedLineItem[];
  subtotal: number; // Sum of pre-bill-discount item totals (or taxable base)
  grossBeforeBillDiscount: number;
  billDiscountAmount: number;
  taxableTotal: number;
  gstAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  roundOff: number;
  totalAmount: number;
  totalCost: number;
  estimatedProfit: number;
}

export function computeBill(
  items: CartItem[],
  discountType: 'FLAT' | 'PERCENT',
  discountValue: number,
  settings: Pick<ShopSettings, 'gst_enabled' | 'gst_inclusive'>
): ComputedBill {
  let grossBeforeBillDiscount = 0;
  let totalCost = 0;

  const rawLines = items.map((item) => {
    const qty = Math.max(0, item.quantity);
    const unitPrice = item.product.selling_price;
    const rawLine = round2(unitPrice * qty);
    const itemDisc = Math.min(rawLine, Math.max(0, item.discount_amount || 0));
    const netBeforeBillDisc = round2(rawLine - itemDisc);
    grossBeforeBillDiscount = round2(grossBeforeBillDiscount + netBeforeBillDisc);
    totalCost = round2(totalCost + item.product.purchase_price * qty);

    return {
      product: item.product,
      quantity: qty,
      unitPrice,
      itemDiscount: itemDisc,
      netBeforeBillDisc,
      gstRate: settings.gst_enabled ? item.product.gst_rate : 0,
    };
  });

  const safeDiscVal = Math.max(0, Number.isFinite(discountValue) ? discountValue : 0);
  const billDiscountAmount =
    discountType === 'FLAT'
      ? Math.min(grossBeforeBillDiscount, round2(safeDiscVal))
      : Math.min(
          grossBeforeBillDiscount,
          round2((grossBeforeBillDiscount * Math.min(100, safeDiscVal)) / 100)
        );

  const ratio =
    grossBeforeBillDiscount > 0
      ? (grossBeforeBillDiscount - billDiscountAmount) / grossBeforeBillDiscount
      : 1;

  let taxableTotal = 0;
  let gstAmount = 0;
  let totalAmount = 0;

  const lines: ComputedLineItem[] = rawLines.map((line) => {
    const discountedNet = round2(line.netBeforeBillDisc * ratio);
    let lineTaxable = discountedNet;
    let lineGst = 0;
    let lineTotal = discountedNet;

    if (settings.gst_enabled && line.gstRate > 0) {
      if (settings.gst_inclusive) {
        lineTaxable = round2(discountedNet / (1 + line.gstRate / 100));
        lineGst = round2(discountedNet - lineTaxable);
        lineTotal = discountedNet;
      } else {
        lineTaxable = discountedNet;
        lineGst = round2((discountedNet * line.gstRate) / 100);
        lineTotal = round2(lineTaxable + lineGst);
      }
    }

    taxableTotal = round2(taxableTotal + lineTaxable);
    gstAmount = round2(gstAmount + lineGst);
    totalAmount = round2(totalAmount + lineTotal);

    return {
      product: line.product,
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      itemDiscount: line.itemDiscount,
      taxableAmount: lineTaxable,
      gstRate: line.gstRate,
      gstAmount: lineGst,
      lineTotal,
    };
  });

  const cgstAmount = round2(gstAmount / 2);
  const sgstAmount = round2(gstAmount - cgstAmount);
  const estimatedProfit = round2(totalAmount - gstAmount - totalCost);

  return {
    lines,
    subtotal: grossBeforeBillDiscount,
    grossBeforeBillDiscount,
    billDiscountAmount,
    taxableTotal,
    gstAmount,
    cgstAmount,
    sgstAmount,
    roundOff: 0,
    totalAmount,
    totalCost,
    estimatedProfit,
  };
}

export function generateEAN13(): string {
  // Prefix 890 for India GS1 barcode simulation
  const base = '890' + Array.from({ length: 9 }, () => Math.floor(Math.random() * 10)).join('');
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    sum += Number(base[i]) * (i % 2 === 0 ? 1 : 3);
  }
  const check = (10 - (sum % 10)) % 10;
  return base + check;
}

export function todayISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function isSameLocalDay(isoDateString: string, targetDate = new Date()): boolean {
  const d = new Date(isoDateString);
  return (
    d.getFullYear() === targetDate.getFullYear() &&
    d.getMonth() === targetDate.getMonth() &&
    d.getDate() === targetDate.getDate()
  );
}

export function isSameLocalMonth(isoDateString: string, targetDate = new Date()): boolean {
  const d = new Date(isoDateString);
  return (
    d.getFullYear() === targetDate.getFullYear() &&
    d.getMonth() === targetDate.getMonth()
  );
}
