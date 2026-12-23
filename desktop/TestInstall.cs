// SPDX-License-Identifier: GPL-3.0-or-later
// Run offline. Build a synthetic GitHub response for the actual Windows ZIP.
#if UPDATE_SWAP_TEST
using System;
using System.IO;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Threading;
using System.Web.Script.Serialization;

internal static class TestInstall {
    static void Check(bool ok,string label) {
        if(!ok)throw new Exception(label);
    }
    static void Copy(byte[] bytes, UpdateInstall.Asset asset, bool valid) {
        using(var input=new MemoryStream(bytes,false))
        using(var output=new MemoryStream()){
            try {
                UpdateInstall.CopyVerified(input,output,asset,CancellationToken.None).GetAwaiter().GetResult();
            }catch(InvalidDataException){if(!valid)return;throw;}
            Check(valid && output.Length==bytes.Length,"Invalid download accepted.");
        }
    }
    static int Main(string[] args) {
        string version=args[1], previous="0.0.0-0";
        var data=File.ReadAllBytes(args[0]);
        // Shared loader installation belongs to Setup, never to a routine update.
        using(var archive=new ZipArchive(new MemoryStream(data,false),ZipArchiveMode.Read))
            foreach(var entry in archive.Entries) {
                string name=entry.FullName.Replace('\\','/').ToLowerInvariant();
                Check(!name.EndsWith(".zip") && !name.EndsWith("dwmapi.dll") &&
                    !name.EndsWith("ue4ss.dll") && !("/"+name).Contains("/ue4ss/"),
                    "Unexpected game loader in updater package: "+entry.FullName);
            }
        string hash;
        using(var sha=SHA256.Create())hash=BitConverter.ToString(sha.ComputeHash(data)).Replace("-","").ToLowerInvariant();
        var candidate=new {
            id=4294967297L, name="Watchkeeper-Windows-"+version+".zip", size=data.Length, state="uploaded",
            digest="sha256:"+hash, browser_download_url="https://untrusted.invalid/file"
        };
        var json=new JavaScriptSerializer();
        var good=json.Serialize(new[]{new {tag_name="v"+version,draft=false,prerelease=true,assets=new[]{candidate}}});
        var asset=UpdateInstall.Find(good,version,previous);
        Check(asset!=null && asset.Hash==hash && asset.id==candidate.id && asset.size==data.Length,"Wrong GitHub asset.");
        var setupName="Watchkeeper-Setup-"+version+".exe";
        var setup=new {id=1L,name=setupName,size=1234,state="uploaded",digest="sha256:"+new string('a',64)};
        var both=json.Serialize(new[]{new {tag_name="v"+version,draft=false,assets=new object[]{setup,candidate}}});
        Check(UpdateInstall.Find(both,version,previous).id==candidate.id,"Setup displaced the verified ZIP.");
        Check(UpdateInstall.Find(good.Replace(candidate.name,setupName),version,previous)==null,"Setup auto-install allowed.");
        var repo=BuildInfo.Repository.Length==0?"example/Watchkeeper":BuildInfo.Repository;
        var downloads="https://github.com/"+repo+"/releases/download/";
        var linkBase=downloads+"v"+version+"/";
        var installer=linkBase+setupName;
        Check(ReleaseFeed.PermittedPage(installer,repo) && ReleaseFeed.PermittedPage(linkBase+candidate.name,repo) &&
            ReleaseFeed.PermittedPage(downloads+version+"/"+setupName,repo),"Valid download link blocked.");
        foreach(var bad in new[]{downloads+"v"+previous+"/"+setupName,installer+"?x=1",installer+"#fragment",
            installer.Replace("github.com","github.com.invalid"),installer.Replace("https:","http:"),
            installer.Replace("Setup-","Windows-"),installer.Replace(".exe",".zip"),linkBase+"../"+setupName,
            installer.Replace(version,"1.0.0-beta.01"),installer.Replace(version,"1.0.0+bad..tag")})
            Check(!ReleaseFeed.PermittedPage(bad,repo),"Unexpected installer link allowed.");
        Check(UpdateInstall.Find(good,version,version)==null,"Same version.");
        Check(UpdateInstall.Newer("0.1.0-beta.10","0.1.0-beta.9"),"Numeric prerelease order.");
        Check(UpdateInstall.Newer("0.1.0","0.1.0-beta.10"),"Stable upgrade.");
        foreach(string v in new[]{"0.1.0-beta.02","0.1.0-beta.3","0.1.0-beta.2","0.1.0-beta.3/../","3.0.0+injected","1.0.0\n"})
            Check(!UpdateInstall.Newer(v,"0.1.0-beta.3"),"Unsafe release accepted.");
        foreach(string bad in new[]{
            "[]","{",good.Replace("false","true"),good.Replace(hash,""),good.Replace("uploaded","new"),
            good.Replace("Windows-","Source-"),good.Replace("sha256:","sha512:"),
            good.Replace("\"size\":"+data.Length,"\"size\":33554433"),
            json.Serialize(new[]{new {tag_name=version,draft=false,assets=new[]{candidate,candidate}}})
        })Check(UpdateInstall.Find(bad,version,previous)==null,"Bad release accepted.");

        string cdn="https://release-assets.githubusercontent.com/github-production-release-asset/111/key?x=1";
        Check(UpdateInstall.ValidRedirect(new Uri(cdn)),"GitHub redirect rejected.");
        foreach(var link in new[]{cdn.Replace("https","http"),cdn.Replace(".com/",".com:8888/"),
            cdn.Replace(".com/",".com.invalid/"),cdn.Replace("github-production-release-asset","other"),
            cdn.Replace("https://","https://user@"),cdn+"#fragment"})
            Check(!UpdateInstall.ValidRedirect(new Uri(link)),"Bad redirect accepted.");
        Copy(data,asset,true);
        asset.size--;Copy(data,asset,false);
        asset.size+=2;Copy(data,asset,false);
        asset.size--;data[data.Length/2]^=1;Copy(data,asset,false);
        bool asked=false;
        var result=UpdateInstall.Run(version,()=>{asked=true;return true;}).GetAwaiter().GetResult();
        Check(result=="invalid" && !asked,"Installation without an update check.");
        const string issue="https://github.com/DirtNasty1/Watchkeeper/issues/new";
        const string invite="https://discord.gg/uJx9XTatUU";
        Check(ReleaseFeed.CanOpen(invite) && !ReleaseFeed.PermittedPage(invite,repo) &&
              !ReleaseFeed.FeedbackPage(invite),"Discord invite blocked or misclassified.");
        foreach(string bad in new[]{invite+"/",invite+"?redirect=example",invite+"#fragment",invite+"\n",
                 invite.ToLowerInvariant(),invite.Replace("https:","http:"),invite.Replace("discord.gg","discord.gg.invalid"),
                 "https://discord.gg/OtherInvite","discord://invite/uJx9XTatUU","https://discord.gg@evil.invalid/uJx9XTatUU"})
            Check(!ReleaseFeed.CanOpen(bad),"Unapproved Discord destination.");
        string bug=issue+"?title=%5BBug%5D%20A%26B&body=Test%0A%0AWatchkeeper%20v0.1.0-beta.2";
        Check(ReleaseFeed.CanOpen(issue) && ReleaseFeed.CanOpen(bug) &&
            ReleaseFeed.CanOpen(bug.Replace("Bug","Suggestion")),"Feedback review link blocked.");
        foreach(string bad in new[]{issue+"/other",issue+"?title=wrong",bug+"&labels=x",bug+"#fragment",
                 bug.Replace("DirtNasty1","other"),bug.Replace("github.com","github.com.invalid"),bug+new string('x',1900)})
            Check(!ReleaseFeed.CanOpen(bad),"Unapproved feedback target.");
        Console.WriteLine("Release selection, redirect restrictions, size and SHA-256 verification passed.");
        return 0;
    }
}

// Compile twice as two isolated example versions. Exercise the same helper,
// pipe, parent exit, swap and readiness event without a GUI or a real profile.
internal static class TestHandoff {
    static int Main(string[] args) {
        if(UpdateSwap.TryApply(args))return 0;
        var app=AppDomain.CurrentDomain.BaseDirectory;
        if(UpdateSwap.AwaitingStartup){
            if(!UpdateSwap.StartupComplete() || UpdateSwap.StartupComplete())return 2;
            File.WriteAllText(Path.Combine(app,"activated.txt"),BuildInfo.Version);
            System.Threading.Thread.Sleep(500);
            return 0;
        }
        if(args.Length!=3)return 1;
        UpdateSwap.Start(args[0],args[1],args[2]);
        return 0;
    }
}
#endif
