**Download `Watchkeeper-Setup-0.1.0-beta.2.exe` under Assets** on the [Windows beta release](https://github.com/DirtNasty1/Watchkeeper/releases/tag/v0.1.0-beta.2). Setup installs Watchkeeper for your Windows account. The beta is unsigned, so Windows may show an unknown publisher warning.

Watchkeeper is an unofficial second-monitor companion for The Last Caretaker. Track your route, fuel, power, quests and storage. Sailing, Aboard and Explore each remember their own panel layout. This beta adds a navy title bar, an updated app icon and background update checks.

## Install on Windows

1. Close The Last Caretaker and Watchkeeper, then run Setup.
2. Leave the default options for save tracking. Setup adds Watchkeeper to Start and lets you choose a desktop shortcut. If prompted, use **Get WebView2** for the [Microsoft runtime](https://developer.microsoft.com/microsoft-edge/webview2/).
3. Click **Install**, then **Launch Watchkeeper**. Load your world and check **Save source** using the top-right status button. Readings refresh when the game saves.

## Optional live tracking and automatic launch

Back up your saves. In Setup, choose **Live tracking**, **Open Watchkeeper with the game**, or both. Setup looks for the game in Steam.

If prompted, click **Get UE4SS** to download **UE4SS TLC v1.4** from [Nexus Mods](https://www.nexusmods.com/thelastcaretaker/mods/4?tab=files). Return to Setup. It checks Downloads for the ZIP. If needed, click **Choose loader ZIP** and select the download. Setup handles extraction. Click **Install** or **Apply changes**.

After installation, load your world. Open **Game connection** and look for **Connected** under **Live tracking**. Distant containers may still show saved counts. If the game captures your mouse, try borderless mode.

## Updates

**Already on 0.1.0-beta.1?** Close the game and Watchkeeper and use the Setup EXE above. Keep using your existing layouts and pins.

The official Windows app checks GitHub releases, including betas, once in the background each time it opens, even when it starts with the game. When a newer Windows release is available, **Check for updates** at the bottom changes to **Update available**. Click it to review the release notes. You can keep playing. Nothing downloads or installs until you confirm.

When you're ready, close the game. If Watchkeeper closes too, reopen it from Start. Click **Update available**, choose **Download & Install Update** and confirm. Watchkeeper verifies the download, installs the update and restarts. If a release calls for a mod update, run its Setup EXE.

You can still click **Check for updates** manually. Custom builds and the Node.js viewer use manual checks only.

## Uninstall

Close the game and Watchkeeper. In Windows **Installed apps**, find **Watchkeeper** and choose **Uninstall**. Your saves, settings, layouts, pins and the shared UE4SS loader stay on your PC.

## Feedback and source

Choose **Feedback** to report a bug or suggest a feature. Open a draft on [GitHub](https://github.com/DirtNasty1/Watchkeeper/issues), review it and submit it publicly, or copy it for Discord. The draft includes your text, report type and app version. Include the game build, the view you used, what happened and the loader version if applicable. Keep saves and personal files private.

`Watchkeeper-Windows-0.1.0-beta.2.zip` is for the built-in updater. First-time players only need Setup.

`Watchkeeper-Source-0.1.0-beta.2.zip` contains the app, installer and mod sources. `ooz-wasm-2.0.0-source.zip` contains the matching decoder source, license and rebuild instructions. `SHA256SUMS.txt` lists the checksums for Setup and all three ZIPs.
