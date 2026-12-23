WATCHKEEPER  |  The Last Caretaker
Windows companion, beta

INSTALL
1. Download Watchkeeper-Setup-0.1.0-beta.11.1.exe under Assets.
   https://github.com/DirtNasty1/Watchkeeper/releases/tag/v0.1.0-beta.11.1
2. Close The Last Caretaker and Watchkeeper, then run Setup. The default installation reads your saves without any mods. For live tracking or automatic launch, see the optional steps below.
3. Choose Install, then Launch Watchkeeper. Click Launch Game to start The Last Caretaker through Steam. Start a new game or load a world and check Save source using the top-right status button.

No saves yet? You can install Watchkeeper first. Save once in the game or wait for an autosave. Watchkeeper detects it automatically. With live tracking enabled, your position can appear as soon as the world loads.

Setup installs for your Windows account and adds a Start menu entry. You can turn off Create a desktop shortcut. If needed, select Get WebView2 to install Microsoft's runtime.
https://developer.microsoft.com/microsoft-edge/webview2/

LAUNCH GAME
The Windows app shows Launch Game at the top right while The Last Caretaker is closed. It uses Steam and works without mods. If the game hasn't opened after 45 seconds, you can try again. When you open Watchkeeper yourself, it stays open after you quit the game.

SINGLE MONITOR
Click the monitor icon at the top right in the Windows app. Choose F8 or another shortcut and click Save shortcut. The shortcut is off by default. For the smoothest switch, set The Last Caretaker to borderless or windowed mode.

Keep Watchkeeper running or use Open Watchkeeper with the game in Setup. With the shortcut enabled, Watchkeeper minimizes when the game starts. Press the shortcut to bring up the dashboard. Resize or maximize it as you like. Press the shortcut again to return to the game. Your window keeps its size and position when you bring it back on the same screen. You can use this with saves or live tracking.

Watchkeeper remembers the window size, position and maximized state when you quit, even if the dashboard is minimized. If you disconnect the saved display, Watchkeeper opens on your main screen.

If a key is already in use, open Watchkeeper from the taskbar and pick another one. Choose Off to disable the shortcut. The shortcut is active only in Watchkeeper or The Last Caretaker.

FEEDBACK
Choose Feedback, then Report a bug or Suggest a feature. Enter a summary and details.

To suggest a feature in the Windows app, enter a feature name and description, tick the box and choose Send suggestion. Only your text, the app version and a random request ID go to the relay. Leave out personal information. No files, screenshots or diagnostics are collected for suggestions. The relay on Cloudflare sees your IP address and keeps a scrambled form for two days to limit abuse. Developers receive your text and ID in a private Discord channel. Suggestions are deleted after 90 days unless pinned. Use the ID to request earlier removal.

For retries, Watchkeeper remembers the last eight attempted suggestions and their IDs in memory until you close the app. Restoring the same text reuses its ID. You still need to tick the box again. The separate problem reporter handles bugs and crashes only.

Where available, Open on GitHub sends the draft and app version to GitHub. Sign in there, review and submit to post it publicly. You can also use Copy for Discord, then paste and send the draft yourself. Keep personal information and save files out of public reports.

To save a problem report with diagnostic information, open Feedback, select Report a bug, choose the diagnostics level and select Preview report, then Save ZIP, or tick the box and choose Send report to send it to the Watchkeeper developers. If Watchkeeper won't open, use "Watchkeeper problem report" in the Start menu or run Watchkeeper.Reporter.exe from the Watchkeeper folder. You can add up to 3 screenshots (Capture Watchkeeper window, or Attach screenshot); they are resized and their hidden details removed, and the preview shows each one. Personal details, including your Steam account and display names, are removed from the text automatically, not from screenshots. To know your Steam names, Watchkeeper reads Steam's list of accounts on this PC locally, only for this; they are never included, saved or sent. Other players' names may not be removed, so check the preview. The Standard and Extended levels also include hardware details (processor, memory, graphics card and driver, monitors). Nothing is sent unless you tick the box and choose Send report. Sent reports pass through Watchkeeper's relay on Cloudflare, which sees your IP address but keeps only a scrambled form of it for two days, and are posted to a private developer channel on Discord. They are deleted after 90 days; for unresolved problems the developers may keep the written summary, without the files or screenshots.

UPDATES
Starting with Beta 5, the official Windows app checks GitHub for new releases, including betas, when it opens and every 30 minutes while it runs. You can also click Check for updates at the bottom of the window.

Watchkeeper opens the patch notes automatically once for each new version it finds. Choose Later to keep playing. Update available stays at the bottom of the window so you can return to the notes. Watchkeeper downloads and installs the update only after you confirm.

