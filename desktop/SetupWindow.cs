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
    const string RuntimePage = "https://developer.microsoft.com/microsoft-edge/webview2/";
    static readonly SolidColorBrush Navy = Ink(9,26,36), Panel = Ink(16,38,51), Line = Ink(45,70,83);
    static readonly SolidColorBrush Light = Ink(243,250,252), Muted = Ink(187,207,216), Orange = Ink(255,100,31);
    readonly bool uninstall, existing;
    readonly StackPanel setup = new StackPanel(), mods = new StackPanel(), loader = new StackPanel();
    readonly StackPanel runtime = new StackPanel(), completion = new StackPanel();
    readonly CheckBox shortcut = Option("Create a desktop shortcut");
    readonly CheckBox live = Option("Live tracking");
    readonly CheckBox autoOpen = Option("Open Watchkeeper with the game");
    readonly TextBlock gameStatus = Note(""), notice = Note("");
    readonly CheckBox installLoader = Option("Install UE4SS 4.0.0 with Watchkeeper");
    readonly Button skipLoader = ActionButton("Continue without UE4SS");
    readonly Button chooseGame = ActionButton("Choose game file");
    readonly Button primary = ActionButton("", true), cancel = ActionButton("Cancel");
    readonly Button discord;
    readonly ProgressBar progress = new ProgressBar { Height=4, Foreground=Orange, Background=Line };
    string bin, offeredBin;
    bool busy, done;

    internal SetupWindow(bool uninstall) {
        this.uninstall = uninstall;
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

        var actions = new DockPanel { Margin=new Thickness(26,10,20,15) };
        if(!uninstall) {
            discord=DiscordButton();
            DockPanel.SetDock(discord,Dock.Left);
            actions.Children.Add(discord);
            // The completion action is wider than Install. On narrow
            // windows give the invitation its own row so both stay usable.
            actions.SizeChanged += (s,e) => DockPanel.SetDock(discord,
                e.NewSize.Width < 380 ? Dock.Top : Dock.Left);
        }
        var buttons = new WrapPanel { HorizontalAlignment=HorizontalAlignment.Right, VerticalAlignment=VerticalAlignment.Center };
        cancel.IsCancel=true;
        cancel.Click += (s,e) => Close();
        primary.IsDefault=true;
        primary.IsEnabledChanged += (s,e) => primary.Opacity=primary.IsEnabled ? 1.0 : 0.6;
        primary.Click += (s,e) => { if(done)Launch(); else Apply(); };
        buttons.Children.Add(cancel);
        buttons.Children.Add(primary);
        actions.Children.Add(buttons);
        DockPanel.SetDock(actions,Dock.Bottom);
        shell.Children.Add(actions);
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
            : "Open Watchkeeper from the Start menu. You can install it without mods or an existing save."));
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
        mods.Children.Add(Note("Close the game and back up any existing saves before installing mods.",10));
        mods.Children.Add(loader);
        loader.Children.Add(installLoader);
        loader.Children.Add(Note("Setup includes this mod loader. It stays in your game folder if you uninstall Watchkeeper. Skip it to use save tracking only.",3,24));
        installLoader.Click += (s,e) => { Alert(null); RefreshMods(); };
        skipLoader.Click += (s,e) => {
            live.IsChecked=autoOpen.IsChecked=false;
            Alert(null);
            RefreshMods();
            primary.Focus();
        };
        loader.Children.Add(skipLoader);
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
        bool found=wanted && SetupGame.IsGame(bin);
        bool missing=found && !SetupGame.HasLoader(bin);
        string conflict=missing ? SetupGame.LoaderIssue(bin) : null;
        bool needsLoader=missing && conflict==null;
        // Consent applies only to the current game folder while its loader is missing.
        if(!needsLoader || !SetupEngine.Same(offeredBin,bin))installLoader.IsChecked=false;
        offeredBin=needsLoader ? bin : null;
        mods.Visibility=wanted ? Visibility.Visible : Visibility.Collapsed;
        chooseGame.Visibility=found ? Visibility.Collapsed : Visibility.Visible;
        loader.Visibility=needsLoader ? Visibility.Visible : Visibility.Collapsed;
        gameStatus.Text=conflict ?? (!found ? "Setup couldn't find The Last Caretaker. Choose the game file or leave both game features off."
            : needsLoader ? "UE4SS is missing. Live tracking and automatic launch both require it."
            : "The Last Caretaker and UE4SS were found. Setup will keep your existing loader.");
        primary.IsEnabled=!wanted || (found && conflict==null && (!needsLoader || installLoader.IsChecked==true));
    }

    void RefreshRuntime() {
        bool ready=SetupEngine.HasRuntime;
        runtime.Visibility=ready ? Visibility.Collapsed : Visibility.Visible;
        if(done)primary.Visibility=ready ? Visibility.Visible : Visibility.Collapsed;
    }

    async void Apply() {
        if(busy || done)return;
        if(!uninstall) {
            RefreshMods();
            if(!primary.IsEnabled)return;
        }
        bool desktop=shortcut.IsChecked==true, track=live.IsChecked==true, start=autoOpen.IsChecked==true;
        bool allowLoader=offeredBin!=null && installLoader.IsChecked==true;
        string gameFolder=bin;
        busy=true;
        Alert(null);
        primary.IsEnabled=cancel.IsEnabled=setup.IsEnabled=runtime.IsEnabled=false;
        if(discord!=null)discord.IsEnabled=false;
        primary.Content=uninstall ? "Uninstalling..." : "Installing...";
        progress.IsIndeterminate=true;
        progress.Visibility=Visibility.Visible;
        try {
            string warning=await Task.Run(() => uninstall ? SetupEngine.Uninstall() :
                SetupEngine.Install(desktop,track,start,gameFolder,allowLoader));
            done=true;
            setup.Visibility=Visibility.Collapsed;
            completion.Children.Add(Heading(uninstall ? "Watchkeeper was removed" : "Watchkeeper is installed"));
            if(!uninstall)completion.Children.Add(Note(track
                ? "Start a new game or load a world. Click the status at the top right of Watchkeeper and look for Connected under Live tracking."
                : "Start a new game or load a world. Watchkeeper will pick up your first save and refresh each time the game saves."));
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
            if(discord!=null)discord.IsEnabled=true;
            busy=false;
            if(done)cancel.Focus();
            else if(!uninstall)RefreshMods();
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
    Button DiscordButton() {
        const string label="Join Discord";
        var button=LinkButton(label,ReleaseFeed.DiscordInvite);
        button.ToolTip="Open the Watchkeeper Discord invitation in your browser";
        AutomationProperties.SetName(button,label);
        AutomationProperties.SetHelpText(button,(string)button.ToolTip);
        button.Margin=new Thickness(0,8,12,0);
        button.VerticalAlignment=VerticalAlignment.Center;
        button.Background=Navy;
        button.Padding=new Thickness(0);
        var row=new StackPanel { Orientation=Orientation.Horizontal, VerticalAlignment=VerticalAlignment.Center };
        var mark=Geometry.Parse("M4 4 Q6 2.6 9 2.2 L10 4 Q12 3.7 14 4 L15 2.2 Q18 2.6 20 4 Q23.5 9.8 23 16 Q21 18 17 19 L15.5 16.8 L18 15.5 Q12 18.3 6 15.5 L8.5 16.8 L7 19 Q3 18 1 16 Q.5 9.8 4 4 Z M6.5 11 A2 2.4 0 1 1 10.5 11 A2 2.4 0 1 1 6.5 11 Z M13.5 11 A2 2.4 0 1 1 17.5 11 A2 2.4 0 1 1 13.5 11 Z");
        row.Children.Add(new Image { Width=25, Source=new DrawingImage(new GeometryDrawing(Brushes.White,null,mark)), Margin=new Thickness(0,0,9,0) });
        row.Children.Add(new TextBlock { Text=label, FontSize=16, FontWeight=FontWeights.SemiBold, Foreground=Brushes.White });
        var blue=Ink(88,101,242);
        var hover=Ink(71,83,205);
        var face=new Border { Background=blue, Child=row, Padding=new Thickness(15,9,15,9),
            CornerRadius=new CornerRadius(5), BorderThickness=new Thickness(2), BorderBrush=Brushes.Transparent };
        button.Content=face;
        button.MouseEnter+=(s,e)=>face.Background=hover;
        button.MouseLeave+=(s,e)=>face.Background=blue;
        button.IsKeyboardFocusedChanged+=(s,e)=>face.BorderBrush=button.IsKeyboardFocused ? Brushes.White : Brushes.Transparent;
        button.IsEnabledChanged+=(s,e)=>button.Opacity=button.IsEnabled ? 1.0 : 0.6;
        return button;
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
