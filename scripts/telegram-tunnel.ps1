<#
.SYNOPSIS
  Gives the local Mella site a temporary public https address so the Telegram Mini App (@MellaBidsBot) can open it.

.DESCRIPTION
  1. Starts a Cloudflare quick tunnel to http://localhost:3000 (no Cloudflare account needed).
  2. Restarts the backend container so the API accepts requests from that address.
  3. Prints the address to paste into @BotFather (Configure Mini App).
  Press Ctrl+C to stop: the tunnel closes and the backend goes back to localhost only.

  The address changes every time this script starts, so update it in @BotFather each time.
  For testing only. In production the Mini App points at the real hosted site.

.EXAMPLE
  .\scripts\telegram-tunnel.ps1
#>
param([int]$Port = 3000)

$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
Set-Location $root

if (-not (Get-Command cloudflared -ErrorAction SilentlyContinue)) {
  throw 'cloudflared is not installed. Install it with: winget install Cloudflare.cloudflared (then open a new terminal).'
}

$log = Join-Path $env:TEMP 'mella-telegram-tunnel.log'
$tunnel = $null

try {
  # Cloudflare sometimes refuses a new quick tunnel for a moment ("status 429"); try a few times.
  $url = $null
  for ($attempt = 1; $attempt -le 4 -and -not $url; $attempt++) {
    Remove-Item $log -ErrorAction SilentlyContinue
    Write-Host "Starting a Cloudflare tunnel to http://localhost:$Port ..."
    $tunnel = Start-Process cloudflared -ArgumentList @('tunnel', '--no-autoupdate', '--url', "http://localhost:$Port") `
      -RedirectStandardError $log -NoNewWindow -PassThru

    # cloudflared prints the address it was given to its log within a few seconds.
    for ($i = 0; $i -lt 60 -and -not $url -and -not $tunnel.HasExited; $i++) {
      Start-Sleep -Seconds 1
      if (Test-Path $log) {
        $match = Select-String -Path $log -Pattern 'https://[a-z0-9-]+\.trycloudflare\.com' | Select-Object -First 1
        if ($match) { $url = $match.Matches[0].Value }
      }
    }
    if ($url) { break }
    if ($tunnel.HasExited -and (Select-String -Path $log -Pattern 'status 429' -Quiet)) {
      $wait = 15 * $attempt
      Write-Host "Cloudflare is busy (429). Retrying in $wait seconds ..." -ForegroundColor Yellow
      Start-Sleep -Seconds $wait
      continue
    }
    if ($tunnel.HasExited) { throw "cloudflared stopped unexpectedly. Details: $log" }
  }
  if (-not $url) { throw "No tunnel address. Cloudflare may be limiting quick tunnels; wait a few minutes and try again. Details: $log" }

  Write-Host 'Letting the API accept the new address (restarting the backend) ...'
  $env:TUNNEL_ORIGIN = $url
  docker compose up -d backend | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'Could not restart the backend container. Is Docker running?' }

  Write-Host ''
  Write-Host '  Mini App address:' -NoNewline; Write-Host "  $url" -ForegroundColor Green
  Write-Host ''
  Write-Host '  In Telegram: @BotFather > /mybots > @MellaBidsBot > Bot Settings > Configure Mini App'
  Write-Host '  > Enable Mini App (or Edit Mini App URL) > paste the address above.'
  Write-Host '  Then open @MellaBidsBot and tap the Open button (it may take ~30 s for a new address to work).'
  Write-Host ''
  Write-Host 'Tunnel running. Press Ctrl+C to stop.'
  Wait-Process -Id $tunnel.Id
}
finally {
  if ($tunnel -and -not $tunnel.HasExited) { Stop-Process -Id $tunnel.Id -Force -ErrorAction SilentlyContinue }
  if ($env:TUNNEL_ORIGIN) {
    Write-Host 'Tunnel stopped. Restoring the backend to localhost only ...'
    $env:TUNNEL_ORIGIN = ''
    docker compose up -d backend | Out-Null
  }
}
