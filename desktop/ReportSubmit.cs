// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

// Sends a finished report to the Watchkeeper relay (protocol 1). This is the
// only file in either program that uses the network for reports. It runs
// only when the player has ticked the consent box and clicked Send, makes
// one attempt per item, and never retries by itself. Diagnostic reports send
// the previewed ZIP followed by the listed screenshots, each with a single-use
// token. In-app suggestions send only the two text fields as JSON.
internal enum SendResult { Delivered, Duplicate, Pending, Limited, Unavailable, Rejected, TooLarge, Uncertain, Unsupported, NoConnection, NotConfigured }

internal sealed class SendOutcome {
    internal SendResult Result;
    internal string ReportId, Code="";
    internal int RetryAfter;
    internal int Screenshot;                                              // 0 = the report itself
    internal readonly Dictionary<int,string> Tokens=new Dictionary<int,string>();   // screenshot -> upload token
    internal int TokenSeconds;
    internal bool TextOnly;
    internal bool Sent { get { return Result==SendResult.Delivered || Result==SendResult.Duplicate; } }
    internal string Name { get { return Result.ToString().ToLowerInvariant(); } }
    internal string Message { get { return TextOnly?ReportSubmit.DescribeSuggestion(this):ReportSubmit.Describe(this); } }
}

internal static class ReportSubmit {
    internal const int Protocol=1;
    // Protocol 1's upload limit. The relay is the authority: if it is set
    // lower, the player gets "too large" and can still save the ZIP.
    // Diagnostic ZIPs up to 512 KB can be sent: larger ones would exceed the
    // relay's CPU budget on the Cloudflare Free plan. Nothing is ever cut to
    // fit; a larger report is saved and attached by hand instead.
    internal const int MaxUploadBytes=512*1024;
    // Diagnostic text the relay unpacks (1.5 MB): the other half of its CPU budget.
    internal const int MaxTextBytes=1536*1024;
    const string Smaller=" Nothing was removed from it. Save the ZIP and attach it when you report the problem, or preview it again with standard diagnostics to send a smaller report.";
    internal static string OversizeMessage(long bytes){
        return "This report is "+(bytes/1024.0).ToString("0",CultureInfo.InvariantCulture)+" KB, more than the 512 KB that can be sent."+Smaller;
    }
    // Null when the report can be sent.
    internal static string OversizeMessage(ReportPackage p){
        if(p.Zip.Length>MaxUploadBytes)return OversizeMessage(p.Zip.Length);
        if(p.TextBytes>MaxTextBytes)return "This report has "+(p.TextBytes/1048576.0).ToString("0.0",CultureInfo.InvariantCulture)+
            " MB of diagnostic text, more than the 1.5 MB that can be sent."+Smaller;
        return null;
    }
    const int MaxReplyBytes=16*1024;
    static readonly Regex ProductionUrl=new Regex(@"\Ahttps://watchkeeper-reports\.watchkeeper-app\.workers\.dev/v1/reports\z");
    static readonly Regex TestUrl=new Regex(@"\Ahttp://127\.0\.0\.1:[0-9]{2,5}/v1/reports\z");
    static readonly Regex Code=new Regex(@"\A[a-z0-9-]{1,40}\z");
    static readonly Regex Safe=new Regex(@"[^0-9A-Za-z.+-]");
    static readonly Regex Token=new Regex(@"\A[A-Za-z0-9_-]{43}\z");
    static readonly Regex SuggestionControls=new Regex(@"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]");

    // Release builds may only point at Watchkeeper's own relay, this exact address.
    internal static bool Production(string url) { return url!=null && ProductionUrl.IsMatch(url); }

    // The relay address is fixed when Watchkeeper is built. Only test builds
    // (compiled with REPORT_RELAY_TEST) can be pointed elsewhere, and only at
    // a relay on this PC. A release build has no override at all.
    internal static string Endpoint(string built) {
#if REPORT_RELAY_TEST
        var test=Environment.GetEnvironmentVariable("WATCHKEEPER_RELAY_URL");
        if(!String.IsNullOrEmpty(test))return TestUrl.IsMatch(test)?test:null;
#endif
        return Production(built)?built:null;
    }

