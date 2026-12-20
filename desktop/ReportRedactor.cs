// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.Win32;

// Removes personal information from every text that goes into a report:
// diagnostics, logs and the player's own title and description.
// Shared by Watchkeeper.exe and the standalone reporter, so it depends only
// on the .NET Framework. Rules run from the most specific to the most
// general, and every rule is covered by TestReport's corpus.
internal sealed class ReportRedactor {
    readonly List<KeyValuePair<Regex,string>> paths=new List<KeyValuePair<Regex,string>>();
    readonly List<Regex> names=new List<Regex>();
    readonly List<Regex> steamNames=new List<Regex>();
    static readonly RegexOptions Flags=RegexOptions.IgnoreCase|RegexOptions.CultureInvariant;
    static readonly TimeSpan Limit=TimeSpan.FromSeconds(2);

    // Known folders first: their replacements tell a reader where a file was.
    // steamNames: this PC's Steam account and display names (SteamAccounts).
    // They exist only inside these patterns, in memory, for this report.
    internal ReportRedactor(IEnumerable<KeyValuePair<string,string>> folders,IEnumerable<string> privateNames,IEnumerable<string> steamNames=null) {
        foreach(var pair in (folders??new KeyValuePair<string,string>[0])
            .Where(p=>!String.IsNullOrWhiteSpace(p.Key) && p.Key.Trim().TrimEnd('\\','/').Length>3)
            .OrderByDescending(p=>p.Key.Length))
            paths.Add(new KeyValuePair<Regex,string>(PathPattern(pair.Key),pair.Value));
        foreach(var name in (privateNames??new string[0]).Where(n=>!String.IsNullOrWhiteSpace(n) && n.Trim().Length>=3).Distinct())
            names.Add(new Regex(@"(?<![\p{L}\p{N}])"+Regex.Escape(name.Trim())+@"(?![\p{L}\p{N}])",Flags,Limit));
        foreach(var name in (steamNames??new string[0]).Where(SteamAccounts.Useful).Select(n=>n.Trim()).Distinct(StringComparer.OrdinalIgnoreCase).OrderByDescending(n=>n.Length))
            this.steamNames.Add(new Regex(@"(?<![\p{L}\p{N}])"+Regex.Escape(name)+@"(?![\p{L}\p{N}])",Flags,Limit));
    }

