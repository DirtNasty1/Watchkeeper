## Patch notes

- **Playing on one screen?** Click **Single monitor** at the top right and save a shortcut. Press **F8** (or your chosen key) to open the full dashboard, then press it again to return to the game.
- Watchkeeper remembers your window size, position and maximized view, even after you close and reopen the app.
- Watchkeeper minimizes when the game starts with the shortcut enabled. Borderless or windowed mode works best.
- **Live tracking now updates with Watchkeeper.** Close the game and choose **Download & Install Update**.
- You can upgrade directly from Beta 5 or 6. When Beta 7 restarts, it updates the mod if Setup installed it and it’s still present, enabled and unmodified.
- Save-only installs stay save-only. UE4SS, automatic launch, other mods and custom scripts stay unchanged.

## Updating

1. Close The Last Caretaker. If Watchkeeper closes too, reopen it from the Start menu.
2. Click **Check for updates** or **Update available** at the bottom of the window. Choose **Download & Install Update** and confirm.
3. Keep the game closed until Watchkeeper restarts. Open **Check for updates** again and look for **0.1.0-beta.7** as the installed version.
4. If you use live tracking, load a world and click the top-right status button. Look for **Connected** under **Live tracking**.

Your layouts, pins and settings carry over. Older versions may say mods update separately. Beta 7 handles the tracking script on restart, so you can skip Setup for routine updates. If the game reopened or a program locked the tracking script, close it and retry when prompted.

Use **Setup** to enable live tracking, install UE4SS, change automatic launch or repair an installation. You can also use Setup if the install button is missing. Close both the game and Watchkeeper before running Setup.

You can report problems in the Watchkeeper Discord or on [GitHub Issues](https://github.com/DirtNasty1/Watchkeeper/issues).

## Installing for the first time

Download **`Watchkeeper-Setup-0.1.0-beta.7.exe`** under Assets. Close the game and run Setup. This beta is unsigned, so Windows may display an unknown publisher warning. Save tracking works with the default settings. For live readings, select **Live tracking** and allow Setup to install the bundled UE4SS 4.0.0 if needed. **Open Watchkeeper with the game** is optional.

## Other files

- `Watchkeeper-Windows-0.1.0-beta.7.zip` is the package the in-app updater downloads.
- `Watchkeeper-Source-0.1.0-beta.7.zip` contains the Watchkeeper source and build scripts.
- `ooz-wasm-2.0.0-source.zip` contains the matching decoder source and rebuild instructions.
- `SHA256SUMS.txt` lists the checksums for Setup and the three archives.
