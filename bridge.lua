-- Watchkeeper for The Last Caretaker. All world coordinates are in UE cm.
-- Outputs are local Watchkeeper snapshots only. No game data is changed.
local function log(message)
    print("[Watchkeeper] " .. message .. "\n")
end

local loaded, UEHelpers = pcall(require, "UEHelpers")
if not loaded or type(UEHelpers) ~= "table" or type(UEHelpers.GetPlayerController) ~= "function" then
    log("Cannot load UEHelpers.GetPlayerController. Check ue4ss\\Mods\\shared\\UEHelpers.")
    return
end
local appdata = os and os.getenv and os.getenv("LOCALAPPDATA")
if not appdata or appdata == "" or not os.time or not io or not io.open then
    log("Local AppData or Lua file I/O is unavailable. Position export is disabled.")
    return
end
local output = appdata .. "\\Voyage\\Saved\\watchkeeper.json"
local inventoryPath = appdata .. "\\Voyage\\Saved\\watchkeeper-inventory.json"
local function valid(obj)
    return obj and obj:IsValid()
end

-- Format individual numbers to keep JSON valid under comma-decimal locales.
local function decimal(n)
    if type(n) ~= "number" or n ~= n or math.abs(n) >= math.huge then return nil end
    return (string.format("%.3f", n):gsub(",", "."))
end

-- The build script inlines the isolated samplers at this marker.
-- @collectors

local function quote(s)
    s = s:gsub('[%z\1-\31\\"]', function(c)
        return string.format("\\u%04x", string.byte(c))
    end)
    return '"' .. s .. '"'
