export const PROTECTED_PREFIXES = [
  "/dashboard",
  "/meetings",
  "/recording",
  "/tasks",
  "/profile",
  "/import",
  "/history",
  "/onboarding",
  "/reset-password",
] as const;
export const AUTH_PATHS = ["/login", "/signup", "/forgot-password"] as const;

export function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

export function isAuthPath(pathname: string): boolean {
  return (AUTH_PATHS as readonly string[]).includes(pathname);
}

/** Evita open redirect: aceita apenas caminhos internos. */
export function safeNextPath(next: string | null | undefined, fallback = "/dashboard"): string {
  if (!next || /[\u0000-\u001f\u007f\\]/.test(next)) return fallback;
  try {
    const base = new URL("https://grava-eu.invalid");
    const destination = new URL(next, base);
    if (destination.origin !== base.origin || !destination.pathname.startsWith("/") || destination.pathname.startsWith("//")) return fallback;
    return `${destination.pathname}${destination.search}${destination.hash}`;
  } catch {
    return fallback;
  }
}
