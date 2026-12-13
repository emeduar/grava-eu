# Cola a chave da Deepgram no Trigger.dev sem que ela apareça na tela.
# Uso: abra este arquivo no PowerShell, cole a chave quando pedir e aperte Enter.
$seguro = Read-Host "Cole aqui a chave da Deepgram e aperte Enter" -AsSecureString
$chave = [System.Net.NetworkCredential]::new("", $seguro).Password.Trim()
try {
  $r = Invoke-WebRequest -UseBasicParsing -Uri "https://api.deepgram.com/v1/projects" -Headers @{ Authorization = "Token $chave" }
  $status = $r.StatusCode
} catch { $status = $_.Exception.Response.StatusCode.value__ }
if ($status -ne 200) {
  Write-Host "A Deepgram recusou essa chave (codigo $status). Confira se copiou a chave inteira e rode de novo." -ForegroundColor Red
  exit 1
}
Write-Host "Chave aceita pela Deepgram. Salvando no Trigger.dev..." -ForegroundColor Green
$env:TRIGGER_PROJECT_REF = "proj_rpstevwzgskzmhldzgrf"
npx -y trigger.dev@4.9.7 env set DEEPGRAM_API_KEY $chave --env prod | Out-Null
$chave = $null
Write-Host "PRONTO: chave salva no Trigger.dev. Pode avisar o Claude." -ForegroundColor Green
