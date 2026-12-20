## Patch notes

- **Report a problem from inside Watchkeeper.** Open **Feedback**, describe the problem, choose how much diagnostic information to include (Basic, Standard or Extended) and preview everything before anything leaves your PC. You can save the report as a ZIP, or tick the consent box and choose **Send report** to deliver it to the developers. Nothing is sent automatically, and Watchkeeper makes no report-related network requests until you choose Send report.
- **Screenshots (optional).** Capture the Watchkeeper window or attach images of your own, up to three per report. Screenshots are re-encoded to remove hidden information such as location data, and are shown in the preview exactly as they will be sent. Personal details visible *inside* a screenshot are not removed, so check what they show.
- **Problem reporter for when Watchkeeper won't open.** Setup adds **Watchkeeper problem report** to the Start menu. It works even if Watchkeeper itself does not start, and can include the crash and startup logs from earlier Beta 9 crash reports.
- **Privacy filtering.** Your Windows user name, computer name, profile folders, Steam ID, Steam account and display names, e-mail addresses and network addresses are removed from report text automatically. To know your Steam names, Watchkeeper reads Steam's list of accounts on this PC locally, only for this filtering; the names are never included, saved or sent. Other players' names, for example in a multiplayer game's logs, may not be removed, so check the preview.
- **Where reports go.** Reports pass through Watchkeeper's relay on Cloudflare, which keeps only a scrambled form of your IP address for two days to limit abuse. They are posted to a private channel on the Watchkeeper Discord server that only the developers can read, and are deleted after 90 days. For unresolved problems the developers may keep the written summary, without the files or screenshots. To have a report removed sooner, ask with its report ID.
- Includes all Beta 9 fixes.

## Known limitation: uninstalling an older version

Uninstallers from Beta 9 and earlier do not know about the new problem reporter. If you remove Watchkeeper with one of them after installing Beta 10, `Watchkeeper.Reporter.exe` and its **Watchkeeper problem report** Start menu shortcut are left behind.

- To avoid this, update to Beta 10 (or run the Beta 10 Setup) before uninstalling. The Beta 10 uninstaller removes the reporter and its shortcut.
- If they were already left behind, open the reporter once: it offers to remove its Start menu shortcut. Then delete `%LOCALAPPDATA%\Programs\Watchkeeper`.

## Updating

If Watchkeeper closes as soon as it opens (Beta 7 and 8), rename `window.json` in `%LOCALAPPDATA%\Watchkeeper` (for example to `window.json.bak`), then open Watchkeeper and update. Running the new Setup also works.

1. Close The Last Caretaker. If Watchkeeper closes too, reopen it from the Start menu.
2. Click **Check for updates** or **Update available** at the bottom of the window. Choose **Download & Install Update** and confirm.
3. Keep the game closed until Watchkeeper restarts. Open **Check for updates** again and look for **0.1.0-beta.10** as the installed version.
4. If you use live tracking, load a world and click the top-right status button. Look for **Connected** under **Live tracking**.

Your layouts, pins and settings carry over. After the update, Watchkeeper places the problem reporter beside itself and adds its Start menu shortcut when it first starts. If the game reopened or a program locked the tracking script, close it and retry when prompted.

Use **Setup** to enable live tracking, install UE4SS, change automatic launch or repair an installation. You can also use Setup if the install button is missing. Close both the game and Watchkeeper before running Setup.

You can also report problems in the Watchkeeper Discord or on [GitHub Issues](https://github.com/DirtNasty1/Watchkeeper/issues).

## Installing for the first time

Download **`Watchkeeper-Setup-0.1.0-beta.10.exe`** under Assets. Close the game and run Setup. This beta is unsigned, so Windows may display an unknown publisher warning. Save tracking works with the default settings. For live readings, select **Live tracking** and allow Setup to install the bundled UE4SS 4.0.0 if needed. **Open Watchkeeper with the game** is optional.

## Other files

- `Watchkeeper-Windows-0.1.0-beta.10.zip` is the package the in-app updater downloads.
- `Watchkeeper-Source-0.1.0-beta.10.zip` contains the Watchkeeper source and build scripts.
- `ooz-wasm-2.0.0-source.zip` contains the matching decoder source and rebuild instructions.
- `SHA256SUMS.txt` lists the checksums for Setup and the three archives.