    // The folders and names of the current Windows account.
    internal static ReportRedactor ForCurrentUser(string gameRoot,string steamLibrary) {
        var folders=new List<KeyValuePair<string,string>>();
        Action<string,string> add=(path,label)=>{if(!String.IsNullOrWhiteSpace(path))folders.Add(new KeyValuePair<string,string>(path,label));};
        add(gameRoot,"<game folder>");
        add(steamLibrary,"<Steam library>");
        add(Safe(()=>Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData)),"%LOCALAPPDATA%");
        add(Safe(()=>Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData)),"%APPDATA%");
        add(Safe(()=>Path.GetTempPath()),"%TEMP%");
        add(Safe(()=>Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments)),"%USERPROFILE%\\Documents");
        add(Safe(()=>Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory)),"%USERPROFILE%\\Desktop");
        add(Safe(()=>Environment.GetFolderPath(Environment.SpecialFolder.UserProfile)),"%USERPROFILE%");
        add(Safe(()=>Environment.GetEnvironmentVariable("OneDrive")),"%OneDrive%");
        return new ReportRedactor(folders,new[]{Safe(()=>Environment.UserName),Safe(()=>Environment.MachineName),
            Safe(()=>Environment.UserDomainName)},SteamAccounts.Names(SteamAccounts.Roots()));
    }
    static string Safe(Func<string> read) {try {return read();} catch(Exception) {return null;}}

    // Matches a folder written with either slash, in any letter case.
    static Regex PathPattern(string path) {
        var parts=path.Trim().TrimEnd('\\','/').Split(new[]{'\\','/'},StringSplitOptions.RemoveEmptyEntries);
        return new Regex(String.Join(@"[\\/]+",parts.Select(Regex.Escape))+@"(?=$|[\\/""'\s:;,)\]])",Flags,Limit);
    }

    static readonly KeyValuePair<Regex,string>[] Rules={
        // Any remaining Windows profile folder, with either slash.
        Rule(@"\b[A-Z]:[\\/]+Users[\\/]+[^\\/\r\n""'<>|:*?]+","%USERPROFILE%"),
        // Network share names (\\computer\share), not \\.\DISPLAY1 or
        // the doubled backslashes of JSON text.
        Rule(@"(?<![\w:\\.])\\\\[A-Za-z0-9][A-Za-z0-9._-]*\\(?=[^\\\r\n])",@"\\[computer]\"),
        // Secrets inside links: Discord webhooks, signed or authorized URLs.
        Rule(@"https?://(?:[a-z0-9-]+\.)*discord(?:app)?\.com/api(?:/v\d+)?/webhooks/[^\s""'<>]+","[Discord webhook removed]"),
        Rule(@"(?<=[?&#](?:access_token|token|key|api_key|apikey|sig|signature|secret|password|pass|auth|code|session)=)[^&\s""'<>]+","[redacted]"),
        Rule(@"(?<=\b(?:Bearer|Bot|Basic)\s)[A-Za-z0-9._~+/=-]{12,}","[redacted]"),
        Rule(@"\b(?:ghp|gho|ghu|ghs|github_pat|xox[abp])_[A-Za-z0-9_]{16,}","[token removed]"),
        // Account identifiers.
        Rule(@"[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}","[e-mail removed]"),
        Rule(@"(?<!\d)7656119\d{10}(?!\d)","[Steam ID removed]"),
        Rule(@"\[U:1:\d+\]|\bSTEAM_[0-5]:[01]:\d+\b","[Steam ID removed]"),
        Rule(@"\bS-1-5-21(?:-\d+){2,4}\b","[account SID removed]"),
        Rule(@"(?<![0-9a-f])[0-9a-f]{32}(?![0-9a-f])","[ID removed]"),
        Rule(@"(?<=\bTimezone:\s*)\S.*","[removed]"),
        // Network addresses. Version numbers are kept: a 'v' prefix, a
        // fifth part or a component above 255 is not an IPv4 address.
        Rule(@"(?<![\w.:])(?<!\bv)(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?!\w|\.\d)","[IP removed]"),
        Rule(@"(?<![\w:])(?:[0-9a-f]{1,4}:){7}[0-9a-f]{1,4}(?![\w:])","[IP removed]"),
        Rule(@"(?<![\w:])(?=[0-9a-f:]*[a-f][0-9a-f:]*::|[0-9a-f:]*::[0-9a-f:]*[a-f])(?:[0-9a-f]{1,4}:){1,6}:(?:[0-9a-f]{1,4}(?::[0-9a-f]{1,4}){0,5})?(?![\w:])","[IP removed]"),
        Rule(@"\b(?:[0-9A-F]{2}[:-]){5}[0-9A-F]{2}\b","[hardware address removed]"),
    };
    static KeyValuePair<Regex,string> Rule(string pattern,string replacement) {
        return new KeyValuePair<Regex,string>(new Regex(pattern,Flags,Limit),replacement);
    }

    internal string Clean(string text) {
        if(String.IsNullOrEmpty(text))return text??"";
        try {
            foreach(var p in paths)text=p.Key.Replace(text,p.Value.Replace("$","$$"));
            foreach(var r in Rules)text=r.Key.Replace(text,r.Value.Replace("$","$$"));
            foreach(var n in steamNames)text=n.Replace(text,"[Steam name removed]");
            foreach(var n in names)text=n.Replace(text,"[redacted]");
            return text;
        } catch(RegexMatchTimeoutException) {
            // Never pass on text that could not be checked.
            return "[This text was removed because it could not be checked for personal information.]";
        }
    }
}

