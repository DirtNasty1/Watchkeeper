// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Security.Cryptography;

// Screenshots for a report. Nothing here runs unless the player clicks
// "Capture Watchkeeper window" or "Attach screenshot"; nothing is captured
// automatically. Every image is redrawn onto a blank canvas and saved as a
// new baseline JPEG, so no metadata from the original file (camera, GPS,
// Exif, XMP, ICC, comments, thumbnails) survives. Shared by both programs;
// uses only System.Drawing, so the standalone reporter can load it.
internal sealed class ReportScreenshot {
    internal byte[] Jpeg;
    internal int Width,Height;
    internal string Sha256;
    internal string Source="";   // "capture" or the attached file's name, shown in the preview only
}

internal static class ReportImages {
    internal const int MaxCount=3;
    internal const int MaxSide=1920;            // The relay's IMAGE_MAX_SIDE
    internal const int MaxBytes=512*1024;       // The relay's IMAGE_MAX_BYTES
    const int TargetBytes=450*1024;
    internal const long MaxInputBytes=40L*1024*1024;
    const long MaxInputPixels=60L*1000*1000;    // Refuse images that would need gigabytes to decode
    static readonly long[] Qualities={82,70,60,50};
    internal static readonly string[] Extensions={".png",".jpg",".jpeg",".bmp"};

    // An attached file: read, checked and re-encoded. The original file is
    // never changed and never sent.
    internal static ReportScreenshot FromFile(string path) {
        var ext=Path.GetExtension(path??"").ToLowerInvariant();
        if(!Extensions.Contains(ext))throw new ArgumentException("Choose a PNG, JPEG or BMP image.");
        var info=new FileInfo(path);
        if(!info.Exists)throw new ArgumentException("That image could not be found.");
        if(info.Length>MaxInputBytes)throw new ArgumentException("That image is larger than 40 MB. Choose a smaller screenshot.");
        var shot=FromBytes(File.ReadAllBytes(path));
        shot.Source=info.Name;
        return shot;
    }

    internal static ReportScreenshot FromBytes(byte[] data) {
        if(data==null || data.Length==0 || data.Length>MaxInputBytes)throw new ArgumentException("That image can't be used.");
        if(!KnownFormat(data))throw new ArgumentException("Choose a PNG, JPEG or BMP image.");
        // Size from the header before decoding, so a small file can't claim
        // a picture that needs gigabytes of memory.
        var declared=Declared(data);
        if(declared.Width<=0 || declared.Height<=0)throw new ArgumentException("That image couldn't be read. Choose a PNG, JPEG or BMP image.");
        if((long)declared.Width*declared.Height>MaxInputPixels)throw new ArgumentException("That image is too large. Choose a smaller screenshot.");
        Image image;
        try{image=Image.FromStream(new MemoryStream(data,false),false,true);}
        catch(Exception){throw new ArgumentException("That image couldn't be read. Choose a PNG, JPEG or BMP image.");}
        using(image) {
            if(!image.RawFormat.Equals(ImageFormat.Png) && !image.RawFormat.Equals(ImageFormat.Jpeg) && !image.RawFormat.Equals(ImageFormat.Bmp))
                throw new ArgumentException("Choose a PNG, JPEG or BMP image.");
            if((long)image.Width*image.Height>MaxInputPixels)throw new ArgumentException("That image is too large. Choose a smaller screenshot.");
            if(image.Width<16 || image.Height<16)throw new ArgumentException("That image is too small to be a screenshot.");
            return FromImage(image,Orientation(image));
        }
    }

    // Sizes tried, largest first: a very detailed picture is made smaller
    // rather than refused. Only if it can't fit even at 1280 is it refused.
    static readonly int[] Sides={MaxSide,1600,1280};

    internal static ReportScreenshot FromImage(Image image,RotateFlipType turn=RotateFlipType.RotateNoneFlipNone) {
        int w=image.Width,h=image.Height;
        bool swap=turn==RotateFlipType.Rotate90FlipNone || turn==RotateFlipType.Rotate270FlipNone ||
                  turn==RotateFlipType.Rotate90FlipX || turn==RotateFlipType.Rotate270FlipX;
        if(swap){var t=w;w=h;h=t;}
        foreach(var side in Sides) {
            if(side<MaxSide && Math.Max(w,h)<=side)break;   // Already this small: making it smaller can't be needed
            double scale=Math.Min(1.0,(double)side/Math.Max(w,h));
            int tw=Math.Max(16,(int)Math.Round(w*scale)),th=Math.Max(16,(int)Math.Round(h*scale));
            using(var canvas=Draw(image,turn,tw,th)) {
                byte[] jpeg=null;
                foreach(var q in Qualities) {
                    jpeg=Encode(canvas,q);
                    if(jpeg.Length<=TargetBytes)break;
                }
                if(jpeg.Length>MaxBytes)continue;
                var size=Check(jpeg);
                if(size.Width!=tw || size.Height!=th)throw new InvalidDataException("The screenshot was not saved correctly.");
                return new ReportScreenshot{Jpeg=jpeg,Width=tw,Height=th,Sha256=Sha(jpeg),Source="capture"};
            }
        }
        throw new ArgumentException("That screenshot is too detailed to send. Try a different one.");
    }

