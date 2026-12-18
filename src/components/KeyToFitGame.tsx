import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Flame,
  KeyRound,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { GameStats } from '../types/fitness';

interface KeyToFitGameProps {
  gameStats: GameStats;
  onRecordRoundStats: (roundScore: number, maxCombo: number, keysEarned: number) => void;
  onLogActiveBreak: (minutes: number, note: string) => void;
}

type GameState = 'TITLE_MENU' | 'PLAYING' | 'PAUSED' | 'ROUND_SUMMARY';
type DifficultyId = 'chill' | 'dash' | 'turbo';

interface LaneConfig {
  id: number;
  label: string;
  keyHint: string;
  altKey: string;
  color: string;
  glow: string;
  freqHz: number;
}

const LANES: LaneConfig[] = [
  {
    id: 0,
    label: 'Sprint',
    keyHint: 'D',
    altKey: '1',
    color: '#ff4d6d',
    glow: 'rgba(255, 77, 109, 0.45)',
    freqHz: 293.66, // D4
  },
  {
    id: 1,
    label: 'Jump',
    keyHint: 'F',
    altKey: '2',
    color: '#ffb703',
    glow: 'rgba(255, 183, 3, 0.45)',
    freqHz: 349.23, // F4
  },
  {
    id: 2,
    label: 'Reach',
    keyHint: 'J',
    altKey: '3',
    color: '#06d6a0',
    glow: 'rgba(6, 214, 160, 0.45)',
    freqHz: 440.0, // A4
  },
  {
    id: 3,
    label: 'Spin',
    keyHint: 'K',
    altKey: '4',
    color: '#00bbf9',
    glow: 'rgba(0, 187, 249, 0.45)',
    freqHz: 523.25, // C5
  },
];

const DIFFICULTIES: Record<
  DifficultyId,
  { name: string; speedPxPerSec: number; spawnIntervalMs: number; roundSec: number; badge: string }
> = {
  chill: {
    name: 'Chill Warmup',
    speedPxPerSec: 175,
    spawnIntervalMs: 740,
    roundSec: 40,
    badge: '#06d6a0',
  },
  dash: {
    name: 'Campus Dash',
    speedPxPerSec: 235,
    spawnIntervalMs: 540,
    roundSec: 45,
    badge: '#ffb703',
  },
  turbo: {
    name: 'Turbo Sprint',
    speedPxPerSec: 305,
    spawnIntervalMs: 400,
    roundSec: 50,
    badge: '#ff4d6d',
  },
};

const MOVEMENT_CHALLENGES = [
  'Stand up for 20 seconds of brisk marching in place to claim your bonus!',
  'Do 8 slow shoulder rolls and 8 calf raises beside your desk!',
  'Reach overhead for 15 seconds and shake out your wrists and legs!',
  'Take 25 quick side-steps around your study space right now!',
];

interface FallingKey {
  id: number;
  lane: number;
  y: number;
  isPrism: boolean; // Rainbow bonus key worth extra keys & score
  hit: boolean;
  missed: boolean;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  alpha: number;
}

interface FloatingJudge {
  x: number;
  y: number;
  text: string;
  color: string;
  alpha: number;
}

