// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

// The web view requests a version only. Neither a URL, digest nor file name
// from the page can specify what is installed.
internal static class UpdateInstall {
    const int MaxBytes = 32 * 1024 * 1024;
    internal static bool Enabled {
        get { return String.Equals(BuildInfo.Repository,"DirtNasty1/Watchkeeper",StringComparison.OrdinalIgnoreCase); }
    }
    internal sealed class Asset {
        public long id { get; set; }
        public string name { get; set; }
        public string digest { get; set; }
        public long size { get; set; }
        public string state { get; set; }
        internal string Hash {get{return digest.Substring(7).ToLowerInvariant();}}
    }
    internal sealed class Release {
        public bool? draft { get; set; }
        public string tag_name { get; set; }
        public Asset[] assets { get; set; }
    }

    static bool VersionOK(string s) {
        if(s==null || s.Length>80 ||
            !Regex.IsMatch(s,@"\A(?:0|[1-9][0-9]*)(?:\.(?:0|[1-9][0-9]*)){2}(?:-[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*)?\z"))return false;
        var split=s.IndexOf('-');
        return split<0 || !s.Substring(split+1).Split('.').Any(part=>Regex.IsMatch(part,@"\A0[0-9]+\z"));
    }
    static int Identifier(string a,string b) {
        bool x=a.All(c=>c>='0'&&c<='9'), y=b.All(c=>c>='0'&&c<='9');
        if(x!=y) return x?-1:1;
        if(x && a.Length!=b.Length) return a.Length.CompareTo(b.Length);
        return String.CompareOrdinal(a,b);
    }
    internal static bool Newer(string a,string b) {
        if(!VersionOK(a)||!VersionOK(b))return false;
        var x=a.Split(new[]{'-'},2); var y=b.Split(new[]{'-'},2);
        for(int i=0;i<2;i++){
            if(i==1 && (x.Length==1||y.Length==1)) return x.Length<y.Length;
            var p=x[i].Split('.'); var q=y[i].Split('.');
            for(int j=0;j<Math.Min(p.Length,q.Length);j++){
                var n=Identifier(p[j],q[j]); if(n!=0)return n>0;
            }
            if(p.Length!=q.Length)return p.Length>q.Length;
        }
        return false;
    }

    internal static Asset Find(string json,string version,string current) {
        if(String.IsNullOrEmpty(json)||json.Length>2097152||!Newer(version,current))return null;
        try {
            var rows=new JavaScriptSerializer{MaxJsonLength=2097152,RecursionLimit=40}.Deserialize<Release[]>(json);
            if(rows==null || rows.Length>50)return null;
            var release=rows.SingleOrDefault(r=>r!=null && r.draft==false &&
                (r.tag_name=="v"+version||r.tag_name==version));
            if(release==null||release.assets==null)return null;
            var asset=release.assets.SingleOrDefault(a=>a!=null && a.name=="Watchkeeper-Windows-"+version+".zip");
            return asset!=null && asset.id>0 && asset.state=="uploaded" && asset.size>0 && asset.size<=MaxBytes &&
                Regex.IsMatch(asset.digest??"",@"\Asha256:[0-9a-fA-F]{64}\z") ? asset : null;
        } catch(InvalidOperationException){return null;}
          catch(ArgumentException){return null;}
          catch(FormatException){return null;}
          catch(OverflowException){return null;}
    }
    internal static bool ValidRedirect(Uri u) {
        return u!=null && u.IsAbsoluteUri && u.Scheme=="https" && u.IsDefaultPort &&
            u.UserInfo.Length==0 && u.Fragment.Length==0 &&
            (u.Host=="release-assets.githubusercontent.com"||u.Host=="objects.githubusercontent.com") &&
            u.AbsolutePath.StartsWith("/github-production-release-asset/",StringComparison.Ordinal);
    }
    internal static async Task CopyVerified(Stream input,Stream output,Asset asset,CancellationToken cancel) {
        using(var sha=SHA256.Create()){
            byte[] buf=new byte[65536]; long total=0;
            while(true){
                int n=await input.ReadAsync(buf,0,buf.Length,cancel).ConfigureAwait(false);
                if(n==0)break;
                total+=n;
                if(total>asset.size||total>MaxBytes)throw new InvalidDataException();
                sha.TransformBlock(buf,0,n,buf,0);
                await output.WriteAsync(buf,0,n,cancel).ConfigureAwait(false);
            }
            sha.TransformFinalBlock(new byte[0],0,0);
            string actual=BitConverter.ToString(sha.Hash).Replace("-","").ToLowerInvariant();
            if(total!=asset.size||actual!=asset.Hash)throw new InvalidDataException();
        }
    }
    static async Task Download(Asset asset,string path,CancellationToken cancel) {
        var url=new Uri("https://api.github.com/repos/"+BuildInfo.Repository+
                        "/releases/assets/"+asset.id.ToString(CultureInfo.InvariantCulture));
        using(var handler=new HttpClientHandler {
            AllowAutoRedirect=false,UseCookies=false,UseDefaultCredentials=false,
            SslProtocols=System.Security.Authentication.SslProtocols.Tls12
        })
        using(var http=new HttpClient(handler)){
            http.DefaultRequestHeaders.UserAgent.ParseAdd("Watchkeeper-Updater/1.0");
            http.DefaultRequestHeaders.Accept.ParseAdd("application/octet-stream");
            for(int hop=0;hop<=2;hop++){
                using(var reply=await http.GetAsync(url,HttpCompletionOption.ResponseHeadersRead,cancel).ConfigureAwait(false)){
                    var code=(int)reply.StatusCode;
                    if(code==301||code==302||code==303||code==307||code==308) {
                        url=reply.Headers.Location;
                        if(!ValidRedirect(url))throw new InvalidDataException();
                        continue;
                    }
                    if(code!=200)throw new HttpRequestException();
                    var size=reply.Content.Headers.ContentLength;
                    if(size.HasValue && size.Value!=asset.size)throw new InvalidDataException();
                    using(var file=new FileStream(path,FileMode.CreateNew,FileAccess.Write,FileShare.None,65536,true))
                    using(var stream=await reply.Content.ReadAsStreamAsync().ConfigureAwait(false))
                    using(cancel.Register(()=>stream.Dispose())){
                        await CopyVerified(stream,file,asset,cancel).ConfigureAwait(false);
                        file.Flush(true);
                    }
                    return;
                }
            }
            throw new InvalidDataException();
        }
    }

