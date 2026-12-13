import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Icon } from '../components/Icon';
import { useReadyHousehold } from '../data/HouseholdContext';
import { captureVideoFrame, prepareFile, type PreparedImage } from '../lib/image';
import { readPriceTag, readReceipt, readRecipe, type ParsedPriceTag } from '../lib/scanApi';
import { errorText } from '../lib/errors';
import { BarcodeSheet } from './scan/BarcodeSheet';
import { PriceTagSheet } from './scan/PriceTagSheet';
import { saveReceiptRead } from './scan/receiptStore';

type Mode = 'receipt' | 'barcode' | 'price_tag' | 'recipe';
type Camera = 'starting' | 'on' | 'denied' | 'unavailable';

const MODES: { id: Mode; label: string; hint: string }[] = [
  { id: 'receipt', label: 'Receipt', hint: 'Fit the whole receipt inside the frame' },
  { id: 'barcode', label: 'Barcode', hint: 'Line the barcode up inside the box' },
  { id: 'price_tag', label: 'Price tag', hint: 'Fill the frame with the shelf tag' },
  { id: 'recipe', label: 'Recipe', hint: 'Photograph a recipe page, or pick screenshots' },
];
const MAX_PARTS = 4;

export function Scan() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { items } = useReadyHousehold();
  const [mode, setMode] = useState<Mode>(() => {
    const m = params.get('mode') ?? localStorage.getItem('gp.scanMode');
    return m === 'barcode' || m === 'price_tag' || m === 'recipe' ? m : 'receipt';
  });
  const multi = mode === 'receipt' || mode === 'recipe';
  const [camera, setCamera] = useState<Camera>('starting');
  const [torch, setTorch] = useState<boolean | null>(null); // null = not supported
  const [shots, setShots] = useState<PreparedImage[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [barcode, setBarcode] = useState<string | null>(null);
  const [tag, setTag] = useState<ParsedPriceTag | null>(null);
  const [typing, setTyping] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const tripId = params.get('trip');

  const itemNames = useCallback(() => items.filter((i) => !i.archived).map((i) => i.name), [items]);
  const close = () => (history.length > 1 ? navigate(-1) : navigate('/'));

  // Camera on while this screen is open.
  useEffect(() => {
    let cancelled = false;
    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCamera('unavailable');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 2560 }, height: { ideal: 1440 } },
        });
        if (cancelled) return stream.getTracks().forEach((t) => t.stop());
        streamRef.current = stream;
        const video = videoRef.current!;
        video.srcObject = stream;
        await video.play().catch(() => undefined);
        setCamera('on');
        const caps = (stream.getVideoTracks()[0]?.getCapabilities?.() ?? {}) as { torch?: boolean };
        setTorch(caps.torch ? false : null);
      } catch (e) {
        const name = (e as DOMException).name;
        setCamera(name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : 'unavailable');
      }
    }
    void start();
    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, []);

  // Barcode mode: keep decoding frames until a sheet opens.
  useEffect(() => {
    if (mode !== 'barcode' || camera !== 'on' || barcode || typing) return;
    let stop: (() => void) | null = null;
    let stopped = false;
    (async () => {
      const [{ BrowserMultiFormatOneDReader }, { DecodeHintType, BarcodeFormat }] = await Promise.all([import('@zxing/browser'), import('@zxing/library')]);
      if (stopped || !videoRef.current) return;
      const hints = new Map();
      hints.set(DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E, BarcodeFormat.CODE_128]);
      const reader = new BrowserMultiFormatOneDReader(hints, { delayBetweenScanAttempts: 150 });
      const controls = await reader.decodeFromVideoElement(videoRef.current, (result, _err, c) => {
        if (!result) return;
        c.stop();
        navigator.vibrate?.(40);
        setBarcode(result.getText());
      });
      if (stopped) controls.stop();
      else stop = () => controls.stop();
    })().catch((e) => setError(`Barcode reader didn't start: ${(e as Error).message}`));
    return () => {
      stopped = true;
      stop?.();
    };
  }, [mode, camera, barcode, typing]);

  function pickMode(m: Mode) {
    if (m !== mode) setShots([]);
    setMode(m);
    setError(null);
    localStorage.setItem('gp.scanMode', m);
  }

  async function toggleTorch() {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || torch == null) return;
    try {
      await track.applyConstraints({ advanced: [{ torch: !torch } as MediaTrackConstraintSet] });
      setTorch(!torch);
    } catch {
      setTorch(null);
    }
  }

  async function read(images: PreparedImage[]) {
    setError(null);
    if (mode === 'receipt') {
      setBusy(images.length > 1 ? `Reading your receipt (${images.length} photos)…` : 'Reading your receipt…');
      try {
        const parsed = await readReceipt(images, itemNames());
        saveReceiptRead({ parsed, tripId });
        navigate('/scan/review', { replace: true });
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setBusy(null);
      }
    } else if (mode === 'recipe') {
      setBusy('Reading the recipe…');
      try {
        const recipe = await readRecipe({ images });
        const source = `from ${images.length > 1 ? `${images.length} photos` : 'a photo'}`;
        navigate('/meals/dishes', { replace: true, state: { recipe: { recipe, source } } });
      } catch (e) {
        setError(errorText(e));
      } finally {
        setBusy(null);
      }
    } else if (mode === 'price_tag') {
      setBusy('Reading the price tag…');
      try {
        setTag(await readPriceTag(images[0], itemNames()));
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setBusy(null);
      }
    }
  }

  function shoot() {
    const video = videoRef.current;
    if (!video || camera !== 'on' || !video.videoWidth) return;
    const img = captureVideoFrame(video);
    if (mode === 'price_tag') return void read([img]);
    setShots((s) => [...s, img].slice(0, MAX_PARTS));
  }

  async function onFiles(files: FileList | null) {
    if (!files?.length) return;
    try {
      const imgs = await Promise.all([...files].slice(0, multi ? MAX_PARTS : 1).map(prepareFile));
      if (multi) setShots((s) => [...s, ...imgs].slice(0, MAX_PARTS));
      else void read(imgs);
    } catch {
      setError("Couldn't open that photo.");
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  const current = MODES.find((m) => m.id === mode)!;
  const hint =
    mode === 'receipt' && shots.length
      ? `${shots.length} photo${shots.length > 1 ? 's' : ''}. Long receipt? Take the next part, top to bottom.`
      : mode === 'recipe' && shots.length
        ? `${shots.length} photo${shots.length > 1 ? 's' : ''}. More pages? Take the next one, in order.`
        : current.hint;

  return (
    <div className="camera" aria-label="Scan">
      <video ref={videoRef} playsInline muted aria-hidden="true" hidden={camera !== 'on'} />
      <div className="camera__bar">
        <button className="icon-btn" aria-label="Close" onClick={close}>
          <Icon name="close" />
        </button>
        {torch != null && (
          <button className="icon-btn" aria-label="Flashlight" aria-pressed={torch} onClick={() => void toggleTorch()}>
            <Icon name="flash" />
          </button>
        )}
      </div>

      {camera === 'on' || camera === 'starting' ? (
        <div className={`camera__frame${mode === 'barcode' ? ' camera__frame--barcode' : ''}`} aria-hidden="true">
          <i /><i /><i /><i />
          {mode === 'barcode' && <span className="camera__laser" />}
        </div>
      ) : (
        <div className="camera__message" role="status">
          <Icon name="scan" size={40} />
          {camera === 'denied' ? (
            <p>Camera access is off for this app. Turn it on in your browser's site settings, or pick a photo instead.</p>
          ) : (
            <p>No camera available here. You can still pick a photo{mode === 'barcode' ? ' or type the barcode' : ''}.</p>
          )}
        </div>
      )}

      <p className="camera__hint" aria-live="polite">{error ? <span role="alert">{error}</span> : hint}</p>

      <div className="camera__modes" role="group" aria-label="Scan type">
        {MODES.map((m) => (
          <button key={m.id} aria-pressed={mode === m.id} onClick={() => pickMode(m.id)} disabled={!!busy}>
            {m.label}
          </button>
        ))}
      </div>

      <div className="camera__controls">
        {mode === 'barcode' ? (
          <button className="cam-btn" onClick={() => setTyping(true)}>
            <Icon name="keyboard" size={20} /> Type it
          </button>
        ) : shots.length ? (
          <div className="shots">
            {shots.map((s, i) => (
              <button key={i} className="shots__thumb" aria-label={`Remove photo ${i + 1}`} onClick={() => setShots((xs) => xs.filter((_, j) => j !== i))}>
                <img src={s.url} alt="" />
              </button>
            ))}
          </div>
        ) : (
          <button className="cam-btn" aria-label="Choose a photo" onClick={() => fileRef.current?.click()}>
            <Icon name="image" size={20} />
          </button>
        )}

        {mode === 'barcode' ? (
          <span aria-hidden="true" style={{ width: 76 }} />
        ) : (
          <button
            className="shutter"
            aria-label={multi ? (shots.length ? 'Take the next part' : 'Take photo') : 'Take photo of the price tag'}
            onClick={shoot}
            disabled={camera !== 'on' || !!busy || shots.length >= MAX_PARTS}
          >
            <span />
          </button>
        )}

        {multi && shots.length > 0 ? (
          <button className="cam-btn primary" onClick={() => void read(shots)} disabled={!!busy}>
            Read
          </button>
        ) : mode === 'receipt' ? (
          <button className="cam-btn" aria-label="Past trips" onClick={() => navigate('/trips')}>
            <Icon name="history" size={20} />
          </button>
        ) : mode === 'recipe' ? (
          <button className="cam-btn" aria-label="Paste a recipe link" onClick={() => navigate('/meals/dishes', { replace: true, state: { addRecipe: true } })}>
            <Icon name="link" size={20} />
          </button>
        ) : (
          <span />
        )}
      </div>

      <input ref={fileRef} type="file" accept="image/*" multiple={multi} hidden onChange={(e) => void onFiles(e.target.files)} />

      {busy && (
        <div className="camera__busy" role="status" aria-live="polite">
          <span className="spinner" aria-hidden="true" />
          <p>{busy}</p>
          <p className="muted" style={{ color: '#C7C5D0', fontSize: 14 }}>This can take up to a minute.</p>
        </div>
      )}

      {(barcode || typing) && (
        <BarcodeSheet
          code={barcode}
          onClose={() => {
            setBarcode(null);
            setTyping(false);
          }}
        />
      )}
      {tag && <PriceTagSheet tag={tag} onClose={() => setTag(null)} />}
    </div>
  );
}