    static Bitmap Draw(Image image,RotateFlipType turn,int tw,int th) {
        var canvas=new Bitmap(tw,th,PixelFormat.Format24bppRgb);
        canvas.SetResolution(96,96);
        using(var g=Graphics.FromImage(canvas)) {
            g.Clear(Color.White);   // Transparent areas become white, not black
            g.InterpolationMode=InterpolationMode.HighQualityBicubic;
            g.PixelOffsetMode=PixelOffsetMode.HighQuality;
            g.SmoothingMode=SmoothingMode.HighQuality;
            g.CompositingQuality=CompositingQuality.HighQuality;
            if(turn==RotateFlipType.RotateNoneFlipNone) {
                using(var attr=new ImageAttributes()) {
                    attr.SetWrapMode(WrapMode.TileFlipXY);   // No dark fringe at the edges
                    g.DrawImage(image,new Rectangle(0,0,tw,th),0,0,image.Width,image.Height,GraphicsUnit.Pixel,attr);
                }
            } else {
                using(var turned=new Bitmap(image)) {
                    turned.RotateFlip(turn);
                    g.DrawImage(turned,new Rectangle(0,0,tw,th));
                }
            }
        }
        return canvas;
    }

    static byte[] Encode(Bitmap bitmap,long quality) {
        var codec=ImageCodecInfo.GetImageEncoders().First(c=>c.FormatID==ImageFormat.Jpeg.Guid);
        using(var p=new EncoderParameters(1))
        using(var mem=new MemoryStream()) {
            p.Param[0]=new EncoderParameter(System.Drawing.Imaging.Encoder.Quality,quality);
            bitmap.Save(mem,codec,p);
            return mem.ToArray();
        }
    }

    static Size Declared(byte[] d) {
        try {
            if(d[0]==0x89){   // PNG: IHDR is always the first chunk
                if(d.Length<24 || d[12]!=0x49 || d[13]!=0x48 || d[14]!=0x44 || d[15]!=0x52)return Size.Empty;
                long w=((long)d[16]<<24)|((long)d[17]<<16)|((long)d[18]<<8)|d[19],h=((long)d[20]<<24)|((long)d[21]<<16)|((long)d[22]<<8)|d[23];
                return w>65535 || h>65535?new Size(65535,65535):new Size((int)w,(int)h);
            }
            if(d[0]==0x42){   // BMP: BITMAPINFOHEADER or later
                int header=BitConverter.ToInt32(d,14);
                if(header<40)return Size.Empty;
                long w=Math.Abs((long)BitConverter.ToInt32(d,18)),h=Math.Abs((long)BitConverter.ToInt32(d,22));
                return w>65535 || h>65535?new Size(65535,65535):new Size((int)w,(int)h);
            }
            for(int p=2;p+9<d.Length;) {   // JPEG: the first frame header
                if(d[p]!=0xff)return Size.Empty;
                int m=d[p+1];
                if(m==0xff){p++;continue;}
                int len=(d[p+2]<<8)|d[p+3];
                if(m>=0xc0 && m<=0xcf && m!=0xc4 && m!=0xc8 && m!=0xcc)return new Size((d[p+7]<<8)|d[p+8],(d[p+5]<<8)|d[p+6]);
                if(m==0xda || len<2)return Size.Empty;
                p+=2+len;
            }
        } catch(Exception) {}
        return Size.Empty;
    }

    static bool KnownFormat(byte[] d) {
        if(d.Length>=8 && d[0]==0x89 && d[1]==0x50 && d[2]==0x4e && d[3]==0x47)return true;   // PNG
        if(d.Length>=3 && d[0]==0xff && d[1]==0xd8 && d[2]==0xff)return true;                 // JPEG
        if(d.Length>=26 && d[0]==0x42 && d[1]==0x4d)return true;                               // BMP
        return false;
    }

    // Phone and camera pictures store "which way up" in Exif; apply it
    // before the Exif is thrown away.
    static RotateFlipType Orientation(Image image) {
        if(!image.PropertyIdList.Contains(0x0112))return RotateFlipType.RotateNoneFlipNone;
        try {
            var v=image.GetPropertyItem(0x0112).Value;
            switch(v!=null && v.Length>=2?BitConverter.ToUInt16(v,0):1) {
                case 2: return RotateFlipType.RotateNoneFlipX;
                case 3: return RotateFlipType.Rotate180FlipNone;
                case 4: return RotateFlipType.Rotate180FlipX;
                case 5: return RotateFlipType.Rotate90FlipX;
                case 6: return RotateFlipType.Rotate90FlipNone;
                case 7: return RotateFlipType.Rotate270FlipX;
                case 8: return RotateFlipType.Rotate270FlipNone;
                default: return RotateFlipType.RotateNoneFlipNone;
            }
        } catch(Exception){return RotateFlipType.RotateNoneFlipNone;}
    }

