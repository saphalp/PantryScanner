/** Digits only, with a 12-digit UPC-A written as EAN-13 so one product always matches. */
export function normalizeBarcode(raw: string): string {
  const code = raw.replace(/[\s-]/g, "");
  return code.length === 12 ? `0${code}` : code;
}

export function isBarcode(code: string): boolean {
  return /^\d{4,14}$/.test(code);
}
