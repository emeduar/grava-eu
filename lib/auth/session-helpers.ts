type NameSource = { displayName?: string | null; fullName: string | null; email: string };

export function firstName(user: NameSource): string {
  const name = user.displayName?.trim() || user.fullName?.trim().split(/\s+/)[0] || user.email.split("@")[0];
  return name || "você";
}

export function initials(user: Pick<NameSource, "fullName" | "email">): string {
  const source = user.fullName?.trim() || user.email;
  const parts = source.split(/[\s@._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? (parts[1]?.[0] ?? "") : "")).toUpperCase() || "GE";
}
