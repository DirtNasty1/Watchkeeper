**Download `Watchkeeper-Setup-0.1.0-beta.3.exe` under Assets** on the [Windows beta release](https://github.com/DirtNasty1/Watchkeeper/releases/tag/v0.1.0-beta.3). Setup installs Watchkeeper for your Windows account. The beta is unsigned, so Windows may show an unknown publisher warning.

Watchkeeper is an unofficial second-monitor companion for The Last Caretaker. **Setup now includes UE4SS 4.0.0** for optional live tracking and automatic launch. You can also install Watchkeeper before you have a save.

**Already using Watchkeeper?** Run this release’s Setup to add game features. The in-app update only updates the desktop app. If your live tracking already works, you can keep your current loader.

## Install on Windows

1. Close The Last Caretaker and Watchkeeper, then run Setup.
2. Leave the default options for save tracking. Setup adds Watchkeeper to Start and lets you choose a desktop shortcut. If prompted, use **Get WebView2** for the [Microsoft runtime](https://developer.microsoft.com/microsoft-edge/webview2/).
3. Click **Install**, then **Launch Watchkeeper**. Start a new game or load your world. Watchkeeper detects your first manual save or autosave automatically. Click the top-right status button to check **Save source**.

## Optional live tracking and automatic launch

Back up any existing saves. In Setup, choose **Live tracking**, **Open Watchkeeper with the game**, or both. Setup looks for the game in Steam.

If UE4SS is missing, select **Install UE4SS 4.0.0 with Watchkeeper**. Setup verifies the bundled loader and installs it in the game folder with your permission. It keeps existing loaders in place. **Continue without UE4SS** turns off both game features and keeps save tracking. Click **Install** or **Apply changes**.

After installation, start or load a world. Live tracking can show your position before the first save. Open **Game connection** and look for **Connected** under **Live tracking**. Distant containers may still show saved counts. If the game captures your mouse, try borderless mode.

## Updates

**Already on 0.1.0-beta.1?** Close the game and Watchkeeper and use the Setup EXE above. Keep using your existing layouts and pins.

The official Windows app checks GitHub releases, including betas, once in the background each time it opens, even when it starts with the game. When a newer Windows release is available, **Check for updates** at the bottom changes to **Update available**. Click it to review the release notes. You can keep playing. Nothing downloads or installs until you confirm.

When you're ready, close the game. If Watchkeeper closes too, reopen it from Start. Click **Update available**, choose **Download & Install Update** and confirm. Watchkeeper verifies the download, installs the update and restarts. If a release calls for a mod update, run its Setup EXE.

You can still click **Check for updates** manually. Custom builds and the Node.js viewer use manual checks only.

## Uninstall

Close the game and Watchkeeper. In Windows **Installed apps**, find **Watchkeeper** and choose **Uninstall**. Your saves, settings, layouts, pins and the shared UE4SS loader stay on your PC.

## Feedback and source

Choose **Feedback** to report a bug or suggest a feature. Open a draft on [GitHub](https://github.com/DirtNasty1/Watchkeeper/issues), review it and submit it publicly, or copy it for Discord. The draft includes your text, report type and app version. Include the game build, the view you used, what happened and the loader version if applicable. Keep saves and personal files private.

`Watchkeeper-Windows-0.1.0-beta.3.zip` is for the built-in updater. First-time players only need Setup.

`Watchkeeper-Source-0.1.0-beta.3.zip` contains the app, installer and mod sources. `ooz-wasm-2.0.0-source.zip` contains the matching decoder source, license and rebuild instructions. `SHA256SUMS.txt` lists the checksums for Setup and all three ZIPs.
