// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;

// Watchkeeper.Reporter.exe: saves a problem report when Watchkeeper itself
// can't open. Standard Windows controls only; nothing is sent unless the
// player ticks the consent box in the preview and clicks Send.
internal static class ReporterProgram {
    const string ShowEvent=@"Local\Watchkeeper.Reporter.Show";
    static ReporterCore core;

    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();

    [STAThread]
    static int Main(string[] args) {
        bool first;
        using(var running=new Mutex(true,ReporterShortcut.RunningMutex,out first)) {
            if(!first) {
                // One reporter at a time: bring the open one forward.
                try {using(var show=EventWaitHandle.OpenExisting(ShowEvent))show.Set();} catch(Exception) {}
                return 0;
            }
            byte[] live=null;
            try {
                using(var s=typeof(ReporterProgram).Assembly.GetManifestResourceStream("Watchkeeper.Live.lua"))
                    if(s!=null)using(var m=new MemoryStream()){s.CopyTo(m);live=m.ToArray();}
            } catch(Exception) {}
            core=ReporterCore.Current(BuildInfo.Version,BuildInfo.Repository,live);
            Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException);
            Application.ThreadException+=(s,e)=>Fail(e.Exception);
            AppDomain.CurrentDomain.UnhandledException+=(s,e)=>Fail(e.ExceptionObject as Exception);
            try {SetProcessDPIAware();} catch(Exception) {}
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            using(var show=new EventWaitHandle(false,EventResetMode.AutoReset,ShowEvent)) {
                var window=new ReporterWindow(core,core.Parse(args));
                var wake=ThreadPool.RegisterWaitForSingleObject(show,delegate{
                    try {window.BeginInvoke(new Action(window.Raise));} catch(Exception) {}
                },null,Timeout.Infinite,false);
                try {Application.Run(window);} finally {wake.Unregister(null);}
            }
        }
        return 0;
    }

    static int failing;
    // Recorded once, then the reporter closes. It never restarts itself
    // or starts Watchkeeper.
    static void Fail(Exception e) {
        if(Interlocked.Exchange(ref failing,1)!=0)return;
        var file=core==null?null:core.WriteCrash(e,DateTime.UtcNow);
        try {
            MessageBox.Show("The problem reporter closed unexpectedly."+(file==null?"":
                "\n\nDetails were saved in the Watchkeeper Logs folder as "+Path.GetFileName(file)+"."),
                "Watchkeeper problem report",MessageBoxButtons.OK,MessageBoxIcon.Error);
        } catch(Exception) {}
        Environment.Exit(1);
    }
}

internal sealed class ReporterWindow : Form {
    readonly ReporterCore core;
    readonly ComboBox kind=new ComboBox{DropDownStyle=ComboBoxStyle.DropDownList,Width=320};
    readonly ComboBox crash=new ComboBox{DropDownStyle=ComboBoxStyle.DropDownList,Width=320};
    readonly ComboBox level=new ComboBox{DropDownStyle=ComboBoxStyle.DropDownList,Dock=DockStyle.Fill};
    readonly TextBox title=new TextBox{MaxLength=ReportDraft.MaxTitle,Dock=DockStyle.Fill};
    readonly TextBox details=new TextBox{MaxLength=ReportDraft.MaxDetails,Multiline=true,ScrollBars=ScrollBars.Vertical,
        AcceptsReturn=true,Dock=DockStyle.Fill,Height=170};
    readonly Button preview=new Button{Text="Preview report",AutoSize=true};
    readonly Button close=new Button{Text="Close",AutoSize=true,DialogResult=DialogResult.Cancel};
    readonly Label status=new Label{AutoSize=true,Dock=DockStyle.Fill,Padding=new Padding(0,6,0,0)};
    // Screenshots: only what the player captures or attaches, up to 3.
    readonly List<ReportScreenshot> shots=new List<ReportScreenshot>();
    readonly FlowLayoutPanel shotPanel=new FlowLayoutPanel{AutoSize=true,Dock=DockStyle.Fill,WrapContents=true};
    readonly Button capture=new Button{Text="Capture Watchkeeper window",AutoSize=true};
    readonly Button attach=new Button{Text="Attach screenshot…",AutoSize=true};
    static readonly string[] Kinds={"bug","crash","suggestion"};
    bool levelChosen,busy;
    List<ReporterCore.Crash> crashes;

