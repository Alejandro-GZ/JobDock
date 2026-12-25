// Sizes of the production bundle by area, compared with bundle-budget.json.
// `npm run bundle` builds and reports; add `-- --strict` to fail when over budget,
// or `-- --update` to record the current sizes plus 5% as the new budget.
import { readFileSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

const dist = "bundle-analysis/dist", manifest = JSON.parse(readFileSync(`${dist}/.vite/manifest.json`, "utf8"));
const budget = JSON.parse(readFileSync("bundle-budget.json", "utf8")), strict = process.argv.includes("--strict"), update = process.argv.includes("--update");
// Rollup names shared chunks after one of their modules, so look for the file rather than the source.
const areas = {
  "Initial load": /^index\.html$/,
  "Overview": /\/dashboard-[\w-]{8}\.js$|\/resource-topology-/,
  "React Flow (resource map)": /\/resource-topology-/,
  "Jobs list": /\/jobs-/,
  "New job form": /\/new-job-/,
  "Dashboard and its editor": /\/metrics-panel-[^/]+\.js$/,
  "ECharts": /\/echart-/,
  "Recharts and plots": /\/observation-plot-/,
  "Command palette": /\/command-palette-/,
};
const chunks = pattern => {
  const keys = Object.keys(manifest).filter(key => pattern.test(key) || pattern.test(manifest[key].file));
  if (!keys.length) throw new Error(`No chunk matches ${pattern}; update the areas in scripts/bundle-report.mjs`);
  return keys;
};
/** A chunk and everything it needs before it can run. */
function files(keys, seen = new Set()) {
  const found = new Set();
  for (const key of keys) {
    if (seen.has(key)) continue;
    seen.add(key);
    found.add(manifest[key].file);
    for (const css of manifest[key].css ?? []) found.add(css);
    for (const file of files(manifest[key].imports ?? [], seen)) found.add(file);
  }
  return found;
}
const gzip = file => gzipSync(readFileSync(`${dist}/${file}`), { level: 9 }).length / 1024;
const initial = files(chunks(areas["Initial load"]));
const sizes = Object.fromEntries(Object.entries(areas).map(([name, pattern]) => [name, [...files(chunks(pattern))].filter(file => name === "Initial load" || !initial.has(file)).reduce((total, file) => total + gzip(file), 0)]));

if (update) {
  budget.areas = Object.fromEntries(Object.entries(sizes).map(([name, size]) => [name, Math.ceil(size * 1.05)]));
  writeFileSync("bundle-budget.json", `${JSON.stringify(budget, null, 2)}\n`);
}
let over = 0;
for (const [name, size] of Object.entries(sizes)) {
  const limit = budget.areas[name], exceeded = limit === undefined || size > limit;
  console.log(`${exceeded ? "!" : " "} ${name.padEnd(28)} ${size.toFixed(1).padStart(7)} kB  of ${limit ?? "no budget"}`);
  if (!exceeded) continue;
  over++;
  if (process.env.GITHUB_ACTIONS) console.log(`::warning title=Bundle budget::${name} is ${size.toFixed(1)} kB gzipped, over its budget of ${limit ?? "none"} kB.`);
}
console.log(over ? `\n${over} over budget. See bundle-analysis/treemap.html for what is inside.` : "\nWithin budget. Treemap: bundle-analysis/treemap.html");
if (strict && over) process.exit(1);
