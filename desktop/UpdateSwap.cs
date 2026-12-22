// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.IO.Pipes;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using Microsoft.Win32.SafeHandles;

// Both Setup and the desktop game launcher check for running game instances.
// Offline builds omit the legacy update helper. Its tests run in isolation.
internal static class UpdateSwap {
    internal static bool GameRunning() {
        foreach(string name in new[]{"VoyageSteam-Win64-Shipping","Voyage","Voyage-Win64-Shipping"}) {
            var processes = Process.GetProcessesByName(name);
            foreach(var process in processes) process.Dispose();
            if(processes.Length > 0) return true;
        }
        return false;
    }
#if UPDATE_SWAP_TEST
    const string Prefix = ".watchkeeper-update-";
    const string ZipName = "release.zip";
    const string Exe = "Watchkeeper.exe";
    const string Helper = "Watchkeeper.Update.exe";
    const int MiB = 1024 * 1024;
    const int HandshakeMs = 10000;
    static readonly string[] Required = {
        "Microsoft.Web.WebView2.Core.dll", "Microsoft.Web.WebView2.Wpf.dll", "WebView2Loader.dll",
        "WebView2-LICENSE.txt", "ooz-wasm-LICENSE.txt", "LICENSE", "THIRD_PARTY.md",
        "README.md", "README.txt", Exe
    };
    static readonly string[] Optional = {"WebView2-NOTICE.txt","WebView2-ThirdPartyNotices.txt"};
    // The swap only replaces viewer files. Setup uses the optional entries.
    // The restarted viewer carries its own copy of the live tracking script.
    static readonly string[] Ignored = {
        "release-notes.md", "optional/Watchkeeper/enabled.txt", "optional/Watchkeeper/Scripts/main.lua",
        "optional/WatchkeeperAutoOpen/enabled.txt", "optional/WatchkeeperAutoOpen/Scripts/main.lua"
    };
    static readonly string[] Files = Optional.Concat(Required).ToArray(); // install the EXE last
    static readonly Regex IdPattern = new Regex(@"\A[0-9a-f]{32}\z");
    static readonly Regex DigestPattern = new Regex(@"\A[0-9a-fA-F]{64}\z");
    static readonly Regex TagPattern = new Regex(@"\A[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9a-zA-Z.-]+)?\z");
    static string pending;
    internal static bool AwaitingStartup { get { return pending != null; } }

    [DllImport("kernel32.dll", ExactSpelling=true)]
    static extern bool GetNamedPipeClientProcessId(SafePipeHandle pipe, out uint pid);
    [DllImport("kernel32.dll", ExactSpelling=true)]
    static extern bool GetNamedPipeServerProcessId(SafePipeHandle pipe, out uint pid);

