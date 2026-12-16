// SPDX-License-Identifier: GPL-3.0-or-later
#if SETUP_TEST
using System;
using System.IO;
using System.Linq;
using System.Text;
using Result = TrackingUpdate.Result;

internal static class TestTrackingUpdate {
    static void Check(bool ok,string label) {
        if(!ok)throw new Exception("Live tracking update test failed: "+label);
    }
    static byte[] Read(string path) {
        return File.Exists(path)?File.ReadAllBytes(path):null;
    }
    static bool Same(string path,byte[] before) {
        return before==null?!File.Exists(path):File.Exists(path) && File.ReadAllBytes(path).SequenceEqual(before);
    }
    internal static void Run() {
        var parent=SetupEngine.TestRoot;
        try {
            SetupEngine.TestRoot=Path.Combine(parent,"tracking");
            Exercise();
        } finally { SetupEngine.TestRoot=parent; }
    }
    static void Exercise() {
        var payload=SetupEngine.Payload();
        var viewer=System.Reflection.Assembly.Load(payload["Watchkeeper/Watchkeeper.exe"]);
        using(var stream=viewer.GetManifestResourceStream("Watchkeeper.Live.lua"))
        using(var data=new MemoryStream()) {
            Check(stream!=null,"missing live script in viewer");
            stream.CopyTo(data);
            Check(data.ToArray().SequenceEqual(payload["optional/Watchkeeper/Scripts/main.lua"]),
                "viewer and Setup must ship the same live script");
        }
        var root=SetupEngine.TestRoot;
        var app=SetupEngine.Folder;
        var bin=Path.Combine(root,@"Voyage\Binaries\Win64");
        var mods=Path.Combine(bin,@"ue4ss\Mods");
        var receipt=Path.Combine(app,"setup.json");
        var script=Path.Combine(mods,@"Watchkeeper\Scripts\main.lua");
        var enabled=Path.Combine(mods,@"Watchkeeper\enabled.txt");
        var automatic=Path.Combine(mods,@"WatchkeeperAutoOpen\Scripts\main.lua");
        var list=Path.Combine(mods,"mods.txt");
        var loader=Path.Combine(bin,@"ue4ss\UE4SS.dll");
        Directory.CreateDirectory(bin);
        File.WriteAllText(Path.Combine(bin,"VoyageSteam-Win64-Shipping.exe"),"fixture");
        var incoming=Encoding.UTF8.GetBytes("-- next release of the live tracking script\n");
        Func<bool> stopped=()=>false;
        Action<string,Func<bool>> unchanged=(label,running)=>{
            var previous=Read(script);
            var record=Read(receipt);
            var result=TrackingUpdate.Apply(app,incoming,running);
            Check(result!=Result.Updated && Same(script,previous) && Same(receipt,record),label);
        };

        SetupEngine.Install(false,false,false,null,false);
        unchanged("save-only installation",stopped);
        Check(!Directory.Exists(mods),"created the loader without consent");
        // Use Setup's own loader and ownership record in this temporary game.
        SetupEngine.Install(false,false,true,bin,true);
        unchanged("automatic opening alone does not authorize tracking",stopped);
        Check(!Directory.Exists(Path.GetDirectoryName(enabled)),"enabled tracking");
        SetupEngine.Install(false,true,true,bin,false);
        var original=File.ReadAllBytes(script);
        var settings=Path.Combine(root,"settings.json");
        var save=Path.Combine(root,"world.sav");
        var other=Path.Combine(mods,@"Other\Scripts\main.lua");
        Directory.CreateDirectory(Path.GetDirectoryName(other));
        foreach(var path in new[]{settings,save,other})File.WriteAllText(path,"player data");
        var untouched=new[]{settings,save,other,automatic,enabled,loader,list,
            Path.Combine(bin,"dwmapi.dll"),Path.Combine(bin,@"ue4ss\UE4SS-settings.ini")}
            .ToDictionary(path=>path,path=>File.ReadAllBytes(path));

        foreach(var path in new[]{receipt,enabled,script,loader}) {
            File.Move(path,path+".absent");
            unchanged("missing "+Path.GetFileName(path),stopped);
            Check(!File.Exists(path),"recreated "+path);
            File.Move(path+".absent",path);
        }
        File.AppendAllText(list,"\nWatchkeeper : 0\n");
        unchanged("disabled in mods.txt",stopped);
        File.WriteAllBytes(list,untouched[list]);
        File.WriteAllText(script,"-- player changes");
        unchanged("locally modified script",stopped);
        File.WriteAllBytes(script,original);
        unchanged("game already running",()=>true);
        int checks=0;
        unchanged("game started during update",()=>++checks>1);
        Check(checks>1,"game state was never rechecked");
        // Allow the read, then deny replacement of the ownership record.
        using(File.Open(receipt,FileMode.Open,FileAccess.Read,FileShare.Read))
            unchanged("receipt lock must roll back the script",stopped);

        Check(TrackingUpdate.Apply(app,incoming,stopped)==Result.Updated && Same(script,incoming),"owned mod update");
        var updated=File.ReadAllBytes(receipt);
        Check(TrackingUpdate.Apply(app,incoming,stopped)==Result.Current && Same(receipt,updated) &&
            Same(script,incoming),"already current");
        Check(SetupEngine.HasLive && SetupEngine.HasAutoOpen && SetupEngine.KnownGame==bin,"setup options");
        foreach(var entry in untouched)Check(Same(entry.Key,entry.Value),"changed "+entry.Key);
        SetupEngine.Uninstall();
        Check(!File.Exists(script) && !File.Exists(enabled) && !File.Exists(automatic),"uninstall of updated mod");

        // A matching copy supplied by the player is deliberately not owned.
        Directory.CreateDirectory(Path.GetDirectoryName(script));
        File.WriteAllBytes(script,original);
        SetupEngine.Install(false,true,false,bin,false);
        unchanged("player-supplied script",stopped);
        SetupEngine.Uninstall();
        Check(Same(script,original),"claimed player-supplied file");
        Console.WriteLine("Live tracking ownership, update, opt-outs, rollback and uninstall passed.");
    }
}
#endif
