import { useEffect, useRef, useState } from 'react';
import { Camera, Flashlight, SwitchCamera } from 'lucide-react';
import { isValidGtin, normalizeBarcode } from '../../services/open-food-facts/off';
import { Notice } from '../ui/controls';

interface Detector { detect(src: CanvasImageSource): Promise<{ rawValue: string; format?: string }[]> }
type DetectorCtor = new (o: { formats: string[] }) => Detector;
const detectorCtor = (): DetectorCtor | undefined => (window as unknown as { BarcodeDetector?: DetectorCtor }).BarcodeDetector;

type Stage = 'consent' | 'starting' | 'live' | 'denied' | 'error';

const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'itf'];

/**
 * Next-gen Barcode Scanner:
 * - Rear camera priority on mobile, with camera switch & torch toggle when supported
 * - Duplicate detection debounce (1.5s) + GTIN validation feedback
 * - Always stops camera tracks on close, navigation, or unmount
 * - Clean manual input fallback when BarcodeDetector is unsupported
 */
export function BarcodeScanner({ onDetect }: { onDetect: (code: string) => void }) {
  const [stage, setStage] = useState<Stage>('consent');
  const [facing, setFacing] = useState<'environment' | 'user'>('environment');
  const [torchOn, setTorchOn] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [lastScanned, setLastScanned] = useState<string>('');
  const [manualCode, setManualCode] = useState('');

  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const alive = useRef(true);
  const lastSeenRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });
  const supported = typeof window !== 'undefined' && !!detectorCtor() && !!navigator.mediaDevices?.getUserMedia;

  const stop = () => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    setTorchOn(false);
    setTorchSupported(false);
  };

  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; stop(); };
  }, []);

  async function toggleTorch() {
    const track = stream.current?.getVideoTracks()[0];
    if (!track || !torchSupported) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] });
      setTorchOn(next);
    } catch { /* ignore unsupported */ }
  }

  async function start(targetFacing: 'environment' | 'user' = facing) {
    stop();
    const Ctor = detectorCtor();
    if (!Ctor) return;
    setStage('starting');
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: targetFacing }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      if (!alive.current) { s.getTracks().forEach((t) => t.stop()); return; }
      stream.current = s;
      const track = s.getVideoTracks()[0];
      const caps = (track?.getCapabilities?.() ?? {}) as { torch?: boolean; focusMode?: string[] };
      setTorchSupported(!!caps.torch);
      if (caps.focusMode?.includes('continuous')) {
        void track.applyConstraints({ advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet] }).catch(() => {});
      }

      const v = video.current;
      if (!v) return;
      v.srcObject = s;
      await v.play();
      setStage('live');

      const detector = new Ctor({ formats: FORMATS });
      const loop = async () => {
        if (!alive.current || !stream.current) return;
        try {
          const found = await detector.detect(v);
          const raw = found[0]?.rawValue;
          if (raw) {
            const clean = normalizeBarcode(raw);
            const now = Date.now();
            if (clean && (clean !== lastSeenRef.current.code || now - lastSeenRef.current.at > 1500)) {
              lastSeenRef.current = { code: clean, at: now };
              setLastScanned(clean);
              stop();
              onDetect(clean);
              return;
            }
          }
        } catch { /* ignore single frame errors */ }
        setTimeout(() => void loop(), 220);
      };
      void loop();
    } catch (e) {
      stop();
      setStage(e instanceof DOMException && (e.name === 'NotAllowedError' || e.name === 'SecurityError') ? 'denied' : 'error');
    }
  }

  if (!supported) {
    return (
      <div className="stack-s">
        <Notice>Peramban ini belum mendukung <code>BarcodeDetector</code> lewat kamera (umumnya tersedia di Chrome/Edge Android). Masukkan nomor barcode secara manual di bawah:</Notice>
        <form
          className="cluster"
          onSubmit={(e) => {
            e.preventDefault();
            const clean = normalizeBarcode(manualCode);
            if (clean) onDetect(clean);
          }}
        >
          <input
            className="input num"
            style={{ flex: '1 1 200px' }}
            inputMode="numeric"
            placeholder="Ketik 8–14 digit barcode (mis. 8999999000000)"
            value={manualCode}
            onChange={(e) => setManualCode(e.target.value)}
          />
          <button type="submit" className="btn btn-primary" disabled={normalizeBarcode(manualCode).length < 6}>
            Periksa Barcode
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="stack-s">
      {stage === 'consent' && (
        <div className="panel stack-s">
          <p>GiziKalk membutuhkan izin kamera untuk membaca barcode (EAN-13, EAN-8, UPC-A, UPC-E, GTIN-14). Gambar kamera diproses di perangkat Anda dan <strong>tidak diunggah</strong>.</p>
          <div>
            <button type="button" className="btn btn-primary" onClick={() => void start()}>
              <Camera size={16} /> Izinkan dan nyalakan kamera
            </button>
          </div>
        </div>
      )}
      {stage === 'denied' && <Notice kind="err">Izin kamera ditolak. Ketik nomor barcode secara manual, atau izinkan kamera lewat pengaturan situs di peramban lalu coba lagi.</Notice>}
      {stage === 'error' && <Notice kind="err">Kamera tidak bisa dibuka. Pastikan tidak dipakai aplikasi lain, atau ketik barcode secara manual.</Notice>}

      {(stage === 'starting' || stage === 'live') && (
        <div className="between">
          <p className="small muted" aria-live="polite">
            {stage === 'starting' ? 'Menyalakan kamera…' : 'Arahkan kamera ke barcode pada kemasan.'}
          </p>
          {stage === 'live' && (
            <div className="cluster">
              <button
                type="button"
                className="btn btn-small"
                onClick={() => {
                  const next = facing === 'environment' ? 'user' : 'environment';
                  setFacing(next);
                  void start(next);
                }}
              >
                <SwitchCamera size={14} /> Putar
              </button>
              {torchSupported && (
                <button type="button" className="btn btn-small" aria-pressed={torchOn} onClick={() => void toggleTorch()}>
                  <Flashlight size={14} /> {torchOn ? 'Kilat On' : 'Kilat'}
                </button>
              )}
              <button type="button" className="btn btn-small" onClick={() => { stop(); setStage('consent'); }}>
                Tutup
              </button>
            </div>
          )}
        </div>
      )}

      <div style={{ position: 'relative' }}>
        <video
          ref={video}
          muted
          playsInline
          style={{ width: '100%', maxHeight: 320, borderRadius: 10, background: '#000', display: stage === 'live' ? 'block' : 'none', objectFit: 'cover' }}
        />
        {stage === 'live' && (
          <div className="camera-overlay" aria-hidden="true">
            <div className="barcode-reticle" />
          </div>
        )}
      </div>

      {lastScanned && (
        <p className="tiny muted">
          Terakhir terbaca: <strong className="num">{lastScanned}</strong>
          {!isValidGtin(lastScanned) && ' (check digit tidak cocok)'}
        </p>
      )}
      {(stage === 'denied' || stage === 'error') && (
        <div><button type="button" className="btn btn-small" onClick={() => setStage('consent')}>Coba lagi</button></div>
      )}
    </div>
  );
}
