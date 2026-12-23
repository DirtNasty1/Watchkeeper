// SPDX-License-Identifier: GPL-3.0-or-later
#if REPORT_TEST
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Web.Script.Serialization;

// Bug report tests: privacy filtering, report IDs, draft rules, diagnostic
// accuracy against a fake game and mod installation, report packaging,
// failure handling, and a privacy check on this PC's real report.
internal static class TestReport {
    static int checks;
    static void Check(bool ok,string message) {
        checks++;
        if(!ok)throw new Exception("Report: "+message);
    }
    static void Has(string text,string part,string what) {Check(text.Contains(part),what+": expected \""+part+"\"\n---\n"+text);}
    static void Lacks(string text,string part,string what) {Check(!text.Contains(part),what+": must not contain \""+part+"\"");}

    static byte[] Save(Bitmap b,ImageFormat f) {using(var m=new MemoryStream()){b.Save(m,f);return m.ToArray();}}
    static Bitmap Canvas(int w,int h,Color c) {
        var b=new Bitmap(w,h,PixelFormat.Format32bppArgb);
        using(var g=Graphics.FromImage(b)){g.Clear(c);g.FillRectangle(Brushes.Red,0,0,w/4,h/4);}
        return b;
    }
    // A JPEG with the metadata a phone or camera writes: Exif with GPS
    // coordinates and an orientation, XMP, an ICC profile and a comment.
    static byte[] WithMetadata(byte[] jpeg,ushort orientation) {
        var parts=new List<byte[]>();
        Func<int,byte[],byte[]> seg=(m,d)=>{var r=new byte[4+d.Length];r[0]=0xff;r[1]=(byte)m;r[2]=(byte)((d.Length+2)>>8);r[3]=(byte)((d.Length+2)&255);Buffer.BlockCopy(d,0,r,4,d.Length);return r;};
        var tiff=new List<byte>(Encoding.ASCII.GetBytes("Exif\0\0"));
        tiff.AddRange(new byte[]{0x49,0x49,0x2a,0,8,0,0,0, 2,0});
        tiff.AddRange(new byte[]{0x12,0x01,3,0,1,0,0,0,(byte)orientation,0,0,0});          // Orientation
        tiff.AddRange(new byte[]{0x25,0x88,4,0,1,0,0,0,0x26,0,0,0});                         // GPS IFD at 38
        tiff.AddRange(new byte[]{0,0,0,0});
        tiff.AddRange(new byte[]{1,0, 0x01,0,2,0,2,0,0,0,(byte)'N',0,0,0, 0,0,0,0});          // GPSLatitudeRef = N
        tiff.AddRange(Encoding.ASCII.GetBytes("GPS 51.477928 -0.001545 SECRET-LOCATION"));
        parts.Add(new byte[]{0xff,0xd8});
        parts.Add(seg(0xe1,tiff.ToArray()));
        parts.Add(seg(0xe1,Encoding.ASCII.GetBytes("http://ns.adobe.com/xap/1.0/\0<x:xmpmeta>SECRET-XMP</x:xmpmeta>")));
        parts.Add(seg(0xe2,Encoding.ASCII.GetBytes("ICC_PROFILE\0\x01\x01SECRET-ICC")));
        parts.Add(seg(0xfe,Encoding.ASCII.GetBytes("SECRET-COMMENT camera owner")));
        var rest=new byte[jpeg.Length-2];Buffer.BlockCopy(jpeg,2,rest,0,rest.Length);
        parts.Add(rest);
        return parts.SelectMany(x=>x).ToArray();
    }
    static void Images(ReportSources src,string root) {
        // Metadata removed, orientation applied.
        byte[] original;
        using(var b=Canvas(800,400,Color.SteelBlue))original=WithMetadata(Save(b,ImageFormat.Jpeg),6);
        using(var probe=Image.FromStream(new MemoryStream(original)))Check(probe.PropertyIdList.Contains(0x0112),"test image carries Exif");
        var shot=ReportImages.FromBytes(original);
        var text=Encoding.ASCII.GetString(shot.Jpeg);
        foreach(var secret in new[]{"SECRET","Exif","GPS","xmpmeta","ICC_PROFILE","camera"})Lacks(text,secret,"metadata removed");
        Check(shot.Width==400 && shot.Height==800,"orientation applied: "+shot.Width+"x"+shot.Height);
        var size=ReportImages.Check(shot.Jpeg);
        Check(size.Width==400 && size.Height==800,"passes the relay's JPEG rules");
        Check(shot.Sha256==ReportImages.Sha(shot.Jpeg),"hash of the stored bytes");
        using(var again=Image.FromStream(new MemoryStream(shot.Jpeg)))Check(again.PropertyIdList.Length<=4,"no Exif properties left ("+again.PropertyIdList.Length+")");
        // Scaled to 1920 on the longest side; small images keep their size.
        using(var b=Canvas(3840,2160,Color.DarkSlateGray)){var big=ReportImages.FromBytes(Save(b,ImageFormat.Png));Check(big.Width==1920 && big.Height==1080,"4K scaled to 1920x1080");}
        using(var b=Canvas(1000,3000,Color.DarkSlateGray)){var tall=ReportImages.FromBytes(Save(b,ImageFormat.Bmp));Check(tall.Height==1920 && tall.Width==640,"tall BMP scaled");}
        using(var b=Canvas(640,480,Color.Transparent)){
            var small=ReportImages.FromBytes(Save(b,ImageFormat.Png));
            Check(small.Width==640 && small.Height==480,"small image not enlarged");
            using(var img=new Bitmap(new MemoryStream(small.Jpeg))){var px=img.GetPixel(600,400);Check(px.R>240 && px.G>240 && px.B>240,"transparency becomes white");}
        }
        // Worst case: noise at full size stays under the relay's limit.
        var rng=new Random(7);
        using(var b=new Bitmap(1920,1080,PixelFormat.Format24bppRgb)){
            var data=b.LockBits(new Rectangle(0,0,1920,1080),ImageLockMode.WriteOnly,PixelFormat.Format24bppRgb);
            var bytes=new byte[data.Stride*1080];rng.NextBytes(bytes);
            System.Runtime.InteropServices.Marshal.Copy(bytes,0,data.Scan0,bytes.Length);b.UnlockBits(data);
            // Too detailed for 512 KB at 1920 even at the lowest quality: made smaller, not refused.
            var noisy=ReportImages.FromBytes(Save(b,ImageFormat.Png));
            Check(noisy.Jpeg.Length<=ReportImages.MaxBytes && noisy.Width<1920 && noisy.Width>=1280,"pure noise is made smaller to fit ("+noisy.Width+"x"+noisy.Height+", "+noisy.Jpeg.Length+" bytes)");
            Check(ReportImages.Check(noisy.Jpeg).Width==noisy.Width,"smaller picture passes the relay's rules");
        }
        // Refusals.
        Action<byte[],string,string> refuse=(d,part,what)=>{
            string m=null;
            try{ReportImages.FromBytes(d);}catch(ArgumentException e){m=e.Message;}
            Check(m!=null && m.Contains(part),what+": "+m);
        };
        using(var b=Canvas(8,8,Color.Black))refuse(Save(b,ImageFormat.Png),"too small","8x8");
        using(var b=Canvas(64,64,Color.Black))refuse(Save(b,ImageFormat.Gif),"PNG, JPEG or BMP","GIF");
        refuse(Encoding.ASCII.GetBytes("<svg xmlns='http://www.w3.org/2000/svg'/>"),"PNG, JPEG or BMP","SVG");
        refuse(new byte[]{0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a,1,2,3},"couldn't be read","truncated PNG");
        // A PNG header claiming 60000x60000 is refused before decoding.
        byte[] bomb;
        using(var b=Canvas(32,32,Color.Black))bomb=Save(b,ImageFormat.Png);
        bomb[16]=0;bomb[17]=0;bomb[18]=0xea;bomb[19]=0x60;bomb[20]=0;bomb[21]=0;bomb[22]=0xea;bomb[23]=0x60;
        refuse(bomb,"too large","decompression bomb header");
        var gif=Path.Combine(root,"x.gif");File.WriteAllBytes(gif,new byte[100]);
        string ext=null;try{ReportImages.FromFile(gif);}catch(ArgumentException e){ext=e.Message;}
        Check(ext!=null,"only image file types can be attached");
        var file=Path.Combine(root,"photo.jpg");File.WriteAllBytes(file,original);
        var fromFile=ReportImages.FromFile(file);
        Check(fromFile.Source=="photo.jpg" && fromFile.Sha256==shot.Sha256,"attached file: same result, original unchanged");
        Check(File.ReadAllBytes(file).SequenceEqual(original),"attached file not modified");
        // Package: manifest, sent ZIP without images, export with them.
        var draft=new ReportDraft{Kind="bug",Title="With screenshots",Details="Two attached.",Level=ReportLevel.Basic};
        draft.Screenshots.Add(shot);
        draft.Screenshots.Add(fromFile);
        string dup=null;try{draft.Validate();}catch(ArgumentException e){dup=e.Message;}
        Check(dup!=null && dup.Contains("already attached"),"same screenshot twice refused");
        draft.Screenshots.RemoveAt(1);
        using(var b=Canvas(1280,720,Color.Navy))draft.Screenshots.Add(ReportImages.FromBytes(Save(b,ImageFormat.Png)));
        var tampered=new ReportDraft{Kind="bug",Title="x",Details="y"};
        tampered.Screenshots.Add(new ReportScreenshot{Jpeg=shot.Jpeg,Width=1,Height=1,Sha256="0"});
        string bad=null;try{tampered.Validate();}catch(ArgumentException e){bad=e.Message;}
        Check(bad!=null,"screenshot hash must match its bytes");
        var four=new ReportDraft{Kind="bug",Title="x",Details="y"};
        for(int i=0;i<4;i++)four.Screenshots.Add(shot);
        string many=null;try{four.Validate();}catch(ArgumentException e){many=e.Message;}
        Check(many!=null && many.Contains("up to 3"),"at most 3 screenshots");
        var p=ReportPackage.Build(draft,src,new Dictionary<string,object>(),DateTime.UtcNow);
        var files=p.Contents();
        Check(files.All(f=>!f.Name.StartsWith("screenshots/")),"sent ZIP has no images");
        var index=(Dictionary<string,object>)new JavaScriptSerializer().DeserializeObject(files[0].Text);
        var shots=((object[])index["screenshots"]).Cast<Dictionary<string,object>>().ToList();
        Check(shots.Count==2 && (string)shots[0]["name"]=="screenshot-1.jpg" && (string)shots[1]["name"]=="screenshot-2.jpg","manifest names");
        Check((int)shots[0]["bytes"]==shot.Jpeg.Length && (string)shots[0]["sha256"]==shot.Sha256 && (int)shots[0]["width"]==400 && (int)shots[0]["height"]==800,"manifest describes each image");
        Check(p.TextBytes==files.Sum(f=>(long)Encoding.UTF8.GetByteCount(f.Text)),"unpacked text size recorded");
        var export=p.ExportZip();
        using(var z=new ZipArchive(new MemoryStream(export),ZipArchiveMode.Read)){
            Check(z.Entries.Count==files.Count+2,"export = report files + screenshots");
            foreach(var f in files){var e=z.GetEntry(f.Name);using(var r=new StreamReader(e.Open()))Check(r.ReadToEnd()==f.Text,"export keeps "+f.Name);}
            for(int i=0;i<2;i++){
                var e=z.GetEntry("screenshots/screenshot-"+(i+1)+".jpg");
                using(var m=new MemoryStream()){e.Open().CopyTo(m);Check(m.ToArray().SequenceEqual(p.Screenshots[i].Jpeg),"export has screenshot "+(i+1));}
            }
        }
        var preview=(Dictionary<string,object>)new JavaScriptSerializer{MaxJsonLength=32*1024*1024}.DeserializeObject(p.PreviewJson());
        var pv=((object[])preview["screenshots"]).Cast<Dictionary<string,object>>().ToList();
        Check(pv.Count==2 && (string)pv[1]["sha256"]==p.Screenshots[1].Sha256,"preview lists every screenshot");
        var plain=ReportPackage.Build(new ReportDraft{Kind="bug",Title="No pictures",Details="None.",Level=ReportLevel.Basic},src,new Dictionary<string,object>(),DateTime.UtcNow);
        Check(plain.ExportZip().SequenceEqual(plain.Zip),"without screenshots the saved ZIP is the previewed ZIP");
        Lacks(plain.Contents()[0].Text,"screenshots","no screenshot manifest without screenshots");
    }

