// SPDX-License-Identifier: GPL-3.0-or-later
// Report sending tests. Starts the real relay code (relay/test/dev-server.mjs)
// with a simulated Discord on 127.0.0.1 and sends real report packages.
//   TestSubmit.exe <relay folder> <output folder>
//   TestSubmit.exe --suggestions-only (in-memory handlers, no server)
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO.Compression;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

static class TestSubmit {
    static int failures, checks;
    static void Check(bool ok,string message) { checks++; if(!ok){failures++;Console.Error.WriteLine("FAIL "+message);} }
    static string root, relay;
    static int control;
    static readonly HttpClient local=new HttpClient{Timeout=TimeSpan.FromSeconds(20)};
    static readonly JavaScriptSerializer json=new JavaScriptSerializer{MaxJsonLength=8*1024*1024};

    static string Control(string path,string body=null) {
        var url="http://127.0.0.1:"+control+path;
        var r=body==null?local.GetAsync(url).Result:local.PostAsync(url,new StringContent(body)).Result;
        return r.Content.ReadAsStringAsync().Result;
    }
    static int Connections() { return (int)((Dictionary<string,object>)json.DeserializeObject(Control("/connections")))["connections"]; }
    static List<Dictionary<string,object>> Messages() {
        return ((object[])json.DeserializeObject(Control("/messages"))).Cast<Dictionary<string,object>>().ToList();
    }
    static string Sha(byte[] b) { using(var h=SHA256.Create())return BitConverter.ToString(h.ComputeHash(b)).Replace("-","").ToLowerInvariant(); }

    static ReporterCore Core(string name) {
        var folder=Path.Combine(root,name,"Programs","Watchkeeper");
        Directory.CreateDirectory(folder);
        var self=Path.Combine(folder,"Watchkeeper.Reporter.exe");
        File.WriteAllBytes(self,new byte[]{0x4d,0x5a});
        var appData=Path.Combine(root,name,"Watchkeeper");
        Directory.CreateDirectory(Path.Combine(appData,"Logs"));
        return new ReporterCore{Folder=folder,Self=self,AppData=appData,SetupFolder=folder,Version="0.1.0-beta.10",
            Repository="",Machine=false,Saved=Path.Combine(root,name,"Saved")};
    }
    static SendOutcome Send(ReportPackage p,bool consent=true,string endpoint=null,HttpMessageHandler handler=null) {
        return ReportSubmit.Send(p,consent,"reporter","0.1.0-beta.10",endpoint??relay,CancellationToken.None,handler).Result;
    }

