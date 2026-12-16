// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Diagnostics;
using System.IO;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Media;
using Microsoft.Win32;

internal sealed class SetupWindow : Window {
    const string LoaderPage = "https://www.nexusmods.com/thelastcaretaker/mods/4?tab=files";
    const string RuntimePage = "https://developer.microsoft.com/microsoft-edge/webview2/";
    static readonly SolidColorBrush Navy = Ink(9,26,36), Panel = Ink(16,38,51), Line = Ink(45,70,83);
    static readonly SolidColorBrush Light = Ink(243,250,252), Muted = Ink(187,207,216), Orange = Ink(255,100,31);
    readonly bool uninstall, existing;
    readonly StackPanel setup = new StackPanel(), mods = new StackPanel(), loader = new StackPanel();
    readonly StackPanel runtime = new StackPanel(), completion = new StackPanel();
    readonly CheckBox shortcut = Option("Create a desktop shortcut");
    readonly CheckBox live = Option("Live tracking");
    readonly CheckBox autoOpen = Option("Open Watchkeeper with the game");
    readonly TextBlock gameStatus = Note(""), archive = Note(""), notice = Note("");
    readonly TextBlock loaderNote = Note("",8);
    readonly Button getLoader;
    readonly Button chooseGame = ActionButton("Choose game file");
    readonly Button primary = ActionButton("", true), cancel = ActionButton("Cancel");
    readonly ProgressBar progress = new ProgressBar { Height=4, Foreground=Orange, Background=Line };
    string bin, loaderZip;
    bool busy, done;

