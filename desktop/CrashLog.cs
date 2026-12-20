// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

// Local diagnostics for players who report that Watchkeeper won't open.
// Nothing is uploaded. Files stay in %LOCALAPPDATA%\Watchkeeper\Logs:
//   crash-*.txt          one per unhandled exception, newest 10 kept
//   startup.log          steps of the current or last GUI launch
//   startup-previous.log the launch before that
// No saves, settings, window titles, user or computer names are recorded,
// and profile paths are replaced by %USERPROFILE% or %LOCALAPPDATA%.
// Every method swallows its own failures: diagnostics never stop the app.
internal static class CrashLog {
    const int MaxCrashFiles=10, MaxCrashBytes=64*1024, MaxStartupBytes=16*1024;
    static readonly object gate=new object();
    static readonly Stopwatch clock=Stopwatch.StartNew();
    static string folder,launch="unknown",stage="starting",startupFile;
    static int startupBytes,unobserved;
    static bool prompt,ready,begun;
    static readonly System.Collections.Generic.List<string> early=new System.Collections.Generic.List<string>();
    static Exception lastLogged;
    static string lastFile;
    static Timer watchdog;

    [DllImport("user32.dll",CharSet=CharSet.Unicode)]
    static extern int MessageBoxW(IntPtr owner,string text,string caption,uint type);

    internal static string Folder {get{return folder;}}
    internal static string Stage {get{return stage;}}

    // Call first in Main, before any other Watchkeeper type is used.
    internal static void Install(string logFolder,string[] args,bool showPrompt) {
        try {
            folder=logFolder;
            prompt=showPrompt;
            launch=args==null || args.Length==0 ? "manual" :
                args.Contains("--game-start") ? "game start" :
                args.Contains("--updated") ? "after update" :
                args.Length==1 && args[0].StartsWith("--",StringComparison.Ordinal) ? args[0].Substring(2) : "other";
            AppDomain.CurrentDomain.UnhandledException+=(s,e)=>Fatal(e.ExceptionObject as Exception,"unhandled exception",true);
            TaskScheduler.UnobservedTaskException+=(s,e)=>{
                // .NET 4.5+ keeps running after an unobserved task fault. Record a few.
                if(Interlocked.Increment(ref unobserved)<=3)Write(e.Exception,"unobserved task exception",false);
            };
        } catch(Exception) {}
    }

    // WPF dispatcher exceptions are recorded here and still end the app,
    // as they did before; the AppDomain handler then skips the duplicate.
    // The message waits for the AppDomain handler, after WPF has stopped.
    internal static void Dispatcher(Exception e) {Fatal(e,"UI thread exception",false);}

    static void Fatal(Exception e,string kind,bool notify) {
        string file;
        lock(gate) {
            if(e==null || !ReferenceEquals(e,lastLogged)) {
                lastLogged=e;
                Step("crashed: "+(e==null?"unknown":e.GetType().FullName));
                lastFile=Write(e,kind,true);
            }
            file=lastFile;
        }
        if(notify && prompt && file!=null) {
            // MB_ICONERROR. No MB_SETFOREGROUND: a game keeps focus.
            Offer("Watchkeeper closed unexpectedly.\n\nA crash report was saved to:\n"+Redact(file),
                "\n\nPlease include it when reporting the problem. It contains no saves or account details.",
                "Watchkeeper","--crash "+Path.GetFileName(file),0x10);
        }
    }

