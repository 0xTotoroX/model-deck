import { build } from "esbuild";

await build({
  entryPoints: ["src/index.js"],
  outfile: "model-deck.js",
  bundle: true,
  format: "iife",
  platform: "browser",
  target: "chrome120",
  sourcemap: false,
  minify: false,
  legalComments: "inline",
  banner: {
    js: "/* Model Deck v0.3.10 - Codex++ userscript */",
  },
});
