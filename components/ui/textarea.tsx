import * as React from "react";
import { cn } from "@/lib/utils";

export function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "border-input bg-card text-foreground placeholder:text-muted-foreground/80 focus-visible:border-ring focus-visible:ring-ring/25 flex min-h-24 w-full rounded-xl border px-3.5 py-3 text-base outline-none focus-visible:ring-2 disabled:opacity-50 md:text-sm",
        className,
      )}
      {...props}
    />
  );
}
