-- Insert after the local log() helper. Called on the game thread.
-- Keep only strings, numbers and booleans between ticks, never Unreal objects.
local boatDebug = true -- Set false after checking one session with this game build.
local boatReported, boatMessages = {}, 0
local function boatTrace(key, text)
    if not boatDebug or boatReported[key] or boatMessages >= 18 then return end
    boatReported[key], boatMessages = true, boatMessages + 1
    log("Barge " .. text:sub(1, 520))
end

local function boatTry(key, fn, ...)
    local ok, value = pcall(fn, ...)
    if ok then return value end
    boatTrace("err-" .. key, key .. " unavailable. " .. tostring(value):gsub("[\r\n]+", " "):sub(1, 120))
    return nil
end

local function boatNumber(x)
    return type(x) == "number" and x == x and math.abs(x) < math.huge
end
local function boatValid(obj)
    return obj ~= nil and obj:IsValid()
end
local function boatIdentity(obj)
    if boatValid(obj) then return obj:GetFullName() end
end

-- Inspect only the local driver, their vehicle, the barge and its modules.
-- Allowlisted method names are not sufficient to call a game-specific getter.
-- Require the matching return shape and parameter list on this exact class.
local boatWatch = {
    GetDriver=true, GetPossessedVehicle=true, GetFuelModuleComponent=true,
    GetMainPowerModuleComponent=true, GetResourceAmount=true, GetMaxResourceAmount=true,
    GetModuleGroupTotalResourceAmount=true, GetModulesInSameGrid=true, GetResources=true,
    GetModuleMaxResources=true, GetModuleResourcesAvailable=true, GetTotalResourcesAmountForType=true,
    GetModuleGroupTotalResourceConsumption=true, GetResourcesDelta=true, GetTotalResourceConsumption=true
}
local boatFields = {
    Driver=true, PossessedVehicle=true, FuelModuleComponent=true, MainPowerModuleComponent=true, ModuleComponent=true,
    Resources=true, MaxResources=true
}
local boatMeta = {}
local function boatPropKind(prop)
    local kind = prop:GetFullName():match("^([%w_]+Property)%s")
    if not kind then kind = prop:GetClass():GetFName():ToString() end
    return (kind:gsub("^F(%u)", "%1"):gsub("Property$", ""))
