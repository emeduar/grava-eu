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
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  return next;
}
