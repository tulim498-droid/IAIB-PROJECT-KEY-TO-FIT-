/**
 * High-precision browser Photoplethysmography (PPG) signal processor for fingertip-on-camera
 * optical pulse measurement on phones (rear camera + torch) and laptops (front camera + ambient/screen light).
 *
 * Accuracy & error-minimization techniques:
 * 1. Exact timestamp tracking + linear interpolation onto a uniform 30 Hz grid (eliminates mobile FPS jitter).
 * 2. Finger-presence, under-exposure, over-saturation, and sudden motion-step artifact rejection.
 * 3. Adaptive AC/DC normalized Green vs. Red channel selection based on cardiac-band SNR.
 * 4. Zero-phase moving-average detrending + smooth low-pass filtering (0.75 Hz – 3.2 Hz / 45 – 192 BPM).
 * 5. Consensus BPM estimation combining DFT Periodogram (with harmonic sub-octave check),
 *    Normalized Autocorrelation, and Inter-Beat Interval (IBI) median filtering.
 */

export interface RawColorSample {
  t: number; // performance.now() in ms
  r: number;
  g: number;
  b: number;
}

export type SignalStatus =
  | 'waiting-finger'
  | 'too-dark'
  | 'saturated'
  | 'motion-artifact'
  | 'calibrating'
  | 'locked';

export interface PPGAnalysisResult {
  status: SignalStatus;
  statusMessage: string;
  bpm: number | null;
  confidence: number; // 0 to 100
  waveform: number[]; // Normalized recent pulse wave (-1 to 1) for live canvas display
  beatDetected: boolean;
  channelUsed: 'green' | 'red';
  bufferSeconds: number;
}

const TARGET_FS = 30; // Uniform 30 Hz resampling grid
const MIN_BPM = 45;
const MAX_BPM = 192;

export function analyzeFingerFrame(
  imageData: ImageData,
): { r: number; g: number; b: number; spatialStd: number } {
  const data = imageData.data;
  const pixelCount = data.length / 4;
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let sumR2 = 0;

  // Sample every pixel in the compact ROI (e.g. 64x64)
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    sumR += r;
    sumG += g;
    sumB += b;
    sumR2 += r * r;
  }

  const r = sumR / pixelCount;
  const g = sumG / pixelCount;
  const b = sumB / pixelCount;
  const varianceR = Math.max(0, sumR2 / pixelCount - r * r);
  return { r, g, b, spatialStd: Math.sqrt(varianceR) };
}

export function checkFingerCoverage(sample: {
  r: number;
  g: number;
  b: number;
  spatialStd: number;
}): { ok: boolean; status: SignalStatus; message: string } {
  const { r, g, b, spatialStd } = sample;
  const brightness = 0.299 * r + 0.587 * g + 0.114 * b;

  if (brightness < 22) {
    return {
      ok: false,
      status: 'too-dark',
      message: 'Too dark — turn on flash or hold fingertip near a bright light.',
    };
  }

  if (r > 253 && g > 245 && b > 245) {
    return {
      ok: false,
      status: 'saturated',
      message: 'Light is clipping sensor — relax finger pressure slightly.',
    };
  }

  // With skin pressed over camera + flash/light, red dominates green/blue and texture is relatively uniform
  const isRedSkinDominant = r > 55 && r > g * 1.18 && r > b * 1.25 && spatialStd < 55;
  // On some laptop webcams with cool white screen light and thin finger press, green/red can be closer
  const isUniformCovered = brightness > 35 && brightness < 248 && spatialStd < 28 && r > b * 1.1;

  if (!isRedSkinDominant && !isUniformCovered) {
    return {
      ok: false,
      status: 'waiting-finger',
      message: 'Place your fingertip gently over the camera lens and light.',
    };
  }

  return {
    ok: true,
    status: 'calibrating',
    message: 'Finger detected — hold steady while locking onto pulse...',
  };
}

