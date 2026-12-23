# Publishing a Watchkeeper update

## Beta 12 preflight

Before packaging for distribution, confirm that the approved integration includes the Beta 11.1 tag `v0.1.0-beta.11.1` at `93fbbe4` and preserves text-only suggestions, bug-report consent and the corresponding relay and privacy changes. Check the resolved package versions, update paths from both Beta 11 and Beta 11.1, and the three Beta 12 patch notes. Repeat the full test suite and independent review on that combined tree.

Test a saved box course across manual and automatic saves of one world. Repeat while away from the ship with only the backpack in range. Check storage after a missing inventory sample and a change of session. Save creation time is supporting evidence only. The live feed does not supply it. Test a different world with the same slot number and confirm no wrong-world courses or combined totals. Use offline fixtures for corrupt save scenarios.

Check Reserves inside Vessel status and as a separate panel in both themes. Change a filter in one view and confirm the other matches. Reopen the app and verify the expansion setting. Compare each built-in reading and attached tank or battery with a fresh save. Move a portable unit from a deck platform to shore and save again. Confirm only that unit drops out. Check explicit zeroes, warnings for missing amounts and a second world. With a fresh, matched live scan, verify attached modules replace saved extras. Built-ins use saved values to avoid double counting. Check fallback on disconnect and exclude zero-position build previews from storage totals. Keep live alerts independent.

Personal pins use persistent IDs in the local logbook. On first load the app moves legacy notes, marks and the selected pin course to their new keys together. Verify an upgrade with a saved pin as the destination. Give a second pin the same name, check both by grid and delete the inactive pin. Reopen in the other theme and confirm the remaining note and course.

Verify the approved Watchkeeper Discord invite in Setup and both dashboard themes. Check that no link opens during installation or startup. Recheck growth progress and remaining time against an in-game paused reading. Treat saved estimates as snapshots. Check that completed pods drop all progress and processing details. Keep the Nexus package on its own distribution branch.

