// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.Win32;

// Collects what a bug report needs, read only and without the network.
// Shared by Watchkeeper.exe and the standalone reporter: it uses only the
// .NET Framework, Windows Forms' Screen and the Setup helpers that read
// setup.json and the UE4SS layout. Every probe catches its own failures and
// writes "unavailable" instead of guessing. Never read: saves, mod scripts,
// the contents of other programs' files beyond the listed settings keys.
// (Steam's loginusers.vdf is read only by ReportRedactor, for the names it
// removes; nothing from it is ever reported.)
internal enum ReportLevel { Basic, Standard, Extended }

internal sealed class ReportSources {
    internal string AppData;        // %LOCALAPPDATA%\Watchkeeper (logs, window.json)
    internal string Install;        // %LOCALAPPDATA%\Programs\Watchkeeper
    internal string Saved;          // %LOCALAPPDATA%\Voyage\Saved
    internal string GameBin;        // ...\Voyage\Binaries\Win64, or null to detect
    internal string ExePath;        // Watchkeeper.exe: the running app, or the one next to the reporter
    internal string ReporterExe;    // Watchkeeper.Reporter.exe next to it
    internal string ReporterSha256; // The reporter this app carries, when known
    internal string Version="unknown",Repository="";
    internal string Source="Watchkeeper";  // Which program built the report
    internal byte[] LiveScript;     // The tracking script this build installs
    internal bool Machine=true;     // Tests turn off machine-wide probes

    internal static ReportSources Current(string version,string repository,byte[] liveScript,string source) {
        var local=Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        return new ReportSources{
            AppData=Path.Combine(local,"Watchkeeper"),
            Install=Path.Combine(local,@"Programs\Watchkeeper"),
            Saved=Path.Combine(local,@"Voyage\Saved"),
            ExePath=System.Reflection.Assembly.GetEntryAssembly()?.Location,
            ReporterExe=Try(()=>Path.Combine(Path.GetDirectoryName(System.Reflection.Assembly.GetEntryAssembly().Location),"Watchkeeper.Reporter.exe")),
            Version=version,Repository=repository??"",LiveScript=liveScript,Source=source
        };
    }
    static string Try(Func<string> f) {try {return f();} catch(Exception) {return null;}}
}

internal sealed class ReportSection {
    internal readonly string Title;
    internal readonly List<string> Lines=new List<string>();
    internal ReportSection(string title) {Title=title;}
    internal void Add(string name,Func<object> value) {
        string text;
        try {
            var v=value();
            text=v==null?"unavailable":Convert.ToString(v,CultureInfo.InvariantCulture);
            if(text.Length==0)text="(empty)";
        } catch(Exception) {text="unavailable";}
        Lines.Add(name+": "+text.Replace("\r"," ").Replace("\n"," "));
    }
    internal void Note(string text) {Lines.Add(text);}
}

internal sealed class ReportFile {
    internal string Name;   // Path inside the ZIP
    internal string Text;   // Already redacted
}

internal sealed class ReportDiagnostics {
    internal readonly List<ReportSection> Sections=new List<ReportSection>();
    internal readonly List<ReportFile> Logs=new List<ReportFile>();
    internal string GameRoot,SteamLibrary;

    const string LiveFolder="Watchkeeper",AutoFolder="WatchkeeperAutoOpen";
    const int StandardCrashFiles=3,ExtendedCrashFiles=10,MaxLogBytes=64*1024;
    internal static readonly System.Text.RegularExpressions.Regex ReporterCrashName=
        new System.Text.RegularExpressions.Regex(@"\Areporter-crash-[0-9]{8}-[0-9]{6}-[0-9]{3}-[0-9]{1,10}\.txt\z");
    static readonly string[] ProxyNames={"dwmapi.dll","dxgi.dll","d3d11.dll","d3d12.dll","d3d9.dll","dinput8.dll","version.dll",
        "winmm.dll","winhttp.dll","xinput1_3.dll","xinput1_4.dll","xinput9_1_0.dll","opengl32.dll","bcrypt.dll","msimg32.dll"};
    // UE4SS-settings.ini keys that change how mods load. Nothing else is read.
    static readonly string[] LoaderKeys={"ModsFolderPath","ControllingModsTxt","EnableHotReloadSystem","EnableAutoReloadingLuaMods",
        "UseCache","InvalidateCacheIfDLLDiffers","SecondsToScanBeforeGivingUp","bUseUObjectArrayCache","DoEarlyScan",
        "DefaultExecuteInGameThreadMethod","MajorVersion","MinorVersion","DebugBuild","ConsoleEnabled","GuiConsoleEnabled",
        "GuiConsoleVisible","GraphicsAPI","RenderMode","HookProcessInternal","HookProcessLocalScriptFunction","HookInitGameState",
        "HookLoadMap","HookCallFunctionByNameWithArguments","HookBeginPlay","HookEndPlay","HookLocalPlayerExec","HookAActorTick",
        "HookEngineTick","EngineTickResolveMethod","HookGameViewportClientTick","HookUObjectProcessEvent","HookProcessConsoleExec",
        "EnableDumping","FullMemoryDump"};

    internal static ReportDiagnostics Collect(ReportSources src,ReportLevel level,IDictionary<string,object> viewer,DateTime now,string crash=null) {
        var d=new ReportDiagnostics();
        d.crash=crash;
        d.Run(src,level,viewer,now);
        return d;
    }

    SetupReceipt receipt;
    string receiptState,crash;
    string bin;
    List<string> ue4ssLog;    // Last game session's UE4SS.log lines, or null

