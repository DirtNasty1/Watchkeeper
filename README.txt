WATCHKEEPER  |  The Last Caretaker
Windows companion, beta

For the Windows ZIP, extract the files and copy the Watchkeeper folder to %LOCALAPPDATA%\Programs. Keep the application files together and open Watchkeeper.exe. The desktop app uses Microsoft Edge WebView2.

UPDATES
Select Check for updates at the bottom of Watchkeeper. Published builds already know where to check. If the app asks for a link, paste the trusted project's public GitHub address and choose Check and save. No login is needed. The viewer only checks when asked. You can keep playing while a new version is available.

Read the notes, then select Download Windows ZIP to open the download in your browser. Close Watchkeeper and the game. Extract the ZIP, then copy the files inside the new Watchkeeper folder into the existing app folder. Replace the matching files. Leave your viewer profile and game saves alone. If you use the optional mods, follow the release notes for those folders too. Reopen the app and check the installed version.

OPTIONAL NODE.JS VIEWER
Extract the source ZIP. Follow README.md to restore the decoder and build the optional mod. In the project folder, double-click Start Watchkeeper.cmd. Move the viewer to your second monitor. Leave the command window open while you play. Closing that window ends syncing. If the viewer doesn't open, use http://127.0.0.1:47637 in Edge or Chrome while the launcher runs.

SAVE TRACKING
Watchkeeper follows the newest manual or automatic save. Use the top-right status button to select a slot. The app checks every second and reads changed files. It never writes to your saves. Discoveries and explored water refresh on save. Position, inventory, quests, objective counters and vessel readings use the selected save when their live source is missing. After loading a different world, check that the selected save matches. Live readings always follow the current game. Disable live tracking in Game connection to review older saves.

LIVE TRACKING (optional, experimental)
The optional Watchkeeper mod requires a working, compatible UE4SS installation. If the connection panel reports a fatal loader error, get the game-specific version for your build first, then verify you can load a game with that loader. The launcher does not install or replace UE4SS.
https://www.nexusmods.com/thelastcaretaker/mods/4?tab=files

Back up your saves before using mods. Close the game. Copy the whole optional\Watchkeeper folder into the game's Voyage\Binaries\Win64\ue4ss\Mods folder. In a standard Steam library the final script path is
steamapps\common\Voyage\Voyage\Binaries\Win64\ue4ss\Mods\Watchkeeper\Scripts\main.lua
Keep enabled.txt next to Scripts. If your loader requires explicit activation, add Watchkeeper : 1 to its Mods\mods.txt once. Restart the game and load your world. Check Game connection for individual sources. Live position only confirms that your position is updating.

The bridge can send up to ten position and heading readings per second while moving. Resource, quest and inventory checks run about every two seconds when available. The bridge writes watchkeeper.json and watchkeeper-inventory.json under %LOCALAPPDATA%\Voyage\Saved. The viewer ignores stale readings and inventory from a different play session.

To remove the bridge, close the game and remove only the Watchkeeper mod folder and its activation line if added. WatchkeeperAutoOpen is optional and starts the desktop edition from %LOCALAPPDATA%\Programs\Watchkeeper.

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
