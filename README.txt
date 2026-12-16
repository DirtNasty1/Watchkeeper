WATCHKEEPER  |  The Last Caretaker
Windows companion, beta

INSTALL
1. Download Watchkeeper-Setup-0.1.0-beta.4.exe under Assets.
   https://github.com/DirtNasty1/Watchkeeper/releases/tag/v0.1.0-beta.4
2. Close The Last Caretaker and Watchkeeper, then run Setup. The default installation reads your saves without any mods. For live tracking or automatic launch, see the optional steps below.
3. Choose Install, then Launch Watchkeeper. Start a new game or load a world and check Save source using the top-right status button.

No saves yet? You can install Watchkeeper first. Save once in the game or wait for an autosave. Watchkeeper detects it automatically. With live tracking enabled, your position can appear as soon as the world loads.

Setup installs for your Windows account and adds a Start menu entry. You can turn off Create a desktop shortcut. If needed, select Get WebView2 to install Microsoft's runtime.
https://developer.microsoft.com/microsoft-edge/webview2/

FEEDBACK
Choose Feedback, then Report a bug or Suggest a feature. Enter a summary and details. Open on GitHub sends the draft and app version to GitHub. Sign in there, review and submit to post it publicly. You can also use Copy for Discord, then paste and send the draft yourself. Keep personal information and save files out of public reports.

UPDATES
The official Windows app checks GitHub releases, including betas, once in the background each time Watchkeeper opens, even when it starts with the game. You can also click Check for updates at the bottom of the window.

When a newer Windows release is available, the button changes to Update available. Click it to read the release notes. You can keep playing. Nothing downloads or installs until you confirm.

When you're ready, close the game. If Watchkeeper closes too, reopen it from Start. Click Update available, choose Download & Install Update and confirm. Leave Watchkeeper open while it verifies the download. The app restarts with your layouts, pins and settings intact.

Custom builds and the Node.js viewer only check when you click Check for updates. If asked, paste the project's public GitHub address and choose Check and save.

For an older version without this button, or if the release notes call for a mod update, download the new Setup EXE. Close the game and Watchkeeper, then run Setup again. If verification fails, check the release and its checksum before retrying.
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

If Game connection reports a loader error, check that UE4SS supports your game build. You can use Watchkeeper without mods while you troubleshoot.

The bridge can send up to ten position and heading readings per second while moving. Resource, quest and inventory checks run about every two seconds when available. The bridge writes watchkeeper.json and watchkeeper-inventory.json under %LOCALAPPDATA%\Voyage\Saved. The viewer ignores stale readings and inventory from a different play session.

UNINSTALL
Close the game and Watchkeeper. In Windows Settings, open Apps, then Installed apps. Find Watchkeeper and choose Uninstall. Your saves and Watchkeeper settings stay on your PC. The shared UE4SS loader stays installed.

DASHBOARD
Open Chart and choose Overview if a location or quest is open. Auto switches the side panel as you play. Pick a view to hold it open, then select Auto to resume switching. Estimated views use position or movement when the game cannot confirm deck or helm status.

  Sailing   See vessel readings, navigation and nearby locations.
  Aboard    Choose Boxes and use Locate to see a box on the ship. Select its name to inspect the contents.
  Explore   The chart shrinks to make room for your backpack, objectives, nearby locations and return route. Choose Show both to see the ship and player. Selecting a location or quest expands the chart. Overview returns to the dashboard.

CUSTOM LAYOUTS
Open Chart and choose the view you want to change. Use Edit layout to move the map or another panel. Drag either bottom corner to resize it. Other panels move aside if needed. Scroll down if a panel goes below the window. Use Panels to add or hide information. Each view has its own layout on this device. In Auto, editing stays on the original view until you finish. Shared panels move and resize smoothly when changing views. Enable reduced motion in your system settings to skip animations.

Save layout keeps your changes. Cancel keeps your earlier layout. Undo reverses one edit. Reset followed by Save layout restores this view to its original design. With a panel focused, use arrow keys to move and Shift + arrows to resize. Ctrl+Z undoes, Ctrl+S saves and Esc cancels. To resume automatic view switching after manually selecting a view, choose Auto.

CHART CONTROLS
Drag to pan, scroll to zoom, F to follow your player, / to search, Esc to return. Search by name or enter X, Y. Right-click to drop a custom pin. The region selector switches between Open Sea and Frozen Sea. The map layers button controls markers, trail, names and the explored area. Two nearby markers may overlap at low zoom. Search or zoom in to select either. The cyan shading represents explored water. Contours are softened edges of those saved cells. Use the Player or Boat menu to select Auto, Player, or Boat. Auto switches at the helm when driving status is available. Otherwise it estimates from movement. Heading follows the bow in boat mode when available. Course means direction of travel is being used. Enable Rotate chart with heading to keep your direction up. Travel history is stored locally for up to 12,000 sampled points. Use the same menu to stop recording or Logbook to review or clear it.

Choose a location or a quest and select Set course. The route is a straight line in Watchkeeper. Coordinates are approximate, with east +X and south +Y. 1 unit = 100 m. Use the in-game gate to cross between regions. Boat speed is in knots. ETA assumes a steady speed. Grid includes connected modules, Boat uses the total reported by the vessel and Main covers only the original tank or battery. Saved shows the selected save's value. Choose Alerts to change warning levels and enable sounds for live readings. Find fuel points to the nearest refuel outpost. Its remaining stock is unknown.

STORAGE
Search All items for combined quantities by location. Ship lists boxes attached to the vessel. Boxes includes all known containers. Backpack shows what you carry. Select a box name for its contents. Use Show on chart for a shore box or to see the general area on the world chart.

Choose Locate on ship beside a box in All items, Ship or Boxes. The selected box is gold. Face the bow to read the plan with port on the left and starboard on the right. Distances use the ship's reference point. The side view shows the bow on the right. A nearby player marker in mint shows your last known position. Heights are approximate. Check the upper or lower cue for boxes close together. Back to storage keeps your search.

Live match means the latest readings agree with the saved attachment. Live estimate uses a recent reading while the ship is nearly stationary. Saved position uses the box's attachment to the ship. Saved estimate uses its world position with the boat in the same save. During travel the diagram may use saved positions even when counts update live. If you moved a box, stop the ship for a fresh reading or save again.

Live indicates a current reading for that box or backpack. Saved uses the selected save when the mod cannot read a container, including distant or unloaded boxes. Live + saved totals may combine different times, especially after item transfers. Check the source breakdown. A saved box position can be out of date even with live contents. Capacity bars need a known slot or weight limit. Otherwise look for occupied slots or Capacity unknown.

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