// The Steam account and display names signed in on this PC, read from
// Steam's own loginusers.vdf, only so the redactor can remove them. They are
// never written into a report, a log or a file, never sent, and never kept
// beyond the redactor that uses them. Anything unexpected (no Steam, a
// missing, locked, huge or malformed file) gives fewer names, never an error.
internal static class SteamAccounts {
    const int MaxBytes=1024*1024;
    const int MaxNames=128;
    static readonly Regex Entry=new Regex(@"""(AccountName|PersonaName)""[ \t]+""((?:[^""\\\r\n]|\\[^\r\n]){1,200})""",
        RegexOptions.IgnoreCase|RegexOptions.CultureInvariant,TimeSpan.FromSeconds(1));
    // Words a name may share with the report itself. Removing them would
    // damage diagnostics (or the redactor's own markers) and protect nobody.
    static readonly HashSet<string> Common=new HashSet<string>(StringComparer.OrdinalIgnoreCase){
        "steam","valve","watchkeeper","ue4ss","voyage","caretaker","game","games","mod","mods","lua","windows","microsoft",
        "player","players","user","users","admin","administrator","guest","owner","default","unknown","none","null","true","false",
        "yes","test","error","warning","info","debug","log","logs","version","build","release","beta","official","setup",
        "update","install","program","report","reports","standard","basic","extended","display","monitor","primary","screen",
        "system","local","remote","server","client","host","name","removed","redacted","mail","e-mail","account","computer",
        "hardware","address","token","profile","folder","library","crash","startup","ship","boat","map","chart","live"};

    internal static bool Useful(string name) {
        if(name==null)return false;
        name=name.Trim();
        if(name.Length<3 || name.Length>64)return false;
        if(name.Any(Char.IsControl))return false;
        if(name.Count(Char.IsLetterOrDigit)<3)return false;          // ".:." or "a-b" would match too much.
        if(name.All(Char.IsDigit))return false;                       // Numbers are diagnostics; Steam IDs have their own rule.
        return !Common.Contains(name);
    }

    // Where Steam is installed: the registry first (any drive or folder),
    // then the usual Program Files locations.
    internal static IEnumerable<string> Roots() {
        var roots=new List<string>();
        foreach(var pair in new[]{
            new[]{@"HKEY_CURRENT_USER\Software\Valve\Steam","SteamPath"},
            new[]{@"HKEY_LOCAL_MACHINE\SOFTWARE\WOW6432Node\Valve\Steam","InstallPath"},
            new[]{@"HKEY_LOCAL_MACHINE\SOFTWARE\Valve\Steam","InstallPath"}}) {
            try {roots.Add(Registry.GetValue(pair[0],pair[1],null) as string);} catch(Exception) {}
        }
        foreach(var key in new[]{"ProgramFiles(x86)","ProgramFiles","ProgramW6432"}) {
            try {var folder=Environment.GetEnvironmentVariable(key);if(!String.IsNullOrEmpty(folder))roots.Add(Path.Combine(folder,"Steam"));} catch(Exception) {}
        }
        return roots;
    }

    internal static List<string> Names(IEnumerable<string> roots) {
        var found=new List<string>();
        var seen=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var files=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach(var root in roots??new string[0]) {
            try {
                if(String.IsNullOrWhiteSpace(root))continue;
                var path=Path.GetFullPath(Path.Combine(root.Trim().Replace('/','\\'),"config","loginusers.vdf"));
                if(!files.Add(path))continue;
                var file=new FileInfo(path);
                if(!file.Exists || file.Length>MaxBytes)continue;
                string text;
                using(var stream=new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.ReadWrite|FileShare.Delete))
                using(var reader=new StreamReader(stream,new UTF8Encoding(false),true)) {
                    var buffer=new char[MaxBytes];
                    text=new string(buffer,0,reader.ReadBlock(buffer,0,buffer.Length));
                }
                foreach(Match m in Entry.Matches(text)) {
                    if(found.Count>=MaxNames)break;
                    var name=Regex.Replace(m.Groups[2].Value,@"\\(.)","$1").Trim();
                    if(Useful(name) && seen.Add(name))found.Add(name);
                }
            } catch(Exception) { /* Steam missing, locked, unreadable or odd: fewer names, never a failure. */ }
        }
        return found;
    }
}
