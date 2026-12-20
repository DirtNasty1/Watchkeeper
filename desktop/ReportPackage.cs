// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;

// One report = one ZIP. The preview and the upload use the same bytes, so a
// player sees exactly what leaves the PC. Screenshots are not inside that
// ZIP: report.json lists each one (size, dimensions, hash) and they are sent
// separately after it. The saved ZIP is the same report plus a screenshots
// folder. Shared by Watchkeeper.exe and the standalone reporter.
internal static class ReportId {
    // Crockford base32: no I, L, O or U, so IDs survive being read aloud.
    const string Alphabet="0123456789ABCDEFGHJKMNPQRSTVWXYZ";
    internal static readonly Regex Pattern=new Regex(@"^WK-[0-9]{6}-[0-9A-HJKMNP-TV-Z]{6}$");
    internal static string New(DateTime utc) {
        var bytes=new byte[6];
        using(var rng=RandomNumberGenerator.Create())rng.GetBytes(bytes);
        var tail=new StringBuilder(6);
        foreach(var b in bytes)tail.Append(Alphabet[b&31]);
        return "WK-"+utc.ToString("yyMMdd",CultureInfo.InvariantCulture)+"-"+tail;
    }
}

internal sealed class ReportDraft {
    internal string Kind="bug",Title="",Details="";
    internal string Crash;   // Optional crash-*.txt name in the Logs folder
    internal static readonly Regex CrashName=new Regex(@"\Acrash-[0-9]{8}-[0-9]{6}-[0-9]{3}-[0-9]{1,10}\.txt\z");
    internal ReportLevel Level=ReportLevel.Standard;
    internal readonly List<ReportScreenshot> Screenshots=new List<ReportScreenshot>();
    internal const int MaxTitle=100,MaxDetails=3000;
    static readonly Regex Control=new Regex(@"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]");

    // The same rules as feedback-model.js, so a draft that the dialog
    // accepts is never refused here. Crash reports may have no text.
    internal void Validate() {
        if(Kind!="bug" && Kind!="suggestion" && Kind!="crash")throw new ArgumentException("Choose a report type.");
        Title=(Title??"").Trim();
        Details=(Details??"").Replace("\r\n","\n").Replace('\r','\n').Trim();
        if(Kind!="crash" && (Title.Length==0 || Details.Length==0))throw new ArgumentException("Enter a summary and a description.");
        if(Title.Length>MaxTitle || Details.Length>MaxDetails)
            throw new ArgumentException("Use up to 100 characters for the title and 3,000 for the description.");
        if(Title.IndexOfAny(new[]{'\r','\n'})>=0 || Control.IsMatch(Title+Details))throw new ArgumentException("Remove control characters from your draft.");
        if(Crash!=null && !CrashName.IsMatch(Crash))throw new ArgumentException("Choose a crash from the list.");
        if(Screenshots.Count>ReportImages.MaxCount)throw new ArgumentException("Attach up to 3 screenshots.");
        if(Screenshots.Any(x=>x==null || x.Jpeg==null || x.Jpeg.Length>ReportImages.MaxBytes || ReportImages.Sha(x.Jpeg)!=x.Sha256))
            throw new ArgumentException("A screenshot couldn't be used. Remove it and add it again.");
        if(Screenshots.Select(x=>x.Sha256).Distinct().Count()!=Screenshots.Count)throw new ArgumentException("That screenshot is already attached.");
    }
    internal static ReportLevel ParseLevel(string level) {
        switch(level) {
            case "basic": return ReportLevel.Basic;
            case "standard": return ReportLevel.Standard;
            case "extended": return ReportLevel.Extended;
            default: throw new ArgumentException("Choose how much diagnostic information to include.");
        }
    }
}