    internal static async Task<SendOutcome> Send(ReportPackage package,bool consent,string client,string version,string endpoint,
            CancellationToken cancel,HttpMessageHandler handler=null) {
        if(!consent)throw new InvalidOperationException("The player has not agreed to send this report.");
        if(package==null || package.Zip==null)throw new ArgumentNullException("package");
        if(client!="app" && client!="reporter")throw new ArgumentException("client");
        if(endpoint==null)return new SendOutcome{Result=SendResult.NotConfigured,ReportId=package.Id};
        if(OversizeMessage(package)!=null)return new SendOutcome{Result=SendResult.TooLarge,ReportId=package.Id};
        var headers=new Dictionary<string,string>{{"Watchkeeper-Report-Id",package.Id},{"Watchkeeper-Report-Sha256",Sha(package.Zip)}};
        return await Post(endpoint,package.Zip,"application/zip",headers,client,version,package.Id,0,cancel,handler).ConfigureAwait(false);
    }

    // A separate text-only path. The UI supplies an ID once per draft so that
    // a manual retry of the same text can be recognized by the relay.
    internal static Dictionary<string,object> ParseSuggestion(string body) {
        // JavaScriptSerializer overwrites repeated keys. Require exactly four
        // members in the flat request before accepting the parsed dictionary.
        int members=0;
        bool quoted=false;
        for(int i=0;i<body.Length;++i){
            if(quoted && body[i]=='\\'){i++;continue;}
            if(body[i]=='"')quoted=!quoted;
            else if(!quoted && body[i]==':')members++;
        }
        if(quoted || members!=4)throw new ArgumentException("Invalid suggestion.");
        return new JavaScriptSerializer{MaxJsonLength=65536,RecursionLimit=4}.DeserializeObject(body) as Dictionary<string,object>;
    }
    internal static async Task<SendOutcome> SendSuggestion(Dictionary<string,object> data,string version,string endpoint,
            CancellationToken cancel,HttpMessageHandler handler=null) {
        object agreed,key,summary,description;
        if(data==null || !data.TryGetValue("consent",out agreed) || !(agreed is bool) || !(bool)agreed)
            throw new ArgumentException("Tick the box to agree to sending your suggestion first.");
        if(data.Count!=4 || !data.TryGetValue("id",out key) || !data.TryGetValue("title",out summary) ||
           !data.TryGetValue("details",out description))throw new ArgumentException("Invalid suggestion.");
        string id=key as string,title=summary as string,details=description as string;
        if(id==null || id.Length!=16 || !ReportId.Pattern.IsMatch(id))throw new ArgumentException("Invalid suggestion ID.");
        if(String.IsNullOrWhiteSpace(title) || String.IsNullOrWhiteSpace(details))
            throw new ArgumentException("Enter a title and description.");
        if(title.Length>ReportDraft.MaxTitle || details.Length>ReportDraft.MaxDetails)
            throw new ArgumentException("Use up to 100 characters for the title and 3,000 for the description.");
        if(title.IndexOfAny(new[]{'\r','\n','\t','\u2028','\u2029'})>=0 || SuggestionControls.IsMatch(title) ||
           SuggestionControls.IsMatch(details))throw new ArgumentException("Check the formatting of your suggestion.");
        var utf8=new UTF8Encoding(false,true);
        // Check before JSON serialization can replace a lone surrogate.
        utf8.GetByteCount(title);
        utf8.GetByteCount(details);
        if(endpoint==null || Endpoint(endpoint)!=endpoint)
            return new SendOutcome{Result=SendResult.NotConfigured,ReportId=id,TextOnly=true};
        var body=utf8.GetBytes(new JavaScriptSerializer().Serialize(new {title,details}));
        var headers=new Dictionary<string,string>{{"Watchkeeper-Report-Id",id},{"Watchkeeper-Report-Sha256",Sha(body)}};
        var outcome=await Post(endpoint,body,"application/json",headers,"app",version,id,0,cancel,handler).ConfigureAwait(false);
        outcome.TextOnly=true;
        return outcome;
    }

