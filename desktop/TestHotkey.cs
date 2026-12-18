// SPDX-License-Identifier: GPL-3.0-or-later
#if HOTKEY_TEST
using System;
using System.Collections.Generic;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Interop;
using System.Windows.Threading;

// Use one never-shown HWND for WPF dispatch; no system shortcut or focus
// change is involved. The two fake HWNDs are used for comparisons only.
internal static class TestHotkey {
    [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr hwnd,int message,IntPtr wParam,IntPtr lParam);
    static readonly IntPtr game=(IntPtr)12, other=(IntPtr)13;
    static void Check(bool ok,string message) {
        if(!ok)throw new Exception("Dashboard shortcut: "+message);
    }
    sealed class Fixture : DashboardHotkey.Desktop {
        internal readonly IntPtr viewer;
        internal readonly HashSet<int> bound=new HashSet<int>();
        internal IntPtr foreground;
        internal bool conflict,visible=true,running=true,minimized;
        internal int key,id,mods,shows,hides,recovers;
        internal Fixture(Window window):base(window) {
            viewer=foreground=new WindowInteropHelper(window).Handle;
        }
        internal override bool Bind(int slot,int modifiers,int vk) {
            if(conflict)return false;
            Check(bound.Add(slot),"overwrote an active registration");
            key=vk;mods=modifiers;id=slot;
            return true;
        }
        internal override void Release(int slot) {Check(bound.Remove(slot),"released unknown registration");}
        internal override bool Minimized {get{return minimized;}}
        internal override IntPtr Foreground() {return foreground;}
        internal override bool IsGame(IntPtr target) {return visible && target==game;}
        internal override IntPtr FindGame(out bool found) {found=running;return visible?game:IntPtr.Zero;}
        internal override void Show(IntPtr target) {
            Check(target==IntPtr.Zero || IsGame(target),"invalid game monitor");
            shows++;minimized=false;foreground=viewer;
            if(target==game)PlaceOnGameScreen(System.Windows.Forms.Screen.FromHandle(viewer));
        }
        internal override bool Hide(IntPtr target) {
            Check(target==IntPtr.Zero?!running:IsGame(target),"invalid game destination");
            hides++;minimized=true;foreground=target;
            return true;
        }
        internal override void Recover() {recovers++;minimized=false;}
        internal void Press() {SendMessage(viewer,0x312,(IntPtr)id,(IntPtr)((key<<16)|mods));}
    }
    static void CheckPlacement() {
        string folder=Path.Combine(Path.GetTempPath(),"wk-layout-"+Guid.NewGuid().ToString("N"));
        string path=Path.Combine(folder,"window.json");
        try {
            Check(WindowPlacement.Read(path)==null,"first run");
            var saved=new WindowPlacement.Saved{Display="removed monitor",X=128,Y=84,Width=960,Height=610};
            WindowPlacement.Write(path,saved);
            saved=WindowPlacement.Read(path);
            Check(saved!=null && saved.Fit(new Rect(-1920,0,1920,1080),750,510)==new Rect(-1792,84,960,610),
                "monitor moved to a negative origin");
            Check(saved.Fit(new Rect(0,25,820,565),750,510)==new Rect(0,25,820,565),"work area shrank");
            var test=new Window {MinWidth=750,MinHeight=510,ShowActivated=false,ShowInTaskbar=false,
                WindowStartupLocation=WindowStartupLocation.Manual};
            try {
                var profile=new WindowPlacement(test,path);
                var origin=new Rect(test.Left,test.Top,test.Width,test.Height);
                Check(origin.Left>=0 && origin.Top>=0,"disconnected monitor");
                new WindowInteropHelper(test).EnsureHandle();
                test.WindowState=WindowState.Minimized;
                profile.Save();
                var normal=WindowPlacement.Read(path);
                Check(normal!=null && normal.Display!="removed monitor" && !normal.Maximized,"normal saved minimized");
                test.WindowState=WindowState.Normal;
                profile.SetFullScreen(true);
                profile.Save();
                Check(!WindowPlacement.Read(path).Maximized,"temporary full screen saved as maximized");
                profile.SetFullScreen(false);
                test.WindowState=WindowState.Maximized;
                test.WindowState=WindowState.Minimized;
                profile.Save();
                Check(WindowPlacement.Read(path).Maximized,"maximized saved minimized");
                profile.Restore();
                Check(test.WindowState==WindowState.Maximized,"desktop shortcut lost maximize");
                var reopened=new Window {ShowActivated=false,ShowInTaskbar=false,MinWidth=750,MinHeight=510};
                try {
                    // Beta 7 and 8 set Maximized here, which made Window.Show throw.
                    var deferred=new WindowPlacement(reopened,path);
                    Check(reopened.WindowState==WindowState.Normal && deferred.MaximizePending,"automatic maximized relaunch");
                    Check(Math.Abs(origin.Width-reopened.Width)<=1 && Math.Abs(origin.Height-reopened.Height)<=1 &&
                        Math.Abs(origin.X-reopened.Left)<=1 && Math.Abs(origin.Y-reopened.Top)<=1,"restore rectangle relaunch");
                } finally {reopened.Close();}
                var manual=new Window {ShowActivated=true,ShowInTaskbar=false,MinWidth=750,MinHeight=510};
                try {
                    var early=new WindowPlacement(manual,path);
                    Check(early.MaximizePending && manual.WindowState==WindowState.Normal,"manual maximize before the window exists");
                    new WindowInteropHelper(manual).EnsureHandle();
                    Check(!early.MaximizePending && manual.WindowState==WindowState.Maximized,"manual maximized relaunch");
                } finally {manual.Close();}
                test.WindowState=WindowState.Normal;
                test.Width=795;test.Height=540;
                profile.Save();
                var resized=new Window {ShowActivated=false,ShowInTaskbar=false,MinWidth=750,MinHeight=510};
                try {
                    new WindowPlacement(resized,path);
                    Check(resized.WindowState==WindowState.Normal && Math.Abs(resized.Width-795)<=1 &&
                        Math.Abs(resized.Height-540)<=1,"new size after unmaximizing and restarting");
                } finally {resized.Close();}
                Check(!test.IsVisible,"unexpected visible test window");
            } finally {test.Close();}
            using(File.Open(path,FileMode.Open,FileAccess.Read,FileShare.None)) {
                Check(WindowPlacement.Read(path)==null,"locked read");
                WindowPlacement.Write(path,saved);
            }
            Check(WindowPlacement.Read(path).Display!="removed monitor","locked file was replaced");
            foreach(var bad in new[]{"{","{}","null",new string('x',5000)}) {
                File.WriteAllText(path,bad);
                Check(WindowPlacement.Read(path)==null,"bad preference accepted");
            }
            Console.WriteLine("Window restart, minimized exit, full screen, monitor changes and invalid profile passed.");
        } finally {
            if(File.Exists(path))File.Delete(path);
            if(Directory.Exists(folder))Directory.Delete(folder);
        }
    }
    // Startup with shown windows. Each case builds the window the way the
    // Watchkeeper constructor does: ShowActivated first, then the placement,
    // then Show. Beta 7 and 8 threw InvalidOperationException in Show for a
    // saved maximized window. Windows are briefly visible, off the taskbar.
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr hwnd,int command);
    // A player's file from the Beta 8 crash report, as Watchkeeper writes it.
    const string PlayerFile=@"{""Display"":""\\\\.\\DISPLAY1"",""X"":205,""Y"":46,""Width"":1510,""Height"":940,""Maximized"":true}";
    // The same file as it was pasted in the report, with single backslashes.
    const string PastedFile=@"{""Display"":""\\.\DISPLAY1"",""X"":205,""Y"":46,""Width"":1510,""Height"":940,""Maximized"":true}";
    static int simulatedActivations;
    static void Pump(int ms) {
        var frame=new DispatcherFrame();
        var timer=new DispatcherTimer{Interval=TimeSpan.FromMilliseconds(ms)};
        timer.Tick+=(s,e)=>{timer.Stop();frame.Continue=false;};
        timer.Start();
        Dispatcher.PushFrame(frame);
    }
    sealed class Opened {
        internal Window Window;
        internal WindowPlacement Placement;
        internal IntPtr Handle {get{return new WindowInteropHelper(Window).Handle;}}
    }
    static Opened Open(string path,bool automatic,string label) {
        var w=new Window {Title="Watchkeeper placement test",MinWidth=750,MinHeight=510,Width=1380,Height=860,
            ShowInTaskbar=false,WindowStartupLocation=WindowStartupLocation.Manual};
        w.ShowActivated=!automatic;
        var opened=new Opened{Window=w,Placement=new WindowPlacement(w,path)};
        try {w.Show();}
        catch(InvalidOperationException e) {
            w.Close();
            throw new Exception("Window placement: "+label+(automatic?" (automatic)":" (manual)")+" crashed on show: "+e.Message);
        }
        Pump(120);
        return opened;
    }
    // Windows may refuse focus to a background test process. Then call the
    // same handler the Activated event would.
    static void Activate(Opened o) {
        o.Window.Activate();
        Pump(120);
        if(!o.Window.IsActive && o.Placement.MaximizePending) {
            typeof(WindowPlacement).GetMethod("MaximizeOnActivation",BindingFlags.NonPublic|BindingFlags.Instance)
                .Invoke(o.Placement,new object[]{o.Window,EventArgs.Empty});
            simulatedActivations++;
            Pump(60);
        }
    }
    // Watchkeeper saves in Closing, while the window handle still exists.
    static bool CloseAndRead(Opened o,string path) {
        o.Placement.Save();
        o.Window.Close();
        Pump(40);
        var saved=WindowPlacement.Read(path);
        Check(saved!=null,"window position was not saved");
        return saved.Maximized;
    }
    static void Expect(Opened o,WindowState state,bool pending,string label) {
        Check(o.Window.WindowState==state && o.Placement.MaximizePending==pending,
            label+": expected "+state+(pending?" with maximize pending":"")+", got "+o.Window.WindowState+
            (o.Placement.MaximizePending?" with maximize pending":""));
    }
    // Real minimize, restore and activation through the shortcut code. Only
    // the key registration and the game window are simulated.
    sealed class LiveDesktop : DashboardHotkey.Desktop {
        internal readonly IntPtr viewer;
        internal IntPtr foreground=game;
        internal int id,key,mods;
        internal LiveDesktop(Window window):base(window) {viewer=new WindowInteropHelper(window).Handle;}
        internal override bool Bind(int slot,int modifiers,int vk) {id=slot;key=vk;mods=modifiers;return true;}
        internal override void Release(int slot) {}
        internal override IntPtr Foreground() {return foreground;}
        internal override bool IsGame(IntPtr target) {return target==game;}
        internal override IntPtr FindGame(out bool running) {running=true;return game;}
        internal override void Show(IntPtr target) {foreground=viewer;base.Show(IntPtr.Zero);}
        internal override bool Hide(IntPtr target) {
            foreground=target;
            ShowWindow(viewer,7); // SW_SHOWMINNOACTIVE, as the real Hide does after focusing the game
            Pump(120);
            return Minimized;
        }
        internal void Press() {SendMessage(viewer,0x312,(IntPtr)id,(IntPtr)((key<<16)|mods));Pump(150);}
    }
    static void CheckStartup() {
        string folder=Path.Combine(Path.GetTempPath(),"wk-startup-"+Guid.NewGuid().ToString("N"));
        string path=Path.Combine(folder,"window.json");
        Directory.CreateDirectory(folder);
        try {
            // Affected configurations, both launches, repeated twice like a player retrying.
            foreach(var file in new[]{PlayerFile,PastedFile}) {
                for(int attempt=0;attempt<2;attempt++) {
                    File.WriteAllText(path,file);
                    var auto=Open(path,true,"affected window.json");
                    if(file==PlayerFile)Expect(auto,WindowState.Normal,true,"automatic launch with the player's file");
                    auto.Window.Close();Pump(40);
                    File.WriteAllText(path,file);
                    var manual=Open(path,false,"affected window.json");
                    if(file==PlayerFile)Expect(manual,WindowState.Maximized,false,"manual launch with the player's file");
                    manual.Window.Close();Pump(40);
                }
            }
            // The deferred maximize is kept when an automatic window is never activated.
            File.WriteAllText(path,PlayerFile);
            var o=Open(path,true,"player's file");
            Check(o.Window.Width<=1510 && o.Window.Height<=940,"saved normal size was not used");
            Check(CloseAndRead(o,path),"automatic window that was never activated lost the maximized preference");
            o=Open(path,true,"reopened without activation");
            ShowWindow(o.Handle,7);Pump(120);  // minimized and restored without focus
            ShowWindow(o.Handle,4);Pump(120);
            Expect(o,WindowState.Normal,true,"restore without focus");
            Check(CloseAndRead(o,path),"minimize and restore without focus lost the maximized preference");
            o=Open(path,true,"activation");
            Activate(o);
            Expect(o,WindowState.Maximized,false,"first activation");
            Check(CloseAndRead(o,path),"maximized after activation was not saved");
            // Normal, missing and minimized states.
            foreach(var automatic in new[]{false,true}) {
                File.Delete(path);
                o=Open(path,automatic,"first run");
                Expect(o,WindowState.Normal,false,"first run");
                Check(!CloseAndRead(o,path),"first run saved as maximized");
                o=Open(path,automatic,"normal");
                Expect(o,WindowState.Normal,false,"normal");
                o.Window.WindowState=WindowState.Minimized;Pump(80);
                Check(!CloseAndRead(o,path),"minimized from normal saved as maximized");
                o=Open(path,automatic,"after minimized exit");
                Expect(o,WindowState.Normal,false,"after minimized exit");
                o.Window.WindowState=WindowState.Maximized;Pump(80);
                o.Window.WindowState=WindowState.Minimized;Pump(80);
                Check(CloseAndRead(o,path),"minimized from maximized lost the maximized preference");
                o=Open(path,automatic,"after maximized then minimized exit");
                Expect(o,automatic?WindowState.Normal:WindowState.Maximized,automatic,"after maximized then minimized exit");
                o.Window.WindowState=WindowState.Minimized;Pump(80);
                o.Placement.Restore();Pump(80);     // a second launch raising the window
                Expect(o,WindowState.Maximized,false,"second launch restore");
                Check(CloseAndRead(o,path),"maximized preference lost after second launch restore");
            }
            // Full screen, close, reopen. Full screen itself is never saved.
            foreach(var maximizedFirst in new[]{false,true}) {
                File.WriteAllText(path,maximizedFirst?PlayerFile:PlayerFile.Replace("true","false"));
                o=Open(path,false,"before full screen");
                o.Placement.SetFullScreen(true);Pump(80);
                Check(o.Window.WindowState==WindowState.Maximized && o.Window.WindowStyle==WindowStyle.None,"enter full screen");
                Check(CloseAndRead(o,path)==maximizedFirst,"closing in full screen changed the saved preference");
                foreach(var automatic in new[]{true,false}) {
                    o=Open(path,automatic,"reopen after full screen");
                    Expect(o,maximizedFirst && !automatic?WindowState.Maximized:WindowState.Normal,maximizedFirst && automatic,"reopen after full screen");
                    o.Placement.SetFullScreen(true);Pump(80);
                    o.Placement.SetFullScreen(false);Pump(80);
                    Check(o.Window.WindowState==(maximizedFirst?WindowState.Maximized:WindowState.Normal),"leave full screen");
                    Check(CloseAndRead(o,path)==maximizedFirst,"full screen cycle changed the saved preference");
                }
            }
            // Automatic launch with the single-monitor shortcut, the game
            // closing and Watchkeeper reopening, starting from the player's file.
            File.WriteAllText(path,PlayerFile);
            for(int round=0;round<2;round++) {
                o=Open(path,true,"automatic launch with shortcut");
                var live=new LiveDesktop(o.Window);
                using(var key=new DashboardHotkey(o.Window,()=>{},()=>false,s=>{},live)) {
                    Check(key.Configure("f8")=="ok","enable shortcut");
                    Check(key.HideForGame() && o.Window.WindowState==WindowState.Minimized,"minimize for the game");
                    if(round==1) {
                        live.Press();      // bring Watchkeeper up from the game
                        Activate(o);
                        Expect(o,WindowState.Maximized,false,"shortcut raise");
                        o.Placement.SetFullScreen(true);Pump(80);
                        live.Press();      // back to the game while in full screen
                        Check(o.Window.WindowState==WindowState.Minimized,"shortcut return");
                    }
                    key.GameClosed();Pump(120);
                    Check(o.Window.WindowState!=WindowState.Minimized,"window not recovered after the game closed");
                }
                Check(CloseAndRead(o,path),"shortcut and game exit lost the maximized preference (round "+(round+1)+")");
            }
            o=Open(path,false,"manual launch after the game session");
            Expect(o,WindowState.Maximized,false,"manual launch after the game session");
            CloseAndRead(o,path);
            // Saved display missing (one monitor now) and, if present, another monitor.
            File.WriteAllText(path,PlayerFile.Replace(@"\\\\.\\DISPLAY1","removed monitor"));
            foreach(var automatic in new[]{true,false}) {
                o=Open(path,automatic,"disconnected monitor");
                var area=System.Windows.Forms.Screen.FromHandle(o.Handle);
                Check(area.Primary,"disconnected monitor did not fall back to the main screen");
                CloseAndRead(o,path);
                File.WriteAllText(path,PlayerFile.Replace(@"\\\\.\\DISPLAY1","removed monitor"));
            }
            int screens=0;
            foreach(var screen in System.Windows.Forms.Screen.AllScreens) {
                screens++;
                File.WriteAllText(path,PlayerFile.Replace(@"\\\\.\\DISPLAY1",screen.DeviceName.Replace(@"\",@"\\")));
                foreach(var automatic in new[]{true,false}) {
                    o=Open(path,automatic,"monitor "+screens);
                    if(automatic)Activate(o);
                    var actual=System.Windows.Forms.Screen.FromHandle(o.Handle);
                    Check(actual.DeviceName==screen.DeviceName,"opened on the wrong monitor: expected "+screen.DeviceName+" "+screen.WorkingArea+
                        ", got "+actual.DeviceName+" with window "+o.Window.Left+","+o.Window.Top+" "+o.Window.Width+"x"+o.Window.Height+" "+o.Window.WindowState+
                        (automatic?" automatic":" manual"));
                    Check(CloseAndRead(o,path),"maximized preference lost on monitor "+screens);
                }
            }
            Console.WriteLine("Startup with affected, normal, maximized and minimized windows, full screen, shortcut, game exit and "+
                screens+" monitor(s) passed"+(simulatedActivations>0?" ("+simulatedActivations+" activations simulated: Windows kept focus elsewhere).":"."));
        } finally {
            foreach(var f in Directory.GetFiles(folder))File.Delete(f);
            Directory.Delete(folder);
        }
    }
    // The window class must choose ShowActivated before creating the placement.
    static void CheckSource() {
        var source=File.ReadAllText(Path.Combine("desktop","Watchkeeper.cs"));
        int activated=source.IndexOf("ShowActivated=!automaticStart;",StringComparison.Ordinal);
        int placement=source.IndexOf("placement=new WindowPlacement(",StringComparison.Ordinal);
        Check(activated>0 && placement>activated && source.IndexOf("ShowActivated=false",StringComparison.Ordinal)<0,
            "Watchkeeper must set ShowActivated from the launch type before restoring the window");
    }
    [STAThread] static int Main() {
        CheckSource();
        CheckPlacement();
        CheckStartup();
        var window=new Window {ShowActivated=false,ShowInTaskbar=false,Width=924,Height=633,Left=40,Top=27};
        new WindowInteropHelper(window).EnsureHandle();
        try {
            var os=new Fixture(window);
            string reason="";
            bool busy=false;
            int focus=0;
            using(var key=new DashboardHotkey(window,()=>focus++,()=>busy,s=>reason=s,os)) {
                Check(key.Key=="off" && os.bound.Count==0 && !key.HideForGame(),"default");
                Check(key.Configure("custom")=="error","unknown key");
                Check(key.Configure("f8")=="ok" && os.key==0x77 && os.mods==0x4000,"F8");
                os.conflict=true;
                Check(key.Configure("f7")=="conflict" && key.Key=="f8" && os.bound.Count==1,"lost old binding");
                os.conflict=false;
                busy=true;
                os.Press();
                Check(!key.HideForGame() && os.hides==0 && key.Configure("off")=="busy","blocked action");
                busy=false;
                var bounds=new Rect(window.Left,window.Top,window.Width,window.Height);
                os.Press();
                Check(os.hides==1 && os.foreground==game,"focus game without prior handle");
                os.Press();
                Check(os.shows==1 && focus==1 && os.foreground==os.viewer,"focus dashboard");
                Check(window.WindowState==WindowState.Normal &&
                    bounds==new Rect(window.Left,window.Top,window.Width,window.Height),"resized dashboard moved or maximized");
                Check(key.Configure("f7")=="ok" && os.key==0x76,"F7");
                Check(key.Configure("ctrl-alt-w")=="ok" && os.key=='W' && os.mods==0x4003,"Ctrl+Alt+W");
                Check(key.Configure("ctrl-shift-space")=="ok" && os.key==32 && os.mods==0x4006,"Ctrl+Shift+Space");
                Check(os.bound.Count==1 && key.HideForGame() && os.hides==2,"return");
                key.GameClosed();
                Check(os.recovers==1 && !os.minimized,"recover after game close");
                os.foreground=os.viewer;
                os.visible=false;
                os.Press();
                Check(!os.minimized && !key.HideForGame(),"game has no window yet");
                os.running=false;
                os.Press();
                Check(os.minimized && os.foreground==IntPtr.Zero,"minimize without a game");
                key.GameClosed();
                Check(os.recovers==1 && os.minimized,"manual minimize should stay minimized");
                key.Raise();
                os.foreground=other;
                os.Press();
                Check(os.shows==2 && !key.HideForGame(),"wrong foreground window");
                key.Refresh();
                Check(os.bound.Count==0,"unrelated app retained key");
                os.visible=os.running=true;
                os.foreground=game;
                key.Refresh();
                Check(os.bound.Count==1 && key.HideForGame(),"rebind in game");
                os.foreground=other;
                key.Refresh();
                os.conflict=true;os.foreground=game;
                key.Refresh();
                Check(reason=="conflict" && key.Key=="off" && os.bound.Count==0 && !os.minimized,"late key conflict");
                os.conflict=false;
                Check(key.Configure("f8")=="ok" && key.Configure("off")=="ok" && os.bound.Count==0,"off");
                Check(key.Configure("f7")=="ok","re-enable");
                window.WindowState=WindowState.Maximized;
                os.foreground=os.viewer;
                os.Press();os.Press();
                Check(os.foreground==os.viewer && window.WindowState==WindowState.Maximized,"lost maximized state");
                window.WindowState=WindowState.Normal;
                window.Width=810;window.Height=575;
                os.Press();os.Press();
                Check(os.foreground==os.viewer && window.WindowState==WindowState.Normal &&
                    window.Width==810 && window.Height==575,"latest window size lost after unmaximizing");
            }
            Check(os.bound.Count==0 && !window.IsVisible,"cleanup");
        } finally {window.Close();}
        Console.WriteLine("Dashboard shortcut scope, conflicts, window placement, game return, recovery and disposal passed.");
        return 0;
    }
}
#endif