    internal ReporterWindow(ReporterCore core,ReporterCore.Start start) {
        this.core=core;
        Text="Watchkeeper problem report";
        Font=SystemFonts.MessageBoxFont;
        AutoScaleMode=AutoScaleMode.Dpi;
        StartPosition=FormStartPosition.CenterScreen;
        MinimumSize=new Size(560,520);
        Size=new Size(680,640);
        ShowInTaskbar=true;
        try {Icon=Icon.ExtractAssociatedIcon(core.Self);} catch(Exception) {}
        CancelButton=close;

        var grid=new TableLayoutPanel{Dock=DockStyle.Fill,ColumnCount=2,Padding=new Padding(12),AutoScroll=true};
        grid.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
        grid.ColumnStyles.Add(new ColumnStyle(SizeType.Percent,100));
        Action<Control> wide=c=>{grid.Controls.Add(c);grid.SetColumnSpan(c,2);};
        Action<string,Control> row=(name,c)=>{
            grid.Controls.Add(new Label{Text=name,AutoSize=true,Anchor=AnchorStyles.Left|AnchorStyles.Top,Padding=new Padding(0,4,8,0)});
            grid.Controls.Add(c);
        };
        wide(Wrapped(ReportSubmit.Endpoint(BuildInfo.RelayUrl)!=null?
            "Describe the problem, choose how much diagnostic information to include, then preview the report. "+
            "You can send it to the Watchkeeper developers or save it as a ZIP. Nothing is sent unless you choose to.":
            "Describe the problem, choose how much diagnostic information to include, then preview and save the report. "+
            "Nothing is sent from this PC."));
        foreach(var note in core.Notes())wide(Wrapped(note));
        if(core.LeftAfterUninstall) {
            wide(Wrapped("Watchkeeper appears to have been uninstalled, but this problem reporter was left behind."));
            var remove=new LinkLabel{Text="Remove the problem reporter's Start menu shortcut",AutoSize=true,Padding=new Padding(0,0,0,6)};
            remove.LinkClicked+=(s,e)=>RemoveShortcut(remove);
            wide(remove);
        }
        kind.Items.AddRange(new object[]{"Bug report","Crash or startup problem","Feature request"});
        row("Type",kind);
        crashes=core.Crashes();
        crash.Items.Add(crashes.Count==0?"No saved crash reports":"(none)");
        foreach(var c in crashes)crash.Items.Add(c.Label);
        crash.SelectedIndex=0;
        row("Crash",crash);
        row("Summary",title);
        row("Description",details);
        level.Items.AddRange(new object[]{
            "Basic: versions only",
            "Standard: versions, setup, mods, hardware and recent logs",
            "Extended: also the full UE4SS log and file lists"});
        row("Diagnostics",level);
        var shotButtons=new FlowLayoutPanel{AutoSize=true,Dock=DockStyle.Fill,WrapContents=true,Margin=new Padding(0)};
        shotButtons.Controls.Add(capture);
        shotButtons.Controls.Add(attach);
        var shotBox=new FlowLayoutPanel{FlowDirection=FlowDirection.TopDown,AutoSize=true,Dock=DockStyle.Fill,WrapContents=false,Margin=new Padding(0)};
        shotBox.Controls.Add(shotButtons);
        shotBox.Controls.Add(shotPanel);
        row("Screenshots",shotBox);
        wide(Wrapped("Your Windows user name, computer name, profile folders, Steam ID, Steam account and display names, e-mail addresses and similar details are removed automatically. "+
            "To find your Steam names, Steam's list of accounts on this PC is read locally, only for this; the names are never included, saved or sent. "+
            "You can read every file before saving."));
        var buttons=new FlowLayoutPanel{FlowDirection=FlowDirection.RightToLeft,Dock=DockStyle.Fill,AutoSize=true,Padding=new Padding(0,8,0,0)};
        buttons.Controls.Add(close);
        buttons.Controls.Add(preview);
        wide(buttons);
        wide(status);
        grid.RowStyles.Clear();
        Controls.Add(grid);
        AcceptButton=null;

        kind.SelectedIndexChanged+=(s,e)=>KindChanged();
        level.SelectedIndexChanged+=(s,e)=>{if(level.Focused)levelChosen=true;};
        preview.Click+=async(s,e)=>await Preview();
        capture.Click+=async(s,e)=>await AddShot(true);
        attach.Click+=async(s,e)=>await AddShot(false);
        DrawShots();
        close.Click+=(s,e)=>Close();
        kind.SelectedIndex=Array.IndexOf(Kinds,start.Kind);
        if(start.Crash!=null) {
            int at=crashes.FindIndex(c=>c.Name==start.Crash);
            if(at>=0)crash.SelectedIndex=at+1;
        }
        if(start.Startup)title.Text="Watchkeeper didn't open";
    }
    static Label Wrapped(string text) {
        return new Label{Text=text,AutoSize=true,MaximumSize=new Size(620,0),Padding=new Padding(0,0,0,8)};
    }
    internal void Raise() {
        if(WindowState==FormWindowState.Minimized)WindowState=FormWindowState.Normal;
        Activate();
    }
    void KindChanged() {
        var k=Kinds[Math.Max(0,kind.SelectedIndex)];
        crash.Enabled=k=="crash" && crashes.Count>0;
        // Extended is never preselected: the player chooses it.
        if(!levelChosen)level.SelectedIndex=k=="suggestion"?0:1;
    }
    ReportDraft Draft() {
        var k=Kinds[Math.Max(0,kind.SelectedIndex)];
        var d=new ReportDraft{Kind=k,Title=title.Text,Details=details.Text,
            Level=(ReportLevel)Math.Max(0,level.SelectedIndex),
            Crash=k=="crash" && crash.SelectedIndex>0?crashes[crash.SelectedIndex-1].Name:null};
        d.Screenshots.AddRange(shots);
        return d;
    }
    void DrawShots() {
        foreach(Control c in shotPanel.Controls.Cast<Control>().ToList()){shotPanel.Controls.Remove(c);c.Dispose();}
        for(int i=0;i<shots.Count;i++) {
            var shot=shots[i];
            var item=new FlowLayoutPanel{FlowDirection=FlowDirection.TopDown,AutoSize=true,WrapContents=false,Margin=new Padding(0,4,8,4)};
            item.Controls.Add(Thumb(shot,160,100));
            item.Controls.Add(new Label{AutoSize=true,MaximumSize=new Size(170,0),
                Text="Screenshot "+(i+1)+" · "+shot.Width+"×"+shot.Height+(shot.Source.Length>0?"\n"+shot.Source:"")});
            var remove=new LinkLabel{Text="Remove",AutoSize=true,AccessibleName="Remove screenshot "+(i+1)};
            remove.LinkClicked+=(s,e)=>{shots.Remove(shot);DrawShots();};
            item.Controls.Add(remove);
            shotPanel.Controls.Add(item);
        }
        capture.Enabled=attach.Enabled=!busy && shots.Count<ReportImages.MaxCount;
    }
    internal static PictureBox Thumb(ReportScreenshot shot,int w,int h) {
        var box=new PictureBox{Width=w,Height=h,SizeMode=PictureBoxSizeMode.Zoom,BackColor=Color.Black,BorderStyle=BorderStyle.FixedSingle};
        using(var m=new MemoryStream(shot.Jpeg,false))using(var img=Image.FromStream(m))box.Image=new Bitmap(img);
        box.Disposed+=(s,e)=>{if(box.Image!=null)box.Image.Dispose();};
        return box;
    }
    // Only when the player clicks: nothing is ever captured automatically.
    async Task AddShot(bool fromWindow) {
        if(busy || shots.Count>=ReportImages.MaxCount)return;
        string path=null;
        IntPtr window=IntPtr.Zero;
        if(fromWindow) {
            window=ReportImages.FindWindowOf(core.AppExe);
            if(window==IntPtr.Zero) {
                MessageBox.Show(this,"Watchkeeper isn't open, so its window can't be captured. Open Watchkeeper and try again, or attach a screenshot you saved.",
                    Text,MessageBoxButtons.OK,MessageBoxIcon.Information);
                return;
            }
        } else {
            using(var dialog=new OpenFileDialog{Title="Attach a screenshot",Filter="Screenshots (*.png;*.jpg;*.jpeg;*.bmp)|*.png;*.jpg;*.jpeg;*.bmp",
                    Multiselect=false,CheckFileExists=true,InitialDirectory=Environment.GetFolderPath(Environment.SpecialFolder.MyPictures)}) {
                if(dialog.ShowDialog(this)!=DialogResult.OK)return;
                path=dialog.FileName;
            }
        }
        Busy(true,fromWindow?"Capturing the Watchkeeper window…":"Preparing the screenshot…");
        ReportScreenshot shot=null;
        string error=null;
        try {
            if(fromWindow){shot=ReportImages.CaptureWindow(window);shot.Source="Watchkeeper window";}
            else shot=await Task.Run(()=>ReportImages.FromFile(path));
        }
        catch(ArgumentException e) {error=e.Message;}
        catch(Exception e) {error="The screenshot couldn't be used ("+e.GetType().Name+").";}
        Busy(false,"");
        if(error==null && shots.Any(x=>x.Sha256==shot.Sha256))error="That screenshot is already attached.";
        if(error!=null){MessageBox.Show(this,error,Text,MessageBoxButtons.OK,MessageBoxIcon.Information);return;}
        shots.Add(shot);
        DrawShots();
        status.Text=fromWindow?"Screenshot added. Check it, and remove it if it shows anything you don't want to share.":
            "Screenshot added. It was resized and its hidden details (such as location and camera data) were removed.";
    }
    void Busy(bool on,string text) {
        busy=on;
        foreach(Control c in new Control[]{kind,crash,title,details,level,preview,shotPanel})c.Enabled=!on;
        capture.Enabled=attach.Enabled=!on && shots.Count<ReportImages.MaxCount;
        if(!on)KindChanged();
        status.Text=text;
        UseWaitCursor=on;
    }
    async Task Preview() {
        if(busy)return;
        ReportDraft draft;
        try {draft=Draft();draft.Validate();}
        catch(ArgumentException e) {MessageBox.Show(this,e.Message,Text,MessageBoxButtons.OK,MessageBoxIcon.Information);return;}
        Busy(true,"Preparing the report…");
        ReportPackage package=null;
        string error=null;
        try {package=await Task.Run(()=>core.Build(draft,DateTime.UtcNow));}
        catch(InvalidDataException e) {error=e.Message;}
        catch(Exception e) {error="The report could not be prepared ("+e.GetType().Name+").";}
        Busy(false,"");
        if(error!=null){MessageBox.Show(this,error,Text,MessageBoxButtons.OK,MessageBoxIcon.Warning);return;}
        ReportScreenshot removed;
        using(var view=new ReportPreview(package,ReportSubmit.Endpoint(BuildInfo.RelayUrl),BuildInfo.Version)) {
            view.ShowDialog(this);
            removed=view.Removed;
        }
        if(package.Saved!=null)status.Text="Saved report "+package.Id+".";
        // Removing a screenshot in the preview makes a new report without it.
        if(removed!=null){shots.Remove(removed);DrawShots();await Preview();}
    }
    void RemoveShortcut(LinkLabel link) {
        try {
            var removed=ReporterShortcut.Remove(ReporterShortcut.PathIn(ReporterShortcut.StartMenu),core.Self);
            link.Enabled=false;
            link.Text=removed?"Start menu shortcut removed":"No matching Start menu shortcut was found";
            if(MessageBox.Show(this,"You can delete the problem reporter by deleting this folder after closing it:\n\n"+core.Folder+
                "\n\nOpen the folder now?",Text,MessageBoxButtons.YesNo,MessageBoxIcon.Information)==DialogResult.Yes)
                System.Diagnostics.Process.Start("explorer.exe","\""+core.Folder+"\"");
        } catch(Exception e) {
            MessageBox.Show(this,"The shortcut could not be removed ("+e.GetType().Name+").",Text,MessageBoxButtons.OK,MessageBoxIcon.Warning);
        }
    }
}