Copy the exact tested release link from [Watchkeeper releases](https://github.com/DirtNasty1/Watchkeeper/releases) for Discord. A public release is visible to everyone, even if the link only goes to two testers. The `/latest` shortcut skips prereleases. A draft stays hidden from players.

## Set up GitHub for the first time

1. [Create a GitHub account](https://github.com/signup), verify your email and sign in to [GitHub Desktop](https://desktop.github.com/). Choose a username you are comfortable sharing publicly. If you want your email to stay private, use the GitHub no-reply address for commits before making the first commit.
2. In GitHub Desktop choose **File → New repository**. Name it **Watchkeeper** and choose an empty location outside the game and your development folder. Leave the README, license and ignore file options blank. Click **Create repository**. This creates a local folder.
3. Extract the reviewed source ZIP. Copy just the contents of `Watchkeeper-Source` into that new repository folder. Include `.github`, `.gitattributes` and `.gitignore`. Make sure `package.json` and `README.md` are at the top level. Keep the backup, app installation, test output and game files out of this folder.
4. Review the changed files in GitHub Desktop. Enter a summary such as "Prepare first Watchkeeper beta" and click **Commit to main**. When ready to share the source with everyone, choose **Publish repository**, clear **Keep this code private**, confirm the account and name and publish. This makes the source public. The Windows release is a separate step.
5. Open the project on GitHub and copy its address. You can paste that address into **Check for updates** on your own development copy. Select **Check and save**. An empty release list is normal at this point. Testers downloading a build from the workflow below will already have the correct address.

## Receive player feedback

### Beta 11.1 rollout

1. Run the offline relay and Windows submission tests. Check both text-only suggestions and ZIP reports from earlier clients.
2. **A plain deploy disables all reporting.** Once approved, deploy the relay first from `relay/` with `npx wrangler deploy --var RELAY_ENABLED:true`. Use the existing URL and storage. Pass no other overrides. Verify that reporting is enabled and retention is 90 days in the deployment output. See the [relay guide](relay/README.md).
3. Before publishing the app, confirm that the deployed relay accepts text suggestions and legacy ZIPs. Get approval before sending any real test messages. Keep both formats enabled if the app is rolled back. An older relay rejects text suggestions, and the app never substitutes a diagnostic ZIP.

### Public reports and notifications

Players can submit public reports to [Watchkeeper Issues](https://github.com/DirtNasty1/Watchkeeper/issues). Titles begin with `[Bug]` or `[Suggestion]`. On the repository page choose **Watch → Custom → Issues**, then apply the selection. In [notification settings](https://github.com/settings/notifications), enable email for watched repositories if you want email alerts. That delivery preference applies to other watched repositories too. Reports copied to Discord only arrive if the player sends the copy there.

## Make a draft

1. Review the source at the root of the public repository, including both workflows under `.github/workflows`. Keep local settings, generated binaries, game files, profiles and saves out of Git.
2. Choose a version higher than every published build. For example, after `0.1.0-beta.8`, run `npm.cmd version 0.1.0-beta.9 --no-git-tag-version --ignore-scripts` to update both package files. Never reuse a published version.
3. Update the version, tag link and Setup filename in the player guides and Discord post. Start `release-notes.md` with `## Patch notes` and a short list of changes for players. Use `## Updating` to end the in-app patch notes and begin the instructions. Include the Setup and ZIP filenames and first-time installation steps. Explain any special steps for UE4SS or automatic launch and include the tested game and loader versions when known. Commit and push the reviewed changes to the default branch.
4. On GitHub open **Actions**, choose **Draft Windows release**, click **Run workflow**, select the default branch and run it. Only the public repository's default branch is eligible. No personal token is required.
5. Open **Releases** and inspect the draft after the run succeeds. The job targets the exact commit it tested, reads its version, creates a draft for `v<version>` and checks the prerelease box for beta versions. Pushing commits alone does not publish updates.

The Linux job builds `ooz-wasm` at `ebed82851988add824e092dc4db320c8fa39aaca` with Emscripten 3.1.48. It requires a byte-for-byte match with the WebAssembly in the locked npm package. The Windows job checks the WebView2 SDK and the upstream UE4SS 4.0.0 archive, runs the tests, builds the app and installer, verifies the embedded repository and version, and checks the decoder archive against the Linux job's digest. The draft contains five files.

- `Watchkeeper-Setup-<version>.exe` for players installing Watchkeeper or changing game options
- `Watchkeeper-Windows-<version>.zip` for the built-in updater
- `Watchkeeper-Source-<version>.zip` with the app, installer, mods and build scripts
- `ooz-wasm-2.0.0-source.zip` with the unmodified decoder source, license, verification workflow and rebuild instructions
- `SHA256SUMS.txt` listing the Setup EXE and all three ZIPs

If the job fails, inspect its logs and any partial draft. Stop on a mismatch. Never publish a partial draft, skip the decoder check or replace a published tag. The standalone **Verify decoder source** workflow also offers a temporary Git history backup for developers. That backup is separate from the five release files.

## Review before clicking Publish

- Confirm the tag, commit, prerelease setting and release notes. Download all five files into a fresh folder. Review the packages for personal data. Compare `Get-FileHash -Algorithm SHA256 -Path .\*.exe,.\*.zip` with all four entries in `SHA256SUMS.txt` and with GitHub's digests.
- Keep the GPL text, credits, decoder license, Microsoft SDK license and applicable notices with the app. Review the redistribution terms for the specific SDK files. Setup embeds the original UE4SS archive with its MIT license. Confirm that only Setup carries the loader and that `--verify` passes. Players who need the WebView2 Runtime obtain it separately.
- Verify the decoder ZIP contains `REBUILD.md` and its module hash matches [THIRD_PARTY.md](THIRD_PARTY.md). Keep both source archives with every release.
- On a clean Windows account, run the draft's Setup EXE. Verify the default installation needs no game mods, no folder selection and no manual copying. Check Start, the desktop shortcut option, **Launch Watchkeeper**, save reading and the installed version in **Check for updates**. A draft is invisible to other players' update checks.
- Open Watchkeeper manually with the game closed and no mods installed. Check that **Launch Game** appears at the top right, starts The Last Caretaker through Steam and disappears while the game runs. Quit the game and confirm Watchkeeper stays open and the button returns. If Steam fails to start the game, check that you can retry after 45 seconds.
- Run Setup again to test changing options. On a test PC with a compatible game, verify Steam detection, an existing loader, opting in to the bundled loader on a fresh installation, declining the loader, live readings and automatic launch. On an account without saves, start a new game and check live position before saving, then confirm detection of the first save. Check uninstall from Windows **Installed apps** and verify that saves, preferences and the shared loader remain. Reinstall and check the saved layout and pins.

- Test a small box, a loose box and a stack on deck alongside a box on the dock. Compare **Aboard** and **Storage** > **Ship** with **All boxes**. Check that the shore box stays off the ship and the totals count each box once. Move a loose box ashore and confirm the count changes with live tracking, then save and repeat the check with live tracking disabled.
- With a tester who has the Surface Runner, run the current Setup with **Live tracking** checked. In **Auto**, walk past the 8×8, get in, accelerate, turn, reverse, stop and get out. Check the marker switches only when driving, turns with the truck even in reverse, shows speed in km/h and returns to the player on exit. Compare with the game and check the boat still shows knots. On an older live mod, test **8×8** manually and switch back to **Auto**.

## Publish and test before sharing

1. After reviewing the draft, click **Publish release**. Open the tag page signed out. Confirm **Assets** includes the Setup EXE and the listed checksums match the reviewed files.
2. On a second PC, download the public Setup EXE and follow the Discord post below as a player would. Test save tracking first, then live tracking and automatic launch separately. Correct any differences in the instructions before sharing.
3. If an older release is available, verify **Check for updates** offers the new release. Beta 4 shows **Update available** at the bottom of the window. On Beta 5 or later, confirm the patch notes open automatically once for the new version. Choose **Later** and check that **Update available** stays visible without a download. Close the game, reopen Watchkeeper from Start if needed, then choose **Update available** and **Download & Install Update**. Confirm and check that the app restarts at the new version with layouts and pins intact.
4. On a test account with **Live tracking** enabled through Beta 5 Setup, update directly to the new build. Repeat with Beta 6. After restart, compare the installed `ue4ss/Mods/Watchkeeper/Scripts/main.lua` with `optional/Watchkeeper/Scripts/main.lua` from the Windows ZIP. Check that the recorded script hash matches, then load a world and confirm **Connected**. Check that UE4SS, automatic launch and other mods are unchanged.
5. Repeat with save-only tracking, disabled tracking, an edited script and a manually installed mod. Verify the updater leaves each configuration untouched. Test a locked script, release the lock and retry. Confirm that uninstall still recognizes a successfully updated script.
6. Once the public installer passes, confirm the tag link and filename below match the tested version. Post the guide in Watchkeeper's **#downloads** and pin it. For future releases, update that pin after testing. Keep the channel topic current.

Starting with Beta 5, the official Windows app checks public GitHub releases at startup and every 30 minutes while it runs. Manual checks use the same release list, including published betas. Custom builds and the Node.js viewer check manually only. Downloads and installation require confirmation.

On a fresh profile, open the candidate before publication or offline. Confirm **What's new in Watchkeeper** shows the bundled patch notes. Dismiss it, reopen the app, and verify the notes only appear again when you click **Check for updates**. If the player reviewed this version's update offer before upgrading, the app skips the first-launch prompt.

In-app installation requires a Windows build configured for `DirtNasty1/Watchkeeper`, a newer version tag, an uploaded `Watchkeeper-Windows-<version>.zip` with that exact name and a SHA-256 digest from GitHub. The maximum ZIP size for installation is 32 MiB.

Starting with Beta 7, the newly installed app carries its own copy of the live tracking script. On restart after a successful update, the app can refresh an existing, enabled, unmodified copy installed by Setup. This also works when updating from Beta 5 or 6. The updater leaves UE4SS, automatic launch and other mods unchanged. Use the current Setup EXE for first-time installation, repairs, changes to game options and upgrades from `0.1.0-beta.1`.

## Discord install guide after publication and testing

```text
**Install Watchkeeper for The Last Caretaker (Windows)**

1. [Download Watchkeeper Setup for Windows](https://github.com/DirtNasty1/Watchkeeper/releases/download/v0.1.0-beta.10/Watchkeeper-Setup-0.1.0-beta.10.exe).
2. Close the game and Watchkeeper. Run the downloaded file and click **Install**. The default setup tracks your saves without mods.
3. Click **Launch Watchkeeper**, then **Launch Game**. Start or load a world. Watchkeeper detects your first save or autosave.

**Want live tracking or automatic launch?**
Back up your saves. In Setup, choose **Live tracking**, **Open Watchkeeper with the game**, or both. You can run Setup again later.

Setup looks for your game in Steam and keeps a compatible UE4SS installation. If prompted, select **Install UE4SS 4.0.0 with Watchkeeper**. It’s included. **Continue without UE4SS** turns both options off and keeps save tracking.

Click **Install** or **Apply changes**. Load your world and click the status in the top right of Watchkeeper. **Connected** under **Live tracking** confirms the link.

**Updating from Beta 5 or 6?** Close the game and reopen Watchkeeper if needed. Click **Update available** or **Check for updates**, choose **Download & Install Update** and confirm. Keep the game closed until Watchkeeper restarts.

**Live tracking now updates with the app.** You can skip Setup for routine updates if Setup installed your mod and it’s still present, enabled and unmodified. Save-only installs stay save-only. The updater leaves UE4SS, automatic launch and custom mods unchanged.

**Uninstall**  Close the game and Watchkeeper. Find Watchkeeper in Windows **Installed apps** and choose **Uninstall**. Your saves, settings and the shared UE4SS loader stay on your PC.

Need help? Ask in #general. If Setup asks for WebView2, click **Get WebView2** for the Microsoft runtime.
```

## Build a local candidate

Use PowerShell on Windows with Node 24, npm, NuGet CLI and the desktop build prerequisites in [README.md](README.md). The SDK folder must contain the original signed package and its extracted files. The following commands run from the repository root. Substitute the real `owner/repo` and use `-BuildTools` if your Visual Studio 2022 installation differs from the default Build Tools location.

```powershell
npm.cmd ci --ignore-scripts --no-audit --no-fund
$root = Join-Path $env:TEMP 'watchkeeper-sdk'
nuget.exe install Microsoft.Web.WebView2 -Version 1.0.2903.40 -OutputDirectory $root -PackageSaveMode nupkg -Source 'https://api.nuget.org/v3/index.json' -NonInteractive -DirectDownload
$sdk = Join-Path $root 'Microsoft.Web.WebView2.1.0.2903.40'
.\prepare-release.ps1 -Repository owner/repo -WebView2Sdk $sdk
```

The build downloads [UE4SS v4.0.0](https://github.com/UE4SS-RE/RE-UE4SS/releases/tag/v4.0.0) at build time. To reuse a local original archive, add `-UE4SSZip 'C:\SDKs\UE4SS_v4.0.0.zip'`. Both paths require the same SHA-256 digest. For an isolated build, `-NuGetConfig` points at a NuGet configuration file for signature verification.

Local candidates go to `dist\release`. The script checks the NuGet signature, package identity, SDK files and notices. Use the hosted workflow for distribution so the decoder is rebuilt and its checked source ZIP and checksum are included. For private testing only, a machine with Visual Studio's development DLLs can use `.\prepare-release.ps1 -Repository owner/repo -LocalTestOnly` after restoring dependencies. Those files go to `dist\local-test`. Never distribute that build.
