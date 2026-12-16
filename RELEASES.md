# Publishing a Watchkeeper update

Use one public GitHub repository for every build. Each Windows app remembers the repository it came from. The same link works for every Discord announcement, including beta releases.

    https://github.com/<owner>/<repo>/releases

Replace both placeholders with the real GitHub names. A public release is visible to everyone, even if the link only goes to two testers. The `/latest` shortcut skips prereleases.

## Set up GitHub for the first time

1. [Create a GitHub account](https://github.com/signup), verify your email and sign in to [GitHub Desktop](https://desktop.github.com/). Choose a username you are comfortable sharing publicly. If you want your email to stay private, use the GitHub no-reply address for commits before making the first commit.
2. In GitHub Desktop choose **File → New repository**. Name it **Watchkeeper** and choose an empty location outside the game and your development folder. Leave the README, license and ignore file options blank. Click **Create repository**. This creates a local folder.
3. Extract the reviewed source ZIP. Copy just the contents of `Watchkeeper-Source` into that new repository folder. Include `.github`, `.gitattributes` and `.gitignore`. Make sure `package.json` and `README.md` are at the top level. Keep the backup, app installation, test output and game files out of this folder.
4. Review the changed files in GitHub Desktop. Enter a summary such as "Prepare first Watchkeeper beta" and click **Commit to main**. When ready to share the source with everyone, choose **Publish repository**, clear **Keep this code private**, confirm the account and name and publish. This makes the source public. The Windows release is a separate step.
5. Open the project on GitHub and copy its address. You can paste that address into **Check for updates** on your own development copy. Select **Check and save**. An empty release list is normal at this point. Testers downloading a build from the workflow below will already have the correct address.

## Make a draft

1. Put the reviewed source at the root of the public repository, including `.github/workflows/release.yml`. Keep local settings, generated binaries, game files, profiles and saves out of Git. Enable GitHub Actions.
2. For the first beta keep `0.1.0-beta.1`. For subsequent builds choose a higher version. For example, `npm.cmd version 0.1.0-beta.2 --no-git-tag-version --ignore-scripts` updates both package files. Use a fresh version for every published build.
3. Update `release-notes.md` with the changes and any special installation steps. Include the tested game and loader versions when known. Commit the reviewed changes on the default branch.
4. On GitHub open **Actions**, choose **Draft Windows release**, click **Run workflow**, select the default branch and run it. Only the public repository's default branch is eligible. No personal token is required.
5. Open **Releases** and inspect the draft after the run succeeds. The job targets the exact commit it tested, reads its version, creates a draft for `v<version>` and checks the prerelease box for beta versions. Pushing commits alone does not publish updates.

The Windows job restores the locked packages, checks the WebView2 SDK, runs `npm.cmd test`, builds the app, verifies the embedded update address and version, then checks both ZIPs. It attaches only `Watchkeeper-Windows-<version>.zip`, `Watchkeeper-Source-<version>.zip` and `SHA256SUMS.txt`. If the job fails, inspect the log and any partial draft. Never publish a partial draft or replace a published tag.

## Review before clicking Publish

- Check that the tag, commit, prerelease setting and notes match the intended update. Review both archives for personal data. Verify both ZIPs against `SHA256SUMS.txt` with `Get-FileHash -Algorithm SHA256 -Path .\Watchkeeper-*.zip`.
- Keep the GPL text, credits, decoder license, Microsoft SDK license and applicable notices with the application. Review the redistribution terms for the specific SDK files. The WebView2 Runtime and UE4SS are installed separately.
- **Verify and provide the decoder source before publishing a binary.** The generated source ZIP includes the Watchkeeper build scripts, but excludes the downloaded decoder. [THIRD_PARTY.md](THIRD_PARTY.md) identifies the embedded WebAssembly digest and a candidate upstream revision. Confirm the corresponding source for that exact `ooz-wasm` payload, including any patches and build instructions. Attach a reviewed source archive with those files, licenses and build information to the draft alongside the matching Watchkeeper source. Identify it in the release description. Keep all corresponding source available for each download. If the match is unresolved, leave the release in draft.
- Test the extracted Windows ZIP on a clean Windows account with the WebView2 Runtime. Run `Watchkeeper.exe`, confirm **Check for updates** shows the intended repository and installed version, then check save reading, a saved layout and the optional live bridge. A draft is invisible to player update checks. Verify that replacing the previous build with the game and app closed preserves saved layouts.
- Click **Publish release** when the review is complete. Open the releases link while signed out and verify the Windows asset is accessible. From an older build, use **Check for updates** to confirm the new version and Windows download appear. Share the same releases link on Discord.

Checks are manual and include published betas. A release needs a valid version tag and an uploaded `Watchkeeper-Windows-<version>.zip` with that exact name. Players download the Windows ZIP and replace files with the game and viewer closed. Watchkeeper never runs the download.

## Build a local candidate

Use PowerShell on Windows with Node 24, npm, NuGet CLI and the desktop build prerequisites in [README.md](README.md). The SDK folder must contain the original signed package and its extracted files. The following commands run from the repository root. Substitute the real `owner/repo` and use `-BuildTools` if your Visual Studio 2022 installation differs from the default Build Tools location.

```powershell
npm.cmd ci --ignore-scripts --no-audit --no-fund
$root = Join-Path $env:TEMP 'watchkeeper-sdk'
nuget.exe install Microsoft.Web.WebView2 -Version 1.0.2903.40 -OutputDirectory $root -PackageSaveMode nupkg -Source 'https://api.nuget.org/v3/index.json' -NonInteractive -DirectDownload
$sdk = Join-Path $root 'Microsoft.Web.WebView2.1.0.2903.40'
.\prepare-release.ps1 -Repository owner/repo -WebView2Sdk $sdk
```

Candidates go to `dist\release`. The script checks the NuGet signature, package identity, SDK files and notices. For private testing only, a machine with Visual Studio's development DLLs can use `.\prepare-release.ps1 -Repository owner/repo -LocalTestOnly` after restoring dependencies. Those files go to `dist\local-test`. Never distribute that build.