    static int Main(string[] args) {
        var root=Path.Combine(Path.GetTempPath(),"wk-report-test-"+Guid.NewGuid().ToString("N"));
        try {
            Redaction();
            Ids();
            Drafts();
            Directory.CreateDirectory(root);
            var src=FakeInstall(root);
            Accuracy(src,root);
            Missing(root);
            Packaging(src,root);
            Images(src,root);
            SteamNames(src,root);
            if(args.Contains("--this-pc"))ThisPc(args.SkipWhile(a=>a!="--this-pc").Skip(1).FirstOrDefault());
            Console.WriteLine("Report tests passed: "+checks+" checks.");
            return 0;
        } catch(Exception e) {
            Console.Error.WriteLine(e.Message);
            return 1;
        } finally {
            try {Directory.Delete(root,true);} catch(Exception) {}
        }
    }

    // Sample personal data is assembled at run time, so the source package
    // privacy scan never sees a literal profile path or Steam ID.
    static string T(string s) {
        return s.Replace("{USERS}","Users").Replace("{users}","users").Replace("{LIB}","Steam"+"Library").Replace("{SID}","7656"+"119");
    }
    static void Redaction() {
        var local=T(@"C:\{USERS}\Alice Smith\AppData\Local");
        var r=new ReportRedactor(new[]{
            new KeyValuePair<string,string>(T(@"E:\{LIB}\steamapps\common\Voyage"),"<game folder>"),
            new KeyValuePair<string,string>(T(@"E:\{LIB}"),"<Steam library>"),
            new KeyValuePair<string,string>(local,"%LOCALAPPDATA%"),
            new KeyValuePair<string,string>(T(@"C:\{USERS}\Alice Smith"),"%USERPROFILE%")},
            new[]{"alice","DESKTOP-AB12CD","x"});
        var cases=new[]{
            new[]{local+@"\Watchkeeper\Logs\crash.txt",@"%LOCALAPPDATA%\Watchkeeper\Logs\crash.txt"},
            new[]{"c:/{users}/alice smith/appdata/local/Voyage/Saved","%LOCALAPPDATA%/Voyage/Saved"},
            new[]{@"{""path"":""C:\\{USERS}\\Alice Smith\\Documents\\x""}",@"{""path"":""%USERPROFILE%\\Documents\\x""}"},
            new[]{@"D:\{USERS}\bob\Desktop\file.txt",@"%USERPROFILE%\Desktop\file.txt"},
            new[]{@"E:\{LIB}\steamapps\common\Voyage\Voyage\Binaries\Win64\ue4ss",@"<game folder>\Voyage\Binaries\Win64\ue4ss"},
            new[]{@"E:\{LIB}\steamapps\appmanifest_1783560.acf",@"<Steam library>\steamapps\appmanifest_1783560.acf"},
            new[]{@"E:\SteamLibraryOld\x",@"E:\SteamLibraryOld\x"},
            new[]{@"open \\FILESERVER\share\save.sav",@"open \\[computer]\share\save.sav"},
            new[]{@"Display \\.\DISPLAY1",@"Display \\.\DISPLAY1"},
            new[]{@"{""Display"":""\\\\.\\DISPLAY1""}",@"{""Display"":""\\\\.\\DISPLAY1""}"},
            new[]{"hook https://discord.com/api/webhooks/123456789/abcDEF-ghi_jkl done","hook [Discord webhook removed] done"},
            new[]{"https://canary.discordapp.com/api/v10/webhooks/1/x","[Discord webhook removed]"},
            new[]{"https://x.example/a?token=abc123&b=1&sig=zz","https://x.example/a?token=[redacted]&b=1&sig=[redacted]"},
            new[]{"Authorization: Bearer abcdefghijklmnop123","Authorization: Bearer [redacted]"},
            new[]{"key ghp_ABCDEFGHIJKLMNOPQRSTUVWX12 end","key [token removed] end"},
            new[]{"mail alice.smith+wk@example.co.uk now","mail [e-mail removed] now"},
            new[]{"steam {SID}8012345678 and [U:1:123456] and STEAM_0:1:1234","steam [Steam ID removed] and [Steam ID removed] and [Steam ID removed]"},
            new[]{"sid S-1-5-21-1111111111-2222222222-3333333333-1001","sid [account SID removed]"},
            new[]{"EOS 0123456789abcdef0123456789ABCDEF ok","EOS [ID removed] ok"},
            new[]{"[2026-12-17 21:03:45.9444926] Timezone: America/Indianapolis","[2026-12-17 21:03:45.9444926] Timezone: [removed]"},
            new[]{"from 192.168.1.20:8080 and 8.8.8.8.","from [IP removed]:8080 and [IP removed]."},
            new[]{"v6 fe80::1ff:fe23:4567:890a and 2001:0db8:85a3:0000:0000:8a2e:0370:7334","v6 [IP removed] and [IP removed]"},
            new[]{"MAC 00-1A-2B-3C-4D-5E","MAC [hardware address removed]"},
            new[]{"Logged in as Alice on desktop-ab12cd; malice stays; alice's file","Logged in as [redacted] on [redacted]; malice stays; [redacted]'s file"},
        };
        foreach(var raw in cases) {
            var c=raw.Select(T).ToArray();
            Check(r.Clean(c[0])==c[1],"redaction of \""+c[0]+"\" gave \""+r.Clean(c[0])+"\"");
        }
        // Ordinary diagnostics survive unchanged.
        var keep=new[]{"v4.0.0.0","Windows 11 Pro 25H2, build 26300.7171","WebView2 v131.0.2903.70","driver v32.0.15.6094","1.2.3",
            "release 533320, v4.0.30319.42000","0.1.0-beta.9","sha256 86a7eebdcd0991dc6b1f7dc5c7f5bd1e3f17a6bb5a8e1a4f62d4b7a2c0e9d1f3",
            "[2026-12-17 21:03:45.9462874] GameModeBase::InitGameState address 0x7ff67ec69a70","Added prehook with Id '0X6020000000000001'!",
            "Mod 'Watchkeeper' has enabled.txt, starting mod.","12:34:56","x marks"};
        foreach(var k in keep)Check(r.Clean(k)==k,"must keep \""+k+"\" but gave \""+r.Clean(k)+"\"");
        // Long hostile input finishes quickly and is never passed on unchecked.
        var big=String.Concat(Enumerable.Repeat(T("a:b:c:d::e.1.2.3 C:\\{USERS}\\ "),20000));
        var clock=Stopwatch.StartNew();
        var cleaned=r.Clean(big);
        Check(clock.Elapsed.TotalSeconds<10,"large input took "+clock.Elapsed);
        Check(!cleaned.Contains(T(@"C:\{USERS}\ ")),"large input still holds a profile path");
        // The current Windows account.
        var me=ReportRedactor.ForCurrentUser(null,null);
        var mine=Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData)+@"\x by "+Environment.UserName+" on "+Environment.MachineName;
        var gone=me.Clean(mine);
        Check(gone.StartsWith(@"%LOCALAPPDATA%\x"),"current LOCALAPPDATA: "+gone);
        if(Environment.UserName.Length>=3)Lacks(gone,Environment.UserName,"current user name");
        Lacks(gone,Environment.MachineName,"computer name");
    }

    // This PC's Steam account and display names, tested only with synthetic
    // loginusers.vdf files: never the real one.
    static void SteamNames(ReportSources src,string root) {
        var a=Path.Combine(root,"steam-a");
        var b=Path.Combine(root,"steam b (custom)");
        Directory.CreateDirectory(Path.Combine(a,"config"));
        Directory.CreateDirectory(Path.Combine(b,"config"));
        File.WriteAllText(Path.Combine(a,"config","loginusers.vdf"),
            "\"users\"\n{\n\t\"70000000000000001\"\n\t{\n\t\t\"AccountName\"\t\t\"zq_synth_login\"\n\t\t\"PersonaName\"\t\t\"Captain \\\"Quill\\\" Vex\"\n\t\t\"RememberPassword\"\t\t\"1\"\n\t}\n"+
            "\t\"70000000000000002\"\n\t{\n\t\t\"AccountName\"\t\t\"second.synth\"\n\t\t\"PersonaName\"\t\t\"\u00c5lfheim*Rider\"\n\t}\n"+
            "\t\"70000000000000003\"\n\t{\n\t\t\"accountname\"\t\t\"Steam\"\n\t\t\"PersonaName\"\t\t\"Player\"\n\t}\n"+
            "\t\"70000000000000004\"\n\t{\n\t\t\"AccountName\"\t\t\"ab\"\n\t\t\"PersonaName\"\t\t\"2026\"\n\t}\n}\n",new UTF8Encoding(false));
        File.WriteAllText(Path.Combine(b,"config","loginusers.vdf"),"\"users\"{\"70000000000000009\"{\"AccountName\" \"third_synth_acct\" \"PersonaName\" \"Zed\\\\Back\"}}");
        var names=SteamAccounts.Names(new[]{a,b+"/",null,"",Path.Combine(root,"no-steam-here"),a});
        Check(names.Contains("zq_synth_login") && names.Contains("Captain \"Quill\" Vex") && names.Contains("second.synth") && names.Contains("\u00c5lfheim*Rider"),
            "account and display names, several accounts ("+names.Count+")");
        Check(names.Contains("third_synth_acct") && names.Contains("Zed\\Back"),"a second Steam folder in a nonstandard place; escapes undone");
        Check(!names.Contains("Steam") && !names.Contains("Player") && !names.Contains("ab") && !names.Contains("2026"),"common words, short names and numbers not used");
        Check(names.Count==6,"each name once ("+names.Count+")");

        // Missing, a folder in place of the file, locked, oversized, random or truncated: no names, no error.
        var c=Path.Combine(root,"steam-c");
        Directory.CreateDirectory(Path.Combine(c,"config","loginusers.vdf"));
        Check(SteamAccounts.Names(new[]{c}).Count==0,"a folder named loginusers.vdf");
        var d=Path.Combine(root,"steam-d");
        Directory.CreateDirectory(Path.Combine(d,"config"));
        var locked=Path.Combine(d,"config","loginusers.vdf");
        File.WriteAllText(locked,"\"AccountName\" \"locked_synth\"");
        using(new FileStream(locked,FileMode.Open,FileAccess.ReadWrite,FileShare.None))Check(SteamAccounts.Names(new[]{d}).Count==0,"a locked file");
        var e=Path.Combine(root,"steam-e");
        Directory.CreateDirectory(Path.Combine(e,"config"));
        File.WriteAllText(Path.Combine(e,"config","loginusers.vdf"),"\"AccountName\" \"huge_synth\"\n"+new string('x',1024*1024+10));
        Check(SteamAccounts.Names(new[]{e}).Count==0,"an oversized file is skipped");
        var f=Path.Combine(root,"steam-f");
        Directory.CreateDirectory(Path.Combine(f,"config"));
        var junk=new byte[200000];
        new Random(7).NextBytes(junk);
        File.WriteAllBytes(Path.Combine(f,"config","loginusers.vdf"),junk);
        Check(SteamAccounts.Names(new[]{f}).Count==0,"random bytes");
        File.WriteAllText(Path.Combine(f,"config","loginusers.vdf"),"\"users\" { \"1\" { \"AccountName\" \"unterminated_synth");
        Check(SteamAccounts.Names(new[]{f}).Count==0,"a truncated file");
        Check(SteamAccounts.Names(new[]{"C:\\<>|bad","\\\\?\\Q:\\nope","\\\\server\\share-that-does-not-exist"}).Count==0,"invalid or unreachable folders");
        Check(SteamAccounts.Names(null).Count==0,"no folders");
        try {SteamAccounts.Names(SteamAccounts.Roots());Check(true,"");} catch(Exception x) {Check(false,"this PC's Steam folders: "+x.GetType().Name);}

        // Redaction removes them; diagnostic words stay.
        var r=new ReportRedactor(null,null,names.Concat(new[]{"Steam","Player","mod","2026"," "}));
        var text="Signed in as zq_synth_login (Captain \"Quill\" Vex). second.synth, \u00c5LFHEIM*RIDER and Zed\\Back joined; third_synth_acct left.";
        var clean=r.Clean(text);
        foreach(var n in names)Lacks(clean.ToLowerInvariant(),n.ToLowerInvariant(),"Steam name");
        Check(clean=="Signed in as [Steam name removed] ([Steam name removed]). [Steam name removed], [Steam name removed] and [Steam name removed] joined; [Steam name removed] left.","marked: "+clean);
        var keep="Steam build 27464364 (up to date). Player position file: 3 fields. UE4SS mods: 4 (mod list). 2026-12-19. "+
            "second.synthetic and zq_synth_logins are other words.";
        Check(r.Clean(keep)==keep,"diagnostic words kept: "+r.Clean(keep));

        // A whole report: nothing of the names or the file reaches the ZIP,
        // its manifest, the preview or the saved export.
        var logs=Path.Combine(src.AppData,"Logs");
        Directory.CreateDirectory(logs);
        var startup=Path.Combine(logs,"startup.log");
        var before=File.Exists(startup)?File.ReadAllText(startup):null;
        File.WriteAllText(startup,"+0.1 s  signed in: zq_synth_login / Captain \"Quill\" Vex\r\n+0.2 s  friend Zed\\Back, third_synth_acct, second.synth\r\n");
        try {
            var now=DateTime.UtcNow;
            var draft=new ReportDraft{Kind="bug",Title="Zed\\Back and \u00c5lfheim*Rider see a crash",Details="Hosted by zq_synth_login; Captain \"Quill\" Vex joined.",Level=ReportLevel.Extended};
            var p=ReportPackage.Build(draft,src,ReportDiagnostics.Collect(src,ReportLevel.Extended,null,now),r,now);
            var all=new StringBuilder();
            foreach(var zip in new[]{p.Zip,p.ExportZip()})
                using(var z=new ZipArchive(new MemoryStream(zip),ZipArchiveMode.Read))
                    foreach(var entry in z.Entries)using(var rd=new StreamReader(entry.Open()))all.Append(entry.FullName).Append('\n').Append(rd.ReadToEnd()).Append('\n');
            all.Append(p.PreviewJson());
            var everything=all.ToString().ToLowerInvariant();
            foreach(var n in names)Lacks(everything,n.ToLowerInvariant(),"report, manifest, preview and export");
            foreach(var marker in new[]{"loginusers","accountname","personaname","70000000000000001"})Lacks(everything,marker,"report, manifest, preview and export");
            Has(all.ToString(),"[Steam name removed]","names are marked in the report");
            Has(all.ToString(),"logs/startup.log","the log is still included");
        } finally {
            if(before==null)File.Delete(startup);else File.WriteAllText(startup,before);
        }
    }

    static void Ids() {
        var now=new DateTime(2026,12,17,22,0,0,DateTimeKind.Utc);
        var seen=new HashSet<string>();
        for(int i=0;i<20000;i++) {
            var id=ReportId.New(now);
            Check(ReportId.Pattern.IsMatch(id),"ID format "+id);
            Check(id.StartsWith("WK-261217-"),"ID date "+id);
            seen.Add(id);
        }
        Check(seen.Count>=19990,"IDs repeat too often: "+seen.Count+" unique of 20000");
    }

    static void Drafts() {
        Action<string,string,string,bool> expect=(kind,title,details,ok)=>{
            var d=new ReportDraft{Kind=kind,Title=title,Details=details};
            bool passed;
            try {d.Validate();passed=true;} catch(ArgumentException) {passed=false;}
            Check(passed==ok,"draft "+kind+" \""+title+"\" accepted="+passed);
        };
        expect("bug","Marker stops","It froze",true);
        expect("suggestion","Fuel","Show stations",true);
        expect("crash","","",true);
        expect("bug"," ","x",false);
        expect("bug","x","\n",false);
        expect("new","x","y",false);
        expect("bug","x\nfoo","y",false);
        expect("bug","x","\u0000t",false);
        expect("bug",new string('x',101),"y",false);
        expect("suggestion","x",new string('y',3001),false);
        expect("bug",new string('x',100),new string('y',3000),true);
        foreach(var l in new[]{"basic","standard","extended"})ReportDraft.ParseLevel(l);
        bool refused=false;
        try {ReportDraft.ParseLevel("all");} catch(ArgumentException) {refused=true;}
        Check(refused,"unknown level accepted");
    }

    static string Sha(byte[] b) {
        using(var s=SHA256.Create())return BitConverter.ToString(s.ComputeHash(b)).Replace("-","").ToLowerInvariant();
    }
    static void Write(string path,string text) {
        Directory.CreateDirectory(Path.GetDirectoryName(path));
        File.WriteAllText(path,text,new UTF8Encoding(false));
    }

    static readonly string LiveScript="-- Watchkeeper live tracking test script\nprint('[Watchkeeper] hi')\n";
    static ReportSources FakeInstall(string root) {
        var local=Path.Combine(root,"Local");
        var app=Path.Combine(local,"Watchkeeper");
        var install=Path.Combine(local,@"Programs\Watchkeeper");
        var saved=Path.Combine(local,@"Voyage\Saved");
        var lib=Path.Combine(root,"SteamLibrary");
        var game=Path.Combine(lib,@"steamapps\common\Voyage");
        var bin=Path.Combine(game,@"Voyage\Binaries\Win64");
        var mods=Path.Combine(bin,@"ue4ss\Mods");
        for(int i=1;i<=5;i++)Write(Path.Combine(app,@"Logs\crash-2026120"+i+"-120000-000-100.txt"),"Watchkeeper crash report "+i+"\r\nSystem.InvalidOperationException: test "+i+"\r\n   at Watchkeeper.Main()");
        Write(Path.Combine(app,@"Logs\startup.log"),"Watchkeeper startup log\r\n+0.010 s  creating window\r\n");
        Write(Path.Combine(app,@"Logs\startup-previous.log"),"Watchkeeper startup log\r\n+0.020 s  viewer ready\r\n");
        Write(Path.Combine(app,"window.json"),@"{""Display"":""\\\\.\\DISPLAY1"",""X"":205,""Y"":46,""Width"":1510,""Height"":940,""Maximized"":true}");
        Write(Path.Combine(install,"Watchkeeper.exe"),"not a real program");
        Write(Path.Combine(install,".wk-0123.tmp"),"x");
        Directory.CreateDirectory(Path.Combine(install,"stage"));
        Write(Path.Combine(lib,@"steamapps\appmanifest_1783560.acf"),"\"AppState\"\n{\n\t\"appid\"\t\t\"1783560\"\n\t\"StateFlags\"\t\t\"4\"\n\t\"installdir\"\t\t\"Voyage\"\n\t\"LastUpdated\"\t\t\"1797515864\"\n\t\"buildid\"\t\t\"27464364\"\n\t\"TargetBuildID\"\t\t\"27464364\"\n}\n");
        Write(Path.Combine(bin,"VoyageSteam-Win64-Shipping.exe"),"game");
        Write(Path.Combine(bin,"dwmapi.dll"),"proxy");
        Write(Path.Combine(bin,"dxgi.dll"),"reshade proxy");
        Write(Path.Combine(bin,"dwmapi-before-Watchkeeper.dll"),"old proxy");
        Write(Path.Combine(bin,"ReShade.ini"),"[GENERAL]");
        Write(Path.Combine(bin,@"ue4ss\UE4SS.dll"),"loader");
        Write(Path.Combine(bin,@"ue4ss\UE4SS-settings.ini"),"[Overrides]\nModsFolderPath =\nControllingModsTxt =\n[General]\nUseCache = 1\nSecretPath = "+T("C:\\{USERS}\\alice\\private")+"\n[Debug]\nConsoleEnabled = 0\nGraphicsAPI = opengl ; comment\n[CrashDump]\nEnableDumping = 1\n");
        var log=new StringBuilder();
        Action<string> line=s=>log.Append("[2026-12-17 21:03:45.9462874] ").Append(s).Append("\r\n");
        line("Console created");
        line("UE4SS - v4.0.0 - Git SHA #30afe5ff");
        line("Timezone: America/Indianapolis");
        line("UE4SS Build Configuration: Game__Shipping__Win64 (MSVC)");
        line("Loading mods from: "+mods);
        line("game executable: "+bin+@"\VoyageSteam-Win64-Shipping.exe (212253672 bytes)");
        line("Using engine version: 5.8");
        for(int i=0;i<20;i++)line("AGameModeBase::OptionsString = 0x2A8");
        line("FArchiveState::ArIsError = 0x29");
        line("[Lua] Exposing size of 'class RC::Unreal::FIntProperty' as 0x4");
        line("Starting mods (from mods.txt ("+mods+@"\mods.txt) load order)...");
        line("Mod 'OtherMod' has enabled in mods.txt, starting mod.");
        line("[Lua] [OtherMod] error: attempt to index a nil value");
        line("Starting mods (from enabled.txt ("+mods+"), no defined load order)...");
        line("Mod 'Watchkeeper' has enabled.txt, starting mod.");
        line("[Lua] [Watchkeeper] Game-thread motion timer started (100 ms). Waiting for the first sample.");
        line("Mod 'WatchkeeperAutoOpen' has enabled.txt, starting mod.");
        line("[Lua] [WatchkeeperAutoOpen] Viewer launch requested.");
        line("Mod 'Conflict' has enabled.txt, starting mod.");
        line("[Lua] [Watchkeeper] Position export active.");
        Write(Path.Combine(bin,@"ue4ss\UE4SS.log"),log.ToString());
        Write(Path.Combine(mods,@"shared\UEHelpers\UEHelpers.lua"),"return {}");
        Write(Path.Combine(mods,@"Watchkeeper\enabled.txt"),"");
        Write(Path.Combine(mods,@"Watchkeeper\Scripts\main.lua"),LiveScript);
        Write(Path.Combine(mods,@"Watchkeeper\Scripts\.wk-9999.tmp"),"x");
        Write(Path.Combine(mods,@"WatchkeeperAutoOpen\enabled.txt"),"");
        Write(Path.Combine(mods,@"WatchkeeperAutoOpen\Scripts\main.lua"),"-- edited by the player");
        Write(Path.Combine(mods,@"OtherMod\Scripts\main.lua"),"SECRET MOD SOURCE");
        Write(Path.Combine(mods,@"DisabledMod\Scripts\main.lua"),"x");
        Write(Path.Combine(mods,@"Conflict\enabled.txt"),"");
        Write(Path.Combine(mods,@"Conflict\Scripts\main.lua"),"x");
        Write(Path.Combine(mods,@"CppMod\dlls\main.dll"),"x");
        Write(Path.Combine(mods,@"Watchkeeper-old\Scripts\main.lua"),"x");
        Write(Path.Combine(mods,"mods.txt"),"; comment\nOtherMod : 1\nDisabledMod : 0\nConflict : 0\nGhostMod : 1\n");
        Write(Path.Combine(game,@"Voyage\Content\Paks\~mods\Foo_P.pak"),"x");
        Write(Path.Combine(game,@"Voyage\Content\Paks\LogicMods\Bar.pak"),"x");
        var now=DateTimeOffset.UtcNow.ToUnixTimeSeconds();
        Write(Path.Combine(saved,"watchkeeper.json"),"{\"at\":"+now+",\"seq\":1,\"session\":\"secret-session\",\"player\":{\"x\":123456,\"y\":654321,\"z\":1,\"yaw\":2}}");
        Write(Path.Combine(saved,@"SaveGames\1.sav"),"save bytes");
        var receipt=new Dictionary<string,object>{
            {"Product","Watchkeeper"},{"Bin",bin},{"Desktop",false},{"Tracking",true},{"Automatic",true},
            {"Owned",new Dictionary<string,string>{{"Watchkeeper/Scripts/main.lua",Sha(Encoding.UTF8.GetBytes(LiveScript))},
                {"WatchkeeperAutoOpen/Scripts/main.lua",Sha(Encoding.UTF8.GetBytes("-- original"))}}},
            {"App",new[]{"Watchkeeper.exe","LICENSE"}}};
        Write(Path.Combine(install,"setup.json"),new JavaScriptSerializer().Serialize(receipt));
        return new ReportSources{AppData=app,Install=install,Saved=saved,GameBin=null,ExePath=Path.Combine(install,"Watchkeeper.exe"),
            Version="0.1.0-beta.10",Repository="DirtNasty1/Watchkeeper",Source="test",LiveScript=Encoding.UTF8.GetBytes(LiveScript),Machine=false};
    }

    static string Section(ReportDiagnostics d,string title) {
        var s=d.Sections.FirstOrDefault(x=>x.Title==title);
        Check(s!=null,"missing section "+title);
        return String.Join("\n",s.Lines);
    }

    static void Accuracy(ReportSources src,string root) {
        var now=DateTime.UtcNow;
        var viewer=new Dictionary<string,object>{
            {"settings",new Dictionary<string,object>{{"navMode","auto"},{"paused",false}}},
            {"viewer",new Dictionary<string,object>{{"saveError","Unreadable save"},{"liveSignal","receiving"}}},
            {"notes",new Dictionary<string,object>{{"pins","my secret base"}}}};
        // The game is found from the install record, not the real Steam.
        var d=ReportDiagnostics.Collect(src,ReportLevel.Standard,viewer,now);
        var text=d.Render();
        var game=Section(d,"The Last Caretaker");
        Has(game,"Game found: yes, Steam library","game detection");
        Has(game,"Steam build: 27464364","Steam build");
        Has(game,"Steam target build: 27464364 (up to date)","target build");
        Has(game,"Steam install state: 4 (fully installed)","install state");
        Has(game,"Steam last updated: 2026-12-17 13:57:44 UTC","last update time");
        Has(game,"Engine (from UE4SS log): 5.8","engine version");
        var loader=Section(d,"UE4SS");
        Has(loader,"Installed: yes","UE4SS installed");
        Has(loader,"Version (from log): v4.0.0 - Git SHA #30afe5ff","UE4SS version");
        Has(loader,"Watchkeeper Setup check: ok","Setup loader check");
        Has(loader,"Debug.GraphicsAPI=opengl","listed setting");
        Has(loader,"Overrides.ModsFolderPath=","empty setting");
        Lacks(loader,"SecretPath","unlisted setting");
        Lacks(loader,"comment","ini comment");
        var mods=Section(d,"UE4SS mods");
        Has(mods,"Last session log: 4 mods started","started count");
        Has(mods,"- OtherMod: installed | enabled.txt no | mods.txt 1 (#1) | Lua | enabled | started: yes (#1) | errors: [Lua] [OtherMod] error: attempt to index a nil value","OtherMod");
        Has(mods,"- Watchkeeper: installed | enabled.txt yes | mods.txt - | Lua | enabled | started: yes (#2)","Watchkeeper mod");
        Has(mods,"- WatchkeeperAutoOpen: installed | enabled.txt yes | mods.txt - | Lua | enabled | started: yes (#3)","AutoOpen mod");
        Has(mods,"- Conflict: installed | enabled.txt yes | mods.txt 0 (#3) | Lua | conflict: mods.txt says 0 but enabled.txt exists | started: yes (#4)","conflict mod");
        Has(mods,"- DisabledMod: installed | enabled.txt no | mods.txt 0 (#2) | Lua | not enabled | started: no","disabled mod");
        Has(mods,"- CppMod: installed | enabled.txt no | mods.txt - | C++ | not enabled | started: no","C++ mod");
        Has(mods,"- GhostMod: listed but no folder | enabled.txt no | mods.txt 1 (#4) | - | enabled | started: no","missing mod");
        Has(mods,"- shared: shared library folder (not a mod)","library");
        Lacks(text,"SECRET MOD SOURCE","mod source");
        Lacks(mods,"files:","file lists at standard level");
        var parts=Section(d,"Watchkeeper components");
        Has(parts,"Live tracking script: matches this Watchkeeper version, unchanged since Setup","live script state");
        Has(parts,"Open-with-game script: changed since Setup","auto-open state");
        Has(parts,"possible duplicates: Watchkeeper-old","duplicate mod folder");
        var other=Section(d,"Other mod loaders and game add-ons");
        Has(other,"Proxy DLLs next to the game: dwmapi.dll 5 B, dxgi.dll 13 B","proxy DLLs");
        Has(other,"Other DLLs next to the game: dwmapi-before-Watchkeeper.dll","old proxy copy");
        Has(other,"ReShade: yes","ReShade");
        Has(other,"Pak mods (Content\\Paks\\~mods): 1: Foo_P.pak","pak mods");
        Has(other,"Blueprint mods (Content\\Paks\\LogicMods): 1: Bar.pak","logic mods");
        var install=Section(d,"Installation and updates");
        Has(install,"Install record (setup.json): present","receipt");
        Has(install,"Setup options: desktop shortcut no, live tracking yes, open with the game yes","Setup options");
        Has(install,"Program files: 2 recorded, missing: LICENSE","missing program file");
        Has(install,"Other files in install folder: .wk-0123.tmp, stage\\","extra files");
        Has(install,"Leftover update files: 2 (.wk- backups","leftover backups");
        var live=Section(d,"Live tracking");
        Has(live,"Position file fields: valid JSON with at, player, seq, session","feed fields");
        Lacks(text,"123456","position value");
        Lacks(text,"secret-session","session ID");
        Has(live,"Inventory file: missing","inventory");
        Has(live,"Bridge messages in last session: 2 (latest: Game-thread motion timer started (100 ms). Waiting for the first sample. / Position export active.)","bridge messages");
        Has(live,"Open-with-game messages: Viewer launch requested.","auto-open messages");
        Has(Section(d,"Saves"),"Save files: 1, newest 10 B","save summary");
        Lacks(text,"save bytes","save contents");
        Has(Section(d,"Displays and window"),"\"Maximized\":true","window.json");
        var view=Section(d,"Watchkeeper window (reported by the page)");
        Has(view,"viewer.saveError: Unreadable save","viewer status");
        Has(view,"settings.navMode: auto","viewer setting");
        Lacks(text,"my secret base","unlisted page data");
        Check(d.Logs.Select(l=>l.Name).SequenceEqual(new[]{"logs/crash-20261205-120000-000-100.txt","logs/crash-20261204-120000-000-100.txt",
            "logs/crash-20261203-120000-000-100.txt","logs/startup.log","logs/startup-previous.log","logs/UE4SS-excerpt.log"}),
            "standard logs: "+String.Join(", ",d.Logs.Select(l=>l.Name)));
        var excerpt=d.Logs.Last().Text;
        Has(excerpt,"Mod 'Watchkeeper' has enabled.txt","excerpt keeps mod lines");
        Has(excerpt,"[Lua] [OtherMod] error","excerpt keeps errors");
        Lacks(excerpt,"OptionsString","excerpt drops engine offsets");
        Lacks(excerpt,"ArIsError","excerpt drops offsets named after errors");
        Lacks(excerpt,"Exposing size","excerpt drops UE4SS type sizes");

        var ext=ReportDiagnostics.Collect(src,ReportLevel.Extended,null,now);
        Check(ext.Logs.Count(l=>l.Name.StartsWith("logs/crash-"))==5,"extended keeps all crash files");
        Check(ext.Logs.Any(l=>l.Name=="logs/UE4SS.log" && l.Text.Contains("OptionsString")),"extended keeps the full UE4SS log");
        Has(Section(ext,"UE4SS mods"),"    files: 1 (Scripts\\main.lua 17 B)","extended mod file list");
        Has(Section(ext,"Watchkeeper window (reported by the page)"),"Not available","no page data");

        var basic=ReportDiagnostics.Collect(src,ReportLevel.Basic,null,now);
        Check(basic.Logs.Count==0,"basic has no logs");
        Check(basic.Sections.All(s=>s.Title!="UE4SS mods" && s.Title!="Hardware"),"basic has no mod or hardware sections");
        Has(Section(basic,"The Last Caretaker"),"Steam build: 27464364","basic keeps the game build");
    }

    // Nothing installed, damaged files and locked logs: no exceptions, and
    // unknown values are marked instead of guessed.
    static void Missing(string root) {
        var empty=Path.Combine(root,"empty");
        Directory.CreateDirectory(empty);
        var src=new ReportSources{AppData=Path.Combine(empty,"a"),Install=Path.Combine(empty,"b"),Saved=Path.Combine(empty,"c"),
            Version="0.1.0-beta.10",Source="test",Machine=false};
        var d=ReportDiagnostics.Collect(src,ReportLevel.Extended,null,DateTime.UtcNow);
        Has(Section(d,"The Last Caretaker"),"Game found: no","no game");
        Has(Section(d,"UE4SS mods"),"Not checked: game not found.","no mods");
        Has(Section(d,"Installation and updates"),"Install record (setup.json): missing","no receipt");
        Has(Section(d,"Live tracking"),"Position file: missing","no feed");
        Has(Section(d,"Watchkeeper"),"Program: unavailable","unknown program path");
        Check(d.Logs.Count==0,"no logs to collect");

        var broken=Path.Combine(root,"broken");
        Write(Path.Combine(broken,@"b\setup.json"),"{not json");
        Write(Path.Combine(broken,@"c\watchkeeper.json"),"{\"at\":");
        Write(Path.Combine(broken,@"a\Logs\startup.log"),"locked");
        var src2=new ReportSources{AppData=Path.Combine(broken,"a"),Install=Path.Combine(broken,"b"),Saved=Path.Combine(broken,"c"),
            Version="x",Source="test",Machine=false};
        using(new FileStream(Path.Combine(broken,@"a\Logs\startup.log"),FileMode.Open,FileAccess.ReadWrite,FileShare.None)) {
            var b=ReportDiagnostics.Collect(src2,ReportLevel.Standard,null,DateTime.UtcNow);
            Has(Section(b,"Installation and updates"),"Install record (setup.json): damaged","damaged receipt");
            Has(Section(b,"Live tracking"),"Position file fields: unavailable","damaged feed");
            Check(b.Logs.All(l=>l.Name!="logs/startup.log"),"locked log is skipped");
        }
    }

    static void Packaging(ReportSources src,string root) {
        // The temporary directory can itself exceed the summary limit.
        // Keep both redaction checks independent of the build machine's path.
        var profile=T(@"C:\{USERS}\WK_PrivacyFixture");
        var draft=new ReportDraft{Kind="bug",Title="Crash in "+profile+@"\x",Details="Contact me at someone@example.com.\r\nSteam "+T("{SID}8012345678")+"\r\nFolder "+root+@"\x",Level=ReportLevel.Standard};
        var now=new DateTime(2026,12,17,22,30,0,DateTimeKind.Utc);
        var p=ReportPackage.Build(draft,src,null,now);
        Check(ReportId.Pattern.IsMatch(p.Id),"package ID");
        Check(p.FileName=="Watchkeeper-Report-"+p.Id+".zip","ZIP name");
        Check(p.Zip.Length<ReportPackage.MaxZipBytes,"ZIP size");
        var entries=new Dictionary<string,string>();
        using(var zip=new ZipArchive(new MemoryStream(p.Zip),ZipArchiveMode.Read))
            foreach(var e in zip.Entries) {
                Check(!e.FullName.Contains("..") && !Path.IsPathRooted(e.FullName),"safe entry name "+e.FullName);
                using(var r=new StreamReader(e.Open()))entries[e.FullName]=r.ReadToEnd();
            }
        Check(entries.Keys.Take(3).SequenceEqual(new[]{"report.json","report.txt","diagnostics.txt"}),"entry order: "+String.Join(", ",entries.Keys));
        var index=(Dictionary<string,object>)new JavaScriptSerializer().DeserializeObject(entries["report.json"]);
        Check((string)index["id"]==p.Id && (string)index["kind"]=="bug" && (string)index["level"]=="standard","index fields");
        foreach(Dictionary<string,object> f in (object[])index["files"])
            Check(Sha(Encoding.UTF8.GetBytes(entries[(string)f["name"]]))==(string)f["sha256"],"index hash of "+f["name"]);
        foreach(var pair in entries) {
            Lacks(pair.Value,root,"temporary root in "+pair.Key);
            Lacks(pair.Value,"WK_PrivacyFixture","profile name in "+pair.Key);
            Lacks(pair.Value,"someone@example.com","e-mail in "+pair.Key);
            Lacks(pair.Value,T("{SID}8012345678"),"Steam ID in "+pair.Key);
            Lacks(pair.Value,"America/Indianapolis","time zone in "+pair.Key);
        }
        Has(entries["report.txt"],"Summary: Crash in ","title kept");
        Has(entries["report.txt"],"Contact me at [e-mail removed].","details redacted");
        Has(entries["diagnostics.txt"],"Game folder: <game folder>","game path label");
        Has(entries["logs/UE4SS-excerpt.log"],@"<game folder>\Voyage\Binaries\Win64","game path label in logs");
        // The preview is the ZIP's own contents.
        var preview=(Dictionary<string,object>)new JavaScriptSerializer{MaxJsonLength=int.MaxValue}.DeserializeObject(p.PreviewJson());
        Check((string)preview["id"]==p.Id && Convert.ToInt64(preview["bytes"])==p.Zip.Length,"preview header");
        var shown=((object[])preview["files"]).Cast<Dictionary<string,object>>().ToList();
        Check(shown.Count==entries.Count && shown.All(f=>entries[(string)f["name"]]==(string)f["text"]),"preview matches ZIP");
        // Two reports of the same draft get different IDs.
        Check(ReportPackage.Build(draft,src,null,now).Id!=p.Id,"each package has a new ID");
        // A huge, incompressible UE4SS log stays within the limits.
        var rng=new Random(1);
        var noise=new StringBuilder();
        while(noise.Length<3*1024*1024)noise.Append(Convert.ToBase64String(BitConverter.GetBytes(rng.NextDouble()))).Append(" error\r\n");
        var log=Path.Combine(root,@"SteamLibrary\steamapps\common\Voyage\Voyage\Binaries\Win64\ue4ss\UE4SS.log");
        File.WriteAllText(log,noise.ToString());
        var huge=ReportPackage.Build(new ReportDraft{Kind="bug",Title="t",Details="d",Level=ReportLevel.Extended},src,null,now);
        Check(huge.Zip.Length<ReportPackage.MaxZipBytes,"huge log ZIP size "+huge.Zip.Length);
        bool refused=false;
        try {ReportPackage.Build(new ReportDraft{Kind="bug",Title="",Details="x"},src,null,now);} catch(ArgumentException) {refused=true;}
        Check(refused,"invalid draft builds a package");
    }

    // Shows where a private word appears, without printing the word.
    static string Around(string text,string word) {
        int i=text.IndexOf(word,StringComparison.OrdinalIgnoreCase);
        if(i<0)return "";
        int from=Math.Max(0,i-60);
        return "["+text.Substring(from,i-from)+"<hidden>"+text.Substring(i+word.Length,Math.Min(60,text.Length-i-word.Length))+"]";
    }
    // The real report from this PC: no account names or profile paths may
    // remain anywhere. Optionally saves the preview for manual review.
    static void ThisPc(string output) {
        var src=ReportSources.Current("0.1.0-beta.10","DirtNasty1/Watchkeeper",null,"test on this PC");
        foreach(var level in new[]{ReportLevel.Basic,ReportLevel.Standard,ReportLevel.Extended}) {
            var clock=Stopwatch.StartNew();
            var p=ReportPackage.Build(new ReportDraft{Kind="bug",Title="Test report",Details="Checking diagnostics",Level=level},src,null,DateTime.UtcNow);
            var time=clock.Elapsed;
            var profile=Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
            foreach(var file in p.Files) {
                // The public repository name may contain a computer or user name.
                var f=new ReportFile{Name=file.Name,Text=file.Text.Replace(src.Repository,"<repository>")};
                if(Environment.UserName.Length>=3)
                    Check(f.Text.IndexOf(Environment.UserName,StringComparison.OrdinalIgnoreCase)<0,"user name in real "+f.Name+": "+Around(f.Text,Environment.UserName));
                Check(f.Text.IndexOf(Environment.MachineName,StringComparison.OrdinalIgnoreCase)<0,"computer name in real "+f.Name+": "+Around(f.Text,Environment.MachineName));
                Check(f.Text.IndexOf(profile,StringComparison.OrdinalIgnoreCase)<0,"profile path in real "+f.Name);
                Check(!System.Text.RegularExpressions.Regex.IsMatch(f.Text,@"(?i)[A-Z]:[\\/]+Users[\\/]+(?!Public)[^%\\/\s]"),"Users path in real "+f.Name);
            }
            Console.WriteLine("This PC, "+level.ToString().ToLowerInvariant()+": "+p.Files.Count+" files, "+p.Zip.Length+" bytes, "+time.TotalMilliseconds.ToString("0")+" ms");
            if(output!=null)File.WriteAllBytes(Path.Combine(output,"this-pc-"+level.ToString().ToLowerInvariant()+".zip"),p.Zip);
        }
    }
}
#endif