    internal SetupWindow(bool uninstall) {
        this.uninstall = uninstall;
        getLoader = LinkButton("Get UE4SS",LoaderPage);
        existing = SetupEngine.IsInstalled;
        Title = uninstall ? "Uninstall Watchkeeper" : "Watchkeeper Setup";
#if SETUP_LOCAL
        Title += "  /  Private test";
#endif
        Background = Navy;
        Foreground = Light;
        WindowTitleBar.Attach(this,Navy.Color,Light.Color);
        FontFamily = new FontFamily("Segoe UI");
        FontSize = 14;
        UseLayoutRounding = true;
        WindowStartupLocation = WindowStartupLocation.CenterScreen;
        var area = SystemParameters.WorkArea;
        MinWidth = Math.Min(390,area.Width);
        Width = Math.Min(560,area.Width);
        MaxHeight = area.Height;
        MinHeight = Math.Min(315,MaxHeight);
        SizeToContent = SizeToContent.Height;
        // Keep the buttons on screen when selecting extras on a small display.
        SizeChanged += (s,e) => {
            if(IsLoaded && WindowState==WindowState.Normal && Top>=area.Top && Top<area.Bottom &&
                Left>=area.Left && Left<area.Right && Top+ActualHeight>area.Bottom)
                Top=Math.Max(area.Top,area.Bottom-ActualHeight);
        };
        Closing += (s,e) => { if(busy)e.Cancel=true; };

        var shell = new DockPanel();
        var header = new DockPanel { Margin=new Thickness(26,20,26,18) };
        var logo = new DrawingGroup();
        logo.Children.Add(new GeometryDrawing(null,new Pen(Ink(255,82,0),3.5),
            Geometry.Parse("M7.4165,40.4648 A26,26 0 1 1 56.5835,40.4648 M7,48 L17,44 32,49 46,44 57,48")));
        logo.Children.Add(new GeometryDrawing(Brushes.Azure,null,Geometry.Parse("M32,11 L47,39 32,33 17,39 Z")));
        header.Children.Add(new Image { Source=new DrawingImage(logo), Width=48, Height=48, Margin=new Thickness(0,0,15,0) });
        var identity = new StackPanel();
        identity.Children.Add(new TextBlock { Text="Watchkeeper", FontSize=24, FontWeight=FontWeights.SemiBold });
        identity.Children.Add(Note("The Last Caretaker   /   v" + BuildInfo.Version));
        header.Children.Add(identity);
        DockPanel.SetDock(header,Dock.Top);
        shell.Children.Add(header);

        var buttons = new WrapPanel { HorizontalAlignment=HorizontalAlignment.Right, Margin=new Thickness(16,10,24,15) };
        cancel.IsCancel=true;
        cancel.Click += (s,e) => Close();
        primary.IsDefault=true;
        primary.IsEnabledChanged += (s,e) => primary.Opacity=primary.IsEnabled ? 1.0 : 0.6;
        primary.Click += (s,e) => { if(done)Launch(); else Apply(); };
        buttons.Children.Add(cancel);
        buttons.Children.Add(primary);
        DockPanel.SetDock(buttons,Dock.Bottom);
        shell.Children.Add(buttons);
        progress.Visibility=Visibility.Collapsed;
        DockPanel.SetDock(progress,Dock.Bottom);
        shell.Children.Add(progress);

        var body = new StackPanel { Margin=new Thickness(28,22,28,22) };
        body.Children.Add(setup);
        body.Children.Add(completion);
        body.Children.Add(runtime);
        notice.Foreground=Ink(255,191,144);
        notice.Margin=new Thickness(0,14,0,0);
        notice.Visibility=Visibility.Collapsed;
        body.Children.Add(notice);
        shell.Children.Add(new ScrollViewer { Content=body, Background=Panel, VerticalScrollBarVisibility=ScrollBarVisibility.Auto,
            HorizontalScrollBarVisibility=ScrollBarVisibility.Disabled, Focusable=false });
        Content=shell;

        if(uninstall) {
            setup.Children.Add(Heading("Uninstall Watchkeeper?"));
            setup.Children.Add(Note("Close Watchkeeper and the game first. Setup will remove the app, its shortcuts and the Watchkeeper mods it installed."));
            setup.Children.Add(Note("Your saves, layouts, pins and shared UE4SS loader will stay on this PC.",12));
            primary.Content="Uninstall";
            primary.IsDefault=false;
            cancel.IsDefault=true;
        } else {
            BuildOptions();
            runtime.Children.Add(Note("Watchkeeper needs Microsoft Edge WebView2 to open. You can install Watchkeeper first.",14));
            runtime.Children.Add(LinkButton("Get WebView2",RuntimePage));
            Activated += (s,e) => {
                if(busy)return;
                RefreshRuntime();
                if(!done && (live.IsChecked==true || autoOpen.IsChecked==true))RefreshMods();
            };
            RefreshRuntime();
        }
    }

    void BuildOptions() {
        primary.Content=existing ? "Apply changes" : "Install";
        setup.Children.Add(Heading(existing ? "Change your installation" : "Install for your Windows account"));
        setup.Children.Add(Note(existing
            ? "Setup will refresh the app and apply your choices. Your layouts and pins stay in place."
            : "Open Watchkeeper from the Start menu. It follows your game saves without any mods."));
        shortcut.IsChecked=!existing || SetupEngine.HasDesktopShortcut;
        setup.Children.Add(shortcut);
        setup.Children.Add(new Border { Height=1, Background=Line, Margin=new Thickness(0,20,0,16) });
        setup.Children.Add(Heading("Optional game features"));
        live.IsChecked=existing && SetupEngine.HasLive;
        autoOpen.IsChecked=existing && SetupEngine.HasAutoOpen;
        foreach(var option in new[]{live,autoOpen}) {
            setup.Children.Add(option);
            if(option==live)setup.Children.Add(Note("Follow your position and ship readings between saves.",3,24));
            option.Click += (s,e) => { Alert(null); RefreshMods(); };
        }
        setup.Children.Add(mods);
        gameStatus.Margin=new Thickness(0,14,0,0);
        mods.Children.Add(gameStatus);
        chooseGame.Click += (s,e) => PickGame();
        mods.Children.Add(chooseGame);
        mods.Children.Add(loader);
        loader.Children.Add(loaderNote);
        var links=new WrapPanel();
        links.Children.Add(getLoader);
        var pick=ActionButton("Choose loader ZIP");
        pick.Click += (s,e) => {
            var dialog=new OpenFileDialog { Title="Choose the UE4SS TLC v1.4 download", Filter="ZIP archives (*.zip)|*.zip" };
            if(dialog.ShowDialog(this)!=true)return;
            if(!SetupGame.SupportedDownload(dialog.FileName)) {
                Alert("Setup needs the original UE4SS TLC v1.4 ZIP from Nexus Mods. Check the download and try again.");
                return;
            }
            loaderZip=dialog.FileName;
            Alert(null);
            RefreshMods();
        };
        links.Children.Add(pick);
        loader.Children.Add(links);
        loader.Children.Add(archive);
        mods.Children.Add(Note("Close the game and back up your saves before installing mods.",10));
        bin=(existing ? SetupEngine.KnownGame : null) ?? SetupGame.Detect();
        RefreshMods();
    }