// Everything the ZIP contains, read back from the ZIP itself.
internal sealed class ReportPreview : Form {
    readonly ReportPackage package;
    readonly List<ReportFile> files;
    readonly string endpoint,version;
    readonly CancellationTokenSource closing=new CancellationTokenSource();
    Button send,save,back;
    CheckBox consent;
    Label status;
    bool sending,sent;
    ReportSendSession session;
    Button removeShot;
    internal ReportScreenshot Removed;   // Set when the player removes a screenshot here
    readonly PictureBox picture=new PictureBox{Dock=DockStyle.Fill,SizeMode=PictureBoxSizeMode.Zoom,BackColor=Color.Black,Visible=false};
    readonly ListBox list=new ListBox{Dock=DockStyle.Fill,IntegralHeight=false};
    readonly TextBox text=new TextBox{Dock=DockStyle.Fill,Multiline=true,ReadOnly=true,ScrollBars=ScrollBars.Both,
        WordWrap=false,MaxLength=Int32.MaxValue,Font=new Font(FontFamily.GenericMonospace,9f)};

    [DllImport("shell32.dll")] static extern int SHGetKnownFolderPath([MarshalAs(UnmanagedType.LPStruct)] Guid id,uint flags,IntPtr token,out IntPtr path);

    internal const string ConsentText="Send this report and every file listed above to the Watchkeeper developers.";
    internal static string ConsentFor(int screenshots) {
        return screenshots==0?ConsentText:"Send this report, every file listed above and the "+(screenshots==1?"screenshot":screenshots+" screenshots")+
            " to the Watchkeeper developers.";
    }
    internal const string PrivacyText="Reports pass through Watchkeeper's relay on Cloudflare, which sees your IP address but keeps only a scrambled form of it "+
        "for two days to limit abuse. They are posted to a private channel on the Watchkeeper Discord server that only the developers can read, "+
        "and are deleted after 90 days. For unresolved problems the developers may keep the written summary, without the files or screenshots. "+
        "Cloudflare's and Discord's privacy policies apply. To have a report removed sooner, ask with its report ID.";