    static string Self { get { return Path.GetFullPath(Assembly.GetExecutingAssembly().Location); } }
    static void Require(bool ok) {
        if (!ok) throw new InvalidDataException("Watchkeeper could not verify the update.");
    }
    static bool Same(string a, string b) { return String.Equals(a,b,StringComparison.OrdinalIgnoreCase); }
    static string PipeName(string id) { return @"LOCAL\Watchkeeper.Update." + id; }
    static string ReadyName(string id) { return @"Local\Watchkeeper.Ready." + id; }
    static bool PlainFile(string path) {
        try {
            var attr = File.GetAttributes(path);
            Require((attr & (FileAttributes.Directory | FileAttributes.ReparsePoint)) == 0);
            return true;
        } catch(FileNotFoundException) { return false; }
    }
    static void PlainFolder(string path) {
        var dir = new DirectoryInfo(path);
        Require(!dir.FullName.StartsWith(@"\\", StringComparison.Ordinal));
        for(;dir != null;dir = dir.Parent)
            Require(dir.Exists && (dir.Attributes & FileAttributes.ReparsePoint) == 0);
    }
    static string StageId(string stage) {
        PlainFolder(stage);
        var name = Path.GetFileName(stage);
        Require(name.StartsWith(Prefix,StringComparison.Ordinal));
        var id = name.Substring(Prefix.Length);
        Require(IdPattern.IsMatch(id));
        return id;
    }
    static void NewFolder(string path) {
        Require(!Directory.Exists(path) && !File.Exists(path));
        Directory.CreateDirectory(path);
        PlainFolder(path);
    }
    static string Digest(Stream file) {
        using(var sha = SHA256.Create()) return BitConverter.ToString(sha.ComputeHash(file)).Replace("-", "");
    }
    public sealed class MetadataReader : MarshalByRefObject {
        public bool Matches(byte[] bytes, string version) {
            var image = Assembly.ReflectionOnlyLoad(bytes);
            if(image.GetName().Name != "Watchkeeper")return false;
            var metadata = image.GetType("BuildInfo", false);
            if(metadata==null)return false;
            const BindingFlags flags = BindingFlags.Static | BindingFlags.NonPublic;
            var build = metadata.GetField("Version",flags);
            var repo = metadata.GetField("Repository",flags);
            // The offline package is identified by edition and version. Neither
            // a GitHub update source nor a report URL may be embedded in it.
            var edition = metadata.GetField("Edition",flags);
            var relay = metadata.GetField("RelayUrl",flags);
            return build!=null && build.IsLiteral && repo!=null && repo.IsLiteral &&
                edition!=null && edition.IsLiteral && relay!=null && relay.IsLiteral &&
                (string)build.GetRawConstantValue()==version &&
                (string)edition.GetRawConstantValue()=="Watchkeeper-Nexus" &&
                (string)repo.GetRawConstantValue()==String.Empty &&
                (string)relay.GetRawConstantValue()==String.Empty;
        }
    }
    static void CheckIdentity(byte[] bytes, string version) {
        // Repeated inspections must not collide with a prior image of the
        // same assembly name. Unload its metadata after every inspection.
        var domain=AppDomain.CreateDomain("Watchkeeper metadata");
        try {
            var reader=(MetadataReader)domain.CreateInstanceFromAndUnwrap(Self,typeof(MetadataReader).FullName);
            Require(reader.Matches(bytes,version));
        } catch(BadImageFormatException ex) {throw new InvalidDataException("Invalid app image.",ex);}
          catch(FileLoadException ex) {throw new InvalidDataException("Invalid app assembly.",ex);}
        finally {AppDomain.Unload(domain);}
    }
    static void ReadPackage(string zip, string sha256, string version, string destination) {
        Require(version != null && version.Length <= 80 && TagPattern.IsMatch(version));
        Require(sha256 != null && DigestPattern.IsMatch(sha256) && PlainFile(zip));
        using(var f = new FileStream(zip,FileMode.Open,FileAccess.Read,FileShare.Read)) {
            Require(f.Length >= 22 && f.Length <= 32L*MiB && Same(Digest(f),sha256));
            // Watchkeeper packages are ordinary single-volume ZIPs with no comment.
            // Bound entry count before letting ZipArchive allocate its entry table.
            f.Position = f.Length-22;
            using(var reader = new BinaryReader(f,Encoding.UTF8,true)) {
                Require(reader.ReadUInt32() == 0x06054b50 && reader.ReadUInt32() == 0);
                int count = reader.ReadUInt16();
                Require(count >= Required.Length && count <= Files.Length + Ignored.Length &&
                    reader.ReadUInt16() == count);
            }
            f.Position = 0;
            using(var archive = new ZipArchive(f,ZipArchiveMode.Read)) {
                var seen = new HashSet<string>(StringComparer.Ordinal);
                long total = 0;
                var buffer = new byte[81920];
                foreach(var entry in archive.Entries) {
                    var name = entry.FullName;
                    Require(seen.Add(name));
                    string leaf = Array.Find(Files, file => name == "Watchkeeper/" + file);
                    Require(leaf != null || Ignored.Contains(name));
                    Require(entry.Length >= 0 && entry.Length <= 16L*MiB &&
                        (entry.Length > 0 || name.EndsWith("/enabled.txt",StringComparison.Ordinal)));
                    total += entry.Length;
                    Require(total <= 64L*MiB);
                    // Older .NET Framework versions do not expose ExternalAttributes.
                    // We always write ordinary files under our own fixed names.
                    var attributes = typeof(ZipArchiveEntry).GetProperty("ExternalAttributes");
                    if(attributes != null) {
                        int attr = (int)attributes.GetValue(entry,null);
                        int type = (attr >> 16) & 0xf000;
                        Require((type == 0 || type == 0x8000) && (attr & 0x410) == 0);
                    }
                    using(var input = entry.Open())
                    using(var contents = leaf == null ? null : new MemoryStream((int)entry.Length)) {
                        int n;
                        long actual = 0;
                        while((n = input.Read(buffer,0,buffer.Length)) != 0) {
                            actual += n;
                            Require(actual <= entry.Length);
                            if(contents != null) contents.Write(buffer,0,n);
                        }
                        Require(actual == entry.Length);
                        if(leaf == null) continue;
                        if(leaf == Exe) CheckIdentity(contents.ToArray(),version);
                        if(destination == null) continue;
                        PlainFolder(destination);
                        using(var output = new FileStream(Path.Combine(destination,leaf),
                                FileMode.CreateNew,FileAccess.Write,FileShare.None)) {
                            contents.WriteTo(output);
                            output.Flush(true);
                        }
                    }
                }
                foreach(var file in Required) Require(seen.Contains("Watchkeeper/" + file));
            }
        }
    }
    internal static void Inspect(string zip, string sha256, string version) {
        ReadPackage(zip,sha256,version,null);
    }