internal sealed class ReportPackage {
    internal const int MaxZipBytes=7500*1024;   // Below Discord's 8 MB limit for webhook files.
    internal string Id,FileName;
    internal string Saved;   // Where the player saved it, if they did
    internal byte[] Zip;
    internal readonly List<ReportFile> Files=new List<ReportFile>();
    internal readonly List<ReportScreenshot> Screenshots=new List<ReportScreenshot>();
    internal long TextBytes;   // Unpacked size of everything in Zip
    DateTime created;

    internal static ReportPackage Build(ReportDraft draft,ReportSources src,IDictionary<string,object> viewer,DateTime now) {
        draft.Validate();
        var diagnostics=ReportDiagnostics.Collect(src,draft.Level,viewer,now,draft.Crash);
        var redactor=src.Machine?ReportRedactor.ForCurrentUser(diagnostics.GameRoot,diagnostics.SteamLibrary):
            new ReportRedactor(new[]{
                new KeyValuePair<string,string>(diagnostics.GameRoot,"<game folder>"),
                new KeyValuePair<string,string>(diagnostics.SteamLibrary,"<Steam library>"),
                new KeyValuePair<string,string>(src.AppData,"%LOCALAPPDATA%\\Watchkeeper"),
                new KeyValuePair<string,string>(src.Install,"%LOCALAPPDATA%\\Programs\\Watchkeeper"),
                new KeyValuePair<string,string>(src.Saved,"%LOCALAPPDATA%\\Voyage\\Saved")},null);
        return Build(draft,src,diagnostics,redactor,now);
    }

    internal static ReportPackage Build(ReportDraft draft,ReportSources src,ReportDiagnostics diagnostics,ReportRedactor redactor,DateTime now) {
        var p=new ReportPackage{Id=ReportId.New(now),created=now};
        p.Screenshots.AddRange(draft.Screenshots);
        p.FileName="Watchkeeper-Report-"+p.Id+".zip";
        string title=redactor.Clean(draft.Title),details=redactor.Clean(draft.Details);
        var summary=new StringBuilder();
        summary.Append("Watchkeeper report ").Append(p.Id).Append("\r\n");
        summary.Append("Type: ").Append(draft.Kind=="bug"?"Bug report":draft.Kind=="suggestion"?"Feature request":"Crash report").Append("\r\n");
        summary.Append("Diagnostics: ").Append(draft.Level.ToString().ToLowerInvariant()).Append("\r\n");
        if(draft.Crash!=null)summary.Append("Crash: ").Append(draft.Crash).Append("\r\n");
        summary.Append("\r\n");
        if(title.Length>0)summary.Append("Summary: ").Append(title).Append("\r\n\r\n");
        if(details.Length>0)summary.Append(details.Replace("\n","\r\n")).Append("\r\n\r\n");
        var files=new List<ReportFile>{
            new ReportFile{Name="report.txt",Text=summary.ToString()},
            new ReportFile{Name="diagnostics.txt",Text=redactor.Clean(diagnostics.Render())}
        };
        files.AddRange(diagnostics.Logs.Select(l=>new ReportFile{Name=l.Name,Text=redactor.Clean(l.Text)}));
        // Machine-readable index for triage. Lists every file with its hash.
        var index=new Dictionary<string,object>{
            {"schema",1},{"id",p.Id},{"created",now.ToString("yyyy-MM-ddTHH:mm:ssZ",CultureInfo.InvariantCulture)},
            {"kind",draft.Kind},{"level",draft.Level.ToString().ToLowerInvariant()},{"title",title},{"description",details},{"crash",draft.Crash},
            {"app",new Dictionary<string,object>{{"version",src.Version},{"official",src.Repository.Length>0},{"source",src.Source}}},
            {"files",files.Select(f=>new Dictionary<string,object>{{"name",f.Name},{"bytes",Encoding.UTF8.GetByteCount(f.Text)},
                {"sha256",Sha(Encoding.UTF8.GetBytes(f.Text))}}).ToList()}
        };
        if(p.Screenshots.Count>0)
            index["screenshots"]=p.Screenshots.Select((x,i)=>new Dictionary<string,object>{{"name",ShotName(i+1)},{"bytes",x.Jpeg.Length},
                {"sha256",x.Sha256},{"width",x.Width},{"height",x.Height}}).ToList();
        files.Insert(0,new ReportFile{Name="report.json",Text=new JavaScriptSerializer().Serialize(index)});
        p.Files.AddRange(files);
        p.TextBytes=files.Sum(f=>(long)Encoding.UTF8.GetByteCount(f.Text));
        p.Zip=Pack(files,null,now);
        if(p.Zip.Length>MaxZipBytes)throw new InvalidDataException("The report is too large. Choose standard diagnostics instead of extended.");
        return p;
    }
    static string Sha(byte[] b) {
        using(var sha=SHA256.Create())return BitConverter.ToString(sha.ComputeHash(b)).Replace("-","").ToLowerInvariant();
    }
    internal static string ShotName(int n){return "screenshot-"+n.ToString(CultureInfo.InvariantCulture)+".jpg";}
    static byte[] Pack(List<ReportFile> files,List<ReportScreenshot> shots,DateTime now) {
        using(var mem=new MemoryStream()) {
            using(var zip=new ZipArchive(mem,ZipArchiveMode.Create,true,Encoding.UTF8)) {
                foreach(var f in files) {
                    var entry=zip.CreateEntry(f.Name,CompressionLevel.Optimal);
                    entry.LastWriteTime=new DateTimeOffset(DateTime.SpecifyKind(now,DateTimeKind.Utc));
                    using(var s=entry.Open()) {
                        var bytes=new UTF8Encoding(false).GetBytes(f.Text);
                        s.Write(bytes,0,bytes.Length);
                    }
                }
                for(int i=0;shots!=null && i<shots.Count;i++) {
                    var entry=zip.CreateEntry("screenshots/"+ShotName(i+1),CompressionLevel.NoCompression);
                    entry.LastWriteTime=new DateTimeOffset(DateTime.SpecifyKind(now,DateTimeKind.Utc));
                    using(var s=entry.Open())s.Write(shots[i].Jpeg,0,shots[i].Jpeg.Length);
                }
            }
            return mem.ToArray();
        }
    }

