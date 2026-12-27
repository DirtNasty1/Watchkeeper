using System;
using System.IO;
using System.Linq;
using System.Text;
using System.Collections.Generic;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using System.Runtime.InteropServices;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows;
using System.Windows.Media;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;

// The virtual app origin serves local data. ReleaseFeed handles explicit
// GitHub checks separately. The WebView never navigates to a remote page.
internal static class Voyage
{
    static readonly JavaScriptSerializer Json = new JavaScriptSerializer();
    internal static readonly GameLauncher Launcher = new GameLauncher();
    static readonly DateTime Epoch = new DateTime(1970,1,1,0,0,0,DateTimeKind.Utc);
    static readonly string Root = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),"AppData","Local","Voyage","Saved");
    // Diagnostics only. Save and live readings also work without a Steam install.
    static readonly string Game = LocateGame();
    static string GameBinaryFolder(string outer) {
        if (String.IsNullOrWhiteSpace(outer) || !Regex.IsMatch(outer, @"^[A-Za-z]:[\\/]")) return null;
        try {
            var bin = Path.Combine(outer,@"Voyage\Binaries\Win64");
            if (File.Exists(Path.Combine(bin,"VoyageSteam-Win64-Shipping.exe"))) return bin;
        } catch (ArgumentException) {} catch (IOException) {} catch (NotSupportedException) {}
        return null;
    }
    static string LocateGame() {
        string custom = Environment.GetEnvironmentVariable("WATCH_GAME");
        if (!String.IsNullOrWhiteSpace(custom)) return GameBinaryFolder(custom);
        var roots = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        try {
            var steam = Microsoft.Win32.Registry.GetValue(
                @"HKEY_CURRENT_USER\Software\Valve\Steam","SteamPath",null) as string;
            if (!String.IsNullOrWhiteSpace(steam)) roots.Add(steam);
        } catch (System.Security.SecurityException) {} catch (UnauthorizedAccessException) {} catch (IOException) {}
        foreach (var name in new[]{"ProgramFiles(x86)","ProgramW6432","ProgramFiles"}) {
            var folder = Environment.GetEnvironmentVariable(name);
            if (!String.IsNullOrWhiteSpace(folder)) roots.Add(Path.Combine(folder,"Steam"));
        }
        foreach (var root in roots.ToArray()) {
            if (!Regex.IsMatch(root, @"^[A-Za-z]:[\\/]")) continue;
            try {
                var index = new FileInfo(Path.Combine(root,@"steamapps\libraryfolders.vdf"));
                if (!index.Exists || index.Length>2097152) continue;
                foreach (Match m in Regex.Matches(File.ReadAllText(index.FullName),
                    @"""path""\s+""([^""]+)""",RegexOptions.IgnoreCase))
                    roots.Add(m.Groups[1].Value.Replace(@"\\",@"\"));
            } catch (IOException) {} catch (UnauthorizedAccessException) {} catch (ArgumentException) {} catch (NotSupportedException) {}
        }
        foreach (var root in roots) {
            var bin = GameBinaryFolder(root + @"\steamapps\common\Voyage");
            if (bin!=null) return bin;
        }
        return null;
    }
    static readonly string Feed = Path.Combine(Root,"watchkeeper.json");
    static long Time(DateTime t) { return (long)(t-Epoch).TotalMilliseconds; }
    public class Slot {
        public string id,tag,label;
        public long at,size;
        [ScriptIgnore] public string path;
    }
    public static List<Slot> Slots(){
        var list = new List<Slot>();
        var folder = Path.Combine(Root,"SaveGames");
        if(!Directory.Exists(folder)) return list;
        foreach(var dir in new[]{folder}.Concat(Directory.GetDirectories(folder))){
            if ((File.GetAttributes(dir)&FileAttributes.ReparsePoint)!=0) continue;
            foreach(var file in Directory.EnumerateFiles(dir,"*.sav")){
                var m=Regex.Match(Path.GetFileName(file),@"(?:^|_)(AutoSave_)?([0-9]{1,7})\.sav$",RegexOptions.IgnoreCase);
                if(!m.Success) continue;
                var f=new FileInfo(file);
                if(!f.Exists || (f.Attributes&FileAttributes.ReparsePoint)!=0) continue;
                string id;
                using(var hash=SHA256.Create())
                    id=BitConverter.ToString(hash.ComputeHash(Encoding.UTF8.GetBytes(file)),0,7).Replace("-","").ToLowerInvariant();
                var at=Time(f.LastWriteTimeUtc);
                list.Add(new Slot{path=file,id=id,at=at,size=f.Length,tag=id+"-"+at+"-"+f.Length,
                  label=m.Groups[1].Success?"Autosave":"Manual "+(Int32.Parse(m.Groups[2].Value)+1)});
            }
        }
        return list.OrderByDescending(x=>x.at).ToList();
    }
    public static byte[] Save(string tag){
        var slot=Slots().FirstOrDefault(x=>x.tag==tag);
        if(slot==null || slot.size<32 || slot.size>192*1024*1024) return null;
        byte[] b;
        using(var s=new FileStream(slot.path,FileMode.Open,FileAccess.Read,FileShare.ReadWrite|FileShare.Delete)){
            if(s.Length!=slot.size) return null;
            using(var r=new BinaryReader(s)) b=r.ReadBytes((int)slot.size);
        }
        return b.Length==slot.size && Time(File.GetLastWriteTimeUtc(slot.path))==slot.at ? b : null;
    }
    public class Point3 { public double? x,y,z,yaw; }
    public class Signal {
        public double at;
        public double? seq {get;set;}
        public Point3 player,boat;
        public object runner {get;set;}
        public string session {get;set;}
        public object vessel {get;set;}
        public object quests {get;set;}
        public object sunZ {get;set;}
        public object moonZ {get;set;}
        public object gameTime {get;set;}
    }
    // State and live requests both run on the WebView dispatcher. Share the
    // latest successful read and keep the last sequence even on the title screen.
    static Signal latest,current;
    static long latestWrite;
    static double latestSource;
    static byte[] lastBytes,liveBytes;
    static readonly byte[] NullJson=Encoding.UTF8.GetBytes("null");
    static bool Fresh(long now,double at){return Math.Abs(now-at)<5500;}
    static Point3 Normalize(Point3 p){
        if(p==null || !p.x.HasValue || !p.y.HasValue || !(Math.Abs(p.x.Value)<200000000) || !(Math.Abs(p.y.Value)<200000000)) return null;
        return new Point3{x=p.x/10000,y=p.y/10000,z=p.z/100,yaw=p.yaw};
    }
    // Parse the optional truck separately so a bad field cannot discard a good player or barge reading.
    static double? RunnerNumber(Dictionary<string,object> data,string key){
        object value;
        if(!data.TryGetValue(key,out value) || !(value is int || value is long || value is decimal || value is double)) return null;
        double n=Convert.ToDouble(value);
        return Double.IsNaN(n) || Double.IsInfinity(n) ? (double?)null : n;
    }
    static object NormalizeRunner(object raw){
        var data=raw as Dictionary<string,object>;
        if(data==null) return null;
        var point=Normalize(new Point3{x=RunnerNumber(data,"x"),y=RunnerNumber(data,"y"),
            z=RunnerNumber(data,"z"),yaw=RunnerNumber(data,"yaw")});
        if(point==null) return null;
        return new {point.x,point.y,point.z,point.yaw,speed=RunnerNumber(data,"speed")};
    }
    static void ReadFeed(long now){
        var file=new FileInfo(Feed);
        if(!file.Exists || (file.Attributes&FileAttributes.ReparsePoint)!=0) return;
        long count=file.Length,ticks=file.LastWriteTimeUtc.Ticks;
        long write=(ticks-Epoch.Ticks)/TimeSpan.TicksPerMillisecond;
        if(count<2 || count>524288 || !Fresh(now,write)) return;
        byte[] bytes;
        using(var stream=new FileStream(Feed,FileMode.Open,FileAccess.Read,FileShare.ReadWrite|FileShare.Delete)){
            if(stream.Length!=count) return;
            using(var reader=new BinaryReader(stream)) bytes=reader.ReadBytes((int)count);
        }
        // Lua rewrites the file in place. Retain the last good signal if
        // this read crossed a write, and retry on the next request.
        file.Refresh();
        if(bytes.Length!=count || !file.Exists || file.Length!=count || file.LastWriteTimeUtc.Ticks!=ticks) return;
        if(lastBytes!=null && lastBytes.SequenceEqual(bytes)) return;
        var s=Json.Deserialize<Signal>(Encoding.UTF8.GetString(bytes));
        if(s==null || !Fresh(now,s.at*1000)) return;
        if(s.seq.HasValue){
            double seq=s.seq.Value;
            if(!(seq>0 && seq<=9007199254740991d && seq==Math.Truncate(seq))) return;
        }
        s.player=Normalize(s.player); s.boat=Normalize(s.boat); s.runner=NormalizeRunner(s.runner);
        var p=s.player;
        if(p==null) return;
        lastBytes=bytes;
        if(latest!=null && Fresh(now,latestWrite)){
            if(write<latestWrite) return;
            if(s.seq.HasValue && latest.seq.HasValue && s.session==latest.session &&
               s.seq.Value<=latest.seq.Value) return;
        }
        latestSource=s.at*1000;
        // Legacy files contain epoch seconds only. The sequenced bridge can
        // write several frames in one second, so expose millisecond UTC time.
        s.at=s.seq.HasValue ? write : latestSource;
        if(s.seq.HasValue && latest!=null && s.session==latest.session &&
           Fresh(now,latest.at) && s.at<=latest.at) s.at=latest.at+1;
        latest=s;
        latestWrite=write;
        current=(s.boat==null && s.runner==null && p.x==0 && p.y==0 && p.z==0 && p.yaw==0)?null:s;
        liveBytes=null;
    }
    static Signal Live(){
        long now=Time(DateTime.UtcNow);
        try{ReadFeed(now);}catch(Exception){ /* Retry partial writes on the next poll. */ }
        return current!=null && Fresh(now,latestWrite) && Fresh(now,latestSource) &&
            Fresh(now,current.at) ? current : null;
    }
    public static byte[] LiveJson(){
        var sample=Live();
        if(sample==null) return NullJson;
        if(liveBytes==null) liveBytes=Encoding.UTF8.GetBytes(Json.Serialize(sample));
        return liveBytes;
    }
    // The inventory file is read only on the slower state poll. Keep a
    // complete snapshot through short writes, without extending either clock.
    static Dictionary<string,object> cargo;
    static long cargoWrite;
    static double cargoSource;
    static bool RecentCargo(long now,double at){return Math.Abs(now-at)<8000;}
    static bool InventoryArray(Dictionary<string,object> data,string field){
        object list;
        return data.TryGetValue(field,out list) && list is System.Collections.IList;
    }
    static object Inventory(Signal live){
        if(live==null || String.IsNullOrWhiteSpace(live.session)) return cargo=null;
        long now=Time(DateTime.UtcNow);
        if(cargo!=null && ((string)cargo["session"]!=live.session ||
           !RecentCargo(now,cargoWrite) || !RecentCargo(now,cargoSource))) cargo=null;
        try{
            var file=new FileInfo(Path.Combine(Path.GetDirectoryName(Feed),"watchkeeper-inventory.json"));
            if(!file.Exists || (file.Attributes&FileAttributes.ReparsePoint)!=0) return cargo=null;
            long count=file.Length,ticks=file.LastWriteTimeUtc.Ticks;
            long write=(ticks-Epoch.Ticks)/TimeSpan.TicksPerMillisecond;
            if(count>1048576 || !RecentCargo(now,write)) return cargo=null;
            if(count<2) return cargo;
            byte[] bytes;
            using(var stream=new FileStream(file.FullName,FileMode.Open,FileAccess.Read,FileShare.ReadWrite|FileShare.Delete)){
                if(stream.Length!=count) return cargo;
                using(var reader=new BinaryReader(stream)) bytes=reader.ReadBytes((int)count);
            }
            file.Refresh();
            if(!file.Exists) return cargo=null;
            if(bytes.Length!=count || file.Length!=count || file.LastWriteTimeUtc.Ticks!=ticks) return cargo;
            var data=Json.DeserializeObject(Encoding.UTF8.GetString(bytes)) as Dictionary<string,object>;
            object session,at,aboard;
            if(data==null || !data.TryGetValue("session",out session) || (session as string)!=live.session ||
               !data.TryGetValue("at",out at) || !(at is int || at is long) ||
               !(InventoryArray(data,"backpack") || InventoryArray(data,"boxes") ||
                 (data.TryGetValue("aboard",out aboard) && aboard is bool))) return cargo=null;
            double source=Convert.ToDouble(at)*1000;
            if(!RecentCargo(now,source)) return cargo=null;
            if(cargo!=null && source<cargoSource) return cargo;
            cargoSource=source;
            cargoWrite=write;
            cargo=data;
        }catch(FileNotFoundException){cargo=null;}
         catch(DirectoryNotFoundException){cargo=null;}
         catch(Exception){ /* A partial inventory must not interrupt live navigation. */ }
        return cargo;
    }
    public static string State(Action<string> observeGame=null){
        var live=Live();
        var d=new {game=Game!=null,loader=Game!=null && File.Exists(Path.Combine(Game,@"ue4ss\UE4SS.dll")),
            bridge=Game!=null && File.Exists(Path.Combine(Game,@"ue4ss\Mods\Watchkeeper\Scripts\main.lua")),failed=false};
        List<Slot> slots;
        try{slots=Slots();}catch(IOException){slots=new List<Slot>();}
        var status=Launcher.Status();
        if(observeGame!=null)observeGame(status);
        return Json.Serialize(new {app="watchkeeper",slots=slots,live=live,inventory=Inventory(live),diagnostic=d,
            gameStatus=status});
    }
}

// The temporary copy that swaps files must be able to run without loading
// the WebView assemblies in the installation directory.
internal static class Entry {
    [STAThread] public static void Main(string[] args) {
        // Console modes are used by scripts and tests: record, never prompt.
        bool console=args.Length==1 && (args[0]=="--state" || args[0]=="--update-info");
        CrashLog.Install(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Watchkeeper","Logs"),args,!console);
        if(UpdateSwap.TryApply(args)) return;
        if(!console) PrepareReporter();
        Watchkeeper.RunApplication(args);
    }
    // Before any WPF or WebView2 code runs, so that a later startup crash
    // can still offer the reporter. Failures are logged, never shown.
    static void PrepareReporter() {
        try {
            var exe=System.Reflection.Assembly.GetEntryAssembly().Location;
            CrashLog.Step(ReporterInstall.Ensure(exe,
                ()=>typeof(Entry).Assembly.GetManifestResourceStream(ReporterInstall.FileName),
                ReporterBuild.Sha256,BuildInfo.Version,
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),@"Programs\Watchkeeper")));
            var reporter=Path.Combine(Path.GetDirectoryName(exe),ReporterInstall.FileName);
            if(File.Exists(reporter)) CrashLog.ReporterPath=reporter;
        } catch(Exception e) {CrashLog.Step("reporter: not checked ("+e.GetType().Name+")");}
    }
}

