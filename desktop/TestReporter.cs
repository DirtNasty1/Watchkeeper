// SPDX-License-Identifier: GPL-3.0-or-later
#if REPORTER_TEST
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

// The standalone reporter: placement by Watchkeeper.exe, the reporter's
// own logic, and the real built programs. Everything runs in a temporary
// folder; the real reporter is only opened and closed, never driven.
// Usage: TestReporter <Watchkeeper.Reporter.exe> <Watchkeeper.exe>
internal static class TestReporter {
    static int checks;
    static void Check(bool ok,string message) {
        checks++;
        if(!ok)throw new Exception("Reporter test failed: "+message);
    }
    static string Sha(byte[] b) {using(var s=SHA256.Create())return BitConverter.ToString(s.ComputeHash(b)).Replace("-","");}
    static bool Same(string path,byte[] data) {return File.Exists(path) && File.ReadAllBytes(path).SequenceEqual(data);}
    static string[] Leftovers(string dir) {return Directory.GetFiles(dir,".wk-reporter-*").Select(Path.GetFileName).ToArray();}

    static string root;
    static string NewDir(string name) {
        var d=Path.Combine(root,name);
        Directory.CreateDirectory(d);
        return d;
    }

    // Watchkeeper.exe placing the reporter next to itself.
    static void Placement(byte[] real) {
        var data=real;
        var sha=Sha(data);
        Func<Stream> embedded=()=>new MemoryStream(data,false);
        var app=NewDir("placement");
        var exe=Path.Combine(app,"Watchkeeper.exe");
        File.WriteAllText(exe,"app");
        var target=Path.Combine(app,ReporterInstall.FileName);
        Func<string> ensure=()=>ReporterInstall.Ensure(exe,embedded,sha,"9.9.9-test",null);

        // Missing: installed, verified, no temporary files.
        var r=ensure();
        Check(r.StartsWith("reporter: installed 9.9.9-test") && Same(target,data) && Leftovers(app).Length==0,"missing reporter: "+r);
        Check(r.Contains("portable copy, no Start menu shortcut"),"portable copy got a shortcut: "+r);
        // Current: never rewritten.
        var stamp=new DateTime(2020,1,2,3,4,5,DateTimeKind.Utc);
        File.SetLastWriteTimeUtc(target,stamp);
        r=ensure();
        Check(r=="reporter: current (9.9.9-test)" && File.GetLastWriteTimeUtc(target)==stamp,"current reporter rewritten: "+r);
        // Damaged: replaced.
        File.WriteAllBytes(target,data.Take(data.Length/3).ToArray());
        r=ensure();
        Check(r.StartsWith("reporter: updated from") && Same(target,data) && Leftovers(app).Length==0,"damaged reporter: "+r);
        // Same size, different bytes: still replaced (hash, not size, decides).
        var flipped=(byte[])data.Clone();
        flipped[flipped.Length-1]^=0xff;
        File.WriteAllBytes(target,flipped);
        r=ensure();
        Check(r.StartsWith("reporter: updated from") && Same(target,data),"same-size changed reporter: "+r);
        // Outdated, or newer after a rolled-back update: replaced so the
        // reporter matches the app that is running. Its version is logged.
        var other=Path.Combine(NewDir("other-build"),"Watchkeeper.exe");
        File.WriteAllText(other,"app");
        var newer=(byte[])data.Clone();
        newer[newer.Length/2]^=0x5a; // Same metadata, so the same version string.
        File.WriteAllBytes(target,newer);
        var version=FileVersionInfo.GetVersionInfo(target).ProductVersion;
        r=ensure();
        Check(r.StartsWith("reporter: updated from "+version+" to 9.9.9-test") && Same(target,data),"version mismatch: "+r);
        // Open in another window: postponed, untouched.
        File.WriteAllBytes(target,flipped);
        ReporterInstall.TestRunning=()=>true;
        r=ensure();
        ReporterInstall.TestRunning=null;
        Check(r.Contains("postponed to the next start") && Same(target,flipped),"running reporter replaced: "+r);
        using(new Mutex(true,ReporterInstall.RunningMutex)) {
            r=ensure();
            Check(r.Contains("postponed") && Same(target,flipped),"reporter mutex ignored: "+r);
        }
        // Locked by another program: logged, no exception, nothing left over.
        using(new FileStream(target,FileMode.Open,FileAccess.Read,FileShare.None)) {
            r=ensure();
            Check(r.StartsWith("reporter: not updated (") && Leftovers(app).Length==0,"locked reporter: "+r);
        }
        Check(Same(target,flipped),"locked reporter changed");
        // A failure after the temporary copy was written leaves nothing behind.
        ReporterInstall.TestBeforeSwap=()=>{throw new IOException("injected");};
        r=ensure();
        ReporterInstall.TestBeforeSwap=null;
        Check(r.Contains("injected") && Same(target,flipped) && Leftovers(app).Length==0,"interrupted placement: "+r);
        Check(ensure().StartsWith("reporter: updated"),"recovery after interruption");
        // The embedded copy must match its recorded hash.
        File.Delete(target);
        r=ReporterInstall.Ensure(exe,embedded,Sha(flipped),"9.9.9-test",null);
        Check(r.Contains("embedded copy failed verification") && !File.Exists(target),"unverified embedded copy placed: "+r);
        r=ReporterInstall.Ensure(exe,()=>null,sha,"9.9.9-test",null);
        Check(r.Contains("not included") && !File.Exists(target),"missing resource: "+r);
        r=ReporterInstall.Ensure(exe,embedded,null,"9.9.9-test",null);
        Check(r.Contains("failed verification") && !File.Exists(target),"missing hash: "+r);
        // Only Watchkeeper.exe places it: never the update helper.
        var helper=Path.Combine(NewDir(".watchkeeper-update-test"),"Watchkeeper.Update.exe");
        r=ReporterInstall.Ensure(helper,embedded,sha,"9.9.9-test",null);
        Check(r.Contains("skipped") && !File.Exists(Path.Combine(Path.GetDirectoryName(helper),ReporterInstall.FileName)),"helper placed the reporter");
        Check(ReporterInstall.Ensure(null,embedded,sha,"x",null).Contains("skipped"),"no path");
        // A folder with the reporter's name is left alone.
        Directory.CreateDirectory(target);
        r=ensure();
        Check(r.Contains("a folder uses its name") && Directory.Exists(target),"folder replaced: "+r);
        Directory.Delete(target);
        // Leftovers from an interrupted start are removed; other files stay.
        var stale=Path.Combine(app,".wk-reporter-"+new string('a',32)+".tmp");
        var staleOld=Path.Combine(app,".wk-reporter-"+new string('b',32)+".old");
        var keep=Path.Combine(app,".wk-reporter-notes.txt");
        File.WriteAllText(stale,"x");File.WriteAllText(staleOld,"x");File.WriteAllText(keep,"player");
        ensure();
        Check(!File.Exists(stale) && !File.Exists(staleOld) && File.ReadAllText(keep)=="player","leftover cleanup");
        File.Delete(keep);
        // Several starts at once: one places it, none fails.
        File.Delete(target);
        var results=new string[8];
        Parallel.For(0,results.Length,i=>results[i]=ensure());
        Check(Same(target,data) && results.All(x=>x.StartsWith("reporter: installed") || x.StartsWith("reporter: current") || x.Contains("skipped")) &&
            results.Count(x=>x.StartsWith("reporter: installed"))==1 && Leftovers(app).Length==0,"parallel starts: "+String.Join(" / ",results));
        Console.WriteLine("Reporter placement: missing, current, damaged, outdated, newer, open, locked, interrupted, unverified and parallel cases passed.");
    }

