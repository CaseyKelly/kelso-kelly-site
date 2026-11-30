import { cn } from '@/lib/utils';

// Per-bar animation timing so the bars bounce out of step like a real meter.
const BAR_TIMINGS = [
  { duration: 900, delay: -200 },
  { duration: 700, delay: -500 },
  { duration: 1100, delay: -100 },
  { duration: 800, delay: -650 },
  { duration: 1000, delay: -350 },
  { duration: 750, delay: -800 },
];

interface EqualizerProps {
  className?: string;
  bars?: number;
}

/** Decorative bouncing equalizer bars. Static under prefers-reduced-motion (see .eq-bar in globals.css). */
export function Equalizer({ className, bars = 4 }: EqualizerProps): React.JSX.Element {
  return (
    <span aria-hidden="true" className={cn('inline-flex h-4 items-end gap-[3px]', className)}>
      {BAR_TIMINGS.slice(0, bars).map(({ duration, delay }, i) => (
        <span
          key={i}
          className="eq-bar h-full w-[3px] rounded-full bg-amber-400"
          style={{ animationDuration: `${duration}ms`, animationDelay: `${delay}ms` }}
        />
      ))}
    </span>
  );
}
