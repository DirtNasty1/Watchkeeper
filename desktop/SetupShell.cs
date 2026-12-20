// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Collections.Generic;
using System.IO;
using Microsoft.Win32;

internal static class SetupShell {
    internal static string PathFor(bool desktop) {
#if SETUP_TEST
        string root=Path.Combine(SetupEngine.TestRoot,desktop?"Desktop":"Start Menu");
#else
        string root=Environment.GetFolderPath(desktop ? Environment.SpecialFolder.DesktopDirectory : Environment.SpecialFolder.Programs);
#endif
        if(String.IsNullOrWhiteSpace(root))throw new IOException("Windows could not find the "+(desktop?"desktop. Try turning off the shortcut.":"Start menu."));
        return Path.Combine(root,"Watchkeeper.lnk");
    }
    internal static bool Link(SetupFiles tx,bool desktop,bool enabled,List<string> warnings) {
        try {return ChangeLink(tx,desktop,enabled,warnings);}
        catch(Exception ex) when(desktop && (ex is IOException || ex is UnauthorizedAccessException ||
                                            ex is System.Runtime.InteropServices.COMException)) {
            warnings.Add("Setup could not access your desktop shortcut. "+(enabled?"Open Watchkeeper from Start.":"You may need to remove that shortcut yourself."));
            return false;
        }
    }
    internal static string ReporterPath() {
#if SETUP_TEST
        string root=Path.Combine(SetupEngine.TestRoot,"Start Menu");
#else
        string root=Environment.GetFolderPath(Environment.SpecialFolder.Programs);
#endif
        if(String.IsNullOrWhiteSpace(root))throw new IOException("Windows could not find the Start menu.");
        return Path.Combine(root,"Watchkeeper problem report.lnk");
    }
    // The reporter's Start menu entry. Optional: a problem with it is a
    // warning, never a reason to stop installing or removing Watchkeeper.
    internal static bool ReporterLink(SetupFiles tx,bool enabled,List<string> warnings) {
        try {return ChangeLink(tx,ReporterPath(),SetupEngine.Reporter,"Save a Watchkeeper problem report, even when Watchkeeper won't open",
            "Start menu",enabled,warnings);}
        catch(Exception ex) when(ex is IOException || ex is UnauthorizedAccessException || ex is System.Runtime.InteropServices.COMException) {
            warnings.Add(enabled?"Setup could not add the problem report shortcut to Start.":"You may need to remove the problem report shortcut from Start yourself.");
            return false;
        }
    }
    static bool ChangeLink(SetupFiles tx,bool desktop,bool enabled,List<string> warnings) {
        return ChangeLink(tx,PathFor(desktop),SetupEngine.Exe,"Watchkeeper for The Last Caretaker",
            desktop?"desktop":"Start menu",enabled,warnings);
    }
    static bool ChangeLink(SetupFiles tx,string target,string program,string description,string place,bool enabled,List<string> warnings) {
        if(!enabled && !File.Exists(target))return false;
        SetupFiles.CheckPath(target);
        dynamic shell=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell",true));
        bool replace=File.Exists(target);
        if(replace) {
            dynamic previous=shell.CreateShortcut(target);
            if(!SetupEngine.Same((string)previous.TargetPath,program) ||
               !String.IsNullOrEmpty((string)previous.Arguments)) {
                warnings.Add("A different "+(program==SetupEngine.Exe?"Watchkeeper":"problem report")+" shortcut on your "+place+" was left in place.");
                return false;
            }
        }
        if(!enabled) {tx.Remove(target);return false;}
        // Keep the old shortcut available until the entire install succeeds.
        string temp=Path.Combine(Path.GetTempPath(),"Watchkeeper-"+Guid.NewGuid().ToString("N")+".lnk");
        try {
            dynamic link=shell.CreateShortcut(temp);
            link.TargetPath=program;
            link.WorkingDirectory=SetupEngine.Folder;
            link.IconLocation=program+",0";
            link.Description=description;
            link.Save();
            tx.Write(target,File.ReadAllBytes(temp),replace);
            return true;
        } finally {if(File.Exists(temp))File.Delete(temp);}
    }
    static Dictionary<string,object> Entry() {
        return new Dictionary<string,object> {
            {"DisplayName","Watchkeeper"},{"DisplayIcon",SetupEngine.Exe+",0"},
            {"InstallLocation",SetupEngine.Folder},{"DisplayVersion",BuildInfo.Version},
            {"Publisher","Watchkeeper contributors"},{"NoModify",1},{"NoRepair",1},
            {"UninstallString","\""+SetupEngine.Maintenance+"\" --uninstall"}
        };
    }
#if SETUP_TEST
    internal static bool Registered, FailRegistration;
    internal static void Register(bool enabled) {
        if(FailRegistration)throw new IOException("Test registration failure");
        var values=Entry();
        if((string)values["InstallLocation"]!=SetupEngine.Folder ||
            (string)values["UninstallString"]!="\""+SetupEngine.Maintenance+"\" --uninstall")
            throw new InvalidOperationException("Invalid uninstall entry.");
        Registered=enabled;
    }
#else
    const string Key=@"Software\Microsoft\Windows\CurrentVersion\Uninstall\Watchkeeper";
    internal static void Register(bool enabled) {
        var values=Entry();
        var old=new Dictionary<string,object>();
        bool existed;
        using(var key=Registry.CurrentUser.OpenSubKey(Key)) {
            existed=key!=null;
            if(existed) {
                if(!SetupEngine.Same(key.GetValue("InstallLocation") as string,SetupEngine.Folder))
                    throw new IOException("A different Watchkeeper installation is registered for this Windows account.");
                foreach(var name in values.Keys)old[name]=key.GetValue(name);
            }
        }
        if(!enabled) {
            if(existed)Registry.CurrentUser.DeleteSubKey(Key,false);
            return;
        }
        using(var key=Registry.CurrentUser.CreateSubKey(Key)) {
            try {
                foreach(var field in values)key.SetValue(field.Key,field.Value);
            } catch {
                if(existed) {
                    foreach(var field in old) {
                        if(field.Value==null)key.DeleteValue(field.Key,false);
                        else key.SetValue(field.Key,field.Value);
                    }
                } else {
                    key.Close();
                    Registry.CurrentUser.DeleteSubKey(Key,false);
                }
                throw;
            }
        }
    }
#endif
}
