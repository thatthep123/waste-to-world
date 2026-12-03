import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Camera, CheckCircle2, CircleStop, MapPin, Trash2, TriangleAlert, Video, X } from 'lucide-react';
import type { Language } from './catalog';
import { WasteBinIcon, wasteBins } from './WasteBin';
import type { BinCategory } from './WasteBin';
import { useGame } from './store';
import { playSound } from './soundManager';

const choices = ['video/webm;codecs=vp8', 'video/webm', 'video/mp4'];
const maxBytes = 20_000_000;
type Clip = { url: string; duration: number; bytes: number; blob: Blob; requestId: string };
type ScanResult = { verdict: string; awardedEp: number; elapsedMs?: number; category?: string; binCategory?: string; capped?: boolean };
const categoryNames: Record<string, [string, string]> = {
  food: ['Food waste', 'เศษอาหาร'],
  recyclable: ['Recyclable waste', 'ขยะรีไซเคิล'],
  general: ['General waste', 'ขยะทั่วไป'],
  hazardous: ['Hazardous waste', 'ขยะอันตราย'],
  unknown: ['Unknown', 'ไม่ทราบประเภท'],
};

export default function CameraPreview({
  language,
  verify,
  directGeminiDemo = false,
}: {
  language: Language;
  verify?: (blob: Blob, id: string) => Promise<ScanResult>;
  directGeminiDemo?: boolean;
}) {
  const th = language === 'th';
  const openMap = useGame(state => state.openWasteMap);
  const cameraPermission = useGame(state => state.cameraPermission);
  const setCameraStatus = useGame(state => state.setCameraStatus);

  const noCameraMode = cameraPermission === 'denied' || cameraPermission === 'unavailable';
  const [phase, setPhase] = useState<'idle' | 'requesting' | 'ready' | 'recording' | 'review'>(
    noCameraMode ? 'idle' : 'requesting'
  );
  const [seconds, setSeconds] = useState(0);
  const [message, setMessage] = useState('');
  const [clip, setClip] = useState<Clip>();
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<ScanResult>();
  const resultDialog = useRef<HTMLDialogElement>(null);
  const dismissResult = useRef<HTMLButtonElement>(null);
  const deleteClip = useRef<HTMLButtonElement>(null);
  const resultTitleId = useId();
  const resultDetailsId = useId();
  const live = useRef<HTMLVideoElement>(null);
  const media = useRef<MediaStream | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const started = useRef(0);
  const stopped = useRef<number | undefined>(undefined);
  const url = useRef<string | undefined>(undefined);
  const mounted = useRef(false);
  const cameraRequest = useRef(0);

  const releaseCamera = useCallback(() => {
    media.current?.getTracks().forEach(track => track.stop());
    media.current = null;
    if (live.current) live.current.srcObject = null;
  }, []);

  const openCamera = useCallback(async () => {
    const request = ++cameraRequest.current;
    setMessage('');
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setPhase('idle');
      setCameraStatus('unavailable', true);
      setMessage(
        th
          ? 'เบราว์เซอร์นี้ยังเปิดกล้องไม่ได้ ต้องใช้ HTTPS หรือ localhost'
          : 'Camera recording requires a supported browser on HTTPS or localhost.'
      );
      return;
    }
    if (!choices.some(type => MediaRecorder.isTypeSupported(type))) {
      setPhase('idle');
      setMessage(th ? 'อุปกรณ์นี้ไม่รองรับ WebM หรือ MP4' : 'This browser cannot record WebM or MP4.');
      return;
    }
    setPhase('requesting');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' }, width: { max: 1280 }, height: { max: 720 }, frameRate: { ideal: 25, max: 30 } },
      });
      if (request !== cameraRequest.current || !mounted.current) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      setCameraStatus('granted', true);
      media.current = stream;
      if (live.current) live.current.srcObject = stream;
      for (const track of stream.getVideoTracks()) {
        track.addEventListener(
          'ended',
          () => {
            if (!mounted.current || media.current !== stream || recorder.current?.state === 'recording') return;
            releaseCamera();
            setPhase('idle');
            setMessage(th ? 'กล้องหยุดทำงาน กรุณาเปิดใหม่' : 'The camera stopped. Try opening it again.');
          },
          { once: true }
        );
      }
      setPhase('ready');
    } catch (err) {
      if (request !== cameraRequest.current || !mounted.current) return;
      releaseCamera();
      setPhase('idle');
      const errName = err instanceof Error ? err.name : '';
      setCameraStatus(errName === 'NotFoundError' || errName === 'DevicesNotFoundError' ? 'unavailable' : 'denied', true);
      setMessage(
        th
          ? 'เปิดกล้องไม่สำเร็จ ตรวจสิทธิ์กล้องในเบราว์เซอร์แล้วลองอีกครั้ง'
          : 'Could not open the camera. Check permissions and try again.'
      );
    }
  }, [releaseCamera, setCameraStatus, th]);

  useEffect(() => {
    mounted.current = true;
    if (!noCameraMode) {
      void openCamera();
    }
    return () => {
      mounted.current = false;
      cameraRequest.current++;
      window.clearInterval(timer.current);
      const active = recorder.current;
      if (active) {
        active.onstop = null;
        active.onerror = null;
        active.ondataavailable = null;
        if (active.state === 'recording') active.stop();
      }
      releaseCamera();
      if (url.current) URL.revokeObjectURL(url.current);
    };
  }, [noCameraMode, openCamera, releaseCamera]);

  useEffect(() => {
    if (phase === 'ready') void live.current?.play().catch(() => undefined);
  }, [phase]);

  useEffect(() => {
    const dialog = resultDialog.current;
    if (result && dialog && !dialog.open) {
      if (result.verdict === 'verified_correct') {
        playSound('reward_ep_gain');
        playSound('mascot_elephant_cheer');
      } else {
        playSound('ui_error');
      }
      dialog.showModal();
      dismissResult.current?.focus();
    }
  }, [result]);

  function stop() {
    window.clearInterval(timer.current);
    if (recorder.current?.state === 'recording') {
      playSound('scan_rec_stop');
      stopped.current = performance.now();
      recorder.current.stop();
    }
  }
  function clear() {
    if (url.current) URL.revokeObjectURL(url.current);
    url.current = undefined;
    setClip(undefined);
    setResult(undefined);
    setSeconds(0);
    void openCamera();
  }
  function record() {
    const stream = media.current;
    if (phase !== 'ready' || !stream || recorder.current?.state === 'recording') return;
    const mime = choices.find(type => MediaRecorder.isTypeSupported(type));
    if (!mime) return;
    setMessage('');
    setSeconds(0);
    try {
      const handler = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 1_500_000 });
      recorder.current = handler;
      const chunks: Blob[] = [];
      let bytes = 0;
      let tooLarge = false;
      let failed = false;
      handler.ondataavailable = event => {
        bytes += event.data.size;
        if (bytes > maxBytes) {
          tooLarge = true;
          stop();
          return;
        }
        if (event.data.size) chunks.push(event.data);
      };
      handler.onerror = () => {
        failed = true;
        stop();
        releaseCamera();
        if (mounted.current) {
          setPhase('idle');
          setMessage(th ? 'การบันทึกขัดข้อง ลองใหม่' : 'Recording failed. Try again.');
        }
      };
      handler.onstop = () => {
        window.clearInterval(timer.current);
        const duration = ((stopped.current ?? performance.now()) - started.current) / 1000;
        if (media.current === stream) releaseCamera();
        recorder.current = null;
        if (!mounted.current || failed) return;
        const issue = tooLarge
          ? th
            ? 'คลิปใหญ่เกิน 20 MB'
            : 'The recording exceeded 20 MB.'
          : !bytes
            ? th
              ? 'กล้องไม่ได้ส่งภาพสำหรับบันทึก ลองเปิดกล้องอีกครั้ง'
              : 'The camera produced no video. Restart the camera and try again.'
            : duration < 5 || duration > 15.6
              ? th
                ? 'คลิปต้องยาว 5–15 วินาที'
                : 'Record a clip between 5 and 15 seconds.'
              : null;
        if (issue) {
          setPhase('idle');
          setMessage(issue);
          return;
        }
        const blob = new Blob(chunks, { type: handler.mimeType });
        const clipUrl = URL.createObjectURL(blob);
        url.current = clipUrl;
        setClip({ url: clipUrl, duration, bytes, blob, requestId: crypto.randomUUID() });
        setPhase('review');
      };
      started.current = performance.now();
      stopped.current = undefined;
      handler.start(250);
      playSound('scan_rec_start');
      setPhase('recording');
      timer.current = window.setInterval(() => {
        const elapsed = (performance.now() - started.current) / 1000;
        setSeconds(Math.min(15, Math.floor(elapsed)));
        if (elapsed >= 15) stop();
      }, 100);
    } catch {
      releaseCamera();
      recorder.current = null;
      if (mounted.current) {
        setPhase('idle');
        setMessage(th ? 'การบันทึกขัดข้อง ลองใหม่' : 'Recording failed. Try again.');
      }
    }
  }

  async function sendClip() {
    if (!verify || !clip || sending || result) return;
    setSending(true);
    setMessage('');
    try {
      setResult(await verify(clip.blob, clip.requestId));
    } catch (error) {
      const code = error instanceof Error ? error.message : '';
      const en: Record<string, string> = {
        VERIFICATION_PROCESSING: 'Still processing. Check again shortly.',
        GEMINI_QUOTA: 'Gemini quota reached. Try again when quota is available.',
        VERIFICATION_BUSY: 'A clip is already being checked. Try again shortly.',
        INVALID_VIDEO: 'This file could not be decoded.',
        VERIFICATION_TIMEOUT: 'The AI timed out. Record a new clip to try again.',
        VERIFICATION_FAILED: 'This attempt failed. Record a new clip to try again.',
        SCAN_LIMIT: 'Daily scan limit reached.',
        VIDEO_DURATION: 'The clip must be 5–15 seconds.',
      };
      const thai: Record<string, string> = {
        VERIFICATION_PROCESSING: 'ระบบกำลังตรวจ ลองเช็กอีกครั้ง',
        GEMINI_QUOTA: 'โควตา Gemini เต็ม ลองอีกครั้งเมื่อมีโควตา',
        VERIFICATION_BUSY: 'ระบบกำลังตรวจอีกคลิป ลองใหม่ในอีกสักครู่',
        INVALID_VIDEO: 'ระบบอ่านไฟล์วิดีโอนี้ไม่ได้',
        VERIFICATION_TIMEOUT: 'AI ใช้เวลานานเกินกำหนด กรุณาถ่ายใหม่',
        VERIFICATION_FAILED: 'ตรวจคลิปนี้ไม่สำเร็จ กรุณาถ่ายใหม่',
        SCAN_LIMIT: 'ครบจำนวนครั้งที่ตรวจได้วันนี้แล้ว',
        VIDEO_DURATION: 'คลิปต้องยาว 5–15 วินาที',
      };
      setMessage((th ? thai : en)[code] ?? (th ? 'ตรวจคลิปไม่ได้ ลองใหม่ภายหลัง' : 'Could not verify the clip. Try again later.'));
    } finally {
      setSending(false);
    }
  }

  const verdictLabel =
    result?.verdict === 'verified_correct'
      ? th
        ? 'แยกถูก! รับคะแนน EP แล้ว'
        : 'Sorted correctly!'
      : result?.verdict === 'verified_incorrect'
        ? th
          ? 'ทิ้งผิดถัง'
          : 'Wrong bin'
        : result?.verdict === 'duplicate'
          ? th
            ? 'เคยส่งคลิปนี้แล้ว'
            : 'Clip already submitted'
          : th
            ? 'หลักฐานไม่พอ กรุณาถ่ายใหม่'
            : 'Evidence unclear. Please record again.';
  const category = result?.category && result.verdict !== 'inconclusive' ? categoryNames[result.category]?.[th ? 1 : 0] : undefined;
  const wrongBin = result?.verdict === 'verified_incorrect';
  const bin = result?.binCategory && result.binCategory !== 'unknown' ? categoryNames[result.binCategory]?.[th ? 1 : 0] : undefined;
  const explanation = wrongBin
    ? category && bin
      ? th
        ? `AI เห็น${category}ถูกทิ้งลงในถังสำหรับ${bin}`
        : `AI detected ${category.toLowerCase()} in a bin for ${bin.toLowerCase()}.`
      : th
        ? 'ประเภทขยะไม่ตรงกับถังที่ใช้ ลองดูป้ายบนถังก่อนทิ้ง'
        : 'The waste category does not match the bin. Check the label on the bin before disposal.'
    : undefined;
  const correctCategory =
    wrongBin && result.category && Object.hasOwn(wasteBins, result.category) ? (result.category as BinCategory) : undefined;
  const correctBin = correctCategory ? wasteBins[correctCategory] : undefined;
  const binTip = correctBin && correctCategory && (
    <div className="scan-bin-tip" data-category={correctCategory}>
      <WasteBinIcon category={correctCategory} />
      <span>
        <small>{th ? 'ถังที่ควรใช้' : 'Correct bin'}</small>
        <b>{correctBin.labels[th ? 1 : 0]}</b>
        <small className="scan-bin-color">{correctBin.color[th ? 1 : 0]}</small>
      </span>
    </div>
  );
  const quotaNote = result?.capped ? (th ? 'จ่ายตามโควตา EP ที่เหลือของวันนี้' : 'Limited by today’s EP allowance.') : undefined;
  const mapButton = correctCategory && (
    <button type="button" className="outline scan-map-launch" onClick={() => openMap(correctCategory)}>
      <MapPin size={17} aria-hidden="true" />
      {th ? 'หาถังประเภทนี้' : 'Find this type of bin'}
    </button>
  );

  return (
    <div className="camera-panel">
      <div
        className={'cozy-alert ' + (noCameraMode ? 'warning' : 'success')}
        data-testid="scan-camera-status"
        data-camera-permission={cameraPermission}
      >
        {noCameraMode ? <TriangleAlert size={18} aria-hidden="true" /> : <CheckCircle2 size={18} aria-hidden="true" />}
        <span>
          {cameraPermission === 'granted'
            ? th
              ? 'สถานะกล้อง: อนุญาตแล้ว — พร้อมถ่ายคลิปคัดแยกขยะรับ EP'
              : 'Camera status: Permitted — ready to record waste sorting clips for EP.'
            : cameraPermission === 'denied'
              ? th
                ? 'สถานะกล้อง: โหมดทดสอบไม่มีกล้อง (ไม่ได้รับอนุญาต) — สามารถกดเปิดกล้องอีกครั้งได้เมื่ออนุญาตในเบราว์เซอร์'
                : 'Camera status: No-Camera Test Mode (Permission denied) — enable camera in browser settings and retry.'
              : th
                ? 'สถานะกล้อง: โหมดทดสอบไม่มีกล้อง (ไม่พบอุปกรณ์กล้อง)'
                : 'Camera status: No-Camera Test Mode (No camera device available).'}
        </span>
      </div>

      <div className="scan-viewfinder" data-phase={phase}>
        <video ref={live} autoPlay playsInline muted hidden={phase !== 'ready' && phase !== 'recording'} data-testid="camera-live" />
        {clip && <video src={clip.url} controls playsInline muted data-testid="camera-review" />}
        {(phase === 'idle' || phase === 'requesting') && (
          <Video className="scan-camera-placeholder" size={52} strokeWidth={1.5} aria-hidden="true" />
        )}
        {phase === 'ready' && (
          <span className="scan-view-corners" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
          </span>
        )}
        {phase === 'recording' && (
          <p className="scan-recording-clock" role="status">
            <i />
            {seconds} / 15 s
          </p>
        )}
        {phase !== 'review' && (
          <div className="scan-view-controls">
            {phase === 'requesting' ? (
              <span role="status">{th ? 'กำลังเปิดกล้อง…' : 'Opening camera…'}</span>
            ) : phase === 'idle' ? (
              <button type="button" className="primary" onClick={() => void openCamera()}>
                <Camera size={18} />
                {th ? 'เปิดกล้องอีกครั้ง' : 'Open camera again'}
              </button>
            ) : phase === 'ready' ? (
              <button type="button" className="primary" onClick={record}>
                <span className="scan-record-dot" aria-hidden="true" />
                {th ? 'เริ่มถ่ายวิดีโอ' : 'Start recording'}
              </button>
            ) : (
              <button type="button" className="primary" disabled={seconds < 5} onClick={stop}>
                <CircleStop size={18} />
                {th ? 'หยุดบันทึก' : 'Stop recording'}
              </button>
            )}
          </div>
        )}
      </div>

      {message && <p role="alert" className="cozy-alert error">{message}</p>}
      {clip && (
        <p role="status" data-testid="camera-clip">
          {clip.duration.toFixed(1)} s · {(clip.bytes / 1024).toFixed(0)} KB
        </p>
      )}
      {clip && (
        <div className="camera-actions">
          {verify && !result && (
            <button type="button" className="primary" disabled={sending} onClick={() => void sendClip()}>
              {sending ? (th ? 'กำลังตรวจ…' : 'Checking…') : th ? 'ส่งคลิปให้ AI ตรวจ' : 'Submit clip for AI verification'}
            </button>
          )}
          <button type="button" ref={deleteClip} className="outline" disabled={sending} onClick={clear}>
            <Trash2 size={17} />
            {th ? 'ลบคลิป' : 'Delete clip'}
          </button>
        </div>
      )}

      <p className="muted">
        {directGeminiDemo
          ? th
            ? 'ถ่ายให้เห็นขยะ ป้ายถัง และจังหวะทิ้ง 5–15 วินาที หลีกเลี่ยงข้อมูลส่วนบุคคล แล้วส่งให้ Google Gemini ตรวจ'
            : 'Record the waste, bin label, and disposal for 5–15 seconds. Avoid personal data, then submit to Google Gemini.'
          : verify
            ? th
              ? 'ถ่ายให้เห็นขยะ ป้ายถัง และจังหวะทิ้ง หลีกเลี่ยงใบหน้า เมื่อกดส่ง ระบบจะส่งคลิปให้ Gemini ผ่าน OpenRouter'
              : 'Show the waste, bin label, and disposal. Avoid faces. Submitting sends the clip to Gemini through OpenRouter.'
            : th
              ? 'ถ่ายให้เห็นขยะ ป้ายถัง และจังหวะทิ้ง คลิปอยู่ในเบราว์เซอร์และไม่ส่งออกไป'
              : 'Show the waste, bin label, and disposal. This preview stays in the browser.'}
      </p>

      {result && (
        <>
          <div className={'scan-result' + (wrongBin ? ' scan-result-warning' : '')}>
            <strong>
              {verdictLabel} · +{result.awardedEp} EP
            </strong>
            {explanation ? <p>{explanation}</p> : category && <span>{category}</span>}
            {binTip}
            {mapButton}
            {quotaNote && <span>{quotaNote}</span>}
            {directGeminiDemo && typeof result.elapsedMs === 'number' && (
              <span>
                {(result.elapsedMs / 1000).toFixed(2)} {th ? 'วินาที' : 's'}
              </span>
            )}
          </div>
          <dialog
            ref={resultDialog}
            className={'scan-dialog' + (wrongBin ? ' scan-dialog-warning' : '')}
            aria-labelledby={resultTitleId}
            aria-describedby={resultDetailsId}
            onClose={() => {
              playSound('ui_modal_close');
              deleteClip.current?.focus();
            }}
          >
            <div className="dialog-top-close">
              <button
                type="button"
                className="outline dialog-close-x"
                aria-label={th ? 'ปิดหน้าต่าง' : 'Close dialog'}
                onClick={() => resultDialog.current?.close()}
              >
                <X size={20} aria-hidden="true" />
              </button>
            </div>
            {!wrongBin && (
              <img
                src="/assets/elephant_cheering.png"
                alt={th ? 'น้องช้างดีใจ!' : 'Cheering CMU Elephant'}
                className="reward-elephant-img"
              />
            )}
            <h2 id={resultTitleId}>
              {wrongBin && <TriangleAlert size={22} aria-hidden="true" />}
              {verdictLabel}
            </h2>
            <div id={resultDetailsId} className="scan-result">
              {explanation ? <p>{explanation}</p> : category && <span>{category}</span>}
              {binTip}
              <strong>+{result.awardedEp} EP</strong>
              {quotaNote && <span>{quotaNote}</span>}
            </div>
            <button type="button" ref={dismissResult} className="primary" onClick={() => resultDialog.current?.close()}>
              {th ? 'ตกลง' : 'OK'}
            </button>
            {mapButton}
          </dialog>
        </>
      )}
    </div>
  );
}
