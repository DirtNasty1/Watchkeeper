-- Runs only on the slow, game-thread sampler. Cache names and signatures,
-- never actors, components, structs, or handles into a map.
local collectInventory
do
    local seen, meta = {}, {}
    local function once(key, message)
        if seen[key] then return end
        seen[key] = true
        log("Storage " .. message:sub(1, 650))
    end
    local function try(fn, ...)
        local ok, v = pcall(fn, ...)
        if ok then return v end
        return nil
    end
    local function member(o, key) return o[key] end
    local function field(o, key)
        if o ~= nil then return try(member, o, key) end
        return nil
    end
    local function alive(o) return o:IsValid() end
    local function validObject(o) return o ~= nil and try(alive, o) == true end
    local function fname(o) return o:GetFName():ToString() end
    local function stringValue(v)
        if type(v) == "string" then return v end
        return v:ToString()
    end
    local function number(n) return type(n) == "number" and n >= 0 and n < 1e9 end
    local function integral(n) return number(n) and n % 1 == 0 end
    local function propertyKind(p)
        local k = p:GetFullName():match("^([%w_]+Property)%s") or p:GetClass():GetFName():ToString()
        return (k:gsub("^F(%u)", "%1"):gsub("Property$", ""))
    end
    local obj = {Object=true, ObjectPtr=true}
    local count = {Int=true, Int64=true, UInt32=true, Byte=true}
    local amount = {Float=true, Double=true, Int=true}
    local words = {Text=true, Name=true, Str=true}
    local asset = {Name=true, Object=true, ObjectPtr=true, Struct=true}
    local getters = {
        GetInventory=obj, GetInventoryComponent=obj, GetPlayerInventoryFromPawn=obj,
        GetPlayerInventoryFromActor=obj, FindInventoryFromActor=obj,
        GetItem=obj, GetDataAsset=obj, GetMetadata=obj, GetInventoryItemPrimaryAssetId=asset,
        GetItemData={Struct=true}, GetData={Struct=true}, GetItemCount=count,
        GetItemsMap={Map=true}, GetNumOccupiedSlots=count, GetTotalNumSlots=count,
        GetNumEmptySlots=count, GetCurrentMaxWeightLimit=amount, GetTotalWeight=amount,
        GetInventoryName=words, GetActorSaveName=words
    }
    local utilities = {GetPlayerInventoryFromPawn="pawn", GetPlayerInventoryFromActor="actor",
        FindInventoryFromActor="actor", GetInventoryItemPrimaryAssetId="item"}
    local function describe(o)
        local cls = o:GetClass()
        local class = cls:GetFullName()
        if meta[class] then return meta[class] end
        local info = {methods={}, fields={}}
        meta[class] = info
        local notes = {}
        for _ = 1, 16 do
            if not validObject(cls) then break end
            cls:ForEachProperty(function(p)
                local key = fname(p)
                if key:match("^On") then return end
                if not (key:find("Inventory") or key:find("Item") or key:find("Asset") or
                    key == "Data" or key == "Metadata" or key == "Count" or key == "Quantity" or key=="Name" or key == "MaxWeightLimit" or
                    key == "PrimaryAssetId" or key == "Type" or key == "MetaData") then return end
                if info.fields[key] then return end
                local kind = propertyKind(p)
                info.fields[key] = kind
                notes[#notes+1] = key .. "/" .. kind
            end)
            cls:ForEachFunction(function(fn)
                local key = fname(fn)
                if not getters[key] or info.methods[key] then return end
                local args, result = {}, nil
                fn:ForEachProperty(function(p)
                    local arg, kind = fname(p), propertyKind(p)
                    if arg == "ReturnValue" then result = kind
                    else args[#args+1] = {name=arg:lower(), kind=kind} end
                end)
                local flags = fn:GetFunctionFlags()
                if type(flags) ~= "number" or (flags & 0x40) ~= 0 or not getters[key][result] then return end
                if (flags & 0x2000) == 0 and #args == 0 then
                    info.methods[key] = "instance"
                elseif (flags & 0x2000) ~= 0 and utilities[key] and #args == 1
                    and obj[args[1].kind] and args[1].name:find(utilities[key],1,true) then
                    info.methods[key] = "utility"
                else return end
                notes[#notes+1] = key .. "()->" .. result
            end)
            cls = cls:GetSuperStruct()
        end
        if #notes > 0 then
            once(class, (class:match("([^./ ]+)$") or "class") .. " " .. table.concat(notes, " "))
        end
        return info
    end
    local function invoke(o, name, ...) return o[name](o, ...) end
    local function get(o, info, name)
        if info.methods[name] == "instance" then return try(invoke, o, name) end
        return nil
    end
    local function staticRead(library, key, input)
        local owner = try(StaticFindObject, "/Script/Voyage.Default__" .. library)
        if validObject(owner) and describe(owner).methods[key] == "utility" then
            return try(invoke, owner, key, input)
        end
    end
    local function isInventory(o, player)
        if not validObject(o) then return false end
        local name = fname(o):lower()
        if player and (name:find("equipment") or name:find("holster") or name:find("paint")
            or name:find("output") or name:find("cartridge")) then return false end
        local info = describe(o)
        return info.fields.Items == "Map" or info.methods.GetItemsMap == "instance"
    end
    local function component(actor, player)
        local info = describe(actor)
        local source = player and "WeightInventory" or "VoyageInventoryWeightLimited"
        if obj[info.fields[source]] then
            local direct = actor[source]
            if isInventory(direct, player) then return direct end
        end
        if not player and obj[info.fields.InventoryComponent] and isInventory(actor.InventoryComponent, false) then
            return actor.InventoryComponent
        end
        if player then
            for _, key in ipairs({"GetPlayerInventoryFromPawn", "GetPlayerInventoryFromActor"}) do
                local inv = staticRead("VoyageInventoryUtils", key, actor)
                if isInventory(inv, true) then return inv end
            end
        end
        for _, key in ipairs({"GetInventoryComponent", "GetInventory"}) do
            local inv = get(actor, info, key)
            if isInventory(inv, player) then return inv end
        end
        if obj[info.fields.Inventory] and isInventory(actor.Inventory, player) then return actor.Inventory end
        if not player then
            local inv = staticRead("VoyageInventoryUtils", "FindInventoryFromActor", actor)
            if isInventory(inv, false) then return inv end
        end
        -- Voyage player boxes and the backpack use a weight-limited component.
        -- Exclude equipment inventories and reject ambiguous component sets.
        local class = StaticFindObject("/Script/Voyage.VoyageInventoryWeightLimitedComponent")
        if not validObject(class) then return end
        local found, list = nil, actor:K2_GetComponentsByClass(class)
        if not list or #list > 32 then return end
        for i = 1, #list do
            local inv = list[i]
            if isInventory(inv, player) then
                if found then return end
                found = inv
            end
        end
        return found
    end

    local function kindOf(v)
        return try(function() return v:type() end) or type(v)
    end
    local function assetName(v)
        if v == nil then return end
        local name
        if validObject(v) then name = try(fname,v) end
        if not name then name = try(stringValue, v) end
        if not (name and name:find("DA_")) then name = try(stringValue, field(v, "PrimaryAssetName")) end
        if name and #name <= 256 then return name:match("(DA_[%w_%-]+)$") end
    end
    local function readItem(value, nested)
        if not seen.entry then
            local keys = {}
            for _,key in ipairs({"AssetName","Data","ItemCount","Item","ItemData","Metadata","DataAsset","Asset","InventoryItem"}) do
                keys[#keys+1] = key .. "/" .. kindOf(field(value,key))
            end
            once("entry", "Item type " .. kindOf(value) .. " " .. table.concat(keys," "))
            for _,t in ipairs({"VoyageInventoryItem","VoyageItemData","VoyageItemSerialize"}) do
                pcall(function()
                    local cls = StaticFindObject("/Script/Voyage." .. t)
                    if not validObject(cls) then return end
                    local names={}
                    cls:ForEachProperty(function(p)
                        local k=propertyKind(p)
                        if k=="Struct" then k=try(function() return fname(p:GetStruct()) end) or k end
                        names[#names+1]=fname(p).."/"..k
                    end)
                    once(t,t.." "..table.concat(names," "))
                end)
            end
            pcall(function()
                local struct = value:GetStruct()
                local names = {}
                struct:ForEachProperty(function(p) names[#names+1]=fname(p).."/"..propertyKind(p) end)
                once("entryFields",fname(struct) .. " " .. table.concat(names," "))
            end)
        end
        local object = kindOf(value) ~= "UScriptStruct" and validObject(value)
        local info = object and try(describe,value)
        local function prop(key)
            if not info or info.fields[key] then return field(value, key) end
        end
        local data = prop("Data")
        local n = field(data,"ItemCount")
        if not integral(n) then n = prop("ItemCount") end
        if not integral(n) then n = field(prop("ItemData"),"ItemCount") end
        if not integral(n) and info then n = get(value,info,"GetItemCount") end
        if not integral(n) and info then
            data = get(value,info,"GetItemData") or get(value,info,"GetData")
            n = field(data,"ItemCount")
        end
        if not integral(n) and not nested then
            for _,key in ipairs({"Item","InventoryItem"}) do
                local entry=prop(key)
                if validObject(entry) then return readItem(entry,true) end
            end
        end
        if not integral(n) or n < 1 then
            once("noCount","No valid item count in " .. kindOf(value) .. " Data/" .. kindOf(data) .. " count/" .. kindOf(n))
            return
        end
        for _,key in ipairs({"AssetName","DataAsset","Item","ItemAsset","Metadata","MetaData",
            "PrimaryAssetId","Asset","ItemType","ItemId","MetadataAsset","InventoryItem","Type"}) do
            local id = assetName(prop(key))
            if id then return id, n end
        end
        if info then
            for _,key in ipairs({"GetDataAsset","GetMetadata","GetItem","GetInventoryItemPrimaryAssetId"}) do
                local id = assetName(get(value,info,key))
                if id then return id, n end
            end
            local id = assetName(staticRead("VoyageItemBlueprintFunctionLibrary", "GetInventoryItemPrimaryAssetId", value))
            if id then return id, n end
        end
        once("noAsset","Count available, no confirmed asset name for " .. kindOf(value))
    end
    local function contents(actor, player, budget)
        local inv = component(actor, player)
        if not inv then once("no component"..tostring(player), player and "Backpack unavailable." or "Box component unavailable.") return end
        local info = describe(inv)
        if info.fields.DormantItems == "Map" and #inv.DormantItems > 0 then return end
        local items = info.fields.Items == "Map" and inv.Items or get(inv, info, "GetItemsMap")
        if not items then return end
        local used, totals, bad = 0, {}, false
        local function visit(value)
            used = used + 1
            budget.left = budget.left - 1
            if used > 512 or budget.left < 0 then bad=true return true end
            local ok, id, n = pcall(readItem, value)
            if not ok then once("itemErr", "Reading item: "..tostring(id)) end
            if not ok or not id then bad=true return true end
            totals[id] = (totals[id] or 0) + n
        end
        if type(items) == "table" and type(items.ForEach) ~= "function" then
            for _,value in pairs(items) do if visit(value) then break end end
        else
            if #items > math.min(512, budget.left) then return end
            items:ForEach(function(_, v) return visit(v:get()) end)
            if used ~= #items then bad=true end
        end
        local occupied = get(inv, info, "GetNumOccupiedSlots")
        -- Never let a partial map replace a good saved box with fewer items.
        if bad or (occupied ~= nil and occupied ~= used) or (used == 0 and occupied ~= 0 and info.fields.Items ~= "Map") then
            once("items"..tostring(player), (player and "Backpack" or "Box") .. " map incomplete. Read " .. used .. ", occupied " .. tostring(occupied) .. ", expected " .. #items .. ". Keeping saved counts.")
            return
        end
        local result = {usedSlots=used, items={}}
        for id, n in pairs(totals) do result.items[#result.items+1] = {id=id,count=n} end
        table.sort(result.items, function(a,b) return a.id < b.id end)
        local weight, max = get(inv, info, "GetTotalWeight"), get(inv, info, "GetCurrentMaxWeightLimit")
        if number(weight) and number(max) and max > 0 then
            result.weight, result.maxWeight = weight, max
        elseif not info.fields.MaxWeightLimit then
            local total, free = get(inv,info,"GetTotalNumSlots"), get(inv,info,"GetNumEmptySlots")
            if integral(total) and integral(free) and total > 0 and total <= 4096 and used + free == total then
                result.maxSlots = total
            end
        end
        if not player then
            local label = try(stringValue, get(inv,info,"GetInventoryName") or field(inv,"Name"))
            if label and #label > 0 and #label <= 120 then result.name = label end
        end
        return result
    end

    local function attached(o, boat)
        if not validObject(o) or not validObject(boat) then return end
        local target = boat:GetFullName()
        for _ = 1, 8 do
            if o:GetFullName() == target then return true end
            o = o:GetAttachParentActor()
            if not validObject(o) then return false end
        end
    end
    local function onDeck(pawn,boat)
        if not validObject(boat) then return end
        if pawn:GetFullName() == boat:GetFullName() then return true end
        local base = try(function() return pawn:GetMovementBaseActor() end)
        if not validObject(base) then
            local surface = field(field(pawn,"BasedMovement"),"MovementBase")
            if validObject(surface) then base = try(function() return surface:GetOwner() end) end
        end
        if validObject(base) then return attached(base,boat) end
    end
    -- Discovery and saved IDs must accept the same player-built box sizes.
    local boxClasses = {"BP_Inventory_PlayerBox_C","BP_Inventory_PlayerBox_Large_C","BP_Inventory_PlayerBox_Small_C"}
    local function isBox(id)
        if type(id) ~= "string" then return end
        -- The separator is optional, but the sign is part of the box identity.
        local class, sign, digits = id:match("^(.-_C)_?(%-?)(%d+)$")
        if not digits or #digits > 20 then return end
        for _, name in ipairs(boxClasses) do
            if class == name then return class .. sign .. digits end
        end
    end
    local function boxId(actor)
        local saved = try(stringValue, get(actor, describe(actor), "GetActorSaveName"))
        return isBox(saved) or isBox(fname(actor))
    end
    -- A loose bottom box can support a whole stack. Only report a link once
    -- the walk resolves, so a cycle or a failed read never implies a free box.
    local function boxAttachment(actor, boat, row)
        local target = validObject(boat) and boat:GetFullName()
        local visited = {[actor:GetFullName()]=true}
        local parentId, onlyBoxes = nil, true
        for depth = 1, 16 do
            local parent = actor:GetAttachParentActor()
            -- UE4SS can represent a null object as an invalid wrapper.
            if parent == nil or parent:IsValid() == false then
                row.parentBox = parentId
                if depth == 1 then row.loose = true
                elseif target and not onlyBoxes then row.aboard = false end
                return
            end
            local name = parent:GetFullName()
            if name == target then
                row.aboard, row.parentBox = true, parentId
                return
            end
            if visited[name] then return end
            visited[name] = true
            if onlyBoxes then
                onlyBoxes = isBox(try(fname, parent)) ~= nil
                if depth == 1 and onlyBoxes then parentId = boxId(parent) end
            end
            actor = parent
        end
    end
    local function finite(n) return type(n) == "number" and math.abs(n) < math.huge end
    local function locate(actor, row)
        local p = actor:K2_GetActorLocation()
        local x, y, z = p.X, p.Y, p.Z
        if not (finite(x) and finite(y) and finite(z)) then return end
        row.x, row.y, row.z = x / 10000, y / 10000, z / 100
        return row
    end
    -- Keep a moving barge and its cargo in the same game-thread sample.
    local function boatFrame(boat)
        if not validObject(boat) then return end
        local yaw = boat:K2_GetActorRotation().Yaw
        if finite(yaw) then return locate(boat, {yaw=yaw}) end
    end
    local function readBox(actor, boat, budget)
        local id = boxId(actor)
        if not id then return end
        local result = contents(actor, false, budget)
        if not result then return end
        result.id = id
        pcall(boxAttachment, actor, boat, result)
        pcall(locate, actor, result)
        return result
    end
    local discoverySeconds = 4 -- Two inventory ticks. Re-read known boxes every tick.
    local lastWorld, nextScan, names = nil, 0, {}
    local function discover(worldName, now)
        nextScan, lastWorld, names = now + discoverySeconds, worldName, {}
        local added = {}
        for _,class in ipairs(boxClasses) do
            local found = try(FindAllOf, class) or {}
            for i = 1, math.min(256, #found) do
                local actor = found[i]
                if validObject(actor) and actor:GetWorld():GetFullName() == worldName then
                    local path = actor:GetFullName():match("^[^ ]+ (/.+)$")
                    if path and not added[path] and isBox(fname(actor)) then
                        names[#names+1], added[path] = path, true
                        if #names == 128 then return end
                    end
                end
            end
        end
    end
    collectInventory = function(controller, pawn, world, boat, now)
        local snapshot, budget = {}, {left=4096}
        snapshot.aboard = try(onDeck,pawn,boat)
        local pack
        if not validObject(boat) or pawn:GetFullName() ~= boat:GetFullName() then
            local ok,value=pcall(contents,pawn,true,budget)
            if ok then pack=value else once("packError", "Backpack unavailable: "..tostring(value)) end
        end
        if pack then
            snapshot.backpack, snapshot.pack, pack.items = pack.items, pack, nil
            once("pack", "Backpack reader active.")
        end
        local worldName = world:GetFullName()
        if lastWorld ~= worldName or now >= nextScan or nextScan > now + discoverySeconds then
            try(discover, worldName, now)
        end
        local boxes, ids = {}, {}
        for _, path in ipairs(names) do
            if budget.left <= 0 then break end
            local actor = try(StaticFindObject, path)
            if validObject(actor) and actor:GetWorld():GetFullName() == worldName then
                local ok,row = pcall(readBox, actor, boat, budget)
                if not ok then once("boxError", "Container unavailable: "..tostring(row)) row=nil end
                if row and not ids[row.id] then boxes[#boxes+1], ids[row.id] = row, true end
            end
        end
        if #boxes > 0 then
            table.sort(boxes, function(a,b) return a.id < b.id end)
            snapshot.boxes = boxes
            once("boxes", "Container reader active.")
        elseif #names > 0 then once("empty","Loaded boxes found, no confirmed item maps yet.") end
        if next(snapshot) then
            snapshot.storageVersion = 2
            snapshot.boat = try(boatFrame, boat)
            return snapshot
        end
    end
end
