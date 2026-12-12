import type { CSSProperties } from "react";

/** Cor da etiqueta: 12 tons distribuídos no círculo de cores (legível no claro e no escuro). */
export function tagStyle(colorIndex: number): CSSProperties {
  const hue = (colorIndex * 30 + 200) % 360;
  return { backgroundColor: `hsl(${hue} 70% 50% / 0.16)`, color: `hsl(${hue} 65% 42%)` };
}
