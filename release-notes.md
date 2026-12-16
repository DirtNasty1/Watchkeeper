## Patch notes

- Ship storage now recognizes small boxes and stacks. Watchkeeper uses each loose box's position to estimate whether it's on deck.
- The **All boxes** total includes every box under **Ship**.
- For the new live readings, close the game and Watchkeeper, then run **Beta 6 Setup** with **Live tracking** checked. The in-app updater only updates the viewer.

## Updating

**Live tracking** users can update both the app and the mod in one step. Close The Last Caretaker and Watchkeeper, run **`Watchkeeper-Setup-0.1.0-beta.6.exe`** from Assets with **Live tracking** checked, then choose **Apply changes**. Setup keeps your existing compatible UE4SS installation.

For **save tracking**, use the in-app updater or run Setup with the default options.

1. Open Watchkeeper and click **Check for updates** or **Update available** at the bottom of the window.
2. Close The Last Caretaker before installing. If Watchkeeper closes too, reopen it from the Start menu.
3. Choose **Download & Install Update** and confirm. After Watchkeeper restarts, open **Check for updates** again and look for **0.1.0-beta.6** as the installed version.

Your layouts, pins and settings carry over. If you already used the in-app updater, you can still run Setup to update the live tracking mod.

You can report problems in the Watchkeeper Discord or on [GitHub Issues](https://github.com/DirtNasty1/Watchkeeper/issues).

## Installing for the first time

Download **`Watchkeeper-Setup-0.1.0-beta.6.exe`** under Assets. Close the game and run Setup. This beta is unsigned, so Windows may display an unknown publisher warning. Save tracking works with the default settings. For live readings, select **Live tracking** and allow Setup to install the bundled UE4SS 4.0.0 if needed. **Open Watchkeeper with the game** is optional.

## Other files

- `Watchkeeper-Windows-0.1.0-beta.6.zip` is the package the in-app updater downloads.
- `Watchkeeper-Source-0.1.0-beta.6.zip` contains the Watchkeeper source and build scripts.
- `ooz-wasm-2.0.0-source.zip` contains the matching decoder source and rebuild instructions.
- `SHA256SUMS.txt` lists the checksums for Setup and the three archives.
