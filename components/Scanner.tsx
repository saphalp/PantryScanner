"use client";

import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from "react";
import { BrowserMultiFormatOneDReader } from "@zxing/browser";
import { BarcodeFormat, DecodeHintType } from "@zxing/library";
import { normalizeBarcode } from "@/lib/barcode";

/** How long the last item must be out of view before it can be scanned again. */
const SAME_ITEM_GAP_MS = 2000;
/** Pause between two decode attempts, so that the page stays responsive. */
const DECODE_PAUSE_MS = 80;

const reader = new BrowserMultiFormatOneDReader(
  new Map<DecodeHintType, unknown>([
    [
      DecodeHintType.POSSIBLE_FORMATS,
      [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E],
    ],
    // Not TRY_HARDER: it rotates the frame with library code that always throws (0.2.1).
  ]),
);

/** The barcode in the current frame, or null. `sideways` turns the frame by 90 degrees first. */
function readFrame(video: HTMLVideoElement, canvas: HTMLCanvasElement, sideways: boolean): string | null {
  const { videoWidth: width, videoHeight: height } = video;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!width || !height || !context) return null;
  // Setting the size also clears the canvas and any earlier rotation.
  canvas.width = sideways ? height : width;
  canvas.height = sideways ? width : height;
  if (sideways) {
    context.translate(height, 0);
    context.rotate(Math.PI / 2);
  }
  context.drawImage(video, 0, 0);
  try {
    return normalizeBarcode(reader.decodeFromCanvas(canvas).getText());
  } catch {
    return null; // most frames have no readable barcode, and ZXing reports that by throwing
  }
}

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
    let timer: ReturnType<typeof setTimeout> | undefined;

    function stop() {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
      // Only our own stream: a newer run may already be using the same element.
      if (video && stream && video.srcObject === stream) video.srcObject = null;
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

        preview.srcObject = stream;
        try {
          await preview.play();
        } catch {
          return fail("The camera picture did not start.");
        }
        if (stopped) return;
        setStatus("on");

        // Our own loop, not ZXing's: that one turns the camera off, without saying so, on any
        // decode error it does not expect.
        const canvas = document.createElement("canvas");
        let sideways = false;
        const scan = () => {
          const code = readFrame(preview, canvas, sideways);
          sideways = !sideways;
          if (code) onRead(code);
          if (!stopped) timer = setTimeout(scan, DECODE_PAUSE_MS);
        };
        scan();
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