    // Bound the handshake. No helper waits forever for another instance, and
    // a failed launch cannot authorize a delayed update after the user retries.
    static byte[] Receive(PipeStream pipe,int count) {
        var data = new byte[count];
        var clock = Stopwatch.StartNew();
        for(int offset = 0; offset < count;) {
            var piece = pipe.ReadAsync(data,offset,count-offset);
            int left = HandshakeMs - (int)clock.ElapsedMilliseconds;
            if(left <= 0 || !piece.Wait(left) || piece.Result <= 0) throw new IOException("Update handoff failed.");
            offset += piece.Result;
        }
        return data;
    }
    static void VerifyHelper(string original, string copy) {
        Require(PlainFile(original) && PlainFile(copy));
        using(var a = File.OpenRead(original))
        using(var b = File.OpenRead(copy)) Require(a.Length == b.Length && Digest(a) == Digest(b));
    }
    static Process Run(string path, string args) {
        var process = Process.Start(new ProcessStartInfo(path,args) {
            UseShellExecute=false, WorkingDirectory=Path.GetDirectoryName(path)
        });
        if(process == null) throw new IOException("Watchkeeper could not start.");
        return process;
    }
    internal static void Start(string zip,string sha256,string version) {
        var stage = Path.GetDirectoryName(Path.GetFullPath(zip));
        var id = StageId(stage);
        Require(Same(Path.GetFullPath(zip),Path.Combine(stage,ZipName)));
        Require(Same(Self,Path.Combine(Path.GetDirectoryName(stage),Exe)));
        Require(Directory.GetFileSystemEntries(stage).Length == 1);
        Require(!GameRunning() && version != BuildInfo.Version);
        Inspect(zip,sha256,version);
        var helper = Path.Combine(stage,Helper);
        File.Copy(Self,helper,false);
        try {
            VerifyHelper(Self,helper);
            using(var pipe = new NamedPipeServerStream(PipeName(id),PipeDirection.InOut,1,
                PipeTransmissionMode.Byte,PipeOptions.Asynchronous))
            using(var child = Run(helper,"--apply-update")) {
                var connection = pipe.WaitForConnectionAsync();
                Require(connection.Wait(HandshakeMs));
                uint pid;
                Require(GetNamedPipeClientProcessId(pipe.SafePipeHandle,out pid) && pid == child.Id);
                var bytes = Encoding.ASCII.GetBytes(sha256 + version);
                pipe.WriteByte((byte)bytes.Length);
                pipe.Write(bytes,0,bytes.Length);
                Require(Receive(pipe,1)[0] == 1 && !GameRunning());
                pipe.WriteByte(2);
                // Wait for receipt before disposing the server's pipe handle.
                Require(Receive(pipe,1)[0] == 3);
            }
        } catch {
            try { File.Delete(helper); } catch { }
            throw;
        }
    }
    sealed class ParentStillRunning : IOException { }
    static void ReceiveAuthorization(string id, string installed, out string sha256, out string version) {
        Require(Same(Path.GetFileName(Self),Helper));
        using(var pipe = new NamedPipeClientStream(".",PipeName(id),PipeDirection.InOut,
            PipeOptions.Asynchronous,System.Security.Principal.TokenImpersonationLevel.Identification)) {
            pipe.Connect(HandshakeMs);
            uint pid;
            Require(GetNamedPipeServerProcessId(pipe.SafePipeHandle,out pid));
            using(var parent = Process.GetProcessById(checked((int)pid))) {
                Require(Same(parent.MainModule.FileName,installed));
                VerifyHelper(installed,Self);
                int size = Receive(pipe,1)[0];
                Require(size > 64 && size <= 144);
                string info = Encoding.ASCII.GetString(Receive(pipe,size));
                sha256 = info.Substring(0,64);
                version = info.Substring(64);
                Require(DigestPattern.IsMatch(sha256) && TagPattern.IsMatch(version) && version != BuildInfo.Version);
                pipe.WriteByte(1);
                Require(Receive(pipe,1)[0] == 2);
                pipe.WriteByte(3);
                if(!parent.WaitForExit(30000)) throw new ParentStillRunning();
            }
        }
    }