If you missed the notes before installing, What's new in Watchkeeper shows them on first launch, even offline. Click Got it to dismiss them. When no newer update is available, Check for updates also shows the notes for the version you're running.

Still on Beta 4? Look for Update available at the bottom of the window or click Check for updates. Automatic patch notes and repeat checks start after you upgrade.

When you're ready, close the game. If Watchkeeper closes too, reopen it from Start. Click Update available, choose Download & Install Update and confirm. Keep the game closed until Watchkeeper verifies the download and restarts. Your layouts, pins and settings carry over.

You can upgrade directly from Beta 5 or 6, even if the older app still says mods update separately. On restart, Beta 7 updates the live tracking mod if Setup installed it and it’s still present, enabled and unmodified.

Save-only installs stay save-only. The updater leaves UE4SS, automatic launch, other mods and manually installed or edited scripts unchanged. If the game reopened or a program locked the tracking script, close it and retry when prompted.

Custom builds and the Node.js viewer only check when you click Check for updates. If asked, paste the project's public GitHub address and choose Check and save.

If the install button is missing, download the latest Setup EXE. You can also use Setup to enable live tracking, repair missing files, install UE4SS or change automatic launch. Close the game and Watchkeeper before running Setup. Back up custom scripts before switching to a Setup-managed installation. If download verification fails, check the release and its checksum before retrying.
https://github.com/DirtNasty1/Watchkeeper/releases

OPTIONAL NODE.JS VIEWER
Extract the source ZIP. Follow README.md to restore the decoder and build the optional mod. In the project folder, double-click Start Watchkeeper.cmd. Move the viewer to your second monitor. Leave the command window open while you play. Closing that window ends syncing. If the viewer doesn't open, use http://127.0.0.1:47637 in Edge or Chrome while the launcher runs.

SAVE TRACKING
Watchkeeper follows the newest manual or automatic save. Use the top-right status button to select a slot. The app checks every second and reads changed files. It never writes to your saves. Discoveries and explored water refresh on save. Position, inventory, quests, objective counters and vessel readings use the selected save when their live source is missing. After loading a different world, check that the selected save matches. Live readings always follow the current game. Disable live tracking in Game connection to review older saves.

LIVE TRACKING (optional, experimental)
Back up any existing saves. Close the game and Watchkeeper and run Setup.
1. Select Live tracking, Open Watchkeeper with the game, or both. Setup checks your Steam libraries. Use Choose game file only if it cannot find the game.
2. Setup reuses an existing compatible UE4SS loader. If missing, select Install UE4SS 4.0.0 with Watchkeeper. Setup includes the loader and installs it in the game folder only with your permission. Continue without UE4SS switches off both game features and keeps save tracking.
3. Click Install or Apply changes. Start the game and load your world. Click the top-right status button in Watchkeeper. Connected under Live tracking confirms position. Check each reading for Live or Saved.

In Game connection, choose a specific slot to see only its saved readings. Choose Latest manual or autosave to resume live tracking if enabled. When Watchkeeper cannot match the live inventory to the save, it keeps the sources separate. The game save time appears when available. File modified refers to the file on disk.

With Latest, a box course can follow the same box into an autosave. When the target is unavailable, the course pauses. If the newest save fails to load, live navigation continues while storage and quests keep the last readable snapshot.

If Game connection reports a loader error, check that UE4SS supports your game build. You can use Watchkeeper without mods while you troubleshoot.

The bridge can send up to ten position and heading readings per second while moving. Resource, quest and inventory checks run about every two seconds when available. The bridge writes watchkeeper.json and watchkeeper-inventory.json under %LOCALAPPDATA%\Voyage\Saved. The viewer ignores stale readings and inventory from a different play session.

UNINSTALL
Close the game and Watchkeeper. In Windows Settings, open Apps, then Installed apps. Find Watchkeeper and choose Uninstall. Your saves and Watchkeeper settings stay on your PC. The shared UE4SS loader stays installed.

DASHBOARD

Open the gear at the top right of Chart to switch themes. Dark Helm is the default for Beta 11. Choose Classic to use the original interface and recover any earlier layouts. Each theme remembers a separate layout for Sailing, Aboard and Explore. Both themes share pins, notes and tracking settings.

In Sailing, compare the heading line with the orange course and watch speed, fuel and battery readings. The chart contours are decorative. In Aboard, search Ship storage and select a result to highlight its approximate position on the deck plan. Clear a search from Box locator even if you removed Ship storage. In Explore, sort the backpack by name or quantity and follow the return compass. The arrow points toward your ship as you turn, even on a north-up chart. Straight up means the ship is ahead. The bearing is measured clockwise from north. If your heading is unavailable, the compass uses north at the top.

