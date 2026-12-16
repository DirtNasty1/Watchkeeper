// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Security;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.Win32;

// Discovery and package inspection only. The install transaction owns all writes.
internal static class SetupGame {
    const string GameExe = "VoyageSteam-Win64-Shipping.exe";
    const string Binaries = @"Voyage\Binaries\Win64";
    const string Helpers = @"ue4ss\Mods\shared\UEHelpers\UEHelpers.lua";
    const string LoaderDigest = "C7E7259BCCA667C5710D35D9AAB1A320210F981BD7E080888CB41C54441F8C66";
    const string WrongZip = "Choose the original UE4SS TLC for Beta7 4 v1.4 ZIP from Nexus Mods. Generic or changed archives cannot be used.";
    const string Conflict = "Setup found existing UE4SS files and won't overwrite them. Repair the existing loader or continue without game integration.";

    static bool PathError(Exception e) {
        return e is IOException || e is UnauthorizedAccessException || e is SecurityException ||
            e is ArgumentException || e is NotSupportedException;
    }
    static bool Local(string path) {
        return !String.IsNullOrWhiteSpace(path) && Regex.IsMatch(path,@"^[A-Za-z]:[\\/]");
    }
    static bool PlainFile(string path) {
        return File.Exists(path) && (File.GetAttributes(path) & FileAttributes.ReparsePoint)==0;
    }
    static bool PlainDirectory(string path) {
        for (var dir = new DirectoryInfo(path); dir!=null; dir=dir.Parent)
            if (!dir.Exists || (dir.Attributes & FileAttributes.ReparsePoint)!=0) return false;
        return true;
    }
    internal static bool IsGame(string bin) {
        if (!Local(bin)) return false;
        try {
            var path = Path.GetFullPath(bin).TrimEnd('\\');
            if (!path.EndsWith(@"\" + Binaries,StringComparison.OrdinalIgnoreCase)) return false;
            return PlainDirectory(path) && PlainFile(Path.Combine(path,GameExe));
        } catch (Exception e) when (PathError(e)) { return false; }
    }

    internal static string Detect() {
        var roots = new List<string>();
        foreach (string key in new[]{@"HKEY_CURRENT_USER\Software\Valve\Steam", @"HKEY_LOCAL_MACHINE\Software\Valve\Steam"}) {
            try {
                string name = key.StartsWith("HKEY_CURRENT_USER",StringComparison.Ordinal) ? "SteamPath" : "InstallPath";
                roots.Add(Registry.GetValue(key,name,null) as string);
            } catch (Exception e) when (PathError(e)) {}
        }
        foreach (var key in new[]{"ProgramFiles(x86)","ProgramW6432","ProgramFiles"}) {
            var folder = Environment.GetEnvironmentVariable(key);
            if (Local(folder)) roots.Add(Path.Combine(folder,"Steam"));
        }
        return FindInSteam(roots);
    }

    static string ReadSmall(string path) {
        var file = new FileInfo(path);
        if (!file.Exists) return "";
        if (file.Length>2097152 || !PlainFile(path)) throw new IOException("Cannot safely read " + file.Name + ".");
        return File.ReadAllText(path);
    }
    internal static string FindInSteam(IEnumerable<string> roots) {
        var libraries = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var root in roots) {
            if (!Local(root) || !libraries.Add(root)) continue;
            try {
                string vdf = ReadSmall(Path.Combine(root,@"steamapps\libraryfolders.vdf"));
                foreach (Match m in Regex.Matches(vdf,@"""(?:path|\d+)""\s+""([^""]+)""",RegexOptions.IgnoreCase)) {
                    var other = m.Groups[1].Value.Replace(@"\\",@"\");
                    if (Local(other)) libraries.Add(other);
                }
            } catch (Exception e) when (PathError(e)) {}
        }
        foreach (var root in libraries) {
            try {
                string apps = Path.Combine(root,"steamapps");
                string manifest = ReadSmall(Path.Combine(apps,"appmanifest_1783560.acf"));
                var name = Regex.Match(manifest,@"""installdir""\s+""([^""]+)""",RegexOptions.IgnoreCase);
                string leaf = name.Success ? name.Groups[1].Value : "Voyage";
                if (leaf.Trim(' ','.').Length==0 || leaf.IndexOfAny(Path.GetInvalidFileNameChars())!=-1) continue;
                var bin = Path.GetFullPath(Path.Combine(apps,"common",leaf,Binaries));
                if (IsGame(bin)) return bin;
            } catch (Exception e) when (PathError(e)) {}
        }
        return null;
    }

    static bool LoaderFilesPresent(string bin) {
        foreach (var name in new[]{"dwmapi.dll","ue4ss","UE4SS.dll","UE4SS-settings.ini"}) {
            try { File.GetAttributes(Path.Combine(bin,name)); return true; }
            catch (FileNotFoundException) {} catch (DirectoryNotFoundException) {}
        }
        return false;
    }
    internal static string LoaderIssue(string bin) {
        if (!IsGame(bin)) return null;
        try {
            if (!LoaderFilesPresent(bin)) return null;
            var dll = Path.Combine(bin,@"ue4ss\UE4SS.dll");
            var proxy = Path.Combine(bin,"dwmapi.dll");
            if (!PlainDirectory(Path.GetDirectoryName(dll)) || !PlainFile(proxy) || !PlainFile(dll) ||
                new FileInfo(proxy).Length==0 || new FileInfo(dll).Length==0) return Conflict;
            var helpers = Path.Combine(bin,Helpers);
            if (!PlainDirectory(Path.GetDirectoryName(helpers)) || !PlainFile(helpers) || new FileInfo(helpers).Length==0)
                return "The installed UE4SS is missing UEHelpers. Repair the loader or install Watchkeeper without game integration.";
            var settings = Path.Combine(bin,@"ue4ss\UE4SS-settings.ini");
            if (Regex.IsMatch(ReadSmall(settings),@"(?im)^[ \t]*(?:ModsFolderPath|ControllingModsTxt)[ \t]*=[ \t]*[^\s;#]"))
                return "UE4SS uses a custom mod location. Setup only supports its default Mods folder. You can still install the desktop app.";
            var log = Path.Combine(bin,@"ue4ss\UE4SS.log");
            if (PlainFile(log) && File.GetLastWriteTimeUtc(log)>=File.GetLastWriteTimeUtc(dll) &&
                File.GetLastWriteTimeUtc(log)>=File.GetLastWriteTimeUtc(settings)) {
                using (var stream = new FileStream(log,FileMode.Open,FileAccess.Read,FileShare.ReadWrite | FileShare.Delete))
                using (var reader = new StreamReader(stream)) {
                    stream.Position = Math.Max(0,stream.Length-65536);
                    if (reader.ReadToEnd().IndexOf("Fatal Error:",StringComparison.OrdinalIgnoreCase)>=0)
                        return "UE4SS reported a startup error. Repair it for this game version and load a world before retrying, or install just the desktop app.";
                }
            }
            return null;
        } catch (Exception e) when (PathError(e)) { return Conflict; }
    }
    internal static bool HasLoader(string bin) {
        return IsGame(bin) && LoaderIssue(bin)==null && File.Exists(Path.Combine(bin,@"ue4ss\UE4SS.dll"));
    }
    internal static void CheckMod(string bin,string mod) {
        if (mod!="Watchkeeper" && mod!="WatchkeeperAutoOpen") throw new ArgumentException("Unknown Watchkeeper mod.");
        if (!IsGame(bin)) throw new IOException("Setup could not find The Last Caretaker in this Steam library.");
        var issue = LoaderIssue(bin);
        if (issue!=null) throw new IOException(issue);
        string text = ReadSmall(Path.Combine(bin,@"ue4ss\Mods\mods.txt"));
        if (Regex.IsMatch(text,@"(?im)^[ \t]*"+mod+@"[ \t]*:[ \t]*0\b"))
            throw new IOException(mod+" is disabled in UE4SS. Enable it in your mod manager or leave that option off. Setup won't change mods.txt.");
    }

    static bool IsSupportedArchive(Stream input) {
        if(input.Length!=8524045)return false;
        using(var sha=SHA256.Create())
            return BitConverter.ToString(sha.ComputeHash(input)).Replace("-","")==LoaderDigest;
    }
    internal static bool SupportedDownload(string path) {
        try {
            if(!Local(path) || !PlainFile(path))return false;
            using(var file=File.OpenRead(path))return IsSupportedArchive(file);
        } catch(Exception ex) when(PathError(ex)) {return false;}
    }
    // Only look for named UE4SS downloads when the player wants a game
    // feature and there is no existing loader. Never open nested folders.
    internal static string FindDownload(string downloads) {
        try {
            if(!Local(downloads) || !PlainDirectory(downloads))return null;
            foreach(var path in Directory.EnumerateFiles(downloads,"UE4SS*.zip",SearchOption.TopDirectoryOnly)) {
                if(SupportedDownload(path))return path;
            }
        } catch(Exception ex) when(PathError(ex)) {}
        return null;
    }

    // Only the pinned, player-supplied TLC package. Hash the same open stream
    // before reading its directory, and never use an archive path as a target.
    internal static Dictionary<string,byte[]> ReadLoader(string file,string bin) {
        if (!IsGame(bin)) throw new IOException("The Last Caretaker was not found. Install it in Steam first.");
        if (LoaderFilesPresent(bin)) throw new IOException(Conflict);
        if (!Local(file) || !PlainFile(file)) throw new InvalidDataException(WrongZip);
        var files = new Dictionary<string,byte[]>(StringComparer.OrdinalIgnoreCase);
        using (var input = File.OpenRead(file)) {
            if(!IsSupportedArchive(input))throw new InvalidDataException(WrongZip);
            input.Position = 0;
            using (var zip = new ZipArchive(input,ZipArchiveMode.Read)) {
                foreach (var name in new[]{@"ue4ss\LICENSE",@"ue4ss\UE4SS.dll",@"ue4ss\UE4SS-settings.ini",
                        @"ue4ss\UE4SS_SDK_Backends\UE4SS.json",Helpers,"dwmapi.dll"}) {
                    var entry = zip.GetEntry(name.Replace('\\','/'));
                    if (entry==null || entry.Length>24*1024*1024) throw new InvalidDataException(WrongZip);
                    using (var stream = entry.Open())
                    using (var memory = new MemoryStream((int)entry.Length)) {
                        stream.CopyTo(memory);
                        if (memory.Length!=entry.Length) throw new InvalidDataException(WrongZip);
                        files.Add(name,memory.ToArray());
                    }
                }
            }
        }
        // Match the tested loader's quiet startup. Use enabled.txt on our mods
        // and never import the ZIP's unrelated default mod activation list.
        const string ini = @"ue4ss\UE4SS-settings.ini";
        string settings = Encoding.UTF8.GetString(files[ini]);
        settings = Regex.Replace(settings,@"(?m)^(ConsoleEnabled|GuiConsoleEnabled|GuiConsoleVisible) = 1(?=\r?$)","$1 = 0");
        files[ini] = Encoding.UTF8.GetBytes(settings);
        files.Add(@"ue4ss\Mods\mods.txt",Encoding.ASCII.GetBytes("; Mods with enabled.txt start automatically.\r\n"));
        return files;
    }
}
