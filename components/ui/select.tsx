import * as React from "react";
import { cn } from "@/lib/utils";

/** Select nativo (melhor no celular e com leitor de tela). */
export function Select({ className, ...props }: React.ComponentProps<"select">) {
  return (
    <select
      data-slot="select"
      className={cn(
        "border-input bg-card text-foreground focus-visible:border-ring focus-visible:ring-ring/25 h-11 w-full rounded-xl border px-3 text-base outline-none focus-visible:ring-2 disabled:opacity-50 md:text-sm",
        className,
      )}
      {...props}
    />
  );
}