In Dark Helm, open Edit layout and then Panel library. Click a preview to add it or drag it onto the grid. Use the minus button to remove a panel. The chart is required. Turn off Snap to grid for finer adjustments. Only Save layout writes changes.
Open Chart and choose Overview if a location or quest is open. Auto switches the side panel as you play. Pick a view to hold it open, then select Auto to resume switching. Estimated views use position or movement when the game cannot confirm deck or helm status.

  Sailing   See vessel readings, navigation and nearby locations.
  Aboard    Choose Boxes and use Locate to see a box on the ship. Select its name to inspect the contents.
  Explore   The chart shrinks to make room for your backpack, objectives, nearby locations and return route. Choose Show both to see the ship and player. Selecting a location or quest expands the chart. Overview returns to the dashboard.

RESERVES
On Chart, select Reserves in Vessel status to compare built-in amounts with the amounts aboard. Select a row for the breakdown by storage size. Select Vessel to return to the gauges. Both themes remember your last tab.

For a separate panel, choose Edit layout > Panel library > Reserves > Save layout. In Classic, choose Panels. Both views use the last loaded save unless Live extras appears. Near a verified boat on build 656598 the updated bridge can read attached 2,000 L diesel and petrol tanks, 500 L petrol barrels and 6 kWh batteries. Boat saved means estimates include saved built-in readings. Other storage types, stale or unconfirmed scans and manual saves use saved readings. Live gauges and alerts work independently. Fill uses rated capacity for supported storage on build 656598. Stripes indicate unknown fill, including extra-large fuel tanks and incomplete readings.

Open Filters to set the smallest storage size to count for each resource. A nearly empty large tank still counts as a large tank. Turn off the built-in tank or battery to see just the extras. These settings apply across views and themes.

Only supported units attached to the boat count, including those on verified platforms and pallets. An amber warning marks a subtotal that excludes missing readings. Hover over the warning or select it to see which readings are missing. Those units may still contain fuel or charge. Maximum capacity and connections cannot be verified from the save.

HUMANS
Select Humans in the top navigation for Lazarus pods and human records from the last loaded save. Amber warnings flag unchilled seeds and missing power. Check rack power, pause state and pod power separately. Estimated seed minutes assume the saved value uses seconds and stay fixed at save time. Check launch requirements in the game.

Growing pods can show a target profession, current scores and processing items. Progress uses the game's estimated duration. Remaining time appears only at normal recorded speed. Both readings stay fixed until the next save, even with live tracking on. Open the completed record for final results.

Delivery records group people by saved delivery time. Open a record for scores, dates and any saved growth ingredients. Committees appears with matched seat assignments. Game counters can differ from the available records. Pod and human numbers follow save order. Times are local.

For a compact view, choose Edit layout > Panel library > Humans > Save layout. In Classic, choose Panels. Choose View all to open the Humans tab.

Choose Join Discord in Setup or the app to open the Watchkeeper invitation. You decide whether to join.

CUSTOM LAYOUTS
Open Chart and choose the view you want to change. Use Edit layout to move the map or another panel. Drag either bottom corner to resize it. Other panels move aside if needed. Scroll down if a panel goes below the window. Use Panels to add or hide information. Each view has its own layout on this device. In Auto, editing stays on the original view until you finish. Shared panels move and resize smoothly when changing views. Enable reduced motion in your system settings to skip animations.

Save layout keeps your changes. Cancel keeps your earlier layout. Undo reverses one edit. Reset followed by Save layout restores this view to its original design. With a panel focused, use arrow keys to move and Shift + arrows to resize. Ctrl+Z undoes, Ctrl+S saves and Esc cancels. To resume automatic view switching after manually selecting a view, choose Auto.

CHART CONTROLS
Right-click to add a pin. You can give several pins the same name. Search for the full name or open Logbook and use the grid coordinates to tell them apart. Pressing Delete on a selected personal pin immediately removes it and its notes. The Delete pin button asks for confirmation. Your existing pins keep their notes, visited and cleared flags, and active course. Deleting a pin only clears the course if it leads to that pin.

Drag to pan, scroll to zoom, F to follow your player, / to search, Esc to return. Search by name or enter X, Y. Right-click to drop a custom pin. The region selector switches between Open Sea and Frozen Sea. The map layers button controls markers, trail, names and the explored area. Two nearby markers may overlap at low zoom. Search or zoom in to select either. The cyan shading represents explored water. Contours are softened edges of those saved cells. Open the navigation menu on the map to choose Auto, Player, Boat or 8×8. Auto switches at the helm when driving status is available. Otherwise it estimates from movement. Heading follows the bow in boat mode when available. Course means direction of travel is being used. Enable Rotate chart with heading to keep your direction up. Travel history is stored locally for up to 12,000 sampled points. Use the same menu to stop recording or Logbook to review or clear it.

