// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Interop;
using System.Windows.Threading;
using Screen=System.Windows.Forms.Screen;

// Windows supplies just the requested chord. No keyboard hook, game code or
// second WebView is needed. Release the shortcut when another app has focus.
internal sealed class DashboardHotkey : IDisposable {
    const int Hotkey=0x0312, NoRepeat=0x4000, Ctrl=2, Alt=1, Shift=4;
    const int First=0x5741, Second=0x5742;
    readonly Window window;
    readonly Desktop desktop;
    readonly IntPtr handle;
    readonly HwndSource source;
    readonly Action focusViewer;
    readonly Func<bool> blocked;
    readonly Action<string> notifyFailure;
    readonly DispatcherTimer timer;
    IntPtr game,observed;
    int registration;
    bool disposed,hiddenForGame;
    internal string Key {get;private set;}="off";

    internal DashboardHotkey(Window window,Action focusViewer,Func<bool> blocked,
                             Action<string> notifyFailure,Desktop desktop=null) {
        this.window=window;
        this.desktop=desktop??new Desktop(window);
        this.focusViewer=focusViewer;
        this.blocked=blocked;
        this.notifyFailure=notifyFailure;
        handle=new WindowInteropHelper(window).Handle;
        source=HwndSource.FromHwnd(handle);
        source.AddHook(Message);
        window.StateChanged+=OnWindowState;
        timer=new DispatcherTimer(DispatcherPriority.Normal,window.Dispatcher) {Interval=TimeSpan.FromMilliseconds(200)};
        timer.Tick+=(s,e)=>Refresh();
    }
    bool Bind(string key,int id) {
        switch(key) {
            case "f7":return desktop.Bind(id,NoRepeat,0x76);
            case "f8":return desktop.Bind(id,NoRepeat,0x77);
            case "ctrl-alt-w":return desktop.Bind(id,NoRepeat|Ctrl|Alt,'W');
            case "ctrl-shift-space":return desktop.Bind(id,NoRepeat|Ctrl|Shift,0x20);
            default:return false;
        }
    }
    void Release() {
        if(registration!=0 && !source.IsDisposed)desktop.Release(registration);
        registration=0;
    }
    bool InScope(IntPtr foreground) {
        if(foreground==handle)return true;
        if(!desktop.IsGame(foreground))return false;
        game=foreground;
        return true;
    }
    internal string Configure(string key) {
        try {
            if(disposed || source.IsDisposed)return "error";
            if(blocked())return "busy";
            if(key==Key)return "ok";
            if(key!="off" && key!="f7" && key!="f8" && key!="ctrl-alt-w" && key!="ctrl-shift-space")return "error";
            if(key=="off") {
                Stop();
                return "ok";
            }
            var foreground=desktop.Foreground();
            bool active=InScope(foreground);
            // Reserve the replacement before giving up the working key.
            int next=registration==First?Second:First;
            if(!Bind(key,next))return "conflict";
            Release();
            if(active)registration=next;
            else desktop.Release(next);
            Key=key;
            observed=foreground;
            timer.Start();
            return "ok";
        } catch(Exception) {return "error";}
    }
    void Stop() {
        timer.Stop();
        Release();
        Key="off";
        GameClosed();
    }
    void Failed(string reason) {
        Stop();
        notifyFailure(reason);
    }
    internal void Refresh() {
        if(disposed || Key=="off")return;
        try {
            var foreground=desktop.Foreground();
            if(foreground==observed)return;
            observed=foreground;
            if(!InScope(foreground))Release();
            else if(registration==0) {
                if(Bind(Key,First))registration=First;
                else Failed("conflict");
            }
        } catch(Exception) {Failed("error");}
    }
    IntPtr Message(IntPtr hwnd,int message,IntPtr w,IntPtr l,ref bool handled) {
        if(message!=Hotkey || disposed || registration==0 || w!=(IntPtr)registration)return IntPtr.Zero;
        handled=true;
        try {
            if(blocked())return IntPtr.Zero;
            var foreground=desktop.Foreground();
            if(foreground==handle)Hide(true);
            else if(InScope(foreground))Raise();
        } catch(Exception) {Failed("error");}
        return IntPtr.Zero;
    }
    internal void Raise() {
        if(disposed || source.IsDisposed)return;
        hiddenForGame=false;
        var foreground=desktop.Foreground();
        var target=Key!="off" && desktop.IsGame(foreground)?foreground:IntPtr.Zero;
        if(target!=IntPtr.Zero)game=target;
        desktop.Show(target);
        focusViewer();
    }
    // Only an explicit shortcut press can minimize in the absence of the
    // game. An auto-start or Return action should wait for a real window.
    bool Hide(bool allowWithoutGame) {
        if(desktop.Minimized)return true;
        var foreground=desktop.Foreground();
        if(!InScope(foreground))return false;
        if(!desktop.IsGame(game)) {
            bool running;
            game=desktop.FindGame(out running);
            if(game==IntPtr.Zero && (running || !allowWithoutGame))return false;
        }
        if(!desktop.Hide(game))return false;
        hiddenForGame=game!=IntPtr.Zero;
        return true;
    }
    internal bool HideForGame() {
        try {
            return !disposed && !source.IsDisposed && Key!="off" && !blocked() && Hide(false);
        } catch(Exception) {return false;}
    }
    internal void GameClosed() {
        game=IntPtr.Zero;
        if(hiddenForGame && !disposed && !source.IsDisposed && desktop.Minimized)desktop.Recover();
        hiddenForGame=false;
    }
    void OnWindowState(object sender,EventArgs e) {
        // A manual taskbar restore ends our claim on the next minimize.
        if(!desktop.Minimized)hiddenForGame=false;
    }
    public void Dispose() {
        if(disposed)return;
        disposed=true;
        Stop();
        window.StateChanged-=OnWindowState;
        if(!source.IsDisposed)source.RemoveHook(Message);
    }