end
local function encode(v, depth, array)
    if depth > 6 then error("Oversized snapshot") end
    local kind = type(v)
    if kind == "number" then
        if v % 1 == 0 and math.abs(v) < 1e12 then return string.format("%.0f",v) end
        return decimal(v) or "null"
    end
    if kind == "string" then return quote(v) end
    if kind == "boolean" then return tostring(v) end
    if kind ~= "table" then return "null" end
    local pieces = {}
    if array then
        for _, item in ipairs(v) do pieces[#pieces+1] = encode(item, depth+1, false) end
        return "[" .. table.concat(pieces,",") .. "]"
    end
    for key, val in pairs(v) do
        pieces[#pieces+1] = quote(key) .. ":" .. encode(val, depth+1, key == "tasks" or key == "items" or key == "backpack" or key == "boxes")
    end
    return "{" .. table.concat(pieces,",") .. "}"
end
local shown, nextQuestCheck, questText, lastWorld, session = {}, 0, nil, nil, os.time()
local function safePart(label, asArray, sampler, ...)
    local ok, value = pcall(sampler, ...)
    if ok and value == nil then return nil end
    if ok then ok,value = pcall(encode,value,1,asArray) end
    if ok and #value < 500000 then return value end
    if not shown[label] then
        log(label .. " unavailable. " .. tostring(value):gsub("[\r\n]+"," "):sub(1,160))
        shown[label] = true
    end
end

-- Store cargo separately so a large manifest is never rewritten on a turn.
-- Session and age are checked in both viewers. On failure, old data expires.
local nextManifest, manifestSession = 0, nil
local function inventoryTick(controller,pawn,world,barge,now)
    if manifestSession == session and now < nextManifest and now >= nextManifest-2 then return end
    manifestSession, nextManifest = session, now + 2
    local inventory = collectInventory(controller,pawn,world,barge,now)
    if type(inventory) ~= "table" then return end
    inventory.at, inventory.session = now, tostring(session)
    if collectReserves and barge and inventory.boat then
        local ok, sample = pcall(collectReserves,barge,world,now,session)
        if ok then inventory.reserves = sample end
    end
    local bytes = encode(inventory,1,false)
    if #bytes >= 1048576 then error("Inventory snapshot too large") end
    local handle = io.open(inventoryPath, "wb")
    if not handle then error("Inventory output unavailable") end
    local sent = handle:write(bytes .. '\n')
    local closed = handle:close()
    if not sent or not closed then error("Incomplete inventory snapshot") end
end

local function position(actor, includeYaw)
    local point = actor:K2_GetActorLocation()
    local x, y, z = decimal(point.X), decimal(point.Y), decimal(point.Z)
    if not x or not y or not z then return end
    local fields = '{"x":' .. x .. ',"y":' .. y .. ',"z":' .. z
    if includeYaw then
        local ok, yaw = pcall(function() return decimal(actor:GetControlRotation().Yaw) end)
        if ok and yaw then fields = fields .. ',"yaw":' .. yaw end
    end
    return fields .. '}'
end

-- Look up the stock barge on the game thread. Never retain actor references
-- across ticks, especially when loading a save or travelling between worlds.
local nextBoatCheck = 0
local function boatPosition(world, now)
    if now < nextBoatCheck then return end
    nextBoatCheck = now + 8  -- back off when the actor is unloaded
    local boat = FindFirstOf("BP_Boat_Barge_C")
    if not valid(boat) then return end
    local boatWorld = boat:GetWorld()
    if not valid(boatWorld) or boatWorld:GetFullName() ~= world:GetFullName() then return end
    local point = position(boat, false)
    if point then nextBoatCheck = now end
    return point, boat
end

-- Keep object names, never Unreal objects, across ticks. UEHelpers does a
-- full controller scan. Limit that and barge discovery to one per second.
local controllerName, bargeName, scanAt, lastPose, seq = nil, nil, nil, nil, 0
local active = "Position export active."
local function named(full)
    if not full then return end
    local path = full:match("^[^ ]+ (/.+)$")
    if not path then return end
    local ok, obj = pcall(StaticFindObject, path)
    if ok and valid(obj) and obj:GetFullName() == full then return obj end
end
-- Only cache serialized values between slow ticks. The helm widget can freeze.
local skyJson
local function skyFrame(worldName)
    local skies=FindAllOf("Ultra_Dynamic_Sky_Voyage_C") or {}
    if #skies>12 then return end
    local sky
    for _,candidate in ipairs(skies) do
        if valid(candidate) and candidate:GetWorld():GetFullName():lower()==worldName then
            if sky then return end
            sky=candidate
        end
    end
    if not sky then return end
    local t=sky["Time of Day"]
    if type(t)~="number" or not (t>=0 and t<=2400) then return end
    local minute=math.floor(t*0.6)%1440
    local result=string.format(',"gameTime":"%02d:%02d"',math.floor(minute/60),minute%60)
    for _,body in ipairs({"Sun","Moon"}) do
        local ok,z=pcall(function() return sky["Cached "..body.." Vector"].Z end)
        if ok and type(z)=="number" and z>=-1 and z<=1 then
            result=result..string.format(',"%sZ":%s',body:lower(),(string.format('%.6f',z):gsub(',', '.')))
        end
    end
    return result
end
local function sample()
    local now = os.time()
    local fast = scanAt == now
    local controller
    if fast then
        if not controllerName then return lastPose and active or nil end
        controller = named(controllerName)
        if not controller then
            -- Fall back to the next slow tick if an actor is unloading.
            controllerName = nil
            return active
        end
    else
        scanAt, controllerName, bargeName, lastPose = now, nil, nil, nil
        controller = UEHelpers.GetPlayerController()
    end
    if not valid(controller) then return end
    local pawn = controller.Pawn
    if not valid(pawn) then return end
    local world = pawn:GetWorld()
    if not valid(world) then return end
    local name = world:GetFullName():lower()
    if name:find("menu", 1, true) then return end
    local player = position(pawn, true)
    if not player then return "Player location is invalid. Retrying." end
    if fast and lastWorld ~= name then return end
    if lastWorld ~= name then
        session, lastWorld, nextQuestCheck, nextBoatCheck, questText = now, name, 0, 0, nil
    end
    local ok, boat, actor
    if fast then
        if bargeName then
            actor = named(bargeName)
            if not actor or actor:GetWorld():GetFullName():lower() ~= name then
                controllerName = nil
                return active
            end
            ok, boat = pcall(position, actor, false)
            if not ok or not boat then return active end
        end
    else
        ok, boat, actor = pcall(boatPosition, world, now)
    end
    local json = ',"player":' .. player
    local idle = not (ok and boat) and player:find('"x":0.000,"y":0.000,"z":0.000',1,true)
    if idle then
        skyJson=nil
    elseif not fast then
        local readOk,value=pcall(skyFrame,name)
        skyJson=readOk and value or nil
    end
    if skyJson then json=json .. skyJson end
    if not idle then
        local runner = safePart("Surface Runner", false, collectRunner, controller, pawn, world)
        if runner then json = json .. ',"runner":' .. runner end
    end
    if ok and boat then
        json = json .. ',"boat":' .. boat
        local extra = safePart("Vessel", false, collectBoat, actor,controller,pawn,now)
        if extra then json = json .. ',"vessel":' .. extra end
    end
    if fast and json == lastPose then return active end
    lastPose = json
    -- Never walk gameplay data on the zero-valued pawn at the title screen.
    if idle then
        nextQuestCheck, nextBoatCheck, questText = 0, 0, nil
    elseif not fast then
        local success, reason = pcall(inventoryTick,controller,pawn,world,(ok and boat) and actor or nil,now)
        if not success and not shown.inventory then
            log("Inventory unavailable. " .. tostring(reason):gsub("[\r\n]+"," "):sub(1,170))
            shown.inventory = true
        end
        controllerName = controller:GetFullName()
        if ok and boat then bargeName = actor:GetFullName() end
        if now >= nextQuestCheck or now < nextQuestCheck-3 then
            nextQuestCheck = now + 2
            questText = safePart("Quest list", true, collectQuests, controller,pawn,now)
        end
    end
    seq = seq + 1
    json = '{"at":' .. now .. ',"seq":' .. seq .. ',"session":"' .. session .. '"' .. json
    if questText then json = json .. ',"quests":' .. questText end
    local file, _, code = io.open(output, "wb")
    if not file then
        return "Cannot write watchkeeper.json in Voyage\\Saved. I/O error " .. tostring(code or "unknown") .. "."
    end
    local wrote = file:write(json .. '}\n')
    local closed = file:close()
    if not wrote or not closed then return "Could not finish writing the position." end
    if fast and not shown.fast then
        log("Subsecond movement export active.")
        shown.fast = true
    end
    return active
end

local function summary(err)
    return tostring(err):gsub("[\r\n]+", " "):sub(1, 240)
end

local lastMessage
local function tick()
    local ok, result = pcall(sample)
    local message = ok and (result or "Waiting for a player.") or ("Position unavailable. Retrying. " .. summary(result))
    if message ~= lastMessage then
        log(message)
        lastMessage = message
    end
end

if type(LoopInGameThreadWithDelay) == "function" then
    local ok, handle = pcall(LoopInGameThreadWithDelay, 100, tick)
    if ok then
        log("Game-thread motion timer started (100 ms). Waiting for the first sample.")
    else
        log("Game-thread timer failed. " .. summary(handle))
    end
elseif type(LoopAsync) == "function" and type(ExecuteInGameThread) == "function" then
    -- Legacy UE4SS. Keep only one pending sample when the game is paused.
    local pending = false
    LoopAsync(100, function()
        if not pending then
            pending = true
            ExecuteInGameThread(function()
                pending = false
                tick()
            end)
        end
        return false
    end)
else
    log("No supported UE4SS timer is available.")
end