With the Beta 5 live tracking mod or later, Auto uses a rotating truck icon and shows speed in km/h while you drive the Surface Runner (8×8). With an older live mod, select 8×8 for an estimate based on player movement. The marker follows your direction of travel, including when reversing. Choose Auto again when you get out.

Choose a location or a quest and select Set course. The route is a straight line in Watchkeeper. Coordinates are approximate, with east +X and south +Y. 1 unit = 100 m. Use the in-game gate to cross between regions. Boat speed is in knots. ETA assumes a steady speed. Grid includes connected modules, Boat uses the total reported by the vessel and Main covers only the original tank or battery. Saved shows the selected save's value. Choose Alerts to change warning levels and enable sounds for live readings. Find fuel points to the nearest refuel outpost. Its remaining stock is unknown.

STORAGE
Inventory icons are original Watchkeeper illustrations. Related salvage variants can share an icon. Items the app does not recognize get a crate icon and keep their name and quantity.

Search All items for combined quantities by location. Backpack shows what you carry. Select a box name for its contents. Use Show on chart for a shore box or to see the general area on the world chart.

The All boxes total includes every box under Ship. If you see 11 under Ship and 29 under All boxes, Watchkeeper has located 11 of your 29 boxes aboard. Ship storage recognizes small boxes and stacks. Watchkeeper uses a loose box's position relative to the deck to estimate whether it's aboard.

Choose Locate on ship beside a box in All items, Ship or All boxes. The selected box is gold. Face the bow to read the plan with port on the left and starboard on the right. Distances use the ship's reference point. The side view shows the bow on the right. A nearby player marker in mint shows your last known position. Heights are approximate. Check the upper or lower cue for boxes close together. Back to storage keeps your search.

Live match means the latest readings agree with the saved attachment. Live estimate uses recent box and ship positions. Saved position uses the box's attachment to the ship. Saved estimate uses its world position with the boat in the same save. During travel the diagram may use saved positions even when counts update live. If you moved a box, stop the ship for a fresh reading or save again.

Live indicates a current reading for that box or backpack. Saved uses the selected save when the mod cannot read a container, including distant or unloaded boxes. Live + saved totals may combine different times, especially after item transfers. Check the source breakdown. A saved box position can be out of date even with live contents. Capacity bars need a known slot or weight limit. Otherwise look for occupied slots or Capacity unknown.

Storage shows custom names as entered and uses the container type for unnamed boxes. Matching names are allowed. Ship positions are approximate and use the same coordinates as the locator. The updated bridge checks for new boxes every four seconds and reads known boxes every two seconds.

If the live feed sees only your backpack before any boxes match, All items shows saved stock. Check Backpack separately for live items. When live boxes disagree with the save, Storage uses live readings only. Turn off live tracking to review the saved boxes. Box IDs help match readings, but the live feed cannot confirm which world is loaded.

QUESTS & LOGBOOK
Pin a quest from its detail view to keep it on the chart. Check the Live or Saved label for the source of the objective counts. Discovered places without a confirmed chart match are listed in the logbook only. Some titles come from internal IDs. Guide steps, visit checks, loot status, pins and notes are personal reminders, stored across slots in this browser's local storage. Clearing that storage deletes reminders. Saved task counters use the game's own numbering. Quest guides are suggested routes, and can contain spoilers. Seats of Care is an inferred match for the HabitatCommittee ID. Recorded stats can include other slots.

SETTINGS & TESTS
For local overrides, copy settings.example.json to settings.json and enter absolute paths with forward slashes. "saves" points to SaveGames or a slot directory, "game" to the outer Voyage folder, "feed" to a compatible Watchkeeper JSON file. Leave blanks for auto detection. Restart after changes. Local server listens on 127.0.0.1 only. The live file uses epoch seconds and Unreal centimeters. Example
{"at":1700000000,"player":{"x":500000,"y":-120000,"z":200,"yaw":30},"boat":{"x":501000,"y":-120000,"z":100}}
Use a current timestamp for testing. Inventory uses watchkeeper-inventory.json beside the position file and requires a matching session. Run the test-*.cjs scripts with Node for local checks. Run node build-bridge.cjs after editing bridge.lua, boat.lua, quests.lua or inventory.lua, then install the generated optional bridge again with the game closed.

Unofficial fan tool, not affiliated with Channel 37. Original interface and illustrations. Reference coordinates and guide sources are listed in ports.js.
https://thelastcaretaker.game/support/
https://thelastcaretakergame.org/guides/map-locations
https://docs.ue4ss.com/guides/creating-a-lua-mod.html