    // One screenshot, after its report arrived. The address is derived from
    // the configured relay, never taken from a reply.
    internal static async Task<SendOutcome> SendScreenshot(ReportPackage package,int n,string token,bool consent,string client,string version,
            string endpoint,CancellationToken cancel,HttpMessageHandler handler=null) {
        if(!consent)throw new InvalidOperationException("The player has not agreed to send this report.");
        if(n<1 || n>package.Screenshots.Count)throw new ArgumentOutOfRangeException("n");
        if(client!="app" && client!="reporter")throw new ArgumentException("client");
        if(endpoint==null)return new SendOutcome{Result=SendResult.NotConfigured,ReportId=package.Id,Screenshot=n};
        var shot=package.Screenshots[n-1];
        if(shot.Jpeg.Length>ReportImages.MaxBytes)return new SendOutcome{Result=SendResult.TooLarge,ReportId=package.Id,Screenshot=n};
        var headers=new Dictionary<string,string>{{"Watchkeeper-Report-Id",package.Id},{"Watchkeeper-Screenshot",n.ToString(CultureInfo.InvariantCulture)},
            {"Watchkeeper-Upload-Token",token??""},{"Watchkeeper-Screenshot-Sha256",shot.Sha256}};
        // .../v1/reports -> .../v1/screenshots on the same configured relay. The
        // report ID goes in a header, so it never appears in a URL or request log.
        var url=endpoint.Substring(0,endpoint.Length-"reports".Length)+"screenshots";
        return await Post(url,shot.Jpeg,"image/jpeg",headers,client,version,package.Id,n,cancel,handler).ConfigureAwait(false);
    }

    internal static string Sha(byte[] b) {
        using(var h=SHA256.Create())return BitConverter.ToString(h.ComputeHash(b)).Replace("-","").ToLowerInvariant();
    }

    static async Task<SendOutcome> Post(string url,byte[] body,string type,Dictionary<string,string> extra,string client,string version,
            string id,int n,CancellationToken cancel,HttpMessageHandler handler) {
        bool own=handler==null;
        // No redirects: the report goes to the configured relay or nowhere.
        if(own)handler=new HttpClientHandler{AllowAutoRedirect=false,UseCookies=false,AutomaticDecompression=DecompressionMethods.None};
        try {
            using(var http=new HttpClient(handler,own){Timeout=TimeSpan.FromSeconds(60),MaxResponseContentBufferSize=MaxReplyBytes})
            using(var request=new HttpRequestMessage(HttpMethod.Post,url)) {
                var content=new ByteArrayContent(body);
                content.Headers.ContentType=new MediaTypeHeaderValue(type);
                request.Content=content;
                request.Headers.ExpectContinue=false;
                request.Headers.UserAgent.ParseAdd("Watchkeeper-Report/1.0");
                request.Headers.Add("Watchkeeper-Protocol",Protocol.ToString(CultureInfo.InvariantCulture));
                foreach(var h in extra)request.Headers.Add(h.Key,h.Value);
                request.Headers.Add("Watchkeeper-Client",client+"/"+Safe.Replace(version??"",""));
                using(var response=await http.SendAsync(request,HttpCompletionOption.ResponseContentRead,cancel).ConfigureAwait(false)) {
                    string reply=null;
                    try{reply=await response.Content.ReadAsStringAsync().ConfigureAwait(false);}catch(Exception){}
                    int retry=0;
                    var after=response.Headers.RetryAfter;
                    if(after!=null && after.Delta.HasValue)retry=(int)Math.Min(86400,Math.Max(0,after.Delta.Value.TotalSeconds));
                    var o=Interpret((int)response.StatusCode,reply,id,retry,n,type=="application/json");
                    return o;
                }
            }
        } catch(OperationCanceledException) {
            if(cancel.IsCancellationRequested)throw;
            // Timed out after the upload started: it may have arrived.
            return new SendOutcome{Result=SendResult.Uncertain,ReportId=id,Screenshot=n,Code="timeout"};
        } catch(HttpRequestException e) {
            var web=e.InnerException as WebException;
            var s=web==null?(WebExceptionStatus?)null:web.Status;
            // Never connected: certainly not sent. Lost after sending: may have arrived.
            if(s==WebExceptionStatus.ConnectFailure || s==WebExceptionStatus.NameResolutionFailure ||
               s==WebExceptionStatus.ProxyNameResolutionFailure || s==WebExceptionStatus.TrustFailure || s==WebExceptionStatus.SecureChannelFailure)
                return new SendOutcome{Result=SendResult.NoConnection,ReportId=id,Screenshot=n,Code="network"};
            if(s==WebExceptionStatus.ReceiveFailure || s==WebExceptionStatus.ConnectionClosed || s==WebExceptionStatus.KeepAliveFailure)
                return new SendOutcome{Result=SendResult.Uncertain,ReportId=id,Screenshot=n,Code="connection-lost"};
            // Anything else, including an oversized reply.
            return new SendOutcome{Result=SendResult.Unavailable,ReportId=id,Screenshot=n,Code="network"};
        }
    }

