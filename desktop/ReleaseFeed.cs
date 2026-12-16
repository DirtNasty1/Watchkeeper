// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Net;
using System.Net.Http;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

// No arbitrary URLs, credentials, profile data or automatic calls. A release
// build is bound to its owner/project. An unbound build accepts a repository
// name from the update dialog. Requests are limited to the public GitHub API.
internal static class ReleaseFeed {
    internal static readonly string Info=new JavaScriptSerializer().Serialize(new {
        version=BuildInfo.Version,repository=BuildInfo.Repository
    });
    static int busy;
    static string checkedRepo;
    static readonly Regex Name=new Regex(@"\A(?=.{1,39}/)[a-zA-Z0-9]+(?:-[a-zA-Z0-9]+)*/(?!\.+\z)(?!.*\.[gG][iI][tT]\z)[a-zA-Z0-9_.-]{1,100}\z");
    internal static bool Valid(string repo) {
        return !String.IsNullOrEmpty(repo) && repo.Length<=140 && Name.IsMatch(repo) &&
            (BuildInfo.Repository.Length==0 || repo==BuildInfo.Repository);
    }
    internal static bool PermittedPage(string address,string repo) {
        if(!Valid(repo) || address==null || address.Length>800)return false;
        var root="https://github.com/"+repo+"/releases/";
        if(!address.StartsWith(root,StringComparison.Ordinal))return false;
        var tail=address.Substring(root.Length);
        const string token=@"([0-9]+\.[0-9]+\.[0-9]+(?:-[a-zA-Z0-9.-]+)?(?:\+[a-zA-Z0-9.-]+)?)";
        return Regex.IsMatch(tail,@"\Atag/v?"+token+@"\z") ||
            Regex.IsMatch(tail,@"\Adownload/v?"+token+@"/Watchkeeper-Windows-\1\.zip\z");
    }
    internal static bool CanOpen(string address){return PermittedPage(address,checkedRepo);}
    internal static async Task<string> Check(string repo) {
        if(!Valid(repo))return "{\"error\":\"invalid\"}";
        if(Interlocked.Exchange(ref busy,1)!=0)return "{\"error\":\"busy\"}";
        try{
            checkedRepo=null;
            using(var handler=new HttpClientHandler {
                AllowAutoRedirect=false, UseCookies=false, UseDefaultCredentials=false,
                SslProtocols=System.Security.Authentication.SslProtocols.Tls12
            })
            using(var client=new HttpClient(handler) {
                Timeout=TimeSpan.FromSeconds(10),MaxResponseContentBufferSize=2097152
            }){
                client.DefaultRequestHeaders.UserAgent.ParseAdd("Watchkeeper-Update-Check/1.0");
                client.DefaultRequestHeaders.Accept.ParseAdd("application/vnd.github+json");
                client.DefaultRequestHeaders.CacheControl=new System.Net.Http.Headers.CacheControlHeaderValue{NoCache=true};
                using(var response=await client.GetAsync("https://api.github.com/repos/"+repo+"/releases?per_page=50").ConfigureAwait(false)){
                    var code=(int)response.StatusCode;
                    if(code==404)return "{\"error\":\"missing\"}";
                    if(code==403||code==429)return "{\"error\":\"limit\"}";
                    if(code!=200)return "{\"error\":\"unavailable\"}";
                    var json=await response.Content.ReadAsStringAsync().ConfigureAwait(false);
                    if(!json.TrimStart().StartsWith("[",StringComparison.Ordinal))return "{\"error\":\"invalid\"}";
                    checkedRepo=repo;
                    return json;
                }
            }
        }catch(OperationCanceledException){return "{\"error\":\"timeout\"}";}
        catch(Exception){return "{\"error\":\"unavailable\"}";}
        finally{Interlocked.Exchange(ref busy,0);}
    }
}
