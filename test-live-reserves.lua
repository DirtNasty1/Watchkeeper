local function fixed(v) return function()return v end end
local function named(v) return {ToString=fixed(v)} end
local function object(n)
    return {IsValid=fixed(true),GetFName=fixed(named(n)),GetFullName=fixed("Actor /Test."..n)}
end
local world=object("Ocean")
local function prop(n,k)
    return {GetFName=fixed(named(n)),GetFullName=fixed(k.."Property "..n)}
end
local function actor(cls,n,parent)
    local a,c=object(n),object(cls)
    a.GetClass,a.GetWorld,a.GetAttachParentActor=fixed(c),fixed(world),fixed(parent)
    c.ForEachProperty=function(_,fn)
        if a.ModuleComponent then fn(prop("ModuleComponent","Object")) end
    end
    c.GetSuperStruct=fixed(nil)
    c.ForEachFunction=function(_,fn)
        for _,key in ipairs({"GetActorSaveName","GetResourceAmount","GetMaxResourceAmount","GetModuleResourcesAvailable","GetModuleMaxResources"}) do
            if a[key] then
                local f=object(key)
                f.GetFunctionFlags=fixed(a.flags or 0)
                f.ForEachProperty=function(_,p)
                    if key=="GetActorSaveName" then p(prop("ReturnValue","Name"))
                    else p(prop("Type",a.param or "Enum"));p(prop("ReturnValue","Float")) end
                end
                fn(f)
            end
        end
    end
    return a
end
local boat=actor("BP_Boat_Barge_C","Barge")
boat.GetModuleResourcesAvailable=fixed(2000)
local enum=object("Enum")
enum.ForEachName=function(_,visit)
    visit(named("Type::Diesel"),23);visit(named("Type::Petrol"),15);visit(named("Type::Electricity"),0)
end
local found={}
local env=setmetatable({log=function()end,StaticFindObject=fixed(enum),
    FindAllOf=function(k)return found[k]end},{__index=_G})
local function read(file)
    local f=assert(io.open(file));local s=f:read("*a");f:close();return s
end
local collect=assert(load(read("boat.lua").."\n"..read("reserves.lua")..
    "\nboatEnum(10);return collectReserves","test","t",env))()
local d,p,b="BP_Module_Diesel_Container_C","BP_Module_Petrol_Container_C","BP_Module_Battery_C"
local function unit(cls,id,parent,amount)
    local a=actor(cls,cls..id,parent)
    local m=actor("Component","Component"..id)
    a.ModuleComponent=m
    m.GetOwner=fixed(a)
    m.GetResourceAmount=function(_,kind)
        assert(kind==({[d]=23,[p]=15,[b]=0})[cls]);return amount
    end
    m.GetMaxResourceAmount=fixed(cls==b and 6000 or 2000)
    return a
end
local tank=unit(d,1,boat,0)
found[d]={tank,unit(d,2,boat,567),unit(d,3,nil,500)}
found[b]={unit(b,4,boat,4800)}
found[p]={unit(p,5,boat,1530)}
local function scan(n,s) return collect(boat,world,n,s or 1) end
assert(not scan(1))
local first=assert(scan(3))
assert(first.count==4 and first.units[d.."1"].amount==0 and first.units[b.."4"].capacity==6000)
table.remove(found[d],1)
assert(not scan(5) and scan(7).count==3)
table.insert(found[d],tank)
assert(not scan(9) and scan(11).count==4)
assert(not scan(13,2) and scan(15,2))
assert(not scan(22,2) and scan(24,2))
tank.ModuleComponent.GetResourceAmount=fixed(-1)
assert(not scan(26,2) and not scan(28,2))
tank.ModuleComponent.GetResourceAmount=fixed(400)
assert(not scan(30) and scan(32).units[d.."1"].amount==400)
table.insert(found[d],tank)
assert(not scan(34) and not scan(36))
found={}
assert(not scan(38) and not scan(40))
-- UE actor names may include an underscore; the wire format never does.
found={[d]={unit(d,"_2",boat,500),unit(d,"_-2",boat,400)}}
assert(not scan(42))
local normalized=assert(scan(44))
assert(normalized.units[d.."2"].amount==500 and normalized.units[d.."-2"].amount==400)
print("Live reserve collector passed")
