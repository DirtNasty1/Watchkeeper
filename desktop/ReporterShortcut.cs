// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;

// The Start menu entry for the problem reporter. Shared by Watchkeeper.exe
// and the reporter, so it uses late-bound COM instead of the C# dynamic
// runtime. A shortcut is only ever opened as data; its target never runs.
internal static class ReporterShortcut {
    internal const string FileName="Watchkeeper problem report.lnk";
    internal const string AppLink="Watchkeeper.lnk";
    internal const string Program="Watchkeeper.Reporter.exe";
    // Held by a running reporter. Watchkeeper.exe never replaces it then.
    internal const string RunningMutex=@"Local\Watchkeeper.Reporter.Running";
#if REPORTER_TEST
    internal static string TestStartMenu;
#endif
    internal static string StartMenu {
        get {
#if REPORTER_TEST
            if(TestStartMenu!=null)return TestStartMenu;
#endif
            return Environment.GetFolderPath(Environment.SpecialFolder.Programs);
        }
    }
    internal static string PathIn(string folder) {return String.IsNullOrEmpty(folder)?null:Path.Combine(folder,FileName);}

    static object Call(object target,string name,BindingFlags kind,params object[] args) {
        return target.GetType().InvokeMember(name,kind,null,target,args);
    }
    // Returns the target, or null if the shortcut has arguments or can't be read.
    internal static string Target(string link) {
        object shell=null,item=null;
        try {
            shell=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell",true));
            item=Call(shell,"CreateShortcut",BindingFlags.InvokeMethod,link);
            var args=Call(item,"Arguments",BindingFlags.GetProperty) as string;
            return String.IsNullOrEmpty(args)?Call(item,"TargetPath",BindingFlags.GetProperty) as string:null;
        } catch(Exception) {return null;}
        finally {
            if(item!=null)Marshal.FinalReleaseComObject(item);
            if(shell!=null)Marshal.FinalReleaseComObject(shell);
        }
    }
    internal static bool PointsTo(string link,string target) {
        if(!File.Exists(link))return false;
        var t=Target(link);
        return t!=null && String.Equals(Path.GetFullPath(t),Path.GetFullPath(target),StringComparison.OrdinalIgnoreCase);
    }
    // Writes a new shortcut through a temporary file. Never replaces a
    // shortcut that points elsewhere.
    internal static void Create(string link,string reporter) {
        if(File.Exists(link)) {
            if(PointsTo(link,reporter))return;
            throw new IOException("another shortcut already uses this name");
        }
        var temp=Path.Combine(Path.GetTempPath(),"Watchkeeper-"+Guid.NewGuid().ToString("N")+".lnk");
        object shell=null,item=null;
        try {
            shell=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell",true));
            item=Call(shell,"CreateShortcut",BindingFlags.InvokeMethod,temp);
            Call(item,"TargetPath",BindingFlags.SetProperty,reporter);
            Call(item,"WorkingDirectory",BindingFlags.SetProperty,Path.GetDirectoryName(reporter));
            Call(item,"IconLocation",BindingFlags.SetProperty,reporter+",0");
            Call(item,"Description",BindingFlags.SetProperty,"Save a Watchkeeper problem report, even when Watchkeeper won't open");
            Call(item,"Save",BindingFlags.InvokeMethod);
            Directory.CreateDirectory(Path.GetDirectoryName(link));
            File.Move(temp,link);
        } finally {
            if(item!=null)Marshal.FinalReleaseComObject(item);
            if(shell!=null)Marshal.FinalReleaseComObject(shell);
            try {if(File.Exists(temp))File.Delete(temp);} catch(Exception) {}
        }
    }
    // Removes the shortcut only if it points to this reporter.
    internal static bool Remove(string link,string reporter) {
        if(!PointsTo(link,reporter))return false;
        File.Delete(link);
        return true;
    }
}