    internal ReportPreview(ReportPackage package,string endpoint,string version) {
        this.package=package;
        this.endpoint=endpoint;
        this.version=version;
        files=package.Contents();
        Text="Report preview "+package.Id;
        Font=SystemFonts.MessageBoxFont;
        AutoScaleMode=AutoScaleMode.Dpi;
        StartPosition=FormStartPosition.CenterParent;
        MinimumSize=new Size(640,480);
        Size=new Size(900,640);
        ShowInTaskbar=false;
        var layout=new TableLayoutPanel{Dock=DockStyle.Fill,ColumnCount=1,RowCount=4,Padding=new Padding(12)};
        layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent,100));
        layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        layout.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        layout.Controls.Add(new Label{AutoSize=true,MaximumSize=new Size(860,0),Padding=new Padding(0,0,0,8),
            Text="Report "+package.Id+": "+files.Count+" files, "+Bytes(package.Zip.Length)+" as a ZIP"+
            (package.Screenshots.Count>0?", and "+package.Screenshots.Count+(package.Screenshots.Count==1?" screenshot":" screenshots"):"")+". "+
            "This is everything the report contains. Select a file or screenshot to see it. Screenshots are not cleaned automatically, so check what they show."});
        var split=new SplitContainer{Dock=DockStyle.Fill,FixedPanel=FixedPanel.Panel1,SplitterDistance=220};
        split.Panel1.Controls.Add(list);
        split.Panel2.Controls.Add(text);
        split.Panel2.Controls.Add(picture);
        picture.Disposed+=(s,e)=>{if(picture.Image!=null)picture.Image.Dispose();};
        layout.Controls.Add(split);
        // Sending: only with a relay configured, only after the box is ticked
        // for this report, only when Send is clicked. Nothing is contacted
        // before that, and saving the ZIP stays available whatever happens.
        var sendBox=new FlowLayoutPanel{FlowDirection=FlowDirection.TopDown,Dock=DockStyle.Fill,AutoSize=true,WrapContents=false,
            Padding=new Padding(0,8,0,0),Visible=endpoint!=null};
        consent=new CheckBox{Text=ConsentFor(package.Screenshots.Count),AutoSize=true,MaximumSize=new Size(860,0)};
        sendBox.Controls.Add(consent);
        sendBox.Controls.Add(new Label{Text=PrivacyText,AutoSize=true,MaximumSize=new Size(860,0),Padding=new Padding(16,2,0,0)});
        status=new Label{AutoSize=true,MaximumSize=new Size(860,0),Padding=new Padding(0,6,0,0)};
        sendBox.Controls.Add(status);
        layout.Controls.Add(sendBox);
        var buttons=new FlowLayoutPanel{FlowDirection=FlowDirection.RightToLeft,Dock=DockStyle.Fill,AutoSize=true,Padding=new Padding(0,8,0,0)};
        back=new Button{Text="Back",AutoSize=true,DialogResult=DialogResult.Cancel};
        save=new Button{Text="Save ZIP…",AutoSize=true};
        send=new Button{Text="Send report",AutoSize=true,Enabled=false,Visible=endpoint!=null};
        removeShot=new Button{Text="Remove screenshot",AutoSize=true,Enabled=false,Visible=package.Screenshots.Count>0};
        buttons.Controls.Add(back);
        buttons.Controls.Add(save);
        buttons.Controls.Add(send);
        buttons.Controls.Add(removeShot);
        layout.Controls.Add(buttons);
        consent.CheckedChanged+=(s,e)=>{if(!sending && !sent)send.Enabled=consent.Checked;};
        var oversize=endpoint!=null?ReportSubmit.OversizeMessage(package):null;
        if(oversize!=null) {
            // Too large to send: say so before anything is ticked. Saving is unchanged.
            consent.Enabled=false;
            status.Text=oversize;
        }
        removeShot.Click+=(s,e)=>{
            int n=list.SelectedIndex-files.Count;
            if(sending || n<0 || n>=package.Screenshots.Count)return;
            Removed=package.Screenshots[n];
            DialogResult=DialogResult.Retry;
        };
        send.Click+=async(s,e)=>await Send();
        FormClosing+=(s,e)=>closing.Cancel();
        Controls.Add(layout);
        CancelButton=back;
        foreach(var f in files)list.Items.Add(f.Name+"  ("+Bytes(System.Text.Encoding.UTF8.GetByteCount(f.Text))+")");
        for(int i=0;i<package.Screenshots.Count;i++)
            list.Items.Add("screenshot "+(i+1)+"  ("+package.Screenshots[i].Width+"×"+package.Screenshots[i].Height+", "+Bytes(package.Screenshots[i].Jpeg.Length)+")");
        list.SelectedIndexChanged+=(s,e)=>{
            int at=list.SelectedIndex;
            if(at<0)return;
            bool image=at>=files.Count;
            removeShot.Enabled=image && !sending && !sent;
            picture.Visible=image;text.Visible=!image;
            if(!image){text.Text=files[at].Text.Replace("\r\n","\n").Replace("\n","\r\n");return;}
            // Shown from the exact bytes that will be sent and saved.
            if(picture.Image!=null){picture.Image.Dispose();picture.Image=null;}
            using(var m=new MemoryStream(package.Screenshots[at-files.Count].Jpeg,false))using(var img=Image.FromStream(m))picture.Image=new Bitmap(img);
        };
        if(files.Count>0)list.SelectedIndex=0;
        save.Click+=(s,e)=>Save();
    }
    async Task Send() {
        if(sending || sent || !consent.Checked)return;
        sending=true;
        send.Enabled=save.Enabled=consent.Enabled=false;
        send.Text="Sending…";
        status.Text="Sending report "+package.Id+"…";
        removeShot.Enabled=false;
        // Try again repeats only what didn't arrive, never the report itself once it has.
        if(session==null)session=new ReportSendSession(package,"reporter",version,endpoint);
        string message;
        try {
            message=await session.Run(consent.Checked,closing.Token);
        } catch(OperationCanceledException) {
            return;   // The window closed.
        } catch(Exception e) {
            message=new SendOutcome{Result=SendResult.Unavailable,ReportId=package.Id,Code=e.GetType().Name}.Message;
        }
        if(IsDisposed)return;
        sending=false;
        sent=session.Complete;
        status.Text=message;
        save.Enabled=true;
        consent.Enabled=!sent && !session.ReportArrived;
        send.Text=sent?"Sent":session.ReportArrived?"Try again (screenshots)":"Try again";
        send.Enabled=!sent && consent.Checked;
    }
    static string Bytes(long bytes) {
        return bytes<1024?bytes+" bytes":bytes<1048576?(bytes/1024.0).ToString("0.0")+" KB":(bytes/1048576.0).ToString("0.0")+" MB";
    }
    static string Downloads() {
        IntPtr p;
        try {
            if(SHGetKnownFolderPath(new Guid("374DE290-123F-4565-9164-39C4925E467B"),0,IntPtr.Zero,out p)==0) {
                try {return Marshal.PtrToStringUni(p);} finally {Marshal.FreeCoTaskMem(p);}
            }
        } catch(Exception) {}
        return Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments);
    }
    void Save() {
        using(var dialog=new SaveFileDialog{Title="Save Watchkeeper report",FileName=package.FileName,
                Filter="ZIP files (*.zip)|*.zip",DefaultExt="zip",AddExtension=true,OverwritePrompt=true,InitialDirectory=Downloads()}) {
            if(dialog.ShowDialog(this)!=DialogResult.OK)return;
            try {
                ReporterCore.Save(package,dialog.FileName);
                package.Saved=dialog.FileName;
                MessageBox.Show(this,"Saved report "+package.Id+":\n\n"+dialog.FileName+
                    "\n\nAttach this file when you report the problem.",Text,MessageBoxButtons.OK,MessageBoxIcon.Information);
                DialogResult=DialogResult.OK;
            } catch(Exception e) {
                MessageBox.Show(this,"The report could not be saved ("+e.GetType().Name+"). Choose another folder.",Text,
                    MessageBoxButtons.OK,MessageBoxIcon.Warning);
            }
        }
    }
}
