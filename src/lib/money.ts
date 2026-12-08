// Edge conversions only. Stored values are always integer minor units (paise).

/**
 * Parse user text like "₹1,234.50", "1234.5", "1,23,456" into integer paise.
 * String-based: no float math. Returns null when the text is not a valid positive-or-zero amount.
 */
export function parseToPaise(input: string): number | null {
  const s = input.replace(/[₹\s,]/g, "").replace(/^INR/i, "");
  if (!/^\d+(\.\d{0,2})?$/.test(s) && !/^\.\d{1,2}$/.test(s)) return null;
  const [whole = "0", frac = ""] = s.split(".");
  const paise = Number(whole || "0") * 100 + Number((frac + "00").slice(0, 2));
  if (!Number.isSafeInteger(paise)) return null;
  return paise;
}

/** Integer paise → "1234.50" (no currency symbol), exact. */
export function paiseToDecimalString(paise: number): string {
  const sign = paise < 0 ? "-" : "";
  const abs = Math.abs(paise);
  return `${sign}${Math.trunc(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

const fmtCache = new Map<string, Intl.NumberFormat>();
/** Integer paise → "₹1,23,456.00" using en-IN grouping. */
export function formatMoney(paise: number, currency = "INR"): string {
  let f = fmtCache.get(currency);
  if (!f) {
    f = new Intl.NumberFormat("en-IN", { style: "currency", currency, minimumFractionDigits: 2, maximumFractionDigits: 2 });
    fmtCache.set(currency, f);
  }
  // Display only: the decimal string is exact, Number() of it is the nearest double, which formats back identically.
  return f.format(Number(paiseToDecimalString(paise)));
}