    // The relay's JSON decides the result. A reply that isn't the relay's
    // (Cloudflare's own error pages, proxies) is never taken as delivered.
    internal static SendOutcome Interpret(int status,string body,string id,int retryHeader,int screenshot=0,bool textOnly=false) {
        var o=new SendOutcome{ReportId=id,RetryAfter=retryHeader,Result=SendResult.Unavailable,Screenshot=screenshot};
        Dictionary<string,object> data=null;
        try{if(body!=null && body.Length<=MaxReplyBytes)data=new JavaScriptSerializer{MaxJsonLength=MaxReplyBytes,RecursionLimit=4}.DeserializeObject(body) as Dictionary<string,object>;}
        catch(Exception){}
        object v;
        string result=data!=null && data.TryGetValue("result",out v)?v as string:null;
        if(result==null) {
            o.Result=status==429?SendResult.Limited:status==413?SendResult.TooLarge:status==426?SendResult.Unsupported:SendResult.Unavailable;
            o.Code="http-"+status.ToString(CultureInfo.InvariantCulture);
            return o;
        }
        if(textOnly && (!data.TryGetValue("reportId",out v) || v as string!=id) &&
            (result=="delivered" || result=="duplicate"))return o;
        if(data.TryGetValue("reportId",out v) && v is string && (string)v!=id)return o;   // Not about this report.
        if(screenshot>0 && (!data.TryGetValue("screenshot",out v) || !(v is int) || (int)v!=screenshot))return o;   // Not about this screenshot.
        if(data.TryGetValue("retryAfterSeconds",out v) && v is int)o.RetryAfter=Math.Min(86400,Math.Max(0,(int)v));
        if(data.TryGetValue("code",out v) && v is string && Code.IsMatch((string)v))o.Code=(string)v;
        switch(result) {
            case "delivered": o.Result=status==200?SendResult.Delivered:SendResult.Unavailable; break;
            case "duplicate": o.Result=status==200?SendResult.Duplicate:SendResult.Unavailable; break;
            case "pending": o.Result=SendResult.Pending; break;
            case "limited": o.Result=SendResult.Limited; break;
            case "rejected": o.Result=SendResult.Rejected; break;
            case "too-large": o.Result=SendResult.TooLarge; break;
            case "unsupported": o.Result=SendResult.Unsupported; break;
            case "uncertain": o.Result=SendResult.Uncertain; break;
            default: o.Result=SendResult.Unavailable; break;   // disabled, unavailable, failed and anything new
        }
        // Upload tokens for this report's screenshots (only with delivered or duplicate).
        if(!textOnly && screenshot==0 && o.Sent && data.TryGetValue("screenshotTokens",out v) && v is object[]) {
            foreach(var item in (object[])v) {
                var t=item as Dictionary<string,object>;
                object tn,tv;
                if(t!=null && t.TryGetValue("n",out tn) && tn is int && (int)tn>=1 && (int)tn<=ReportImages.MaxCount &&
                   t.TryGetValue("token",out tv) && tv is string && Token.IsMatch((string)tv))o.Tokens[(int)tn]=(string)tv;
            }
            if(data.TryGetValue("tokenExpiresInSeconds",out v) && v is int)o.TokenSeconds=Math.Min(14400,Math.Max(0,(int)v));
        }
        return o;
    }

    static string Wait(int seconds) {
        if(seconds<=90)return "a minute";
        if(seconds<=3600)return "about "+((seconds+59)/60).ToString(CultureInfo.InvariantCulture)+" minutes";
        int hours=(seconds+3599)/3600;
        return hours==1?"about an hour":"about "+hours.ToString(CultureInfo.InvariantCulture)+" hours";
    }

