-- Run once when UE4SS loads. No timer, game hooks, or save changes.
-- This is separate from Watchkeeper's position exporter.
local function log(message)
    print("[WatchkeeperAutoOpen] " .. message .. "\n")
end

local function openMap()
    if not os or type(os.execute) ~= "function" then
        log("Launching is unavailable. Use the Watchkeeper desktop shortcut.")
        return
    end
    local home = os.getenv("LOCALAPPDATA")
    if not home or not home:match("^%a:\\[%w%._%-%s\\]+$") then
        log("Cannot resolve the viewer's home directory.")
        return
    end
    local exe = home .. [[\Programs\Watchkeeper\Watchkeeper.exe]]
    local file = io.open(exe, "rb")
    if not file then
        log("Viewer missing. Check the Watchkeeper installation folder.")
        return
    end
    file:close()
    -- Use a fixed, quoted path and return immediately without waiting for
    -- the viewer to exit. The viewer handles repeated launch requests.
    local ok, _, code = os.execute('start "" /b "' .. exe .. '" --game-start')
    if ok == true or ok == 0 then
        log("Viewer launch requested.")
    else
        log("Launch failed with code " .. tostring(code) .. ".")
    end
end

if not pcall(openMap) then log("Cannot launch. Use the Watchkeeper shortcut.") end
