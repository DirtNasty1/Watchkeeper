// SPDX-License-Identifier: GPL-3.0-or-later
#if SETUP_TEST
using System;
using System.IO;
using System.Reflection;
using System.Security.Cryptography;

// The *new* viewer carries the same tracking script as Setup. This also
// works with older update helpers which install only the desktop files.
internal static class TrackingUpdate {
    internal enum Result { Skipped, Current, Updated, GameRunning, Unavailable, Modified, Failed, Recovery }
    const string Script=SetupReceipt.Live+"/Scripts/main.lua";
    const string Marker=SetupReceipt.Live+"/enabled.txt";
    const int MaxBytes=1024*1024;

    internal static Result Installed() {
        try {
            var app=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                @"Programs\Watchkeeper");
            var self=Assembly.GetExecutingAssembly();
            if(!UpdateInstall.Enabled || !String.Equals(self.Location,Path.Combine(app,"Watchkeeper.exe"),
                StringComparison.OrdinalIgnoreCase))return Result.Skipped;
            using(var stream=self.GetManifestResourceStream("Watchkeeper.Live.lua")) {
                if(stream==null || stream.Length<=0 || stream.Length>MaxBytes)return Result.Failed;
                using(var data=new MemoryStream()) {
                    stream.CopyTo(data);
                    if(data.Length!=stream.Length)return Result.Failed;
                    return Apply(app,data.ToArray(),UpdateSwap.GameRunning);
                }
            }
        } catch(Exception) {return Result.Failed;}
    }

    static string Hash(byte[] bytes) {
        using(var sha=SHA256.Create())return BitConverter.ToString(sha.ComputeHash(bytes)).Replace("-","");
    }
    internal static Result Apply(string app,byte[] script,Func<bool> gameRunning) {
        try {
            var path=SetupFiles.Beneath(app,SetupReceipt.FileName);
            var record=SetupReceipt.Read(path);
            if(record==null || !record.Tracking)return Result.Skipped;
            if(script==null || script.Length==0 || script.Length>MaxBytes)return Result.Failed;
            string owned;
            if(!record.Owned.TryGetValue(Script,out owned))return Result.Modified;
            var bin=record.Bin;
            if(!SetupGame.IsGame(bin) || !SetupGame.HasLoader(bin))return Result.Unavailable;
            try {SetupGame.CheckMod(bin,SetupReceipt.Live);}
            catch(IOException) {return Result.Unavailable;}
            // The receipt supplies only the verified game directory. Never
            // follow a destination from the ZIP, the web view or Owned keys.
            var file=SetupFiles.Beneath(bin,@"ue4ss\Mods\Watchkeeper\Scripts\main.lua");
            var marker=SetupFiles.Beneath(bin,@"ue4ss\Mods\Watchkeeper\enabled.txt");
            if(!File.Exists(marker) || !File.Exists(file))return Result.Unavailable;
            string markerHash;
            if(record.Owned.TryGetValue(Marker,out markerHash) &&
                (new FileInfo(marker).Length>MaxBytes || Hash(File.ReadAllBytes(marker))!=markerHash))
                return Result.Modified;
            if(new FileInfo(file).Length>MaxBytes)return Result.Modified;
            var previous=File.ReadAllBytes(file);
            if(Hash(previous)!=owned)return Result.Modified;
            var next=Hash(script);
            if(next==owned)return Result.Current;
            if(gameRunning())return Result.GameRunning;
            // Backups stay alongside each file, even on separate drives.
            // Setup and uninstall must recognize the new script as their own.
            using(var tx=new SetupFiles()) {
                tx.Write(file,script,true,previous);
                record.Owned[Script]=next;
                tx.Write(path,record.Encode(),true,record.Original);
                if(gameRunning())return Result.GameRunning;
                tx.Commit();
            }
            return Result.Updated;
        } catch(SetupFiles.RecoveryError) {return Result.Recovery;}
          catch(InvalidDataException) {return Result.Unavailable;}
          catch(ArgumentException) {return Result.Unavailable;}
          catch(InvalidOperationException) {return Result.Unavailable;}
          catch(IOException) {return Result.Failed;}
          catch(UnauthorizedAccessException) {return Result.Failed;}
    }
}
#endif
