export type Pair = { id: string; key: string; value: string };
export type PairMode = "environment" | "labels" | "selector";
export const newPair = (): Pair => ({ id: crypto.randomUUID(), key: "", value: "" });
export function pairsToRecord(rows: Pair[]) { return Object.fromEntries(rows.filter((row) => row.key.trim()).map((row) => [row.key.trim(), row.value])); }
export function validatePairs(rows: Pair[], mode: PairMode) {
  const errors: Record<string, string> = {}; const seen = new Set<string>();
  for (const row of rows) {
    const key = row.key.trim(); if (!key && row.value) errors[row.id] = "Key is required";
    if (key && seen.has(key)) errors[row.id] = "Duplicate key"; seen.add(key);
    if (mode === "environment" && key && !/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) errors[row.id] = "Invalid environment variable name";
    if (mode === "environment" && key.startsWith("JOBDOCK_")) errors[row.id] = "JOBDOCK_* is reserved";
  }
  return errors;
}