    // A timed-out viewer can still hold some of the new files open. Preserve
    // both complete versions instead of mixing old DLLs with a live process.
    sealed class ViewerStillOpenException : IOException { }
    static void Relaunch(string exe, string id) {
        bool created;
        using(var ready = new EventWaitHandle(false,EventResetMode.AutoReset,ReadyName(id),out created)) {
            Require(created);
            using(var viewer = Run(exe,"--updated "+id)) {
                var elapsed = Stopwatch.StartNew();
                while(!viewer.HasExited && elapsed.ElapsedMilliseconds < 60000) {
                    if(ready.WaitOne(200)) return;
                }
                if(!viewer.HasExited) {
                    try { viewer.CloseMainWindow(); }
                    catch(InvalidOperationException) { } // Exited during close.
                    catch(System.ComponentModel.Win32Exception) { }
                    if(!viewer.WaitForExit(5000)) throw new ViewerStillOpenException();
                }
                throw new IOException("The new viewer could not open its dashboard.");
            }
        }
    }
    static void Swap(string app, string stage, string digest, string version, Action<string> launch,
                     Func<bool> gameRunning) {
        PlainFolder(app);
        var fresh = Path.Combine(stage,"new");
        var backup = Path.Combine(stage,"previous");
        NewFolder(fresh);
        NewFolder(backup);
        ReadPackage(Path.Combine(stage,ZipName),digest,version,fresh);
        var changed = new List<string>();
        var added = new HashSet<string>(StringComparer.Ordinal);
        try {
            foreach(string name in Files) {
                var incoming = Path.Combine(fresh,name);
                if(!PlainFile(incoming)) continue;
                var target = Path.Combine(app,name);
                if(gameRunning()) throw new IOException("The game has started.");
                PlainFolder(fresh);
                PlainFolder(backup);
                if(PlainFile(target)) {
                    // Same-volume atomic replacement, with the original retained
                    // until the new executable confirms its viewer is functional.
                    changed.Add(name);
                    File.Replace(incoming,target,Path.Combine(backup,name));
                } else {
                    File.Move(incoming,target);
                    added.Add(name);
                    changed.Add(name);
                }
            }
            if(gameRunning()) throw new IOException("The game has started.");
            launch(Path.Combine(app,Exe));
        } catch(ViewerStillOpenException) {
            throw;
        } catch {
            bool recovered = true;
            changed.Reverse();
            foreach(var name in changed) {
                try {
                    PlainFolder(backup);
                    var target = Path.Combine(app,name);
                    var original = Path.Combine(backup,name);
                    if(added.Contains(name)) {
                        if(PlainFile(target)) File.Delete(target);
                    } else if(PlainFile(original)) {
                        if(PlainFile(target)) File.Replace(original,target,null);
                        else File.Move(original,target);
                    }
                } catch { recovered = false; }
            }
            if(!recovered) throw new RestoreFailedException(backup);
            throw;
        }
    }
    sealed class RestoreFailedException : IOException {
        internal RestoreFailedException(string path) : base(
            "Watchkeeper could not restore every file. Close the game and app, then keep the backup here for recovery:\n" + path) {}
    }

