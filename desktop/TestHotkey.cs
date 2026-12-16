// SPDX-License-Identifier: GPL-3.0-or-later
#if HOTKEY_TEST
using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Interop;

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
                    new WindowPlacement(reopened,path);
                    Check(reopened.WindowState==WindowState.Maximized,"maximized relaunch");
                    Check(Math.Abs(origin.Width-reopened.Width)<=1 && Math.Abs(origin.Height-reopened.Height)<=1 &&
                        Math.Abs(origin.X-reopened.Left)<=1 && Math.Abs(origin.Y-reopened.Top)<=1,"restore rectangle relaunch");
                } finally {reopened.Close();}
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
    [STAThread] static int Main() {
        CheckPlacement();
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
