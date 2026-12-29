export function GET() {
  return Response.json({ status: "ok", service: "grava-eu" }, { headers: { "Cache-Control": "no-store" } });
}
