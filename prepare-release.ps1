# SPDX-License-Identifier: GPL-3.0-or-later
# Creates local release candidates only. See RELEASES.md for the review steps.
[CmdletBinding(DefaultParameterSetName='Release')]
param(
    [Parameter(Mandatory)][string]$Repository,
    [Parameter(Mandatory,ParameterSetName='Release')][string]$WebView2Sdk,
    [Parameter(ParameterSetName='Release')][string]$NuGetConfig,
    [Parameter(Mandatory,ParameterSetName='Test')][switch]$LocalTestOnly,
    [string]$UE4SSZip,
    [string]$BuildTools,
    # https://watchkeeper-reports.watchkeeper-app.workers.dev/v1/reports, or
    # empty for a build without the Send button.
    [string]$RelayUrl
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
    if ($RelayUrl) {$build.RelayUrl = $RelayUrl}
    $files = [ordered]@{}

    if ($LocalTestOnly) {
        Write-Warning 'Private smoke test using the local development DLLs. Do not distribute these files.'
    } else {
        $sdk = (Resolve-Path -LiteralPath $WebView2Sdk).Path
        $package = Join-Path $sdk 'Microsoft.Web.WebView2.1.0.2903.40.nupkg'
        Assert-ReleaseFile $package
        $verifyArgs = @('verify','-Signatures',$package,'-NonInteractive')
        if ($NuGetConfig) {$verifyArgs += @('-ConfigFile',(Resolve-Path -LiteralPath $NuGetConfig).Path)}
        & nuget.exe @verifyArgs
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
    # The reporter must load without Watchkeeper.exe, WPF or WebView2, and
    # Watchkeeper.exe must carry exactly the reporter that Setup installs.
    $reporterFile = Join-Path $PSScriptRoot 'desktop\Watchkeeper.Reporter.exe'
    $appFile = Join-Path $desktop 'Watchkeeper.exe'
    # Reads both programs as .NET Framework assemblies. ReflectionOnlyLoad exists
    # only in Windows PowerShell, so PowerShell 7 (the release workflow) runs this
    # part in powershell.exe. TestReporter.exe repeats both checks below.
    $inspect = {
        param($reporter, $app)
        $refs = @([Reflection.Assembly]::ReflectionOnlyLoad([IO.File]::ReadAllBytes($reporter)).GetReferencedAssemblies() | ForEach-Object Name)
        $stream = [Reflection.Assembly]::ReflectionOnlyLoad([IO.File]::ReadAllBytes($app)).GetManifestResourceStream('Watchkeeper.Reporter.exe')
        $hash = ''
        if ($null -ne $stream) {
            try {$hash = [BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash($stream)).Replace('-','')} finally {$stream.Dispose()}
        }
        [pscustomobject]@{References = $refs; EmbeddedHash = $hash}
    }
    if ($PSVersionTable.PSEdition -eq 'Core') {
        $programs = & powershell.exe -NoProfile -NonInteractive -Command $inspect -args $reporterFile, $appFile
        if ($LASTEXITCODE -ne 0 -or $null -eq $programs) {throw 'Could not inspect the built programs with Windows PowerShell.'}
    } else {
        $programs = & $inspect $reporterFile $appFile
    }
    $allowedReferences = 'mscorlib','System','System.Core','System.Drawing','System.IO.Compression','System.Net.Http','System.Web.Extensions','System.Windows.Forms'
    $references = @($programs.References)
    if ($references.Count -eq 0) {throw 'Could not read the problem reporter references.'}
    foreach ($name in $references) {if ($allowedReferences -cnotcontains $name) {throw "The problem reporter must not reference $name."}}
    # Reports reach the network only through ReportSubmit.cs, after consent.
    foreach ($file in Get-ChildItem -LiteralPath $desktop -Filter '*.cs' | Where-Object {$_.Name -notmatch '^(ReportSubmit|ReleaseFeed|UpdateInstall|Test.*)\.cs$'}) {
        if ((Get-Content -LiteralPath $file.FullName -Raw) -match 'System\.Net|WebClient|HttpWebRequest|Socket|WebRequest') {throw "$($file.Name) must not use the network."}
    }
    # Release builds have no relay override, and point only at the Worker.
    foreach ($program in $reporterFile,$appFile) {
        # .NET stores strings as UTF-16 at even or odd byte offsets: read both alignments.
        $bytes = [IO.File]::ReadAllBytes($program)
        $text = [Text.Encoding]::Unicode.GetString($bytes) + "`n" + [Text.Encoding]::Unicode.GetString($bytes, 1, $bytes.Length - 1)
        if ($text.Contains('WATCHKEEPER_RELAY_URL')) {throw "$program was built with the test relay override."}
        # With a relay, both programs must carry it, or they would have no Send button.
        if ($RelayUrl -and !$text.Contains($RelayUrl)) {throw "$program was built without the report relay."}
    }
    if ($RelayUrl -and $RelayUrl -cnotmatch '\Ahttps://watchkeeper-reports\.watchkeeper-app\.workers\.dev/v1/reports\z') {throw 'RelayUrl must be the watchkeeper-reports Worker.'}
    $embeddedHash = [string]$programs.EmbeddedHash
    if (!$embeddedHash) {throw 'Watchkeeper.exe does not carry the problem reporter.'}
    if ($embeddedHash -cne (Get-FileHash -LiteralPath $reporterFile -Algorithm SHA256).Hash) {throw 'Watchkeeper.exe carries a different problem reporter.'}
    $built = & (Join-Path $desktop 'Watchkeeper.exe') --update-info | ConvertFrom-Json
    if ([string]::IsNullOrWhiteSpace($built.patchNotes) -or $built.patchNotes -match '(?m)^## ') {
        throw 'The app must include the patch notes without the installation guide.'
    }
    if ($LASTEXITCODE -ne 0 -or $built.version -cne $version -or $built.repository -cne $Repository -or
        $built.canInstall -ne ($Repository -eq 'DirtNasty1/Watchkeeper')) {
        throw 'The desktop update settings do not match this release.'
    }

    # The updater never installs a loader. Only Setup carries UE4SS as a
    # separate resource, outside the desktop ZIP and the source archive.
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
    $setup = Join-Path $out "Watchkeeper-Setup-$version.exe"
    $sources = Join-Path $out "Watchkeeper-Source-$version.zip"
    $sums = Join-Path $out 'SHA256SUMS.txt'
    foreach ($path in $setup,$windows,$sources,$sums) {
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
        # The Update button in Beta 7, 8 and 9 refuses an update that contains any
        # other file. New programs, such as the problem reporter, travel inside
        # Watchkeeper.exe or Setup instead.
        $legacy = @('LICENSE','THIRD_PARTY.md','README.md','README.txt','ooz-wasm-LICENSE.txt','WebView2-LICENSE.txt','WebView2-NOTICE.txt',
            'WebView2-ThirdPartyNotices.txt','Watchkeeper.exe','Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.Wpf.dll','WebView2Loader.dll') |
            ForEach-Object {"Watchkeeper/$_"}
        $legacy += @('release-notes.md','optional/Watchkeeper/enabled.txt','optional/Watchkeeper/Scripts/main.lua',
            'optional/WatchkeeperAutoOpen/enabled.txt','optional/WatchkeeperAutoOpen/Scripts/main.lua')
        foreach ($entry in $check.Entries) {
            if ($legacy -cnotcontains $entry.FullName) {throw "The Windows ZIP contains $($entry.FullName), which older Update buttons refuse."}
        }
    } finally {$check.Dispose()}
    # Bundle the very same ZIP used by the updater. Setup has no WebView2
    # dependency of its own, even when run on a clean machine.
    if (!$BuildTools) {$BuildTools = Join-Path ([Environment]::GetFolderPath('ProgramFilesX86')) 'Microsoft Visual Studio\2022\BuildTools'}
    $compiler = Join-Path $BuildTools 'MSBuild\Current\Bin\Roslyn\csc.exe'
    $fx = Join-Path $env:WINDIR 'Microsoft.NET\Framework\v4.0.30319'
    $setupInfo = Join-Path $desktop 'SetupPayload.g.cs'
    $setupExe = Join-Path $desktop 'WatchkeeperSetup.exe'
    $setupTest = Join-Path $desktop 'TestSetup.exe'
    $loader = Join-Path $desktop 'UE4SS_v4.0.0.zip'
    if ($UE4SSZip) {
        Assert-ReleaseFile $UE4SSZip
        Copy-Item -LiteralPath $UE4SSZip -Destination $loader
    } else {
        $loaderUrl = 'https://github.com/UE4SS-RE/RE-UE4SS/releases/download/v4.0.0/UE4SS_v4.0.0.zip'
        Invoke-WebRequest -UseBasicParsing -Uri $loaderUrl -OutFile $loader -TimeoutSec 120
    }
    Assert-ReleaseFile $loader
    if ((Get-FileHash -LiteralPath $loader -Algorithm SHA256).Hash -cne '251AD0D1381A241750E036F5918CBF2B5D7EC58EBC608CB2DD09D459D0C81E45') {
        throw 'UE4SS v4.0.0 verification failed. Use the original upstream release archive.'
    }
    $digest = (Get-FileHash -LiteralPath $temporary).Hash
    $reporter = Join-Path $PSScriptRoot 'desktop\Watchkeeper.Reporter.exe'
    $reporterDigest = (Get-FileHash -LiteralPath $reporter -Algorithm SHA256).Hash
    [IO.File]::WriteAllText($setupInfo,('internal static class SetupPayload { internal const string Sha256 = "' + $digest + '"; internal const string ReporterSha256 = "' + $reporterDigest + '"; }'))
    $setupArgs = @('/nologo','/optimize+','/platform:x86',"/win32icon:$PSScriptRoot\desktop\watchkeeper.ico","/resource:$temporary,windows.zip","/resource:$reporter,Watchkeeper.Reporter.exe")
    $setupArgs += "/resource:$loader,Watchkeeper.UE4SS.zip"
    if ($LocalTestOnly) {$setupArgs += '/define:SETUP_LOCAL'}
    foreach ($reference in 'System.dll','System.Core.dll','System.Net.Http.dll','System.Web.Extensions.dll','System.IO.Compression.dll','System.IO.Compression.FileSystem.dll','System.Drawing.dll','System.Windows.Forms.dll','System.Xaml.dll','Microsoft.CSharp.dll','WPF\PresentationCore.dll','WPF\PresentationFramework.dll','WPF\WindowsBase.dll') {
        $setupArgs += "/reference:$fx\$reference"
    }
    $setupArgs += @($setupInfo,'desktop\BuildInfo.g.cs','desktop\Setup.cs','desktop\SetupReceipt.cs','desktop\SetupFiles.cs','desktop\SetupGame.cs','desktop\SetupShell.cs',
        'desktop\SetupEngine.cs','desktop\SetupWindow.cs','desktop\WindowTitleBar.cs','desktop\UpdateInstall.cs','desktop\ReleaseFeed.cs','desktop\UpdateSwap.cs')
    & $compiler @setupArgs /target:winexe /main:SetupProgram "/out:$setupExe"
    if ($LASTEXITCODE) {throw 'Could not compile Watchkeeper Setup.'}
    $verify = Start-Process -FilePath $setupExe -ArgumentList '--verify' -WindowStyle Hidden -PassThru
    if (!$verify.WaitForExit(15000) -or $verify.ExitCode -ne 0) {throw 'Setup payload verification failed.'}
    & $compiler @setupArgs /target:exe /define:SETUP_TEST /main:TestSetup "/out:$setupTest" desktop\TestSetup.cs desktop\TestSetupGame.cs desktop\TrackingUpdate.cs desktop\TestTrackingUpdate.cs
    if ($LASTEXITCODE) {throw 'Could not compile setup tests.'}
    & $setupTest
    if ($LASTEXITCODE) {throw 'Watchkeeper Setup tests failed.'}

    # Test game launch and update selection for every build. Swap and handoff tests require
    # the package notices from the signed SDK and only run for release builds.
    $flags = @('/nologo','/target:exe','/platform:x86','/define:UPDATE_SWAP_TEST')
    foreach ($reference in 'System.dll','System.Core.dll','System.Net.Http.dll','System.Web.Extensions.dll','System.IO.Compression.dll','System.IO.Compression.FileSystem.dll','System.Windows.Forms.dll') {
        $flags += "/reference:$fx\$reference"
    }
    $shortcutTest = Join-Path $desktop 'TestHotkey.exe'
    $shortcutFlags = @('/nologo','/target:exe','/platform:x86','/define:HOTKEY_TEST','/main:TestHotkey')
    foreach ($reference in 'System.dll','System.Core.dll','System.Drawing.dll','System.Windows.Forms.dll','System.Xaml.dll','WPF\PresentationCore.dll','WPF\PresentationFramework.dll','WPF\WindowsBase.dll') {
        $shortcutFlags += "/reference:$fx\$reference"
    }
    $shortcutFlags += "/reference:$fx\System.Web.Extensions.dll"
    & $compiler @shortcutFlags "/out:$shortcutTest" desktop\DashboardHotkey.cs desktop\WindowPlacement.cs desktop\TestHotkey.cs
    if ($LASTEXITCODE -ne 0) {throw 'Could not compile the dashboard shortcut tests.'}
    & $shortcutTest
    if ($LASTEXITCODE -ne 0) {throw 'Dashboard shortcut tests failed.'}
    $crashTest = Join-Path $desktop 'TestCrashLog.exe'
    $crashFlags = @('/nologo','/target:exe','/platform:x86','/define:CRASHLOG_TEST','/main:TestCrashLog')
    foreach ($reference in 'System.dll','System.Core.dll','System.Drawing.dll','System.Windows.Forms.dll','System.Xaml.dll','WPF\PresentationCore.dll','WPF\PresentationFramework.dll','WPF\WindowsBase.dll') {
        $crashFlags += "/reference:$fx\$reference"
    }
    & $compiler @crashFlags "/out:$crashTest" desktop\CrashLog.cs desktop\TestCrashLog.cs
    if ($LASTEXITCODE -ne 0) {throw 'Could not compile the crash log tests.'}
    & $crashTest
    if ($LASTEXITCODE -ne 0) {throw 'Crash log tests failed.'}
    $reportTest = Join-Path $desktop 'TestReport.exe'
    $reportFlags = @('/nologo','/target:exe','/platform:x86','/define:REPORT_TEST','/main:TestReport')
    foreach ($reference in 'System.dll','System.Core.dll','System.Web.Extensions.dll','System.IO.Compression.dll','System.Drawing.dll','System.Windows.Forms.dll') {
        $reportFlags += "/reference:$fx\$reference"
    }
    & $compiler @reportFlags "/out:$reportTest" desktop\ReportRedactor.cs desktop\ReportDiagnostics.cs desktop\ReportPackage.cs desktop\ReportImages.cs desktop\SetupReceipt.cs desktop\SetupFiles.cs desktop\SetupGame.cs desktop\TestReport.cs
    if ($LASTEXITCODE -ne 0) {throw 'Could not compile the bug report tests.'}
    & $reportTest
    if ($LASTEXITCODE -ne 0) {throw 'Bug report tests failed.'}
    $reporterTest = Join-Path $desktop 'TestReporter.exe'
    $reporterFlags = @('/nologo','/target:exe','/platform:x86','/define:REPORTER_TEST','/main:TestReporter')
    foreach ($reference in 'System.dll','System.Core.dll','System.Web.Extensions.dll','System.IO.Compression.dll','System.Drawing.dll','System.Windows.Forms.dll') {
        $reporterFlags += "/reference:$fx\$reference"
    }
    & $compiler @reporterFlags "/out:$reporterTest" desktop\ReporterInstall.cs desktop\ReporterShortcut.cs desktop\ReporterCore.cs desktop\ReportRedactor.cs desktop\ReportDiagnostics.cs desktop\ReportPackage.cs desktop\ReportImages.cs desktop\SetupReceipt.cs desktop\SetupFiles.cs desktop\SetupGame.cs desktop\TestReporter.cs
    if ($LASTEXITCODE -ne 0) {throw 'Could not compile the problem reporter tests.'}
    & $reporterTest (Join-Path $PSScriptRoot 'desktop\Watchkeeper.Reporter.exe') (Join-Path $desktop 'Watchkeeper.exe')
    if ($LASTEXITCODE -ne 0) {throw 'Problem reporter tests failed.'}
    # Sending, against the real relay code and a simulated Discord on 127.0.0.1.
    $submitTest = Join-Path $desktop 'TestSubmit.exe'
    $submitFlags = @('/nologo','/target:exe','/platform:x86','/define:REPORT_RELAY_TEST','/main:TestSubmit')
    foreach ($reference in 'System.dll','System.Core.dll','System.Net.Http.dll','System.Web.Extensions.dll','System.IO.Compression.dll','System.Drawing.dll','System.Windows.Forms.dll') {
        $submitFlags += "/reference:$fx\$reference"
    }
    & $compiler @submitFlags "/out:$submitTest" desktop\ReportSubmit.cs desktop\ReporterCore.cs desktop\ReportRedactor.cs desktop\ReportDiagnostics.cs desktop\ReportPackage.cs desktop\ReportImages.cs desktop\SetupReceipt.cs desktop\SetupFiles.cs desktop\SetupGame.cs desktop\TestSubmit.cs
    if ($LASTEXITCODE -ne 0) {throw 'Could not compile the report sending tests.'}
    $submitOut = Join-Path ([IO.Path]::GetTempPath()) ('watchkeeper-submit-' + [guid]::NewGuid().ToString('N'))
    & $submitTest (Join-Path $PSScriptRoot 'relay') $submitOut
    $submitFailed = $LASTEXITCODE -ne 0
    Remove-Item -LiteralPath $submitOut -Recurse -Force -ErrorAction SilentlyContinue
    if ($submitFailed) {throw 'Report sending tests failed.'}
    $desktopTests = @('TestLaunch','TestInstall')
    if (!$LocalTestOnly) {$desktopTests += 'TestSwap'}
    foreach ($test in $desktopTests) {
        $program = Join-Path $desktop "$test.exe"
        & $compiler @flags "/out:$program" "/main:$test" "desktop\$test.cs" desktop\BuildInfo.g.cs desktop\ReleaseFeed.cs desktop\UpdateInstall.cs desktop\UpdateSwap.cs desktop\GameLauncher.cs
        if ($LASTEXITCODE -ne 0) {throw "Could not compile $test."}
        & $program $temporary $version
        if ($LASTEXITCODE -ne 0) {throw "Desktop test $test failed."}
    }
    if (!$LocalTestOnly) {
        # Verify that the production helper starts with no WebView2 DLLs.
        $isolated = Join-Path $desktop 'isolated'
        Initialize-ReleaseDirectory $isolated
        $helper = Join-Path $isolated 'Watchkeeper.Update.exe'
        Copy-Item -LiteralPath (Join-Path $desktop 'Watchkeeper.exe') -Destination $helper
        $process = Start-Process -WindowStyle Hidden -FilePath $helper -WorkingDirectory $isolated -PassThru
        if (!$process.WaitForExit(15000) -or $process.ExitCode -ne 0) {throw 'Standalone update helper failed.'}

        # Run two console hosts in a separate folder. Only this test copy of
        # the archive has its GUI replaced with a readiness signal.
        $trial = Join-Path $desktop 'handoff trial'
        $next = Join-Path $desktop 'next'
        $stage = Join-Path $trial ('.watchkeeper-update-' + [guid]::NewGuid().ToString('N'))
        foreach ($dir in $trial,$stage,$next) {Initialize-ReleaseDirectory $dir}
        $previous = Join-Path $trial 'BuildInfo.cs'
        $info = [IO.File]::ReadAllText((Join-Path $PSScriptRoot 'desktop/BuildInfo.g.cs'))
        [IO.File]::WriteAllText($previous,$info.Replace($version,'0.0.0-0'))
        foreach ($dir in $trial,$next) {
            $metadata = if ($dir -eq $trial) {$previous} else {'desktop\BuildInfo.g.cs'}
            & $compiler @flags "/out:$dir\Watchkeeper.exe" /main:TestHandoff desktop\TestInstall.cs $metadata desktop\ReleaseFeed.cs desktop\UpdateInstall.cs desktop\UpdateSwap.cs
            if ($LASTEXITCODE -ne 0) {throw 'Failed to compile the handoff test.'}
        }
        $fixture = Join-Path $stage 'release.zip'
        Copy-Item -LiteralPath $temporary -Destination $fixture
        $archive = [IO.Compression.ZipFile]::Open($fixture,[IO.Compression.ZipArchiveMode]::Update)
        try {
            $archive.GetEntry('Watchkeeper/Watchkeeper.exe').Delete()
            [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive,"$next\Watchkeeper.exe",'Watchkeeper/Watchkeeper.exe')
        } finally {$archive.Dispose()}
        $hash = (Get-FileHash -LiteralPath $fixture).Hash
        & "$trial\Watchkeeper.exe" $fixture $hash $version
        if ($LASTEXITCODE -ne 0) {throw 'The update handoff failed.'}
        $deadline = [datetime]::UtcNow.AddSeconds(40)
        while (!(Test-Path -LiteralPath "$stage\finished") -and [datetime]::UtcNow -lt $deadline) {Start-Sleep -Milliseconds 200}
        if (!(Test-Path -LiteralPath "$stage\finished") -or
            [IO.File]::ReadAllText("$trial\activated.txt") -cne $version -or
            (Get-FileHash -LiteralPath "$trial\Watchkeeper.exe").Hash -ne (Get-FileHash -LiteralPath "$next\Watchkeeper.exe").Hash) {
            throw 'The replacement process did not confirm the new version.'
        }
        Write-Host 'Standalone helper, process handoff, installation and startup signal passed.'
    }
    Copy-Item -LiteralPath $setupExe -Destination $setup -Force
    Copy-Item -LiteralPath $temporary -Destination $windows -Force
    Copy-Item -LiteralPath $source.Archive -Destination $sources -Force
    if ((Get-FileHash -LiteralPath $setup).Hash -ne (Get-FileHash -LiteralPath $setupExe).Hash -or
        (Get-FileHash -LiteralPath $sources).Hash -ne $source.SHA256 -or
        (Get-FileHash -LiteralPath $windows).Hash -ne (Get-FileHash -LiteralPath $temporary).Hash) {throw 'Release copy verification failed.'}
    $lines = foreach ($path in $setup,$windows,$sources) {
        (Get-FileHash -LiteralPath $path).Hash.ToLowerInvariant() + '  ' + [IO.Path]::GetFileName($path)
    }
    [IO.File]::WriteAllText($sums,($lines -join [char]10) + [char]10,[Text.Encoding]::ASCII)
    Write-Host "Verified $out"
} finally {Pop-Location}
