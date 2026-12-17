/** Builds public/calculator-file.html: the calculator page, blank, as one file
 *  that works offline. The Library's Download button fills it in for a business.
 *
 *    npx tsx scripts/build-calculator-file.ts           write it
 *    npx tsx scripts/build-calculator-file.ts --check   fail if it is out of date
 *
 *  Part of `npm run build`, so the live copy always matches the live calculator.
 *  esbuild comes with tsx.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { buildSync } from "esbuild";
import { BLANK_TITLE, EMPTY_DATA_TAG } from "../src/lib/calculator-file";

const ROOT = resolve(__dirname, "..");
const OUT = resolve(ROOT, "public/calculator-file.html");
const STUBS = resolve(ROOT, "scripts/calculator-file/stubs.ts");

function build(): string {
  const js = buildSync({
    entryPoints: [resolve(ROOT, "scripts/calculator-file/entry.tsx")],
    absWorkingDir: ROOT,
    bundle: true,
    minify: true,
    write: false,
    format: "iife",
    target: "es2020",
    jsx: "automatic",
    charset: "utf8",
    legalComments: "none",
    alias: { "next/navigation": STUBS, sonner: STUBS },
    // process.env is emptied on purpose: nothing from this machine's environment
    // may be baked into a file that gets handed around.
    define: {
      "process.env.NODE_ENV": '"production"',
      "process.env.NEXT_PUBLIC_CALCULATOR_FILE": '"1"',
      "process.env": "{}",
    },
  }).outputFiles[0].text;

  // The page brings its own styles; the file adds the font they ask for, in the
  // three weights reclaimedhq.net uses.
  const faces = [500, 600, 700].map((weight) => {
    const file = `node_modules/@fontsource/plus-jakarta-sans/files/plus-jakarta-sans-latin-${weight}-normal.woff2`;
    const data = readFileSync(resolve(ROOT, file)).toString("base64");
    return `@font-face{font-family:"Plus Jakarta Sans";font-weight:${weight};font-style:normal;src:url(data:font/woff2;base64,${data}) format("woff2")}`;
  });

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
${BLANK_TITLE}
<!-- Made by scripts/build-calculator-file.ts. Change the calculator page, not this file. -->
<style>${faces.join("\n")}
body{margin:0;background:#FBFAF7;font-family:"Plus Jakarta Sans",system-ui,sans-serif}</style>
</head>
<body>
<div id="root"></div>
${EMPTY_DATA_TAG}
<script>${js}</script>
</body>
</html>
`;
}

const html = build();
if (process.argv.includes("--check")) {
  let current = "";
  try {
    current = readFileSync(OUT, "utf8");
  } catch {
    // Missing counts as out of date.
  }
  if (current !== html) {
    console.error("✗ public/calculator-file.html is out of date. Run: npx tsx scripts/build-calculator-file.ts");
    process.exit(1);
  }
  console.log("✓ the downloadable calculator matches the calculator page");
} else {
  writeFileSync(OUT, html);
  console.log(`✓ public/calculator-file.html (${Math.round(html.length / 1024)} KB)`);
}
