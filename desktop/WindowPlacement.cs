// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.ComponentModel;
using System.IO;
using System.Linq;
using System.Web.Script.Serialization;
using System.Windows;
using System.Windows.Interop;
using Screen=System.Windows.Forms.Screen;

// Persist the normal window, even when the game closes while F8 has it
// minimized. Use WPF units relative to the monitor's usable area.
internal sealed class WindowPlacement {
    readonly Window window;
    readonly string path;
    readonly double scale;
    bool maximized,fullScreen,pendingMaximize;

    internal sealed class Saved {
        public string Display {get;set;}
        public double X {get;set;}
        public double Y {get;set;}
        public double Width {get;set;}
        public double Height {get;set;}
        public bool Maximized {get;set;}

        internal bool Valid() {
            return !String.IsNullOrWhiteSpace(Display) && Display.Length<=128 &&
                Math.Abs(X)<1000000 && Math.Abs(Y)<1000000 &&
                Width>0 && Width<1000000 && Height>0 && Height<1000000;
        }
        internal Rect Fit(Rect area,double minWidth,double minHeight) {
            var w=Math.Max(minWidth,Math.Min(Width,area.Width));
            var h=Math.Max(minHeight,Math.Min(Height,area.Height));
            return new Rect(area.Left+Math.Max(0,Math.Min(X,area.Width-w)),
                            area.Top+Math.Max(0,Math.Min(Y,area.Height-h)),w,h);
        }
    }
    internal static Saved Read(string path) {
        try {
            var file=new FileInfo(path);
            if(!file.Exists || file.Length>4096)return null;
            var settings=new JavaScriptSerializer{MaxJsonLength=4096,RecursionLimit=4}
                .Deserialize<Saved>(File.ReadAllText(path));
            return settings!=null && settings.Valid()?settings:null;
        } catch(Exception) {return null;} // A bad preference cannot prevent startup.
    }
    internal static void Write(string path,Saved settings) {
        string temp=null;
        try {
            if(!settings.Valid())return;
            Directory.CreateDirectory(Path.GetDirectoryName(path));
            temp=path+"."+Guid.NewGuid().ToString("N")+".tmp";
            File.WriteAllText(temp,new JavaScriptSerializer().Serialize(settings));
            if(File.Exists(path))File.Replace(temp,path,null);
            else File.Move(temp,path);
            temp=null;
        } catch(Exception) { /* A locked profile must not block exit or updates. */ }
        finally {if(temp!=null)try {File.Delete(temp);}catch(Exception) {}}
    }
    Rect Area(Screen screen) {
        var b=screen.WorkingArea;
        return new Rect(b.Left*scale,b.Top*scale,b.Width*scale,b.Height*scale);
    }
    internal WindowPlacement(Window window,string path) {
        this.window=window;
        this.path=path;
        using(var g=System.Drawing.Graphics.FromHwnd(IntPtr.Zero))scale=96.0/g.DpiX;
        var saved=Read(path);
        var screen=saved==null ? Screen.AllScreens.FirstOrDefault(s=>!s.Primary)
            : Screen.AllScreens.FirstOrDefault(s=>s.DeviceName==saved.Display);
        var area=Area(screen??Screen.PrimaryScreen);
        if(saved==null) {
            var w=Math.Max(window.MinWidth,Math.Min(1510,area.Width-24));
            var h=Math.Max(window.MinHeight,Math.Min(940,area.Height-24));
            saved=new Saved{X=(area.Width-w)/2,Y=(area.Height-h)/2,Width=w,Height=h};
        }
        var bounds=saved.Fit(area,window.MinWidth,window.MinHeight);
        window.Width=bounds.Width;window.Height=bounds.Height;
        window.Left=bounds.Left;window.Top=bounds.Top;
        maximized=saved.Maximized;
        // Never set Maximized before the window exists. WPF refuses to show
        // a maximized window without activating it (InvalidOperationException
        // in Window.Show, Beta 7 and 8), and it would maximize on the main
        // monitor rather than the saved one. A manual launch maximizes as
        // soon as its window handle exists, before anything is drawn. An
        // automatic launch must not take focus from the game, so it opens at
        // the saved normal size and maximizes when the player first brings
        // it up. Set ShowActivated before creating the placement.
        if(maximized) {
            pendingMaximize=true;
            if(window.ShowActivated)window.SourceInitialized+=MaximizeOnCreation;
            else window.Activated+=MaximizeOnActivation;
        }
        var state=DependencyPropertyDescriptor.FromProperty(Window.WindowStateProperty,typeof(Window));
        EventHandler observe=(s,e)=>{
            if(window.WindowState==WindowState.Maximized)pendingMaximize=false;
            // Restoring from the taskbar or the shortcut activates the window
            // before WPF reports the restored state. Maximize once it does.
            else if(pendingMaximize && window.WindowState==WindowState.Normal && window.IsActive)
                window.Dispatcher.BeginInvoke(new Action(ApplyPendingMaximize));
            // Keep the saved preference while a maximize is still deferred,
            // even if the window is shown, hidden and closed without focus.
            if(!fullScreen && !pendingMaximize && window.WindowState!=WindowState.Minimized)
                maximized=window.WindowState==WindowState.Maximized;
        };
        state.AddValueChanged(window,observe);
        window.Closed+=(s,e)=>{
            state.RemoveValueChanged(window,observe);
            window.Activated-=MaximizeOnActivation;
            window.SourceInitialized-=MaximizeOnCreation;
        };
    }
    internal bool MaximizePending {get{return pendingMaximize;}}
    void MaximizeOnCreation(object sender,EventArgs e) {ApplyPendingMaximize();}
    void MaximizeOnActivation(object sender,EventArgs e) {ApplyPendingMaximize();}
    void ApplyPendingMaximize() {
        // Still minimized: wait until the window is restored.
        if(!pendingMaximize || fullScreen || window.WindowState!=WindowState.Normal)return;
        pendingMaximize=false;
        window.Activated-=MaximizeOnActivation;
        window.SourceInitialized-=MaximizeOnCreation;
        window.WindowState=WindowState.Maximized;
    }
    internal void Restore() {
        if(window.WindowState==WindowState.Minimized)
            window.WindowState=fullScreen || maximized?WindowState.Maximized:WindowState.Normal;
    }
    internal void SetFullScreen(bool full) {
        if(full==fullScreen)return;
        // WebView full screen is temporary, independent of the title-bar setting.
        fullScreen=true;
        window.WindowStyle=full?WindowStyle.None:WindowStyle.SingleBorderWindow;
        window.WindowState=full || maximized?WindowState.Maximized:WindowState.Normal;
        fullScreen=full;
    }
    internal void Save() {
        try {
            var handle=new WindowInteropHelper(window).Handle;
            var bounds=window.RestoreBounds;
            if(handle==IntPtr.Zero || bounds.IsEmpty)return;
            var screen=Screen.FromHandle(handle);
            var area=Area(screen);
            Write(path,new Saved{Display=screen.DeviceName,X=bounds.Left-area.Left,Y=bounds.Top-area.Top,
                Width=bounds.Width,Height=bounds.Height,Maximized=maximized});
        } catch(Exception) { /* The HWND may already be gone during shutdown. */ }
    }
}
