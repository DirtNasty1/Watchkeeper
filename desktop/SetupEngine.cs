// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Reflection;
using System.Security.Cryptography;
using Receipt=SetupReceipt;

internal static class SetupEngine {
    const string AppExe="Watchkeeper.exe", SetupExe="WatchkeeperSetup.exe";
    internal const string ReporterExe="Watchkeeper.Reporter.exe";
    const string Live=Receipt.Live, Auto="WatchkeeperAutoOpen";
    static readonly string[] Required = {
        AppExe, "Microsoft.Web.WebView2.Core.dll","Microsoft.Web.WebView2.Wpf.dll","WebView2Loader.dll",
        "LICENSE","ooz-wasm-LICENSE.txt","THIRD_PARTY.md","README.md","README.txt",
#if !SETUP_LOCAL
        "WebView2-LICENSE.txt",
#endif
    };
    static readonly string[] DesktopFiles=Required.Concat(new[]{
        "WebView2-LICENSE.txt","WebView2-NOTICE.txt","WebView2-ThirdPartyNotices.txt"
    }).Distinct().ToArray();
    static readonly string[] ModFiles={"enabled.txt","Scripts/main.lua"};
    internal static string Self {get{return Assembly.GetExecutingAssembly().Location;}}
#if SETUP_TEST
    internal static string TestRoot;
    internal static string Folder {get{return Path.Combine(TestRoot,@"Programs\Watchkeeper");}}
#else
    internal static string Folder {get{return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),@"Programs\Watchkeeper");}}