    // The Start menu entry for installs made by Setup.
    static void Shortcuts(byte[] data) {
        var sha=Sha(data);
        Func<Stream> embedded=()=>new MemoryStream(data,false);
        var start=NewDir("Start Menu");
        ReporterShortcut.TestStartMenu=start;
        var app=NewDir(@"Programs\Watchkeeper");
        var exe=Path.Combine(app,"Watchkeeper.exe");
        var reporter=Path.Combine(app,ReporterInstall.FileName);
        var link=ReporterShortcut.PathIn(start);
        File.WriteAllText(exe,"app");
        // No setup.json: portable.
        var r=ReporterInstall.Ensure(exe,embedded,sha,"1",app);
        Check(r.Contains("portable copy") && !File.Exists(link),"portable shortcut: "+r);
        File.Delete(reporter);
        // setup.json but no Watchkeeper shortcut of its own.
        File.WriteAllText(Path.Combine(app,"setup.json"),"{}");
        r=ReporterInstall.Ensure(exe,embedded,sha,"1",app);
        Check(r.Contains("Watchkeeper's own shortcut was not found") && !File.Exists(link),"shortcut without app shortcut: "+r);
        File.Delete(reporter);
        // A Setup install: shortcut added, pointing at the reporter.
        ReporterShortcut.Create(Path.Combine(start,ReporterShortcut.AppLink),exe);
        r=ReporterInstall.Ensure(exe,embedded,sha,"1",app);
        Check(r.EndsWith("Start menu shortcut added") && ReporterShortcut.PointsTo(link,reporter),"setup shortcut: "+r);
        // A shortcut is only added when the reporter is placed or updated,
        // so a player who deletes it is not overruled on every start.
        File.Delete(link);
        r=ReporterInstall.Ensure(exe,embedded,sha,"1",app);
        Check(r=="reporter: current (1)" && !File.Exists(link),"deleted shortcut recreated: "+r);
        // Someone else's shortcut with that name is never replaced.
        File.Delete(reporter);
        ReporterShortcut.Create(link,Path.Combine(root,"elsewhere.exe"));
        r=ReporterInstall.Ensure(exe,embedded,sha,"1",app);
        Check(r.Contains("another shortcut uses its name") && ReporterShortcut.PointsTo(link,Path.Combine(root,"elsewhere.exe")),"foreign shortcut: "+r);
        Check(!ReporterShortcut.Remove(link,reporter) && File.Exists(link),"removed a foreign shortcut");
        File.Delete(link);
        ReporterShortcut.Create(link,reporter);
        Check(ReporterShortcut.Remove(link,reporter) && !File.Exists(link),"own shortcut not removed");
        ReporterShortcut.TestStartMenu=null;
        Console.WriteLine("Start menu shortcut for Setup installs only, deleted and foreign shortcuts passed.");
    }

