# SPDX-License-Identifier: GPL-3.0-or-later
# Build a source-only ZIP without walking profiles or generated folders.
[CmdletBinding()]
param()
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$sourceFiles = @(
    '.gitattributes','.gitignore','LICENSE','README.md','README.txt','THIRD_PARTY.md',
    'package.json','package-lock.json','package-source.ps1','settings.example.json',
    'release.js','updates.js','updates.css','test-release.cjs','test-updates.cjs','.github/workflows/discord-release.yml','test-discord-release.cjs',
    'feedback-model.js','feedback.js','feedback.css','test-feedback.cjs','report-model.js','test-report.cjs',
    'desktop/ReportRedactor.cs','desktop/ReportDiagnostics.cs','desktop/ReportPackage.cs','desktop/TestReport.cs',
    'desktop/ReporterCore.cs','desktop/ReporterWindow.cs','desktop/ReporterInstall.cs','desktop/ReporterShortcut.cs','desktop/TestReporter.cs',
    'desktop/ReportSubmit.cs','desktop/TestSubmit.cs','desktop/ReportImages.cs',
    'relay/README.md','relay/package.json','relay/wrangler.toml','relay/src/config.js','relay/src/discord.js','relay/src/gate.js',
    'relay/src/relay.js','relay/src/report.js','relay/src/image.js','relay/src/worker.js','relay/src/zip.js',
    'relay/test/dev-server.mjs','relay/test/fake.mjs','relay/test/test-relay.mjs',
    'hotkey.js','desktop/DashboardHotkey.cs','desktop/TestHotkey.cs','desktop/WindowPlacement.cs','desktop/CrashLog.cs','desktop/TestCrashLog.cs',
    'prepare-release.ps1','.github/workflows/release.yml','.github/workflows/verify-decoder.yml','RELEASES.md','release-notes.md',
    'item-icons.js','item-icons.css','chart-skin.js','dark-helm.css','field.css','field.js','instruments.css','instruments.js','onboard.css','onboard.js',
    'test-item-icons.cjs','test-field.cjs','test-instruments.cjs','test-onboard.cjs',
    'app.js','chart.js','helm.js','dashboard.js','cargo.js','ports.js','style.css','cargo.css','deck.js','deck.css',
    'layout-grid.js','layout.js','layout.css','layout-panels.css','test-layout-grid.cjs',
    'index.html','mark.svg','ship.svg','server.cjs','save.cjs','Start Watchkeeper.cmd',
    'bridge.lua','boat.lua','quests.lua','inventory.lua','reserves.lua','test-live-reserves.lua','build-bridge.cjs','test-runner-vehicle.lua','test-ship-storage.lua',
    'test-app.cjs','test-cargo.cjs','test-deck.cjs','test-chart.cjs','test-dashboard.cjs',
    'test-helm.cjs','test-save.cjs','test-server.cjs','test-runner.cjs',
    'desktop/Watchkeeper.cs','desktop/WindowTitleBar.cs','desktop/ReleaseFeed.cs','desktop/build.ps1',
    'desktop/Setup.cs','desktop/SetupEngine.cs','desktop/SetupFiles.cs','desktop/SetupGame.cs',
    'desktop/SetupShell.cs','desktop/SetupWindow.cs','desktop/TestSetup.cs','desktop/TestSetupGame.cs',
    'desktop/SetupReceipt.cs','desktop/TrackingUpdate.cs','desktop/TestTrackingUpdate.cs',
    'desktop/UpdateInstall.cs','desktop/UpdateSwap.cs','desktop/TestInstall.cs','desktop/TestSwap.cs',
    'desktop/GameLauncher.cs','desktop/TestLaunch.cs',
    'desktop/parser/browser.in.js','desktop/parser/build.cjs','desktop/parser/test.cjs',
    'optional/Watchkeeper/enabled.txt','optional/WatchkeeperAutoOpen/enabled.txt',
    'optional/WatchkeeperAutoOpen/Scripts/main.lua'
)
$outputDir = Join-Path $PSScriptRoot 'dist'
$outputFile = Join-Path $outputDir 'Watchkeeper-Source.zip'
function Assert-PlainPath([string]$Path) {
    if ((Test-Path -LiteralPath $Path) -and ((Get-Item -LiteralPath $Path -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw "Refusing to package through a link at $Path"
    }
}
Assert-PlainPath $outputDir
Assert-PlainPath $outputFile
$template = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'settings.example.json') -Raw | ConvertFrom-Json
if (($template.PSObject.Properties.Name | Sort-Object) -join ',' -ne 'feed,game,saves' -or
    $template.saves -ne '' -or $template.game -ne '' -or $template.feed -ne '') { throw 'Use blank example settings' }
$memory = [IO.MemoryStream]::new()
$known = @{}
$encoding = [Text.UTF8Encoding]::new($false,$true)
try {
    $archive = [IO.Compression.ZipArchive]::new($memory,[IO.Compression.ZipArchiveMode]::Create,$true)
    try {
        foreach ($file in $sourceFiles) {
            if ($file -match '(^[./\\]*\.\.|[\\:]|//|^/|(?:^|/)\.\.(?:/|$))' -or $known.ContainsKey($file)) {throw "Invalid entry $file"}
            $src = $PSScriptRoot
            foreach ($part in $file.Split('/')) {
                $src = Join-Path $src $part
                Assert-PlainPath $src
            }
            $data = [IO.File]::ReadAllBytes($src)
            $body = $encoding.GetString($data)
            if ($body -match '\x00|[a-z]:[\\/]+Users[\\/]+|[a-z]:[\\/]+SteamLibrary[\\/]+|Documents[\\/]+Codex[\\/]+|(?<!\d)7656119\d{10}(?!\d)|-----BEGIN [A-Z ]*PRIVATE KEY-----|discord(?:app)?\.com/api/webhooks/[0-9]{17,21}/[A-Za-z0-9_-]{40,}') {
                throw "Unexpected private data or binary file in $file"
            }
            $known[$file] = (Get-FileHash -LiteralPath $src).Hash
            $entry = $archive.CreateEntry("Watchkeeper-Source/$file",[IO.Compression.CompressionLevel]::Optimal)
            $entry.LastWriteTime = [DateTimeOffset]::new(2000,1,1,0,0,0,[TimeSpan]::Zero)
            $stream = $entry.Open()
            try {$stream.Write($data,0,$data.Length)} finally {$stream.Dispose()}
        }
    } finally {$archive.Dispose()}
    $memory.Position = 0
    $check = [IO.Compression.ZipArchive]::new($memory,[IO.Compression.ZipArchiveMode]::Read,$true)
    try {
        if ($check.Entries.Count -ne $known.Count) {throw 'Unexpected number of entries'}
        foreach ($file in $known.Keys) {
            $stream = $check.GetEntry("Watchkeeper-Source/$file").Open()
            try {$hash = (Get-FileHash -InputStream $stream).Hash} finally {$stream.Dispose()}
            if ($hash -ne $known[$file]) {throw "Verification failed for $file"}
        }
    } finally {$check.Dispose()}
    [void][IO.Directory]::CreateDirectory($outputDir)
    [IO.File]::WriteAllBytes($outputFile,$memory.ToArray())
    $memory.Position = 0
    $digest = (Get-FileHash -InputStream $memory).Hash
    if ((Get-FileHash -LiteralPath $outputFile).Hash -ne $digest) { throw 'ZIP verification failed' }
    [pscustomobject]@{Archive=$outputFile; Entries=$known.Count; Bytes=$memory.Length; SHA256=$digest}
} finally {$memory.Dispose()}