    void Run(ReportSources src,ReportLevel level,IDictionary<string,object> viewer,DateTime now) {
        ReadReceipt(src);
        bin=src.GameBin;
        if(bin==null && receipt!=null && Try(()=>SetupGame.IsGame(receipt.Bin)))bin=receipt.Bin;
        if(bin==null && src.Machine)bin=Try(()=>SetupGame.Detect());
        if(bin!=null) {
            GameRoot=Try(()=>Path.GetFullPath(Path.Combine(bin,@"..\..\..")));
            var m=GameRoot==null?null:Regex.Match(GameRoot,@"^(.*?)[\\/]steamapps[\\/]common[\\/][^\\/]+$",RegexOptions.IgnoreCase);
            if(m!=null && m.Success)SteamLibrary=m.Groups[1].Value;
            ue4ssLog=ReadLines(Path.Combine(bin,@"ue4ss\UE4SS.log"),level==ReportLevel.Extended?1024*1024:512*1024);
        }
        App(src,now);
        Game(now);
        if(level!=ReportLevel.Basic) {
            Install(src,level);
            Loader();
            Mods(level);
            Components(src);
            Loaders(level);
            Live(src,now);
            Saves(src,now);
        }
        Windows(src);
        if(level!=ReportLevel.Basic) {
            Hardware(src);
            Displays(src);
        }
        Viewer(viewer,level);
        CollectLogs(src,level);
    }

