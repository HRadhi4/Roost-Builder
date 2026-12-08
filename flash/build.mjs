// Builds custom_components/roost_builder/frontend/roost-flash.js from flash/flash.js (run: npm ci && npm run build:flash).
// The same versions every time (package-lock.json), so the file in the repository can be checked against its source.
import { build } from "esbuild";

await build({
  entryPoints: ["flash/flash.js"],
  outfile: "custom_components/roost_builder/frontend/roost-flash.js",
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2020",
  minify: true,
  legalComments: "eof",
  banner: {
    js: "/* Roost Builder: puts a panel's software on an ESP32 over USB. Bundles esptool-js 0.7.1 (Apache-2.0, Espressif Systems, https://github.com/espressif/esptool-js) and pako 2.2.0 (MIT and Zlib). Source: flash/flash.js, built with flash/build.mjs. */",
  },
});