    // What Save ZIP writes: the report exactly as previewed and sent, plus
    // every screenshot. Without screenshots it is the same bytes as Zip.
    internal byte[] ExportZip() {
        if(Screenshots.Count==0)return Zip;
        return Pack(Contents(),Screenshots,created);
    }

    // The preview is read back from the ZIP itself, not from the inputs.
    internal List<ReportFile> Contents() {
        var list=new List<ReportFile>();
        using(var zip=new ZipArchive(new MemoryStream(Zip,false),ZipArchiveMode.Read))
            foreach(var e in zip.Entries.Where(x=>!x.FullName.StartsWith("screenshots/",StringComparison.Ordinal)))
                using(var r=new StreamReader(e.Open(),new UTF8Encoding(false)))
                    list.Add(new ReportFile{Name=e.FullName,Text=r.ReadToEnd()});
        return list;
    }
    internal string PreviewJson() {
        var list=Contents().Select(f=>(object)new Dictionary<string,object>{{"name",f.Name},
            {"bytes",Encoding.UTF8.GetByteCount(f.Text)},{"text",f.Text}}).ToList();
        // The window shows each screenshot from the exact bytes that will be sent (by hash).
        var shots=Screenshots.Select((x,i)=>(object)new Dictionary<string,object>{{"name",ShotName(i+1)},{"bytes",x.Jpeg.Length},
            {"width",x.Width},{"height",x.Height},{"source",x.Source},{"sha256",x.Sha256}}).ToList();
        return new JavaScriptSerializer{MaxJsonLength=32*1024*1024}.Serialize(new Dictionary<string,object>{
            {"id",Id},{"file",FileName},{"bytes",Zip.Length},{"files",list},{"screenshots",shots}});
    }
}
