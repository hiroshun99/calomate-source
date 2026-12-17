import type { Worker } from "tesseract.js";
import type { LabelOCRLine } from "./label-ocr-parser";

const MODELS = { ja: ["jpn", "eng"], ms: ["msa", "eng"], en: ["eng"] };
type Options = { signal: AbortSignal; onProgress?: (progress: number) => void };

// Only raster images. Never pass the original file, a URL or EXIF metadata to
// the OCR library. The bounded canvas also keeps WASM memory down on phones.
async function rasterize(file: File, signal: AbortSignal): Promise<Blob> {
  if (
    !/^image\/(jpeg|png|webp|heic|heif|avif)$/i.test(file.type) ||
    file.size === 0 ||
    file.size > 16 * 1024 * 1024
  )
    throw new Error("16MB以内の写真を選んでください。");

  const img = new Image();
  const url = URL.createObjectURL(file);
  const canvas = document.createElement("canvas");
  try {
    img.src = url;
    await img.decode();
    signal.throwIfAborted();
    const width = img.naturalWidth;
    const height = img.naturalHeight;
    if (!width || !height || width * height > 50_000_000)
      throw new Error("画像を縮小してください。");
    const scale = Math.min(1, 2000 / Math.max(width, height));
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("画像を開けません。");
    context.fillStyle = "white";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error("画像を開けません。"))),
        "image/png",
      );
    });
  } finally {
    URL.revokeObjectURL(url);
    canvas.width = canvas.height = 0;
  }
}

export async function recognizeNutritionLabel(
  file: File,
  languages: keyof typeof MODELS,
  { signal, onProgress }: Options,
): Promise<{ lines: LabelOCRLine[] }> {
  signal.throwIfAborted();
  const base = location.origin + "/label-ocr-v1";
  const controller = new AbortController();
  const cancel = () => controller.abort();
  const stop = new Promise<never>((_, reject) => {
    controller.signal.addEventListener("abort", () => reject(controller.signal.reason), {
      once: true,
    });
  });
  signal.addEventListener("abort", cancel, { once: true });
  const timer = window.setTimeout(
    () => controller.abort(new Error("読み取りがタイムアウトしました。")),
    60_000,
  );
  let worker: Worker | undefined;
  async function read() {
    const run = controller.signal;
    onProgress?.(0);
    const image = await rasterize(file, run);
    run.throwIfAborted();
    onProgress?.(0.05);
    const { default: Tesseract } = await import("tesseract.js");
    run.throwIfAborted();
    const current = await Tesseract.createWorker(MODELS[languages], Tesseract.OEM.LSTM_ONLY, {
      workerPath: base + "/label-ocr-worker.js",
      workerBlobURL: false,
      corePath: base,
      langPath: base,
      cachePath: "label-ocr-v1",
      errorHandler: () => controller.abort(new Error("読み取れませんでした。")),
      logger: ({ status, progress }) => {
        if (run.aborted) return;
        if (status === "loading language traineddata") onProgress?.(0.1 + 0.2 * progress);
        if (status === "recognizing text") onProgress?.(0.4 + 0.59 * progress);
      },
    });
    // createWorker itself isn't cancellable. Dispose it even if our caller
    // left the screen while the WebAssembly module was initializing.
    if (run.aborted) {
      await current.terminate();
      run.throwIfAborted();
    }
    worker = current;
    await current.setParameters({
      tessedit_pageseg_mode: Tesseract.PSM.SINGLE_BLOCK,
      preserve_interword_spaces: "1",
    });
    run.throwIfAborted();
    onProgress?.(0.4);
    run.throwIfAborted();
    const { data } = await current.recognize(image, {}, { blocks: true, text: true });
    run.throwIfAborted();
    const lines = (data.blocks ?? [])
      .flatMap((block) => block.paragraphs)
      .flatMap((paragraph) => paragraph.lines)
      .map((line) => ({
        text: line.text.trim(),
        words: line.words.map(({ text, bbox, confidence }) => ({
          text,
          x: bbox.x0,
          endX: bbox.x1,
          confidence,
        })),
      }));
    onProgress?.(1);
    return { lines };
  }
  try {
    return await Promise.race([read(), stop]);
  } finally {
    window.clearTimeout(timer);
    signal.removeEventListener("abort", cancel);
    controller.abort();
    await worker?.terminate();
  }
}
