import { useEffect, useRef, useState } from "react";
import type { IScannerControls } from "@zxing/browser";
import { normalizeBarcode } from "@/lib/nutrition/barcode";
import type { Lang } from "@/lib/nutrition/types";
import { tr } from "./ui";

export type CameraIssue = "denied" | "unavailable" | "timeout";

export function BarcodeCamera({
  lang,
  onRead,
  onClose,
}: {
  lang: Lang;
  onRead: (code: string) => void;
  onClose: (issue?: CameraIssue) => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const preview = video.current;
    if (!preview) return;
    let closed = false;
    let stream: MediaStream | undefined;
    let controls: IScannerControls | undefined;
    let timeout = 0;

    function stop() {
      closed = true;
      window.clearTimeout(timeout);
      controls?.stop();
      stream?.getTracks().forEach((track) => track.stop());
      if (preview) preview.srcObject = null;
    }
    function closeOnHidden() {
      if (document.visibilityState === "hidden") {
        stop();
        onClose();
      }
    }

    async function open(el: HTMLVideoElement) {
      try {
        if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
          onClose("unavailable");
          return;
        }
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
        });
        if (closed) {
          stop();
          return;
        }
        const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([
          import("@zxing/browser"),
          import("@zxing/library"),
        ]);
        if (closed) return;
        const reader = new BrowserMultiFormatReader(
          new Map([[DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A]]]),
          { delayBetweenScanAttempts: 180, tryPlayVideoTimeout: 5000 },
        );
        controls = await reader.decodeFromStream(stream, el, (result, _error, scanner) => {
          if (closed || !result) return;
          const code = normalizeBarcode(result.getText());
          if (!code) return;
          scanner.stop();
          stop();
          onRead(code);
        });
        if (closed) {
          stop();
          return;
        }
        setReady(true);
        timeout = window.setTimeout(() => {
          stop();
          onClose("timeout");
        }, 30_000);
      } catch (err) {
        if (closed) return;
        stop();
        onClose(err instanceof DOMException && err.name === "NotAllowedError" ? "denied" : "unavailable");
      }
    }
    document.addEventListener("visibilitychange", closeOnHidden);
    window.addEventListener("pagehide", stop);
    void open(preview);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", closeOnHidden);
      window.removeEventListener("pagehide", stop);
    };
  }, [onClose, onRead]);

  return (
    <div className="relative mt-3 aspect-video overflow-hidden rounded-lg bg-ink text-white">
      <video ref={video} autoPlay muted playsInline className="h-full w-full object-contain" aria-label={tr(lang, "バーコード用カメラ", "Barcode camera")} />
      <div className="pointer-events-none absolute inset-x-[12%] inset-y-[25%] rounded-md border-2 border-white/75" aria-hidden="true" />
      <p role="status" className="absolute inset-x-0 bottom-2 px-2 text-center text-xs">
        {ready
          ? tr(lang, "枠にバーコードを合わせてください", "Fit the barcode in the frame")
          : tr(lang, "カメラを準備しています…", "Starting the camera…")}
      </p>
    </div>
  );
}
