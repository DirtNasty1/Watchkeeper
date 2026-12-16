# SPDX-License-Identifier: GPL-3.0-or-later
# Creates local release candidates only. See RELEASES.md for the review steps.
[CmdletBinding(DefaultParameterSetName='Release')]
param(
    [Parameter(Mandatory)][string]$Repository,
    [Parameter(Mandatory,ParameterSetName='Release')][string]$WebView2Sdk,
    [Parameter(Mandatory,ParameterSetName='Test')][switch]$LocalTestOnly,
    [string]$BuildTools
)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
if (!$LocalTestOnly -and [string]::IsNullOrWhiteSpace($WebView2Sdk)) {throw 'A verified WebView2 SDK is required.'}
if ($LocalTestOnly -and $env:GITHUB_ACTIONS -eq 'true') {throw 'Local test builds cannot be used on GitHub Actions.'}

function Assert-ReleaseFile([string]$Path) {
    $item = Get-Item -LiteralPath $Path -Force
    if ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {throw "Expected a plain file at $Path"}
}
function Compare-ReleaseEntry($Zip,[string]$Name,[string]$File) {
    Assert-ReleaseFile $File
    $entry = $Zip.Entries | Where-Object { $_.FullName -eq $Name }
    if (!$entry -or @($entry).Count -ne 1) {throw "Missing or duplicate ZIP entry $Name"}
    $stream = $entry.Open()
    try {$hash = (Get-FileHash -InputStream $stream).Hash} finally {$stream.Dispose()}
    if ($hash -ne (Get-FileHash -LiteralPath $File).Hash) {throw "ZIP content mismatch for $Name"}
}
function Initialize-ReleaseDirectory([string]$Path) {
    [void][IO.Directory]::CreateDirectory($Path)
    if ((Get-Item -LiteralPath $Path -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) {throw "Linked release directory $Path"}
}

Push-Location -LiteralPath $PSScriptRoot
try {
    $pkg = Get-Content -LiteralPath 'package.json' -Raw | ConvertFrom-Json
    $version = $pkg.version
    $validate = @'
const api=require('./release.js'), [repo,version]=process.argv.slice(1);
const lock=require('./package-lock.json');
if(version!==lock.version || version!==lock.packages[''].version) throw Error('Synchronize package.json and package-lock.json.');
if(!repo || api.repository(repo)!==repo || !api.valid(version) || !/^[0-9]/.test(version) ||
   version.includes('+') || version.length>80) process.exit(1);
'@
    & node.exe -e $validate -- $Repository $version
    if ($LASTEXITCODE -ne 0) {throw 'Use owner/repo and a numeric or prerelease version without a v prefix or build metadata.'}
    $dist = Join-Path $PSScriptRoot 'dist'
    $subdir = if ($LocalTestOnly) {'local-test'} else {'release'}
    $out = Join-Path $dist $subdir
    Initialize-ReleaseDirectory $dist
    Initialize-ReleaseDirectory $out
    $desktop = Join-Path $dist ('build-' + [guid]::NewGuid().ToString('N'))
    $build = @{OutputDirectory=$desktop; Repository=$Repository}
    if ($BuildTools) {$build.BuildTools = $BuildTools}
    $files = [ordered]@{}

    if ($LocalTestOnly) {
        Write-Warning 'Private smoke test using the local development DLLs. Do not distribute these files.'
    } else {
        $sdk = (Resolve-Path -LiteralPath $WebView2Sdk).Path
        $package = Join-Path $sdk 'Microsoft.Web.WebView2.1.0.2903.40.nupkg'
        Assert-ReleaseFile $package
        & nuget.exe verify -Signatures $package
        if ($LASTEXITCODE -ne 0) {throw 'NuGet signature verification failed.'}
        $zip = [IO.Compression.ZipFile]::OpenRead($package)
        try {
            $specs = @($zip.Entries | Where-Object { $_.FullName -eq 'Microsoft.Web.WebView2.nuspec' })
            if ($specs.Count -ne 1) {throw 'Missing or duplicate WebView2 SDK metadata.'}
            $reader = [IO.StreamReader]::new($specs[0].Open())
            try {$spec = [xml]$reader.ReadToEnd()} finally {$reader.Dispose()}
            if ($spec.package.metadata.id -ne 'Microsoft.Web.WebView2' -or $spec.package.metadata.version -ne '1.0.2903.40') {
                throw 'Unexpected WebView2 SDK identity or version.'
            }
            foreach ($member in 'lib/net462/Microsoft.Web.WebView2.Core.dll','lib/net462/Microsoft.Web.WebView2.Wpf.dll','runtimes/win-x86/native/WebView2Loader.dll') {
                Compare-ReleaseEntry $zip $member (Join-Path $sdk $member)
            }
            foreach ($notice in 'LICENSE.txt','NOTICE.txt','ThirdPartyNotices.txt') {
                if ($notice -ne 'LICENSE.txt' -and !($zip.Entries.FullName -contains $notice)) {continue}
                $file = Join-Path $sdk $notice
                Compare-ReleaseEntry $zip $notice $file
                $files["Watchkeeper/WebView2-$notice"] = $file
            }
        } finally {$zip.Dispose()}
        $build.WebView2Sdk = $sdk
    }
    & npm.cmd test
    if ($LASTEXITCODE -ne 0) {throw 'Build or tests failed.'}
    $source = & (Join-Path $PSScriptRoot 'package-source.ps1')
    & (Join-Path $PSScriptRoot 'desktop/build.ps1') @build | Out-Null
    if ($LASTEXITCODE -ne 0) {throw 'Desktop build failed.'}
    $built = & (Join-Path $desktop 'Watchkeeper.exe') --update-info | ConvertFrom-Json
    if ($LASTEXITCODE -ne 0 -or $built.version -cne $version -or $built.repository -cne $Repository) {
        throw 'The desktop update settings do not match this release.'
    }

    # Deliberately exclude the loader, game data, settings, profiles and all
    # unrelated files. Only the two generated/maintained Lua mods are optional.
    foreach ($name in 'Watchkeeper.exe','Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.Wpf.dll','WebView2Loader.dll','ooz-wasm-LICENSE.txt','LICENSE','THIRD_PARTY.md','README.md') {
        $files["Watchkeeper/$name"] = Join-Path $desktop $name
    }
    $files['Watchkeeper/README.txt'] = Join-Path $PSScriptRoot 'README.txt'
    $files['release-notes.md'] = Join-Path $PSScriptRoot 'release-notes.md'
    foreach ($mod in 'Watchkeeper','WatchkeeperAutoOpen') {
        foreach ($name in 'enabled.txt','Scripts/main.lua') {
            $relative = "optional/$mod/$name"
            $files[$relative] = Join-Path $PSScriptRoot $relative
        }
    }
    $windows = Join-Path $out "Watchkeeper-Windows-$version.zip"
    $sources = Join-Path $out "Watchkeeper-Source-$version.zip"
    $sums = Join-Path $out 'SHA256SUMS.txt'
    foreach ($path in $windows,$sources,$sums) {
        if (Test-Path -LiteralPath $path) {Assert-ReleaseFile $path}
    }
    $temporary = Join-Path $desktop 'windows.zip'
    $archive = [IO.Compression.ZipFile]::Open($temporary,[IO.Compression.ZipArchiveMode]::Create)
    try {
        foreach ($file in $files.GetEnumerator()) {
            Assert-ReleaseFile $file.Value
            [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive,$file.Value,$file.Key)
        }
    } finally {$archive.Dispose()}
    $check = [IO.Compression.ZipFile]::OpenRead($temporary)
    try {
        if ($check.Entries.Count -ne $files.Count) {throw 'Unexpected Windows ZIP contents.'}
        foreach ($file in $files.GetEnumerator()) {Compare-ReleaseEntry $check $file.Key $file.Value}
    } finally {$check.Dispose()}
    Copy-Item -LiteralPath $temporary -Destination $windows -Force
    Copy-Item -LiteralPath $source.Archive -Destination $sources -Force
    if ((Get-FileHash -LiteralPath $sources).Hash -ne $source.SHA256 -or
        (Get-FileHash -LiteralPath $windows).Hash -ne (Get-FileHash -LiteralPath $temporary).Hash) {throw 'Release copy verification failed.'}
    $lines = foreach ($path in $windows,$sources) {
        (Get-FileHash -LiteralPath $path).Hash.ToLowerInvariant() + '  ' + [IO.Path]::GetFileName($path)
    }
    [IO.File]::WriteAllText($sums,($lines -join [char]10) + [char]10,[Text.Encoding]::ASCII)
    Write-Host "Verified $out"
} finally {Pop-Location}