    // Keep OS actions replaceable so release tests never grab a real key,
    // start a game, show a window or change the foreground application.
    internal class Desktop {
        [DllImport("user32.dll")] static extern bool RegisterHotKey(IntPtr hwnd,int id,int modifiers,int key);
        [DllImport("user32.dll")] static extern bool UnregisterHotKey(IntPtr hwnd,int id);
        [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr hwnd);
        [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
        [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hwnd);
        [DllImport("user32.dll")] static extern int GetWindowThreadProcessId(IntPtr hwnd,out int pid);
        [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr hwnd,int command);
        static readonly string[] names={"VoyageSteam-Win64-Shipping","Voyage-Win64-Shipping","Voyage"};
        readonly Window window;
        readonly IntPtr handle;
        readonly int session;
        internal Desktop(Window window) {
            this.window=window;
            handle=new WindowInteropHelper(window).Handle;
            using(var self=Process.GetCurrentProcess())session=self.SessionId;
        }
        internal virtual bool Bind(int id,int modifiers,int key) {return RegisterHotKey(handle,id,modifiers,key);}
        internal virtual void Release(int id) {UnregisterHotKey(handle,id);}
        internal virtual IntPtr Foreground() {return GetForegroundWindow();}
        internal virtual bool Minimized {get{return window.WindowState==WindowState.Minimized;}}
        internal virtual bool IsGame(IntPtr hwnd) {
            int pid;
            if(hwnd==IntPtr.Zero || hwnd==handle || !IsWindowVisible(hwnd) ||
                GetWindowThreadProcessId(hwnd,out pid)==0)return false;
            try {
                using(var process=Process.GetProcessById(pid))
                    return process.SessionId==session && Array.Exists(names,n=>String.Equals(
                        process.ProcessName,n,StringComparison.OrdinalIgnoreCase));
            } catch(InvalidOperationException) {} catch(ArgumentException) {} catch(System.ComponentModel.Win32Exception) {}
            return false;
        }
        internal virtual IntPtr FindGame(out bool running) {
            running=false;
            foreach(var name in names) {
                var candidates=Process.GetProcessesByName(name);
                try {
                    foreach(var p in candidates) {
                        if(p.SessionId!=session)continue;
                        running=true;
                        var candidate=p.MainWindowHandle;
                        if(IsGame(candidate))return candidate;
                    }
                } finally {foreach(var p in candidates)p.Dispose();}
            }
            return IntPtr.Zero;
        }
        internal void PlaceOnGameScreen(Screen monitor) {
            // Windows already restored the player's size, position and snap
            // layout. Only change the bounds if the game is on another screen.
            if(monitor.Equals(Screen.FromHandle(handle)))return;
            bool maximized=window.WindowState==WindowState.Maximized;
            if(maximized)window.WindowState=WindowState.Normal;
            var area=monitor.WorkingArea;
            var transform=HwndSource.FromHwnd(handle).CompositionTarget.TransformFromDevice;
            var r=new Rect(transform.Transform(new Point(area.Left,area.Top)),
                transform.Transform(new Point(area.Right,area.Bottom)));
            window.Width=Math.Max(window.MinWidth,Math.Min(window.Width,r.Width));
            window.Height=Math.Max(window.MinHeight,Math.Min(window.Height,r.Height));
            window.Left=r.Left+Math.Max(0,(r.Width-window.Width)/2);
            window.Top=r.Top+Math.Max(0,(r.Height-window.Height)/2);
            if(maximized)window.WindowState=WindowState.Maximized;
        }
        internal virtual void Show(IntPtr game) {
            if(Minimized)ShowWindow(handle,9); // SW_RESTORE, including a previous maximize
            if(game!=IntPtr.Zero)PlaceOnGameScreen(Screen.FromHandle(game));
            if(!window.Activate())SetForegroundWindow(handle);
        }
        internal virtual bool Hide(IntPtr game) {
            if(game!=IntPtr.Zero) {
                if(!IsGame(game))return false;
                if(IsIconic(game))ShowWindow(game,9);
                if(Foreground()!=game && !SetForegroundWindow(game))return false;
            }
            ShowWindow(handle,7); // SW_SHOWMINNOACTIVE
            return IsIconic(handle);
        }
        internal virtual void Recover() {
            ShowWindow(handle,4); // SW_SHOWNOACTIVATE
        }
    }
}
