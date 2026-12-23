-- Only individually owned components. Never use a module group or the
-- barge's aggregate getter for an extra. Called by the slow inventory tick.
local collectReserves
do
    local classes = {
        {"BP_Module_Diesel_Container_C","Diesel"},
        {"BP_Module_Petrol_Container_C","Petrol"},
        {"BP_Module_Battery_C","Electricity"},
        {"BP_Module_Diesel_Barrel_C","Diesel"},
        {"BP_Module_Petrol_Barrel_C","Petrol"},
        {"BP_Module_BatteryLarge_C","Electricity"},
        {"BP_Module_Diesel_ExtraLarge_Container_C","Diesel"},
        {"BP_Module_Petrol_ExtraLarge_Container_C","Petrol"},
        {"BP_SUModule_Battery_C","Electricity"},
        {"BP_SUModule_Diesel_C","Diesel"},
        {"BP_SUModule_Petrol_C","Petrol"}
    }
    local function attached(actor, target, world)
        local visited = {}
        for depth = 1, 10 do
            local key = actor:GetFullName()
            assert(not visited[key])
            visited[key] = true
            local parent = actor:GetAttachParentActor()
            if not boatValid(parent) then return false end
            assert(parent:GetWorld():GetFullName() == world)
            if parent:GetFullName() == target then return true end
            actor = parent
        end
        error("Unresolved attachment")
    end
    local function read(actor, resource)
        local field = boatDescribe(actor).fields.ModuleComponent
        assert(field == "Object" or field == "ObjectPtr")
        local module = actor.ModuleComponent
        assert(boatValid(module) and boatIdentity(module:GetOwner()) == actor:GetFullName())
        local info, id = boatDescribe(module), boatTypes[resource]
        assert(id ~= nil)
        local cap = boatAmount(module, info, "GetMaxResourceAmount", id)
        local amount = boatAmount(module, info, "GetResourceAmount", id)
        assert(cap and cap > 0 and cap < 1e9 and amount and amount <= cap)
        return {amount=amount, capacity=cap}
    end
    local previous, lastTime, lastSession
    local function scan(boat, world)
        local target = assert(boatIdentity(boat))
        assert(boat:GetWorld():GetFullName() == world)
        local units, ids, checked = {}, {}, 0
        for _, pair in ipairs(classes) do
            local cls = pair[1]
            local found = FindAllOf(cls) or {}
            assert(#found <= 256)
            for _,actor in ipairs(found) do
                checked = checked + 1
                assert(checked <= 512)
                if boatValid(actor) and actor:GetWorld():GetFullName() == world
                    and actor:GetClass():GetFName():ToString() == cls and attached(actor,target,world) then
                    local name = actor:GetFName():ToString()
                    local suffix = name:sub(#cls+1)
                    assert(name:sub(1,#cls)==cls and #suffix <= 22 and suffix:match("^_?%-?%d+$"))
                    local key = cls .. suffix:gsub("^_","")
                    assert(not units[key] and #ids < 128)
                    units[key] = read(actor,pair[2])
                    ids[#ids+1] = key
                end
            end
        end
        table.sort(ids)
        return {version=1, units=units, count=#ids}, target.."|"..table.concat(ids,"|")
    end
    collectReserves = function(boat, world, now, session)
        -- Reject loading frames and transient attachment changes. Retain
        -- only a fingerprint, never actor wrappers or past amounts.
        local ok, sample, key = pcall(scan, boat, world:GetFullName())
        local stable = ok and previous == key and session == lastSession and
            lastTime and now > lastTime and now - lastTime <= 5
        previous, lastTime, lastSession = ok and key or nil, now, session
        if stable and sample.count > 0 then return sample end
    end
end