    static ReporterCore Core(string name,string reporterExe) {
        var folder=NewDir(name+@"\Programs\Watchkeeper");
        var self=Path.Combine(folder,ReporterInstall.FileName);
        File.Copy(reporterExe,self,true);
        var appData=NewDir(name+@"\Watchkeeper");
        return new ReporterCore{Folder=folder,Self=self,AppData=appData,SetupFolder=folder,Version="9.9.9-test",
            Repository="",Machine=false,Saved=Path.Combine(root,name,"Saved")};
    }
    static Dictionary<string,string> Unzip(ReportPackage p) {
        return p.Contents().ToDictionary(f=>f.Name,f=>f.Text);
    }

    static void Logic(string reporterExe,string appExe) {
        var core=Core("logic",reporterExe);
        Directory.CreateDirectory(core.Logs);
        var names=new[]{"crash-20261210-101010-100-11.txt","crash-20261211-111111-111-22.txt","crash-20261212-121212-122-33.txt",
            "crash-20261213-131313-133-44.txt","crash-20261214-141414-144-55.txt"};
        foreach(var n in names)File.WriteAllText(Path.Combine(core.Logs,n),"Watchkeeper crash report\r\nKind: test "+n+"\r\n");
        File.WriteAllText(Path.Combine(core.Logs,"crash-notes.txt"),"not a crash file");

        // Arguments: a crash file name in the Logs folder, or --startup.
        var s=core.Parse(new[]{"--crash",names[0]});
        Check(s.Kind=="crash" && s.Crash==names[0] && !s.Startup,"--crash");
        foreach(var bad in new[]{new[]{"--crash","..\\..\\Windows\\win.ini"},new[]{"--crash","crash-20261299-000000-000-1.txt"},
                new[]{"--crash",Path.Combine(core.Logs,names[0])},new[]{"--crash"},new[]{"--crash",names[0],"extra"},
                new[]{"--suggestion"},new[]{"--kind","suggestion"},new[]{"--upload"},new[]{"C:\\x.zip"},new string[0],null}) {
            s=core.Parse(bad);
            Check(s.Kind=="bug" && s.Crash==null && !s.Startup,"argument accepted: "+(bad==null?"null":String.Join(" ",bad)));
        }
        s=core.Parse(new[]{"--startup"});
        Check(s.Kind=="crash" && s.Startup && s.Crash==null,"--startup");
        var crashes=core.Crashes();
        Check(crashes.Count==5 && crashes[0].Name==names[4] && crashes[4].Name==names[0] && crashes.All(c=>c.Label!=c.Name),"crash list order and labels");
        Check(core.Crashes(2).Count==2,"crash list limit");

        // Notes: missing, damaged or valid Watchkeeper.exe; unfinished start.
        Check(core.Notes().Any(n=>n.Contains("Watchkeeper.exe is missing")),"missing app note");
        File.WriteAllText(core.AppExe,"MZ garbage");
        Check(core.Notes().Any(n=>n.Contains("looks damaged: damaged (not a valid program)")),"damaged app note: "+String.Join(" / ",core.Notes()));
        File.Copy(reporterExe,core.AppExe,true);
        Check(core.Notes().Any(n=>n.Contains("a different program (Watchkeeper.Reporter)")),"wrong program note");
        File.Copy(appExe,core.AppExe,true);
        Check(!core.Notes().Any(n=>n.Contains("Watchkeeper.exe")),"valid app reported as a problem");
        var startup=Path.Combine(core.Logs,"startup.log");
        File.WriteAllText(startup,"Watchkeeper startup log\r\n+0.010 s  startup log opened\r\n+0.020 s  reporter: current (1)\r\n"+
            "+0.200 s  starting WebView2\r\n+15.000 s  still starting after 15 s; last step: starting WebView2\r\n");
        Check(core.LastStartup()!=null && core.LastStartup().Contains("did not finish. Last step: starting WebView2."),"unfinished start: "+core.LastStartup());
        File.AppendAllText(startup,"+16.000 s  crashed: System.IO.FileNotFoundException\r\n+16.100 s  problem reporter opened\r\n");
        Check(core.LastStartup().Contains("ended with a crash (System.IO.FileNotFoundException) after this step: starting WebView2."),"crashed start: "+core.LastStartup());
        File.AppendAllText(startup,"+20.000 s  viewer ready\r\n");
        Check(core.LastStartup()==null,"finished start reported");
        File.Delete(startup);
        Check(core.LastStartup()==null,"missing startup log");

        // Left behind by an older uninstaller.
        File.Delete(core.AppExe);
        Check(core.LeftAfterUninstall,"orphan not recognised");
        File.WriteAllText(Path.Combine(core.Folder,"setup.json"),"{}");
        Check(!core.LeftAfterUninstall,"installed app called an orphan");
        File.Delete(Path.Combine(core.Folder,"setup.json"));
        var portable=new ReporterCore{Folder=NewDir("portable"),SetupFolder=core.Folder};
        Check(!portable.LeftAfterUninstall,"portable copy called an orphan");

        // Suggestions use the text-only form in Watchkeeper. Even a valid
        // legacy suggestion draft must never collect diagnostics here.
        foreach(ReportLevel detail in Enum.GetValues(typeof(ReportLevel))) {
            var idea=new ReportDraft{Kind="suggestion",Title="Route planner",Details="Remember my route.",Level=detail};
            idea.Validate();
            bool rejected=false;
            try {core.Build(idea,DateTime.UtcNow);} catch(ArgumentException) {rejected=true;}
            Check(rejected,"standalone reporter built a suggestion ZIP at "+detail);
        }

        // Reports made by the reporter, with Watchkeeper.exe missing.
        var p=core.Build(new ReportDraft{Kind="bug",Title="Map is blank",Details="It stays black.",Level=ReportLevel.Standard},
            new DateTime(2026,12,17,12,0,0,DateTimeKind.Utc));
        var files=Unzip(p);
        var diag=files["diagnostics.txt"];
        Check(ReportId.Pattern.IsMatch(p.Id) && p.FileName=="Watchkeeper-Report-"+p.Id+".zip","report id");
        foreach(var line in new[]{"Report made by: Watchkeeper problem reporter","Version: 9.9.9-test","Program state: missing",
                "WebView2 files next to the program: missing: Microsoft.Web.WebView2.Core.dll, Microsoft.Web.WebView2.Wpf.dll, WebView2Loader.dll",
                "Problem reporter: present, version ","Not available: the report was made outside the Watchkeeper window."})
            Check(diag.Contains(line),"diagnostics missing "+line);
        Check(files.ContainsKey("report.json") && files.ContainsKey("report.txt") && files.ContainsKey("logs/"+names[4]) &&
            files.ContainsKey("logs/"+names[2]) && !files.ContainsKey("logs/"+names[1]) && !files.ContainsKey("logs/crash-notes.txt"),
            "standard logs: "+String.Join(", ",files.Keys));
        Check(files["report.json"].Contains("\"source\":\"Watchkeeper problem reporter\"") && files["report.json"].Contains("\"crash\":null"),"report index");

        // Damaged Watchkeeper.exe is described, not loaded.
        File.WriteAllText(core.AppExe,"MZ garbage");
        diag=Unzip(core.Build(new ReportDraft{Kind="crash",Level=ReportLevel.Basic},DateTime.UtcNow))["diagnostics.txt"];
        Check(diag.Contains("Program state: damaged (not a valid program)"),"damaged program state");
        File.Copy(appExe,core.AppExe,true);
        diag=Unzip(core.Build(new ReportDraft{Kind="crash",Level=ReportLevel.Basic},DateTime.UtcNow))["diagnostics.txt"];
        Check(diag.Contains("Program state: present, version "),"valid program state");

        // A chosen crash is included at every level, once, and named.
        foreach(var level in new[]{ReportLevel.Basic,ReportLevel.Standard,ReportLevel.Extended}) {
            p=core.Build(new ReportDraft{Kind="crash",Level=level,Crash=names[0]},DateTime.UtcNow);
            files=Unzip(p);
            Check(files.ContainsKey("logs/"+names[0]) && files["logs/"+names[0]].Contains("Kind: test "+names[0]) &&
                files["report.txt"].Contains("Crash: "+names[0]) && files["report.json"].Contains("\"crash\":\""+names[0]+"\"") &&
                p.Contents().Count(f=>f.Name=="logs/"+names[0])==1,"chosen crash at "+level);
            Check(level!=ReportLevel.Basic || files.Keys.Count(k=>k.StartsWith("logs/"))==1,"basic level added other logs");
            Check(level!=ReportLevel.Extended || names.All(n=>files.ContainsKey("logs/"+n)),"extended level crash files");
        }
        foreach(var bad in new[]{"..\\secret.txt","crash-1.txt",names[0]+"\r\n"}) {
            bool refused=false;
            try {core.Build(new ReportDraft{Kind="crash",Level=ReportLevel.Basic,Crash=bad},DateTime.UtcNow);} catch(ArgumentException) {refused=true;}
            Check(refused,"crash name accepted: "+bad);
        }
        // A chosen crash that no longer exists is simply absent.
        files=Unzip(core.Build(new ReportDraft{Kind="crash",Level=ReportLevel.Basic,Crash="crash-20200101-000000-000-1.txt"},DateTime.UtcNow));
        Check(!files.Keys.Any(k=>k.StartsWith("logs/")),"missing crash file");

        // The reporter's own crash file: redacted, small, newest 3 kept.
        for(int i=0;i<5;i++)core.WriteCrash(new InvalidOperationException("reporter failure "+i+" at "+
            Environment.GetFolderPath(Environment.SpecialFolder.UserProfile)+"\\x by "+Environment.UserName),new DateTime(2026,12,17,1,0,i,DateTimeKind.Utc));
        var own=Directory.GetFiles(core.Logs,"reporter-crash-*.txt").OrderBy(f=>f).ToArray();
        Check(own.Length==3 && File.ReadAllText(own.Last()).Contains("reporter failure 4"),"reporter crash files");
        foreach(var f in own)Private(File.ReadAllText(f),"reporter crash file");
        // A file someone else named like ours (sorts first) is never included: the relay would refuse it.
        File.WriteAllText(Path.Combine(core.Logs,"reporter-crash-zz-notes.txt"),"not a reporter crash");
        files=Unzip(core.Build(new ReportDraft{Kind="bug",Title="t",Details="d",Level=ReportLevel.Standard},DateTime.UtcNow));
        Check(!files.ContainsKey("logs/reporter-crash-zz-notes.txt"),"stray reporter-crash file not included");
        Check(files.ContainsKey("logs/"+Path.GetFileName(own.Last())) && files.Keys.Count(k=>k.Contains("reporter-crash"))==1,"reporter crash in report");
        foreach(var f in files)Private(f.Value,f.Key);

        // Saving: the exact bytes, replacing an older file, never half a ZIP.
        var out1=Path.Combine(NewDir("saved"),p.FileName);
        ReporterCore.Save(p,out1);
        Check(File.ReadAllBytes(out1).SequenceEqual(p.Zip),"saved bytes");
        File.WriteAllText(out1,"older");
        ReporterCore.Save(p,out1);
        Check(File.ReadAllBytes(out1).SequenceEqual(p.Zip) && Directory.GetFiles(Path.GetDirectoryName(out1)).Length==1,"overwrite");
        bool failed=false;
        try {ReporterCore.Save(p,Path.Combine(root,"no such folder","r.zip"));} catch(IOException) {failed=true;}
        Check(failed,"save into a missing folder");
        using(new FileStream(out1,FileMode.Open,FileAccess.Read,FileShare.None)) {
            failed=false;
            try {ReporterCore.Save(p,out1);} catch(IOException) {failed=true;} catch(UnauthorizedAccessException) {failed=true;}
            Check(failed && Directory.GetFiles(Path.GetDirectoryName(out1)).Length==1,"locked destination left a temporary file");
        }
        Console.WriteLine("Reporter arguments, crash list, notes, orphan detection, reports, crash selection, own crash files and saving passed.");
    }
    static void Private(string text,string what) {
        foreach(var secret in new[]{Environment.UserName,Environment.GetFolderPath(Environment.SpecialFolder.UserProfile)})
            if(!String.IsNullOrEmpty(secret) && secret.Length>=3)
                Check(text.IndexOf(secret,StringComparison.OrdinalIgnoreCase)<0,what+" contains the user or profile name");
    }

