## Patch notes

- Track growth, pod warnings, deliveries and committee seats in the Humans tab or dashboard panel.
- Check fuel and charge in Vessel status or a separate Reserves panel. Live tracking updates supported tanks and batteries aboard.
- Reuse pin names and pick by grid. Find new boxes faster and see corrected storage totals and quest titles.

## Community

Join the Watchkeeper Discord from the app or Setup.

## Report privacy

**Suggestions.** In Feedback, choose **Suggest a feature**, enter your idea, tick the box and choose **Send suggestion**. Your text goes to the developers' private Discord channel through the same relay. Leave out personal information. The relay also receives the app version and a random request ID. Suggestions are deleted after 90 days unless pinned. Use the ID to request earlier removal.

**Bug reports.** Reports stay on your PC until you tick the consent box and choose **Send report**. Screenshots are re-encoded to remove hidden data such as location. Check for personal details visible in the image before sending.

- **Privacy filtering.** Your Windows user name, computer name, profile folders, Steam ID, Steam account and display names, e-mail addresses and network addresses are removed from bug report text automatically. To know your Steam names, Watchkeeper reads Steam's list of accounts on this PC locally, only for this filtering; the names are never included, saved or sent. Other players' names, for example in a multiplayer game's logs, may not be removed, so check the preview.
- **Where reports go.** Reports pass through Watchkeeper's relay on Cloudflare, which keeps only a scrambled form of your IP address for two days to limit abuse. They are posted to a private channel on the Watchkeeper Discord server that only the developers can read, and are deleted after 90 days. For unresolved problems the developers may keep the written summary, without the files or screenshots. To have a report removed sooner, ask with its report ID.

## Before uninstalling after an update from Beta 9 or earlier

If you first updated to Beta 10 or later with **Check for updates** from Beta 9 or earlier, Windows still has the older uninstaller, which doesn't know about the problem reporter. Before uninstalling, run **`Watchkeeper-Setup-0.1.0-beta.12.exe`** once, keep your options and click **Install** or **Apply changes**. Uninstalling then removes the reporter and its Start menu shortcut. If you installed Beta 10 or later with Setup, nothing extra is needed.

Already left behind? Open **Watchkeeper problem report** to remove its shortcut, then delete `%LOCALAPPDATA%\Programs\Watchkeeper`.

## Updating

If Watchkeeper closes as soon as it opens (Beta 7 and 8), rename `window.json` in `%LOCALAPPDATA%\Watchkeeper` (for example to `window.json.bak`), then open Watchkeeper and update. Running the new Setup also works.

1. Close The Last Caretaker. If Watchkeeper closes too, reopen it from the Start menu.
2. Click **Check for updates** or **Update available** at the bottom of the window. Choose **Download & Install Update** and confirm.
3. Keep the game closed until Watchkeeper restarts. Open **Check for updates** again and look for **0.1.0-beta.12** as the installed version.
4. If you use live tracking, load a world and click the top-right status button. Look for **Connected** under **Live tracking**.

Your layouts, pins and settings carry over. After the update, Watchkeeper places the problem reporter beside itself and adds its Start menu shortcut when it first starts. If the game reopened or a program locked the tracking script, close it and retry when prompted.

Use **Setup** to enable live tracking, install UE4SS, change automatic launch or repair an installation. You can also use Setup if the install button is missing. Close both the game and Watchkeeper before running Setup.

You can also report problems in the Watchkeeper Discord or on [GitHub Issues](https://github.com/DirtNasty1/Watchkeeper/issues).

## Installing for the first time

Download **`Watchkeeper-Setup-0.1.0-beta.12.exe`** under Assets. Close the game and run Setup. This beta is unsigned, so Windows may display an unknown publisher warning. Save tracking works with the default settings. For live readings, select **Live tracking** and allow Setup to install the bundled UE4SS 4.0.0 if needed. **Open Watchkeeper with the game** is optional.

## Other files

- `Watchkeeper-Windows-0.1.0-beta.12.zip` is the package the in-app updater downloads.
- `Watchkeeper-Source-0.1.0-beta.12.zip` contains the Watchkeeper source and build scripts.
- `ooz-wasm-2.0.0-source.zip` contains the matching decoder source and rebuild instructions.
- `SHA256SUMS.txt` lists the checksums for Setup and the three archives.
