-- Run from the project root with Lua 5.3 or 5.4. No game files are opened.
local file=assert(io.open("inventory.lua","r"))
local src=file:read("*a")
file:close()
-- Exercise the actual UE4SS discovery and item reader on a mixed-size ship.
local function constant(value) return function() return value end end
local function fname(name) return constant({ToString=constant(name)}) end
local function class(name,fields)
    local c = {IsValid=constant(true),GetFullName=constant("Class /Game/"..name)}
    function c:ForEachProperty(visit)
        for key,kind in pairs(fields) do
            visit({GetFName=fname(key),GetFullName=constant(kind.."Property "..key)})
        end
    end
    function c:ForEachFunction(visit)
        if fields.InventoryComponent then
            visit({GetFName=fname("GetActorSaveName"),GetFunctionFlags=constant(0),
                ForEachProperty=function(_,callback)
                    callback({GetFName=fname("ReturnValue"),GetFullName=constant("NameProperty ReturnValue")})
                end})
        end
    end
    function c:GetSuperStruct() end
    return c
end
local world={GetFullName=constant("World /Game/Test")}
local ship={IsValid=constant(true),GetFullName=constant("Barge /Game/Test.Ship"),
    K2_GetActorLocation=constant({X=152000,Y=-345000,Z=125}),K2_GetActorRotation=constant({Yaw=-37.5})}
local dock={IsValid=constant(true),GetFullName=constant("WorldStaticActor /Game/Test.Dock"),
    GetFName=fname("WorldStaticActor"),GetAttachParentActor=constant(nil)}
