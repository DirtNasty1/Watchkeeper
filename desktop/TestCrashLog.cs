// SPDX-License-Identifier: GPL-3.0-or-later
#if CRASHLOG_TEST
using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Threading;

// Child processes crash on purpose. Each writes to its own temporary folder.
internal static class TestCrashLog {
    [DllImport("kernel32.dll")] static extern uint SetErrorMode(uint mode);
    static void Check(bool ok,string message) {
        if(!ok)throw new Exception("Crash log: "+message);
    }
    static int Child(string mode,string folder) {
        SetErrorMode(0x0002|0x8000); // No Windows Error Reporting dialog for the intended crash.
        CrashLog.Install(folder,mode=="game"?new[]{"--game-start"}:new string[0],false);
        switch(mode) {
            case "crash":
                CrashLog.BeginStartup();
                CrashLog.Step("creating window");
                throw new InvalidOperationException("Test crash under "+Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData)+
                    " by "+Environment.UserName+" on "+Environment.MachineName);
            case "game":
                CrashLog.BeginStartup();
                CrashLog.Step("second launch");
                return 0;
            case "dispatcher":
                CrashLog.BeginStartup();
                var app=new Application();
                app.DispatcherUnhandledException+=(s,e)=>CrashLog.Dispatcher(e.Exception);
                app.Dispatcher.BeginInvoke(new Action(()=>{throw new ArgumentException("UI test crash");}));
                app.Run();
                return 0;
            case "hang":
                CrashLog.WatchdogSeconds=new[]{1,2};
                CrashLog.Ping=timeout=>false;
                CrashLog.BeginStartup();
                CrashLog.Step("starting WebView2");
                Thread.Sleep(3500);
                return 0;
            case "ready":
                CrashLog.WatchdogSeconds=new[]{1};
                CrashLog.BeginStartup();
                CrashLog.Ready("viewer ready");
                Thread.Sleep(1800);
                return 0;
            case "task":
                Fault();
                Thread.Sleep(500);
                GC.Collect();GC.WaitForPendingFinalizers();GC.Collect();
                Thread.Sleep(300);
                return 0;
        }
        return 2;
    }
    // A separate method, so no local keeps the faulted task reachable.
    [System.Runtime.CompilerServices.MethodImpl(System.Runtime.CompilerServices.MethodImplOptions.NoInlining)]
    static void Fault() {Task.Run(()=>{throw new TimeoutException("unobserved test fault");});}
    static int Run(string mode,string folder) {
        var info=new ProcessStartInfo(Process.GetCurrentProcess().MainModule.FileName,mode+" \""+folder+"\"") {
            UseShellExecute=false,CreateNoWindow=true};
        using(var p=Process.Start(info)) {
            Check(p.WaitForExit(30000),mode+" child did not exit");
            return p.ExitCode;
        }
    }
    static string[] Crashes(string folder) {
        return Directory.Exists(folder)?Directory.GetFiles(folder,"crash-*.txt").OrderBy(f=>f,StringComparer.Ordinal).ToArray():new string[0];
    }
    static void Private(string text,string what) {
        foreach(var secret in new[]{Environment.UserName,Environment.MachineName,
                Environment.GetFolderPath(Environment.SpecialFolder.UserProfile)})
            if(!String.IsNullOrEmpty(secret) && secret.Length>=3)
                Check(text.IndexOf(secret,StringComparison.OrdinalIgnoreCase)<0,what+" contains the user, computer or profile name");
    }
    [STAThread] static int Main(string[] args) {
        if(args.Length==2)return Child(args[0],args[1]);
        string root=Path.Combine(Path.GetTempPath(),"wk-crashlog-"+Guid.NewGuid().ToString("N"));
        try {
            // An unhandled exception writes one report and the startup steps.
            string folder=Path.Combine(root,"crash");
            Check(Run("crash",folder)!=0,"intended crash exited normally");
            var crash=Crashes(folder);
            Check(crash.Length==1,"expected one crash report, found "+crash.Length);
            var text=File.ReadAllText(crash[0]);
            foreach(var field in new[]{"Watchkeeper crash report","Kind: unhandled exception","Watchkeeper: ","Launch: manual","Windows: ",
                    "Process: ",".NET Framework: ","WebView2 Runtime: ","Displays: ","Startup step: creating window",
                    "System.InvalidOperationException: Test crash under %LOCALAPPDATA%","[redacted]"})
                Check(text.Contains(field),"report is missing "+field);
            Private(text,"crash report");
            Check(new FileInfo(crash[0]).Length<64*1024,"report is too large");
            var startup=File.ReadAllText(Path.Combine(folder,"startup.log"));
            Check(startup.Contains("startup log opened") && startup.Contains("creating window") &&
                startup.Contains("crashed: System.InvalidOperationException"),"startup log is missing steps");
            Private(startup,"startup log");

            // The next launch keeps the previous startup log; old reports are pruned.
            for(int i=0;i<12;i++)File.WriteAllText(Path.Combine(folder,"crash-2000010"+(i/10)+"-00000"+(i%10)+"-000-1.txt"),"old");
            Check(Run("game",folder)==0,"game launch failed");
            Check(File.ReadAllText(Path.Combine(folder,"startup-previous.log")).Contains("crashed:"),"previous startup log was not kept");
            Check(File.ReadAllText(Path.Combine(folder,"startup.log")).Contains("Launch: game start"),"launch type missing");
            Check(Run("crash",folder)!=0,"second crash exited normally");
            crash=Crashes(folder);
            Check(crash.Length==10 && crash.Count(f=>File.ReadAllText(f)!="old")==2,
                "expected the newest 10 reports including both real ones, found "+crash.Length);
            Check(File.ReadAllText(crash.Last()).Contains("Test crash"),"newest report was pruned");

            // A WPF dispatcher exception is recorded once and still ends the app.
            folder=Path.Combine(root,"dispatcher");
            Check(Run("dispatcher",folder)!=0,"UI thread crash exited normally");
            crash=Crashes(folder);
            Check(crash.Length==1 && File.ReadAllText(crash[0]).Contains("Kind: UI thread exception") &&
                File.ReadAllText(crash[0]).Contains("UI test crash"),"UI thread crash not recorded exactly once");

            // A hang without an exception is noted with the last startup step.
            folder=Path.Combine(root,"hang");
            Check(Run("hang",folder)==0,"hang child failed");
            startup=File.ReadAllText(Path.Combine(folder,"startup.log"));
            Check(startup.Contains("still starting after 1 s; last step: starting WebView2; UI thread responding: no") &&
                startup.Contains("still starting after 2 s"),"hang was not recorded");
            Check(Crashes(folder).Length==0,"a hang wrote a crash report");
            folder=Path.Combine(root,"ready");
            Check(Run("ready",folder)==0,"ready child failed");
            Check(!File.ReadAllText(Path.Combine(folder,"startup.log")).Contains("still starting"),"watchdog ran after the viewer was ready");

            // Unobserved task faults are recorded without ending the app.
            folder=Path.Combine(root,"task");
            Check(Run("task",folder)==0,"unobserved task fault ended the app");
            crash=Crashes(folder);
            Check(crash.Length==1 && File.ReadAllText(crash[0]).Contains("app kept running") &&
                File.ReadAllText(crash[0]).Contains("unobserved test fault"),"unobserved task fault not recorded");

            // Redaction and failure tolerance.
            var local=Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            Check(CrashLog.Redact(local+@"\Watchkeeper\window.json")==@"%LOCALAPPDATA%\Watchkeeper\window.json","LOCALAPPDATA not redacted");
            // Built at run time: the source package rejects literal profile paths.
            Check(CrashLog.Redact(Path.Combine("D:\\","Users","someone","file.txt"))==@"%USERPROFILE%\file.txt","other profile not redacted");
            Check(CrashLog.Redact(@"\\"+Environment.MachineName+@"\share")==@"\\[redacted]\share" || Environment.MachineName.Length<3,"computer name not redacted");
            Check(CrashLog.Redact(null)==null && CrashLog.Redact("")=="","empty text");
            Console.WriteLine("Crash reports, startup steps, hang notes, UI thread and task faults, pruning and redaction passed.");
            return 0;
        } finally {
            try {if(Directory.Exists(root))Directory.Delete(root,true);} catch(Exception) {}
        }
    }
}
#endif