#endif
    internal static string Exe {get{return Path.Combine(Folder,AppExe);}}
    internal static string Maintenance {get{return Path.Combine(Folder,SetupExe);}}
    internal static string Reporter {get{return Path.Combine(Folder,ReporterExe);}}
    static string ReceiptPath {get{return Path.Combine(Folder,Receipt.FileName);}}
    internal static bool Same(string x,string y) {return String.Equals(x,y,StringComparison.OrdinalIgnoreCase);}
    static Receipt Previous() {return Receipt.Read(ReceiptPath);}
    internal static bool IsInstalled {get{return File.Exists(ReceiptPath);}}
    internal static bool HasDesktopShortcut {get{return IsInstalled && Previous().Desktop;}}
    internal static bool HasLive {get{return IsInstalled && Previous().Tracking;}}
    internal static bool HasAutoOpen {get{return IsInstalled && Previous().Automatic;}}
    internal static string KnownGame {
        get { var prior=Previous();return prior!=null && SetupGame.IsGame(prior.Bin) ? prior.Bin : null; }
    }
    internal static bool HasRuntime {
        get {
            foreach(var where in new[]{Environment.SpecialFolder.ProgramFilesX86,Environment.SpecialFolder.ProgramFiles,Environment.SpecialFolder.LocalApplicationData}) {
                try {
                    string root=Path.Combine(Environment.GetFolderPath(where),@"Microsoft\EdgeWebView\Application");
                    if(Directory.Exists(root) && Directory.EnumerateDirectories(root).Any(dir=>File.Exists(Path.Combine(dir,"msedgewebview2.exe"))))return true;
                } catch(IOException) {} catch(UnauthorizedAccessException) {}
            }
            return false;
        }
    }
    static string Hash(Stream input) {
        using(var sha=SHA256.Create())return BitConverter.ToString(sha.ComputeHash(input)).Replace("-","");
    }
    static string Hash(byte[] data) {using(var s=new MemoryStream(data,false))return Hash(s);}
    static string FileHash(string path) {using(var s=File.OpenRead(path))return Hash(s);}

    // Setup carries the same verified bytes as the updater. Never derive an
    // install destination from an archive entry or extract into the game.
    internal static Dictionary<string,byte[]> Payload() {
        var required=Required.Select(name=>"Watchkeeper/"+name).ToList();
        foreach(var mod in new[]{Live,Auto})foreach(var name in ModFiles)required.Add("optional/"+mod+"/"+name);
        var allowed=new HashSet<string>(DesktopFiles.Select(name=>"Watchkeeper/"+name).Concat(required));
        allowed.Add("release-notes.md");
        var files=new Dictionary<string,byte[]>();
        using(var stream=Assembly.GetExecutingAssembly().GetManifestResourceStream("windows.zip")) {
            if(stream==null || Hash(stream)!=SetupPayload.Sha256)throw new InvalidDataException("The installer is incomplete. Download Setup again.");
            stream.Position=0;
            using(var archive=new ZipArchive(stream,ZipArchiveMode.Read)) {
                long total=0;
                foreach(var member in archive.Entries) {
                    if(!allowed.Remove(member.FullName) || member.Length>32*1024*1024 || (total+=member.Length)>64*1024*1024)
                        throw new InvalidDataException("Unexpected file in installer.");
                    using(var input=member.Open())
                    using(var output=new MemoryStream((int)member.Length)) {
                        input.CopyTo(output);
                        if(output.Length!=member.Length)throw new InvalidDataException("Incomplete installer file.");
                        files.Add(member.FullName,output.ToArray());
                    }
                }
            }
        }
        if(!required.All(files.ContainsKey))throw new InvalidDataException("Missing installer file.");
        return files;
    }
    // The problem reporter travels beside the app ZIP, not inside it: the
    // Update button of Beta 7 to 9 refuses any file it does not know.
    internal static byte[] ReporterBytes() {
        using(var stream=Assembly.GetExecutingAssembly().GetManifestResourceStream(ReporterExe)) {
            if(stream==null || stream.Length>8*1024*1024)throw new InvalidDataException("The installer is incomplete. Download Setup again.");
            using(var m=new MemoryStream()) {
                stream.CopyTo(m);
                var data=m.ToArray();
                if(Hash(data)!=SetupPayload.ReporterSha256)throw new InvalidDataException("The installer is incomplete. Download Setup again.");
                return data;
            }
        }
    }
    // Watchkeeper.exe from Beta 10 places the reporter itself after an
    // in-app update, so a receipt may not list it. Recognise it by name.
    static bool OwnReporter(Receipt prior) {
        if(prior!=null && prior.App.Contains(ReporterExe))return true;
        try {return File.Exists(Reporter) && AssemblyName.GetAssemblyName(Reporter).Name=="Watchkeeper.Reporter";}
        catch(BadImageFormatException) {return false;}
    }
    static void CheckClosed() {
#if !SETUP_TEST
        if(UpdateSwap.GameRunning())throw new IOException("Close The Last Caretaker, then try again.");
        foreach(var p in Process.GetProcessesByName("Watchkeeper")) {
            using(p) { if(!p.HasExited) throw new IOException("Close Watchkeeper, then try again."); }
        }
        foreach(var p in Process.GetProcessesByName("Watchkeeper.Reporter")) {
            using(p) { if(!p.HasExited) throw new IOException("Close the Watchkeeper problem reporter, then try again."); }
        }
#endif
    }
    static void CheckApp(bool removing) {
        SetupFiles.CheckPath(Exe);
        if(!File.Exists(Exe))return;
        var info=FileVersionInfo.GetVersionInfo(Exe);
        if(info.ProductName!="Watchkeeper" || AssemblyName.GetAssemblyName(Exe).Name!="Watchkeeper")
            throw new IOException("A different program is using Watchkeeper's install location. Nothing was replaced.");
        if(!removing && UpdateInstall.Newer(info.ProductVersion,BuildInfo.Version))
            throw new IOException("A newer Watchkeeper is installed. Download Setup for the latest version to change options.");
    }
    static string ModPath(string bin,string name) {
        return SetupFiles.Beneath(bin,@"ue4ss\Mods\"+name.Replace('/','\\'));
    }
    static bool Matches(string path,Receipt record,string key) {
        string hash;
        return record!=null && record.Owned.TryGetValue(key,out hash) && File.Exists(path) && FileHash(path)==hash;
    }
    static void InstallMod(SetupFiles tx,Receipt prior,Receipt next,string mod,Dictionary<string,byte[]> payload) {
        foreach(var name in ModFiles) {
            var key=mod+"/"+name;
            var dest=ModPath(next.Bin,key);
            var data=payload["optional/"+key];
            if(File.Exists(dest) && !(prior!=null && Same(prior.Bin,next.Bin) && Matches(dest,prior,key))) {
                if(FileHash(dest)==Hash(data))continue; // Already supplied by the player.
                throw new IOException("A different copy of "+mod+" is already installed. Setup kept your files. Turn off this option to install just the app.");
            }
            tx.Write(dest,data,true);
            next.Owned.Add(key,Hash(data));
        }
    }
    static void RetireMods(SetupFiles tx,Receipt prior,Receipt next,List<string> warnings) {
        if(prior==null || prior.Owned.Count==0)return;
        if(!SetupGame.IsGame(prior.Bin)) {
            warnings.Add("The previous game installation could not be found. Its mods were left in place.");
            return;
        }
        foreach(string mod in new[]{Live,Auto}) {
            if(next!=null && Same(next.Bin,prior.Bin) && (mod==Live?next.Tracking:next.Automatic))continue;
            foreach(var name in ModFiles) {
                var key=mod+"/"+name;
                if(!prior.Owned.ContainsKey(key))continue;
                var path=ModPath(prior.Bin,key);
                if(!File.Exists(path))continue;
                if(Matches(path,prior,key))tx.Remove(path);
                else warnings.Add("Modified files in "+mod+" were left in place.");
            }
        }
    }
    static void Cleanup(Receipt prior) {
        if(prior==null || prior.Owned.Count==0 || !SetupGame.IsGame(prior.Bin))return;
        foreach(string mod in new[]{Live,Auto}) {
            if(!prior.Owned.ContainsKey(mod+"/Scripts/main.lua"))continue;
            var root=Path.Combine(prior.Bin,@"ue4ss\Mods",mod);
            SetupFiles.RemoveEmpty(Path.Combine(root,"Scripts"));
            SetupFiles.RemoveEmpty(root);
        }
    }
    internal static string Install(bool shortcut,bool live,bool autoOpen,string bin,bool installLoader) {
        CheckClosed();
        var prior=Previous();
        CheckApp(false);
        var files=Payload();
        var reporter=ReporterBytes();
        var warnings=new List<string>();
        var options=live || autoOpen;
        var next=new Receipt {Product="Watchkeeper",Owned=new Dictionary<string,string>(),
            Desktop=shortcut,Tracking=live,Automatic=autoOpen,Bin=options?bin:null};
        var desktop=DesktopFiles.Where(f=>files.ContainsKey("Watchkeeper/"+f)).ToArray();
        next.App=desktop.Concat(new[]{ReporterExe}).ToArray();
        if(prior==null && !File.Exists(Exe) && Directory.Exists(Folder) && Directory.EnumerateFileSystemEntries(Folder).Any())
            throw new IOException("The Watchkeeper app folder already contains other files. Setup left them unchanged.");
        if(prior==null && File.Exists(Maintenance))throw new IOException("A different setup program already exists in the app folder.");
        if(options && !SetupGame.IsGame(bin))throw new IOException("Choose The Last Caretaker game file, or turn off the two game options.");
#if !SETUP_TEST
        if(autoOpen && !System.Text.RegularExpressions.Regex.IsMatch(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),@"^[A-Za-z]:\\[A-Za-z0-9_.\\ -]+$"))
            throw new IOException("Automatic launch cannot use this Windows profile name. Turn off automatic opening and launch Watchkeeper from the shortcut.");
#endif
        using(var tx=new SetupFiles()) {
            if(options) {
                if(!SetupGame.HasLoader(bin)) {
                    var issue=SetupGame.LoaderIssue(bin);
                    if(issue!=null)throw new IOException(issue);
                    if(!installLoader)throw new IOException("Allow Setup to install UE4SS, or turn off live tracking and automatic opening.");
                    // A shared loader is rolled back on failure but never owned
                    // by Watchkeeper's uninstall record. Never replace files.
                    foreach(var item in SetupGame.ReadLoader(bin))
                        tx.Write(SetupFiles.Beneath(bin,item.Key),item.Value,false);
                    if(!SetupGame.HasLoader(bin))throw new IOException("Setup couldn't install UE4SS. Close the game and try again.");
                }
                if(live)SetupGame.CheckMod(bin,Live);
                if(autoOpen)SetupGame.CheckMod(bin,Auto);
            }
            RetireMods(tx,prior,next,warnings);
            if(live)InstallMod(tx,prior,next,Live,files);
            if(autoOpen)InstallMod(tx,prior,next,Auto,files);
            CheckClosed();
            foreach(var name in desktop)tx.Write(Path.Combine(Folder,name),files["Watchkeeper/"+name],true);
            tx.Write(Reporter,reporter,true);
            tx.Write(Maintenance,File.ReadAllBytes(Self),true);
            bool startMenu=SetupShell.Link(tx,false,true,warnings);
            SetupShell.ReporterLink(tx,true,warnings);
            if(shortcut || (prior!=null && prior.Desktop))next.Desktop=SetupShell.Link(tx,true,shortcut,warnings);
            if(!startMenu && !next.Desktop)
                throw new IOException("Another shortcut is already named Watchkeeper in Start. Rename that shortcut or choose a free desktop shortcut and try again.");
            tx.Write(ReceiptPath,next.Encode(),true);
            CheckClosed();
            SetupShell.Register(true);
            tx.Commit();
        }
        Cleanup(prior);
        return String.Join(" ",warnings.Distinct());
    }
    internal static string Uninstall() {
        CheckClosed();
        var prior=Previous();
        if(prior==null)throw new IOException("Watchkeeper is not installed for this Windows account.");
        CheckApp(true);
        var warnings=new List<string>();
        using(var tx=new SetupFiles()) {
            RetireMods(tx,prior,null,warnings);
            if(prior.Desktop)SetupShell.Link(tx,true,false,warnings);
            SetupShell.Link(tx,false,false,warnings);
            SetupShell.ReporterLink(tx,false,warnings);
            if(OwnReporter(prior))tx.Remove(Reporter);
            foreach(var name in DesktopFiles.Where(prior.App.Contains))tx.Remove(Path.Combine(Folder,name));
            tx.Remove(Maintenance);
            tx.Remove(ReceiptPath);
            SetupShell.Register(false);
            tx.Commit();
        }
        Cleanup(prior);
        SetupFiles.RemoveEmpty(Folder);
        return String.Join(" ",warnings.Distinct());
    }
    internal static void Launch() {
        SetupFiles.CheckPath(Exe);
        Process.Start(new ProcessStartInfo(Exe){UseShellExecute=false,WorkingDirectory=Folder});
    }
}
