// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;

// What the standalone reporter does, without its window, so tests can run
// it. It reads files only: it never loads or starts Watchkeeper.exe, uses
// no WPF, WebView2 or network code, and builds reports with the same
// ReportPackage code as the Watchkeeper window.
//
// Phase 3 (submission) adds one step after Build: the finished
// ReportPackage (its Id and Zip bytes, which the preview shows) is what
// would be uploaded, after a separate consent. Nothing here changes for it.
internal sealed class ReporterCore {
    internal string Folder;        // The reporter's own folder
    internal string AppData;       // %LOCALAPPDATA%\Watchkeeper
    internal string SetupFolder;   // %LOCALAPPDATA%\Programs\Watchkeeper
    internal string Self;          // Watchkeeper.Reporter.exe
    internal string Version="unknown",Repository="";
    internal byte[] LiveScript;
    internal bool Machine=true;
    internal string GameBin;       // Tests: a fixed game folder
    internal string Saved;         // Tests: a fixed saves folder

    internal string Logs {get{return Path.Combine(AppData,"Logs");}}
    internal string AppExe {get{return Path.Combine(Folder,"Watchkeeper.exe");}}

    internal static ReporterCore Current(string version,string repository,byte[] liveScript) {
        var self=Path.GetFullPath(System.Reflection.Assembly.GetEntryAssembly().Location);
        var local=Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        return new ReporterCore{Self=self,Folder=Path.GetDirectoryName(self),AppData=Path.Combine(local,"Watchkeeper"),
            SetupFolder=Path.Combine(local,@"Programs\Watchkeeper"),Version=version,Repository=repository??"",LiveScript=liveScript};
    }

    // Accepted arguments: --crash <crash file name> or --startup. Anything
    // else, including paths, is ignored and the window opens normally.
    internal sealed class Start {
        internal string Kind="bug";
        internal string Crash;
        internal bool Startup;
    }
    internal Start Parse(string[] args) {
        var s=new Start();
        if(args==null)return s;
        if(args.Length==2 && args[0]=="--crash" && ReportDraft.CrashName.IsMatch(args[1]) && File.Exists(Path.Combine(Logs,args[1]))) {
            s.Kind="crash";
            s.Crash=args[1];
        } else if(args.Length==1 && args[0]=="--startup") {
            s.Kind="crash";
            s.Startup=true;
        }
        return s;
    }

    internal sealed class Crash {
        internal string Name;
        internal string Label;
    }
    // Newest first, with the local time read from the file name.
    internal List<Crash> Crashes(int max=10) {
        var list=new List<Crash>();
        try {
            if(!Directory.Exists(Logs))return list;
            foreach(var f in new DirectoryInfo(Logs).GetFiles("crash-*.txt").Where(f=>ReportDraft.CrashName.IsMatch(f.Name))
                    .OrderByDescending(f=>f.Name,StringComparer.Ordinal).Take(max)) {
                DateTime utc;
                var label=DateTime.TryParseExact(f.Name.Substring(6,19),"yyyyMMdd-HHmmss-fff",CultureInfo.InvariantCulture,
                    DateTimeStyles.AssumeUniversal|DateTimeStyles.AdjustToUniversal,out utc)?
                    utc.ToLocalTime().ToString("g",CultureInfo.CurrentCulture):f.Name;
                list.Add(new Crash{Name=f.Name,Label=label});
            }
        } catch(Exception) {}
        return list;
    }