    // Never recursively delete an update directory. If a rollback needs manual
    // intervention, the folder lacks the marker and its backup is preserved.
    static void Retire(string stage) {
        try {
            StageId(stage);
            foreach(var name in new[]{"new","previous"}) {
                var dir = Path.Combine(stage,name);
                if(!Directory.Exists(dir)) continue;
                PlainFolder(dir);
                foreach(var file in Files) {
                    var path = Path.Combine(dir,file);
                    if(PlainFile(path)) File.Delete(path);
                }
                Directory.Delete(dir,false);
            }
            var zip = Path.Combine(stage,ZipName);
            if(PlainFile(zip)) File.Delete(zip);
            using(File.Open(Path.Combine(stage,"finished"),FileMode.CreateNew,FileAccess.Write)) { }
        } catch { } // A locked file can be cleaned manually.
    }
    static void Collect(string app) {
        try {
            foreach(var stage in Directory.EnumerateDirectories(app,Prefix+"*")) {
                try {
                    StageId(stage);
                    var marker = Path.Combine(stage,"finished");
                    if(!PlainFile(marker)) continue;
                    var helper = Path.Combine(stage,Helper);
                    if(PlainFile(helper)) File.Delete(helper);
                    File.Delete(marker);
                    Directory.Delete(stage,false);
                } catch { }
            }
        } catch { }
    }
    internal static bool StartupComplete() {
        var id = Interlocked.Exchange(ref pending,null);
        bool restarted=false;
        if(id != null) {
            try { using(var ready = EventWaitHandle.OpenExisting(ReadyName(id))) restarted=ready.Set(); }
            catch(WaitHandleCannotBeOpenedException) { }
        }
        ThreadPool.QueueUserWorkItem(delegate {
            var app = Path.GetDirectoryName(Self);
            if(id != null) Thread.Sleep(1500); // Let the helper unlock its image.
            Collect(app);
        });
        return restarted;
    }
    static void Warning(string message) {
        System.Windows.Forms.MessageBox.Show(message,"Watchkeeper update",
            System.Windows.Forms.MessageBoxButtons.OK,System.Windows.Forms.MessageBoxIcon.Warning);
    }
    static void Apply() {
        var stage = Path.GetDirectoryName(Self);
        var app = Path.GetDirectoryName(stage);
        string id,sha256,version;
        if(String.IsNullOrEmpty(app)) return;
        var original = Path.Combine(app,Exe);
        try {
            id = StageId(stage);
            ReceiveAuthorization(id,original,out sha256,out version);
        } catch(ParentStillRunning) {
            Warning("The old window is still open. Close Watchkeeper and try the update again.");
            Retire(stage);
            return;
        } catch { return; } // A manual invocation has no authority to update.
        try {
            Swap(app,stage,sha256,version,exe => Relaunch(exe,id),GameRunning);
            // Only a confirmed restart of the registered app changes the
            // version shown in Windows Settings. Portable copies have no entry.
            try {
                using(var key=Microsoft.Win32.Registry.CurrentUser.OpenSubKey(
                    @"Software\Microsoft\Windows\CurrentVersion\Uninstall\Watchkeeper",true)) {
                    if(key!=null && Same(key.GetValue("InstallLocation") as string,app) &&
                        File.Exists(Path.Combine(app,"setup.json")))key.SetValue("DisplayVersion",version);
                }
            } catch(System.Security.SecurityException) {} catch(UnauthorizedAccessException) {} catch(IOException) {}
            Retire(stage);
        } catch(ViewerStillOpenException) {
            Warning("The new window did not respond or close. Close Watchkeeper and reopen it. Your previous files are saved here:\n" +
                Path.Combine(stage,"previous"));
        } catch(RestoreFailedException error) {
            Warning(error.Message);
        } catch {
            Retire(stage);
            Warning("The update did not finish. Your previous version was kept. Close the game and try again, or use Setup if available.");
            try { using(Run(original,"")) { } } catch { Warning("Reopen Watchkeeper to continue."); }
        }
    }
    internal static bool TryApply(string[] args) {
        if(args.Length == 1 && args[0] == "--apply-update") {
            if(Same(Path.GetFileName(Self),Helper)) Apply();
            return true;
        }
        if(Same(Path.GetFileName(Self),Helper)) return true;
        if(args.Length == 2 && args[0] == "--updated" && IdPattern.IsMatch(args[1])) pending = args[1];
        return false;
    }
    internal static void TestInstall(string app,string stage,string digest,string version,Action<string> launch,Func<bool> gameRunning) {
        Require(Same(Path.GetDirectoryName(stage),app));
        StageId(stage);
        Swap(app,stage,digest,version,launch,gameRunning);
    }
#endif
}