export const KeyToFitGame: React.FC<KeyToFitGameProps> = ({
  gameStats,
  onRecordRoundStats,
  onLogActiveBreak,
}) => {
  const [gameState, setGameState] = useState<GameState>('TITLE_MENU');
  const [difficulty, setDifficulty] = useState<DifficultyId>('dash');
  const [muted, setMuted] = useState(false);

  // Live HUD state synced smoothly
  const [hud, setHud] = useState({
    score: 0,
    combo: 0,
    maxCombo: 0,
    multiplier: 1,
    keysEarned: 0,
    hits: 0,
    misses: 0,
    timeLeftSec: DIFFICULTIES.dash.roundSec,
  });
  const [activeChallenge, setActiveChallenge] = useState(MOVEMENT_CHALLENGES[0]);
  const [breakLogged, setBreakLogged] = useState(false);
  const [pressedLanes, setPressedLanes] = useState<Record<number, boolean>>({});

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);

  // Mutable simulation state inside animation loop
  const simRef = useRef({
    keys: [] as FallingKey[],
    particles: [] as Particle[],
    judges: [] as FloatingJudge[],
    laneFlash: [0, 0, 0, 0] as number[],
    nextKeyId: 1,
    lastFrameTime: 0,
    spawnAccumulator: 0,
    elapsedMs: 0,
    score: 0,
    combo: 0,
    maxCombo: 0,
    keysEarned: 0,
    hits: 0,
    misses: 0,
    mascotBounce: 0,
    rainbowPhase: 0,
  });

  const playTone = useCallback(
    (freq: number, type: OscillatorType = 'triangle', durationSec = 0.14, gainLevel = 0.14) => {
      if (muted) return;
      try {
        if (!audioCtxRef.current) {
          const AudioCtor =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
          if (!AudioCtor) return;
          audioCtxRef.current = new AudioCtor();
        }
        const ctx = audioCtxRef.current;
        if (ctx.state === 'suspended') {
          void ctx.resume();
        }
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, ctx.currentTime);
        gain.gain.setValueAtTime(gainLevel, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + durationSec);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + durationSec);
      } catch {
        // Audio optional
      }
    },
    [muted],
  );

  const triggerLaneHit = useCallback(
    (laneIdx: number) => {
      if (gameState !== 'PLAYING') return;
      const canvas = canvasRef.current;
      if (!canvas) return;

      const sim = simRef.current;
      const hitLineY = canvas.height - 54;
      const laneW = canvas.width / 4;
      const centerX = laneIdx * laneW + laneW / 2;

      sim.laneFlash[laneIdx] = 1;
      setPressedLanes((prev) => ({ ...prev, [laneIdx]: true }));
      window.setTimeout(() => {
        setPressedLanes((prev) => ({ ...prev, [laneIdx]: false }));
      }, 110);

      // Find closest unhit key in this lane within hit window
      let bestKey: FallingKey | null = null;
      let bestDist = Infinity;
      for (const k of sim.keys) {
        if (k.lane === laneIdx && !k.hit && !k.missed) {
          const d = Math.abs(k.y - hitLineY);
          if (d < 52 && d < bestDist) {
            bestDist = d;
            bestKey = k;
          }
        }
      }

      const laneCfg = LANES[laneIdx];

      if (bestKey) {
        bestKey.hit = true;
        sim.combo += 1;
        sim.hits += 1;
        if (sim.combo > sim.maxCombo) sim.maxCombo = sim.combo;

        const multiplier = sim.combo >= 15 ? 4 : sim.combo >= 8 ? 3 : sim.combo >= 4 ? 2 : 1;
        const isPerfect = bestDist <= 22;
        const basePoints = isPerfect ? 100 : 60;
        const prismBonus = bestKey.isPrism ? 150 : 0;
        const gained = (basePoints + prismBonus) * multiplier;

        sim.score += gained;
        sim.keysEarned += bestKey.isPrism ? 3 : 1;
        sim.mascotBounce = 1;

        const burstColor = bestKey.isPrism ? '#c084fc' : laneCfg.color;
        playTone(
          bestKey.isPrism ? laneCfg.freqHz * 1.5 : laneCfg.freqHz,
          bestKey.isPrism ? 'sine' : 'triangle',
          0.16,
          0.15,
        );

        // Spawn colorful particle burst
        const count = bestKey.isPrism ? 22 : 14;
        for (let i = 0; i < count; i += 1) {
          const angle = (Math.PI * 2 * i) / count + Math.random() * 0.3;
          const speed = 1.6 + Math.random() * 3.8;
          const palette = ['#ff4d6d', '#ffb703', '#06d6a0', '#00bbf9', '#a855f7'];
          sim.particles.push({
            x: centerX,
            y: hitLineY,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed - 1.2,
            radius: 3 + Math.random() * 3.5,
            color: bestKey.isPrism ? palette[i % palette.length] : burstColor,
            alpha: 1,
          });
        }

        sim.judges.push({
          x: centerX,
          y: hitLineY - 26,
          text: bestKey.isPrism
            ? `PRISM +${gained}`
            : isPerfect
              ? `PERFECT +${gained}`
              : `GREAT +${gained}`,
          color: bestKey.isPrism ? '#e879f9' : isPerfect ? '#fde047' : '#ffffff',
          alpha: 1,
        });
      } else {
        // Empty tap reduces combo gently
        if (sim.combo > 0) {
          sim.combo = 0;
          playTone(150, 'sawtooth', 0.08, 0.07);
          sim.judges.push({
            x: centerX,
            y: hitLineY - 22,
            text: 'MISS',
            color: '#fb7185',
            alpha: 1,
          });
        }
      }
    },
    [gameState, playTone],
  );

  // Keyboard bindings (D, F, J, K and 1, 2, 3, 4)
  useEffect(() => {
    if (gameState !== 'PLAYING') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const k = e.key.toUpperCase();
      const idx = LANES.findIndex((lane) => lane.keyHint === k || lane.altKey === k);
      if (idx !== -1) {
        e.preventDefault();
        triggerLaneHit(idx);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [gameState, triggerLaneHit]);

  const startRound = (diff: DifficultyId = difficulty) => {
    const cfg = DIFFICULTIES[diff];
    simRef.current = {
      keys: [],
      particles: [],
      judges: [],
      laneFlash: [0, 0, 0, 0],
      nextKeyId: 1,
      lastFrameTime: performance.now(),
      spawnAccumulator: cfg.spawnIntervalMs * 0.7,
      elapsedMs: 0,
      score: 0,
      combo: 0,
      maxCombo: 0,
      keysEarned: 0,
      hits: 0,
      misses: 0,
      mascotBounce: 0,
      rainbowPhase: 0,
    };
    setHud({
      score: 0,
      combo: 0,
      maxCombo: 0,
      multiplier: 1,
      keysEarned: 0,
      hits: 0,
      misses: 0,
      timeLeftSec: cfg.roundSec,
    });
    setBreakLogged(false);
    setActiveChallenge(
      MOVEMENT_CHALLENGES[Math.floor(Math.random() * MOVEMENT_CHALLENGES.length)],
    );
    setGameState('PLAYING');
    playTone(523.25, 'sine', 0.2, 0.14);
  };

  // Main 60fps Canvas Game Loop
  useEffect(() => {
    if (gameState !== 'PLAYING') {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      return;
    }

    const cfg = DIFFICULTIES[difficulty];
    simRef.current.lastFrameTime = performance.now();

    const tick = (now: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const sim = simRef.current;
      const dtMs = Math.min(48, Math.max(0, now - sim.lastFrameTime));
      const dtSec = dtMs / 1000;
      sim.lastFrameTime = now;
      sim.elapsedMs += dtMs;
      sim.rainbowPhase += dtSec * 2.2;

      // Spawn new falling Fit Keys
      sim.spawnAccumulator += dtMs;
      if (sim.spawnAccumulator >= cfg.spawnIntervalMs) {
        sim.spawnAccumulator -= cfg.spawnIntervalMs;
        const lane = Math.floor(Math.random() * 4);
        const isPrism = sim.nextKeyId % 7 === 0;
        sim.keys.push({
          id: sim.nextKeyId++,
          lane,
          y: -24,
          isPrism,
          hit: false,
          missed: false,
        });
      }

      const w = canvas.width;
      const h = canvas.height;
      const laneW = w / 4;
      const hitLineY = h - 54;

      // Update keys
      for (const k of sim.keys) {
        if (k.hit) continue;
        k.y += cfg.speedPxPerSec * dtSec;
        if (!k.missed && k.y > hitLineY + 46) {
          k.missed = true;
          sim.misses += 1;
          sim.combo = 0;
        }
      }
      sim.keys = sim.keys.filter((k) => !k.hit && k.y < h + 40);

      // Update lane flash & mascot bounce
      for (let i = 0; i < 4; i += 1) {
        sim.laneFlash[i] = Math.max(0, sim.laneFlash[i] - dtSec * 4.5);
      }
      sim.mascotBounce = Math.max(0, sim.mascotBounce - dtSec * 4);

      // Update particles & floating judgments
      for (const p of sim.particles) {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.11;
        p.alpha -= dtSec * 2.1;
      }
      sim.particles = sim.particles.filter((p) => p.alpha > 0);

      for (const j of sim.judges) {
        j.y -= dtSec * 36;
        j.alpha -= dtSec * 1.5;
      }
      sim.judges = sim.judges.filter((j) => j.alpha > 0);

      // --- RENDER VIBRANT ARENA ---
      // Deep cosmic gradient background
      const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
      bgGrad.addColorStop(0, '#0f172a');
      bgGrad.addColorStop(0.6, '#1e1b4b');
      bgGrad.addColorStop(1, '#172554');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, w, h);

      // Subtle animated color glow in Fever mode (combo >= 8)
      const isFever = sim.combo >= 8;
      if (isFever) {
        const hue = Math.round((sim.rainbowPhase * 90) % 360);
        const feverGrad = ctx.createRadialGradient(w / 2, hitLineY, 10, w / 2, hitLineY, w * 0.75);
        feverGrad.addColorStop(0, `hsla(${hue}, 95%, 60%, 0.25)`);
        feverGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = feverGrad;
        ctx.fillRect(0, 0, w, h);
      }

      // 4 Lanes & glow pulses
      for (let i = 0; i < 4; i += 1) {
        const x = i * laneW;
        const lane = LANES[i];

        if (sim.laneFlash[i] > 0) {
          const laneGrad = ctx.createLinearGradient(x, 0, x, h);
          laneGrad.addColorStop(0, 'rgba(255,255,255,0)');
          laneGrad.addColorStop(1, lane.glow);
          ctx.globalAlpha = sim.laneFlash[i] * 0.85;
          ctx.fillStyle = laneGrad;
          ctx.fillRect(x, 0, laneW, h);
          ctx.globalAlpha = 1;
        }

        if (i > 0) {
          ctx.strokeStyle = isFever
            ? `hsla(${(sim.rainbowPhase * 90 + i * 60) % 360}, 90%, 65%, 0.45)`
            : 'rgba(148, 163, 184, 0.22)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, h);
          ctx.stroke();
        }
      }

      // Hit zone bar & glowing receptor rings
      ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.fillRect(0, hitLineY - 18, w, 36);

      for (let i = 0; i < 4; i += 1) {
        const cx = i * laneW + laneW / 2;
        const lane = LANES[i];
        const scale = 1 + sim.laneFlash[i] * 0.16;

        ctx.save();
        ctx.translate(cx, hitLineY);
        ctx.scale(scale, scale);

        ctx.beginPath();
        ctx.arc(0, 0, 22, 0, Math.PI * 2);
        ctx.fillStyle = sim.laneFlash[i] > 0.1 ? lane.color : 'rgba(15, 23, 42, 0.85)';
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = lane.color;
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 13px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(lane.keyHint, 0, 1);
        ctx.restore();
      }

      // Draw Falling Fit Keys with colorful motion trails
      for (const k of sim.keys) {
        const cx = k.lane * laneW + laneW / 2;
        const lane = LANES[k.lane];
        const hueShift = Math.round((sim.rainbowPhase * 120 + k.id * 40) % 360);
        const primary = k.isPrism ? `hsl(${hueShift}, 95%, 64%)` : lane.color;

        // Motion trail
        const trailGrad = ctx.createLinearGradient(cx, k.y - 46, cx, k.y);
        trailGrad.addColorStop(0, 'rgba(255,255,255,0)');
        trailGrad.addColorStop(1, primary);
        ctx.globalAlpha = 0.45;
        ctx.fillStyle = trailGrad;
        ctx.fillRect(cx - 12, k.y - 46, 24, 46);
        ctx.globalAlpha = 1;

        // Key Gem Medallion
        ctx.save();
        ctx.translate(cx, k.y);
        ctx.shadowColor = primary;
        ctx.shadowBlur = k.isPrism ? 18 : 10;

        ctx.beginPath();
        ctx.arc(0, 0, k.isPrism ? 20 : 17, 0, Math.PI * 2);
        ctx.fillStyle = primary;
        ctx.fill();

        ctx.lineWidth = 2.5;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();

        // Inner key ring & teeth glyph
        ctx.shadowBlur = 0;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(-4, 0, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillRect(0, -1.5, 9, 3);
        ctx.fillRect(5, 1.5, 2.5, 3.5);
        ctx.restore();
      }

      // Particles
      for (const p of sim.particles) {
        ctx.globalAlpha = Math.max(0, p.alpha);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Floating hit labels
      for (const j of sim.judges) {
        ctx.globalAlpha = Math.max(0, j.alpha);
        ctx.fillStyle = j.color;
        ctx.font = '800 13px "Bricolage Grotesque", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(j.text, j.x, j.y);
      }
      ctx.globalAlpha = 1;

      // Animated FitKey Cheer Mascot at top-right corner of arena
      const mascotBounceOffset = Math.sin(sim.mascotBounce * Math.PI) * 10;
      const mx = w - 34;
      const my = 32 - mascotBounceOffset;
      ctx.save();
      ctx.translate(mx, my);
      ctx.beginPath();
      ctx.arc(0, 0, 16, 0, Math.PI * 2);
      ctx.fillStyle = isFever ? '#f59e0b' : '#38bdf8';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
      // Happy eyes
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(-5, -2, 2.2, 0, Math.PI * 2);
      ctx.arc(5, -2, 2.2, 0, Math.PI * 2);
      ctx.fill();
      // Smile
      ctx.beginPath();
      ctx.arc(0, 1, 6, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#0f172a';
      ctx.stroke();
      ctx.restore();

      const timeLeftSec = Math.max(0, Math.ceil((cfg.roundSec * 1000 - sim.elapsedMs) / 1000));
      const multiplier = sim.combo >= 15 ? 4 : sim.combo >= 8 ? 3 : sim.combo >= 4 ? 2 : 1;

      setHud({
        score: sim.score,
        combo: sim.combo,
        maxCombo: sim.maxCombo,
        multiplier,
        keysEarned: sim.keysEarned,
        hits: sim.hits,
        misses: sim.misses,
        timeLeftSec,
      });

      if (sim.elapsedMs >= cfg.roundSec * 1000) {
        playTone(659.25, 'sine', 0.25, 0.15);
        onRecordRoundStats(sim.score, sim.maxCombo, sim.keysEarned);
        setGameState('ROUND_SUMMARY');
        return;
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [gameState, difficulty, onRecordRoundStats, playTone]);

  const handleClaimActiveBreak = (minutes: number) => {
    if (breakLogged) return;
    onLogActiveBreak(
      minutes,
      `Key To Fit Arcade movement break (${hud.score} pts, ${hud.keysEarned} Fit Keys).`,
    );
    setBreakLogged(true);
  };

  return (
    <section
      aria-labelledby="game-heading"
      className="rounded-3xl overflow-hidden border border-slate-200 bg-slate-950 text-white shadow-sm"
    >
      {/* Top Game HUD */}
      <div className="px-4 py-3.5 sm:px-6 bg-slate-900/90 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
            style={{
              background: 'linear-gradient(135deg, #ff4d6d, #ffb703, #06d6a0, #00bbf9)',
            }}
          >
            <KeyRound className="w-5 h-5 text-slate-950" aria-hidden="true" />
          </div>
          <div>
            <h2 id="game-heading" className="text-lg sm:text-xl font-extrabold tracking-tight">
              Key To Fit: Rhythm Key Dash
            </h2>
            <p className="text-xs text-slate-400">
              Catch colorful Fit Keys in rhythm, build Rainbow Fever combos, and earn active breaks!
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            aria-label={muted ? 'Unmute game audio' : 'Mute game audio'}
            className="min-h-[44px] min-w-[44px] px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center gap-1.5 text-xs font-semibold transition-colors whitespace-nowrap"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            <span className="hidden sm:inline">{muted ? 'Muted' : 'Sound On'}</span>
          </button>

          {gameState === 'PLAYING' && (
            <button
              type="button"
              onClick={() => setGameState('PAUSED')}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
            >
              <Pause className="w-4 h-4" aria-hidden="true" />
              Pause
            </button>
          )}

          {gameState === 'PAUSED' && (
            <button
              type="button"
              onClick={() => setGameState('PLAYING')}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-slate-950 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
            >
              <Play className="w-4 h-4" aria-hidden="true" />
              Resume
            </button>
          )}
        </div>
      </div>

      {/* Live Numeric Scoreboard Strip */}
      <div className="grid grid-cols-4 gap-2 px-4 py-3 sm:px-6 bg-slate-900/50 border-b border-slate-800/80 text-center">
        <div>
          <span className="text-[11px] font-semibold text-slate-400 block">Score</span>
          <span className="font-mono text-lg sm:text-xl font-bold text-amber-300 tabular-nums">
            {hud.score}
          </span>
        </div>
        <div>
          <span className="text-[11px] font-semibold text-slate-400 block">Combo</span>
          <span className="font-mono text-lg sm:text-xl font-bold text-emerald-300 tabular-nums">
            {hud.combo}x{' '}
            {hud.multiplier > 1 && (
              <span className="text-xs text-fuchsia-300">({hud.multiplier}x)</span>
            )}
          </span>
        </div>
        <div>
          <span className="text-[11px] font-semibold text-slate-400 block">Fit Keys</span>
          <span className="font-mono text-lg sm:text-xl font-bold text-sky-300 tabular-nums">
            {hud.keysEarned}
          </span>
        </div>
        <div>
          <span className="text-[11px] font-semibold text-slate-400 block">Time Left</span>
          <span className="font-mono text-lg sm:text-xl font-bold text-rose-300 tabular-nums">
            {hud.timeLeftSec}s
          </span>
        </div>
      </div>

      {/* Game Stage */}
      <div className="p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8">
          <div className="relative rounded-2xl overflow-hidden border border-slate-800 bg-slate-950">
            <canvas
              ref={canvasRef}
              width={560}
              height={370}
              className="w-full h-[300px] sm:h-[370px] block select-none touch-manipulation"
            />

            {/* TITLE MENU OVERLAY */}
            {gameState === 'TITLE_MENU' && (
              <div className="absolute inset-0 bg-slate-950/90 backdrop-blur-sm p-5 sm:p-8 flex flex-col items-center justify-center text-center">
                <div className="w-14 h-14 rounded-2xl flex items-center justify-center mb-3 animate-float-slow bg-gradient-to-br from-rose-500 via-amber-400 to-cyan-400 text-slate-950 shadow-lg">
                  <Sparkles className="w-7 h-7" aria-hidden="true" />
                </div>
                <h3 className="text-2xl sm:text-3xl font-extrabold text-white">
                  Unlock Your Fit Keys
                </h3>
                <p className="text-xs sm:text-sm text-slate-300 mt-1.5 max-w-md">
                  Tap the 4 colorful pads (or press <span className="font-mono text-amber-300">D F J K</span> on laptop) as keys cross the glowing rings. Catch Rainbow Prism keys for 3x keys!
                </p>

                {/* Difficulty Selector */}
                <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                  {(Object.keys(DIFFICULTIES) as DifficultyId[]).map((diffKey) => {
                    const cfg = DIFFICULTIES[diffKey];
                    const selected = difficulty === diffKey;
                    return (
                      <button
                        key={diffKey}
                        type="button"
                        onClick={() => setDifficulty(diffKey)}
                        className={`min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-bold border transition-all whitespace-nowrap ${
                          selected
                            ? 'bg-white text-slate-950 border-white shadow-sm'
                            : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
                        }`}
                      >
                        {cfg.name}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => startRound(difficulty)}
                  className="mt-5 min-h-[48px] px-8 py-3 rounded-2xl text-slate-950 font-extrabold text-base transition-transform active:scale-95 shadow-lg whitespace-nowrap"
                  style={{
                    background: 'linear-gradient(90deg, #ff4d6d, #ffb703, #06d6a0, #00bbf9)',
                  }}
                >
                  Start Game
                </button>
              </div>
            )}

            {/* PAUSED OVERLAY */}
            {gameState === 'PAUSED' && (
              <div className="absolute inset-0 bg-slate-950/85 backdrop-blur-sm p-6 flex flex-col items-center justify-center text-center">
                <h3 className="text-2xl font-extrabold text-white">Game Paused</h3>
                <p className="text-sm text-slate-300 mt-1">
                  Catch your breath and jump back in whenever you are ready.
                </p>
                <div className="mt-5 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setGameState('PLAYING')}
                    className="min-h-[46px] px-6 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-bold text-sm"
                  >
                    Resume Round
                  </button>
                  <button
                    type="button"
                    onClick={() => startRound(difficulty)}
                    className="min-h-[46px] px-5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-semibold text-sm"
                  >
                    Restart
                  </button>
                </div>
              </div>
            )}

            {/* ROUND SUMMARY OVERLAY */}
            {gameState === 'ROUND_SUMMARY' && (
              <div className="absolute inset-0 bg-slate-950/92 backdrop-blur-sm p-5 sm:p-6 flex flex-col items-center justify-center text-center overflow-y-auto">
                <Trophy className="w-10 h-10 text-amber-400 mb-2" aria-hidden="true" />
                <h3 className="text-2xl font-extrabold text-white">Round Complete!</h3>
                <p className="text-sm text-slate-300 mt-1 tabular-nums">
                  Score <strong className="text-amber-300">{hud.score}</strong> · Best Combo{' '}
                  <strong className="text-emerald-300">{hud.maxCombo}x</strong> ·{' '}
                  <strong className="text-sky-300">{hud.keysEarned} Fit Keys</strong>
                </p>

                <div className="mt-4 max-w-md rounded-2xl bg-slate-900 border border-slate-700 p-4 text-left">
                  <span className="text-xs font-bold uppercase tracking-wider text-emerald-400 block">
                    Movement Bonus Prompt
                  </span>
                  <p className="text-sm text-slate-100 mt-1 font-medium">{activeChallenge}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={breakLogged}
                      onClick={() => handleClaimActiveBreak(2)}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 disabled:bg-emerald-900 disabled:text-emerald-300 text-slate-950 text-xs sm:text-sm font-bold transition-colors whitespace-nowrap"
                    >
                      {breakLogged ? 'Logged +2 Active Min!' : 'Completed (+2 Min to FitStreak)'}
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => startRound(difficulty)}
                  className="mt-4 min-h-[46px] px-6 py-2.5 rounded-xl bg-white hover:bg-slate-100 text-slate-950 text-sm font-bold flex items-center gap-2 whitespace-nowrap"
                >
                  <RotateCcw className="w-4 h-4" aria-hidden="true" />
                  Play Again
                </button>
              </div>
            )}
          </div>

          {/* 4 Large Touch & Click Arcade Pads (Works smoothly on Mobile & Desktop) */}
          <div className="mt-3 grid grid-cols-4 gap-2 sm:gap-3">
            {LANES.map((lane) => {
              const isPressed = Boolean(pressedLanes[lane.id]);
              return (
                <button
                  key={lane.id}
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    triggerLaneHit(lane.id);
                  }}
                  className={`min-h-[64px] sm:min-h-[72px] rounded-2xl border-2 flex flex-col items-center justify-center transition-transform select-none touch-manipulation ${
                    isPressed ? 'scale-95 brightness-110' : 'hover:brightness-105'
                  }`}
                  style={{
                    backgroundColor: isPressed ? lane.color : 'rgba(15, 23, 42, 0.95)',
                    borderColor: lane.color,
                    boxShadow: isPressed ? `0 0 22px ${lane.glow}` : `0 4px 14px rgba(0,0,0,0.3)`,
                  }}
                >
                  <span
                    className={`font-mono text-base sm:text-lg font-extrabold ${
                      isPressed ? 'text-slate-950' : 'text-white'
                    }`}
                  >
                    {lane.keyHint}
                  </span>
                  <span
                    className={`text-[11px] font-bold ${
                      isPressed ? 'text-slate-950' : 'text-slate-300'
                    }`}
                  >
                    {lane.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Side Arcade Stats & Legend */}
        <div className="lg:col-span-4 space-y-4">
          <div className="rounded-2xl bg-slate-900 border border-slate-800 p-5">
            <div className="flex items-center gap-2 text-amber-300 text-xs font-bold uppercase tracking-wider">
              <Flame className="w-4 h-4" aria-hidden="true" />
              Lifetime Arcade Records
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                <span className="text-[11px] text-slate-400 block">High Score</span>
                <span className="text-xl font-extrabold font-mono tabular-nums text-amber-300">
                  {gameStats.highScore}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                <span className="text-[11px] text-slate-400 block">Best Combo</span>
                <span className="text-xl font-extrabold font-mono tabular-nums text-emerald-300">
                  {gameStats.bestCombo}x
                </span>
              </div>
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                <span className="text-[11px] text-slate-400 block">Keys Unlocked</span>
                <span className="text-xl font-extrabold font-mono tabular-nums text-sky-300">
                  {gameStats.keysCollected}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                <span className="text-[11px] text-slate-400 block">Rounds Played</span>
                <span className="text-xl font-extrabold font-mono tabular-nums text-rose-300">
                  {gameStats.roundsPlayed}
                </span>
              </div>
            </div>
          </div>

          <div className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-3">
            <h3 className="text-sm font-bold text-white">How Key To Fit Works</h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              Every 4+ streak doubles your points; 8+ triggers Rainbow Fever (3x); 15+ hits Mega Fever (4x). After each round, stand up for a 20-second movement prompt and log +2 active minutes straight into your weekly FitStreak target.
            </p>
            <div className="pt-2 border-t border-slate-800 grid grid-cols-2 gap-2 text-xs">
              {LANES.map((lane) => (
                <div key={lane.id} className="flex items-center gap-2 text-slate-200">
                  <span
                    className="w-3 h-3 rounded-full shrink-0"
                    style={{ backgroundColor: lane.color }}
                  />
                  <span>
                    {lane.keyHint} / {lane.altKey}: {lane.label}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
