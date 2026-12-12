/** Documentação interativa da API (Swagger UI), lendo /api/v1/openapi.json. */
const SWAGGER = "https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.36.0";

export function GET() {
  const html = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Grava Eu — API</title>
<link rel="stylesheet" href="${SWAGGER}/swagger-ui.css" />
<style>body{margin:0;background:#F7F8F5}.topbar{display:none}.gv-head{background:#143D32;color:#fff;padding:16px 24px;font:600 18px system-ui}</style>
</head>
<body>
<div class="gv-head">Grava Eu — API REST e MCP</div>
<div id="swagger"></div>
<script src="${SWAGGER}/swagger-ui-bundle.js" crossorigin></script>
<script>
window.ui = SwaggerUIBundle({ url: "/api/v1/openapi.json", dom_id: "#swagger", deepLinking: true, persistAuthorization: false });
</script>
</body>
</html>`;
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=300" } });
}
