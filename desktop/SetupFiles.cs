// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;

// Make each change on its own volume. An interrupted install on the game drive
// must not leave a half-installed desktop application, or vice versa.
internal sealed class SetupFiles : IDisposable {
    readonly List<Action> undo = new List<Action>();
    readonly List<string> backups = new List<string>();
    bool done;
    internal static void CheckPath(string path) {
        if (String.IsNullOrWhiteSpace(path) || !Path.IsPathRooted(path) || path.StartsWith(@"\\") ||
            path.IndexOf(':',2)>=0) throw new IOException("Setup needs a local Windows folder.");
        for(var current=Path.GetFullPath(path); current!=null; current=Path.GetDirectoryName(current)) {
            try {
                if((File.GetAttributes(current)&FileAttributes.ReparsePoint)!=0)
                    throw new IOException("Setup cannot change a redirected file or folder. No shortcuts or junctions are allowed in the install path.");
            } catch(FileNotFoundException) {} catch(DirectoryNotFoundException) {}
        }
    }
    internal static string Beneath(string root, string relative) {
        if (String.IsNullOrEmpty(relative) || Path.IsPathRooted(relative) ||
            relative.Split('/','\\').Any(p=>p.Length==0 || p=="." || p==".." || p.IndexOfAny(Path.GetInvalidFileNameChars())>=0))
            throw new InvalidDataException("Invalid file in setup.");
        var file = Path.GetFullPath(Path.Combine(root,relative));
        CheckPath(file);
        return file;
    }
    internal static void RemoveEmpty(string path) {
        try {
            CheckPath(path);
            if(Directory.Exists(path) && !Directory.EnumerateFileSystemEntries(path).Any()) Directory.Delete(path,false);
        } catch(IOException) {} catch(UnauthorizedAccessException) {}
    }
    void EnsureDirectory(string dir) {
        CheckPath(dir);
        if(Directory.Exists(dir))return;
        EnsureDirectory(Path.GetDirectoryName(dir));
        Directory.CreateDirectory(dir);
        CheckPath(dir);
        undo.Add(()=>RemoveEmpty(dir));
    }
    static string Sibling(string file) {
        return Path.Combine(Path.GetDirectoryName(file),".wk-"+Guid.NewGuid().ToString("N")+".tmp");
    }
    internal void Write(string file, byte[] bytes, bool replace, byte[] expected=null) {
        CheckPath(file);
        // A live tracking update may only replace an existing managed file.
        // Never recreate a folder or file removed since the ownership check.
        if(expected==null) EnsureDirectory(Path.GetDirectoryName(file));
        else if(!replace || !File.Exists(file))throw new IOException("The installed file changed.");
        var stage=Sibling(file);
        using(var output=new FileStream(stage,FileMode.CreateNew,FileAccess.Write,FileShare.None)) {
            try {output.Write(bytes,0,bytes.Length);output.Flush(true);}
            catch {output.Dispose(); File.Delete(stage); throw;}
        }
        try {
            if(expected!=null || (replace && File.Exists(file))) {
                var old=Sibling(file);
                CheckPath(file);
                File.Replace(stage,file,old);
                backups.Add(old);
                undo.Add(()=>File.Replace(old,file,null));
                // Check the actual file displaced by the atomic swap, too.
                if(expected!=null && (new FileInfo(old).Length!=expected.Length ||
                    !File.ReadAllBytes(old).SequenceEqual(expected)))throw new IOException("The installed file changed.");
            } else {
                File.Move(stage,file);
                undo.Add(()=>File.Delete(file));
            }
        } finally { if(File.Exists(stage))File.Delete(stage); }
    }
    internal void Remove(string file) {
        CheckPath(file);
        if(!File.Exists(file))return;
        var old=Sibling(file);
        File.Move(file,old);
        backups.Add(old);
        undo.Add(()=>File.Move(old,file));
    }
    internal void Commit() {
        done=true;
        foreach(var backup in backups) {
            try {File.Delete(backup);} catch(IOException) {} catch(UnauthorizedAccessException) {}
        }
    }
    internal sealed class RecoveryError : IOException {
        internal RecoveryError() : base("Some files were locked during recovery. Close the game and Watchkeeper, keep the .wk- backup files and run Setup again.") {}
    }
    public void Dispose() {
        if(done)return;
        bool restored=true;
        for(int i=undo.Count-1; i>=0; --i) {
            try {undo[i]();} catch {restored=false;}
        }
        if(!restored)throw new RecoveryError();
    }
}
