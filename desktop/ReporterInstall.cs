// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Diagnostics;
using System.IO;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using System.Threading;

// Watchkeeper.exe carries the problem reporter as an embedded resource and
// places it next to itself on every start. This is how players who update
// with the Update button get the reporter: the updater of Beta 7 to 9 only
// accepts its own fixed list of files, so the release ZIP cannot carry it.
//
// Rules:
//  * Only Watchkeeper.exe places it, in its own folder, under one fixed name.
//  * A copy with the expected SHA-256 is never rewritten.
//  * Any other copy (older, newer after a rollback, damaged) is replaced, so
//    the reporter always matches the app that is running.
//  * The new copy is written to a temporary file, verified, then swapped in
//    with File.Replace. A running reporter is never replaced.
//  * Nothing here may stop Watchkeeper from opening: every failure becomes a
//    line in the startup log.
internal static class ReporterInstall {
    internal const string FileName=ReporterShortcut.Program;
    internal const string RunningMutex=ReporterShortcut.RunningMutex;
    const string InstallMutex=@"Local\Watchkeeper.Reporter.Install";
    static readonly Regex Leftover=new Regex(@"\A\.wk-reporter-[0-9a-f]{32}\.(tmp|old)\z");
#if REPORTER_TEST
    internal static Func<bool> TestRunning;
    internal static Action TestBeforeSwap;
#endif

    static bool Same(string a,string b) {return String.Equals(a,b,StringComparison.OrdinalIgnoreCase);}
    static string Hash(byte[] data) {
        using(var sha=SHA256.Create())return BitConverter.ToString(sha.ComputeHash(data)).Replace("-","");
    }
    static string FileHash(string path) {
        using(var sha=SHA256.Create())
        using(var f=new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.Read))
            return BitConverter.ToString(sha.ComputeHash(f)).Replace("-","");
    }
    static string VersionOf(string path) {
        try {
            var v=FileVersionInfo.GetVersionInfo(path).ProductVersion;
            return String.IsNullOrEmpty(v)?null:v;
        } catch(Exception) {return null;}
    }
    internal static bool Running() {
#if REPORTER_TEST
        if(TestRunning!=null)return TestRunning();
#endif
        Mutex open;
        if(Mutex.TryOpenExisting(RunningMutex,out open)){open.Dispose();return true;}
        var found=Process.GetProcessesByName(Path.GetFileNameWithoutExtension(FileName));
        foreach(var p in found)p.Dispose();
        return found.Length>0;
    }

    // Returns one line for the startup log. Never throws.
    internal static string Ensure(string appExe,Func<Stream> embedded,string expectedSha,string version,string setupFolder) {
        try {
            if(String.IsNullOrEmpty(appExe) || !Same(Path.GetFileName(appExe),"Watchkeeper.exe"))
                return "reporter: skipped (not started as Watchkeeper.exe)";
            using(var guard=new Mutex(false,InstallMutex)) {
                bool owned;
                try {owned=guard.WaitOne(0);} catch(AbandonedMutexException) {owned=true;}
                if(!owned)return "reporter: skipped (another Watchkeeper start is checking it)";
                try {return "reporter: "+Place(Path.GetDirectoryName(Path.GetFullPath(appExe)),embedded,expectedSha,version,setupFolder);}
                finally {guard.ReleaseMutex();}
            }
        } catch(Exception e) {
            return "reporter: not updated ("+e.GetType().Name+": "+e.Message+")";
        }
    }

    static string Place(string dir,Func<Stream> embedded,string expectedSha,string version,string setupFolder) {
        Cleanup(dir);
        byte[] data;
        using(var s=embedded()) {
            if(s==null)return "not included in this build";
            using(var m=new MemoryStream()){s.CopyTo(m);data=m.ToArray();}
        }
        if(expectedSha==null || !Same(Hash(data),expectedSha))return "embedded copy failed verification; left unchanged";
        var target=Path.Combine(dir,FileName);
        if(Directory.Exists(target))return "not placed (a folder uses its name)";
        var info=new FileInfo(target);
        string previous=null;
        if(info.Exists) {
            if((info.Attributes&FileAttributes.ReparsePoint)!=0)return "not placed (its path is a link)";
            if(info.Length==data.Length && Same(FileHash(target),expectedSha))return "current ("+version+")";
            previous=VersionOf(target)??"a damaged copy";
        }
        if(Running())return "open in another window; "+(previous==null?"installation":"update")+" postponed to the next start";
        var id=Guid.NewGuid().ToString("N");
        var temp=Path.Combine(dir,".wk-reporter-"+id+".tmp");
        var backup=Path.Combine(dir,".wk-reporter-"+id+".old");
        try {
            using(var f=new FileStream(temp,FileMode.CreateNew,FileAccess.Write,FileShare.None)) {
                f.Write(data,0,data.Length);
                f.Flush(true);
            }
            if(!Same(FileHash(temp),expectedSha))throw new IOException("the written copy failed verification");
#if REPORTER_TEST
            if(TestBeforeSwap!=null)TestBeforeSwap();
#endif
            if(File.Exists(target)) {
                File.Replace(temp,target,backup,true);
                try {File.Delete(backup);} catch(Exception) {} // Removed on a later start.
            } else File.Move(temp,target);
        } finally {
            try {if(File.Exists(temp))File.Delete(temp);} catch(Exception) {}
        }
        if(!Same(FileHash(target),expectedSha))return "placed copy failed verification";
        return (previous==null?"installed ":"updated from "+previous+" to ")+version+Shortcut(dir,target,setupFolder);
    }

    // Setup installs get a Start menu entry; portable copies do not.
    static string Shortcut(string dir,string reporter,string setupFolder) {
        try {
            if(setupFolder==null || !Same(Path.GetFullPath(dir),Path.GetFullPath(setupFolder)) ||
               !File.Exists(Path.Combine(dir,"setup.json")))return "; portable copy, no Start menu shortcut";
            var start=ReporterShortcut.StartMenu;
            if(!ReporterShortcut.PointsTo(Path.Combine(start,ReporterShortcut.AppLink),Path.Combine(dir,"Watchkeeper.exe")))
                return "; Start menu shortcut not added (Watchkeeper's own shortcut was not found)";
            var link=ReporterShortcut.PathIn(start);
            if(File.Exists(link))return ReporterShortcut.PointsTo(link,reporter)?"; Start menu shortcut present":
                "; Start menu shortcut not added (another shortcut uses its name)";
            ReporterShortcut.Create(link,reporter);
            return "; Start menu shortcut added";
        } catch(Exception e) {
            return "; Start menu shortcut not added ("+e.GetType().Name+")";
        }
    }

    // Temporary files from an interrupted placement.
    static void Cleanup(string dir) {
        try {
            foreach(var f in new DirectoryInfo(dir).GetFiles(".wk-reporter-*")) {
                if(!Leftover.IsMatch(f.Name) || (f.Attributes&FileAttributes.ReparsePoint)!=0)continue;
                try {f.Delete();} catch(Exception) {}
            }
        } catch(Exception) {}
    }
}
