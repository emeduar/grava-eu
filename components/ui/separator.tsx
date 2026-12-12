import { cn } from "@/lib/utils";

export function Separator({ className, label }: { className?: string; label?: string }) {
  if (!label) return <hr className={cn("border-t", className)} />;
  return (
    <div className={cn("flex items-center gap-3 text-xs text-muted-foreground", className)}>
      <span className="h-px flex-1 bg-border" />
      {label}
      <span className="h-px flex-1 bg-border" />
    </div>
  );
}