function resampleUniform(samples: RawColorSample[], windowMs: number): {
  r: number[];
  g: number[];
  durationSec: number;
} {
  const latestT = samples[samples.length - 1].t;
  const earliestAllowedT = latestT - windowMs;
  const relevant = samples.filter((s) => s.t >= earliestAllowedT);
  if (relevant.length < 15) {
    return { r: [], g: [], durationSec: 0 };
  }

  const startT = relevant[0].t;
  const durationMs = latestT - startT;
  const stepMs = 1000 / TARGET_FS;
  const count = Math.floor(durationMs / stepMs) + 1;
  const rOut: number[] = new Array(count);
  const gOut: number[] = new Array(count);

  let j = 0;
  for (let i = 0; i < count; i += 1) {
    const targetT = startT + i * stepMs;
    while (j < relevant.length - 2 && relevant[j + 1].t < targetT) {
      j += 1;
    }
    const s0 = relevant[j];
    const s1 = relevant[Math.min(j + 1, relevant.length - 1)];
    const span = s1.t - s0.t;
    const alpha = span > 0.001 ? Math.max(0, Math.min(1, (targetT - s0.t) / span)) : 0;
    rOut[i] = s0.r + (s1.r - s0.r) * alpha;
    gOut[i] = s0.g + (s1.g - s0.g) * alpha;
  }

  return {
    r: rOut,
    g: gOut,
    durationSec: durationMs / 1000,
  };
}

function bandpassFilter(raw: number[]): number[] {
  const n = raw.length;
  if (n < 30) return [];

  // Normalize AC/DC to remove illumination level differences
  let totalMean = 0;
  for (let i = 0; i < n; i += 1) totalMean += raw[i];
  totalMean /= n;
  if (totalMean < 1) return [];

  const acdc = raw.map((v) => (v - totalMean) / totalMean);

  // Detrend via ~0.7s centered moving average (removes baseline wander < 0.7 Hz)
  const baseRadius = Math.round(TARGET_FS * 0.35);
  const detrended = new Array<number>(n);
  for (let i = 0; i < n; i += 1) {
    const lo = Math.max(0, i - baseRadius);
    const hi = Math.min(n - 1, i + baseRadius);
    let sum = 0;
    for (let k = lo; k <= hi; k += 1) sum += acdc[k];
    detrended[i] = acdc[i] - sum / (hi - lo + 1);
  }

  // Smooth via ~0.13s centered moving average (suppresses high-frequency sensor noise > 3.5 Hz)
  const smoothRadius = 2;
  const smoothed = new Array<number>(n);
  for (let i = 0; i < n; i += 1) {
    const lo = Math.max(0, i - smoothRadius);
    const hi = Math.min(n - 1, i + smoothRadius);
    let sum = 0;
    for (let k = lo; k <= hi; k += 1) sum += detrended[k];
    smoothed[i] = sum / (hi - lo + 1);
  }

  // Apply Hann taper to first and last 10% to reduce spectral leakage
  const trimmed = smoothed.slice(3, Math.max(3, n - 3));
  const m = trimmed.length;
  if (m < 24) return trimmed;

  // Standardize variance
  let mean = 0;
  for (let i = 0; i < m; i += 1) mean += trimmed[i];
  mean /= m;
  let sq = 0;
  for (let i = 0; i < m; i += 1) {
    const d = trimmed[i] - mean;
    sq += d * d;
  }
  const std = Math.sqrt(sq / m);
  if (std < 1e-6) return trimmed.map(() => 0);
  return trimmed.map((v) => (v - mean) / std);
}

function applyHannWindow(signal: number[]): number[] {
  const n = signal.length;
  return signal.map((v, i) => v * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1))));
}

function estimateSpectrumBPM(signal: number[]): {
  bpm: number;
  snr: number;
} {
  const windowed = applyHannWindow(signal);
  const n = windowed.length;
  const powers: Array<{ bpm: number; power: number }> = [];

  for (let bpm = MIN_BPM; bpm <= MAX_BPM; bpm += 0.5) {
    const freqHz = bpm / 60;
    const omega = (2 * Math.PI * freqHz) / TARGET_FS;
    let cosSum = 0;
    let sinSum = 0;
    for (let i = 0; i < n; i += 1) {
      const angle = omega * i;
      cosSum += windowed[i] * Math.cos(angle);
      sinSum += windowed[i] * Math.sin(angle);
    }
    const power = (cosSum * cosSum + sinSum * sinSum) / n;
    powers.push({ bpm, power });
  }

  let totalPower = 0;
  let best = powers[0];
  for (const p of powers) {
    totalPower += p.power;
    if (p.power > best.power) {
      best = p;
    }
  }

  // Harmonic disambiguation: check if half-frequency (fundamental) has strong energy >= 45% of peak
  if (best.bpm >= 100) {
    const halfTarget = best.bpm / 2;
    if (halfTarget >= MIN_BPM) {
      const nearHalf = powers.filter((p) => Math.abs(p.bpm - halfTarget) <= 3.5);
      const maxHalf = nearHalf.reduce((m, p) => (p.power > m.power ? p : m), {
        bpm: halfTarget,
        power: 0,
      });
      if (maxHalf.power > best.power * 0.52) {
        best = maxHalf;
      }
    }
  }

  // Signal-to-noise ratio inside cardiac band
  const peakBandPower = powers
    .filter((p) => Math.abs(p.bpm - best.bpm) <= 4)
    .reduce((s, p) => s + p.power, 0);
  const snr = totalPower > 0 ? peakBandPower / totalPower : 0;

  return { bpm: best.bpm, snr };
}

