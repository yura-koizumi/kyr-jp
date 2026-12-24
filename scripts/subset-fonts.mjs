// Regenerate self-hosted font subsets (no external requests at runtime).
// Usage:
//   1. Download IBMPlexSansJP-{Regular,Medium,SemiBold,Bold}.ttf from
//      https://github.com/google/fonts/tree/main/ofl/ibmplexsansjp
//   2. Run: node scripts/subset-fonts.mjs <dir-with-ttf-files>
// Geist (latin) is copied as-is from Google Fonts' woff2 (latin subset).
import fs from "node:fs";
import path from "node:path";
import subsetFont from "subset-font";

const srcDir = process.argv[2];
if (!srcDir) {
  console.error("usage: node scripts/subset-fonts.mjs <dir-with-ttf-files>");
  process.exit(1);
}

const root = path.resolve(import.meta.dirname, "..");
const pages = ["index.html", "about.html", "privacy.html"];
const chars = new Set();
// Basic ASCII + punctuation / symbols that may appear dynamically (IPs, units, arrows, bullets, etc.)
for (let c = 0x20; c <= 0x7e; c++) chars.add(String.fromCharCode(c));
for (const ch of "　・「」『』（）［］【】〜～ー－—―…‥→←↑↓±×÷·•●○◎※№©®°′″¥￥％＆＃＊＋－／：；＜＝＞？＠［］＾＿｀｛｜｝") {
  chars.add(ch);
}
for (const page of pages) {
  const html = fs.readFileSync(path.join(root, "src", page), "utf8");
  for (const ch of html) chars.add(ch);
}
const text = [...chars].join("");

const outDir = path.join(root, "src", "assets");
fs.mkdirSync(outDir, { recursive: true });

// Keep just two weights (400 body / 600 emphasis) to stay light.
for (const [weight, name] of [
  [400, "Regular"],
  [600, "SemiBold"],
]) {
  const input = fs.readFileSync(path.join(srcDir, `IBMPlexSansJP-${name}.ttf`));
  const out = await subsetFont(input, text, { targetFormat: "woff2" });
  const file = path.join(outDir, `plexjp-${weight}.woff2`);
  fs.writeFileSync(file, out);
  console.log(`${path.basename(file)}: ${out.length} bytes`);
}

const geist = fs.readFileSync(path.join(srcDir, "geist-latin.woff2"));
fs.writeFileSync(path.join(outDir, "geist-latin.woff2"), geist);
console.log(`geist-latin.woff2: ${geist.length} bytes (unique chars: ${chars.size})`);
