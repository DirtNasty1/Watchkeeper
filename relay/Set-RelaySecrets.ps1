# SPDX-License-Identifier: GPL-3.0-or-later
# Stores the relay's Discord webhooks in Cloudflare secrets without showing
# them anywhere: input is hidden, nothing is written to disk or logged.
#
#   -Channels Test        one webhook (#report-testing) for all three kinds
#   -Channels Production  three webhooks: #bug-reports, #crash-reports, #feature-requests
#
# Each URL is checked for the Discord webhook format and with a read-only
# request (nothing is posted). SOURCE_HASH_KEY is generated only if missing,
# or with -NewSourceKey. Secrets take effect immediately, so for production
# deploy the relay with RELAY_ENABLED "false" first (see relay/README.md).
# Run from the relay folder:  .\Set-RelaySecrets.ps1 -Channels Production
param(
    [Parameter(Mandatory)][ValidateSet('Test', 'Production')][string]$Channels,
    [switch]$NewSourceKey
)
$ErrorActionPreference = 'Stop'
if (!(Test-Path '.\wrangler.toml') -or !(Select-String -Path '.\wrangler.toml' -Pattern '^name = "watchkeeper-reports"' -Quiet)) { throw 'Run this from the relay folder.' }
$env:WRANGLER_SEND_METRICS = 'false'; $env:WRANGLER_HIDE_BANNER = 'true'
if ($env:NODE_OPTIONS -notmatch 'use-system-ca') { $env:NODE_OPTIONS = '--use-system-ca' }

function Read-Webhook([string]$channel) {
    $secure = Read-Host -AsSecureString "Paste the $channel webhook URL (hidden), then press Enter"
    $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    try { $hook = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr).Trim() } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
    if ($hook -cnotmatch '\Ahttps://(?:discord|discordapp)\.com/api/webhooks/[0-9]{17,21}/[A-Za-z0-9_-]{40,100}\z') {
        throw "That is not a Discord webhook URL (https://discord.com/api/webhooks/...). Nothing was stored."
    }
    try { $info = Invoke-RestMethod -Uri $hook -Method Get -TimeoutSec 15 }
    catch { throw "Discord did not accept the $channel webhook (deleted, or copied incompletely). Nothing was stored." }
    $id = [string]$info.channel_id
    Write-Host ("  Discord confirms webhook '" + $info.name + "' in channel ID ending " + $id.Substring([Math]::Max(0, $id.Length - 4)) + '.')
    return @{ Hook = $hook; Channel = $id }
}

$pairs = @()
if ($Channels -eq 'Test') {
    $t = Read-Webhook '#report-testing'
    $pairs = @(@('DISCORD_WEBHOOK_BUG', $t.Hook), @('DISCORD_WEBHOOK_CRASH', $t.Hook), @('DISCORD_WEBHOOK_FEATURE', $t.Hook))
} else {
    Write-Host 'Production: the relay should already be deployed with RELAY_ENABLED "false".'
    $b = Read-Webhook '#bug-reports'; $c = Read-Webhook '#crash-reports'; $f = Read-Webhook '#feature-requests'
    if (@($b.Channel, $c.Channel, $f.Channel | Sort-Object -Unique).Count -ne 3) { throw 'Two of these webhooks post to the same channel. Nothing was stored.' }
    if ((Read-Host 'Store these three webhooks in Cloudflare now? Type yes') -cne 'yes') { throw 'Nothing was stored.' }
    $pairs = @(@('DISCORD_WEBHOOK_BUG', $b.Hook), @('DISCORD_WEBHOOK_CRASH', $c.Hook), @('DISCORD_WEBHOOK_FEATURE', $f.Hook))
}

$names = (npx wrangler secret list --format json | ConvertFrom-Json) | ForEach-Object { $_.name }
if ($NewSourceKey -or ($names -notcontains 'SOURCE_HASH_KEY')) {
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create(); $bytes = New-Object byte[] 32; $rng.GetBytes($bytes)
    $pairs += , @('SOURCE_HASH_KEY', (-join ($bytes | ForEach-Object { '{0:x2}' -f $_ })))
}

$failed = @()
foreach ($pair in $pairs) {
    Write-Host ('Storing ' + $pair[0] + ' ...')
    $pair[1] | npx wrangler secret put $pair[0] | Out-Null
    if ($LASTEXITCODE -ne 0) { $failed += $pair[0] }
}
$pairs = $null; $b = $null; $c = $null; $f = $null; $t = $null
if ($failed) { Write-Host ('FAILED: ' + ($failed -join ', ')) -ForegroundColor Red; exit 1 }
Write-Host 'Secrets stored in Cloudflare. They are not saved anywhere on this PC.' -ForegroundColor Green
