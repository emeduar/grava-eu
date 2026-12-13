import { cn } from "@/lib/utils";

/** Marca provisória (decisão 12 da spec: logo definitivo a definir). */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={cn("size-8", className)} aria-hidden focusable="false">
      <rect width="48" height="48" rx="14" fill="#ED621D" />
      <g fill="#FFFFFF">
        <rect x="11" y="20" width="4" height="8" rx="2" />
        <rect x="18" y="14" width="4" height="20" rx="2" />
        <rect x="25" y="10" width="4" height="28" rx="2" />
        <rect x="32" y="17" width="4" height="14" rx="2" />
      </g>
    </svg>
  );
}

export function Logo({ className, showText = true }: { className?: string; showText?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark />
      {showText ? <span className="text-[17px] font-semibold tracking-tight">Grava Eu</span> : null}
    </span>
  );
}