function estimateAutocorrBPM(signal: number[]): { bpm: number | null; strength: number } {
  const n = signal.length;
  const minLag = Math.floor((60 / MAX_BPM) * TARGET_FS);
  const maxLag = Math.min(Math.floor((60 / MIN_BPM) * TARGET_FS), Math.floor(n * 0.65));
  if (maxLag <= minLag + 2) return { bpm: null, strength: 0 };

  let zeroLag = 0;
  for (let i = 0; i < n; i += 1) zeroLag += signal[i] * signal[i];
  if (zeroLag < 1e-6) return { bpm: null, strength: 0 };

  let bestLag = -1;
  let bestCorr = -1;
  for (let lag = minLag; lag <= maxLag; lag += 1) {
    let sum = 0;
    let e1 = 0;
    let e2 = 0;
    for (let i = 0; i < n - lag; i += 1) {
      sum += signal[i] * signal[i + lag];
      e1 += signal[i] * signal[i];
      e2 += signal[i + lag] * signal[i + lag];
    }
    const denom = Math.sqrt(e1 * e2);
    const corr = denom > 1e-6 ? sum / denom : 0;
    if (corr > bestCorr) {
      bestCorr = corr;
      bestLag = lag;
    }
  }

  if (bestLag <= 0 || bestCorr < 0.25) {
    return { bpm: null, strength: Math.max(0, bestCorr) };
  }

  return {
    bpm: (60 * TARGET_FS) / bestLag,
    strength: bestCorr,
  };
}

function estimateIBIBPM(signal: number[]): { bpm: number | null; beatAtEnd: boolean } {
  const n = signal.length;
  if (n < TARGET_FS * 2.5) return { bpm: null, beatAtEnd: false };

  const minDistSamples = Math.round(TARGET_FS * 0.31); // ~193 BPM max
  const peaks: number[] = [];

  for (let i = 2; i < n - 2; i += 1) {
    const v = signal[i];
    if (
      v > 0.35 &&
      v >= signal[i - 1] &&
      v >= signal[i - 2] &&
      v > signal[i + 1] &&
      v > signal[i + 2]
    ) {
      if (peaks.length === 0 || i - peaks[peaks.length - 1] >= minDistSamples) {
        peaks.push(i);
      } else if (v > signal[peaks[peaks.length - 1]]) {
        peaks[peaks.length - 1] = i;
      }
    }
  }

  const beatAtEnd = peaks.length > 0 && n - 1 - peaks[peaks.length - 1] <= 3;

  if (peaks.length < 3) {
    return { bpm: null, beatAtEnd };
  }

  const ibisSec: number[] = [];
  for (let i = 1; i < peaks.length; i += 1) {
    const dt = (peaks[i] - peaks[i - 1]) / TARGET_FS;
    const instantBpm = 60 / dt;
    if (instantBpm >= MIN_BPM && instantBpm <= MAX_BPM) {
      ibisSec.push(dt);
    }
  }

  if (ibisSec.length < 2) {
    return { bpm: null, beatAtEnd };
  }

  const sorted = [...ibisSec].sort((a, b) => a - b);
  const medianIbi = sorted[Math.floor(sorted.length / 2)];
  const consistent = sorted.filter((dt) => Math.abs(dt - medianIbi) / medianIbi <= 0.22);
  if (consistent.length === 0) {
    return { bpm: 60 / medianIbi, beatAtEnd };
  }
  const meanIbi = consistent.reduce((s, v) => s + v, 0) / consistent.length;
  return { bpm: 60 / meanIbi, beatAtEnd };
}

