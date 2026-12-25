/** Short label for a measured value. Small non-zero values keep significant digits instead of reading as 0. */
export function formatNumber(value: number) {
  const size = Math.abs(value);
  if (size > 0 && size < 0.0001) return value.toExponential(2).replace(/\.?0+e/, "e");
  return new Intl.NumberFormat(undefined, size > 0 && size < 0.01 ? { maximumSignificantDigits: 3 } : { maximumFractionDigits: 3, notation: size >= 10000 ? "compact" : "standard" }).format(value);
}