    internal static string Sha(byte[] b) {
        using(var h=SHA256.Create())return BitConverter.ToString(h.ComputeHash(b)).Replace("-","").ToLowerInvariant();
    }

    // The same structural rules as the relay's image.js, so a screenshot
    // that would be refused is caught before the player consents.
    internal static Size Check(byte[] b) {
        Func<int,int> u16=i=>(b[i]<<8)|b[i+1];
        if(b.Length<128 || b[0]!=0xff || b[1]!=0xd8 || b[b.Length-2]!=0xff || b[b.Length-1]!=0xd9)throw new InvalidDataException("image-format");
        bool jfif=false;int tables=0,w=0,h=0,p=2;
        for(int segments=0;segments<64;segments++) {
            if(p+4>b.Length || b[p]!=0xff)throw new InvalidDataException("image-format");
            int m=b[p+1],len=u16(p+2);
            if(len<2 || p+2+len>b.Length)throw new InvalidDataException("image-format");
            if(m==0xe0){if(len>=7 && b[p+4]==0x4a && b[p+5]==0x46 && b[p+6]==0x49 && b[p+7]==0x46 && b[p+8]==0)jfif=true;else throw new InvalidDataException("image-format");}
            else if((m>=0xe1 && m<=0xef) || m==0xfe)throw new InvalidDataException("image-metadata");
            else if(m==0xdb || m==0xc4 || m==0xdd)tables++;
            else if(m==0xc0){if(len<11 || b[p+4]!=8 || (b[p+9]!=1 && b[p+9]!=3))throw new InvalidDataException("image-format");h=u16(p+5);w=u16(p+7);}
            else if(m==0xda){
                if(!jfif || w==0 || tables<2)throw new InvalidDataException("image-format");
                if(Math.Min(w,h)<16 || Math.Max(w,h)>MaxSide)throw new InvalidDataException("image-dimensions");
                return new Size(w,h);
            }
            else throw new InvalidDataException("image-format");
            p+=2+len;
        }
        throw new InvalidDataException("image-format");
    }

    // ---- "Capture Watchkeeper window" in the standalone reporter ----
    [DllImport("user32.dll")] static extern bool PrintWindow(IntPtr hwnd,IntPtr hdc,uint flags);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hwnd,out RECT rect);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
    [StructLayout(LayoutKind.Sequential)] struct RECT{public int Left,Top,Right,Bottom;}
    const uint PW_RENDERFULLCONTENT=2;

    [DllImport("kernel32.dll",SetLastError=true)] static extern IntPtr OpenProcess(uint access,bool inherit,int id);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)]
    static extern bool QueryFullProcessImageName(IntPtr process,int flags,System.Text.StringBuilder name,ref int size);
    const uint PROCESS_QUERY_LIMITED_INFORMATION=0x1000;

    // The main window of the Watchkeeper.exe installed next to the reporter;
    // IntPtr.Zero when it isn't running.
    internal static IntPtr FindWindowOf(string exe) {
        foreach(var p in System.Diagnostics.Process.GetProcessesByName(Path.GetFileNameWithoutExtension(exe))) {
            using(p) {
                try {
                    var h=OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION,false,p.Id);
                    if(h==IntPtr.Zero)continue;
                    string path;
                    try {
                        var name=new System.Text.StringBuilder(1024);int size=name.Capacity;
                        if(!QueryFullProcessImageName(h,0,name,ref size))continue;
                        path=name.ToString();
                    } finally {CloseHandle(h);}
                    if(!String.Equals(Path.GetFullPath(path),Path.GetFullPath(exe),StringComparison.OrdinalIgnoreCase))continue;
                    if(p.MainWindowHandle!=IntPtr.Zero)return p.MainWindowHandle;
                } catch(Exception) {}
            }
        }
        return IntPtr.Zero;
    }

    // Only Watchkeeper's own window: never the desktop, the game or anything else.
    internal static ReportScreenshot CaptureWindow(IntPtr hwnd) {
        if(hwnd==IntPtr.Zero || !IsWindowVisible(hwnd))throw new ArgumentException("Open Watchkeeper first, then capture its window.");
        if(IsIconic(hwnd))throw new ArgumentException("Watchkeeper is minimized. Restore its window, then capture it.");
        RECT r;
        if(!GetWindowRect(hwnd,out r))throw new ArgumentException("Watchkeeper's window couldn't be captured.");
        int w=r.Right-r.Left,h=r.Bottom-r.Top;
        if(w<16 || h<16 || w>16384 || h>16384)throw new ArgumentException("Watchkeeper's window couldn't be captured.");
        using(var bmp=new Bitmap(w,h,PixelFormat.Format24bppRgb)) {
            using(var g=Graphics.FromImage(bmp)) {
                var dc=g.GetHdc();
                bool ok;
                try{ok=PrintWindow(hwnd,dc,PW_RENDERFULLCONTENT);}finally{g.ReleaseHdc(dc);}
                if(!ok)throw new ArgumentException("Watchkeeper's window couldn't be captured.");
            }
            return FromImage(bmp);
        }
    }
}