export function processPPGBuffer(
  samples: RawColorSample[],
  previousBpm: number | null,
): PPGAnalysisResult {
  if (samples.length < 15) {
    return {
      status: 'calibrating',
      statusMessage: 'Gathering optical frames...',
      bpm: null,
      confidence: 0,
      waveform: [],
      beatDetected: false,
      channelUsed: 'green',
      bufferSeconds: 0,
    };
  }

  // Detect sudden finger slip / motion step in the last 0.6s
  const recent = samples.slice(-12);
  if (recent.length >= 4) {
    let maxStep = 0;
    for (let i = 1; i < recent.length; i += 1) {
      const step = Math.abs(recent[i].r - recent[i - 1].r) + Math.abs(recent[i].g - recent[i - 1].g);
      if (step > maxStep) maxStep = step;
    }
    if (maxStep > 24) {
      return {
        status: 'motion-artifact',
        statusMessage: 'Finger movement detected — keep fingertip still for an accurate reading.',
        bpm: previousBpm,
        confidence: 15,
        waveform: new Array(90).fill(0),
        beatDetected: false,
        channelUsed: 'green',
        bufferSeconds: (samples[samples.length - 1].t - samples[0].t) / 1000,
      };
    }
  }

  const resampled = resampleUniform(samples, 9500);
  if (resampled.durationSec < 3.2 || resampled.g.length < 70) {
    return {
      status: 'calibrating',
      statusMessage: `Calibrating optical signal (${resampled.durationSec.toFixed(1)}s / 4.0s)...`,
      bpm: previousBpm,
      confidence: Math.round((resampled.durationSec / 4) * 35),
      waveform: new Array(90).fill(0),
      beatDetected: false,
      channelUsed: 'green',
      bufferSeconds: resampled.durationSec,
    };
  }

  const greenFiltered = bandpassFilter(resampled.g);
  const redFiltered = bandpassFilter(resampled.r);

  const greenSpec = estimateSpectrumBPM(greenFiltered);
  const redSpec = estimateSpectrumBPM(redFiltered);

  // Pick whichever channel exhibits cleaner cardiac periodicity
  const useRed = redSpec.snr > greenSpec.snr * 1.12 || greenFiltered.length === 0;
  const activeSignal = useRed ? redFiltered : greenFiltered;
  const activeSpec = useRed ? redSpec : greenSpec;
  const channelUsed: 'green' | 'red' = useRed ? 'red' : 'green';

  const autocorr = estimateAutocorrBPM(activeSignal);
  const ibi = estimateIBIBPM(activeSignal);

  // Consensus fusion across Spectral DFT, Autocorrelation, and Peak IBI
  const candidates: Array<{ bpm: number; weight: number }> = [
    { bpm: activeSpec.bpm, weight: 0.45 + activeSpec.snr * 0.4 },
  ];

  if (autocorr.bpm !== null) {
    candidates.push({ bpm: autocorr.bpm, weight: 0.35 + autocorr.strength * 0.3 });
  }
  if (ibi.bpm !== null) {
    candidates.push({ bpm: ibi.bpm, weight: 0.3 });
  }

  // Check agreement around spectral peak
  let weightedSum = 0;
  let totalWeight = 0;
  let agreementCount = 0;

  for (const c of candidates) {
    if (Math.abs(c.bpm - activeSpec.bpm) <= 7) {
      weightedSum += c.bpm * c.weight;
      totalWeight += c.weight;
      agreementCount += 1;
    }
  }

  const rawEstimate = totalWeight > 0 ? weightedSum / totalWeight : activeSpec.bpm;

  // Confidence Score (0–100)
  const snrScore = Math.min(45, activeSpec.snr * 95);
  const autocorrScore = Math.min(35, autocorr.strength * 45);
  const durationBonus = Math.min(20, (resampled.durationSec / 8) * 20);
  const agreementBonus = agreementCount >= 2 ? 8 : -10;
  const confidence = Math.max(
    0,
    Math.min(100, Math.round(snrScore + autocorrScore + durationBonus + agreementBonus)),
  );

  // Exponential smoothing when we have an existing reading to avoid jitter
  const smoothedBpm =
    previousBpm !== null && Math.abs(rawEstimate - previousBpm) < 16
      ? Math.round(previousBpm * 0.65 + rawEstimate * 0.35)
      : Math.round(rawEstimate);

  const locked = confidence >= 52 && resampled.durationSec >= 4.5;

  // Recent 4 seconds of normalized waveform for smooth visualization
  const waveformSlice = activeSignal.slice(-120).map((v) => Math.max(-2.5, Math.min(2.5, v)) / 2.5);

  return {
    status: locked ? 'locked' : 'calibrating',
    statusMessage: locked
      ? 'Strong pulse signal locked — keep steady for highest accuracy.'
      : 'Refining signal lock — keep finger lightly pressed and still.',
    bpm: confidence >= 34 ? smoothedBpm : previousBpm,
    confidence,
    waveform: waveformSlice,
    beatDetected: ibi.beatAtEnd,
    channelUsed,
    bufferSeconds: resampled.durationSec,
  };
}
