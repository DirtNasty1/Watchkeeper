-- Run from the source directory with Lua 5.3+: lua test-runner-vehicle.lua
-- Drive the real bridge timer with fake UE objects and an in-memory feed.
local function read(path)
    local file = assert(io.open(path, "r"))
    local src = file:read("*a")
    file:close()
    return src
end
local function constant(value) return function() return value end end
local function object(name)
    return {IsValid=constant(true), GetFullName=constant(name)}
end
local function member(name)
    local p = object("ObjectProperty " .. name)
    p.GetFName = constant({ToString=constant(name)})
    return p
end
local world = object("World /Game/Sea")
local function actor(name, getter, field)
    local cls = object("Class /Game/" .. name)
    cls.GetSuperStruct = constant(nil)
    function cls:ForEachFunction(visit)
        if not getter then return end
        local fn = member(getter)
        fn.GetFunctionFlags = constant(0)
        function fn:ForEachProperty(cb) cb(member("ReturnValue")) end
        visit(fn)
    end
    function cls:ForEachProperty(visit) if field then visit(member(field)) end end
    local a = object(name .. " /Game/Sea:PersistentLevel." .. name .. "_1")
    a.GetClass, a.GetWorld = constant(cls), constant(world)
    if getter then a[getter] = function(self) return self.vehicle end end
    function a:GetAttachParentActor() return self.parent end
    a.K2_GetActorLocation = constant({X=100,Y=200,Z=300})
    a.GetControlRotation = constant({Yaw=165})
    return a
end
local controller = actor("BP_VoyagePlayerController_C")
local pawn = actor("BP_FirstPersonCharacter_New_C", "GetPossessedVehicle")
local truck = actor("BP_Boat_Amphibious_C", nil, "Driver")
controller.Pawn = pawn
truck.K2_GetActorLocation = constant({X=12345,Y=-900,Z=55})
truck.K2_GetActorRotation = constant({Yaw=-45})
truck.GetVelocity = constant({X=-300,Y=400,Z=600})

local now, tick, output, failure = 500
local env = setmetatable({
    os={time=function() return now end, getenv=constant("mock")},
    io={open=function()
        return {write=function(_, bytes) output=bytes return true end, close=constant(true)}
    end},
    require=constant({GetPlayerController=constant(controller)}),
    LoopInGameThreadWithDelay=function(_, callback) tick=callback end,
    FindFirstOf=constant(nil), StaticFindObject=constant(controller),
    collectQuests=constant(nil), collectInventory=constant(nil),
    print=function(line)
        if line:find("Surface Runner unavailable", 1, true) or line:find("Position unavailable", 1, true) then
            failure = line
        end
    end
}, {__index=_G})
local bridge = read("bridge.lua"):gsub("%-%- @collectors", function() return read("boat.lua") end)
assert(load(bridge, "@bridge.lua", "t", env))()
local function frame(fast)
    if not fast then now = now+1 end
    output = nil
    tick()
    assert(not failure, failure)
    assert(output and output:find('"player":', 1, true), "missing player feed")
    return output:match('"runner":(%b{})')
end
local function check(data, key, value)
    assert(data and tonumber(data:match('"' .. key .. '":([%d%.%-]+)')) == value, key)
end

assert(not frame(), "on foot")
pawn.vehicle = truck
local sample = frame(true)
check(sample, "x", 12345)
check(sample, "y", -900)
check(sample, "z", 55)
check(sample, "yaw", -45)
check(sample, "speed", 5) -- horizontal cm/s to m/s
truck.GetVelocity = constant({X=0,Y=0,Z=450})
check(frame(true), "speed", 0) -- speed-only changes reach the fast feed
pawn.vehicle = nil
assert(not frame(true), "dismount")
pawn.vehicle = actor("BP_Boat_Barge_C")
assert(not frame(), "wrong vehicle")
pawn.vehicle = truck
truck.IsValid = constant(false)
assert(not frame(), "unloaded truck")
truck.IsValid = constant(true)
truck.GetWorld = constant(object("World /Game/Other"))
assert(not frame(), "stale world")
truck.GetWorld = constant(world)
pawn.vehicle, pawn.parent = nil, truck
assert(not frame(), "parked")
truck.Driver = object("Character /Game/Sea:OtherPlayer")
assert(not frame(), "passenger")
truck.Driver = pawn
check(frame(), "yaw", -45)
controller.Pawn = truck
truck.GetVelocity, truck.K2_GetActorRotation = nil, nil
local limited = frame()
check(limited, "x", 12345)
assert(not limited:find("speed") and not limited:find("yaw"), "missing motion fields")
print("Surface Runner bridge fixtures passed")

local sky=actor("Ultra_Dynamic_Sky_Voyage_C")
sky["Cached Sun Vector"]={Z=-0.04}
sky["Cached Moon Vector"]={Z=-0.001}
env.FindAllOf=function(cls)
    if cls=="Ultra_Dynamic_Sky_Voyage_C" then return {sky} end
    return {}
end
for _,pair in ipairs({{0,"00:00"},{850,"08:30"},{2275,"22:45"},{2400,"00:00"},{-1},{2401}}) do
    sky["Time of Day"]=pair[1]
    frame()
    assert(output:match('"gameTime":"([^"]+)"')==pair[2], "sky time")
    if pair[2] then check(output,"sunZ",-0.04);check(output,"moonZ",-0.001) end
end
sky["Time of Day"]=1000
sky.GetWorld=constant(object("World /Game/Other"))
frame()
assert(not output:find("gameTime"),"stale sky")
print("Sky clock bridge fixtures passed")
