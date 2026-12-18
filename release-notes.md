## Patch notes

- Fixed Watchkeeper closing immediately at startup after it was last closed while maximized. This affected Beta 7 and 8, both when opened manually and with the game.
- A maximized window now reopens maximized on the monitor it was saved on. When Watchkeeper opens with the game, it waits until you bring it up before maximizing, so the game keeps focus.
- If Watchkeeper crashes, it now saves a short report in `%LOCALAPPDATA%\Watchkeeper\Logs` and tells you where to find it. A small startup log records how far startup got. Both stay on your PC and contain no saves or account details.
- Includes the Beta 8 fix for storage boxes with negative IDs.

## Updating

If Watchkeeper closes as soon as it opens, rename `window.json` in `%LOCALAPPDATA%\Watchkeeper` (for example to `window.json.bak`), then open Watchkeeper and update. Running the new Setup also works.

1. Close The Last Caretaker. If Watchkeeper closes too, reopen it from the Start menu.
2. Click **Check for updates** or **Update available** at the bottom of the window. Choose **Download & Install Update** and confirm.
3. Keep the game closed until Watchkeeper restarts. Open **Check for updates** again and look for **0.1.0-beta.9** as the installed version.
4. If you use live tracking, load a world and click the top-right status button. Look for **Connected** under **Live tracking**.

Your layouts, pins and settings carry over. Older versions may say mods update separately. Beta 9 handles the tracking script on restart, so you can skip Setup for routine updates. If the game reopened or a program locked the tracking script, close it and retry when prompted.

Use **Setup** to enable live tracking, install UE4SS, change automatic launch or repair an installation. You can also use Setup if the install button is missing. Close both the game and Watchkeeper before running Setup.

You can report problems in the Watchkeeper Discord or on [GitHub Issues](https://github.com/DirtNasty1/Watchkeeper/issues).

## Installing for the first time

Download **`Watchkeeper-Setup-0.1.0-beta.9.exe`** under Assets. Close the game and run Setup. This beta is unsigned, so Windows may display an unknown publisher warning. Save tracking works with the default settings. For live readings, select **Live tracking** and allow Setup to install the bundled UE4SS 4.0.0 if needed. **Open Watchkeeper with the game** is optional.

## Other files

- `Watchkeeper-Windows-0.1.0-beta.9.zip` is the package the in-app updater downloads.
- `Watchkeeper-Source-0.1.0-beta.9.zip` contains the Watchkeeper source and build scripts.
- `ooz-wasm-2.0.0-source.zip` contains the matching decoder source and rebuild instructions.
- `SHA256SUMS.txt` lists the checksums for Setup and the three archives.
