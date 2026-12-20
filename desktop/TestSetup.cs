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
        Link(SetupShell.PathFor(desktop),SetupEngine.Exe,expected,desktop?"desktop shortcut":"Start menu shortcut");
    }
    static void Link(string path,string program,bool expected,string label) {
        Check(Path.GetFullPath(path).StartsWith(SetupEngine.TestRoot+@"\",StringComparison.OrdinalIgnoreCase),"shortcut outside fixture");
        Check(File.Exists(path)==expected,label);
        if(!expected)return;
        // Open the shortcut as data. Never execute its target.
        dynamic shell=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell",true));
        dynamic link=null;
        try {
            link=shell.CreateShortcut(path);
            Check(SetupEngine.Same((string)link.TargetPath,program) &&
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
        // The problem reporter and its Start menu entry come and go with the app.
        Check(File.Exists(SetupEngine.Reporter)==installed,"problem reporter file");
        if(installed)Check(File.ReadAllBytes(SetupEngine.Reporter).SequenceEqual(SetupEngine.ReporterBytes()),"problem reporter bytes");
        Link(SetupShell.ReporterPath(),SetupEngine.Reporter,installed,"problem report shortcut");
    }
    // Beta 9 Setup, then the Update button to a version whose Watchkeeper.exe
    // placed the reporter: the receipt does not list it. Repair and uninstall
    // by the new Setup must still handle it; a foreign shortcut is kept.
    static void ReporterAfterUpdate() {
        SetupEngine.Install(false,false,false,null,false);
        State(true,false,false,false);
        var receipt=Path.Combine(SetupEngine.Folder,"setup.json");
        var record=SetupReceipt.Read(receipt);
        Check(record.App.Contains(SetupEngine.ReporterExe),"receipt lists the reporter");
        record.App=record.App.Where(n=>n!=SetupEngine.ReporterExe).ToArray();
        File.WriteAllBytes(receipt,record.Encode());
        SetupEngine.Uninstall();
        State(false,false,false,false);
        Check(!Directory.Exists(SetupEngine.Folder),"app folder left behind");

        // A player's own file with the reporter's name is not removed.
        SetupEngine.Install(false,false,false,null,false);
        record=SetupReceipt.Read(receipt);
        record.App=record.App.Where(n=>n!=SetupEngine.ReporterExe).ToArray();
        File.WriteAllBytes(receipt,record.Encode());
        File.WriteAllText(SetupEngine.Reporter,"not a program");
        SetupEngine.Uninstall();
        Check(File.ReadAllText(SetupEngine.Reporter)=="not a program","unknown file removed");
        File.Delete(SetupEngine.Reporter);
        SetupFiles.RemoveEmpty(SetupEngine.Folder);

        // Someone else's shortcut with the same name: a warning, never a failure.
        var link=SetupShell.ReporterPath();
        Directory.CreateDirectory(Path.GetDirectoryName(link));
        File.WriteAllText(link,"other");
        var warning=SetupEngine.Install(false,false,false,null,false);
        Check(File.ReadAllText(link)=="other" && File.Exists(SetupEngine.Reporter) && SetupEngine.IsInstalled,"foreign shortcut blocked install");
        Check(warning.Contains("problem report"),"no warning for the foreign shortcut: "+warning);
        SetupEngine.Uninstall();
        Check(File.ReadAllText(link)=="other" && !File.Exists(SetupEngine.Reporter),"foreign shortcut removed");
        File.Delete(link);
        Console.WriteLine("Problem reporter installation, repair, unlisted reporter removal and foreign shortcut passed.");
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

        SetupEngine.Install(true,false,false,null,false);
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
        try { SetupEngine.Install(false,true,true,bin,false); }
        catch(IOException e) when (e.Message=="Test registration failure") { failed=true; }
        finally { SetupShell.FailRegistration=false; }
        Check(failed && File.ReadAllBytes(receipt).SequenceEqual(before),"rollback of failed repair");
        State(true,true,false,false);
        Mod(bin,"Watchkeeper",false);
        Mod(bin,"WatchkeeperAutoOpen",false);

        SetupEngine.Install(false,true,true,bin,false);
        State(true,false,true,true);
        Check(SetupEngine.KnownGame==bin,"remembered game");
        Mod(bin,"Watchkeeper",true);
        Mod(bin,"WatchkeeperAutoOpen",true);
        // Stale consent must never replace a loader that appeared since detection.
        SetupEngine.Install(true,true,false,bin,true);
        State(true,true,true,false);
        Check(File.ReadAllText(Path.Combine(bin,"dwmapi.dll"))=="existing" &&
            File.ReadAllText(Path.Combine(bin,@"ue4ss\UE4SS.dll"))=="existing","replaced existing loader");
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
        Check(SetupEngine.Install(true,false,false,null,false).Contains("desktop"),"unavailable desktop warning");
        State(true,false,false,false);
        SetupEngine.Uninstall();
        State(false,false,false,false);
        Check(File.ReadAllText(desktop)=="unavailable","unavailable desktop preserved");
        Console.WriteLine("Start menu fallback with an unavailable desktop passed.");
    }
    static void CleanGame(string bin) {
        Check(Directory.EnumerateFileSystemEntries(bin).Count()==1 && SetupGame.IsGame(bin),
            "game files changed without a completed opt-in");
    }
    static void LoaderConsent() {
        TestSetupGame.Rejected(()=>SetupEngine.Install(false,true,false,null,true),"game file");
        State(false,false,false,false);
        var bin=Game("clean");
        // The desktop app should work on a fresh account with no saves or
        // downloaded ZIP, even if the player has deselected both game options.
        SetupEngine.Install(false,false,false,bin,true);
        State(true,false,false,false);
        CleanGame(bin);
        Check(SetupEngine.KnownGame==null,"app-only installation remembered the game");
        TestSetupGame.Rejected(()=>SetupEngine.Install(false,true,false,bin,false),"Allow");
        TestSetupGame.Rejected(()=>SetupEngine.Install(false,false,true,bin,false),"Allow");
        State(true,false,false,false);
        CleanGame(bin);
        var proxy=Path.Combine(bin,"dwmapi.dll");
        File.WriteAllText(proxy,"other loader");
        TestSetupGame.Rejected(()=>SetupEngine.Install(false,true,true,bin,true),"overwrite");
        Check(File.ReadAllText(proxy)=="other loader" && !Directory.Exists(Path.Combine(bin,"ue4ss")),
            "changed conflicting loader");
        State(true,false,false,false);
        SetupEngine.Uninstall();
        State(false,false,false,false);
        Console.WriteLine("Optional UE4SS consent, desktop-only installation and conflict handling passed.");
    }
    static void BundledInstall() {
        var bin=Game("clean");
        // Force a failure after writing both the new loader and the app. A
        // retry must still see a clean, unmodified game directory.
        SetupShell.FailRegistration=true;
        try {
            TestSetupGame.Rejected(()=>SetupEngine.Install(true,true,true,bin,true),"Test registration failure");
        } finally {SetupShell.FailRegistration=false;}
        State(false,false,false,false);
        CleanGame(bin);

        var loader=SetupGame.ReadLoader(bin);
        SetupEngine.Install(false,true,true,bin,true);
        State(true,false,true,true);
        Mod(bin,"Watchkeeper",true);
        Mod(bin,"WatchkeeperAutoOpen",true);
        Check(SetupGame.HasLoader(bin),"bundled loader");
        foreach(var file in loader)
            Check(File.ReadAllBytes(Path.Combine(bin,file.Key)).SequenceEqual(file.Value),"installed "+file.Key);
        Check(!Directory.EnumerateFiles(SetupEngine.TestRoot,"*.sav",SearchOption.AllDirectories).Any(),
            "created a game save");
        SetupEngine.Install(false,false,true,bin,false);
        State(true,false,false,true);
        Mod(bin,"Watchkeeper",false);
        Mod(bin,"WatchkeeperAutoOpen",true);
        SetupEngine.Uninstall();
        State(false,false,false,false);
        Mod(bin,"Watchkeeper",false);
        Mod(bin,"WatchkeeperAutoOpen",false);
        foreach(var file in loader)
            Check(File.ReadAllBytes(Path.Combine(bin,file.Key)).SequenceEqual(file.Value),"retained "+file.Key);
        Console.WriteLine("Bundled loader installation without saves, rollback, reuse and retention passed.");
    }
    [STAThread]
    static int Main() {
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
            TestTrackingUpdate.Run();
            ExistingLoader();
            SetupEngine.TestRoot=Path.Combine(temp,"restricted");
            DesktopUnavailable();
            SetupEngine.TestRoot=Path.Combine(temp,"consent");
            LoaderConsent();
            SetupEngine.TestRoot=Path.Combine(temp,"bundled");
            BundledInstall();
            SetupEngine.TestRoot=Path.Combine(temp,"reporter");
            ReporterAfterUpdate();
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
