import { cn } from "@/lib/utils";

const BARS = [0.35, 0.6, 0.85, 1, 0.55, 0.4, 0.75, 1, 0.8, 0.5, 0.3, 0.95, 0.7, 0.45, 0.65, 0.9, 0.4, 0.55, 0.8, 0.35];

/** Onda sonora decorativa. Para níveis reais do microfone use `levels`. */
export function Waveform({
  className,
  animated = true,
  levels,
  barClassName,
}: {
  className?: string;
  animated?: boolean;
  levels?: number[];
  barClassName?: string;
}) {
  const values = levels ?? BARS;
  return (
    <div aria-hidden className={cn("flex h-14 items-center justify-center gap-[3px]", className)}>
      {values.map((v, i) => (
        <span
          key={i}
          className={cn(
            "w-[3px] origin-center rounded-full bg-current transition-[height] duration-100",
            animated && !levels && "animate-wave",
            barClassName,
          )}
          style={{
            height: `${Math.max(8, v * 100)}%`,
            animationDelay: animated && !levels ? `${(i % 7) * 0.11}s` : undefined,
          }}
        />
      ))}
    </div>
  );
}