    // The problem reporter, set by Watchkeeper.exe once it exists next to
    // it. Never set in the update helper or console modes.
    internal static string ReporterPath;
    internal static Func<string,string,uint,int> Box=(text,caption,type)=>MessageBoxW(IntPtr.Zero,text,caption,type);
    internal static Action<string,string> StartReporter=(exe,args)=>{
        using(Process.Start(new ProcessStartInfo(exe,args){UseShellExecute=false,WorkingDirectory=Path.GetDirectoryName(exe)})){}
    };
    internal const int OfferMinutes=10;
    // Asks once whether to open the reporter, at most every 10 minutes, so
    // a program that keeps failing never opens a stream of prompts. The
    // reporter never starts Watchkeeper, so there is no loop between them.
    internal static void Offer(string message,string plain,string caption,string args,uint icon) {
        try {
            if(ReporterPath==null || !File.Exists(ReporterPath) || !OfferAllowed()) {Box(message+plain,caption,icon);return;}
            NoteOffer();
            // MB_YESNO; IDYES is 6.
            if(Box(message+"\n\nOpen the Watchkeeper problem reporter? Nothing is sent unless you choose to.",caption,icon|0x4)!=6)return;
            Step("problem reporter opened");
            StartReporter(ReporterPath,args);
        } catch(Exception) {}
    }
    static string OfferFile {get{return folder==null?null:Path.Combine(folder,"reporter-offer.txt");}}
    static bool OfferAllowed() {
        try {
            long ticks;
            var file=OfferFile;
            if(file==null)return false;
            if(!File.Exists(file) || !Int64.TryParse(File.ReadAllText(file).Trim(),out ticks))return true;
            var since=DateTime.UtcNow-new DateTime(ticks,DateTimeKind.Utc);
            return since<TimeSpan.Zero || since>=TimeSpan.FromMinutes(OfferMinutes);
        } catch(Exception) {return false;}
    }
    static void NoteOffer() {
        Directory.CreateDirectory(folder);
        File.WriteAllText(OfferFile,DateTime.UtcNow.Ticks.ToString(System.Globalization.CultureInfo.InvariantCulture));
    }

    static string Write(Exception e,string kind,bool fatal) {
        try {
            if(folder==null)return null;
            Directory.CreateDirectory(folder);
            var now=DateTime.UtcNow;
            int pid;
            using(var self=Process.GetCurrentProcess())pid=self.Id;
            var path=Path.Combine(folder,"crash-"+now.ToString("yyyyMMdd-HHmmss-fff")+"-"+pid+".txt");
            var text=new StringBuilder();
            text.AppendLine(fatal?"Watchkeeper crash report":"Watchkeeper error report (app kept running)");
            text.AppendLine("Kind: "+kind);
            Environment(text,now);
            text.AppendLine("Startup step: "+stage+" ("+Elapsed()+" after start)");
            text.AppendLine();
            text.AppendLine(e==null?"No exception details were provided.":Redact(e.ToString()));
            var body=text.ToString();
            if(Encoding.UTF8.GetByteCount(body)>MaxCrashBytes)body=body.Substring(0,MaxCrashBytes/2)+"\r\n[truncated]\r\n";
            File.WriteAllText(path,body,new UTF8Encoding(false));
            Prune();
            return path;
        } catch(Exception) {return null;}
    }

    static void Prune() {
        try {
            foreach(var old in new DirectoryInfo(folder).GetFiles("crash-*.txt")
                .OrderByDescending(f=>f.Name,StringComparer.Ordinal).Skip(MaxCrashFiles))
                old.Delete();
        } catch(Exception) {}
    }

