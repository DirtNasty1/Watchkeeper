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
        if(mode.StartsWith("offer",StringComparison.Ordinal)) {
            // A crash with a stand-in reporter. Records each message box and
            // launch instead of showing or starting anything.
            CrashLog.Install(folder,new string[0],mode!="offer-console");
            var stand=Path.Combine(folder,"Watchkeeper.Reporter.exe");
            if(mode!="offer-none"){Directory.CreateDirectory(folder);File.WriteAllText(stand,"stand-in");CrashLog.ReporterPath=stand;}
            CrashLog.Box=(text,caption,type)=>{
                File.AppendAllText(Path.Combine(folder,"box.txt"),type+"|"+text.Replace("\n"," ")+"\r\n");
                return mode=="offer-no"?7:6;
            };
            CrashLog.StartReporter=(exe,a)=>File.AppendAllText(Path.Combine(folder,"start.txt"),exe+"|"+a+"\r\n");
            if(mode=="offer-chart"){CrashLog.BeginStartup();CrashLog.Offer("Unable to open the chart. test","","Watchkeeper","--startup",0);return 0;}
            CrashLog.BeginStartup();
            throw new InvalidOperationException("Offer test crash");
        }
        CrashLog.Install(folder,mode=="game"?new[]{"--game-start"}:new string[0],false);
        switch(mode) {
            case "early":
                CrashLog.Step("reporter: installed 1.2.3");
                CrashLog.BeginStartup();
                CrashLog.Step("creating window");
                return 0;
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

            // Steps before the startup log opens, such as placing the
            // reporter, are written once it opens.
            folder=Path.Combine(root,"early");
            Check(Run("early",folder)==0,"early child failed");
            startup=File.ReadAllText(Path.Combine(folder,"startup.log"));
            Check(startup.IndexOf("reporter: installed 1.2.3")>startup.IndexOf("startup log opened") &&
                startup.IndexOf("reporter: installed 1.2.3")<startup.IndexOf("creating window"),"early step not recorded in order");

            // Offering the problem reporter after a crash.
            folder=Path.Combine(root,"offer");
            Check(Run("offer-yes",folder)!=0,"offer crash exited normally");
            var boxes=File.ReadAllLines(Path.Combine(folder,"box.txt"));
            var starts=File.ReadAllLines(Path.Combine(folder,"start.txt"));
            crash=Crashes(folder);
            Check(boxes.Length==1 && boxes[0].StartsWith("20|") && boxes[0].Contains("Open the Watchkeeper problem reporter?") &&
                boxes[0].Contains("Nothing is sent unless you choose to."),"crash did not ask once with Yes/No: "+String.Join(" / ",boxes));
            Check(crash.Length==1 && starts.Length==1 && starts[0]==Path.Combine(folder,"Watchkeeper.Reporter.exe")+"|--crash "+Path.GetFileName(crash[0]),
                "reporter not started once with the crash file name: "+String.Join(" / ",starts));
            Check(File.Exists(Path.Combine(folder,"reporter-offer.txt")),"offer time not recorded");
            Check(File.ReadAllText(Path.Combine(folder,"startup.log")).Contains("problem reporter opened"),"offer not in startup log");
            // A second crash within 10 minutes shows the plain message only.
            Check(Run("offer-yes",folder)!=0,"second offer crash exited normally");
            boxes=File.ReadAllLines(Path.Combine(folder,"box.txt"));
            Check(boxes.Length==2 && boxes[1].StartsWith("16|") && boxes[1].Contains("Please include it") &&
                File.ReadAllLines(Path.Combine(folder,"start.txt")).Length==1,"repeated crash offered the reporter again");
            // After 10 minutes, or with a clock set back, it may ask again.
            File.WriteAllText(Path.Combine(folder,"reporter-offer.txt"),DateTime.UtcNow.AddMinutes(-CrashLog.OfferMinutes-1).Ticks.ToString());
            Check(Run("offer-yes",folder)!=0,"third offer crash exited normally");
            Check(File.ReadAllLines(Path.Combine(folder,"start.txt")).Length==2,"offer not repeated after 10 minutes");
            File.WriteAllText(Path.Combine(folder,"reporter-offer.txt"),DateTime.UtcNow.AddDays(2).Ticks.ToString());
            Check(Run("offer-yes",folder)!=0,"fourth offer crash exited normally");
            Check(File.ReadAllLines(Path.Combine(folder,"start.txt")).Length==3,"future offer time blocked the offer");
            File.WriteAllText(Path.Combine(folder,"reporter-offer.txt"),"not a time");
            Check(Run("offer-no",folder)!=0,"declined offer crash exited normally");
            Check(File.ReadAllLines(Path.Combine(folder,"start.txt")).Length==3 &&
                File.ReadAllLines(Path.Combine(folder,"box.txt")).Last().StartsWith("20|"),"No still started the reporter");
            // No reporter: the Beta 9 message. Console modes: no message.
            folder=Path.Combine(root,"offer-none");
            Check(Run("offer-none",folder)!=0,"no-reporter crash exited normally");
            boxes=File.ReadAllLines(Path.Combine(folder,"box.txt"));
            Check(boxes.Length==1 && boxes[0].StartsWith("16|") && boxes[0].Contains("Please include it") &&
                !File.Exists(Path.Combine(folder,"start.txt")),"missing reporter changed the crash message");
            folder=Path.Combine(root,"offer-console");
            Check(Run("offer-console",folder)!=0,"console crash exited normally");
            Check(!File.Exists(Path.Combine(folder,"box.txt")) && Crashes(folder).Length==1,"console mode showed a message");
            // The chart error offers it for startup problems.
            folder=Path.Combine(root,"offer-chart");
            Check(Run("offer-chart",folder)==0,"chart offer failed");
            Check(File.ReadAllLines(Path.Combine(folder,"box.txt"))[0].StartsWith("4|Unable to open the chart. test") &&
                File.ReadAllLines(Path.Combine(folder,"start.txt"))[0].EndsWith("|--startup"),"chart error did not offer the reporter");

            // Redaction and failure tolerance.
            var local=Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            Check(CrashLog.Redact(local+@"\Watchkeeper\window.json")==@"%LOCALAPPDATA%\Watchkeeper\window.json","LOCALAPPDATA not redacted");
            // Built at run time: the source package rejects literal profile paths.
            Check(CrashLog.Redact(Path.Combine("D:\\","Users","someone","file.txt"))==@"%USERPROFILE%\file.txt","other profile not redacted");
            Check(CrashLog.Redact(@"\\"+Environment.MachineName+@"\share")==@"\\[redacted]\share" || Environment.MachineName.Length<3,"computer name not redacted");
            Check(CrashLog.Redact(null)==null && CrashLog.Redact("")=="","empty text");

            // Windows edition: the 64-bit registry view, and Windows 11 by build number.
            Check(CrashLog.WindowsName("Windows 10 Pro","26300")=="Windows 11 Pro","Windows 11 named as Windows 10");
            Check(CrashLog.WindowsName("Windows 10 Pro","22000")=="Windows 11 Pro","first Windows 11 build");
            Check(CrashLog.WindowsName("Windows 10 Pro","19045")=="Windows 10 Pro","Windows 10 renamed");
            Check(CrashLog.WindowsName("Windows 10 Enterprise LTSC","x")=="Windows 10 Enterprise LTSC","unknown build renamed");
            Check(CrashLog.WindowsName(null,"26300")=="Windows" && CrashLog.WindowsName("unknown","26300")=="Windows","missing name");
            const string nt=@"SOFTWARE\Microsoft\Windows NT\CurrentVersion";
            using(var hive=Microsoft.Win32.RegistryKey.OpenBaseKey(Microsoft.Win32.RegistryHive.LocalMachine,
                Environment.Is64BitOperatingSystem?Microsoft.Win32.RegistryView.Registry64:Microsoft.Win32.RegistryView.Default))
            using(var key=hive.OpenSubKey(nt)) {
                var expected=CrashLog.WindowsName((string)key.GetValue("ProductName"),(string)key.GetValue("CurrentBuildNumber"));
                Check(CrashLog.Windows().StartsWith(expected+" "),"crash log reports "+CrashLog.Windows()+" instead of "+expected);
                Check(text.Contains("Windows: "+expected+" "),"crash report Windows line does not use the 64-bit edition");
            }
            using(var wow=Microsoft.Win32.Registry.LocalMachine.OpenSubKey(nt)) {
                // On this 32-bit test process a plain read is redirected. If the
                // two copies differ, the report must not use the redirected one.
                var redirected=(string)wow.GetValue("ProductName");
                if(Environment.Is64BitOperatingSystem && IntPtr.Size==4 && !CrashLog.Windows().StartsWith(CrashLog.WindowsName(redirected,"0")+" ") &&
                    !CrashLog.Windows().Contains(redirected??"\0"))
                    Console.WriteLine("Redirected registry copy differs on this PC and was correctly ignored.");
            }
            Console.WriteLine("Crash reports, startup steps, hang notes, UI thread and task faults, pruning, redaction, Windows edition and reporter offers passed.");
            return 0;
        } finally {
            try {if(Directory.Exists(root))Directory.Delete(root,true);} catch(Exception) {}
        }
    }
}
#endif