local byClass,byName={},{}
local invClass=class("Inventory",{Items="Map"})
local function add(size,id,parent,suffix)
    local typeName="BP_Inventory_PlayerBox"..size.."_C"
    local name=typeName..(suffix or (id%2==0 and "_" or "")..id)
    local path="/Game/Test:PersistentLevel."..name
    local inv={GetFName=fname("BoxInventory"),IsValid=constant(true),GetClass=constant(invClass),Items={}}
    if id%2==1 then inv.Items[1]={AssetName="DA_Material_Iron",Data={ItemCount=3}} end
    local box={GetFullName=constant(typeName.." "..path),GetFName=fname(name),IsValid=constant(true),
        GetWorld=constant(world),GetClass=constant(class(typeName,{InventoryComponent="Object"})),
        InventoryComponent=inv,GetAttachParentActor=constant(parent),
        K2_GetActorLocation=constant({X=100,Y=-50,Z=40})}
    byName[path]=box
    local list=byClass[typeName] or {}
    list[#list+1]=box
    byClass[typeName]=list
    return box
end
for i=1,36 do add(i<7 and "" or i<12 and "_Large" or "_Small",45000+i,ship) end
local shore=add("_Small",46000,dock)
local env=setmetatable({log=function() end, FindAllOf=function(c)return byClass[c] end,
    StaticFindObject=function(p)return byName[p] end},{__index=_G})
local reader=assert(load(src.."\nreturn collectInventory", "@inventory.lua","t",env))()
local first=reader(nil,ship,world,ship,10)
assert(first.storageVersion==2 and first.aboard==true)
assert(first.boat.x==15.2 and first.boat.y==-34.5 and first.boat.z==1.25 and first.boat.yaw==-37.5)
local rows=first.boxes
local onBoard,items,empty=0,0,0
for _,r in ipairs(rows) do
    if r.aboard then
        onBoard=onBoard+1
        if #r.items==0 then empty=empty+1 else items=items+r.items[1].count end
    else
        assert(r.aboard==false and not r.loose and not r.parentBox, "Dock attachment must stay off ship")
    end
end
assert(onBoard==36 and #rows==37, "Expected 36 ship boxes and one ashore")
assert(items==54 and empty==18, "Check full and empty boxes across all sizes")

local loose=add("_Large",47000,nil)
loose.GetActorSaveName=constant("BP_Inventory_PlayerBox_Large_C_49000")
local middle=add("",47001,loose)
add("_Small",47002,middle)
add("",47003,shore)
local broken=add("_Small",47004,nil)
broken.GetAttachParentActor=function() error("Actor unloading") end
broken.K2_GetActorLocation=function() error("Position unavailable") end
local cycle=add("",47005,nil)
cycle.GetAttachParentActor=constant(add("_Large",47006,cycle))
add("",47007,{IsValid=constant(false)})
local function index(s)
    local result={}
    for _,row in ipairs(s.boxes) do result[row.id]=row end
    return result
end
local baseId="BP_Inventory_PlayerBox_Large_C49000"
local midId="BP_Inventory_PlayerBox_C47001"
local topId="BP_Inventory_PlayerBox_Small_C47002"
local stack=index(reader(nil,ship,world,ship,22))
assert(stack[baseId].loose and stack[baseId].aboard==nil and not stack[baseId].parentBox)
assert(stack[baseId].x==.01 and stack[baseId].y==-.005 and stack[baseId].z==.4)
assert(stack[midId].parentBox==baseId and stack[midId].aboard==nil and not stack[midId].loose)
assert(stack[topId].parentBox==midId and stack[topId].aboard==nil and not stack[topId].loose)
assert(stack.BP_Inventory_PlayerBox_C47003.aboard==false and
    stack.BP_Inventory_PlayerBox_C47003.parentBox=="BP_Inventory_PlayerBox_Small_C46000")
assert(stack.BP_Inventory_PlayerBox_C47007.loose, "Null UE object")
assert(stack.BP_Inventory_PlayerBox_Small_C47004.x==nil, "Missing position must preserve contents")
for _,id in ipairs({"BP_Inventory_PlayerBox_Small_C47004","BP_Inventory_PlayerBox_C47005","BP_Inventory_PlayerBox_Large_C47006"}) do
    local r=stack[id]
    assert(r.items and r.aboard==nil and not r.loose and not r.parentBox, "Failed or cyclic attachment walk")
end

-- Re-read actor links and barge orientation even between discovery scans.
loose.GetAttachParentActor=constant(ship)
ship.K2_GetActorRotation=constant({Yaw=81})
local moving=reader(nil,ship,world,ship,24)
assert(moving.boat.yaw==81)
local attached=index(moving)
assert(attached[baseId].aboard and not attached[baseId].loose)
assert(attached[midId].aboard and attached[midId].parentBox==baseId)
assert(attached[topId].aboard and attached[topId].parentBox==midId)
ship.K2_GetActorRotation=function() error("Rotation unavailable") end
local unavailable=reader(nil,ship,world,ship,26)
assert(unavailable.boat==nil and index(unavailable)[topId].aboard, "Keep attachment without guessing yaw")
ship.K2_GetActorRotation=constant({Yaw=0/0})
assert(reader(nil,ship,world,ship,28).boat==nil)

-- A signed save name can differ from the runtime name. Preserve its sign
-- when joining a stack, even with the opposite ID already on the ship.
local signedBase=add("_Large",48000,ship)
signedBase.GetActorSaveName=constant("BP_Inventory_PlayerBox_Large_C_-49000")
local signedMiddle=add("",-47001,signedBase)
add("_Small",-47002,signedMiddle)
local limit="12345678901234567890"
add("",48001,ship,"-"..limit)
for i,suffix in ipairs({"-", "_-", "--1", "-_1", "+1", "__-1", "-1x", "-"..limit.."1"}) do
    add("",48010+i,ship,suffix)
end
local signed=reader(nil,ship,world,ship,34)
assert(#signed.boxes==#moving.boxes+4, "Accept only signed or unsigned IDs with 1 to 20 digits")
local ids=index(signed)
local bottom="BP_Inventory_PlayerBox_Large_C-49000"
local center="BP_Inventory_PlayerBox_C-47001"
local upper="BP_Inventory_PlayerBox_Small_C-47002"
assert(ids[bottom].aboard and ids[baseId] and not ids.BP_Inventory_PlayerBox_Large_C48000)
assert(ids[center].parentBox==bottom and ids[center].items[1].count==3 and ids[midId])
assert(ids[upper].aboard and ids[upper].parentBox==center and ids[topId])
assert(ids["BP_Inventory_PlayerBox_C-"..limit], "Retain all digits without converting to a number")
local newBox=add("",49002,ship)
local newId="BP_Inventory_PlayerBox_C49002"
assert(not index(reader(nil,ship,world,ship,36))[newId], "Do not scan every inventory tick")
assert(index(reader(nil,ship,world,ship,38))[newId].aboard, "Discover deck box after four seconds")
print("Ship storage fixtures passed")