    void PickGame() {
        var dialog=new OpenFileDialog { Title="Choose The Last Caretaker",
            Filter="The Last Caretaker|VoyageSteam-Win64-Shipping.exe;Voyage.exe;VoyageSteam.exe|Applications (*.exe)|*.exe" };
        if(dialog.ShowDialog(this)!=true)return;
        string folder=Path.GetDirectoryName(dialog.FileName);
        string candidate=SetupGame.IsGame(folder) ? folder : Path.Combine(folder,@"Voyage\Binaries\Win64");
        if(!SetupGame.IsGame(candidate)) {
            Alert("Couldn't find The Last Caretaker there. Choose the game's executable or leave both game features off.");
            return;
        }
        bin=candidate;
        Alert(null);
        RefreshMods();
    }

    void RefreshMods() {
        bool wanted=live.IsChecked==true || autoOpen.IsChecked==true;
        bool found=!String.IsNullOrEmpty(bin) && SetupGame.IsGame(bin);
        bool missing=found && !SetupGame.HasLoader(bin);
        string conflict=missing ? SetupGame.LoaderIssue(bin) : null;
        bool needsLoader=missing && conflict==null;
        if(wanted && needsLoader) {
            if(!File.Exists(loaderZip)) {
                var home=Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
                loaderZip=SetupGame.FindDownload(Path.Combine(home,"Downloads"));
            }
            loaderNote.Text=(loaderZip==null
                ? "Get UE4SS TLC v1.4 from Nexus Mods and return here. Setup checks Downloads for the ZIP. You can also choose it below."
                : "Setup will install UE4SS TLC v1.4 from the ZIP below.")+
                " The shared loader stays installed if you remove Watchkeeper.";
            getLoader.Visibility=loaderZip==null ? Visibility.Visible : Visibility.Collapsed;
            archive.Text=loaderZip==null ? "" : Path.GetFileName(loaderZip);
            archive.Visibility=loaderZip==null ? Visibility.Collapsed : Visibility.Visible;
        }
        mods.Visibility=wanted ? Visibility.Visible : Visibility.Collapsed;
        chooseGame.Visibility=found ? Visibility.Collapsed : Visibility.Visible;
        loader.Visibility=needsLoader ? Visibility.Visible : Visibility.Collapsed;
        gameStatus.Text=conflict ?? (!found ? "Setup couldn't find The Last Caretaker. Choose the game file or leave both game features off."
            : needsLoader ? "Game found. These features need the UE4SS mod loader." : "The Last Caretaker and UE4SS were found.");
        primary.IsEnabled=!wanted || (found && conflict==null && (!needsLoader || loaderZip!=null));
    }

    void RefreshRuntime() {
        bool ready=SetupEngine.HasRuntime;
        runtime.Visibility=ready ? Visibility.Collapsed : Visibility.Visible;
        if(done)primary.Visibility=ready ? Visibility.Visible : Visibility.Collapsed;
    }