    // The real built programs.
    static void Programs(string reporterExe,string appExe) {
        // References: no WPF, WebView2 or networking.
        var allowed=new HashSet<string>{"mscorlib","System","System.Core","System.Drawing","System.IO.Compression","System.Net.Http","System.Web.Extensions","System.Windows.Forms"};
        var refs=Assembly.ReflectionOnlyLoad(File.ReadAllBytes(reporterExe)).GetReferencedAssemblies().Select(a=>a.Name).ToArray();
        Check(refs.All(allowed.Contains),"reporter references "+String.Join(", ",refs.Where(r=>!allowed.Contains(r))));
        Check(AssemblyName.GetAssemblyName(reporterExe).Name=="Watchkeeper.Reporter","reporter assembly name");
        // Watchkeeper.exe carries exactly this reporter.
        var app=Assembly.ReflectionOnlyLoad(File.ReadAllBytes(appExe));
        using(var s=app.GetManifestResourceStream(ReporterInstall.FileName))
        using(var m=new MemoryStream()) {
            Check(s!=null,"Watchkeeper.exe has no reporter");
            s.CopyTo(m);
            Check(m.ToArray().SequenceEqual(File.ReadAllBytes(reporterExe)),"Watchkeeper.exe carries a different reporter");
        }
        Check(FileVersionInfo.GetVersionInfo(reporterExe).ProductVersion==FileVersionInfo.GetVersionInfo(appExe).ProductVersion,"reporter and app versions differ");

        // The reporter opens alone: no Watchkeeper.exe, no WebView2 files.
        var alone=NewDir("alone");
        var copy=Path.Combine(alone,ReporterInstall.FileName);
        File.Copy(reporterExe,copy);
        Open(copy,"","alone");
        File.WriteAllText(Path.Combine(alone,"Watchkeeper.exe"),"MZ damaged");
        Open(copy,"--crash ..\\..\\x.txt","with a damaged Watchkeeper.exe and a bad argument");
        // A second start brings the first forward and exits.
        using(var first=Launch(copy,"")) {
            WaitWindow(first,"first");
            using(var second=Launch(copy,"")) {
                Check(second.WaitForExit(10000) && second.ExitCode==0,"second reporter did not exit");
            }
            Check(!first.HasExited,"first reporter closed");
            Close(first,"first");
        }
        Console.WriteLine("Real reporter: references, embedded copy, opening without Watchkeeper.exe or WebView2, and single instance passed.");
    }
    static Process Launch(string exe,string args) {
        return Process.Start(new ProcessStartInfo(exe,args){UseShellExecute=false,WorkingDirectory=Path.GetDirectoryName(exe)});
    }
    static void WaitWindow(Process p,string what) {
        var clock=Stopwatch.StartNew();
        while(clock.ElapsedMilliseconds<20000) {
            p.Refresh();
            if(p.HasExited)break;
            if(p.MainWindowHandle!=IntPtr.Zero && p.MainWindowTitle=="Watchkeeper problem report")return;
            Thread.Sleep(100);
        }
        if(!p.HasExited)p.Kill();
        Check(false,"reporter window did not open ("+what+")"+(p.HasExited?", exit code "+p.ExitCode:""));
    }
    static void Close(Process p,string what) {
        p.CloseMainWindow();
        if(!p.WaitForExit(10000)){p.Kill();Check(false,"reporter did not close ("+what+")");}
        Check(p.ExitCode==0,"reporter exit code "+p.ExitCode+" ("+what+")");
    }
    static void Open(string exe,string args,string what) {
        using(var p=Launch(exe,args)){WaitWindow(p,what);Close(p,what);}
    }

    static int Main(string[] args) {
        if(args.Length!=2 || !File.Exists(args[0]) || !File.Exists(args[1])) {
            Console.Error.WriteLine("Usage: TestReporter <Watchkeeper.Reporter.exe> <Watchkeeper.exe>");
            return 2;
        }
        root=Path.Combine(Path.GetTempPath(),"wk-reporter-"+Guid.NewGuid().ToString("N"));
        try {
            Directory.CreateDirectory(root);
            var real=File.ReadAllBytes(args[0]);
            Placement(real);
            Shortcuts(real);
            Logic(args[0],args[1]);
            Programs(args[0],args[1]);
            Console.WriteLine("Problem reporter tests passed: "+checks+" checks.");
            return 0;
        } catch(Exception e) {
            Console.Error.WriteLine(e);
            return 1;
        } finally {
            try {Directory.Delete(root,true);} catch(Exception) {}
        }
    }
}
#endif
