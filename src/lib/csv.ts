/** Quotes a CSV cell and neutralizes spreadsheet formulas from untrusted text. */
export function csvCell(value: string) {
  const formulaPrefix = /^[\u0000-\u0020\uFEFF]*[=+\-@]/u.test(value);
  const controlPrefix = /^[\t\r\n]/u.test(value);
  const safe = formulaPrefix || controlPrefix ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}