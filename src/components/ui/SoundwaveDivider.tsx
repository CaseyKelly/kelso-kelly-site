import { cn } from '@/lib/utils';

const BAR_COUNT = 96;
const BAR_GAP = 2;
const BAR_WIDTH = 2;
const HEIGHT = 40;
/** Fraction of the waveform drawn as "already played", like a player's progress. */
const PLAYED = 0.38;

/** Deterministic pseudo-random numbers so server and client render the same waveform. */
function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

function buildBars(seed: number): number[] {
  const random = seeded(seed);
  return Array.from({ length: BAR_COUNT }, (_, i) => {
    const t = i / (BAR_COUNT - 1);
    // Taper toward both ends, with a little musical wobble in between.
    const envelope = Math.sin(Math.PI * t) ** 0.8;
    const wobble = 0.55 + 0.25 * Math.sin(t * 19) + 0.2 * random();
    return Math.max(2, Math.round(HEIGHT * envelope * wobble));
  });
}

/** A decorative audio-waveform rule for separating page sections. */
export function SoundwaveDivider({ className, seed = 7 }: { className?: string; seed?: number }): React.JSX.Element {
  const bars = buildBars(seed);
  const width = BAR_COUNT * (BAR_WIDTH + BAR_GAP) - BAR_GAP;
  const playedBars = Math.round(BAR_COUNT * PLAYED);

  return (
    <div aria-hidden="true" className={cn('soundwave flex justify-center px-4', className)}>
      <svg viewBox={`0 0 ${width} ${HEIGHT}`} className="h-auto w-full max-w-2xl">
        {bars.map((h, i) => (
          <rect
            key={i}
            x={i * (BAR_WIDTH + BAR_GAP)}
            y={(HEIGHT - h) / 2}
            width={BAR_WIDTH}
            height={h}
            rx={1}
            className={i < playedBars ? 'fill-amber-500/70' : 'fill-amber-500/20'}
          />
        ))}
        <circle
          cx={playedBars * (BAR_WIDTH + BAR_GAP) - BAR_GAP / 2}
          cy={HEIGHT / 2}
          r={3}
          className="fill-amber-300"
        />
      </svg>
    </div>
  );
}