    // The confirmation runs on the UI thread. Re-read the feed after consent
    // and abort if the exact GitHub asset was removed or replaced in between.
    internal static async Task<string> Run(string version,Func<bool> confirm){
        if(!Enabled)return "invalid";
        var chosen=Find(ReleaseFeed.LastCheck,version,BuildInfo.Version);
        if(chosen==null)return "invalid";
        if(UpdateSwap.GameRunning())return "game";
        var clock=Stopwatch.StartNew();
        if(!confirm())return "cancelled";
        if(clock.Elapsed.TotalSeconds>60)return "timeout";
        if(UpdateSwap.GameRunning())return "game";
        var fresh=await ReleaseFeed.Check(BuildInfo.Repository);
        if(!fresh.TrimStart().StartsWith("[",StringComparison.Ordinal))return "network";
        var asset=Find(fresh,version,BuildInfo.Version);
        if(asset==null||asset.id!=chosen.id||asset.Hash!=chosen.Hash||asset.size!=chosen.size)return "verification";
        string folder=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,".watchkeeper-update-"+Guid.NewGuid().ToString("N"));
        string zip=Path.Combine(folder,"release.zip");
        bool created=false, started=false;
        using(var cts=new CancellationTokenSource(TimeSpan.FromSeconds(60))){
            try {
                if(Directory.Exists(folder))return "permission";
                Directory.CreateDirectory(folder);
                if((File.GetAttributes(folder)&FileAttributes.ReparsePoint)!=0)return "permission";
                created=true;
                await Download(asset,zip,cts.Token);
                if(clock.Elapsed.TotalSeconds>125 || cts.IsCancellationRequested)return "timeout";
                if(UpdateSwap.GameRunning())return "game";
                await Task.Run(()=>UpdateSwap.Start(zip,asset.Hash,version));
                started=true;
                return null;
            } catch(OperationCanceledException){return "timeout";}
              catch(UnauthorizedAccessException){return "permission";}
              catch(HttpRequestException){return "network";}
              catch(InvalidDataException){return "verification";}
              catch(Exception){return cts.IsCancellationRequested?"timeout":"failed";}
            finally{
                if(created&&!started)try{
                    if((File.GetAttributes(folder)&FileAttributes.ReparsePoint)==0) {
                        File.Delete(zip);
                        Directory.Delete(folder,false);
                    }
                }catch(IOException){}catch(UnauthorizedAccessException){}
            }
        }
    }
}