    // Notes shown above the form. They help the player pick the right
    // report type; the report itself carries the full details.
    internal List<string> Notes() {
        var notes=new List<string>();
        var state=ReportDiagnostics.ProgramState(AppExe,"Watchkeeper");
        if(state=="missing")notes.Add("Watchkeeper.exe is missing from this folder. You can still save a report.");
        else if(!state.StartsWith("present",StringComparison.Ordinal))notes.Add("Watchkeeper.exe looks damaged: "+state+". You can still save a report.");
        var startup=LastStartup();
        if(startup!=null)notes.Add(startup);
        return notes;
    }
    internal string LastStartup() {
        try {
            var path=Path.Combine(Logs,"startup.log");
            if(!File.Exists(path))return null;
            var lines=File.ReadAllLines(path);
            if(lines.Any(l=>l.Contains("  viewer ready")))return null;
            // Steps only: not the watchdog, the log header or the reporter offer.
            var steps=lines.Select(l=>Regex.Match(l.Trim(),@"^\+[0-9.]+ s\s+(.*)$")).Where(m=>m.Success).Select(m=>m.Groups[1].Value)
                .Where(l=>!l.StartsWith("still starting",StringComparison.Ordinal) && l!="startup log opened" && l!="problem reporter opened").ToList();
            var crashed=steps.LastOrDefault(l=>l.StartsWith("crashed: ",StringComparison.Ordinal));
            var last=steps.LastOrDefault(l=>!l.StartsWith("crashed: ",StringComparison.Ordinal))??"unknown";
            if(last.Length>160)last=last.Substring(0,160)+"…";
            var when=File.GetLastWriteTimeUtc(path).ToLocalTime().ToString("g",CultureInfo.CurrentCulture);
            return crashed!=null?"The last Watchkeeper start ("+when+") ended with a crash ("+crashed.Substring(9)+") after this step: "+last+".":
                "The last Watchkeeper start ("+when+") did not finish. Last step: "+last+".";
        } catch(Exception) {return null;}
    }
    // An uninstall by Setup from Beta 9 or earlier leaves the reporter and
    // its shortcut behind: it does not know them. Recognise that state.
    internal bool LeftAfterUninstall {
        get {
            try {
                return SetupFolder!=null && String.Equals(Path.GetFullPath(Folder).TrimEnd('\\'),Path.GetFullPath(SetupFolder).TrimEnd('\\'),StringComparison.OrdinalIgnoreCase) &&
                    !File.Exists(AppExe) && !File.Exists(Path.Combine(Folder,SetupReceipt.FileName)) &&
                    !File.Exists(Path.Combine(Folder,"WebView2Loader.dll")) && !File.Exists(Path.Combine(Folder,"WatchkeeperSetup.exe"));
            } catch(Exception) {return false;}
        }
    }

    internal ReportSources Sources() {
        var local=Path.GetDirectoryName(AppData);
        return new ReportSources{
            AppData=AppData,Install=SetupFolder,Saved=Saved??Path.Combine(local,@"Voyage\Saved"),GameBin=GameBin,
            ExePath=AppExe,ReporterExe=Self,Version=Version,Repository=Repository,
            Source="Watchkeeper problem reporter",LiveScript=LiveScript,Machine=Machine
        };
    }
    internal ReportPackage Build(ReportDraft draft,DateTime now) {
        // Only the in-app, text-only form accepts new feature requests.
        // Reject other kinds before collecting any diagnostics.
        if(draft==null || (draft.Kind!="bug" && draft.Kind!="crash"))
            throw new ArgumentException("Choose a bug report or a crash or startup problem.");
        return ReportPackage.Build(draft,Sources(),null,now);
    }
    // Written beside the destination first, so a failed save never leaves
    // half a ZIP under the chosen name.
    internal static void Save(ReportPackage package,string path) {
        var temp=path+".wk-"+Guid.NewGuid().ToString("N")+".tmp";
        try {
            // The previewed report plus every screenshot.
            var bytes=package.ExportZip();
            using(var f=new FileStream(temp,FileMode.CreateNew,FileAccess.Write,FileShare.None)) {
                f.Write(bytes,0,bytes.Length);
                f.Flush(true);
            }
            if(File.Exists(path))File.Replace(temp,path,null,true);
            else File.Move(temp,path);
        } finally {
            try {if(File.Exists(temp))File.Delete(temp);} catch(Exception) {}
        }
    }

    // The reporter's own failures. Never starts anything.
    internal string WriteCrash(Exception e,DateTime now) {
        try {
            Directory.CreateDirectory(Logs);
            int pid=System.Diagnostics.Process.GetCurrentProcess().Id;
            var path=Path.Combine(Logs,"reporter-crash-"+now.ToString("yyyyMMdd-HHmmss-fff",CultureInfo.InvariantCulture)+"-"+pid+".txt");
            var text=new StringBuilder();
            text.AppendLine("Watchkeeper problem reporter crash report");
            text.AppendLine("Time (UTC): "+now.ToString("yyyy-MM-dd HH:mm:ss",CultureInfo.InvariantCulture));
            text.AppendLine("Reporter: "+Version);
            text.AppendLine();
            text.AppendLine(e==null?"No exception details were provided.":e.ToString());
            var body=ReportRedactor.ForCurrentUser(null,null).Clean(text.ToString());
            if(body.Length>32*1024)body=body.Substring(0,32*1024)+"\r\n[truncated]\r\n";
            File.WriteAllText(path,body,new UTF8Encoding(false));
            foreach(var old in new DirectoryInfo(Logs).GetFiles("reporter-crash-*.txt").OrderByDescending(f=>f.Name,StringComparer.Ordinal).Skip(3))
                try {old.Delete();} catch(Exception) {}
            return path;
        } catch(Exception) {return null;}
    }
}
