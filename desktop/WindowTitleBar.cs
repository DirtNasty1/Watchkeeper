// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Interop;
using System.Windows.Media;

// Let Windows draw the caption, buttons, snap menu and resize handles.
internal static class WindowTitleBar {
    const int DarkMode=20, BorderColor=34, CaptionColor=35, TextColor=36;
    const int SystemDefault=unchecked((int)0xFFFFFFFF);

    [DllImport("dwmapi.dll",ExactSpelling=true)]
    static extern int DwmSetWindowAttribute(IntPtr hwnd,int attribute,ref int value,int size);

    // DWM expects a Win32 COLORREF (0x00BBGGRR).
    static int ColorRef(Color color) {
        return color.R | (color.G << 8) | (color.B << 16);
    }

    static void Apply(IntPtr hwnd,Color background,Color foreground) {
        bool contrast=SystemParameters.HighContrast;
        int dark=contrast ? 0 : 1;
        int fill=contrast ? SystemDefault : ColorRef(background);
        int text=contrast ? SystemDefault : ColorRef(foreground);
        // Older Windows versions return an unsupported-attribute HRESULT
        // for custom colors. Keep their native dark caption when available.
        DwmSetWindowAttribute(hwnd,DarkMode,ref dark,sizeof(int));
        DwmSetWindowAttribute(hwnd,CaptionColor,ref fill,sizeof(int));
        DwmSetWindowAttribute(hwnd,TextColor,ref text,sizeof(int));
        DwmSetWindowAttribute(hwnd,BorderColor,ref fill,sizeof(int));
    }

    internal static void Attach(Window window,Color background,Color foreground) {
        window.SourceInitialized+=delegate {
            var hwnd=new WindowInteropHelper(window).Handle;
            Apply(hwnd,background,foreground);
            PropertyChangedEventHandler changed=(sender,e)=>{
                if(e.PropertyName==nameof(SystemParameters.HighContrast))
                    Apply(hwnd,background,foreground);
            };
            SystemParameters.StaticPropertyChanged+=changed;
            window.Closed+=delegate {SystemParameters.StaticPropertyChanged-=changed;};
        };
    }
}
