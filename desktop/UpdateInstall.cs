// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Linq;
using System.Text.RegularExpressions;
#if UPDATE_SWAP_TEST
using System.IO;
using System.Security.Cryptography;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
#endif

// Setup compares the installed version with this offline package. The
// Nexus build contains no downloader or in-app installation entry point.
internal static class UpdateInstall {
    internal static bool Enabled { get { return false; } }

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

#if UPDATE_SWAP_TEST
    // Local validation of synthetic release responses and an in-memory ZIP.
    const int MaxBytes = 32 * 1024 * 1024;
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
    internal static Task<string> Run(string version,Func<bool> confirm) {
        return Task.FromResult("invalid");
    }
#endif
}