class Watchkeeper:Window
{
    const string Origin="https://watchkeeper.invalid/";
    readonly WebView2 view=new WebView2();
    System.Diagnostics.Process gameSession;
    bool installing;
    DashboardHotkey dashboardKey;
    readonly WindowPlacement placement;
    bool waitingForGame,playing;
    int hideAttempts;
    CoreWebView2Environment env;
    readonly string home=AppDomain.CurrentDomain.BaseDirectory;
    static readonly Dictionary<string,string> types=new Dictionary<string,string>{
        {"index.html","text/html"},{"style.css","text/css"},{"app.js","text/javascript"},{"hotkey.js","text/javascript"},
        {"chart.js","text/javascript"},{"ports.js","text/javascript"},
        {"helm.js","text/javascript"},{"cargo.js","text/javascript"},{"cargo.css","text/css"},
        {"dashboard.js","text/javascript"},{"deck.js","text/javascript"},{"deck.css","text/css"},
        {"item-icons.js","text/javascript"},{"item-icons.css","text/css"},
        {"chart-skin.js","text/javascript"},{"instruments.js","text/javascript"},{"field.js","text/javascript"},{"onboard.js","text/javascript"},
        {"dark-helm.css","text/css"},{"instruments.css","text/css"},{"field.css","text/css"},{"onboard.css","text/css"},
        {"layout-grid.js","text/javascript"},{"layout.js","text/javascript"},
        {"release.js","text/javascript"},{"updates.js","text/javascript"},{"updates.css","text/css"},
        {"feedback-model.js","text/javascript"},{"feedback.js","text/javascript"},{"feedback.css","text/css"},{"report-model.js","text/javascript"},
        {"layout.css","text/css"},{"layout-panels.css","text/css"},
        {"mark.svg","image/svg+xml"},{"ship.svg","image/svg+xml"},{"voyage.js","text/javascript"}
    };
    Watchkeeper(bool automaticStart){
        waitingForGame=automaticStart;
        Title="Watchkeeper  |  The Last Caretaker";
        WindowTitleBar.Attach(this,Color.FromRgb(10,23,32),Color.FromRgb(231,241,241));
        Background=new SolidColorBrush(Color.FromRgb(9,23,31));
        MinWidth=750;MinHeight=510;Width=1380;Height=860;
        WindowStartupLocation=WindowStartupLocation.Manual;
        // Manual launches come to the front and can open maximized. Game
        // launches leave keyboard focus with the game.
        ShowActivated=!automaticStart;
        placement=new WindowPlacement(this,Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Watchkeeper","window.json"));
        Content=view;
        view.DefaultBackgroundColor=System.Drawing.Color.FromArgb(9,23,31);
        Loaded+=OnLoaded;
        Closing+=(s,e)=>{
            if(installing)e.Cancel=true;
            if(!e.Cancel && IsLoaded && !UpdateSwap.AwaitingStartup)placement.Save();
        };
        Closed+=delegate{
            try{reportClosing.Cancel();}catch(Exception){}
            if(dashboardKey!=null)dashboardKey.Dispose();
            if(gameSession!=null) gameSession.Dispose();
            view.Dispose();
        };
    }
    // Steam counts the automatically launched window as part of the game.
    // Observe just this play session, without polling or closing the game.
    void FollowSession(){
        if(gameSession!=null) return;
        try{
            int session;
            using(var self=System.Diagnostics.Process.GetCurrentProcess()) session=self.SessionId;
            foreach(string name in new[]{"VoyageSteam-Win64-Shipping","Voyage"}){
                foreach(var candidate in System.Diagnostics.Process.GetProcessesByName(name)){
                    try{
                        if(gameSession!=null || candidate.SessionId!=session || candidate.HasExited) continue;
                        candidate.Exited+=delegate{
                            CrashLog.Step("game exited");
                            if(!Dispatcher.HasShutdownStarted)
                                Dispatcher.BeginInvoke(new Action(delegate{if(IsLoaded) Close();}));
                        };
                        candidate.EnableRaisingEvents=true;
                        gameSession=candidate;
                    } catch(InvalidOperationException){} catch(System.ComponentModel.Win32Exception){}
                    finally {if(gameSession!=candidate) candidate.Dispose();}
                }
                if(gameSession!=null) return;
            }
            // The game can quit before the map has finished starting.
            CrashLog.Step("game not running; closing");
            Close();
        }catch(System.ComponentModel.Win32Exception){ /* Keep manual control if Windows denies the query. */ }
    }
    // Entries saved before autofill was turned off (Beta 9 and earlier).
    // Clears only WebView2's form autofill data: page storage (layouts, pins,
    // settings), cookies and caches are untouched. Runs on every start; when
    // there is nothing to clear it is a no-op. A runtime without this API, or
    // a failure, leaves the old entries in place and changes nothing else.
    // Not written to the startup log: it finishes at an unpredictable moment
    // and would hide the real last step of a start that fails.
    static async void ClearStoredAutofill(CoreWebView2 core){
        try{ await core.Profile.ClearBrowsingDataAsync(CoreWebView2BrowsingDataKinds.GeneralAutofill); }
        catch(Exception){ /* Older runtime or closed window: entries stay, nothing else changes. */ }
    }
    async void OnLoaded(object sender,RoutedEventArgs e){
        try{
            CrashLog.Step("starting WebView2");
            env=await CoreWebView2Environment.CreateAsync(null,Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Watchkeeper","Viewer"));
            if(!IsLoaded) return;
            CrashLog.Step("WebView2 environment ready: "+env.BrowserVersionString);
            await view.EnsureCoreWebView2Async(env);
            if(!IsLoaded) return;
            CrashLog.Step("WebView2 control ready");
            var core=view.CoreWebView2;
            dashboardKey=new DashboardHotkey(this,()=>{hideAttempts=0;view.Focus();},
                ()=>!IsLoaded || installing || UpdateSwap.AwaitingStartup,
                reason=>NotifyDashboard(reason=="conflict"?"watchkeeperHotkeyError('conflict')":"watchkeeperHotkeyError('error')"));
            core.Settings.AreHostObjectsAllowed=false;
            core.Settings.IsWebMessageEnabled=false;
            core.Settings.IsStatusBarEnabled=false;
            // Form autofill would keep what players type (Feedback drafts, search)
            // in the WebView2 profile and offer it back as suggestions.
            core.Settings.IsGeneralAutofillEnabled=false;
            core.Settings.IsPasswordAutosaveEnabled=false;
            core.NavigationStarting+=(s,a)=>{a.Cancel=a.Uri!=Origin;};
            core.NewWindowRequested+=(s,a)=>{
                a.Handled=true;
                if(!a.IsUserInitiated || !ReleaseFeed.CanOpen(a.Uri))return;
                try{
                    System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(a.Uri){UseShellExecute=true});
                }catch(Exception){ MessageBox.Show(a.Uri==ReleaseFeed.DiscordInvite?
                    "Could not open Discord. Open this invitation in your browser:\n"+ReleaseFeed.DiscordInvite:
                    ReleaseFeed.FeedbackPage(a.Uri)?
                    "Could not open GitHub. Copy your draft and paste it in Discord or on the Watchkeeper Issues page.":
                    "Could not open your browser. Visit the GitHub repository shown in Updates.","Watchkeeper"); }
            };
            core.PermissionRequested+=(s,a)=>{a.State=CoreWebView2PermissionState.Deny;};
            core.ContainsFullScreenElementChanged+=(s,a)=>placement.SetFullScreen(core.ContainsFullScreenElement);
            core.AddWebResourceRequestedFilter("*",CoreWebView2WebResourceContext.All);
            core.WebResourceRequested+=Respond;
            core.NavigationCompleted+=async (s,a)=>{
                if(!IsLoaded || core.Source!=Origin)return;
                try {
                    const string ready="typeof makeUpdateChecker==='function' && typeof window.decodeVoyage==='function' && window.watchkeeperReady===true && !!document.querySelector('#checkUpdates')";
                    CrashLog.Step("page loaded: "+(a.IsSuccess?"success":"error "+a.WebErrorStatus));
                    if(a.IsSuccess && await core.ExecuteScriptAsync(ready)=="true"){
                        CrashLog.Ready("viewer ready");
                        // Ordinary launches and failed viewer starts must not touch
                        // the game. Signal the helper before any notice or retry.
                        if(UpdateSwap.StartupComplete()) {
                            installing=true;
                            _=Dispatcher.BeginInvoke(new Action(()=>{FinishTrackingUpdate();NotifyDashboard("watchkeeperHotkeyReady()");}));
                        } else NotifyDashboard("watchkeeperHotkeyReady()");
                        return;
                    }
                } catch(Exception) { /* A closed window may already have disposed the view. */ }
                if(IsLoaded && UpdateSwap.AwaitingStartup) _=Dispatcher.BeginInvoke(new Action(Close));
            };
            core.Navigate(Origin);
            ClearStoredAutofill(core);
        }catch(Exception ex){
            CrashLog.Step("viewer failed to start: "+ex.GetType().FullName+": "+ex.Message);
            if(IsLoaded){
            if(!UpdateSwap.AwaitingStartup) CrashLog.Offer("Unable to open the chart. "+ex.Message,"","Watchkeeper","--startup",0);
            Close();
        }}
    }
    // Bug reports: the page sends the draft and its listed settings; this
    // host collects the diagnostics, removes personal details and keeps the
    // finished ZIP in memory. Saving writes exactly the previewed bytes.
    // Only SendReport and SendSuggestion use the network. A suggestion has
    // its own consent and text-only route, independent of any report preview.
    ReportPackage lastReport;
    ReportSendSession sendSession;
    // Screenshots the player captured or attached for the next preview. Held
    // here, never as file paths in the page; shown back through api/report/shot.
    readonly List<ReportScreenshot> reportShots=new List<ReportScreenshot>();
    readonly System.Threading.CancellationTokenSource reportClosing=new System.Threading.CancellationTokenSource();
    bool reportSending;
    static readonly string RelayEndpoint=ReportSubmit.Endpoint(BuildInfo.RelayUrl);
    static string ReadBody(Stream content,bool strictUtf8=false){
        if(content==null)throw new ArgumentException("The report request was empty.");
        using(var mem=new MemoryStream()){
            var buffer=new byte[8192];
            int n;
            while((n=content.Read(buffer,0,buffer.Length))>0){
                mem.Write(buffer,0,n);
                if(mem.Length>65536)throw new ArgumentException("The report draft is too long.");
            }
            return (strictUtf8?new UTF8Encoding(false,true):Encoding.UTF8).GetString(mem.ToArray());
        }
    }
    static Dictionary<string,object> ParseBody(Stream content){
        var parsed=new JavaScriptSerializer{MaxJsonLength=65536,RecursionLimit=8}.DeserializeObject(ReadBody(content)) as Dictionary<string,object>;
        if(parsed==null)throw new ArgumentException("The report request was not understood.");
        return parsed;
    }
    static string Text(Dictionary<string,object> data,string key){
        object v;
        return data.TryGetValue(key,out v) && v is string?(string)v:"";
    }
    async System.Threading.Tasks.Task<string> PreviewReport(Stream content){
        var data=ParseBody(content);
        var kind=Text(data,"kind");
        if(kind!="bug" && kind!="crash")return "{\"error\":\"Use the text-only form to send a suggestion.\"}";
        var draft=new ReportDraft{Kind=kind,Title=Text(data,"title"),Details=Text(data,"details"),
            Level=ReportDraft.ParseLevel(Text(data,"level"))};
        draft.Screenshots.AddRange(reportShots);
        object viewer;
        data.TryGetValue("viewer",out viewer);
        byte[] live=null;
        using(var s=typeof(Watchkeeper).Assembly.GetManifestResourceStream("Watchkeeper.Live.lua"))
            if(s!=null)using(var m=new MemoryStream()){s.CopyTo(m);live=m.ToArray();}
        var src=ReportSources.Current(BuildInfo.Version,BuildInfo.Repository,live,"Watchkeeper window");
        src.ReporterSha256=ReporterBuild.Sha256;
        var package=await System.Threading.Tasks.Task.Run(()=>ReportPackage.Build(draft,src,viewer as Dictionary<string,object>,DateTime.UtcNow));
        lastReport=package;
        sendSession=null;
        CrashLog.Step("report prepared: "+package.Id+" ("+package.Screenshots.Count+" screenshots)");
        var json=package.PreviewJson();
        // Reports over the sending limit say so in the preview; nothing is cut to fit.
        var oversize=RelayEndpoint!=null?ReportSubmit.OversizeMessage(package):null;
        if(oversize!=null && json.EndsWith("}",StringComparison.Ordinal))
            json=json.Substring(0,json.Length-1)+",\"oversize\":"+new JavaScriptSerializer().Serialize(oversize)+"}";
        return json;
    }
    string ShotsJson(){
        return new JavaScriptSerializer().Serialize(new {shots=reportShots.Select(x=>new {sha256=x.Sha256,width=x.Width,height=x.Height,
            bytes=x.Jpeg.Length,source=x.Source}).ToList(),max=ReportImages.MaxCount});
    }
    // Only when the player clicks Capture: the page hides the dialog first,
    // then this captures what Watchkeeper's own window shows. Nothing else.
    async System.Threading.Tasks.Task<string> CaptureShot(){
        if(reportShots.Count>=ReportImages.MaxCount)return "{\"error\":\"Attach up to 3 screenshots.\"}";
        byte[] png;
        using(var mem=new MemoryStream()){
            await view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,mem);
            png=mem.ToArray();
        }
        var shot=await System.Threading.Tasks.Task.Run(()=>ReportImages.FromBytes(png));
        shot.Source="Watchkeeper window";
        return AddShot(shot);
    }
    async System.Threading.Tasks.Task<string> AttachShot(){
        if(reportShots.Count>=ReportImages.MaxCount)return "{\"error\":\"Attach up to 3 screenshots.\"}";
        await System.Threading.Tasks.Task.Yield();
        var dialog=new Microsoft.Win32.OpenFileDialog{Filter="Screenshots (*.png;*.jpg;*.jpeg;*.bmp)|*.png;*.jpg;*.jpeg;*.bmp",
            Title="Attach a screenshot",Multiselect=false,CheckFileExists=true,
            InitialDirectory=Environment.GetFolderPath(Environment.SpecialFolder.MyPictures)};
        if(!IsLoaded || dialog.ShowDialog(this)!=true)return ShotsJson();
        var path=dialog.FileName;
        var shot=await System.Threading.Tasks.Task.Run(()=>ReportImages.FromFile(path));
        return AddShot(shot);
    }
    string AddShot(ReportScreenshot shot){
        if(reportShots.Any(x=>x.Sha256==shot.Sha256))return "{\"error\":\"That screenshot is already attached.\"}";
        if(reportShots.Count>=ReportImages.MaxCount)return "{\"error\":\"Attach up to 3 screenshots.\"}";
        reportShots.Add(shot);
        CrashLog.Step("report screenshot added ("+reportShots.Count+")");
        return ShotsJson();
    }
    string RemoveShot(Stream content){
        var sha=Text(ParseBody(content),"sha256");
        reportShots.RemoveAll(x=>x.Sha256==sha);
        return ShotsJson();
    }
    byte[] ShotImage(string sha){
        var shot=reportShots.Concat(lastReport!=null?lastReport.Screenshots:Enumerable.Empty<ReportScreenshot>()).FirstOrDefault(x=>x.Sha256==sha);
        return shot==null?null:shot.Jpeg;
    }
    [DllImport("shell32.dll",CharSet=CharSet.Unicode)]
    static extern int SHGetKnownFolderPath(ref Guid id,uint flags,IntPtr token,out IntPtr path);
    static string Downloads(){
        try{
            var id=new Guid("374DE290-123F-4565-9164-39C4925E467B");
            IntPtr p;
            if(SHGetKnownFolderPath(ref id,0,IntPtr.Zero,out p)==0)
                try{return Marshal.PtrToStringUni(p);}finally{Marshal.FreeCoTaskMem(p);}
        }catch(Exception){}
        return Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
    }
    async System.Threading.Tasks.Task<string> ExportReport(Stream content){
        var id=Text(ParseBody(content),"id");
        var package=lastReport;
        if(package==null || package.Id!=id)return "{\"error\":\"Preview the report again before saving it.\"}";
        // Return from the WebView event before opening a native dialog.
        await System.Threading.Tasks.Task.Yield();
        var dialog=new Microsoft.Win32.SaveFileDialog{FileName=package.FileName,DefaultExt=".zip",Filter="ZIP archive (*.zip)|*.zip",
            InitialDirectory=Downloads(),Title="Save Watchkeeper report",AddExtension=true,OverwritePrompt=true};
        if(!IsLoaded || dialog.ShowDialog(this)!=true)return "{\"status\":\"cancelled\"}";
        // The previewed report plus every screenshot.
        File.WriteAllBytes(dialog.FileName,package.ExportZip());
        CrashLog.Step("report saved: "+package.Id);
        return new JavaScriptSerializer().Serialize(new {status="saved",id=package.Id,file=Path.GetFileName(dialog.FileName),
            folder=ReportRedactor.ForCurrentUser(null,null).Clean(Path.GetDirectoryName(dialog.FileName))});
    }
    async System.Threading.Tasks.Task<string> SendReport(Stream content){
        var data=ParseBody(content);
        var id=Text(data,"id");
        object agreed;
        var package=lastReport;
        if(package==null || package.Id!=id)return "{\"error\":\"Preview the report again before sending it.\"}";
        if(!data.TryGetValue("consent",out agreed) || !(agreed is bool) || !(bool)agreed)
            return "{\"error\":\"Tick the box to agree to sending this report first.\"}";
        if(reportSending)return "{\"error\":\"A report is already being sent.\"}";
        reportSending=true;
        // Try again repeats only what didn't arrive: never the report itself once it has.
        if(sendSession==null)sendSession=new ReportSendSession(package,"app",BuildInfo.Version,RelayEndpoint);
        var session=sendSession;
        string text;
        try{
            text=await session.Run(true,reportClosing.Token);
        }catch(OperationCanceledException){
            return "{\"error\":\"Sending was cancelled.\"}";
        }finally{reportSending=false;}
        var o=session.Last;
        CrashLog.Step("report send: "+(o!=null?o.Name+(o.Code.Length>0?" ("+o.Code+")":""):"screenshots only")+
            ", screenshots "+session.ShotsArrived+"/"+session.Shots.Length+
            string.Concat(session.Shots.Where(x=>x!=null && !x.Sent).Select(x=>" #"+x.Screenshot+" "+x.Name+(x.Code.Length>0?" ("+x.Code+")":""))));
        return new JavaScriptSerializer().Serialize(new {id=package.Id,result=o!=null?o.Name:"",sent=session.Complete,
            arrived=session.ReportArrived,partial=session.ReportArrived && !session.Complete,message=text,
            shots=session.Shots.Select(x=>x!=null && x.Sent).ToList()});
    }
    async System.Threading.Tasks.Task<string> SendSuggestion(Stream content){
        if(reportSending)return new JavaScriptSerializer().Serialize(new {
            sent=false,code="busy",message="Another report is sending. Your suggestion wasn't sent. Try again when it finishes."
        });
        reportSending=true;
        try{
            var data=ReportSubmit.ParseSuggestion(ReadBody(content,true));
            var outcome=await ReportSubmit.SendSuggestion(data,BuildInfo.Version,RelayEndpoint,reportClosing.Token);
            // Pass only the local UI state it needs, never arbitrary relay text.
            var exhausted=outcome.Result==SendResult.Rejected && outcome.Code=="too-many-tries";
            return new JavaScriptSerializer().Serialize(new {
                sent=outcome.Sent,message=outcome.Message,code=exhausted?"too-many-tries":null
            });
        }catch(OperationCanceledException){
            return "{\"error\":\"Sending was cancelled.\"}";
        }catch(ArgumentException){
            return "{\"error\":\"Check your suggestion and tick the consent box before sending.\"}";
        }catch(Exception){
            return "{\"error\":\"Watchkeeper couldn't send your suggestion. Try again later.\"}";
        }finally{reportSending=false;}
    }
    bool TrustedAction(CoreWebView2WebResourceRequest request,string header){
        var headers=request.Headers;
        return view.CoreWebView2.Source==Origin && !UpdateSwap.AwaitingStartup &&
            headers.Contains(header) && headers.GetHeader(header)=="1" &&
            (!headers.Contains("Origin") || headers.GetHeader("Origin")==Origin.TrimEnd('/'));
    }
    async void NotifyDashboard(string script) {
        try {
            if(IsLoaded && view.CoreWebView2.Source==Origin)
                await view.CoreWebView2.ExecuteScriptAsync("window."+script);
        } catch(InvalidOperationException) { /* Closing or reloading the viewer. */ }
          catch(System.Runtime.InteropServices.COMException) {}
    }
    void SetDashboardKey(CoreWebView2WebResourceRequestedEventArgs e,string key) {
        string status=TrustedAction(e.Request,"X-Watchkeeper-Hotkey")?dashboardKey.Configure(key):"error";
        if(status=="ok" && !e.Request.Headers.Contains("X-Watchkeeper-Restore"))hideAttempts=0;
        var result=new JavaScriptSerializer().Serialize(new {status,key=dashboardKey.Key});
        e.Response=env.CreateWebResourceResponse(new MemoryStream(Encoding.UTF8.GetBytes(result)),200,"OK",
            "Content-Type: application/json; charset=utf-8\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff");
    }
    // Reuse the launcher status check. A save or missing live signal does not
    // indicate that the player has started or stopped the game.
    void ObserveGame(string status) {
        if(status=="closed"){
            if(playing && gameSession==null)dashboardKey.GameClosed();
            playing=false;
            waitingForGame=true;
            hideAttempts=0;
        } else if(status=="running"){
            if(!playing && waitingForGame)hideAttempts=30;
            playing=true;
            waitingForGame=false;
            // Steam can report a process before it has a visible window.
            // An explicit manual launch while playing stays open.
            if(hideAttempts>0){
                --hideAttempts;
                if(dashboardKey.Key!="off" && dashboardKey.HideForGame())hideAttempts=0;
            }
        }
    }
    void FinishTrackingUpdate() {
        try {
            while(IsLoaded) {
                var result=TrackingUpdate.Installed();
                string message;
                switch(result) {
                    case TrackingUpdate.Result.Skipped:
                    case TrackingUpdate.Result.Current:
                        return;
                    case TrackingUpdate.Result.Updated:
                        _=view.CoreWebView2.ExecuteScriptAsync("if(typeof toast==='function')toast('Live tracking updated')");
                        return;
                    case TrackingUpdate.Result.GameRunning:
                        message="Close The Last Caretaker to finish updating live tracking.";
                        break;
                    case TrackingUpdate.Result.Modified:
                        message="Your live tracking files were customized or installed separately. Watchkeeper left them in place. Update your custom installation manually.";
                        break;
                    case TrackingUpdate.Result.Unavailable:
                        message="Watchkeeper couldn't verify an enabled live tracking installation. Check your UE4SS settings or use the latest Setup to repair live tracking.";
                        break;
                    case TrackingUpdate.Result.Recovery:
                        message="Watchkeeper couldn't restore every tracking file. Keep the .wk- backup files and close the game and Watchkeeper before running the latest Setup.";
                        break;
                    default:
                        message="Watchkeeper couldn't update live tracking. Close the game and any programs using the mod files. If this persists, run the latest Setup.";
                        break;
                }
                var retry=result==TrackingUpdate.Result.GameRunning || result==TrackingUpdate.Result.Failed;
                var answer=MessageBox.Show(this,"The app has updated.\n\n"+message+
                    (retry?"\n\nTry updating live tracking again now?":""),"Watchkeeper update",
                    retry?MessageBoxButton.YesNo:MessageBoxButton.OK,MessageBoxImage.Warning);
                if(answer!=MessageBoxResult.Yes)return;
            }
        } finally {installing=false;}
    }
    async void Respond(object sender, CoreWebView2WebResourceRequestedEventArgs e){
        const string dashboard=Origin+"api/dashboard-hotkey?key=";
        if(e.Request.Method=="POST" && e.Request.Uri.StartsWith(dashboard,StringComparison.Ordinal)){
            SetDashboardKey(e,e.Request.Uri.Substring(dashboard.Length));
            return;
        }
        if(e.Request.Method=="POST" && e.Request.Uri==Origin+"api/launch-game"){
            var result=!TrustedAction(e.Request,"X-Watchkeeper-Launch")?"unavailable":
                installing?"busy":Voyage.Launcher.Launch();
            var data=new JavaScriptSerializer().Serialize(new {status=result});
            e.Response=env.CreateWebResourceResponse(new MemoryStream(Encoding.UTF8.GetBytes(data)),200,"OK",
                "Content-Type: application/json; charset=utf-8\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff");
            return;
        }
        const string install=Origin+"api/install-update?version=";
        if(e.Request.Method=="POST" && e.Request.Uri.StartsWith(install,StringComparison.Ordinal)){
            var wait=e.GetDeferral();
            bool owner=false, restart=false;
            string error="invalid";
            try {
                var version=e.Request.Uri.Substring(install.Length);
                if(installing)error="busy";
                else if(Voyage.Launcher.Starting)error="game";
                else if(TrustedAction(e.Request,"X-Watchkeeper-Install")){
                    owner=installing=true;
                    // Return from the WebView event before opening a native modal.
                    await System.Threading.Tasks.Task.Yield();
                    if(IsLoaded) {
                        error=await UpdateInstall.Run(version,()=>MessageBox.Show(this,
                            "Download and install Watchkeeper v"+version+" from "+BuildInfo.Repository+" on GitHub?\n\n"+
                            "This beta is unsigned. Watchkeeper will verify the download, close and reopen. "+
                            "Keep the game closed until Watchkeeper restarts. If Setup manages your enabled live tracking mod, "+
                            "Watchkeeper will update it too. Custom scripts, UE4SS, settings and saves stay in place.",
                            "Watchkeeper update",MessageBoxButton.YesNo,MessageBoxImage.Question,MessageBoxResult.No)==MessageBoxResult.Yes);
                        restart=error==null;
                    }
                }
            }catch(Exception){ error="failed"; }
            finally{
                try {
                    var data=restart?"{\"status\":\"restarting\"}":new JavaScriptSerializer().Serialize(new {error=error});
                    if(IsLoaded)e.Response=env.CreateWebResourceResponse(new MemoryStream(Encoding.UTF8.GetBytes(data)),200,"OK",
                        "Content-Type: application/json; charset=utf-8\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff");
                }catch(Exception){ /* The helper may already be waiting for this process to exit. */ }
                try{wait.Complete();}catch(Exception){}
                if(restart) _=Dispatcher.BeginInvoke(new Action(()=>{installing=false;Close();}));
                else if(owner)installing=false;
            }
            return;
        }
        if(e.Request.Method=="POST" && (e.Request.Uri==Origin+"api/report/preview" || e.Request.Uri==Origin+"api/report/export" ||
                e.Request.Uri==Origin+"api/report/shots/capture" || e.Request.Uri==Origin+"api/report/shots/attach" ||
                e.Request.Uri==Origin+"api/report/shots/remove" || (RelayEndpoint!=null &&
                (e.Request.Uri==Origin+"api/report/send" || e.Request.Uri==Origin+"api/report/suggestion")))){
            var wait=e.GetDeferral();
            string data;
            try{
                data=!TrustedAction(e.Request,"X-Watchkeeper-Report")?"{\"error\":\"This request was refused.\"}":
                    e.Request.Uri.EndsWith("preview",StringComparison.Ordinal)?await PreviewReport(e.Request.Content):
                    e.Request.Uri.EndsWith("suggestion",StringComparison.Ordinal)?await SendSuggestion(e.Request.Content):
                    e.Request.Uri.EndsWith("send",StringComparison.Ordinal)?await SendReport(e.Request.Content):
                    e.Request.Uri.EndsWith("shots/capture",StringComparison.Ordinal)?await CaptureShot():
                    e.Request.Uri.EndsWith("shots/attach",StringComparison.Ordinal)?await AttachShot():
                    e.Request.Uri.EndsWith("shots/remove",StringComparison.Ordinal)?RemoveShot(e.Request.Content):
                    await ExportReport(e.Request.Content);
            }catch(Exception ex){
                CrashLog.Step("report failed: "+ex.GetType().FullName);
                data=new JavaScriptSerializer().Serialize(new {error="Watchkeeper couldn't prepare the report. "+
                    (ex is ArgumentException || ex is InvalidDataException?ex.Message:"Try again, or use Copy for Discord.")});
            }
            try{
                if(IsLoaded)e.Response=env.CreateWebResourceResponse(new MemoryStream(Encoding.UTF8.GetBytes(data)),200,"OK",
                    "Content-Type: application/json; charset=utf-8\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff");
            }catch(Exception){ /* The window may have closed. */ }
            finally{try{wait.Complete();}catch(Exception){}}
            return;
        }
        const string check=Origin+"api/updates?repo=";
        if(e.Request.Method=="GET" && e.Request.Uri.StartsWith(check,StringComparison.Ordinal)){
            var wait=e.GetDeferral();
            try{
                var repo=e.Request.Uri.Substring(check.Length);
                var permitted=e.Request.Headers.Contains("X-Watchkeeper-Check") &&
                    e.Request.Headers.GetHeader("X-Watchkeeper-Check")=="1";
                var data=installing?"{\"error\":\"busy\"}":permitted?await ReleaseFeed.Check(repo):"{\"error\":\"invalid\"}";
                if(IsLoaded)e.Response=env.CreateWebResourceResponse(new MemoryStream(Encoding.UTF8.GetBytes(data)),200,"OK",
                    "Content-Type: application/json; charset=utf-8\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff");
            }catch(Exception){ /* A window can close during a check. */ }
            finally{try{wait.Complete();}catch(Exception){}}
            return;
        }
        byte[] body=null;string mime="application/octet-stream";
        try{
            var req=e.Request;
            if(req.Method=="GET" && req.Uri.StartsWith(Origin,StringComparison.Ordinal)){
                var key=req.Uri.Substring(Origin.Length);
                if(key=="") key="index.html";
                if(key=="api/report/info"){
                    mime="application/json";body=Encoding.UTF8.GetBytes(new JavaScriptSerializer().Serialize(new {
                        levels=new[]{"basic","standard","extended"},screenshots=true,send=RelayEndpoint!=null,suggestions=RelayEndpoint!=null}));
                }else if(key=="api/report/shots"){
                    mime="application/json";body=Encoding.UTF8.GetBytes(ShotsJson());
                }else if(key.StartsWith("api/report/shot?sha256=",StringComparison.Ordinal)){
                    var image=ShotImage(key.Substring("api/report/shot?sha256=".Length));
                    if(image!=null){mime="image/jpeg";body=image;}
                }else if(key=="api/update-info"){
                    mime="application/json";body=Encoding.UTF8.GetBytes(ReleaseFeed.Info);
                }else if(key=="api/live"){
                    mime="application/json";body=Voyage.LiveJson();
                }else if(key=="api/state"){
                    mime="application/json";body=Encoding.UTF8.GetBytes(Voyage.State(ObserveGame));
                }else if(key.StartsWith("api/save?tag=",StringComparison.Ordinal)){
                    body=Voyage.Save(key.Substring("api/save?tag=".Length));
                }else if(types.ContainsKey(key)){
                    mime=types[key];
                    using(var asset=typeof(Watchkeeper).Assembly.GetManifestResourceStream(key))
                    using(var mem=new MemoryStream()){asset.CopyTo(mem);body=mem.ToArray();}
                }
            }
        }catch(Exception){body=null;}
        string headers="Cache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nContent-Type: "+mime+
            "\r\nContent-Security-Policy: default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; connect-src 'self'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'\r\n";
        e.Response=env.CreateWebResourceResponse(new MemoryStream(body??new byte[0],false),body==null?404:200,body==null?"Unavailable":"OK",headers);
    }
    [System.Runtime.CompilerServices.MethodImpl(System.Runtime.CompilerServices.MethodImplOptions.NoInlining)]
    internal static void RunApplication(string[] args){
        if(args.Length==1 && args[0]=="--update-info"){
            using(var output=new StreamWriter(Console.OpenStandardOutput()))output.WriteLine(ReleaseFeed.Info);
            return;
        }
        if(args.Length==1 && args[0]=="--state"){
            using(var outStream=new StreamWriter(Console.OpenStandardOutput()))outStream.WriteLine(Voyage.State());
            return;
        }
        // Both the game and the desktop shortcut use this entry point.
        // A second manual launch raises the first window. Game launches
        // leave an existing window alone so the game keeps keyboard focus.
        bool first;
        using(var show=new EventWaitHandle(false,EventResetMode.AutoReset,
                    @"Local\Watchkeeper.Voyage.ShowMap.1",out first)){
            if(!first){
                if(!args.Contains("--game-start")) show.Set();
                return;
            }
            CrashLog.BeginStartup();
            var app=new Application();
            app.DispatcherUnhandledException+=(s,e)=>CrashLog.Dispatcher(e.Exception);
            CrashLog.Ping=timeout=>{
                var done=new ManualResetEventSlim();
                app.Dispatcher.BeginInvoke(new Action(done.Set));
                return done.Wait(timeout);
            };
            CrashLog.Step("creating window");
            var window=new Watchkeeper(args.Contains("--game-start"));
            CrashLog.Step("window created: "+window.WindowState+(window.placement.MaximizePending?", maximize after first activation":"")+
                ", activated on show: "+(window.ShowActivated?"yes":"no"));
            window.ContentRendered+=delegate{CrashLog.Step("window shown: "+window.WindowState);};
            if(args.Contains("--game-start")) window.ContentRendered+=delegate{window.FollowSession();};
            var wake=ThreadPool.RegisterWaitForSingleObject(show,delegate(object state,bool timedOut){
                if(app.Dispatcher.HasShutdownStarted) return;
                app.Dispatcher.BeginInvoke(new Action(delegate{
                    if(!window.IsLoaded) return;
                    window.hideAttempts=0;
                    if(window.dashboardKey!=null && window.dashboardKey.Key!="off"){
                        window.dashboardKey.Raise();
                        return;
                    }
                    window.placement.Restore();
                    window.Activate();
                }));
            },null,Timeout.Infinite,false);
            try {app.Run(window);} finally {wake.Unregister(null);}
            CrashLog.Step("closed");
        }
    }
}
