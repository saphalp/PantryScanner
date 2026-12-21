"use client";

import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from "react";
import { BrowserMultiFormatOneDReader, type IScannerControls } from "@zxing/browser";
import { BarcodeFormat, DecodeHintType } from "@zxing/library";
import { normalizeBarcode } from "@/lib/barcode";

/** How long the last item must be out of view before it can be scanned again. */
const SAME_ITEM_GAP_MS = 2000;

interface ScannerProps {
  on: boolean;
  onToggle: (on: boolean) => void;
  /** The code handled last. It is ignored while it is still in front of the camera. */
  lastCode: string | null;
  onCode: (code: string) => void;
}

function subscribeToVisibility(listener: () => void) {
  document.addEventListener("visibilitychange", listener);
  return () => document.removeEventListener("visibilitychange", listener);
}

export function Scanner({ on, onToggle, lastCode, onCode }: ScannerProps) {
  // iOS freezes the picture when the app is in the background, so let go and start afresh.
  const visible = useSyncExternalStore(
    subscribeToVisibility,
    () => document.visibilityState === "visible",
    () => false,
  );
  return (
    <section className="scanner" aria-label="Camera">
      <div className="viewfinder">
        {on ? visible && <Camera lastCode={lastCode} onCode={onCode} /> : <p>Camera is off</p>}
      </div>
      <button type="button" className="secondary" onClick={() => onToggle(!on)}>
        {on ? "Stop camera" : "Scan barcode"}
      </button>
    </section>
  );
}

function describeError(error: unknown): string {
  const name = error instanceof Error ? error.name : "";
  if (name === "NotAllowedError") return "Camera access is blocked. Allow it for this site in your phone's settings.";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "No camera was found.";
  return "The camera did not start.";
}

/** Holds the camera for exactly as long as it is mounted. */
function Camera({ lastCode, onCode }: Pick<ScannerProps, "lastCode" | "onCode">) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [status, setStatus] = useState<"starting" | "on" | "failed">("starting");
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const handleCode = useEffectEvent(onCode);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let stopped = false;
    let stream: MediaStream | undefined;
    let controls: IScannerControls | undefined;

    function stop() {
      stopped = true;
      controls?.stop();
      stream?.getTracks().forEach((track) => track.stop());
      if (video) video.srcObject = null;
    }

    function fail(message: string) {
      if (stopped) return;
      stop();
      setError(message);
      setStatus("failed");
    }

    let candidate = "";
    let lastCodeSeen = performance.now();
    function onRead(code: string) {
      if (stopped) return;
      const now = performance.now();
      if (code === lastCode && now - lastCodeSeen < SAME_ITEM_GAP_MS) {
        lastCodeSeen = now;
        return;
      }
      // Two equal reads in a row, as a blurred frame can give a wrong code.
      if (code !== candidate) {
        candidate = code;
        return;
      }
      stop();
      handleCode(code);
    }

    async function start(preview: HTMLVideoElement) {
      if (!navigator.mediaDevices?.getUserMedia) return fail("The camera needs HTTPS. Open this page over https://.");
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
        });
        if (stopped) return stop(); // unmounted while the permission prompt was open
        stream.getVideoTracks()[0]?.addEventListener("ended", () => fail("The camera was interrupted."));

        const hints = new Map<DecodeHintType, unknown>([
          [
            DecodeHintType.POSSIBLE_FORMATS,
            [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E],
          ],
          [DecodeHintType.TRY_HARDER, true],
        ]);
        const reader = new BrowserMultiFormatOneDReader(hints, {
          delayBetweenScanAttempts: 80,
          delayBetweenScanSuccess: 80,
        });
        controls = await reader.decodeFromStream(stream, preview, (result) => {
          if (result) onRead(normalizeBarcode(result.getText()));
        });
        if (stopped) return stop();
        setStatus("on");
      } catch (cause) {
        fail(describeError(cause));
      }
    }

    void start(video);
    return stop;
  }, [lastCode, attempt]);

  return (
    <>
      <video ref={videoRef} muted playsInline autoPlay aria-label="Camera picture" />
      {status === "on" && <div className="reticle" aria-hidden="true" />}
      {status === "starting" && <p>Starting camera…</p>}
      {status === "failed" && (
        <div className="camera-error" role="alert">
          <p>{error}</p>
          <button
            type="button"
            onClick={() => {
              setStatus("starting");
              setAttempt((n) => n + 1);
            }}
          >
            Try again
          </button>
        </div>
      )}
    </>
  );
}
