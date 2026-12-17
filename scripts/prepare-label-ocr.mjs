// Keep OCR code, models and notices on the same origin as the app. Build only
// from our lockfile: no runtime CDN, and no binary model blobs checked in.
import { copyFile, mkdir, writeFile, readFile } from "node:fs/promises";
import { basename, join } from "node:path";

const out = "public/label-ocr-v1";
await mkdir(out, { recursive: true });
await copyFile("scripts/label-ocr-worker.js", join(out, "label-ocr-worker.js"));

// v7 selects exactly one LSTM core at runtime based on WASM feature detection.
const assets = [
  "tesseract.js/dist/worker.min.js",
  "tesseract.js/dist/worker.min.js.LICENSE.txt",
  ...["", "-simd", "-relaxedsimd"].map(
    (variant) => `tesseract.js-core/tesseract-core${variant}-lstm.wasm.js`,
  ),
  ...["eng", "jpn", "msa"].map(
    (lang) => `@tesseract.js-data/${lang}/4.0.0_best_int/${lang}.traineddata.gz`,
  ),
];
await Promise.all(
  assets.map((file) => copyFile(join("node_modules", file), join(out, basename(file)))),
);

const license = (file) => readFile(join("node_modules", file), "utf8");
const notices = [
  "Tesseract.js 7.0.0, Tesseract.js-core 7.0.0 and Tesseract trained data — Apache-2.0",
  "https://github.com/naptha/tesseract.js",
  "https://github.com/naptha/tesseract.js-core",
  "https://github.com/tesseract-ocr/tessdata_best",
  await license("tesseract.js-core/LICENSE"),
  "@tesseract.js-data/{eng,jpn,msa} 1.0.0 packages — MIT, Balearica and contributors",
  "https://github.com/naptha/tessdata",
  await license("tesseract.js/dist/worker.min.js.LICENSE.txt"),
  await license("regenerator-runtime/LICENSE"),
  await license("zlibjs/LICENSE"),
];
await writeFile(join(out, "LICENSES.txt"), notices.join("\n"));
