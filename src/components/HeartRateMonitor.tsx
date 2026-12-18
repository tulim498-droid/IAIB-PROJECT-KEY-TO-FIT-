import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Flashlight,
  Hand,
  Heart,
  Info,
  RefreshCw,
  Square,
  Trash2,
} from 'lucide-react';
import { HeartRateReading } from '../types/fitness';
import {
  analyzeFingerFrame,
  checkFingerCoverage,
  PPGAnalysisResult,
  processPPGBuffer,
  RawColorSample,
} from '../utils/ppgSignalProcessor';

interface HeartRateMonitorProps {
  readings: HeartRateReading[];
  onSaveReading: (reading: HeartRateReading) => void;
  onDeleteReading: (id: string) => void;
}

type MeasureMode = 'camera' | 'tap';

const CONTEXT_LABELS = ['Resting check', 'Post-walk check', 'Post-workout check', 'Study break check'];

export const HeartRateMonitor: React.FC<HeartRateMonitorProps> = ({
  readings,
  onSaveReading,
  onDeleteReading,
}) => {
  const [mode, setMode] = useState<MeasureMode>('camera');
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [isMeasuring, setIsMeasuring] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [contextLabel, setContextLabel] = useState(CONTEXT_LABELS[0]);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  // Live optical PPG state
  const [ppgResult, setPpgResult] = useState<PPGAnalysisResult>({
    status: 'waiting-finger',
    statusMessage: 'Tap "Start Camera Pulse Check" and cover the camera lens gently with your fingertip.',
    bpm: null,
    confidence: 0,
    waveform: [],
    beatDetected: false,
    channelUsed: 'green',
    bufferSeconds: 0,
  });
  const [lockedSamplesBpm, setLockedSamplesBpm] = useState<number[]>([]);
  const [elapsedCaptureSec, setElapsedCaptureSec] = useState(0);

  // Manual Tap-Tempo fallback state
  const [tapTimestamps, setTapTimestamps] = useState<number[]>([]);
  const [tapBpm, setTapBpm] = useState<number | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const roiCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const waveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const samplesRef = useRef<RawColorSample[]>([]);
  const lastBpmRef = useRef<number | null>(null);
  const lastAnalysisTimeRef = useRef<number>(0);
  const captureStartRef = useRef<number>(0);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Ignore track stop errors
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setIsMeasuring(false);
    setTorchOn(false);
    setTorchSupported(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  useEffect(() => {
    if (!saveNotice) return;
    const t = window.setTimeout(() => setSaveNotice(null), 3000);
    return () => window.clearTimeout(t);
  }, [saveNotice]);

  // Draw live ECG-style PPG waveform on canvas
  useEffect(() => {
    const canvas = waveCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;
    ctx.clearRect(0, 0, width, height);

    // Subtle oscilloscope grid
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= width; x += 36) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = 0; y <= height; y += 28) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    const wave = ppgResult.waveform;
    if (wave.length < 2) {
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, height / 2);
      ctx.lineTo(width, height / 2);
      ctx.stroke();
      return;
    }

    const grad = ctx.createLinearGradient(0, 0, width, 0);
    grad.addColorStop(0, '#0ea5e9');
    grad.addColorStop(0.5, '#10b981');
    grad.addColorStop(1, '#f43f5e');

    ctx.strokeStyle = grad;
    ctx.lineWidth = 2.6;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();

    for (let i = 0; i < wave.length; i += 1) {
      const x = (i / (wave.length - 1)) * width;
      const y = height / 2 - wave[i] * (height * 0.36);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }, [ppgResult.waveform]);

  const toggleTorch = async (desired: boolean) => {
    const stream = streamRef.current;
    if (!stream) return;
    const videoTrack = stream.getVideoTracks()[0];
    if (!videoTrack) return;
    try {
      await videoTrack.applyConstraints({
        advanced: [{ torch: desired } as MediaTrackConstraintSet],
      });
      setTorchOn(desired);
    } catch {
      setTorchSupported(false);
      setTorchOn(false);
    }
  };

  const startCameraMeasurement = async (requestedFacing: 'environment' | 'user' = facingMode) => {
    stopCamera();
    setCameraError(null);
    setLockedSamplesBpm([]);
    setElapsedCaptureSec(0);
    samplesRef.current = [];
    lastBpmRef.current = null;
    lastAnalysisTimeRef.current = 0;

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError(
        'Camera access is unavailable in this browser context. Use the Manual Tap Mode beside it to measure pulse accurately.',
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: requestedFacing },
          width: { ideal: 320 },
          height: { ideal: 240 },
          frameRate: { ideal: 30, min: 15 },
        },
      });

      streamRef.current = stream;
      const videoTrack = stream.getVideoTracks()[0];

      // Enable torch automatically on phones with rear flash for clinical-grade finger illumination
      if (videoTrack && typeof videoTrack.getCapabilities === 'function') {
        const caps = videoTrack.getCapabilities() as MediaTrackCapabilities & { torch?: boolean };
        if (caps && caps.torch) {
          setTorchSupported(true);
          try {
            await videoTrack.applyConstraints({
              advanced: [{ torch: true } as MediaTrackConstraintSet],
            });
            setTorchOn(true);
          } catch {
            setTorchOn(false);
          }
        }
      }

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      setIsMeasuring(true);
      captureStartRef.current = performance.now();

      const processFrame = (now: number) => {
        if (!streamRef.current || !videoRef.current) return;
        const video = videoRef.current;

        if (video.readyState >= 2 && video.videoWidth > 0) {
          if (!roiCanvasRef.current) {
            roiCanvasRef.current = document.createElement('canvas');
            roiCanvasRef.current.width = 64;
            roiCanvasRef.current.height = 64;
          }
          const roiCanvas = roiCanvasRef.current;
          const ctx = roiCanvas.getContext('2d', { willReadFrequently: true });
          if (ctx) {
            // Center 50% ROI reduces lens edge vignetting errors
            const sx = video.videoWidth * 0.25;
            const sy = video.videoHeight * 0.25;
            const sw = video.videoWidth * 0.5;
            const sh = video.videoHeight * 0.5;
            ctx.drawImage(video, sx, sy, sw, sh, 0, 0, 64, 64);
            const imgData = ctx.getImageData(0, 0, 64, 64);
            const frameStats = analyzeFingerFrame(imgData);
            const coverage = checkFingerCoverage(frameStats);

            if (!coverage.ok) {
              // Reset buffer cleanly when finger is lifted so stale data never skews BPM
              samplesRef.current = [];
              lastBpmRef.current = null;
              setPpgResult((prev) => ({
                ...prev,
                status: coverage.status,
                statusMessage: coverage.message,
                confidence: 0,
                beatDetected: false,
              }));
            } else {
              samplesRef.current.push({
                t: now,
                r: frameStats.r,
                g: frameStats.g,
                b: frameStats.b,
              });

              // Keep ~11 seconds of raw frames
              const cutoff = now - 11000;
              if (samplesRef.current.length > 40 && samplesRef.current[0].t < cutoff) {
                samplesRef.current = samplesRef.current.filter((s) => s.t >= cutoff);
              }

              // Run DSP consensus every 220ms for smooth UI & low CPU load
              if (now - lastAnalysisTimeRef.current >= 220) {
                lastAnalysisTimeRef.current = now;
                const result = processPPGBuffer(samplesRef.current, lastBpmRef.current);
                if (result.bpm !== null) {
                  lastBpmRef.current = result.bpm;
                }
                setPpgResult(result);
                setElapsedCaptureSec(Math.round((now - captureStartRef.current) / 1000));

                if (result.status === 'locked' && result.bpm !== null) {
                  setLockedSamplesBpm((prev) => [...prev.slice(-24), result.bpm!]);
                }
              }
            }
          }
        }

        rafRef.current = requestAnimationFrame(processFrame);
      };

      rafRef.current = requestAnimationFrame(processFrame);
    } catch (err) {
      const msg =
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Camera permission was declined. Allow camera access in your browser settings or use Manual Tap Mode.'
          : 'Could not open the camera on this device. Try switching camera mode or use Manual Tap Mode.';
      setCameraError(msg);
      stopCamera();
    }
  };

  const handleSwitchCamera = () => {
    const next = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(next);
    if (isMeasuring) {
      void startCameraMeasurement(next);
    }
  };

  const stabilizedBpm = (() => {
    if (lockedSamplesBpm.length >= 4) {
      const sorted = [...lockedSamplesBpm].sort((a, b) => a - b);
      return sorted[Math.floor(sorted.length / 2)];
    }
    return ppgResult.bpm;
  })();

  const handleSaveOpticalReading = () => {
    if (!stabilizedBpm) return;
    onSaveReading({
      id: `hr-${Date.now()}`,
      bpm: stabilizedBpm,
      confidence: ppgResult.confidence,
      method: 'camera-ppg',
      contextLabel,
      timestamp: Date.now(),
    });
    setSaveNotice(`Saved ${stabilizedBpm} BPM (${contextLabel}) to your local log.`);
  };

  // Manual Tap-Tempo BPM calculator
  const handleManualTap = () => {
    const now = performance.now();
    setTapTimestamps((prev) => {
      // Reset if gap > 2.5 seconds
      const fresh = prev.length > 0 && now - prev[prev.length - 1] > 2500 ? [now] : [...prev, now];
      const recent = fresh.slice(-10);
      if (recent.length >= 3) {
        const intervals: number[] = [];
        for (let i = 1; i < recent.length; i += 1) {
          intervals.push((recent[i] - recent[i - 1]) / 1000);
        }
        const sorted = [...intervals].sort((a, b) => a - b);
        const median = sorted[Math.floor(sorted.length / 2)];
        const bpm = Math.round(60 / median);
        if (bpm >= 40 && bpm <= 210) {
          setTapBpm(bpm);
        }
      } else {
        setTapBpm(null);
      }
      return recent;
    });
  };

  const handleSaveTapReading = () => {
    if (!tapBpm) return;
    onSaveReading({
      id: `hr-tap-${Date.now()}`,
      bpm: tapBpm,
      confidence: Math.min(95, 60 + tapTimestamps.length * 4),
      method: 'tap-tempo',
      contextLabel,
      timestamp: Date.now(),
    });
    setSaveNotice(`Saved ${tapBpm} BPM via Tap Mode.`);
  };

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-slate-200">
          <div>
            <h2 className="text-2xl font-extrabold text-slate-900">
              Optical Heart Rate Monitor
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Measure beats per minute using your phone&apos;s camera and flashlight (PPG) or manual pulse tapping.
            </p>
          </div>

          {/* Mode Toggle */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl self-start lg:self-auto">
            <button
              type="button"
              onClick={() => setMode('camera')}
              className={`min-h-[44px] px-4 py-2 rounded-lg text-sm font-semibold transition-all flex items-center gap-2 whitespace-nowrap ${
                mode === 'camera'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Camera className="w-4 h-4" aria-hidden="true" />
              Camera PPG
            </button>
            <button
              type="button"
              onClick={() => {
                stopCamera();
                setMode('tap');
              }}
              className={`min-h-[44px] px-4 py-2 rounded-lg text-sm font-semibold transition-all flex items-center gap-2 whitespace-nowrap ${
                mode === 'tap'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Hand className="w-4 h-4" aria-hidden="true" />
              Tap Pulse Mode
            </button>
          </div>
        </div>

        {/* Non-medical informational banner */}
        <div className="mt-4 px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-700 flex items-start gap-2.5">
          <Info className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            Designed for general movement intensity curiosity only. Optical camera readings are estimates and not intended for medical decisions.
          </span>
        </div>

        {saveNotice && (
          <div
            role="status"
            className="mt-4 px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm font-medium flex items-center gap-2"
          >
            <Check className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
            <span>{saveNotice}</span>
          </div>
        )}

        {mode === 'camera' ? (
          <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left: Camera Preview & Controls */}
            <div className="lg:col-span-5 space-y-4">
              <div
                className={`relative rounded-2xl overflow-hidden border transition-colors ${
                  facingMode === 'user' && isMeasuring
                    ? 'border-4 border-rose-100 bg-rose-50'
                    : 'border-slate-200 bg-slate-900'
                }`}
              >
                <div className="aspect-[4/3] w-full flex items-center justify-center relative">
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    className={`w-full h-full object-cover ${isMeasuring ? 'opacity-100' : 'opacity-25'}`}
                  />
                  {!isMeasuring && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center p-5 text-center text-white">
                      <Camera className="w-10 h-10 text-sky-400 mb-2" aria-hidden="true" />
                      <p className="text-sm font-semibold">
                        {facingMode === 'environment'
                          ? 'Phone Rear Camera + Torch Ready'
                          : 'Front Camera Mode Ready'}
                      </p>
                      <p className="text-xs text-slate-300 mt-1 max-w-xs">
                        Rest your fingertip lightly over the lens without pressing hard so blood flow stays steady.
                      </p>
                    </div>
                  )}

                  {isMeasuring && (
                    <div className="absolute bottom-3 left-3 right-3 px-3 py-2 rounded-xl bg-slate-950/80 backdrop-blur-sm text-white text-xs flex items-center justify-between gap-2">
                      <span className="font-medium truncate">{ppgResult.statusMessage}</span>
                      <span className="font-mono tabular-nums shrink-0 text-sky-300">
                        {elapsedCaptureSec}s
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {cameraError && (
                <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs sm:text-sm font-medium">
                  {cameraError}
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                {!isMeasuring ? (
                  <button
                    type="button"
                    onClick={() => void startCameraMeasurement(facingMode)}
                    className="flex-1 min-h-[46px] px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                  >
                    <Camera className="w-4 h-4" aria-hidden="true" />
                    Start Camera Pulse Check
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={stopCamera}
                    className="flex-1 min-h-[46px] px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                  >
                    <Square className="w-4 h-4" aria-hidden="true" />
                    Stop Camera
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleSwitchCamera}
                  className="min-h-[46px] px-3.5 py-2.5 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-semibold flex items-center gap-1.5 whitespace-nowrap"
                >
                  <RefreshCw className="w-4 h-4" aria-hidden="true" />
                  {facingMode === 'environment' ? 'Rear Cam' : 'Front Cam'}
                </button>

                {isMeasuring && torchSupported && (
                  <button
                    type="button"
                    onClick={() => void toggleTorch(!torchOn)}
                    className={`min-h-[46px] px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm font-semibold flex items-center gap-1.5 whitespace-nowrap ${
                      torchOn
                        ? 'bg-amber-50 border-amber-300 text-amber-800'
                        : 'border-slate-300 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Flashlight className="w-4 h-4" aria-hidden="true" />
                    {torchOn ? 'Flash On' : 'Flash Off'}
                  </button>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 p-3.5 text-xs text-slate-600 space-y-1">
                <p className="font-semibold text-slate-800">Tips for Highest Accuracy:</p>
                <p>1. Cover both the rear camera lens and LED flash gently with one fingertip.</p>
                <p>2. Avoid pressing too hard (excessive pressure reduces pulse amplitude).</p>
                <p>3. Hold your hand steady for 10–15 seconds until signal quality exceeds 60%.</p>
              </div>
            </div>

            {/* Right: Live BPM Telemetry & Waveform */}
            <div className="lg:col-span-7 flex flex-col justify-between space-y-4">
              <div className="rounded-2xl border border-slate-200 bg-slate-950 text-white p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-12 h-12 rounded-xl flex items-center justify-center transition-transform duration-150 ${
                        ppgResult.beatDetected ? 'scale-110 bg-rose-500' : 'scale-100 bg-rose-500/20'
                      }`}
                    >
                      <Heart
                        className={`w-6 h-6 ${ppgResult.beatDetected ? 'text-white fill-white' : 'text-rose-400'}`}
                        aria-hidden="true"
                      />
                    </div>
                    <div>
                      <span className="text-xs font-semibold text-slate-400 block">
                        Estimated Heart Rate
                      </span>
                      <div className="flex items-baseline gap-2">
                        <span className="text-4xl sm:text-5xl font-extrabold font-mono tabular-nums">
                          {stabilizedBpm ?? '--'}
                        </span>
                        <span className="text-sm font-semibold text-slate-400">BPM</span>
                      </div>
                    </div>
                  </div>

                  <div className="text-right">
                    <span className="text-xs text-slate-400 block">Signal Quality</span>
                    <span className="text-lg font-bold font-mono tabular-nums text-emerald-400">
                      {ppgResult.confidence}%
                    </span>
                    <span className="text-[11px] text-slate-400 block">
                      {ppgResult.channelUsed === 'green' ? 'Green Optical' : 'Red Optical'}
                    </span>
                  </div>
                </div>

                {/* Live PPG Wave Canvas */}
                <div className="mt-4 rounded-xl bg-slate-900/90 border border-slate-800 p-2">
                  <canvas
                    ref={waveCanvasRef}
                    width={540}
                    height={130}
                    className="w-full h-32 block"
                    aria-label="Live optical pulse waveform"
                  />
                </div>

                <div className="mt-3 flex items-center justify-between text-xs text-slate-300">
                  <span>
                    Status:{' '}
                    <strong className="text-white">
                      {ppgResult.status === 'locked'
                        ? 'Signal Locked'
                        : ppgResult.status === 'calibrating'
                          ? 'Calibrating'
                          : ppgResult.status === 'motion-artifact'
                            ? 'Hold Steady'
                            : 'Waiting for Finger'}
                    </strong>
                  </span>
                  <span className="font-mono tabular-nums">
                    Window: {ppgResult.bufferSeconds.toFixed(1)}s
                  </span>
                </div>
              </div>

              {/* Save Optical Reading */}
              <div className="rounded-xl border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex-1">
                  <label
                    htmlFor="hr-context-label"
                    className="block text-xs font-semibold text-slate-600 mb-1"
                  >
                    Activity Context
                  </label>
                  <select
                    id="hr-context-label"
                    value={contextLabel}
                    onChange={(e) => setContextLabel(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm text-slate-900 bg-white"
                  >
                    {CONTEXT_LABELS.map((label) => (
                      <option key={label} value={label}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  onClick={handleSaveOpticalReading}
                  disabled={!stabilizedBpm || ppgResult.confidence < 40}
                  className="min-h-[46px] px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 self-stretch sm:self-end"
                >
                  {stabilizedBpm ? `Save ${stabilizedBpm} BPM` : 'Lock Signal to Save'}
                </button>
              </div>
            </div>
          </div>
        ) : (
          /* Manual Tap-to-Measure Mode */
          <div className="mt-6 max-w-xl mx-auto text-center space-y-5">
            <p className="text-sm text-slate-600">
              Feel your pulse gently on your wrist or neck, then tap the button below in time with each beat (at least 4 taps).
            </p>

            <div className="p-6 rounded-2xl bg-slate-950 text-white">
              <span className="text-xs font-semibold text-slate-400 block">Tap-Measured Rate</span>
              <div className="mt-1 flex items-baseline justify-center gap-2">
                <span className="text-5xl font-extrabold font-mono tabular-nums">
                  {tapBpm ?? '--'}
                </span>
                <span className="text-sm font-semibold text-slate-400">BPM</span>
              </div>
              <p className="text-xs text-slate-400 mt-2 tabular-nums">
                {tapTimestamps.length} {tapTimestamps.length === 1 ? 'tap' : 'taps'} recorded
              </p>
            </div>

            <button
              type="button"
              onClick={handleManualTap}
              className="w-full min-h-[84px] rounded-2xl bg-rose-600 hover:bg-rose-700 active:scale-[0.98] text-white text-lg font-bold shadow-sm transition-transform"
            >
              Tap on Each Heartbeat
            </button>

            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setTapTimestamps([]);
                  setTapBpm(null);
                }}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50"
              >
                Reset Taps
              </button>
              <button
                type="button"
                onClick={handleSaveTapReading}
                disabled={!tapBpm}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-sm font-semibold"
              >
                {tapBpm ? `Save ${tapBpm} BPM` : 'Tap 3+ Beats to Save'}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Saved Pulse Log */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
        <h3 className="text-lg font-bold text-slate-900 mb-3">Saved Pulse Checks</h3>
        {readings.length === 0 ? (
          <p className="text-sm text-slate-600">
            No pulse checks saved yet. Measure with your camera or tap mode and save a reading above.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {readings.map((item) => (
              <li
                key={item.id}
                className="py-3 flex items-center justify-between gap-3"
              >
                <div>
                  <div className="flex items-baseline gap-2">
                    <span className="text-lg font-extrabold font-mono tabular-nums text-slate-900">
                      {item.bpm} BPM
                    </span>
                    <span className="text-sm font-semibold text-slate-700">
                      {item.contextLabel}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 tabular-nums mt-0.5">
                    {new Date(item.timestamp).toLocaleString()} ·{' '}
                    {item.method === 'camera-ppg'
                      ? `Camera PPG (${item.confidence}% quality)`
                      : 'Manual Tap'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteReading(item.id)}
                  aria-label="Delete pulse reading"
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};
