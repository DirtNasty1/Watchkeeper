param([string]$OutputDirectory, [string]$WebView2Sdk, [string]$BuildTools, [string]$Repository, [string]$RelayUrl, [switch]$RelayTest)
$ErrorActionPreference='Stop'
$work = Split-Path -Parent $PSScriptRoot
$version = (Get-Content -LiteralPath (Join-Path $work 'package.json') -Raw | ConvertFrom-Json).version
if(!$Repository){$Repository=$env:WATCHKEEPER_REPOSITORY}
if(!$Repository){$Repository=''}
& node -e "const r=require(process.argv[1]);if(!r.valid(process.argv[2]) || r.repository(process.argv[3]||'')!==(process.argv[3]||''))process.exit(1)" "$work\release.js" "$version" "$Repository"
if($LASTEXITCODE){throw 'Expected a release version and GitHub owner/repository.'}
# Report relay: empty (no Send button) or the watchkeeper-reports Worker. The
# same rule is in ReportSubmit.Production. -RelayTest builds may also be
# pointed at a relay on 127.0.0.1 through WATCHKEEPER_RELAY_URL; release
# builds never use it.
if(!$RelayUrl){$RelayUrl=''}
if($RelayUrl -and $RelayUrl -cnotmatch '\Ahttps://watchkeeper-reports\.watchkeeper-app\.workers\.dev/v1/reports\z'){throw 'RelayUrl must be https://watchkeeper-reports.watchkeeper-app.workers.dev/v1/reports.'}
$relayDefine=@(); if($RelayTest){$relayDefine=@('/define:REPORT_RELAY_TEST')}
$coreVersion=($version -split '[-+]')[0]
$output = Join-Path $work 'dist\Watchkeeper'
if($OutputDirectory){$output=[IO.Path]::GetFullPath($OutputDirectory)}
if(!$BuildTools){$BuildTools = Join-Path ([Environment]::GetFolderPath('ProgramFilesX86')) 'Microsoft Visual Studio\2022\BuildTools'}
$vs = Join-Path $BuildTools 'Common7\IDE\PrivateAssemblies'
$fx = Join-Path $env:WINDIR 'Microsoft.NET\Framework\v4.0.30319'
$compiler = Join-Path $BuildTools 'MSBuild\Current\Bin\Roslyn\csc.exe'
if(!(Test-Path -LiteralPath $compiler -PathType Leaf)){throw 'Set -BuildTools to a Visual Studio 2022 installation with Roslyn.'}
if(!(Test-Path -LiteralPath "$PSScriptRoot\parser\voyage.js" -PathType Leaf)){throw 'Run npm run build from the project root first.'}
$utf8 = [Text.UTF8Encoding]::new($false)
# Bundle the player-facing list, without the download links or install guide.
$releaseText=[IO.File]::ReadAllText((Join-Path $work 'release-notes.md'))
$patchNotes=[regex]::Match($releaseText,'(?ms)^## Patch notes[ \t]*\r?\n(.*?)(?=^## |\z)').Groups[1].Value.Trim()
if (!$patchNotes -or $patchNotes.Length -gt 4000) {throw 'Include a short ## Patch notes section in release-notes.md.'}
$buildInfo=@"
using System.Reflection;
[assembly: AssemblyTitle("Watchkeeper")]
[assembly: AssemblyProduct("Watchkeeper")]
[assembly: AssemblyFileVersion("$coreVersion.0")]
[assembly: AssemblyInformationalVersion("$version")]
internal static class BuildInfo {
    internal const string Version = "$version";
    internal const string Repository = "$Repository";
    internal const string RelayUrl = "$RelayUrl";
    internal const string PatchNotes = @"$($patchNotes.Replace('"','""'))";
}
"@
[IO.File]::WriteAllText("$PSScriptRoot\BuildInfo.g.cs",$buildInfo,$utf8)
New-Item -Path $output -ItemType Directory -Force | Out-Null
foreach($name in 'WebView2Loader.dll','Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.Wpf.dll'){
    if($WebView2Sdk){
        $relative=if($name -eq 'WebView2Loader.dll'){'runtimes\win-x86\native'}else{'lib\net462'}
        $src=Join-Path (Join-Path $WebView2Sdk $relative) $name
    }else{
        # Local development fallback for machines with Visual Studio.
        $src=Join-Path $vs $name
    }
    if(!(Test-Path -LiteralPath $src -PathType Leaf)){throw "Missing $name. Set -WebView2Sdk to the extracted Microsoft.Web.WebView2 package."}
    $dest=Join-Path $output $name
    if(!(Test-Path -LiteralPath $dest) -or (Get-FileHash -LiteralPath $src).Hash -ne (Get-FileHash -LiteralPath $dest).Hash){
        Copy-Item -LiteralPath $src -Destination $dest
    }
}
Copy-Item -LiteralPath "$PSScriptRoot\parser\ooz-wasm-LICENSE.txt" -Destination $output
foreach($name in 'LICENSE','THIRD_PARTY.md','README.md'){
    Copy-Item -LiteralPath (Join-Path $work $name) -Destination $output
}
$html = [IO.File]::ReadAllText("$work\index.html").Replace('<script src="app.js">','<script src="voyage.js"></script><script src="app.js">')
[IO.File]::WriteAllText("$PSScriptRoot\index.html",$html,$utf8)
$js = [IO.File]::ReadAllText("$work\app.js").Replace(' See the optional folder for setup.','').Replace('Reopen the launcher','Reopen Watchkeeper')
$js = $js.Replace('<a target="_blank" rel="noopener" href="https://thelastcaretakergame.org/guides/map-locations">Community location reference</a>','Location reference from thelastcaretakergame.org')
[IO.File]::WriteAllText("$PSScriptRoot\app.js",$js,$utf8)
Add-Type -AssemblyName System.Drawing
# Retain the desktop emblem's original 64-unit geometry at every display scale.
# Include the native title-bar, taskbar and desktop pixel sizes at common
# display scales so a second monitor doesn't have to rescale a smaller icon.
$sizes = 16,20,24,28,32,36,40,48,56,60,64,72,80,84,96,112,120,128,144,160,192,256
$source = [Drawing.Bitmap]::new(2048,2048,[Drawing.Imaging.PixelFormat]::Format32bppArgb)
$drawing = [Drawing.Graphics]::FromImage($source)
$pen = [Drawing.Pen]::new([Drawing.Color]::FromArgb(255,82,0),3.5)
try {
    $drawing.SmoothingMode = [Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $drawing.PixelOffsetMode = [Drawing.Drawing2D.PixelOffsetMode]::Half
    $drawing.ScaleTransform($source.Width / 64.0,$source.Height / 64.0)
    $drawing.Clear([Drawing.Color]::FromArgb(9,26,36))
    $drawing.DrawArc($pen,6,6,52,52,161,218)
    $drawing.DrawLines($pen,[Drawing.Point[]]@([Drawing.Point]::new(7,48),[Drawing.Point]::new(17,44),[Drawing.Point]::new(32,49),[Drawing.Point]::new(46,44),[Drawing.Point]::new(57,48)))
    $drawing.FillPolygon([Drawing.Brushes]::Azure,[Drawing.Point[]]@([Drawing.Point]::new(32,11),[Drawing.Point]::new(47,39),[Drawing.Point]::new(32,33),[Drawing.Point]::new(17,39)))
} finally { $pen.Dispose(); $drawing.Dispose() }
$ico = [IO.BinaryWriter]::new([IO.MemoryStream]::new())
try {
    $art = [IO.Directory]::CreateDirectory((Join-Path $work 'dist'))
    $source.Save((Join-Path $art.FullName 'Watchkeeper-Icon.png'),[Drawing.Imaging.ImageFormat]::Png)
    $ico.Write([uint16]0)
    $ico.Write([uint16]1)
    $ico.Write([uint16]$sizes.Count)
    $offset = 6 + 16 * $sizes.Count  # Header and directory, followed by PNG frames
    foreach($size in $sizes){
        $frame = [Drawing.Bitmap]::new($size,$size,[Drawing.Imaging.PixelFormat]::Format32bppArgb)
        $graphics = [Drawing.Graphics]::FromImage($frame)
        $png = [IO.MemoryStream]::new()
        try {
            $graphics.CompositingMode = [Drawing.Drawing2D.CompositingMode]::SourceCopy
            $graphics.InterpolationMode = [Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
            $graphics.PixelOffsetMode = [Drawing.Drawing2D.PixelOffsetMode]::Half
            $graphics.DrawImage($source,0,0,$size,$size)
            $frame.Save($png,[Drawing.Imaging.ImageFormat]::Png)
            $edge = $size % 256  # The ICO directory uses 0 for 256 pixels.
            $ico.Write([byte[]]($edge,$edge,0,0))
            $ico.Write([uint16]1)
            $ico.Write([uint16]32)
            $ico.Write([uint32]$png.Length)
            $ico.Write([uint32]$offset)
            $nextEntry = $ico.BaseStream.Position
            $ico.BaseStream.Position = $offset
            $png.WriteTo($ico.BaseStream)
            $offset = $ico.BaseStream.Position
            $ico.BaseStream.Position = $nextEntry
        } finally { $png.Dispose(); $graphics.Dispose(); $frame.Dispose() }
    }
    [IO.File]::WriteAllBytes("$PSScriptRoot\watchkeeper.ico",$ico.BaseStream.ToArray())
} finally { $ico.Dispose(); $source.Dispose() }
# The standalone problem reporter. It must keep working when Watchkeeper.exe,
# WPF or WebView2 can't load, so it references only these assemblies.
$reporter = Join-Path $PSScriptRoot 'Watchkeeper.Reporter.exe'
$reporterInfo=@"
using System.Reflection;
[assembly: AssemblyTitle("Watchkeeper problem reporter")]
[assembly: AssemblyProduct("Watchkeeper")]
[assembly: AssemblyFileVersion("$coreVersion.0")]
[assembly: AssemblyInformationalVersion("$version")]
internal static class BuildInfo {
    internal const string Version = "$version";
    internal const string Repository = "$Repository";
    internal const string RelayUrl = "$RelayUrl";
}
"@
$reporterArgs=@('/nologo','/target:winexe','/optimize+','/platform:x86',"/win32icon:$PSScriptRoot\watchkeeper.ico","/out:$reporter",'/main:ReporterProgram')+$relayDefine
foreach($file in 'System.dll','System.Core.dll','System.Net.Http.dll','System.Web.Extensions.dll','System.IO.Compression.dll','System.Drawing.dll','System.Windows.Forms.dll'){
    $reporterArgs+="/reference:$fx\$file"
}
$reporterArgs+="/resource:$work\optional\Watchkeeper\Scripts\main.lua,Watchkeeper.Live.lua"
[IO.File]::WriteAllText("$PSScriptRoot\ReporterAssembly.g.cs",$reporterInfo,$utf8)
& $compiler @reporterArgs "$PSScriptRoot\ReporterAssembly.g.cs" "$PSScriptRoot\ReporterWindow.cs" "$PSScriptRoot\ReporterCore.cs" "$PSScriptRoot\ReporterShortcut.cs" `
    "$PSScriptRoot\ReportRedactor.cs" "$PSScriptRoot\ReportDiagnostics.cs" "$PSScriptRoot\ReportPackage.cs" "$PSScriptRoot\ReportImages.cs" "$PSScriptRoot\ReportSubmit.cs" `
    "$PSScriptRoot\SetupReceipt.cs" "$PSScriptRoot\SetupFiles.cs" "$PSScriptRoot\SetupGame.cs"
if ($LASTEXITCODE -ne 0) {throw 'Reporter build failed'}
Remove-Item -LiteralPath "$PSScriptRoot\ReporterAssembly.g.cs"
$reporterHash=(Get-FileHash -LiteralPath $reporter -Algorithm SHA256).Hash
[IO.File]::WriteAllText("$PSScriptRoot\ReporterBuild.g.cs","internal static class ReporterBuild { internal const string Sha256 = ""$reporterHash""; }",$utf8)
$arguments=@('/nologo','/target:winexe','/optimize+','/platform:x86',"/win32icon:$PSScriptRoot\watchkeeper.ico","/out:$output\Watchkeeper.exe")+$relayDefine
foreach($file in 'System.dll','System.Core.dll','System.Net.Http.dll','System.Web.Extensions.dll','System.IO.Compression.dll','System.IO.Compression.FileSystem.dll','System.Drawing.dll','System.Windows.Forms.dll','System.Xaml.dll','WPF\PresentationCore.dll','WPF\PresentationFramework.dll','WPF\WindowsBase.dll'){
    $arguments+="/reference:$fx\$file"
}
foreach($file in 'Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.Wpf.dll'){$arguments+="/reference:$output\$file"}
foreach($file in 'chart.js','mark.svg','ship.svg','ports.js','style.css','helm.js','dashboard.js','cargo.js','cargo.css','deck.js','deck.css','layout-grid.js','layout.js','layout.css','layout-panels.css','release.js','updates.js','updates.css'){$arguments+="/resource:$work\$file,$file"}
foreach($file in 'feedback-model.js','feedback.js','feedback.css','report-model.js','hotkey.js','item-icons.js','item-icons.css','chart-skin.js','dark-helm.css','field.css','field.js','instruments.css','instruments.js','onboard.css','onboard.js'){$arguments+="/resource:$work\$file,$file"}
$arguments+="$PSScriptRoot\DashboardHotkey.cs"
$arguments+="$PSScriptRoot\WindowPlacement.cs"
$arguments+="$PSScriptRoot\CrashLog.cs"
$arguments+=@("/resource:$reporter,Watchkeeper.Reporter.exe","$PSScriptRoot\ReporterInstall.cs","$PSScriptRoot\ReporterShortcut.cs","$PSScriptRoot\ReporterBuild.g.cs")
$arguments+=@("$PSScriptRoot\ReportRedactor.cs","$PSScriptRoot\ReportDiagnostics.cs","$PSScriptRoot\ReportPackage.cs","$PSScriptRoot\ReportImages.cs","$PSScriptRoot\ReportSubmit.cs")
foreach($file in 'app.js','index.html'){$arguments+="/resource:$PSScriptRoot\$file,$file"}
$arguments+="/resource:$PSScriptRoot\parser\voyage.js,voyage.js"
$arguments+="/resource:$work\optional\Watchkeeper\Scripts\main.lua,Watchkeeper.Live.lua"
$arguments+=@("$PSScriptRoot\TrackingUpdate.cs","$PSScriptRoot\SetupReceipt.cs","$PSScriptRoot\SetupFiles.cs","$PSScriptRoot\SetupGame.cs")
& $compiler @arguments "$PSScriptRoot\Watchkeeper.cs" "$PSScriptRoot\GameLauncher.cs" "$PSScriptRoot\WindowTitleBar.cs" "$PSScriptRoot\ReleaseFeed.cs" "$PSScriptRoot\BuildInfo.g.cs" "$PSScriptRoot\UpdateInstall.cs" "$PSScriptRoot\UpdateSwap.cs"
if ($LASTEXITCODE -ne 0) {throw 'Build failed'}
Get-ChildItem -LiteralPath $output | Select-Object Name,Length
