/** Documentação interativa da API (Swagger UI), lendo /api/v1/openapi.json. */
export function GET() {
  const html = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Grava Eu — API</title>
<link rel="stylesheet" href="/swagger-ui/swagger-ui.css" />
<style>body{margin:0;background:#FBF8F5}.topbar{display:none}.gv-head{background:#ED621D;color:#fff;padding:16px 24px;font:600 18px system-ui}</style>
</head>
<body>
<div class="gv-head">Grava Eu — API REST e MCP</div>
<div id="swagger"></div>
<script src="/swagger-ui/swagger-ui-bundle.js"></script>
<script>
window.ui = SwaggerUIBundle({ url: "/api/v1/openapi.json", dom_id: "#swagger", deepLinking: true, persistAuthorization: false });
</script>
</body>
</html>`;
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=300" } });
}