    // Answers with a fixed response, for replies the relay itself never gives.
    sealed class Canned : HttpMessageHandler {
        readonly Func<HttpRequestMessage,HttpResponseMessage> answer;
        internal int Calls;
        internal Canned(Func<HttpRequestMessage,HttpResponseMessage> a) { answer=a; }
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage r,CancellationToken c) { Calls++; return Task.FromResult(answer(r)); }
    }
    static HttpResponseMessage Reply(int status,string body,string type="application/json") {
        return new HttpResponseMessage((HttpStatusCode)status){Content=new StringContent(body,Encoding.UTF8,type)};
    }

    static void Suggestions(){
        const string id="WK-261222-1A2BC3", version="0.1.0-beta.11";
        const string url="https://watchkeeper-reports.watchkeeper-app.workers.dev/v1/reports";
        const string title="Map labels \ud83d\udd0d", details="First line\nSecond\tline: \"\u00e9\"";
        var request=json.Serialize(new {id,title,details,consent=true});
        var data=ReportSubmit.ParseSuggestion(request);
        Check(data.Count==4 && (string)data["details"]==details,"text punctuation survives JSON decoding");
        bool duplicate=false;
        try{ReportSubmit.ParseSuggestion("{\"consent\":false,"+request.Substring(1));}
        catch(ArgumentException){duplicate=true;}
        Check(duplicate,"refused duplicate consent keys");
        byte[] last=null;
        var fake=new Canned(r=>{
            Check(r.Method==HttpMethod.Post && r.RequestUri.AbsoluteUri==url,"suggestion relay");
            Check(r.Content.Headers.ContentType.ToString()=="application/json","suggestion JSON only");
            var bytes=r.Content.ReadAsByteArrayAsync().Result;
            Check(bytes[0]=='{' && (last==null || last.SequenceEqual(bytes)),"UTF-8 without BOM and identical retry");
            last=bytes;
            var body=(Dictionary<string,object>)json.DeserializeObject(new UTF8Encoding(false,true).GetString(bytes));
            Check(body.Count==2 && (string)body["title"]==title && (string)body["details"]==details,"only player-entered fields");
            Check(r.Headers.GetValues("Watchkeeper-Report-Id").Single()==id &&
                r.Headers.GetValues("Watchkeeper-Report-Sha256").Single()==Sha(bytes) &&
                r.Headers.GetValues("Watchkeeper-Protocol").Single()=="1" &&
                r.Headers.GetValues("Watchkeeper-Client").Single()=="app/"+version,"suggestion protocol and digest");
            Check(!r.Headers.Contains("Watchkeeper-Upload-Token") && !r.Headers.Contains("Watchkeeper-Screenshot"),"no image headers");
            return Reply(200,json.Serialize(new {result="delivered",reportId=id,
                screenshotTokens=new[]{new {n=1,token=new string('a',43)}}}));
        });
        var old=Environment.GetEnvironmentVariable("WATCHKEEPER_RELAY_URL");
        try{
            Environment.SetEnvironmentVariable("WATCHKEEPER_RELAY_URL",null);
            foreach(var entry in new Dictionary<string,object[]>{
                {"consent",new object[]{false,"true",1,null}},
                {"id",new object[]{id+"\n","WK-261222-ILOU12","invalid",1,null}},
                {"title",new object[]{" ","a\tb","a\nb","a\rb","a\u2028b","a\u202eb","\ud800",new string('t',101),null}},
                {"details",new object[]{"\r\n","a\0b","\u0091","\udc00",new string('d',3001),new object[]{},null}},
                {"files",new object[]{null}},{"viewer",new object[]{new object()}},{"screenshots",new object[]{new object[]{}}}
            }){
                foreach(var value in entry.Value){
                    var bad=new Dictionary<string,object>(data);
                    bad[entry.Key]=value;
                    bool refused=false;
                    try{ReportSubmit.SendSuggestion(bad,version,url,CancellationToken.None,fake).GetAwaiter().GetResult();}
                    catch(ArgumentException){refused=true;}
                    Check(refused && fake.Calls==0,"invalid suggestion "+entry.Key+" refused before sending");
                }
            }
            foreach(var invalidUrl in new[]{null,"https://example.com/v1/reports","http://127.0.0.1:9000/v1/reports"}){
                var denied=ReportSubmit.SendSuggestion(data,version,invalidUrl,CancellationToken.None,fake).Result;
                Check(!denied.Sent && denied.Result==SendResult.NotConfigured && fake.Calls==0,"refuse unconfigured relay");
            }
            for(int i=0;i<2;i++){
                var sent=ReportSubmit.SendSuggestion(data,version,url,CancellationToken.None,fake).Result;
                Check(sent.Sent && sent.Tokens.Count==0 && fake.Calls==i+1 && sent.Message.Contains(id),"one attempt per click, no tokens");
            }
            var retry=new Canned(r=>Reply(200,json.Serialize(new {result="duplicate",reportId=id})));
            var limit=new Dictionary<string,object>(data);
            limit["title"]=new string('t',100);
            limit["details"]=new string('d',3000);
            Check(ReportSubmit.SendSuggestion(limit,version,url,CancellationToken.None,retry).Result.Sent,"length boundaries and duplicate");
            var previous=new Canned(r=>Reply(415,json.Serialize(new {result="rejected",code="type",reportId=id})));
            var unsupported=ReportSubmit.SendSuggestion(data,version,url,CancellationToken.None,previous).Result;
            Check(!unsupported.Sent && previous.Calls==1 && unsupported.Message.Contains("Copy for Discord")
                && !unsupported.Message.Contains("Check the text"),"older relay cannot accept text, no automatic fallback");
            foreach(var body in new[]{"{\"result\":\"delivered\"}","{\"result\":\"delivered\",\"reportId\":\"other\"}","<html>bad gateway</html>"}){
                var bad=ReportSubmit.SendSuggestion(data,version,url,CancellationToken.None,new Canned(r=>Reply(200,body))).Result;
                Check(!bad.Sent,"invalid suggestion reply refused");
            }
            var offline=new Canned(r=>{throw new HttpRequestException("offline",new WebException("no host",WebExceptionStatus.ConnectFailure));});
            var failed=ReportSubmit.SendSuggestion(data,version,url,CancellationToken.None,offline).Result;
            Check(failed.Result==SendResult.NoConnection && offline.Calls==1 && failed.Message.Contains("suggestion"),"network failure, no retry");
            foreach(SendResult state in Enum.GetValues(typeof(SendResult))){
                var message=new SendOutcome{TextOnly=true,ReportId=id,Result=state}.Message.ToLowerInvariant();
                Check(!message.Contains("zip") && !message.Contains("screenshot") && !message.Contains("diagnostic"),"text-only message "+state);
            }
        }finally{Environment.SetEnvironmentVariable("WATCHKEEPER_RELAY_URL",old);}
    }

    // Same dev-server and simulated Discord as the report tests. Check
    // what the destination received, not just the HTTP status.
    static void SuggestionLoopback(){
        var id=ReportId.New(DateTime.UtcNow);
        const string title="Larger labels",details="Make labels easier to read.\nRemember my font size.";
        var data=new Dictionary<string,object>{{"id",id},{"consent",true},{"title",title},{"details",details}};
        var count=Messages().Count;
        var before=Connections();
        var sent=ReportSubmit.SendSuggestion(data,"0.1.0-beta.11",relay,CancellationToken.None).Result;
        Check(sent.Result==SendResult.Delivered && sent.Tokens.Count==0 && Connections()==before+1,
            "one text-only suggestion delivered: "+sent.Name+" "+sent.Code);
        var posted=Since(count);
        Check(posted.Count==1,"one suggestion post");
        if(posted.Count==1){
            var m=posted[0];
            Check((string)m["kind"]=="suggestion" && ((string)m["content"]).Contains(id),"sent to suggestions with its ID");
            Check(m["filename"]==null && m["sha256"]==null && m["type"]==null && (int)m["size"]==0,"no attachment");
            var embeds=(object[])m["embeds"];
            var description=(string)((Dictionary<string,object>)embeds.Single())["description"];
            Check(description.Contains(title+"\n\n"+details),"suggestion text preserved");
        }
        var retry=ReportSubmit.SendSuggestion(data,"0.1.0-beta.11",relay,CancellationToken.None).Result;
        Check(retry.Result==SendResult.Duplicate && retry.Sent && Messages().Count==count+1,"manual retry is idempotent");

        // The default limit is three attempts. A fourth attempt must not
        // contact Discord or tell the player their text is the problem.
        data["id"]=ReportId.New(DateTime.UtcNow);
        for(int i=0;i<3;i++){
            Control("/script","{\"status\":503}");
            var unavailable=ReportSubmit.SendSuggestion(data,"0.1.0-beta.11.1",relay,CancellationToken.None).Result;
            Check(!unavailable.Sent && unavailable.Result==SendResult.Uncertain,"failed suggestion attempt "+(i+1));
        }
        var exhausted=ReportSubmit.SendSuggestion(data,"0.1.0-beta.11.1",relay,CancellationToken.None).Result;
        Check(!exhausted.Sent && exhausted.Result==SendResult.Rejected && exhausted.Code=="too-many-tries",
            "relay reports retry limit");
        Check(exhausted.Message.Contains("limit") && exhausted.Message.Contains("Copy") && !exhausted.Message.Contains("Check the text"),
            "suggestion retry limit gives a useful next step");
        Check(Messages().Count==count+1,"no extra posts on retry exhaustion");
    }

    static void Run() {
        var core=Core("send");
        File.WriteAllText(Path.Combine(core.Logs,"crash-20261218-120000-000-42.txt"),"System.InvalidOperationException: test crash\r\n");
        // ---- Consent and configuration ----
        var bug=core.Build(new ReportDraft{Kind="bug",Title="Map marker stops",Details="It stopped turning.",Level=ReportLevel.Standard},DateTime.UtcNow);
        int before=Connections();
        bool refused=false;
        try{Send(bug,false);}catch(AggregateException e){refused=e.InnerException is InvalidOperationException;}
        catch(InvalidOperationException){refused=true;}
        Check(refused,"sending without consent is refused");
        Check(Connections()==before,"no connection without consent");
        Check(ReportSubmit.Send(bug,true,"reporter","x",null,CancellationToken.None).Result.Result==SendResult.NotConfigured,"no endpoint, no sending");
        foreach(var bad in new[]{"http://watchkeeper-reports.x.workers.dev/v1/reports","https://evil.workers.dev/v1/reports",
                "https://watchkeeper-reports.x.workers.dev.evil.com/v1/reports","https://watchkeeper-reports.x.workers.dev/v1/reports?x=1",
                "https://watchkeeper-reports.x.workers.dev/v2/reports","https://watchkeeper-reports.x.workers.dev:8443/v1/reports",""})
            Check(!ReportSubmit.Production(bad),"refused production URL "+bad);
        Check(ReportSubmit.Production("https://watchkeeper-reports.watchkeeper-app.workers.dev/v1/reports"),"Watchkeeper relay accepted");
        foreach(var other in new[]{"https://watchkeeper-reports.dirt-test.workers.dev/v1/reports","https://watchkeeper-reports.watchkeeper-app2.workers.dev/v1/reports",
                "https://watchkeeper-reports.watchkeeper-app.workers.dev.evil.com/v1/reports","https://WATCHKEEPER-REPORTS.watchkeeper-app.workers.dev/v1/reports"})
            Check(!ReportSubmit.Production(other),"other relay refused: "+other);
        Environment.SetEnvironmentVariable("WATCHKEEPER_RELAY_URL","https://example.com/v1/reports");
        Check(ReportSubmit.Endpoint("")==null,"test override only reaches 127.0.0.1");
        Environment.SetEnvironmentVariable("WATCHKEEPER_RELAY_URL",relay);
        Check(ReportSubmit.Endpoint("")==relay,"test build uses the local relay");
        Check(Connections()==before,"still no connection");

        // ---- Delivery: preview, saved file and Discord attachment are identical ----
        var previewed=bug.Contents();
        var o=Send(bug);
        Check(o.Result==SendResult.Delivered,"bug delivered: "+o.Name+" "+o.Code);
        Check(Connections()==before+1,"one connection for one send");
        Check(o.Message.Contains(bug.Id) && o.Message.Contains("was sent"),"delivered message: "+o.Message);
        var saved=Path.Combine(root,"saved.zip");
        ReporterCore.Save(bug,saved);
        var m=Messages().Last();
        Check((string)m["kind"]=="bug","bug channel");
        Check((string)m["filename"]=="Watchkeeper-Report-"+bug.Id+".zip","file name has the ID");
        Check(((string)m["content"]).Contains(bug.Id),"message has the ID");
        Check((string)m["sha256"]==Sha(bug.Zip),"Discord got the previewed bytes");
        var posted=File.ReadAllBytes(Path.Combine(Path.GetDirectoryName(root),"discord",(string)m["filename"]));
        Check(posted.SequenceEqual(bug.Zip),"attachment byte-identical to the preview's ZIP");
        Check(File.ReadAllBytes(saved).SequenceEqual(posted),"saved ZIP byte-identical to the sent ZIP");
        Check(new ReportPackage{Zip=posted}.Contents().Select(f=>f.Name+f.Text).SequenceEqual(previewed.Select(f=>f.Name+f.Text)),"attachment reads back as the preview");

        var crash=core.Build(new ReportDraft{Kind="crash",Level=ReportLevel.Basic,Crash="crash-20261218-120000-000-42.txt"},DateTime.UtcNow);
        Check(Send(crash).Result==SendResult.Delivered,"crash delivered");
        Check((string)Messages().Last()["kind"]=="crash","crash channel");
        // Older clients still submit suggestion ZIPs. Only the legacy wire
        // format is under test here, not the current reporter's choices.
        var idea=ReportPackage.Build(new ReportDraft{Kind="suggestion",Title="Fuel stations",Details="Show nearby fuel.",Level=ReportLevel.Basic},core.Sources(),null,DateTime.UtcNow);
        Check(Send(idea).Result==SendResult.Delivered,"feature delivered");
        Check((string)Messages().Last()["kind"]=="suggestion","feature channel");
        SuggestionLoopback();

        // ---- Duplicates and concurrency ----
        var count=Messages().Count;
        o=Send(bug);
        Check(o.Result==SendResult.Duplicate && o.Sent,"same report again is a duplicate");
        Check(o.Message.Contains("already received"),"duplicate message");
        var twin=core.Build(new ReportDraft{Kind="bug",Title="Map marker stops",Details="It stopped turning.",Level=ReportLevel.Standard},DateTime.UtcNow);
        Check(Send(twin).Result==SendResult.Delivered,"same words, new report: delivered");
        var many=core.Build(new ReportDraft{Kind="bug",Title="Parallel",Details="Sent five times at once.",Level=ReportLevel.Basic},DateTime.UtcNow);
        var results=Enumerable.Range(0,5).Select(_=>ReportSubmit.Send(many,true,"app","0.1.0-beta.10",relay,CancellationToken.None)).ToArray();
        Task.WaitAll(results);
        Check(results.Count(t=>t.Result.Result==SendResult.Delivered)==1,"concurrent: one delivered ("+String.Join(",",results.Select(t=>t.Result.Name))+")");
        Check(results.All(t=>t.Result.Result==SendResult.Delivered || t.Result.Result==SendResult.Pending || t.Result.Result==SendResult.Duplicate),"concurrent: others pending/duplicate");
        Check(Messages().Count==count+2,"concurrent: posted once");

        // ---- Ambiguous Discord delivery ----
        Control("/script","{\"save\":true,\"status\":500}");
        var amb=core.Build(new ReportDraft{Kind="bug",Title="Ambiguous",Details="Discord saved it but answered 500.",Level=ReportLevel.Basic},DateTime.UtcNow);
        o=Send(amb);
        Check(o.Result==SendResult.Uncertain,"saved+500 is uncertain: "+o.Name);
        Check(o.Message.Contains("couldn't confirm") && o.Message.Contains("save the ZIP"),"uncertain message");
        o=Send(amb);
        Check(o.Result==SendResult.Delivered,"retry delivered");
        Check(((string)Messages().Last()["content"]).Contains("(resent)"),"retry marked resent");
        Control("/script","{\"status\":503}");
        var down=core.Build(new ReportDraft{Kind="bug",Title="Discord down",Details="503.",Level=ReportLevel.Basic},DateTime.UtcNow);
        Check(Send(down).Result==SendResult.Uncertain,"Discord 5xx is uncertain");
        Control("/script","{\"status\":429,\"body\":{\"retry_after\":40,\"global\":false}}");
        var busy=core.Build(new ReportDraft{Kind="bug",Title="Rate limited",Details="429.",Level=ReportLevel.Basic},DateTime.UtcNow);
        o=Send(busy);
        Check(o.Result==SendResult.Unavailable && o.RetryAfter==40,"Discord 429 is unavailable with a wait");

        // ---- Limits, switch and protocol ----
        Control("/env","{\"SOURCE_HOUR\":\"0\"}");
        o=Send(core.Build(new ReportDraft{Kind="bug",Title="Source",Details="limit",Level=ReportLevel.Basic},DateTime.UtcNow));
        Check(o.Result==SendResult.Limited && o.Code=="source","per-source limit: "+o.Name+" "+o.Code);
        Check(o.Message.Contains("several reports recently") && o.Message.Contains("save the ZIP"),"source limit message: "+o.Message);
        Control("/env","{\"SOURCE_HOUR\":\"100\",\"DAILY_LIMIT\":\"0\"}");
        o=Send(core.Build(new ReportDraft{Kind="bug",Title="Daily",Details="limit",Level=ReportLevel.Basic},DateTime.UtcNow));
        Check(o.Result==SendResult.Limited && o.Code=="daily","daily limit");
        Check(o.Message.Contains("tomorrow"),"daily message: "+o.Message);
        Control("/env","{\"DAILY_LIMIT\":\"150\",\"RELAY_ENABLED\":\"false\"}");
        o=Send(core.Build(new ReportDraft{Kind="bug",Title="Off",Details="switch",Level=ReportLevel.Basic},DateTime.UtcNow));
        Check(o.Result==SendResult.Unavailable,"emergency switch");
        Check(o.Message.Contains("isn't available right now") && o.Message.Contains("save the ZIP"),"switch message");
        Control("/env","{\"RELAY_ENABLED\":\"true\",\"PROTOCOLS\":\"2\"}");
        o=Send(core.Build(new ReportDraft{Kind="bug",Title="Old",Details="protocol",Level=ReportLevel.Basic},DateTime.UtcNow));
        Check(o.Result==SendResult.Unsupported && o.Message.Contains("Update Watchkeeper"),"unsupported protocol");
        Control("/env","{\"PROTOCOLS\":\"1\",\"MAX_UPLOAD_BYTES\":\"1024\"}");
        o=Send(core.Build(new ReportDraft{Kind="bug",Title="Big",Details="relay cap lowered",Level=ReportLevel.Standard},DateTime.UtcNow));
        Check(o.Result==SendResult.TooLarge,"relay's lower cap is honoured");
        Control("/env","{\"MAX_UPLOAD_BYTES\":\"524288\"}");
        before=Connections();
        var huge=new ReportPackage{Id="WK-261218-AAAAAA",FileName="x.zip",Zip=new byte[ReportSubmit.MaxUploadBytes+1]};
        Check(Send(huge).Result==SendResult.TooLarge,"too large is refused locally");
        Check(Connections()==before,"too large: no connection");
        Check(ReportSubmit.MaxUploadBytes==512*1024,"sending limit is 512 KB");
        var big=Send(huge).Message;
        Check(big.Contains("Nothing was removed") && big.Contains("save the ZIP"),"too large: nothing removed, save offered");
        var over=ReportSubmit.OversizeMessage(600*1024);
        Check(over.Contains("600 KB") && over.Contains("Nothing was removed") && over.Contains("Save the ZIP"),"preview explains an oversized report");

        // ---- No relay, odd replies ----
        Check(Send(bug,true,"http://127.0.0.1:1024/v1/reports").Result==SendResult.NoConnection,"relay unreachable");
        var html=new Canned(r=>Reply(429,"<html>Error 1027</html>","text/html"));
        Check(Send(bug,true,null,html).Result==SendResult.Limited,"Cloudflare 1027 page is limited");
        Check(Send(bug,true,null,new Canned(r=>Reply(503,"<html>down</html>","text/html"))).Result==SendResult.Unavailable,"HTML 503 unavailable");
        Check(Send(bug,true,null,new Canned(r=>Reply(200,"<html>ok</html>","text/html"))).Result==SendResult.Unavailable,"HTML 200 is not delivered");
        Check(Send(bug,true,null,new Canned(r=>Reply(200,"{\"result\":\"delivered\",\"reportId\":\"WK-261218-ZZZZZZ\"}"))).Result==SendResult.Unavailable,"other report's ID is not delivered");
        Check(Send(bug,true,null,new Canned(r=>Reply(502,"{\"result\":\"delivered\"}"))).Result==SendResult.Unavailable,"delivered needs 200");
        Check(Send(bug,true,null,new Canned(r=>Reply(200,"{\"result\":\"teleported\"}"))).Result==SendResult.Unavailable,"unknown result");
        var redirect=new Canned(r=>{var x=Reply(302,"");x.Headers.Location=new Uri("https://example.com/");return x;});
        Check(Send(bug,true,null,redirect).Result==SendResult.Unavailable && redirect.Calls==1,"redirect not followed");
        Check(Send(bug,true,null,new Canned(r=>Reply(200,"{\"result\":\"delivered\",\"x\":\""+new string('a',20000)+"\"}"))).Result!=SendResult.Delivered,"oversized reply");
        var seen=new Canned(r=>{
            Check(r.Content.ReadAsByteArrayAsync().Result.SequenceEqual(bug.Zip),"request body is the ZIP");
            Check(r.Headers.GetValues("Watchkeeper-Report-Sha256").Single()==Sha(bug.Zip),"hash header");
            Check(r.Headers.GetValues("Watchkeeper-Protocol").Single()=="1","protocol header");
            Check(r.Headers.GetValues("Watchkeeper-Client").Single()=="reporter/0.1.0-beta.10","client header");
            Check(r.Content.Headers.ContentType.MediaType=="application/zip","content type");
            return Reply(200,"{\"protocol\":1,\"result\":\"delivered\",\"reportId\":\""+bug.Id+"\",\"retryAfterSeconds\":null,\"future\":{\"a\":1}}");
        });
        Check(Send(bug,true,null,seen).Result==SendResult.Delivered,"unknown fields ignored");

        Screenshots(core);

        // ---- Messages ----
        foreach(SendResult r in Enum.GetValues(typeof(SendResult))) {
            var text=new SendOutcome{Result=r,ReportId=bug.Id}.Message;
            Check(text.Length>10,"message for "+r);
            if(r!=SendResult.Delivered && r!=SendResult.Duplicate && r!=SendResult.Pending)
                Check(text.Contains("save the ZIP"),"failure points to saving: "+r);
        }
    }

    // A screenshot-like picture: noise makes it realistic to compress.
    static ReportScreenshot Picture(int w,int h,int seed) {
        var rng=new Random(seed);
        using(var b=new Bitmap(w,h)) {
            using(var g=Graphics.FromImage(b)) {
                g.Clear(Color.FromArgb(9,24,32));
                for(int i=0;i<300;i++)using(var brush=new SolidBrush(Color.FromArgb(rng.Next(256),rng.Next(256),rng.Next(256))))
                    g.FillRectangle(brush,rng.Next(w),rng.Next(h),rng.Next(8,200),rng.Next(8,120));
                g.DrawString("Watchkeeper test "+seed,new Font(FontFamily.GenericSansSerif,28f),Brushes.White,40,40);
            }
            return ReportImages.FromImage(b);
        }
    }
    static List<Dictionary<string,object>> Since(int count) { return Messages().Skip(count).ToList(); }

    static void Screenshots(ReporterCore core) {
        Control("/env","{\"MAX_UPLOAD_BYTES\":\"524288\",\"DAILY_LIMIT\":\"150\",\"IMAGE_DAILY_LIMIT\":\"300\"}");
        Func<string,int,ReportPackage> build=(title,n)=>{
            var d=new ReportDraft{Kind="bug",Title=title,Details="With screenshots.",Level=ReportLevel.Basic};
            for(int i=0;i<n;i++)d.Screenshots.Add(Picture(1600,900,title.GetHashCode()+i));
            return core.Build(d,DateTime.UtcNow);
        };
        // ---- Consent covers screenshots too ----
        var p=build("Three screenshots",3);
        var session=new ReportSendSession(p,"reporter","0.1.0-beta.10",relay);
        int before=Connections();
        bool refused=false;
        try{session.Run(false,CancellationToken.None).Wait();}catch(AggregateException e){refused=e.InnerException is InvalidOperationException;}
        catch(InvalidOperationException){refused=true;}
        Check(refused && Connections()==before,"screenshots: nothing sent without consent");
        bool shotRefused=false;
        try{ReportSubmit.SendScreenshot(p,1,"x",false,"app","1",relay,CancellationToken.None).Wait();}
        catch(AggregateException e){shotRefused=e.InnerException is InvalidOperationException;}
        catch(InvalidOperationException){shotRefused=true;}
        Check(shotRefused,"a screenshot alone can't be sent without consent");

        // ---- The report, then each screenshot, byte-identical ----
        int count=Messages().Count;
        var text=session.Run(true,CancellationToken.None).Result;
        Check(session.Complete,"three screenshots: complete ("+text+")");
        Check(text.Contains("with all 3 screenshots") && text.Contains(p.Id),"complete message: "+text);
        var got=Since(count);
        Check(got.Count==4,"report + 3 screenshot messages: "+got.Count);
        Check((string)got[0]["sha256"]==Sha(p.Zip),"report bytes as previewed");
        for(int i=0;i<3 && got.Count==4;i++) {
            Check((string)got[i+1]["sha256"]==p.Screenshots[i].Sha256,"screenshot "+(i+1)+" byte-identical to the preview");
            Check((string)got[i+1]["filename"]==p.Id+"-screenshot-"+(i+1)+".jpg","screenshot "+(i+1)+" file name");
            Check((string)got[i+1]["type"]=="image/jpeg","screenshot "+(i+1)+" is image/jpeg");
            Check(((string)got[i+1]["content"]).Contains("Screenshot "+(i+1)+" of 3"),"screenshot "+(i+1)+" caption");
        }
        Check(((string)got[0]["content"]).Contains("Screenshots: 3"),"report message mentions screenshots");
        Check(Connections()==before+4,"one connection per item ("+(Connections()-before)+")");
        // The sent ZIP has no images; report.json lists them; the saved ZIP has them all.
        var sent=new ReportPackage{Zip=p.Zip}.Contents();
        Check(sent.All(f=>!f.Name.StartsWith("screenshots/")),"sent ZIP holds no images");
        var index=(Dictionary<string,object>)json.DeserializeObject(sent[0].Text);
        var listed=((object[])index["screenshots"]).Cast<Dictionary<string,object>>().ToList();
        Check(listed.Count==3 && (string)listed[2]["name"]=="screenshot-3.jpg" && (string)listed[0]["sha256"]==p.Screenshots[0].Sha256,"report.json lists the screenshots");
        var savedPath=Path.Combine(root,"with-shots.zip");
        ReporterCore.Save(p,savedPath);
        using(var z=new ZipArchive(File.OpenRead(savedPath),ZipArchiveMode.Read)) {
            for(int i=0;i<3;i++) {
                var e=z.GetEntry("screenshots/screenshot-"+(i+1)+".jpg");
                byte[] bytes=null;
                if(e!=null)using(var st=e.Open())using(var m=new MemoryStream()){st.CopyTo(m);bytes=m.ToArray();}
                Check(bytes!=null && bytes.SequenceEqual(p.Screenshots[i].Jpeg),"saved ZIP has screenshot "+(i+1));
            }
            var report=z.GetEntry("report.json");
            using(var r=new StreamReader(report.Open()))Check(r.ReadToEnd()==sent[0].Text,"saved ZIP has the same report.json");
            Check(z.Entries.Count==sent.Count+3,"saved ZIP = sent files + screenshots");
        }
        // Sending again: nothing new is posted.
        count=Messages().Count;
        session.Run(true,CancellationToken.None).Wait();
        Check(Messages().Count==count,"complete session posts nothing more");

        // ---- Partial delivery and retrying only the failed screenshot ----
        var q=build("Partial delivery",3);
        var s2=new ReportSendSession(q,"app","0.1.0-beta.10",relay);
        count=Messages().Count;
        Control("/script","{}");
        Control("/script","{}");
        Control("/script","{\"status\":400}");
        text=s2.Run(true,CancellationToken.None).Result;
        Check(s2.ReportArrived && !s2.Complete,"diagnostics arrived, a screenshot didn't");
        Check(s2.Shots[0].Sent && !s2.Shots[1].Sent && s2.Shots[2].Sent,"only screenshot 2 failed");
        Check(text.Contains("was sent, but 1 screenshot didn't arrive") && text.Contains("screenshot 2") && text.Contains("Try again"),"partial message: "+text);
        Check(text.Contains("ZIP"),"partial message mentions the saved ZIP");
        Check(Since(count).Count==3,"report + 2 screenshots posted");
        count=Messages().Count;
        text=s2.Run(true,CancellationToken.None).Result;
        Check(s2.Complete,"retry completes ("+text+")");
        got=Since(count);
        Check(got.Count==1 && (string)got[0]["sha256"]==q.Screenshots[1].Sha256,"retry sent only screenshot 2, not the report");

        // ---- Expired tokens: the report is asked again (not posted), fresh token ----
        var x=build("Token expiry",2);
        var s3=new ReportSendSession(x,"reporter","0.1.0-beta.10",relay);
        Control("/script","{}");
        Control("/script","{}");
        Control("/script","{\"status\":400}");
        s3.Run(true,CancellationToken.None).Wait();
        Check(s3.ReportArrived && !s3.Shots[1].Sent,"setup: screenshot 2 failed");
        Control("/clock","{\"offset\":3720000}");   // 62 minutes later, on the relay
        text=s3.Run(true,CancellationToken.None).Result;
        Check(!s3.Complete && s3.Shots[1].Code=="token-expired","old token refused as expired: "+s3.Shots[1].Name+" "+s3.Shots[1].Code);
        Check(text.Contains("upload permission expired"),"expiry explained: "+text);
        count=Messages().Count;
        text=s3.Run(true,CancellationToken.None).Result;
        Check(s3.Complete,"fresh token sends it ("+text+")");
        got=Since(count);
        Check(got.Count==1 && (string)got[0]["sha256"]==x.Screenshots[1].Sha256,"report not posted again; screenshot 2 sent");
        Control("/clock","{\"offset\":0}");
        // The client also refreshes tokens itself once they are near expiry.
        var y=build("Client clock",1);
        var s4=new ReportSendSession(y,"reporter","0.1.0-beta.10",relay);
        Control("/script","{}");
        Control("/script","{\"status\":400}");
        s4.Run(true,CancellationToken.None).Wait();
        s4.Clock=()=>DateTime.UtcNow.AddMinutes(61);
        before=Connections();
        s4.Run(true,CancellationToken.None).Wait();
        Check(s4.Complete && Connections()==before+2,"expired locally: report asked again, then the screenshot");

        // ---- Limits apply to screenshots ----
        Control("/env","{\"IMAGE_DAILY_LIMIT\":\"0\"}");
        var z2=build("Image cap",1);
        var s5=new ReportSendSession(z2,"reporter","0.1.0-beta.10",relay);
        text=s5.Run(true,CancellationToken.None).Result;
        Check(s5.ReportArrived && s5.Shots[0].Result==SendResult.Limited && s5.Shots[0].Code=="daily","image daily cap: "+s5.Shots[0].Name+" "+s5.Shots[0].Code);
        Check(text.Contains("as many screenshots as it can today"),"image cap explained: "+text);
        Control("/env","{\"IMAGE_DAILY_LIMIT\":\"300\",\"SOURCE_ATTEMPTS_HOUR\":\"0\"}");
        text=s5.Run(true,CancellationToken.None).Result;
        Check(!s5.Complete && s5.Shots[0].Result==SendResult.Limited,"per-source attempts cover screenshots");
        Control("/env","{\"SOURCE_ATTEMPTS_HOUR\":\"500\"}");
        text=s5.Run(true,CancellationToken.None).Result;
        Check(s5.Complete,"then it is sent ("+text+")");

        // ---- Text limit and odd replies ----
        before=Connections();
        var wordy=new ReportPackage{Id="WK-261218-AAAAAB",FileName="x.zip",Zip=new byte[1000],TextBytes=ReportSubmit.MaxTextBytes+1};
        Check(Send(wordy).Result==SendResult.TooLarge && Connections()==before,"over 1.5 MB of text: refused locally");
        var msg=ReportSubmit.OversizeMessage(wordy);
        Check(msg!=null && msg.Contains("1.5 MB") && msg.Contains("Nothing was removed"),"text limit explained: "+msg);
        Check(ReportSubmit.OversizeMessage(p)==null,"normal report fits");
        var shotSeen=new Canned(r=>{
            Check(r.RequestUri.AbsolutePath=="/v1/screenshots" && r.RequestUri.Host=="127.0.0.1" && !r.RequestUri.ToString().Contains(p.Id),"screenshot URL from the configured relay, no ID in it");
            Check(r.Headers.GetValues("Watchkeeper-Report-Id").Single()==p.Id && r.Headers.GetValues("Watchkeeper-Screenshot").Single()=="2","report ID and number in headers");
            Check(r.Content.ReadAsByteArrayAsync().Result.SequenceEqual(p.Screenshots[1].Jpeg),"screenshot body is the previewed image");
            Check(r.Headers.GetValues("Watchkeeper-Screenshot-Sha256").Single()==p.Screenshots[1].Sha256,"screenshot hash header");
            Check(r.Headers.GetValues("Watchkeeper-Upload-Token").Single()==new string('t',43),"token header");
            Check(r.Content.Headers.ContentType.MediaType=="image/jpeg","screenshot content type");
            return Reply(200,"{\"result\":\"delivered\",\"reportId\":\""+p.Id+"\",\"screenshot\":2}");
        });
        Check(ReportSubmit.SendScreenshot(p,2,new string('t',43),true,"app","1",relay,CancellationToken.None,shotSeen).Result.Result==SendResult.Delivered,"screenshot request shape");
        Check(ReportSubmit.SendScreenshot(p,2,"t",true,"app","1",relay,CancellationToken.None,
            new Canned(r=>Reply(200,"{\"result\":\"delivered\",\"reportId\":\""+p.Id+"\",\"screenshot\":3}"))).Result.Result==SendResult.Unavailable,"reply about another screenshot is not delivered");
        Check(ReportSubmit.SendScreenshot(p,2,"t",true,"app","1",relay,CancellationToken.None,
            new Canned(r=>Reply(200,"{\"result\":\"delivered\",\"reportId\":\""+p.Id+"\"}"))).Result.Result==SendResult.Unavailable,"reply without the screenshot number is not delivered");
        var tokens=ReportSubmit.Interpret(200,"{\"result\":\"delivered\",\"reportId\":\""+p.Id+"\",\"screenshotTokens\":[{\"n\":1,\"token\":\""+new string('a',43)+
            "\"},{\"n\":9,\"token\":\""+new string('b',43)+"\"},{\"n\":2,\"token\":\"short\"}],\"tokenExpiresInSeconds\":3600}",p.Id,0);
        Check(tokens.Tokens.Count==1 && tokens.Tokens.ContainsKey(1) && tokens.TokenSeconds==3600,"only well-formed tokens are kept");
        Check(ReportSubmit.Interpret(429,"{\"result\":\"limited\",\"reportId\":\""+p.Id+"\",\"screenshotTokens\":[{\"n\":1,\"token\":\""+new string('a',43)+"\"}]}",p.Id,0).Tokens.Count==0,
            "tokens only with a delivered report");
    }

    static int Main(string[] args) {
        Suggestions();
        if(args.Length==1 && args[0]=="--suggestions-only"){
            Console.WriteLine("Text-only suggestions: "+(checks-failures)+"/"+checks+" passed.");
            return failures==0?0:1;
        }
        if(args.Length<2){Console.Error.WriteLine("TestSubmit <relay folder> <output folder>");return 2;}
        var output=Path.GetFullPath(args[1]);
        root=Path.Combine(output,"work");
        Directory.CreateDirectory(root);
        var info=new ProcessStartInfo("node","\""+Path.Combine(args[0],"test","dev-server.mjs")+"\" \""+Path.Combine(output,"discord")+"\""){
            UseShellExecute=false,RedirectStandardOutput=true,RedirectStandardError=true,CreateNoWindow=true};
        using(var server=Process.Start(info)) {
            server.ErrorDataReceived+=(s,e)=>{};
            server.BeginErrorReadLine();
            try {
                var line=server.StandardOutput.ReadLine();
                var start=(Dictionary<string,object>)json.DeserializeObject(line);
                relay=(string)start["relay"];
                control=(int)start["control"];
                Environment.SetEnvironmentVariable("WATCHKEEPER_RELAY_URL",relay);
                // Every test send comes from 127.0.0.1; the per-source limit
                // has its own check below, so it is raised for the rest.
                Control("/env","{\"SOURCE_HOUR\":\"100\",\"SOURCE_DAY\":\"500\",\"SOURCE_ATTEMPTS_HOUR\":\"500\",\"SOURCE_ATTEMPTS_DAY\":\"2000\"}");
                Run();
            } catch(Exception e) { failures++; Console.Error.WriteLine("FAIL "+e); }
            finally {
                try{Control("/stop");}catch(Exception){}
                if(!server.WaitForExit(5000))server.Kill();
            }
        }
        Console.WriteLine(failures==0?"Report sending tests passed: "+checks+" checks.":failures+" of "+checks+" sending checks failed.");
        return failures==0?0:1;
    }
}
