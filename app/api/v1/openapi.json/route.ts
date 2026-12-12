import { openApiDocument } from "@/lib/api/openapi";

/** Documento OpenAPI (público: não contém dados, só a descrição da API). */
export function GET(request: Request) {
  const origin = process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin;
  return Response.json(openApiDocument(origin.replace(/\/$/, "")), {
    headers: { "Cache-Control": "public, max-age=300", "Access-Control-Allow-Origin": "*" },
  });
}