    static void Environment(StringBuilder text,DateTime now) {
        Line(text,"Time (UTC)",()=>now.ToString("yyyy-MM-dd HH:mm:ss"));
        Line(text,"Watchkeeper",()=>Version());
        Line(text,"Launch",()=>launch);
        Line(text,"Windows",()=>Windows());
        Line(text,"Process",()=>(IntPtr.Size==8?"64-bit":"32-bit")+" on "+
            (System.Environment.Is64BitOperatingSystem?"64-bit":"32-bit")+" Windows, administrator: "+(Elevated()?"yes":"no"));
        Line(text,".NET Framework",()=>System.Environment.Version+", release "+Registry(@"SOFTWARE\Microsoft\NET Framework Setup\NDP\v4\Full","Release",false));
        Line(text,"WebView2 Runtime",()=>WebView2());
        Line(text,"Displays",()=>Displays());
    }
    static void Line(StringBuilder text,string name,Func<string> value) {
        string v;
        try {v=value();} catch(Exception) {v="unavailable";}
        text.AppendLine(name+": "+v);
    }
    static string Version() {
        var asm=System.Reflection.Assembly.GetEntryAssembly();
        if(asm==null)return "unknown";
        var info=(System.Reflection.AssemblyInformationalVersionAttribute)Attribute.GetCustomAttribute(asm,
            typeof(System.Reflection.AssemblyInformationalVersionAttribute));
        return info!=null?info.InformationalVersion:asm.GetName().Version.ToString();
    }
    // This 32-bit program would otherwise read the WOW6432Node copy of this
    // key, which can hold another edition (seen: "Enterprise" on Pro).
    internal static string Windows() {
        const string key=@"SOFTWARE\Microsoft\Windows NT\CurrentVersion";
        string build=Registry64(key,"CurrentBuildNumber");
        return WindowsName(Registry64(key,"ProductName"),build)+" "+Registry64(key,"DisplayVersion")+
            ", build "+build+"."+Registry64(key,"UBR");
    }
    // Windows 11 still names itself "Windows 10" in ProductName.
    internal static string WindowsName(string productName,string build) {
        if(String.IsNullOrEmpty(productName) || productName=="unknown")return "Windows";
        int number;
        return Int32.TryParse(build,out number) && number>=22000?productName.Replace("Windows 10","Windows 11"):productName;
    }
    static string Registry64(string key,string name) {
        try {
            var view=System.Environment.Is64BitOperatingSystem?Microsoft.Win32.RegistryView.Registry64:Microsoft.Win32.RegistryView.Default;
            using(var hive=Microsoft.Win32.RegistryKey.OpenBaseKey(Microsoft.Win32.RegistryHive.LocalMachine,view))
            using(var k=hive.OpenSubKey(key)) {
                var v=k==null?null:k.GetValue(name);
                return v==null?"unknown":Convert.ToString(v,System.Globalization.CultureInfo.InvariantCulture);
            }
        } catch(Exception) {return "unknown";}
    }
    static string WebView2() {
        // The Evergreen Runtime's documented registration, per machine or per user.
        const string client=@"Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}";
        foreach(var key in new[]{@"SOFTWARE\WOW6432Node\"+client,@"SOFTWARE\"+client}) {
            var v=Registry(key,"pv",false);
            if(v!="unknown" && v!="0.0.0.0")return v;
        }
        var user=Registry(@"Software\"+client,"pv",true);
        return user!="unknown" && user!="0.0.0.0"?user+" (per user)":"not found";
    }
    static string Registry(string key,string name,bool user) {
        try {
            using(var k=(user?Microsoft.Win32.Registry.CurrentUser:Microsoft.Win32.Registry.LocalMachine).OpenSubKey(key)) {
                var v=k==null?null:k.GetValue(name);
                return v==null?"unknown":Convert.ToString(v,System.Globalization.CultureInfo.InvariantCulture);
            }
        } catch(Exception) {return "unknown";}
    }
    static bool Elevated() {
        using(var id=System.Security.Principal.WindowsIdentity.GetCurrent())
            return new System.Security.Principal.WindowsPrincipal(id).IsInRole(System.Security.Principal.WindowsBuiltInRole.Administrator);
    }
    static string Displays() {
        // Sizes and arrangement only. Monitor names and models are not recorded.
        var screens=System.Windows.Forms.Screen.AllScreens;
        return screens.Length+" ("+String.Join("; ",screens.Select((s,i)=>"#"+(i+1)+(s.Primary?" primary ":" ")+
            s.Bounds.Width+"x"+s.Bounds.Height+" at "+s.Bounds.X+","+s.Bounds.Y+
            ", work area "+s.WorkingArea.Width+"x"+s.WorkingArea.Height))+")";
    }

    // Replace profile paths and account names. Windows paths contain the
    // user name; machine names can appear in UNC paths.
    internal static string Redact(string text) {
        if(String.IsNullOrEmpty(text))return text;
        try {
            foreach(var pair in new[]{
                new[]{System.Environment.GetFolderPath(System.Environment.SpecialFolder.LocalApplicationData),"%LOCALAPPDATA%"},
                new[]{System.Environment.GetFolderPath(System.Environment.SpecialFolder.ApplicationData),"%APPDATA%"},
                new[]{System.Environment.GetFolderPath(System.Environment.SpecialFolder.UserProfile),"%USERPROFILE%"},
                new[]{Path.GetTempPath().TrimEnd('\\'),"%TEMP%"}})
                if(!String.IsNullOrEmpty(pair[0]) && pair[0].Length>3)
                    text=Regex.Replace(text,Regex.Escape(pair[0]),pair[1].Replace("$","$$"),RegexOptions.IgnoreCase);
            text=Regex.Replace(text,@"(?i)\b[A-Z]:\\Users\\[^\\\r\n""]+","%USERPROFILE%");
            foreach(var name in new[]{System.Environment.UserName,System.Environment.MachineName})
                if(!String.IsNullOrEmpty(name) && name.Length>=3)
                    text=Regex.Replace(text,@"(?<![A-Za-z0-9])"+Regex.Escape(name)+@"(?![A-Za-z0-9])","[redacted]",RegexOptions.IgnoreCase);
        } catch(Exception) {}
        return text;
    }

    static string Elapsed() {return (clock.ElapsedMilliseconds/1000.0).ToString("0.000",System.Globalization.CultureInfo.InvariantCulture)+" s";}

    // Startup steps. Begin only once this process owns the single-instance
    // lock, so a second launch never overwrites the running window's log.
    internal static void BeginStartup() {
        lock(gate) {
            try {
                if(folder==null || startupFile!=null)return;
                Directory.CreateDirectory(folder);
                startupFile=Path.Combine(folder,"startup.log");
                var previous=Path.Combine(folder,"startup-previous.log");
                if(File.Exists(startupFile)) {
                    if(File.Exists(previous))File.Delete(previous);
                    File.Move(startupFile,previous);
                }
                var text=new StringBuilder();
                text.AppendLine("Watchkeeper startup log");
                Environment(text,DateTime.UtcNow);
                File.WriteAllText(startupFile,text.ToString(),new UTF8Encoding(false));
                startupBytes=text.Length;
            } catch(Exception) {startupFile=null;}
            begun=true;
        }
        Step("startup log opened");
        // Steps from before the single-instance check, such as the reporter.
        string[] queued;
        lock(gate){queued=early.ToArray();early.Clear();}
        foreach(var line in queued)Step(line);
        try {
            // Hangs leave no exception. Note how far startup got if the
            // window has not finished loading after 15, 60 and 180 seconds.
            int checks=0;
            int[] at=WatchdogSeconds;
            watchdog=new Timer(delegate{
                if(ready || checks>=at.Length){if(watchdog!=null)watchdog.Dispose();return;}
                Step("still starting after "+at[checks]+" s; last step: "+stage+"; UI thread responding: "+Responsive());
                checks++;
                if(checks<at.Length)watchdog.Change((at[checks]-at[checks-1])*1000,Timeout.Infinite);
            },null,at[0]*1000,Timeout.Infinite);
        } catch(Exception) {}
    }

    internal static int[] WatchdogSeconds={15,60,180};
    internal static Func<int,bool> Ping;   // Set by the app: true if the UI thread runs work in time.
    static string Responsive() {
        try {return Ping==null?"unknown":Ping(2000)?"yes":"no";} catch(Exception) {return "unknown";}
    }

    internal static void Step(string message) {
        lock(gate) {
            try {
                if(message!="startup log opened" && !message.StartsWith("still starting",StringComparison.Ordinal) &&
                   !message.StartsWith("crashed",StringComparison.Ordinal))
                    stage=message;
                if(!begun){if(early.Count<8)early.Add(message);return;}
                if(startupFile==null || startupBytes>=MaxStartupBytes)return;
                var line="+"+Elapsed()+"  "+Redact(message)+"\r\n";
                if(startupBytes+line.Length>MaxStartupBytes)line="[log limit reached]\r\n";
                File.AppendAllText(startupFile,line,new UTF8Encoding(false));
                startupBytes+=line.Length;
            } catch(Exception) {}
        }
    }

    internal static void Ready(string message) {
        ready=true;
        Step(message);
        try {if(watchdog!=null)watchdog.Dispose();} catch(Exception) {}
    }
}