    // Never show relay text or suggest a diagnostic workflow for an idea.
    internal static string DescribeSuggestion(SendOutcome o) {
        switch(o.Result) {
            case SendResult.Delivered: return "Suggestion "+o.ReportId+" was sent. Thank you!";
            case SendResult.Duplicate: return "Suggestion "+o.ReportId+" was already received.";
            case SendResult.Pending: return "Your suggestion is already being sent. Wait a moment, then try again.";
            case SendResult.Limited: return o.Code=="daily"?"Please try again tomorrow.":
                "Please try again in "+Wait(o.RetryAfter>0?o.RetryAfter:3600)+".";
            case SendResult.Rejected:
                if(o.Code=="too-many-tries")return "Retry limit reached for this suggestion. You can still use Copy for Discord.";
                if(o.Code=="type")return "The service can't accept text suggestions right now. Try later or use Copy for Discord.";
                return "Watchkeeper couldn't accept your suggestion. Check the text and try again.";
            case SendResult.TooLarge: return "Please shorten your suggestion and try again.";
            case SendResult.Uncertain: return "Watchkeeper couldn't confirm that suggestion "+o.ReportId+" arrived. You can try again.";
            case SendResult.Unsupported: return "Update Watchkeeper to send suggestions.";
            case SendResult.NoConnection: return "Watchkeeper couldn't reach the suggestion service. Check your internet connection and try again.";
            case SendResult.NotConfigured: return "This copy of Watchkeeper can't send suggestions.";
            default: return "Watchkeeper couldn't send your suggestion. Try again later.";
        }
    }

    internal static string Describe(SendOutcome o) {
        const string save=" You can still save the ZIP and attach it when you report the problem.";
        if(o.Screenshot>0)return ShotReason(o);
        switch(o.Result) {
            case SendResult.Delivered: return "Report "+o.ReportId+" was sent. Thank you! Mention this ID if you post about the problem.";
            case SendResult.Duplicate: return "Report "+o.ReportId+" was already received, so it wasn't sent again.";
            case SendResult.Pending: return "Report "+o.ReportId+" is already being sent. Wait a moment, then try again.";
            case SendResult.Limited:
                return (o.Code=="daily"?"Watchkeeper has received as many reports as it can take today. Try again tomorrow.":
                    "You've sent several reports recently. Try again in "+Wait(o.RetryAfter>0?o.RetryAfter:3600)+".")+save;
            case SendResult.Rejected: return "The report service couldn't accept this report."+save;
            case SendResult.TooLarge: return "This report is more than can be sent (512 KB, or 1.5 MB of diagnostic text). Nothing was removed from it. Preview it again with standard diagnostics to send a smaller report."+save;
            case SendResult.Uncertain: return "Watchkeeper couldn't confirm that report "+o.ReportId+" arrived. You can try again."+save;
            case SendResult.Unsupported: return "This version of Watchkeeper can no longer send reports. Update Watchkeeper to send them again."+save;
            case SendResult.NoConnection: return "Watchkeeper couldn't reach the report service. Check your internet connection and try again."+save;
            case SendResult.NotConfigured: return "This copy of Watchkeeper can't send reports."+save;
            default: return "Sending reports isn't available right now."+save;
        }
    }

    // Why one screenshot didn't arrive, as part of a sentence.
    internal static string ShotReason(SendOutcome o) {
        switch(o.Result) {
            case SendResult.Delivered: case SendResult.Duplicate: return "it arrived";
            case SendResult.Limited: return o.Code=="daily"?"the report service has taken as many screenshots as it can today":"too many attempts were made recently";
            case SendResult.Uncertain: return "Watchkeeper couldn't confirm that it arrived";
            case SendResult.NoConnection: return "the report service couldn't be reached";
            case SendResult.Rejected: return o.Code=="token-expired"?"its upload permission expired":"the report service refused it";
            case SendResult.TooLarge: return "it is too large";
            case SendResult.Pending: return "it is still being sent";
            default: return "the report service isn't available right now";
        }
    }
}

