// SPDX-License-Identifier: GPL-3.0-or-later
#if SETUP_TEST
using System;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;

internal static class TestSetup {
    static void Check(bool ok,string label) {
        if(!ok)throw new Exception("Installer test failed: "+label);
    }
    static string Game(string name) {
        var bin=Path.Combine(SetupEngine.TestRoot,name,@"Voyage\Binaries\Win64");
        Directory.CreateDirectory(bin);
        File.WriteAllText(Path.Combine(bin,"VoyageSteam-Win64-Shipping.exe"),"fixture");
        return bin;
    }
    static void Link(bool desktop,bool expected) {
        var path=SetupShell.PathFor(desktop);
        Check(Path.GetFullPath(path).StartsWith(SetupEngine.TestRoot+@"\",StringComparison.OrdinalIgnoreCase),"shortcut outside fixture");
        Check(File.Exists(path)==expected,desktop?"desktop shortcut":"Start menu shortcut");
        if(!expected)return;
        // Open the shortcut as data. Never execute its target.
        dynamic shell=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell",true));
        dynamic link=null;
        try {
            link=shell.CreateShortcut(path);
            Check(SetupEngine.Same((string)link.TargetPath,SetupEngine.Exe) &&
                String.IsNullOrEmpty((string)link.Arguments),"shortcut target");
        } finally {
            if(link!=null)Marshal.FinalReleaseComObject(link);
            Marshal.FinalReleaseComObject(shell);
        }
    }
    static void State(bool installed,bool desktop,bool live,bool auto) {
        Check(SetupEngine.IsInstalled==installed && SetupShell.Registered==installed,"installation record and registration");
        Check(File.Exists(SetupEngine.Exe)==installed && File.Exists(SetupEngine.Maintenance)==installed,"app and maintenance files");
        Check(SetupEngine.HasDesktopShortcut==desktop && SetupEngine.HasLive==live && SetupEngine.HasAutoOpen==auto,"saved options");
        Link(false,installed);
        Link(true,desktop);
    }
    static void Mod(string bin,string mod,bool present) {
        var root=Path.Combine(bin,@"ue4ss\Mods",mod);
        Check(File.Exists(Path.Combine(root,"enabled.txt"))==present,mod+" activation");
        Check(File.Exists(Path.Combine(root,@"Scripts\main.lua"))==present,mod+" script");
    }
    static void ExistingLoader() {
        var bin=Game("existing");
        var mods=Path.Combine(bin,@"ue4ss\Mods");
        Directory.CreateDirectory(Path.Combine(mods,@"shared\UEHelpers"));
        File.WriteAllText(Path.Combine(bin,"dwmapi.dll"),"existing");
        File.WriteAllText(Path.Combine(bin,@"ue4ss\UE4SS.dll"),"existing");
        File.WriteAllText(Path.Combine(mods,@"shared\UEHelpers\UEHelpers.lua"),"existing");
        var list=Path.Combine(mods,"mods.txt");
        var other=Path.Combine(mods,@"Other\Scripts\main.lua");
        Directory.CreateDirectory(Path.GetDirectoryName(other));
        File.WriteAllText(list,"Other : 1");
        File.WriteAllText(other,"keep");

        SetupEngine.Install(true,false,false,null,null);
        State(true,true,false,false);
        var files=SetupEngine.Payload();
        foreach(var item in files.Where(f=>f.Key.StartsWith("Watchkeeper/",StringComparison.Ordinal))) {
            var dest=Path.Combine(SetupEngine.Folder,Path.GetFileName(item.Key));
            Check(File.ReadAllBytes(dest).SequenceEqual(item.Value),"installation bytes for "+item.Key);
        }
        var receipt=Path.Combine(SetupEngine.Folder,"setup.json");
        var before=File.ReadAllBytes(receipt);
        var note=Path.Combine(SetupEngine.Folder,"player.txt");
        File.WriteAllText(note,"leave this");
        SetupShell.FailRegistration=true;
        bool failed=false;
        try { SetupEngine.Install(false,true,true,bin,null); }
        catch(IOException e) when (e.Message=="Test registration failure") { failed=true; }
        finally { SetupShell.FailRegistration=false; }
        Check(failed && File.ReadAllBytes(receipt).SequenceEqual(before),"rollback of failed repair");
        State(true,true,false,false);
        Mod(bin,"Watchkeeper",false);
        Mod(bin,"WatchkeeperAutoOpen",false);

        SetupEngine.Install(false,true,true,bin,null);
        State(true,false,true,true);
        Check(SetupEngine.KnownGame==bin,"remembered game");
        Mod(bin,"Watchkeeper",true);
        Mod(bin,"WatchkeeperAutoOpen",true);
        SetupEngine.Install(true,true,false,bin,null);
        State(true,true,true,false);
        Mod(bin,"Watchkeeper",true);
        Mod(bin,"WatchkeeperAutoOpen",false);
        var script=Path.Combine(mods,@"Watchkeeper\Scripts\main.lua");
        File.WriteAllText(script,"player edit");
        var warning=SetupEngine.Uninstall();
        State(false,false,false,false);
        Check(!String.IsNullOrEmpty(warning) && File.ReadAllText(script)=="player edit","preserved modified mod");
        Check(!File.Exists(Path.Combine(mods,@"Watchkeeper\enabled.txt")),"removed owned mod marker");
        Check(SetupGame.HasLoader(bin) && File.ReadAllText(list)=="Other : 1" &&
            File.ReadAllText(other)=="keep" && File.ReadAllText(note)=="leave this","preserved unrelated files");
        Console.WriteLine("App installation, repair, shortcuts, rollback, option changes and removal passed.");
    }
    static void DesktopUnavailable() {
        Directory.CreateDirectory(SetupEngine.TestRoot);
        var desktop=Path.GetDirectoryName(SetupShell.PathFor(true));
        File.WriteAllText(desktop,"unavailable");
        Check(SetupEngine.Install(true,false,false,null,null).Contains("desktop"),"unavailable desktop warning");
        State(true,false,false,false);
        SetupEngine.Uninstall();
        State(false,false,false,false);
        Check(File.ReadAllText(desktop)=="unavailable","unavailable desktop preserved");
        Console.WriteLine("Start menu fallback with an unavailable desktop passed.");
    }
    static void Import(string zip) {
        var bin=Game("clean");
        var downloads=Directory.CreateDirectory(Path.Combine(SetupEngine.TestRoot,"Downloads")).FullName;
        var archive=Path.Combine(downloads,"UE4SS TLC v1.4.zip");
        File.Copy(zip,archive);
        var detected=SetupGame.FindDownload(downloads);
        Check(detected==archive,"automatic loader ZIP selection");
        var loader=SetupGame.ReadLoader(detected,bin);
        SetupEngine.Install(false,true,true,bin,detected);
        State(true,false,true,true);
        Mod(bin,"Watchkeeper",true);
        Mod(bin,"WatchkeeperAutoOpen",true);
        Check(SetupGame.HasLoader(bin),"imported loader");
        SetupEngine.Uninstall();
        State(false,false,false,false);
        Mod(bin,"Watchkeeper",false);
        Mod(bin,"WatchkeeperAutoOpen",false);
        foreach(var file in loader)
            Check(File.ReadAllBytes(Path.Combine(bin,file.Key)).SequenceEqual(file.Value),"retained "+file.Key);
        Console.WriteLine("Player-supplied loader import and retention passed.");
    }
    [STAThread]
    static int Main(string[] args) {
        string parent=Path.GetFullPath(Path.GetTempPath()).TrimEnd('\\');
        string name=Path.GetRandomFileName();
        string temp=Path.Combine(parent,name);
        SetupEngine.TestRoot=temp;
        bool created=false;
        try {
            SetupFiles.CheckPath(temp);
            Check(!File.Exists(temp) && !Directory.Exists(temp),"fixture already exists");
            Directory.CreateDirectory(temp);
            created=true;
            TestSetupGame.Run(temp);
            ExistingLoader();
            SetupEngine.TestRoot=Path.Combine(temp,"restricted");
            DesktopUnavailable();
            if(args.Length==1) {
                SetupEngine.TestRoot=Path.Combine(temp,"zip");
                Import(args[0]);
            }
            Check(!Directory.EnumerateFiles(temp,".wk-*",SearchOption.AllDirectories).Any(),"leftover transaction files");
            return 0;
        } catch(Exception ex) {
            Console.Error.WriteLine(ex);
            return 1;
        } finally {
            if(created && Path.GetDirectoryName(Path.GetFullPath(temp))==parent && Path.GetFileName(temp)==name) {
                SetupFiles.CheckPath(temp);
                Directory.Delete(temp,true);
            }
        }
    }
}
#endif
