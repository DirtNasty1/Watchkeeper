# Watchkeeper

An unofficial, open-source companion for **The Last Caretaker** on Windows. Use a [single monitor](#single-monitor) or keep the dashboard open on a second screen. Watchkeeper follows your position, vessel, quests and inventory while you play. It reads local data and keeps your notes, pins and travel history in the viewer profile.

[Install on Windows](#install-the-windows-app) · [Set up live tracking](#add-live-tracking) · [Customize your dashboard](#dashboard-layouts)

## Screenshots

These views use saved game data. Select an image to see it at full size.

<table>
<tr>
<td width="50%" valign="top">

**Sailing**

Plot a course and check your heading, fuel and battery along the way.

[![Course to Refuel Outpost Gamma, 3.4 km away, with diesel and battery gauges](https://github.com/user-attachments/assets/80b3dff7-65fc-404e-8813-6b56b0b7502f)](https://github.com/user-attachments/assets/80b3dff7-65fc-404e-8813-6b56b0b7502f)

</td>
<td width="50%" valign="top">

**Explore**

Check your backpack and quests, then follow the bearing back to your ship.

[![Exploration map with a return bearing of 098°, nearby locations, backpack contents and quests](https://github.com/user-attachments/assets/445cfaff-6e24-4159-85e3-6f06d9be0d8c)](https://github.com/user-attachments/assets/445cfaff-6e24-4159-85e3-6f06d9be0d8c)

</td>
</tr>
<tr>
<td width="50%" valign="top">

**Storage**

Search for an item to see how much you have and which boxes hold it.

[![Storage search showing 2,003 copper across 10 locations and a Locate on ship button for each box](https://github.com/user-attachments/assets/8a6ec5c9-53da-4dab-ac95-2729efbb8eb6)](https://github.com/user-attachments/assets/8a6ec5c9-53da-4dab-ac95-2729efbb8eb6)

</td>
<td width="50%" valign="top">

**Box locator**

Select **Locate on ship** to see the box from above and from the side.

[![The box holding 297 copper highlighted in orange on the starboard side near the stern](https://github.com/user-attachments/assets/e5c3d55c-45b6-4713-a3ec-ead8b8d1eb63)](https://github.com/user-attachments/assets/e5c3d55c-45b6-4713-a3ec-ead8b8d1eb63)

</td>
</tr>
</table>

## Install the Windows app

1. Under **Assets** on the [Windows beta release](https://github.com/DirtNasty1/Watchkeeper/releases/tag/v0.1.0-beta.11.1), download **`Watchkeeper-Setup-0.1.0-beta.11.1.exe`**. This is the only Watchkeeper file you need.
2. Close The Last Caretaker and Watchkeeper. Run Setup. Leave the two game options off to use the map and dashboard from saves, or [enable live tracking](#add-live-tracking).
3. Click **Install**, then **Launch Watchkeeper**. Choose **Launch Game** at the top right to start The Last Caretaker through Steam. Load your world, click the status button and check **Save source**.

Setup installs Watchkeeper for your Windows account and adds it to the Start menu. **Create a desktop shortcut** is on by default. If Setup reports a missing runtime, choose **Get WebView2** to install the [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/).

The beta is unsigned, so Windows may show an unknown publisher warning. Use the official release linked above. For controls and storage details, see the [player guide](README.txt).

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

**Live clock.** Follow the latest save with live game data enabled. The header shows 24-hour sky time, even away from the wheelhouse. The dial uses separate sun and moon directions for height and the time of day to distinguish rising from setting. It hides unavailable readings.


Back up any existing saves before using mods. You can run Setup again later to add these options.

1. Choose **Live tracking** to follow your current game. Choose **Open Watchkeeper with the game** if you want it to launch when you play.
2. Setup checks your Steam libraries for The Last Caretaker. If it cannot find the game, use **Choose game file** to select the game executable.
3. Setup keeps an existing compatible UE4SS installation. If the loader is missing, check **Install UE4SS 4.0.0 with Watchkeeper** to install the included copy in your game folder. No separate download is needed. **Continue without UE4SS** turns both game features off and leaves save tracking available.
4. Click **Install** or **Apply changes**. Load your world and open **Game connection** using the top-right status button. For live tracking, look for **Connected**, then check each reading's **Live** or **Saved** label. Distant containers can still show saved counts.

In **Game connection**, choose a specific slot to see only its saved readings. Choose **Latest manual or autosave** to resume live tracking if enabled. When Watchkeeper cannot match the live inventory to the save, it keeps the sources separate. The game save time appears when available. **File modified** refers to the file on disk.

With **Latest**, a box course can follow the same box into an autosave. When the target is unavailable, the course pauses. If the newest save fails to load, live navigation continues while storage and quests keep the last readable snapshot.

**Already using live tracking?** Starting with Beta 7, [update inside Watchkeeper](#check-for-updates) to keep the app and your live tracking mod in sync. You can upgrade directly from Beta 5 or 6.

Game updates can affect mod compatibility. If your loader is incompatible, you can keep using Watchkeeper with saves alone.

### Drive the Surface Runner (8×8)

With **Auto** selected in the map's navigation menu, the marker changes to a rotating truck and speed switches to km/h when Watchkeeper detects you driving the 8×8. Get out to return to the player marker. At the helm the boat marker shows your heading and speed is in knots.

Automatic detection requires the Beta 5 live tracking mod or later. With an older mod, open the **Player** or **Boat** menu on the map and choose **8×8** to estimate speed and direction from live player movement. Select **Auto** when you get out.

## Uninstall

Close the game and Watchkeeper. In Windows, open **Settings → Apps → Installed apps**, find **Watchkeeper** and select **Uninstall**. Your saves, layouts, pins and settings stay on the PC. The shared UE4SS loader stays installed.

If you installed with Setup from Beta 9 or earlier and later updated with the Update button, that older uninstaller doesn't know about the problem reporter. It leaves `Watchkeeper.Reporter.exe` and its Start menu shortcut behind. Open the leftover **Watchkeeper problem report** and select **Remove the problem reporter's Start menu shortcut**, then delete the folder it shows. Running the current Setup once before uninstalling avoids this.

## Send feedback

Choose **Feedback** at the bottom of the app. Select **Report a bug** or **Suggest a feature**, then enter a summary and details. For bugs, include the steps you took and the result you expected.

To suggest a feature in the Windows app, enter a feature name and description, tick the box and choose **Send suggestion**. Only your text, the app version and a random request ID go to the relay. Leave out personal information. No files, screenshots or diagnostics are collected for suggestions. The relay on Cloudflare sees your IP address and keeps a scrambled form for two days to limit abuse. Developers receive your text and ID in a private Discord channel. Suggestions are deleted after 90 days unless pinned. Use the ID to request earlier removal.

For retries, Watchkeeper remembers the last eight attempted suggestions and their IDs in memory until you close the app. Restoring the same text reuses its ID. You still need to tick the box again. The separate problem reporter handles bugs and crashes only.

Where available, **Open on GitHub** opens a draft on the [Watchkeeper Issues page](https://github.com/DirtNasty1/Watchkeeper/issues). GitHub receives the entered text and app version when the link opens. Sign in to GitHub, review the draft, and submit it to make the report public. **Copy for Discord** puts a draft on your clipboard for you to paste and send yourself. Long reports can be copied into either service. Leave out personal information and save files. Watchkeeper keeps unsent drafts in memory until you close the app.

### Save a problem report

In the Windows app, **Report a bug** can also save a **problem report**: a ZIP file with your description and diagnostic information, such as versions, installed and running mods, settings that affect loading, recent logs, and hardware (processor, memory, graphics card and driver, monitors). Choose how much to include, then select **Preview report** to read every file before you save or send it. You can add up to 3 screenshots: **Capture Watchkeeper window** takes one of Watchkeeper's own window (never anything else, and only when you choose it), and **Attach screenshot** adds a PNG, JPEG or BMP file. Screenshots are resized and saved again without their hidden details (such as location or camera data), and the preview shows each one with **Remove**. Screenshots are not cleaned automatically, so check what they show. Your Windows user name, computer name, profile folders, Steam ID, Steam account and display names, e-mail addresses and similar details are removed automatically. To know which Steam names to remove, Watchkeeper reads Steam's list of accounts signed in on this PC (`loginusers.vdf`) locally, solely for this filtering. The names and the file are never included in a report, saved or sent. Common words and very short names are not removed, so the diagnostics stay readable. Other players' names (for example in a multiplayer game's logs) are not known to Watchkeeper and may not be removed: check the preview.

To send the report to the Watchkeeper developers, tick the box under the preview and select **Send report**. Watchkeeper sends exactly the files and screenshots you previewed, once, and shows the report ID. Nothing is sent until you do this. Reports pass through Watchkeeper's relay on Cloudflare, which sees your IP address but keeps only a scrambled form of it for two days to limit abuse. They are posted to a private channel on the Watchkeeper Discord server that only the developers can read, and are deleted after 90 days. For unresolved problems the developers may keep the written summary, without the files or screenshots. If the report arrives but a screenshot doesn't, Watchkeeper says so and **Try again** sends only what is missing. **Save ZIP** includes every screenshot. Cloudflare's and Discord's privacy policies apply. To have a report removed sooner, ask with its report ID. If sending isn't available, **Save ZIP** always still works: attach the saved file when you report the problem.

If Watchkeeper won't open, use **Watchkeeper problem report** in the Start menu instead, or run `Watchkeeper.Reporter.exe` from the Watchkeeper folder. It works even when Watchkeeper itself is damaged. When Watchkeeper closes unexpectedly or can't open its chart, it offers to open the problem reporter, at most once every 10 minutes.

## Check for updates

Starting with Beta 5, the official Windows app checks GitHub for new releases, including betas, when it opens and every 30 minutes while it runs. You can also click **Check for updates** at the bottom of the window. Your saves and tracking data stay on your PC.

Watchkeeper opens the patch notes automatically once for each new version it finds. Choose **Later** to keep playing. **Update available** stays at the bottom of the window so you can return to the notes. Watchkeeper downloads and installs the update only after you confirm.

If you missed the notes before installing, **What's new in Watchkeeper** shows them on first launch, even offline. Click **Got it** to dismiss them. When no newer update is available, **Check for updates** also shows the notes for the version you're running.

**Still on Beta 4?** Look for **Update available** at the bottom of the window or click **Check for updates**. Automatic patch notes and repeat checks start after you upgrade.

1. Close the game. If Watchkeeper closes too, reopen it from Start.
2. Open **Update available**, choose **Download & Install Update** and confirm.
3. Leave Watchkeeper open while it verifies the Windows ZIP against GitHub's SHA-256 digest. The app installs the update and restarts with your layouts, settings and pins intact.

**Live tracking updates with the app.** Keep the game closed until Watchkeeper finishes restarting. Beta 5 and 6 may still say mods update separately. On restart, Beta 7 updates the live tracking mod if Setup installed it and it’s still present, enabled and unmodified.

Save-only installs stay save-only. The updater leaves UE4SS, automatic launch, other mods and manually installed or edited scripts unchanged.

If the game reopened or the tracking script was locked, close the game and any program using the file, then retry when prompted. If download verification fails, check the release and its checksum before retrying.

Use the latest **Setup** EXE from [Watchkeeper releases](https://github.com/DirtNasty1/Watchkeeper/releases) to enable live tracking, repair missing files, install UE4SS or change automatic launch. Use Setup if you have **0.1.0-beta.1** or the install button is missing. Close the game and Watchkeeper before running Setup. Back up custom scripts before switching to a Setup-managed installation.

Custom builds and the Node.js viewer check for updates manually. Automatic checks and in-app installation are available in the official Windows build configured for `DirtNasty1/Watchkeeper`. For first-time setup and publishing, see [Publishing an update](RELEASES.md) in the source archive.

## Dashboard layouts

Open the gear at the top right of Chart to switch themes. Dark Helm is the default for Beta 11. Choose Classic to use the original interface and recover any earlier layouts. Each theme remembers a separate layout for Sailing, Aboard and Explore. Both themes share pins, notes and tracking settings.

In Sailing, compare the heading line with the orange course and watch speed, fuel and battery readings. The chart contours are decorative. In Aboard, search Ship storage and select a result to highlight its approximate position on the deck plan. Clear a search from Box locator even if you removed Ship storage. In Explore, sort the backpack by name or quantity and follow the return compass. The arrow points toward your ship as you turn, even on a north-up chart. Straight up means the ship is ahead. The bearing is measured clockwise from north. If your heading is unavailable, the compass uses north at the top.

In Dark Helm, open Edit layout and then Panel library. Click a preview to add it or drag it onto the grid. Use the minus button to remove a panel. The chart is required. Turn off Snap to grid for finer adjustments. Only Save layout writes changes.

In Chart, choose **Sailing**, **Aboard** or **Explore** and click **Edit layout**. Drag a tile to reposition it, or drag either bottom corner to change its dimensions. This includes the map. **Panels** lets you add or remove other information, including ship storage and pinned quests. When a tile would overlap another, Watchkeeper swaps them if they fit, or moves the other tile to an open space. Scroll to reach tiles below the window.

**Save layout** remembers just this view on this device. **Cancel** keeps the previous layout. **Reset** followed by **Save layout** restores the original view. Undo is available during editing. Focus a tile and use the arrow keys to move it, or Shift + arrows to resize it. Ctrl+S saves, Ctrl+Z undoes and Escape cancels. Auto picks up the appropriate layout as your activity changes. The editor keeps its original view until you finish. Watchkeeper animates view changes unless your system requests reduced motion.

## Personal pins

Right-click the chart to add a pin. You can name several pins **Ram Sharks**. Search for the full name to see every matching pin, or open **Logbook**. Use the grid coordinates to tell them apart. Pressing Delete on a selected personal pin immediately removes it and its notes. The Delete pin button asks for confirmation. Each pin keeps its own notes, visited and cleared flags, and course destination.

Your existing pins keep their names, notes and active course. Deleting a pin only clears the course if it leads to that pin.

## Reserves

On Chart, select **Reserves** in **Vessel status** to compare the boat's built-in diesel and battery readings with the amounts aboard. Petrol appears separately when the boat carries petrol storage. Select a row for the breakdown by storage size. Select Vessel to return to the gauges. Both themes remember your last tab.

For a separate panel, choose **Edit layout → Panel library → Reserves → Save layout**. In Classic, choose **Panels**. You can use either view or both. Both views use the same source and filters. With the updated bridge on build 656598, **Live extras** uses individual 2,000 L diesel and petrol tanks, 500 L petrol barrels and 6 kWh batteries near the barge. **Boat saved** means built-in readings still come from the save, so totals that include them are estimates during transfers. The bridge waits for two matching nonempty sets of attached units. An expired feed, unconfirmed cargo identity, other storage sizes, or manual save selection returns both views to saved readings. Removing the last attached unit of any kind requires a save if no other units remain. Live gauges and alerts work independently.

Open **Filters** to choose the smallest storage size to count for each resource. A nearly empty large tank still counts as a large tank. Turn off the built-in tank or battery to see just the extras. These settings apply across views and themes.

Reserves counts supported units attached to the boat, including those on verified platforms and pallets. Loose items and shore storage stay out. An amber warning marks a **Subtotal** that includes only known amounts. Hover over the warning or select it to see which readings are missing. A striped outline means the fill is unknown. The save does not confirm which units are connected.

A valid empty resource list counts as zero for built-in diesel and battery storage, diesel and petrol barrels, standard and extra-large diesel tanks, and standard batteries. Empty units still contribute their rated capacity where known. Missing, malformed or conflicting readings stay unknown. Other storage types need an explicit amount.

For build 656598, fill uses the combined rated capacity of the selected units. Fuel cans, barrels and regular tanks count as 200, 500 and 2,000 L. Small, standard and large batteries count as 0.5, 6 and 30 kWh. Built-ins count as 2,000 L and 6 kWh. Extra-large fuel tanks, unknown builds, incomplete readings and amounts over the rating suppress the affected percentage. Ratings assume unmodified storage.

## Humans

Select **Humans** in the top navigation for the last loaded save. Amber cards flag unchilled seeds and missing power on occupied pods or their racks. Pod power, refrigeration, rack power and pause state are separate readings. A seed timer estimates minutes at save time assuming the stored value uses seconds. It does not count down. Check launch requirements in the game.

A pod in development shows its target profession, current scores and ingredients being processed when recorded. Growth progress compares elapsed time with the game's estimated duration. The time left appears only at normal recorded speed. A paused pod keeps its remaining time. Readings refresh with the next save. The final profession and scores come from the completed record.

Open a human record for saved attributes, dates and any recorded growth ingredients. **Delivery records** groups people by delivery time. **Committees** appears when an assignment can be matched to a delivered human. Game counters can differ from individual records in either direction. The launch count does not identify passengers.

Pod and human numbers follow save order and may change between saves. Scores use the game's values. Times are local.

To keep watch on Chart, choose **Edit layout → Panel library → Humans → Save layout**. In Classic, choose **Panels**. The panel updates when a save loads, even if position tracking is live. Choose **View all** to open the Humans tab.

The blue **Join Discord** button in the app or Setup opens the Watchkeeper invitation in your browser when you click it. You choose whether to join.

## Ship locator and exploration

Explore gives the chart about 38% of a wide window. Your pack and objectives sit beside nearby locations and the return route. Smaller windows stack the sections.

Inventory icons are original Watchkeeper illustrations. Related salvage variants can share an icon. Items the app does not recognize get a crate icon and keep their name and quantity.

In **Storage**, the **All boxes** total includes every box under **Ship**. If you see 11 under **Ship** and 29 under **All boxes**, Watchkeeper has located 11 of your 29 boxes aboard. Ship storage recognizes small boxes and stacks. Watchkeeper uses a loose box's position relative to the deck to estimate whether it's aboard.

Storage shows custom names as entered and uses the container type for unnamed boxes. Matching names are allowed. Ship positions are approximate and use the same coordinates as the locator. The updated bridge checks for new boxes every four seconds and reads known boxes every two seconds.

If the live feed sees only your backpack before any boxes match, **All items** shows saved stock. Check **Backpack** separately for live items. When live boxes disagree with the save, Storage uses live readings only. Turn off live tracking to review the saved boxes. Box IDs help match readings, but the live feed cannot confirm which world is loaded.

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