    async void Apply() {
        if(busy || done)return;
        bool desktop=shortcut.IsChecked==true, track=live.IsChecked==true, start=autoOpen.IsChecked==true;
        string zip=loader.Visibility==Visibility.Visible && (track || start) ? loaderZip : null;
        busy=true;
        Alert(null);
        primary.IsEnabled=cancel.IsEnabled=setup.IsEnabled=runtime.IsEnabled=false;
        primary.Content=uninstall ? "Uninstalling..." : "Installing...";
        progress.IsIndeterminate=true;
        progress.Visibility=Visibility.Visible;
        try {
            string warning=await Task.Run(() => uninstall ? SetupEngine.Uninstall() :
                SetupEngine.Install(desktop,track,start,bin,zip));
            done=true;
            setup.Visibility=Visibility.Collapsed;
            completion.Children.Add(Heading(uninstall ? "Watchkeeper was removed" : "Watchkeeper is installed"));
            if(!uninstall)completion.Children.Add(Note(track
                ? "Load your world and click the status at the top right of Watchkeeper. Look for Connected under Live tracking."
                : "Load your world. Watchkeeper will refresh when the game saves."));
            cancel.Content="Finish";
            primary.Content="Launch Watchkeeper";
            if(uninstall)primary.Visibility=Visibility.Collapsed;
            else RefreshRuntime();
            Alert(warning);
        } catch(Exception ex) {
            primary.Content=uninstall ? "Uninstall" : existing ? "Apply changes" : "Install";
            Alert(ex.Message);
        } finally {
            progress.IsIndeterminate=false;
            progress.Visibility=Visibility.Collapsed;
            primary.IsEnabled=cancel.IsEnabled=setup.IsEnabled=runtime.IsEnabled=true;
            busy=false;
            if(done)cancel.Focus();
        }
    }

    void Launch() {
        try { SetupEngine.Launch(); Close(); }
        catch(Exception ex) { Alert(ex.Message); }
    }
    void Alert(string message) {
        notice.Text=message ?? "";
        bool show=!String.IsNullOrWhiteSpace(message);
        notice.Visibility=show ? Visibility.Visible : Visibility.Collapsed;
        if(show)Dispatcher.InvokeAsync(() => notice.BringIntoView());
    }
    Button LinkButton(string label,string url) {
        var button=ActionButton(label);
        button.Click += (s,e) => {
            try { Process.Start(new ProcessStartInfo(url){UseShellExecute=true}); }
            catch(Exception) { Alert("Open this link in your browser to continue.\n"+url); }
        };
        return button;
    }
    static SolidColorBrush Ink(byte r,byte g,byte b) {
        var brush=new SolidColorBrush(Color.FromRgb(r,g,b));
        brush.Freeze();
        return brush;
    }
    static TextBlock Heading(string text) {
        return new TextBlock { Text=text, TextWrapping=TextWrapping.Wrap, Foreground=Light,
            FontSize=18, FontWeight=FontWeights.SemiBold, Margin=new Thickness(0,0,0,5) };
    }
    static TextBlock Note(string text,double top=0,double left=0) {
        return new TextBlock { Text=text, TextWrapping=TextWrapping.Wrap, Foreground=Muted,
            LineHeight=20, Margin=new Thickness(left,top,0,0) };
    }
    static CheckBox Option(string label) {
        var item=new CheckBox { Content=new TextBlock { Text=label, TextWrapping=TextWrapping.Wrap },
            Foreground=Light, FontWeight=FontWeights.SemiBold, Padding=new Thickness(7,0,0,0),
            VerticalContentAlignment=VerticalAlignment.Center, Margin=new Thickness(0,12,0,0) };
        AutomationProperties.SetName(item,label);
        return item;
    }
    static Button ActionButton(string label,bool main=false) {
        var button=new Button { Content=label, Foreground=Navy, Background=main ? Orange : Ink(211,229,236),
            BorderThickness=new Thickness(0), FontWeight=FontWeights.SemiBold, Padding=new Thickness(16,8,16,8),
            MinWidth=90, MinHeight=36, HorizontalAlignment=HorizontalAlignment.Left, Margin=new Thickness(0,8,6,0) };
        return button;
    }
}
