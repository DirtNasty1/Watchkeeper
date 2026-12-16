-- Read only the current player's quest state, on the game thread. No game
-- objects, struct references or UE collection elements outlive this sample.
local collectQuests
do
    local enumNames, previous, announced = nil, "", {}
    local function once(key, text)
        if not announced[key] then
            announced[key] = true
            log("Quests: " .. text:sub(1, 600))
        end
    end
    local function get(obj, key)
        if obj == nil then return nil end
        return obj[key]
    end
    local function field(obj, key)
        local ok, value = pcall(get, obj, key)
        if ok then return value end
    end
    local function validObject(obj)
        return obj ~= nil and obj:IsValid()
    end
    local function object(obj)
        local ok, valid = pcall(validObject, obj)
        if ok and valid then return obj end
    end
    local function textOf(v)
        if type(v) == "string" then return v end
        if v ~= nil then return v:ToString() end
    end
    local function nameOf(o)
        return o:GetFName():ToString()
    end
    local function statusName(status)
        if type(status) == "number" then
            if not enumNames then
                local names = {}
                pcall(function()
                    local e = StaticFindObject("/Script/Voyage.FVoyageQuestStatus")
                    if e and e:IsValid() then
                        e:ForEachName(function(name, number)
                            names[number] = name:ToString():match("([^:]+)$")
                        end)
                    end
                end)
                -- Enum order in the installed Voyage build 655540. Prefer
                -- reflected values if the game exposes its enum metadata.
                if not next(names) then
                    names = {[0]="None","Available","Unavailable","Starting",
                        "InProgress","Ready","Completed","Failed","Aborted"}
                    once("enum", "using build 655540 quest status order.")
                end
                enumNames = names
            end
            status = enumNames[status]
        end
        local name = textOf(status)
        name = name and name:match("([%a_][%w_]*)$")
        if name and #name <= 60 and name ~= "Count" then return name end
    end
    local function identifier(key)
        local value = type(key) == "string" and key or field(key, "PrimaryAssetName")
        local ok, name = pcall(textOf, value or key)
        if not ok or not name then
            if not object(key) then return nil end
            name = nameOf(key)
        end
        if name and #name <= 209 then return name:match("(DA_Quest_[%w_]+)$") end
    end

    -- Native TMap properties expose parameter handles. Reflected getter
    -- results can also be ordinary Lua tables, including sparse byte keys.
    local function eachMap(map, limit, visit)
        if map == nil then return nil end
        local count = 0
        if type(map) == "table" and type(map.ForEach) ~= "function" then
            for k, v in pairs(map) do
                count = count + 1
                if count > limit then return nil end
                visit(k, v)
            end
        else
            local n = #map
            if n < 0 or n > limit then return nil end
            map:ForEach(function(k, v)
                count = count + 1
                if count > limit then return true end
                visit(k:get(), v:get())
            end)
            if n ~= count then return nil end
        end
        return count
    end

    -- Only call these typed, parameterless read accessors. In particular,
    -- never copy the full game progress structure through a function call.
    local function getter(owner, key)
        if not owner then return nil end
        local ok, result = pcall(function()
            local fn = owner[key]
            if not fn or not fn:IsValid() then return nil end
            if (fn:GetFunctionFlags() & 0x2040) ~= 0 then return nil end -- static or network
            local count, signatureOK = 0, false
            fn:ForEachProperty(function(p)
                count = count + 1
                signatureOK = nameOf(p) == "ReturnValue" and
                    p:GetClass():GetFName():ToString() == "StructProperty"
            end)
            if count == 1 and signatureOK then return fn(owner) end
        end)
        if ok then return result end
    end

    -- Report only relevant property and function names, once per owner, to
    -- diagnose changed signatures without printing player content or IDs.
    local function describe(label, obj)
        if not obj or announced[label] then return end
        local words = {}
        pcall(function()
            local cls = obj:GetClass()
            for level = 1, 4 do
                if not cls or not cls:IsValid() then break end
                if level == 1 then words[#words+1] = nameOf(cls) end
                cls:ForEachProperty(function(p)
                    local key = nameOf(p)
                    if key:find("Quest") or key:find("GameProgress") or key == "TaskProgress" or key == "Status" then
                        words[#words+1] = key
                    end
                    if #words >= 20 then return true end
                end)
                cls:ForEachFunction(function(fn)
                    local key = nameOf(fn)
                    if key == "GetPlayerProgressQuestData" or key == "GetPlayerQuestData"
                        or key == "GetQuestData" or key == "GetTasksProgress" or key == "GetStatus" then
                        local args = {}
                        fn:ForEachProperty(function(p) args[#args+1] = nameOf(p) end)
                        words[#words+1] = key .. "(" .. table.concat(args,",") .. ")"
                    end
                    if #words >= 24 then return true end
                end)
                cls = cls:GetSuperStruct()
            end
        end)
        once(label, label .. " " .. table.concat(words, " "))
    end
    local function readTasks(map)
        local tasks = {}
        local n = eachMap(map, 256, function(k, v)
            if type(k) == "number" and k >= 0 and k < 256 and k % 1 == 0
                and type(v) == "number" and v >= 0 and v <= 4294967295 and v % 1 == 0 then
                tasks[#tasks+1] = {index=k, value=v}
            end
        end)
        if n ~= #tasks then return nil end
        table.sort(tasks, function(a, b) return a.index < b.index end)
        return tasks
    end
    local function decode(map, objects)
        local result, seen = {}, {}
        local n = eachMap(map, 2048, function(key, entry)
            local id = identifier(key)
            if not id or seen[id] then return end
            if objects then
                entry = object(entry)
                if not entry then return end
                describe("quest object", entry)
                entry = field(entry, "QuestData") or getter(entry, "GetQuestData") or entry
            end
            local status = statusName(field(entry, "Status"))
            if not status then return end
            local tasks = readTasks(field(entry, "TaskProgress"))
            if not tasks then return end
            seen[id] = true
            result[#result+1] = {id=id, status=status, tasks=tasks}
        end)
        -- A zero-sized map also occurs during travel. A failed partial
        -- collection must never mark the other quests as having disappeared.
        if not n or n == 0 or #result ~= n then return nil end
        table.sort(result, function(a,b) return a.id < b.id end)
        return result
    end
    local function tryMap(label, map, objects)
        if map == nil then return nil end
        local ok, result = pcall(decode, map, objects)
        if not ok then
            once("failed "..label, label .. " read unavailable: " .. tostring(result):gsub("[\r\n]"," "):sub(1,160))
            return nil
        end
        if result then
            local active, counters = 0, 0
            for _, row in ipairs(result) do
                if row.status == "InProgress" or row.status == "Starting" or row.status == "Ready" then
                    active = active + 1
                end
                counters = counters + #row.tasks
            end
            local message = label .. ", " .. #result .. " records, " .. active ..
                " active, " .. counters .. " task counters."
            if message ~= previous then log("Quests: " .. message) previous = message end
        end
        return result
    end
    local function readOwner(label, owner)
        if not owner then return nil end
        describe(label, owner)
        local player = field(owner, "PlayerQuestData")
        local quests = field(owner, "Quests")
        return tryMap(label..".PlayerQuestData", field(player, "QuestState"))
            or tryMap(label..".QuestState", field(owner, "QuestState"))
            or tryMap(label..".Quests.QuestState", field(quests, "QuestState"))
            or tryMap(label..".Quests", quests)
    end
    collectQuests = function(controller, pawn, now)
        local state = object(field(controller, "PlayerState")) or object(field(pawn,"PlayerState"))
        local component = object(field(controller,"QuestComponent")) or object(field(state,"QuestComponent"))
            or object(field(pawn,"QuestComponent"))
        local result = readOwner("component", component) or readOwner("state", state)
            or readOwner("controller", controller)
        if result then return result end
        local progress = field(state, "PlayerGameProgress") or field(controller, "PlayerGameProgress")
        result = tryMap("PlayerGameProgress.Quests", field(field(progress, "Quests"), "QuestState"))
        if result then return result end
        for _, pair in ipairs({{"state",state},{"component",component},{"controller",controller}}) do
            if pair[2] then
                for _, key in ipairs({"GetPlayerProgressQuestData","GetPlayerQuestData"}) do
                    local data = getter(pair[2], key)
                    result = tryMap(pair[1].."."..key, field(data, "QuestState"))
                    if result then return result end
                end
            end
        end
        return tryMap("component.QuestObjects", field(component, "QuestObjects"), true)
    end
end