end
local function boatDescribe(obj)
    local cls = obj:GetClass()
    local name = cls:GetFullName()
    if boatMeta[name] then return boatMeta[name] end
    local methods, fields, lines = {}, {}, {}
    -- If a reflection callback fails on this build, suppress repeated class
    -- walks for the rest of the session. Core movement remains independent.
    boatMeta[name] = {methods={}, fields={}}
    for _ = 1, 16 do
        if not boatValid(cls) then break end
        cls:ForEachFunction(function(fn)
            local k = fn:GetFName():ToString()
            if not boatWatch[k] or methods[k] then return end
            local args, result, inner = {}, nil, nil
            fn:ForEachProperty(function(p)
                local param, kind = p:GetFName():ToString(), boatPropKind(p)
                if param == "ReturnValue" then
                    result = kind
                    if k == "GetModulesInSameGrid" and kind == "Array" then
                        inner = boatTry("grid element", function() return boatPropKind(p:GetInner()) end)
                    end
                else args[#args + 1] = param .. "/" .. kind end
            end)
            local flags = fn:GetFunctionFlags()
            -- Never call static or network functions. Ignore unfamiliar signatures.
            if type(flags) == "number" and (flags & 0x2040) == 0 then
                methods[k] = {args=args, result=result, inner=inner}
            end
            lines[#lines + 1] = k .. "(" .. table.concat(args, ",") .. ")->" .. tostring(result)
        end)
        cls:ForEachProperty(function(p)
            local k = p:GetFName():ToString()
            if boatFields[k] and not fields[k] then
                fields[k] = boatPropKind(p)
                lines[#lines + 1] = k .. "/" .. fields[k]
            end
        end)
        cls = cls:GetSuperStruct()
    end
    local info = {methods=methods, fields=fields}
    boatMeta[name] = info
    local label = name:match("([^./ ]+)$") or "class"
    for i = 1, math.max(1, #lines), 5 do
        local part = #lines > 0 and table.concat(lines, " ", i, math.min(#lines, i+4)) or "No matching getters."
        boatTrace(name .. i, label .. " " .. part)
    end
    return info
end

-- UE4SS resolves UFunctions via the object. Supply self just as obj:Getter() does.
local function boatCall(obj, name, ...)
    return obj[name](obj, ...)
end
local function boatObject(obj, name, property)
    if not boatValid(obj) then return nil, false end
    local info = boatDescribe(obj)
    local method = info.methods[name]
    local function objectType(k) return k == "Object" or k == "ObjectPtr" end
    if method and objectType(method.result) and #method.args == 0 then
        return boatCall(obj, name), true
    end
    if objectType(info.fields[property]) then return obj[property], true end
    return nil, false
end
local function boatDriving(boat, controller, pawn)
    local target = boatIdentity(boat)
    if not target then return end
    if boatIdentity(pawn) == target then return true end
    local known = false
    for _, actor in ipairs({pawn, controller}) do
        local vehicle, supported = boatObject(actor, "GetPossessedVehicle", "PossessedVehicle")
        if supported then
            if boatIdentity(vehicle) == target then return true end
            known = true
        end
    end
    local driver, supported = boatObject(boat, "GetDriver", "Driver")
    if supported then
        local id = boatIdentity(driver)
        if id and (id == boatIdentity(pawn) or id == boatIdentity(controller)) then return true end
        known = true
    end
    if known then return false end
end

-- Enum ordinals may change. Resolve Diesel and Electricity by name, never by index.
local boatTypes, boatNextEnum = {}, 0
local function boatEnum(now)
    if now < boatNextEnum or (boatTypes.Diesel and boatTypes.Electricity and boatTypes.Petrol) then return end
    boatNextEnum = now + 30
    local enum = StaticFindObject("/Script/Voyage.EModuleResourceType")
    if not boatValid(enum) then
        boatTrace("noenum", "EModuleResourceType is not loaded.")
        return
    end
    enum:ForEachName(function(key, value)
        local id = key:ToString():match("([^:]+)$")
        if (id == "Diesel" or id == "Electricity" or id == "Petrol") and type(value) == "number" then
            boatTypes[id] = value
        end
    end)
    boatTrace("enum", "Resource IDs Diesel=" .. tostring(boatTypes.Diesel)
        .. " Electricity=" .. tostring(boatTypes.Electricity))
end

local function boatResourceArg(method)
    if not method or #method.args ~= 1 then return false end
    local label, kind = method.args[1]:match("^([^/]+)/(.+)$")
    if kind ~= "Enum" and kind ~= "Byte" then return false end
    label = label:lower():gsub("^in", "")
    return label == "resourcetype" or label == "resource" or label == "type" or label == "moduleresourcetype"
end
local function boatAmount(module, info, name, id)
    local method = info.methods[name]
    if not boatResourceArg(method) or (method.result ~= "Double" and method.result ~= "Float") then return end
    local value = boatTry(name, boatCall, module, name, id)
    if boatNumber(value) and value >= 0 then return value end
end
local function boatMapAmount(module, info, key, id)
    -- Only use a TMap or a verified no-argument map getter. A missing key
    -- does not establish that the tank is empty.
    local map
    if info.fields[key] == "Map" then
        map = module[key]
    else
        local name = key == "Resources" and "GetResources" or "GetModuleMaxResources"
        local getter = info.methods[name]
        if getter and getter.result == "Map" and #getter.args == 0 then
            map = boatCall(module, name)
        end
    end
    if not map or #map > 128 then return end
    local value
    map:ForEach(function(k, v)
        if k:get() == id then
            local amount = v:get()
            if boatNumber(amount) and amount >= 0 then value = amount end
            return true
        end
    end)
    return value
end

-- A full array of connected modules can supply both amount and capacity.
-- Reject incomplete or oversized results instead of reporting a partial sum.
local function boatGrid(module, info, id)
    local getter = info.methods.GetModulesInSameGrid
    if not getter or getter.result ~= "Array" then return end
    if getter.inner ~= "Object" and getter.inner ~= "ObjectPtr" then return end
    local members
    if boatResourceArg(getter) then members = module:GetModulesInSameGrid(id)
    elseif #getter.args == 0 then members = module:GetModulesInSameGrid() end
    if not members or #members < 1 or #members > 64 then return end
    local total, capacity, seen = 0, 0, {}
    for i = 1, #members do
        local item = members[i]
        local key = boatIdentity(item)
        if not key or seen[key] then return end
        seen[key] = true
        local desc = boatDescribe(item)
        local maximum = boatAmount(item, desc, "GetMaxResourceAmount", id)
        local value = boatAmount(item, desc, "GetResourceAmount", id)
        if not maximum or not value or value > maximum + 0.001 then return end
        total, capacity = total + value, capacity + maximum
    end
    if not seen[boatIdentity(module)] or capacity <= 0 then return end
    if boatNumber(total) and boatNumber(capacity) then
        return {amount=total, maximum=capacity, scope="grid"}
    end
end

local function boatTank(boat, field, resource)
    local module = boatObject(boat, "Get" .. field, field)
    if not boatValid(module) then return end
    local info = boatDescribe(module)
    local id = boatTypes[resource]
    if not id then return end
    local grid = boatAmount(module, info, "GetModuleGroupTotalResourceAmount", id)
    local connected = boatTry("module grid", boatGrid, module, info, id)
    if connected and (not grid or math.abs(grid - connected.amount) < 0.01) then
        return connected
    end
    local amount = boatAmount(module, info, "GetResourceAmount", id)
        or boatTry("Resources", boatMapAmount, module, info, "Resources", id)
    local maximum = boatAmount(module, info, "GetMaxResourceAmount", id)
        or boatTry("MaxResources", boatMapAmount, module, info, "MaxResources", id)
    if maximum and (maximum <= 0 or (amount and amount > maximum + 0.001)) then maximum = nil end
    -- Never display a group amount against one module's capacity.
    if grid and (not amount or grid + 0.001 >= amount) then
        return {amount=grid, scope="grid"}
    end
    if amount then return {amount=amount, maximum=maximum, scope="main"} end
end

-- Build 655540 exposes the readings directly on BP_Boat_Barge_C, without
-- exposing its fuel and power components. Only pair the barge's own getters.
-- Their scope may include connected storage, so never label this as a grid
-- total or combine it with a single component's capacity.
local function boatReadout(boat, resource, baseCapacity)
    local id = boatTypes[resource]
    if id == nil then return end -- Electricity is enum value 0 on this build.
    local info = boatDescribe(boat)
    local available, maximum = info.methods.GetModuleResourcesAvailable, info.methods.GetModuleMaxResources
    if not boatResourceArg(available) or not boatResourceArg(maximum)
        or available.args[1] ~= maximum.args[1] or available.result ~= maximum.result then return end
    local capacity = boatAmount(boat, info, "GetModuleMaxResources", id)
    -- Saved resources use litres and Wh. Reject percentages, missing modules,
    -- and unexpected scales rather than guessing how to convert them.
    if not capacity or capacity < baseCapacity or capacity >= 1e9 then
        boatTrace(resource .. "Capacity", resource .. " barge capacity unavailable or unexpected.")
        return
    end
    local amount = boatAmount(boat, info, "GetModuleResourcesAvailable", id)
    if not amount or amount > capacity + 0.001 then
        boatTrace(resource .. "Amount", resource .. " barge amount unavailable or outside capacity.")
        return
    end
    return {amount=math.min(amount, capacity), maximum=capacity, scope="vessel"}
end

local function readMotion(actor, data)
    data.yaw = boatTry("rotation", function()
        local yaw = actor:K2_GetActorRotation().Yaw
        if boatNumber(yaw) then return yaw end
    end)
    data.speed = boatTry("velocity", function()
        local v = actor:GetVelocity()
        local x, y = v.X, v.Y
        if boatNumber(x) and boatNumber(y) then
            local speed = math.sqrt(x*x + y*y) / 100
            if boatNumber(speed) then return speed end
        end
    end)
end

-- The amphibious 8×8 is a separate actor from the barge. Only report it
-- while controlled by this player. A parked or nearby vehicle is not enough.
local function isRunner(actor, world)
    local id = boatIdentity(actor)
    if not id or not id:match("^BP_Boat_Amphibious_C ") then return false end
    return boatIdentity(actor:GetWorld()) == world:GetFullName()
end
local function localRunner(controller, pawn, world)
    if isRunner(pawn, world) then return pawn end
    for _, source in ipairs({pawn, controller}) do
        local vehicle = boatObject(source, "GetPossessedVehicle", "PossessedVehicle")
        if isRunner(vehicle, world) then return vehicle end
    end
    -- Some seats attach the character without changing the controller's pawn.
    local parent = pawn:GetAttachParentActor()
    if isRunner(parent, world) then
        local driver = boatObject(parent, "GetDriver", "Driver")
        local id = boatIdentity(driver)
        if id and (id == boatIdentity(pawn) or id == boatIdentity(controller)) then return parent end
    end
end
local function collectRunner(controller, pawn, world)
    local actor = localRunner(controller, pawn, world)
    if not actor then return end
    local point = actor:K2_GetActorLocation()
    local x, y, z = point.X, point.Y, point.Z
    if not (boatNumber(x) and boatNumber(y) and boatNumber(z)) then return end
    local data = {x=x, y=y, z=z}
    readMotion(actor, data)
    return data
end

local boatLastID, boatLastAt, boatValues, driverAt, driverState
local function collectBoat(boat, controller, pawn, now)
    local data = {}
    local identity = boatTry("identity", boatIdentity, boat)
    if not identity then return data end
    readMotion(boat, data)
    -- Fast frames need only direction, speed and position. Driver queries
    -- remain at the original cadence, as do the two-second module checks.
    if identity ~= boatLastID or now ~= driverAt then
        driverAt, driverState = now, boatTry("helm", boatDriving, boat, controller, pawn)
    end
    data.driving = driverState
    if identity ~= boatLastID or not boatLastAt or now < boatLastAt or now - boatLastAt >= 2 then
        boatLastID, boatLastAt, boatValues = identity, now, {}
        boatTry("enum", boatEnum, now)
        for _, source in ipairs({
            {"diesel", "FuelModuleComponent", "Diesel", 2000},
            {"battery", "MainPowerModuleComponent", "Electricity", 6000}
        }) do
            local key = source[1]
            local sample = boatTry(key, boatTank, boat, source[2], source[3])
                or boatTry(key .. " readout", boatReadout, boat, source[3], source[4])
            if sample then
                boatValues[key] = sample.amount
                boatValues[key .. "Max"] = sample.maximum
                boatValues[key .. "Scope"] = sample.scope
                boatTrace(key .. sample.scope, key .. " source " .. sample.scope)
            end
        end
    end
    for key, value in pairs(boatValues) do data[key] = value end
    return data
end
