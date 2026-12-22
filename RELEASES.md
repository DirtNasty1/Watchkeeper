# Building Watchkeeper for Nexus Mods

The Nexus edition uses manual updates and local reports. It shares its installation location and profile with the GitHub edition. Keep this build separate from the standard GitHub release. A player installs only the extracted Setup executable.

## Build a local candidate

Use PowerShell on Windows with Node 24, npm, the NuGet CLI and the [desktop build prerequisites](README.md#build-the-windows-desktop-app). These developer commands download dependencies. The installed app uses local game data.

Run the commands from the source directory. The SDK folder needs the signed package and extracted files. Use `-BuildTools` if Visual Studio 2022 Build Tools is installed elsewhere.

```powershell
npm.cmd ci --ignore-scripts --no-audit --no-fund
$root = Join-Path $env:TEMP 'watchkeeper-sdk'
nuget.exe install Microsoft.Web.WebView2 -Version 1.0.2903.40 -OutputDirectory $root -PackageSaveMode nupkg -Source 'https://api.nuget.org/v3/index.json' -NonInteractive -DirectDownload
$sdk = Join-Path $root 'Microsoft.Web.WebView2.1.0.2903.40'
.\prepare-release.ps1 -Repository DirtNasty1/Watchkeeper -WebView2Sdk $sdk
```

The repository argument validates the project attribution. The Nexus build embeds no update repository or report relay. Keep the Nexus defaults.

The build fetches [UE4SS v4.0.0](https://github.com/UE4SS-RE/RE-UE4SS/releases/tag/v4.0.0). To use the original local archive instead, add `-UE4SSZip 'C:\SDKs\UE4SS_v4.0.0.zip'`. Both paths check the same SHA-256 digest. Use `-NuGetConfig` to select a configuration for SDK signature verification.

## Verify the package

1. Review the tests and build output in `dist\release`. Do not distribute outputs from `-LocalTestOnly`.
2. Confirm Setup passes `--verify`, the packaged source matches this edition, and the original loader and license remain inside Setup. Retain the Microsoft notices, GPL text and [dependency credits](THIRD_PARTY.md).
3. Include the matching Watchkeeper source archive and `ooz-wasm-2.0.0-source.zip` with its license and rebuild instructions. Compare the decoder hash against [THIRD_PARTY.md](THIRD_PARTY.md). The decoder verification workflow in the source tree documents the rebuild.
4. Extract the finished archive in an isolated Windows test environment. Check save tracking, Steam launch, optional live tracking, single-monitor mode, layout persistence, local report preview and ZIP export. Confirm **About** shows the right version and that the app never checks for updates or sends reports.
5. Test a manual update and uninstall with the game closed. Confirm the user profile and saves remain. Check the archive for personal data, local logs, saves and private test captures before sharing.
