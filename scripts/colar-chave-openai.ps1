# Cola a chave da OpenAI no Trigger.dev e na Vercel sem que ela apareça na tela.
$seguro = Read-Host "Cole aqui a chave da OpenAI (comeca com sk-) e aperte Enter" -AsSecureString
$chave = [System.Net.NetworkCredential]::new("", $seguro).Password.Trim()
try {
  $r = Invoke-WebRequest -UseBasicParsing -Uri "https://api.openai.com/v1/models" -Headers @{ Authorization = "Bearer $chave" }
  $status = $r.StatusCode
} catch { $status = $_.Exception.Response.StatusCode.value__ }
if ($status -ne 200) {
  Write-Host "A OpenAI recusou essa chave (codigo $status). Confira se copiou a chave inteira e rode de novo." -ForegroundColor Red
  exit 1
}
Write-Host "Chave aceita pela OpenAI. Salvando no Trigger.dev e na Vercel..." -ForegroundColor Green
$env:TRIGGER_PROJECT_REF = "proj_rpstevwzgskzmhldzgrf"
npx -y trigger.dev@4.9.7 env set OPENAI_API_KEY $chave --env prod | Out-Null
vercel env rm OPENAI_API_KEY production --yes 2>$null | Out-Null
$chave | vercel env add OPENAI_API_KEY production 2>$null | Out-Null
$chave = $null
Write-Host "PRONTO: chave salva. Pode avisar o Claude." -ForegroundColor Green