    static T Try<T>(Func<T> f) where T:class {try {return f();} catch(Exception) {return null;}}
    static bool Try(Func<bool> f) {try {return f();} catch(Exception) {return false;}}
    ReportSection Section(string title) {var s=new ReportSection(title);Sections.Add(s);return s;}
    static string YesNo(bool v) {return v?"yes":"no";}
    static string Age(DateTime then,DateTime now) {
        var span=now-then;
        if(span.TotalSeconds<0)return "in the future ("+then.ToString("yyyy-MM-dd HH:mm:ss",CultureInfo.InvariantCulture)+" UTC)";
        string ago=span.TotalSeconds<120?(int)span.TotalSeconds+" s":span.TotalMinutes<120?(int)span.TotalMinutes+" min":
            span.TotalHours<48?(int)span.TotalHours+" h":(int)span.TotalDays+" days";
        return then.ToString("yyyy-MM-dd HH:mm:ss",CultureInfo.InvariantCulture)+" UTC ("+ago+" ago)";
    }
    static string Size(long bytes) {
        return bytes<1024?bytes+" B":bytes<1048576?(bytes/1024.0).ToString("0.0",CultureInfo.InvariantCulture)+" KB":
            (bytes/1048576.0).ToString("0.0",CultureInfo.InvariantCulture)+" MB";
    }
    static bool Plain(FileSystemInfo f) {return f.Exists && (f.Attributes&FileAttributes.ReparsePoint)==0;}
    internal static string Hash(string path,long limit=64L*1024*1024) {
        var f=new FileInfo(path);
        if(!f.Exists)return "missing";
        if(f.Length>limit)return "not hashed ("+Size(f.Length)+")";
        using(var s=new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.ReadWrite|FileShare.Delete))
        using(var sha=SHA256.Create())return BitConverter.ToString(sha.ComputeHash(s)).Replace("-","").ToLowerInvariant();
    }
    static string Hash(byte[] bytes) {
        using(var sha=SHA256.Create())return BitConverter.ToString(sha.ComputeHash(bytes)).Replace("-","").ToLowerInvariant();
    }
    // Reads up to `limit` bytes from the end of a text file another program may be writing.
    internal static string ReadTail(string path,int limit,out bool cut) {
        cut=false;
        var f=new FileInfo(path);
        if(!Plain(f))return null;
        using(var s=new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.ReadWrite|FileShare.Delete)) {
            long start=Math.Max(0,s.Length-limit);
            cut=start>0;
            s.Position=start;
            var bytes=new byte[s.Length-start];
            int read=0,n;
            while(read<bytes.Length && (n=s.Read(bytes,read,bytes.Length-read))>0)read+=n;
            var text=new UTF8Encoding(false,false).GetString(bytes,0,read).TrimStart('\uFEFF');
            if(cut) {int line=text.IndexOf('\n');if(line>=0)text=text.Substring(line+1);}
            return text;
        }
    }
    static List<string> ReadLines(string path,int limit) {
        bool cut;
        var text=Try(()=>ReadTail(path,limit,out cut));
        return text==null?null:text.Replace("\r\n","\n").Split('\n').ToList();
    }
    static string ReadSmall(string path,int limit=262144) {
        var f=new FileInfo(path);
        if(!Plain(f) || f.Length>limit)return null;
        bool cut;
        return ReadTail(path,limit,out cut);
    }

    void ReadReceipt(ReportSources src) {
        try {
            var path=Path.Combine(src.Install,SetupReceipt.FileName);
            receipt=SetupReceipt.Read(path);
            receiptState=receipt==null?"missing (not installed by Setup, or a portable copy)":"present";
        } catch(Exception e) {receiptState="damaged ("+e.GetType().Name+")";}
    }

    void App(ReportSources src,DateTime now) {
        var s=Section("Watchkeeper");
        s.Add("Version",()=>src.Version);
        s.Add("Official build",()=>src.Repository.Length>0?"yes ("+src.Repository+")":"no (custom or development build)");
        s.Add("Report made by",()=>src.Source);
        s.Add("Report time (UTC)",()=>now.ToString("yyyy-MM-dd HH:mm:ss",CultureInfo.InvariantCulture));
        s.Add("Program",()=>src.ExePath);
        s.Add("Program SHA-256",()=>src.ExePath==null?null:Hash(src.ExePath));
        s.Add("Runs from the installed folder",()=>src.ExePath==null?null:YesNo(String.Equals(Path.GetFullPath(Path.GetDirectoryName(src.ExePath)),
            Path.GetFullPath(src.Install),StringComparison.OrdinalIgnoreCase)));
        s.Add("Program state",()=>ProgramState(src.ExePath,"Watchkeeper"));
        s.Add("WebView2 files next to the program",()=>{
            if(src.ExePath==null)return null;
            var dir=Path.GetDirectoryName(src.ExePath);
            var missing=new[]{"Microsoft.Web.WebView2.Core.dll","Microsoft.Web.WebView2.Wpf.dll","WebView2Loader.dll"}
                .Where(n=>!File.Exists(Path.Combine(dir,n))).ToArray();
            return missing.Length==0?"all present":"missing: "+String.Join(", ",missing);
        });
        s.Add("Problem reporter",()=>{
            if(src.ReporterExe==null)return null;
            var state=ProgramState(src.ReporterExe,"Watchkeeper.Reporter");
            if(!File.Exists(src.ReporterExe))return state;
            var hash=Hash(src.ReporterExe);
            return state+", sha256 "+hash+(src.ReporterSha256==null?"":String.Equals(hash,src.ReporterSha256,StringComparison.OrdinalIgnoreCase)?
                " (matches this version)":" (differs from this version)");
        });
        if(src.Machine)s.Add("Process",()=>(IntPtr.Size==8?"64-bit":"32-bit")+", administrator: "+YesNo(Elevated()));
    }
    // Reads metadata only; the program is never loaded or started.
    internal static string ProgramState(string path,string assembly) {
        if(path==null)return null;
        if(!File.Exists(path))return "missing";
        try {
            var name=System.Reflection.AssemblyName.GetAssemblyName(path).Name;
            if(name!=assembly)return "a different program ("+name+")";
            var v=System.Diagnostics.FileVersionInfo.GetVersionInfo(path).ProductVersion;
            return "present, version "+(String.IsNullOrEmpty(v)?"unknown":v);
        } catch(BadImageFormatException) {return "damaged (not a valid program)";}
          catch(Exception e) {return "unreadable ("+e.GetType().Name+")";}
    }

    void Game(DateTime now) {
        var s=Section("The Last Caretaker");
        s.Add("Game found",()=>bin==null?"no (not found in Steam libraries)":"yes, "+(SteamLibrary!=null?"Steam library":"custom folder"));
        if(bin==null)return;
        s.Add("Game folder",()=>GameRoot);
        string manifest=SteamLibrary==null?null:Try(()=>ReadSmall(Path.Combine(SteamLibrary,@"steamapps\appmanifest_1783560.acf")));
        Func<string,string> acf=key=>{
            if(manifest==null)return null;
            var m=Regex.Match(manifest,"\""+key+"\"\\s+\"([^\"]*)\"",RegexOptions.IgnoreCase);
            return m.Success?m.Groups[1].Value:null;
        };
        s.Add("Steam build",()=>acf("buildid"));
        s.Add("Steam target build",()=>{var t=acf("TargetBuildID");return t==null?null:t==acf("buildid")?t+" (up to date)":t+" (update pending)";});
        s.Add("Steam last updated",()=>{var t=acf("LastUpdated");long u;return t!=null && Int64.TryParse(t,out u)?Age(new DateTime(1970,1,1,0,0,0,DateTimeKind.Utc).AddSeconds(u),now):null;});
        s.Add("Steam install state",()=>{var t=acf("StateFlags");return t==null?null:t=="4"?"4 (fully installed)":t+" (not fully installed: updating, validating or damaged)";});
        var exe=Path.Combine(bin,"VoyageSteam-Win64-Shipping.exe");
        s.Add("Game program",()=>{var f=new FileInfo(exe);return f.Exists?Size(f.Length)+", version "+FileVersion(exe)+
            ", changed "+Age(f.LastWriteTimeUtc,now):"missing";});
        s.Add("Game running",()=>Running("VoyageSteam-Win64-Shipping")+Running("Voyage")>0?"yes":"no");
        s.Add("Engine (from UE4SS log)",()=>Find(ue4ssLog,@"Using engine version:\s*(\S+)"));
    }
    static string FileVersion(string path) {
        var v=System.Diagnostics.FileVersionInfo.GetVersionInfo(path).ProductVersion;
        return String.IsNullOrWhiteSpace(v)?"unknown":v.Trim();
    }
    static int Running(string name) {
        var list=System.Diagnostics.Process.GetProcessesByName(name);
        foreach(var p in list)p.Dispose();
        return list.Length;
    }
    static string Find(List<string> lines,string pattern) {
        if(lines==null)return null;
        foreach(var line in lines) {
            var m=Regex.Match(line,pattern);
            if(m.Success)return m.Groups[1].Value.Trim();
        }
        return null;
    }

    void Install(ReportSources src,ReportLevel level) {
        var s=Section("Installation and updates");
        s.Add("Install folder",()=>Directory.Exists(src.Install)?"present":"missing");
        s.Add("Install record (setup.json)",()=>receiptState);
        if(receipt!=null) {
            s.Add("Setup options",()=>"desktop shortcut "+YesNo(receipt.Desktop)+", live tracking "+YesNo(receipt.Tracking)+
                ", open with the game "+YesNo(receipt.Automatic));
            s.Add("Setup game folder still valid",()=>YesNo(SetupGame.IsGame(receipt.Bin)));
            s.Add("Program files",()=>{
                var missing=receipt.App.Where(n=>!File.Exists(Path.Combine(src.Install,n))).ToArray();
                return receipt.App.Length+" recorded"+(missing.Length==0?", all present":", missing: "+String.Join(", ",missing));
            });
        }
        s.Add("Other files in install folder",()=>{
            if(!Directory.Exists(src.Install))return null;
            var known=new HashSet<string>(receipt!=null?receipt.App:new string[0],StringComparer.OrdinalIgnoreCase){SetupReceipt.FileName,"WatchkeeperSetup.exe"};
            var extra=new DirectoryInfo(src.Install).GetFileSystemInfos().Where(f=>!known.Contains(f.Name)).Select(f=>f.Name+(f is DirectoryInfo?"\\":"")).ToArray();
            return extra.Length==0?"none":String.Join(", ",extra.Take(40));
        });
        s.Add("Leftover update files",()=>{
            var found=new List<string>();
            foreach(var dir in new[]{src.Install,bin==null?null:Path.Combine(bin,@"ue4ss\Mods\"+LiveFolder),bin==null?null:Path.Combine(bin,@"ue4ss\Mods\"+LiveFolder+@"\Scripts")})
                if(dir!=null && Directory.Exists(dir))
                    found.AddRange(Directory.GetFiles(dir,".wk-*").Select(Path.GetFileName));
            return found.Count==0?"none":found.Count+" (.wk- backups from an interrupted update or repair)";
        });
        if(src.Machine) {
            s.Add("Windows uninstall entry",()=>{
                using(var k=Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\Watchkeeper")) {
                    if(k==null)return "missing";
                    var v=k.GetValue("DisplayVersion") as string;
                    return "version "+(v??"unknown")+(v==src.Version?" (matches)":" (differs from this program)");
                }
            });
            s.Add("Start menu shortcut",()=>YesNo(File.Exists(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs),"Watchkeeper.lnk"))));
            s.Add("Desktop shortcut",()=>YesNo(File.Exists(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory),"Watchkeeper.lnk"))));
        }
        if(level==ReportLevel.Extended && Directory.Exists(src.Install))
            foreach(var f in new DirectoryInfo(src.Install).GetFiles().OrderBy(f=>f.Name,StringComparer.OrdinalIgnoreCase))
                s.Add("  "+f.Name,()=>Size(f.Length)+", sha256 "+Hash(f.FullName));
    }

    void Loader() {
        var s=Section("UE4SS");
        if(bin==null){s.Note("Not checked: game not found.");return;}
        var dll=Path.Combine(bin,@"ue4ss\UE4SS.dll");
        s.Add("Installed",()=>File.Exists(dll)?"yes":File.Exists(Path.Combine(bin,"UE4SS.dll"))?"old layout (UE4SS.dll next to the game)":"no");
        s.Add("Version (from log)",()=>Find(ue4ssLog,@"UE4SS - (v[^\r\n]+)"));
        s.Add("UE4SS.dll",()=>{var f=new FileInfo(dll);return f.Exists?Size(f.Length)+", build "+FileVersion(dll)+", sha256 "+Hash(dll):null;});
        s.Add("Proxy dwmapi.dll",()=>{var f=new FileInfo(Path.Combine(bin,"dwmapi.dll"));return f.Exists?Size(f.Length)+", sha256 "+Hash(f.FullName):"missing";});
        s.Add("Watchkeeper Setup check",()=>{var issue=SetupGame.LoaderIssue(bin);return issue??(File.Exists(dll)?"ok":"no loader");});
        s.Add("Log",()=>{
            var f=new FileInfo(Path.Combine(bin,@"ue4ss\UE4SS.log"));
            if(!f.Exists)return "missing (the game has not started with UE4SS)";
            return Size(f.Length)+", written "+f.LastWriteTimeUtc.ToString("yyyy-MM-dd HH:mm:ss",CultureInfo.InvariantCulture)+" UTC"+
                (File.Exists(dll) && f.LastWriteTimeUtc<File.GetLastWriteTimeUtc(dll)?" (older than UE4SS.dll)":"");
        });
        s.Add("Fatal errors in last session",()=>ue4ssLog==null?null:ue4ssLog.Count(l=>l.IndexOf("Fatal Error",StringComparison.OrdinalIgnoreCase)>=0).ToString());
        var ini=Try(()=>ReadSmall(Path.Combine(bin,@"ue4ss\UE4SS-settings.ini")));
        if(ini==null){s.Note("UE4SS-settings.ini: unavailable");return;}
        string section="";
        var values=new List<string>();
        foreach(var raw in ini.Replace("\r\n","\n").Split('\n')) {
            var line=raw.Trim();
            var head=Regex.Match(line,@"^\[([^\]]+)\]");
            if(head.Success){section=head.Groups[1].Value;continue;}
            var kv=Regex.Match(line,@"^([A-Za-z0-9_]+)\s*=\s*([^;#]*)");
            if(kv.Success && LoaderKeys.Contains(kv.Groups[1].Value,StringComparer.OrdinalIgnoreCase))
                values.Add(section+"."+kv.Groups[1].Value+"="+kv.Groups[2].Value.Trim());
        }
        s.Add("Settings",()=>values.Count==0?"no relevant keys":String.Join("; ",values));
    }

    sealed class Mod {
        internal string Name; internal bool Folder,EnabledTxt,Lua,Cpp,Library; internal string ModsTxt; internal int TxtOrder=-1,LoadOrder=-1;
        internal List<string> Errors=new List<string>();
    }
    void Mods(ReportLevel level) {
        var s=Section("UE4SS mods");
        if(bin==null){s.Note("Not checked: game not found.");return;}
        var root=Path.Combine(bin,@"ue4ss\Mods");
        if(!Directory.Exists(root)){s.Note("Mods folder: missing");return;}
        var mods=new Dictionary<string,Mod>(StringComparer.OrdinalIgnoreCase);
        Func<string,Mod> get=n=>{Mod m;if(!mods.TryGetValue(n,out m))mods[n]=m=new Mod{Name=n};return m;};
        foreach(var dir in new DirectoryInfo(root).GetDirectories().OrderBy(x=>x.Name,StringComparer.OrdinalIgnoreCase)) {
            var m=get(dir.Name);
            m.Folder=true;
            m.Library=dir.Name.Equals("shared",StringComparison.OrdinalIgnoreCase);
            m.EnabledTxt=File.Exists(Path.Combine(dir.FullName,"enabled.txt"));
            m.Lua=File.Exists(Path.Combine(dir.FullName,@"Scripts\main.lua"));
            m.Cpp=File.Exists(Path.Combine(dir.FullName,@"dlls\main.dll"));
        }
        var txt=Try(()=>ReadSmall(Path.Combine(root,"mods.txt")));
        int order=0;
        if(txt!=null)
            foreach(var raw in txt.Replace("\r\n","\n").Split('\n')) {
                var kv=Regex.Match(raw,@"^\s*([^;:#][^:]*?)\s*:\s*([0-9]+)");
                if(!kv.Success)continue;
                var m=get(kv.Groups[1].Value);
                m.ModsTxt=kv.Groups[2].Value;
                m.TxtOrder=order++;
            }
        int loaded=0;
        bool haveLog=ue4ssLog!=null;
        if(haveLog)
            foreach(var line in ue4ssLog) {
                var start=Regex.Match(line,@"Mod '([^']+)'.*?start",RegexOptions.IgnoreCase);
                if(start.Success){var m=get(start.Groups[1].Value);if(m.LoadOrder<0)m.LoadOrder=loaded++;continue;}
                if(!Regex.IsMatch(line,@"error|fail|exception|cannot|could not|unable|not found",RegexOptions.IgnoreCase))continue;
                foreach(var m in mods.Values)
                    if(!m.Library && m.Errors.Count<5 && Regex.IsMatch(line,@"(?<![\w])"+Regex.Escape(m.Name)+@"(?![\w])",RegexOptions.IgnoreCase))
                        m.Errors.Add(Regex.Replace(line,@"^\[[^\]]*\]\s*","").Trim());
            }
        s.Add("mods.txt",()=>txt==null?"missing":order+" entries");
        s.Add("mods.json (UE4SS 3 format)",()=>YesNo(File.Exists(Path.Combine(root,"mods.json"))));
        s.Add("Last session log",()=>haveLog?loaded+" mods started":"unavailable (no UE4SS.log)");
        s.Note("Columns: installed folder | enabled.txt | mods.txt | type | started in last game session (order) | errors");
        foreach(var m in mods.Values.OrderBy(m=>m.Library).ThenBy(m=>m.LoadOrder<0?int.MaxValue:m.LoadOrder).ThenBy(m=>m.Name,StringComparer.OrdinalIgnoreCase)) {
            if(m.Library){s.Note("- "+m.Name+": shared library folder (not a mod)");continue;}
            var type=m.Lua&&m.Cpp?"Lua + C++":m.Lua?"Lua":m.Cpp?"C++":m.Folder?"no main.lua or dlls\\main.dll":"-";
            var enabled=m.ModsTxt=="0"&&m.EnabledTxt?"conflict: mods.txt says 0 but enabled.txt exists":
                m.ModsTxt=="1"||m.EnabledTxt?"enabled":"not enabled";
            s.Note("- "+m.Name+": "+(m.Folder?"installed":"listed but no folder")+" | enabled.txt "+YesNo(m.EnabledTxt)+
                " | mods.txt "+(m.ModsTxt==null?"-":m.ModsTxt+" (#"+(m.TxtOrder+1)+")")+" | "+type+" | "+enabled+
                " | started: "+(haveLog?m.LoadOrder>=0?"yes (#"+(m.LoadOrder+1)+")":"no":"unavailable")+
                (m.Errors.Count>0?" | errors: "+String.Join(" / ",m.Errors):""));
            if(level==ReportLevel.Extended && m.Folder)
                s.Note("    files: "+ListFiles(Path.Combine(root,m.Name)));
        }
    }
    // Names and sizes only. File contents are never read.
    static string ListFiles(string dir) {
        var files=new DirectoryInfo(dir).GetFiles("*",SearchOption.AllDirectories);
        return files.Length+" ("+String.Join(", ",files.Take(25).Select(f=>f.FullName.Substring(dir.Length+1)+" "+Size(f.Length)))+(files.Length>25?", …":"")+")";
    }

    void Components(ReportSources src) {
        var s=Section("Watchkeeper components");
        if(bin!=null) {
            var mods=Path.Combine(bin,@"ue4ss\Mods");
            var live=Path.Combine(mods,LiveFolder+@"\Scripts\main.lua");
            s.Add("Live tracking script",()=>{
                if(!File.Exists(live))return "missing";
                var have=Hash(live);
                string owned=null;
                if(receipt!=null)receipt.Owned.TryGetValue(SetupReceipt.Live+"/Scripts/main.lua",out owned);
                var parts=new List<string>();
                if(src.LiveScript!=null)parts.Add(have==Hash(src.LiveScript)?"matches this Watchkeeper version":"differs from this version (outdated or modified)");
                if(owned!=null)parts.Add(String.Equals(have,owned,StringComparison.OrdinalIgnoreCase)?"unchanged since Setup":"changed since Setup");
                else parts.Add("not managed by Setup");
                return String.Join(", ",parts)+", sha256 "+have;
            });
            var auto=Path.Combine(mods,AutoFolder+@"\Scripts\main.lua");
            s.Add("Open-with-game script",()=>{
                if(!File.Exists(auto))return "not installed";
                var have=Hash(auto);
                string owned=null;
                if(receipt!=null)receipt.Owned.TryGetValue(AutoFolder+"/Scripts/main.lua",out owned);
                return (owned==null?"not managed by Setup":String.Equals(have,owned,StringComparison.OrdinalIgnoreCase)?"unchanged since Setup":"changed since Setup")+", sha256 "+have;
            });
            s.Add("Other Watchkeeper-like mod folders",()=>{
                if(!Directory.Exists(mods))return null;
                var extra=new DirectoryInfo(mods).GetDirectories().Select(x=>x.Name)
                    .Where(n=>n.IndexOf("watchkeeper",StringComparison.OrdinalIgnoreCase)>=0 && n!=LiveFolder && n!=AutoFolder).ToArray();
                return extra.Length==0?"none":"possible duplicates: "+String.Join(", ",extra);
            });
        }
        if(src.Machine) {
            s.Add("Running Watchkeeper programs",()=>{
                var list=System.Diagnostics.Process.GetProcessesByName("Watchkeeper");
                var paths=new List<string>();
                foreach(var p in list) {
                    try {paths.Add(p.MainModule.FileName);} catch(Exception) {paths.Add("(path unavailable)");}
                    finally {p.Dispose();}
                }
                return list.Length+(paths.Count>0?" ("+String.Join("; ",paths.Distinct(StringComparer.OrdinalIgnoreCase))+")":"");
            });
        }
    }

    void Loaders(ReportLevel level) {
        var s=Section("Other mod loaders and game add-ons");
        if(bin==null){s.Note("Not checked: game not found.");return;}
        s.Add("Proxy DLLs next to the game",()=>{
            var found=ProxyNames.Where(n=>File.Exists(Path.Combine(bin,n))).Select(n=>n+" "+Size(new FileInfo(Path.Combine(bin,n)).Length)).ToArray();
            return found.Length==0?"none":String.Join(", ",found);
        });
        s.Add("Other DLLs next to the game",()=>{
            var known=new HashSet<string>(ProxyNames,StringComparer.OrdinalIgnoreCase){"tbb12.dll","tbbmalloc.dll"};
            var other=Directory.GetFiles(bin,"*.dll").Select(Path.GetFileName).Where(n=>!known.Contains(n)).ToArray();
            return other.Length==0?"none":String.Join(", ",other);
        });
        s.Add("ReShade",()=>YesNo(File.Exists(Path.Combine(bin,"ReShade.ini")) || Directory.Exists(Path.Combine(bin,"reshade-shaders"))));
        s.Add("UE4SS outside its folder",()=>YesNo(File.Exists(Path.Combine(bin,"UE4SS.dll")) || File.Exists(Path.Combine(bin,"UE4SS-settings.ini"))));
        foreach(var pair in new[]{new[]{"Pak mods (Content\\Paks\\~mods)","~mods"},new[]{"Blueprint mods (Content\\Paks\\LogicMods)","LogicMods"}}) {
            var dir=GameRoot==null?null:Path.Combine(GameRoot,@"Voyage\Content\Paks\"+pair[1]);
            s.Add(pair[0],()=>{
                if(dir==null || !Directory.Exists(dir))return "none";
                var paks=Directory.GetFiles(dir,"*.pak",SearchOption.AllDirectories).Select(Path.GetFileName).ToArray();
                int show=level==ReportLevel.Extended?200:30;
                return paks.Length==0?"folder present, no .pak files":paks.Length+": "+String.Join(", ",paks.Take(show))+(paks.Length>show?", …":"");
            });
        }
    }

    void Live(ReportSources src,DateTime now) {
        var s=Section("Live tracking");
        var feed=Path.Combine(src.Saved,"watchkeeper.json");
        s.Add("Position file",()=>{
            var f=new FileInfo(feed);
            if(!f.Exists)return "missing (the bridge has not written since the folder was created, or is not running)";
            return Size(f.Length)+", written "+Age(f.LastWriteTimeUtc,now);
        });
        s.Add("Position file fields",()=>{
            var text=ReadSmall(feed,524288);
            if(text==null)return null;
            var obj=new System.Web.Script.Serialization.JavaScriptSerializer().DeserializeObject(text) as Dictionary<string,object>;
            if(obj==null)return "not valid JSON";
            // Field names only. Positions and session IDs are not reported.
            return "valid JSON with "+String.Join(", ",obj.Keys.OrderBy(k=>k,StringComparer.Ordinal));
        });
        s.Add("Inventory file",()=>{
            var f=new FileInfo(Path.Combine(src.Saved,"watchkeeper-inventory.json"));
            return f.Exists?Size(f.Length)+", written "+Age(f.LastWriteTimeUtc,now):"missing";
        });
        s.Add("Bridge messages in last session",()=>{
            if(ue4ssLog==null)return null;
            var lines=ue4ssLog.Where(l=>l.Contains("[Watchkeeper]")).Select(l=>Regex.Replace(l,@"^\[[^\]]*\]\s*(?:\[Lua\]\s*)?\[Watchkeeper\]\s*","")).ToList();
            return lines.Count==0?"none":lines.Count+" (latest: "+String.Join(" / ",lines.Skip(Math.Max(0,lines.Count-6)))+")";
        });
        s.Add("Open-with-game messages",()=>{
            if(ue4ssLog==null)return null;
            var lines=ue4ssLog.Where(l=>l.Contains("[WatchkeeperAutoOpen]")).Select(l=>Regex.Replace(l,@"^\[[^\]]*\]\s*(?:\[Lua\]\s*)?\[WatchkeeperAutoOpen\]\s*","")).ToList();
            return lines.Count==0?"none":String.Join(" / ",lines.Skip(Math.Max(0,lines.Count-4)));
        });
    }

    void Saves(ReportSources src,DateTime now) {
        var s=Section("Saves");
        var folder=Path.Combine(src.Saved,"SaveGames");
        s.Add("Save folder",()=>Directory.Exists(folder)?"present":"missing");
        if(!Directory.Exists(folder))return;
        s.Add("Save files",()=>{
            var files=new DirectoryInfo(folder).GetFiles("*.sav",SearchOption.AllDirectories).Where(Plain).OrderByDescending(f=>f.LastWriteTimeUtc).ToArray();
            if(files.Length==0)return "none";
            return files.Length+", newest "+Size(files[0].Length)+" written "+Age(files[0].LastWriteTimeUtc,now);
        });
    }

    void Windows(ReportSources src) {
        var s=Section("Windows and runtimes");
        if(!src.Machine){s.Note("Not collected in this test.");return;}
        const string nt=@"SOFTWARE\Microsoft\Windows NT\CurrentVersion";
        s.Add("Windows",()=>{
            // A 32-bit program sees a redirected copy of this key with stale
            // values, so read the 64-bit view. Windows 11 still calls itself
            // "Windows 10" here; its build number tells them apart.
            var name=Reg64(nt,"ProductName")??"Windows";
            int build;
            if(Int32.TryParse(Reg64(nt,"CurrentBuildNumber"),out build) && build>=22000)name=name.Replace("Windows 10","Windows 11");
            return name+" "+Reg64(nt,"DisplayVersion")+", build "+Reg64(nt,"CurrentBuildNumber")+"."+Reg64(nt,"UBR")+
                ", "+(Environment.Is64BitOperatingSystem?"64-bit":"32-bit");
        });
        s.Add(".NET Framework",()=>"v"+Environment.Version+", release "+Reg(@"SOFTWARE\Microsoft\NET Framework Setup\NDP\v4\Full","Release"));
        s.Add("WebView2 Runtime",()=>{
            const string client=@"Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}";
            var found=new List<string>();
            foreach(var key in new[]{@"SOFTWARE\WOW6432Node\"+client,@"SOFTWARE\"+client}) {
                var v=Reg(key,"pv");
                if(v!=null && v!="0.0.0.0"){found.Add("v"+v+" (all users)");break;}
            }
            var user=Reg(@"Software\"+client,"pv",true);
            if(user!=null && user!="0.0.0.0")found.Add("v"+user+" (this user)");
            return found.Count==0?"not found":String.Join(", ",found);
        });
        s.Add("Display language",()=>CultureInfo.CurrentUICulture.Name);
    }
    static string Reg(string key,string name,bool user=false) {
        using(var k=(user?Registry.CurrentUser:Registry.LocalMachine).OpenSubKey(key)) {
            var v=k==null?null:k.GetValue(name);
            return v==null?null:Convert.ToString(v,CultureInfo.InvariantCulture);
        }
    }
    static string Reg64(string key,string name) {
        using(var hive=RegistryKey.OpenBaseKey(RegistryHive.LocalMachine,Environment.Is64BitOperatingSystem?RegistryView.Registry64:RegistryView.Default))
        using(var k=hive.OpenSubKey(key)) {
            var v=k==null?null:k.GetValue(name);
            return v==null?null:Convert.ToString(v,CultureInfo.InvariantCulture);
        }
    }
    static bool Elevated() {
        using(var id=System.Security.Principal.WindowsIdentity.GetCurrent())
            return new System.Security.Principal.WindowsPrincipal(id).IsInRole(System.Security.Principal.WindowsBuiltInRole.Administrator);
    }

    [StructLayout(LayoutKind.Sequential)] struct MemoryStatus {
        public uint Length,Load; public ulong Total,Available,TotalPage,AvailPage,TotalVirtual,AvailVirtual,AvailExtended;
    }
    [DllImport("kernel32.dll")] static extern bool GlobalMemoryStatusEx(ref MemoryStatus m);

    void Hardware(ReportSources src) {
        var s=Section("Hardware");
        if(!src.Machine){s.Note("Not collected in this test.");return;}
        s.Add("CPU",()=>(Reg(@"HARDWARE\DESCRIPTION\System\CentralProcessor\0","ProcessorNameString")??"unknown").Trim()+", "+Environment.ProcessorCount+" logical processors");
        s.Add("Memory",()=>{
            var m=new MemoryStatus{Length=(uint)Marshal.SizeOf(typeof(MemoryStatus))};
            if(!GlobalMemoryStatusEx(ref m))return null;
            return (m.Total/1073741824.0).ToString("0.0",CultureInfo.InvariantCulture)+" GB total, "+
                (m.Available/1073741824.0).ToString("0.0",CultureInfo.InvariantCulture)+" GB free";
        });
        // The display adapter class lists every GPU with its driver. Serial
        // numbers and hardware IDs are not read.
        const string adapters=@"SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}";
        int count=0;
        try {
            using(var root=Registry.LocalMachine.OpenSubKey(adapters))
                foreach(var name in root.GetSubKeyNames().Where(n=>Regex.IsMatch(n,@"^\d{4}$"))) {
                    using(var k=root.OpenSubKey(name)) {
                        var desc=k==null?null:k.GetValue("DriverDesc") as string;
                        if(desc==null)continue;
                        var gpu=k;
                        s.Add("GPU "+(++count),()=>{
                            object mem=gpu.GetValue("HardwareInformation.qwMemorySize")??gpu.GetValue("HardwareInformation.MemorySize");
                            long bytes=0;
                            if(mem is long)bytes=(long)mem; else if(mem is int)bytes=(uint)(int)mem; else if(mem is byte[] && ((byte[])mem).Length>=4)
                                bytes=((byte[])mem).Length>=8?BitConverter.ToInt64((byte[])mem,0):BitConverter.ToUInt32((byte[])mem,0);
                            return desc+", driver v"+(gpu.GetValue("DriverVersion")??"unknown")+" ("+(gpu.GetValue("DriverDate")??"date unknown")+")"+
                                (bytes>0?", "+(bytes/1073741824.0).ToString("0.#",CultureInfo.InvariantCulture)+" GB":"");
                        });
                    }
                }
        } catch(Exception) {}
        if(count==0)s.Add("GPU",()=>null);
    }

    [DllImport("shcore.dll")] static extern int GetDpiForMonitor(IntPtr monitor,int type,out uint x,out uint y);
    [DllImport("user32.dll")] static extern IntPtr MonitorFromPoint(System.Drawing.Point p,uint flags);

    void Displays(ReportSources src) {
        var s=Section("Displays and window");
        if(src.Machine) {
            var screens=Try(()=>System.Windows.Forms.Screen.AllScreens);
            if(screens==null)s.Add("Monitors",()=>null);
            else {
                s.Add("Monitors",()=>screens.Length);
                for(int i=0;i<screens.Length;i++) {
                    var sc=screens[i];
                    s.Add("  #"+(i+1),()=>sc.DeviceName+(sc.Primary?" primary":"")+", "+sc.Bounds.Width+"x"+sc.Bounds.Height+" at "+sc.Bounds.X+","+sc.Bounds.Y+
                        ", work area "+sc.WorkingArea.Width+"x"+sc.WorkingArea.Height+", scale "+Scale(sc));
                }
            }
        }
        var window=src.AppData==null?null:Path.Combine(src.AppData,"window.json");
        s.Add("Saved window (window.json)",()=>{
            if(window==null || !File.Exists(window))return "none";
            var text=ReadSmall(window,4096);
            return text==null?"too large or unreadable":text.Trim();
        });
    }
    static string Scale(System.Windows.Forms.Screen sc) {
        try {
            var monitor=MonitorFromPoint(new System.Drawing.Point(sc.Bounds.X+1,sc.Bounds.Y+1),2);
            uint x,y;
            if(GetDpiForMonitor(monitor,0,out x,out y)==0)return (x*100/96)+"%";
        } catch(Exception) {}
        return "unavailable";
    }

    // Values the page sent: its settings and what it shows. The page sends
    // only listed keys; this list is enforced again here.
    internal static readonly string[] ViewerKeys={"settings","viewer"};
    void Viewer(IDictionary<string,object> viewer,ReportLevel level) {
        var s=Section("Watchkeeper window (reported by the page)");
        if(viewer==null){s.Note("Not available: the report was made outside the Watchkeeper window.");return;}
        int lines=0;
        Action<string,object,int> walk=null;
        walk=(prefix,value,depth)=>{
            if(lines>=120)return;
            var dict=value as IDictionary<string,object>;
            if(dict!=null && depth<4){foreach(var k in dict.Keys.OrderBy(k=>k,StringComparer.Ordinal))walk(prefix+"."+k,dict[k],depth+1);return;}
            var list=value as System.Collections.IList;
            string text;
            if(list!=null)text="["+String.Join(", ",list.Cast<object>().Take(40).Select(o=>Convert.ToString(o,CultureInfo.InvariantCulture)))+"]";
            else text=value==null?"null":value is bool?((bool)value?"true":"false"):Convert.ToString(value,CultureInfo.InvariantCulture);
            if(text.Length>300)text=text.Substring(0,300)+"…";
            var name=prefix.TrimStart('.');
            s.Add(name,()=>text);
            lines++;
        };
        foreach(var key in ViewerKeys) {
            object v;
            if(viewer.TryGetValue(key,out v))walk(key,v,0);
        }
        if(lines==0)s.Note("The page sent no details.");
    }

    void CollectLogs(ReportSources src,ReportLevel level) {
        var logs=src.AppData==null?null:Path.Combine(src.AppData,"Logs");
        // The crash the player chose is always included, at every level.
        bool chosen=false;
        if(crash!=null && logs!=null && ReportDraft.CrashName.IsMatch(crash) && File.Exists(Path.Combine(logs,crash))) {
            AddLog("logs/"+crash,Path.Combine(logs,crash),MaxLogBytes);
            chosen=true;
        }
        if(level==ReportLevel.Basic)return;
        if(logs!=null && Directory.Exists(logs)) {
            int keep=level==ReportLevel.Extended?ExtendedCrashFiles:StandardCrashFiles;
            foreach(var f in new DirectoryInfo(logs).GetFiles("crash-*.txt").Where(f=>ReportDraft.CrashName.IsMatch(f.Name))
                    .OrderByDescending(f=>f.Name,StringComparer.Ordinal).Take(keep))
                if(!(chosen && f.Name==crash))AddLog("logs/"+f.Name,f.FullName,MaxLogBytes);
            // Only the reporter's own crash files, named as the relay expects.
            foreach(var f in new DirectoryInfo(logs).GetFiles("reporter-crash-*.txt").Where(f=>ReporterCrashName.IsMatch(f.Name))
                    .OrderByDescending(f=>f.Name,StringComparer.Ordinal).Take(1))
                AddLog("logs/"+f.Name,f.FullName,MaxLogBytes);
            AddLog("logs/startup.log",Path.Combine(logs,"startup.log"),MaxLogBytes);
            AddLog("logs/startup-previous.log",Path.Combine(logs,"startup-previous.log"),MaxLogBytes);
        }
        if(ue4ssLog!=null) {
            IEnumerable<string> lines;
            if(level==ReportLevel.Extended)lines=ue4ssLog;
            else {
                // Header, mod loading, Lua output and problems. Engine offsets and hooks are left out.
                var keep=new Regex(@"UE4SS - v|Build Configuration|engine version|game executable:|Setting up mods|Loading mods|Starting mods|Mod '|\[Lua\]|"+
                    @"error|fatal|fail|exception|warn|cannot|could not|unable|crash",RegexOptions.IgnoreCase);
                var noise=new Regex(@"Exposing size of|^\[[^\]]*\]\s*[A-Za-z0-9_]+::[A-Za-z0-9_]+\s*=\s*0x");
                lines=ue4ssLog.Where(l=>keep.IsMatch(l) && !noise.IsMatch(l));
            }
            var text=String.Join("\r\n",lines);
            int cap=level==ReportLevel.Extended?512*1024:96*1024;
            if(text.Length>cap)text="[earlier lines omitted]\r\n"+text.Substring(text.Length-cap);
            Logs.Add(new ReportFile{Name=level==ReportLevel.Extended?"logs/UE4SS.log":"logs/UE4SS-excerpt.log",Text=text});
        }
    }
    void AddLog(string name,string path,int limit) {
        bool cut=false;
        var text=Try(()=>ReadTail(path,limit,out cut));
        if(text==null)return;
        Logs.Add(new ReportFile{Name=name,Text=(cut?"[earlier lines omitted]\r\n":"")+text});
    }

    internal string Render() {
        var b=new StringBuilder();
        foreach(var s in Sections) {
            b.Append("== ").Append(s.Title).Append(" ==\r\n");
            foreach(var l in s.Lines)b.Append(l).Append("\r\n");
            b.Append("\r\n");
        }
        return b.ToString();
    }
}
