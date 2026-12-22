# Watchkeeper | Nexus Mods edition

An unofficial, open-source companion for **The Last Caretaker** on Windows. Use a [single monitor](#single-monitor) or keep the dashboard open on a second screen. Watchkeeper follows your position, vessel, quests and inventory while you play. It reads local data and keeps your notes, pins and travel history in the viewer profile.

[Install on Windows](#install-the-windows-app) · [Set up live tracking](#add-live-tracking) · [Customize your dashboard](#dashboard-layouts)

The Nexus edition runs locally. Open **About** for your version and patch notes. [Updates](#manual-updates) are manual and [problem reports](#feedback-and-local-reports) stay on your PC until you share them yourself. The Nexus screenshots use simulated gameplay data.

## Install the Windows app

1. Choose **Manual download** on the Watchkeeper page on Nexus Mods and extract the ZIP. This is a standalone Windows app. Keep it outside the game folder and skip the mod manager.
2. Close The Last Caretaker, Watchkeeper and the problem reporter. Run `Watchkeeper-Setup-0.1.0-beta.11.exe` from the extracted folder. The beta is unsigned, so Windows may show an unknown publisher warning.
3. Leave both game options off for save tracking or [enable live tracking](#add-live-tracking). Choose **Install** or **Apply changes**, then **Launch Watchkeeper**.
4. Load a world and use the top-right status button to check **Save source**.

Setup installs Watchkeeper for your Windows account and adds it to Start. You can turn off the desktop shortcut. If the app needs the [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/), install it separately. The [player guide](README.txt) covers controls, storage and troubleshooting.

**Already using Watchkeeper?** The Nexus and GitHub editions share an installation folder and profile. Running Setup replaces the installed edition. Your existing layouts, pins and settings stay on this PC. To keep using the Nexus edition, use its Setup for updates.

**New to the game?** You can install Watchkeeper before creating a save. Start a new game and save once or wait for an autosave. Watchkeeper detects it automatically. With live tracking enabled, your position can appear as soon as the world loads.

## Launch the game

The Windows app shows **Launch Game** at the top right while The Last Caretaker is closed. It uses Steam and works without mods. If the game hasn't opened after 45 seconds, you can try again. When you open Watchkeeper yourself, it stays open after you quit the game.

## Single monitor

In the Windows app, click **Single monitor** (the monitor icon at the top right), choose **F8** or another shortcut and click **Save shortcut**. The shortcut starts off and your choice is saved on this PC. Use borderless or windowed mode in The Last Caretaker for smoother switching.

- Start Watchkeeper before playing, or use **Open Watchkeeper with the game** in Setup. Watchkeeper minimizes when the game starts.
- Press your shortcut in the game to bring up the dashboard. Resize or maximize it as you like. Press the shortcut again to return to the game. The next time you bring it up on that screen, your view, window size and position stay the same.
- If another app uses the key, open Watchkeeper from the taskbar and pick another shortcut. Choose **Off** to disable it. The shortcut only applies while Watchkeeper or the game has focus.

The Windows app remembers the window size, position and maximized state when you quit, even if the dashboard is minimized. If you disconnect the saved display, Watchkeeper opens on your main screen.

This works with both save data and live tracking. The keyboard shortcut requires the Windows app. The browser viewer still works with normal window switching.

## Add live tracking

Back up any existing saves before using mods. You can run Setup again later to add these options.

1. Choose **Live tracking** to follow your current game. Choose **Open Watchkeeper with the game** if you want it to launch when you play.
2. Setup checks your Steam libraries for The Last Caretaker. If it cannot find the game, use **Choose game file** to select the game executable.
3. Setup keeps an existing compatible UE4SS installation. If the loader is missing, check **Install UE4SS 4.0.0 with Watchkeeper** to install the included copy in your game folder. No separate download is needed. **Continue without UE4SS** turns both game features off and leaves save tracking available.
4. Click **Install** or **Apply changes**. Load your world and open **Game connection** using the top-right status button. For live tracking, look for **Connected**, then check each reading's **Live** or **Saved** label. Distant containers can still show saved counts.

Keep the live tracking option selected when updating to refresh the optional Watchkeeper scripts. Check the status again after the next game launch.

Game updates can affect mod compatibility. If your loader is incompatible, you can keep using Watchkeeper with saves alone.

### Drive the Surface Runner (8×8)

With **Auto** selected in the map's navigation menu, the marker changes to a rotating truck and speed switches to km/h when Watchkeeper detects you driving the 8×8. Get out to return to the player marker. At the helm the boat marker shows your heading and speed is in knots.

Automatic detection requires the Beta 5 live tracking mod or later. With an older mod, open the **Player** or **Boat** menu on the map and choose **8×8** to estimate speed and direction from live player movement. Select **Auto** when you get out.

## Uninstall

Close the game and Watchkeeper. In Windows, open **Settings → Apps → Installed apps**, find **Watchkeeper** and select **Uninstall**. Your saves, layouts, pins and settings stay on the PC. The shared UE4SS loader stays installed.

## Feedback and local reports

Choose **Feedback** to write a bug report or suggestion. Copy the text if you want to share it yourself. The Nexus edition has no report upload or online issue submission.

To create a diagnostic archive, choose a diagnostic level and select **Preview report**. Review your description, app and game versions, mod details, settings and log excerpts. Standard and Extended diagnostics can also include hardware information. **Save ZIP** writes the files to a location you choose.

You can attach up to three screenshots. **Capture Watchkeeper window** captures only the app. **Attach screenshot** accepts PNG, JPEG or BMP. Watchkeeper re-encodes images to remove metadata. Check each image for visible personal details and remove anything you do not want to share.

Watchkeeper filters identifiers such as your Windows username, profile folders, computer name, Steam ID and email addresses from diagnostic text. It reads Steam's local account list solely to identify names to filter. Short or common names and other players' names may remain. Check the preview before sharing a report.

If Watchkeeper won't open, use **Watchkeeper problem report** in the Start menu instead, or run `Watchkeeper.Reporter.exe` from the Watchkeeper folder. It works even when Watchkeeper itself is damaged. When Watchkeeper closes unexpectedly or can't open its chart, it offers to open the problem reporter, at most once every 10 minutes.

## Manual updates

1. Check your installed version in **About**. Visit the Watchkeeper page on Nexus Mods in your browser to compare versions.
2. Download the newer Nexus archive manually and extract it. Close the game, Watchkeeper and the problem reporter.
3. Run the new Setup, review your options and choose **Apply changes**. You can also run Setup to repair your installation.
4. Reopen Watchkeeper and confirm the version in **About**. If you use live tracking, load a world and look for **Connected** under **Game connection**.

## Dashboard layouts

Open the gear at the top right of Chart to switch themes. Dark Helm is the default for Beta 11. Choose Classic to use the original interface and recover any earlier layouts. Each theme remembers a separate layout for Sailing, Aboard and Explore. Both themes share pins, notes and tracking settings.

In Sailing, compare the heading line with the orange course and watch speed, fuel and battery readings. The chart contours are decorative. In Aboard, search Ship storage and select a result to highlight its approximate position on the deck plan. Clear a search from Box locator even if you removed Ship storage. In Explore, sort the backpack by name or quantity and follow the return compass. The arrow points toward your ship as you turn, even on a north-up chart. Straight up means the ship is ahead. The bearing is measured clockwise from north. If your heading is unavailable, the compass uses north at the top.

In Dark Helm, open Edit layout and then Panel library. Click a preview to add it or drag it onto the grid. Use the minus button to remove a panel. The chart is required. Turn off Snap to grid for finer adjustments. Only Save layout writes changes.

In Chart, choose **Sailing**, **Aboard** or **Explore** and click **Edit layout**. Drag a tile to reposition it, or drag either bottom corner to change its dimensions. This includes the map. **Panels** lets you add or remove other information, including ship storage and pinned quests. When a tile would overlap another, Watchkeeper swaps them if they fit, or moves the other tile to an open space. Scroll to reach tiles below the window.

**Save layout** remembers just this view on this device. **Cancel** keeps the previous layout. **Reset** followed by **Save layout** restores the original view. Undo is available during editing. Focus a tile and use the arrow keys to move it, or Shift + arrows to resize it. Ctrl+S saves, Ctrl+Z undoes and Escape cancels. Auto picks up the appropriate layout as your activity changes. The editor keeps its original view until you finish. Watchkeeper animates view changes unless your system requests reduced motion.

## Ship locator and exploration

Explore gives the chart about 38% of a wide window. Your pack and objectives sit beside nearby locations and the return route. Smaller windows stack the sections.

Inventory icons are original Watchkeeper illustrations. Related salvage variants can share an icon. Items the app does not recognize get a crate icon and keep their name and quantity.

In **Storage**, the **All boxes** total includes every box under **Ship**. If you see 11 under **Ship** and 29 under **All boxes**, Watchkeeper has located 11 of your 29 boxes aboard. Ship storage recognizes small boxes and stacks. Watchkeeper uses a loose box's position relative to the deck to estimate whether it's aboard.

Choose **Storage → All items**, search for an item and select **Locate on ship** beside the box you want. The gold marker shows that box from above and from the side. You can also use **Aboard → Boxes → Locate**. The diagram is a schematic. Height cues help distinguish nearby boxes. Check the position label separately from the item count. A moving ship can use the last saved attachment while item counts continue to refresh. Shore storage still uses the world chart.

## Try the local viewer

Install [Node.js](https://nodejs.org/) with npm. Use Node 24 LTS for the tested setup. In a terminal at the project root, run these commands.

```powershell
npm.cmd ci --ignore-scripts --no-audit --no-fund
npm.cmd run build
npm.cmd start
```

The first command restores the pinned decoder. The build generates the desktop parser and Lua mod. The viewer opens at [127.0.0.1:47637](http://127.0.0.1:47637) and listens only on this computer. Stop the local server with Ctrl+C. After setup you can also use `Start Watchkeeper.cmd`.

The viewer looks under `%LOCALAPPDATA%\Voyage\Saved`. To override paths in the local server, copy `settings.example.json` to `settings.json`. Keep personal settings out of version control.

## Build the Windows desktop app

Run the dependency and build commands above. Use Windows with the .NET Framework 4.8 desktop assemblies, Visual Studio 2022 Build Tools with Roslyn, and the [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/). For the SDK, extract the [Microsoft.Web.WebView2 NuGet package](https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.2903.40) outside this project and provide its folder.

```powershell
.\desktop\build.ps1 -WebView2Sdk 'C:\SDKs\Microsoft.Web.WebView2.1.0.2903.40'
```

Replace that example path with the folder containing `lib` and `runtimes`. Use `-BuildTools` to specify a different Visual Studio installation. For a local development build, omitting `-WebView2Sdk` uses the assemblies in Visual Studio when present. The build writes to `dist\Watchkeeper`. Keep the files together and open `Watchkeeper.exe`. Users of the compiled desktop version do not need Node.

The desktop viewer checks Steam libraries for the game. To override diagnostics set `WATCH_GAME` to the outer Voyage folder before starting the viewer. Save and live data are read independently of game detection.

For the Windows installer and release tests, follow [Build a local candidate](RELEASES.md#build-a-local-candidate). The optional bridge writes `watchkeeper.json` and `watchkeeper-inventory.json` beside the game's SaveGames folder. Position can update up to ten times per second. Inventory, resources and quest data refresh about every two seconds when available.

## Run the checks

```powershell
npm.cmd test
```

The suite generates its own fixtures and uses a temporary profile. It covers map rotation, dashboards, cargo transfers, the local server and both save parsers. With Lua 5.3 or 5.4, run `lua test-runner-vehicle.lua` and `lua test-ship-storage.lua` separately to check simulated 8×8 and ship storage readings. For the optional read-only comparison against your own saves, run `npm.cmd run test:saves` after building. Never attach saves, profiles or tracking files to a public report. Include the game build, loader version, viewer type, expected result and steps to reproduce instead.

## Make a source archive

Run `.\package-source.ps1` in PowerShell. It packages the maintained source files and documentation under `dist` and verifies each archive entry. Review any new files before adding them to the list. The npm private flag prevents accidental registry publishing and has no effect on the open-source license.

## License

Copyright (C) 2026 Watchkeeper contributors

The original Watchkeeper code, interface, tests and mods are free software. You can redistribute and modify them under version 3 of the GNU General Public License or, at your option, any later version. Watchkeeper comes without warranty, including any implied warranty of merchantability or fitness for a particular purpose.

SPDX-License-Identifier: GPL-3.0-or-later

See [LICENSE](LICENSE) for the full terms and [third-party notices](THIRD_PARTY.md) for dependency sources, credits and binary release notes. This project is independent of Channel 37. The game's names and trademarks belong to their owners.