// One Send click: the report (unless it already arrived), then every
// screenshot that hasn't arrived yet. Try again repeats only what is
// missing; the report itself is never posted twice. Shared by both programs.
internal sealed class ReportSendSession {
    readonly ReportPackage package;
    readonly string client,version,endpoint;
    readonly HttpMessageHandler handler;
    readonly Dictionary<int,string> tokens=new Dictionary<int,string>();
    DateTime tokensUntil=DateTime.MinValue;
    internal bool ReportArrived;
    internal readonly SendOutcome[] Shots;
    internal SendOutcome Last;
    internal Func<DateTime> Clock=()=>DateTime.UtcNow;

    internal ReportSendSession(ReportPackage package,string client,string version,string endpoint,HttpMessageHandler handler=null) {
        this.package=package;this.client=client;this.version=version;this.endpoint=endpoint;this.handler=handler;
        Shots=new SendOutcome[package.Screenshots.Count];
    }
    internal bool Complete { get { return ReportArrived && Shots.All(s=>s!=null && s.Sent); } }
    internal int ShotsArrived { get { return Shots.Count(s=>s!=null && s.Sent); } }

    internal async Task<string> Run(bool consent,CancellationToken cancel) {
        if(!consent)throw new InvalidOperationException("The player has not agreed to send this report.");
        var missing=Enumerable.Range(1,Shots.Length).Where(n=>Shots[n-1]==null || !Shots[n-1].Sent).ToList();
        // The report first. Sent again only when it hasn't arrived, or to get
        // fresh upload tokens (the relay answers "duplicate" and posts nothing).
        if(!ReportArrived || (missing.Count>0 && (Clock()>=tokensUntil || missing.Any(n=>!tokens.ContainsKey(n))))) {
            var r=await ReportSubmit.Send(package,consent,client,version,endpoint,cancel,handler).ConfigureAwait(false);
            Last=r;
            if(!r.Sent)return ReportArrived?Partial():r.Message;
            bool first=!ReportArrived;
            ReportArrived=true;
            foreach(var t in r.Tokens)tokens[t.Key]=t.Value;
            tokensUntil=Clock().AddSeconds(Math.Max(0,r.TokenSeconds-30));
            if(Shots.Length==0)return r.Message;
            if(!first && r.Tokens.Count==0)foreach(var n in missing)Shots[n-1]=Shots[n-1]??new SendOutcome{Result=SendResult.Unavailable,ReportId=package.Id,Screenshot=n};
        }
        foreach(var n in missing) {
            string token;
            if(!tokens.TryGetValue(n,out token)) {
                // The relay sends no token for a screenshot that already arrived.
                Shots[n-1]=Shots[n-1]!=null && Shots[n-1].Result==SendResult.Uncertain?
                    new SendOutcome{Result=SendResult.Duplicate,ReportId=package.Id,Screenshot=n}:
                    new SendOutcome{Result=SendResult.Unavailable,ReportId=package.Id,Screenshot=n};
                continue;
            }
            var o=await ReportSubmit.SendScreenshot(package,n,token,consent,client,version,endpoint,cancel,handler).ConfigureAwait(false);
            Shots[n-1]=o;
            if(o.Sent)tokens.Remove(n);   // Single use.
            if(o.Result==SendResult.Rejected && o.Code=="token-expired")tokensUntil=DateTime.MinValue;
        }
        return Partial();
    }

    string Partial() {
        int total=Shots.Length,arrived=ShotsArrived;
        string shots=total==1?"its screenshot":"all "+total.ToString(CultureInfo.InvariantCulture)+" screenshots";
        if(arrived==total)return "Report "+package.Id+" was sent with "+shots+". Thank you! Mention this ID if you post about the problem.";
        var failed=Enumerable.Range(1,total).Where(n=>Shots[n-1]==null || !Shots[n-1].Sent).ToList();
        var parts=failed.Select(n=>"screenshot "+n.ToString(CultureInfo.InvariantCulture)+": "+
            (Shots[n-1]==null?"not sent yet":ReportSubmit.ShotReason(Shots[n-1]))).ToList();
        return "Report "+package.Id+" was sent, but "+(failed.Count==1?"1 screenshot":failed.Count.ToString(CultureInfo.InvariantCulture)+" screenshots")+
            " didn't arrive ("+String.Join("; ",parts)+"). Select Try again to send only the missing "+(failed.Count==1?"screenshot":"screenshots")+
            ". Your saved ZIP always includes every screenshot.";
    }
}
