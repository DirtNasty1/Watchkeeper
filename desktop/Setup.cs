// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Diagnostics;
using System.IO;
using System.Threading;
using System.Windows;

internal static class SetupProgram {
    [STAThread]
    static int Main(string[] args) {
        bool verify=args.Length==1 && args[0]=="--verify";
        bool remove=args.Length==1 && args[0]=="--uninstall";
        if(args.Length!=0 && !verify && !remove)return 2;
        try {
            if(verify) {SetupEngine.Payload();SetupEngine.ReporterBytes();SetupGame.VerifyLoader();return 0;}
            // Windows locks a running executable. Start the maintenance UI
            // from a fresh user temp file so the installed copy can be removed.
            if(SetupEngine.Same(SetupEngine.Self,SetupEngine.Maintenance)) {
                string temp=Path.Combine(Path.GetTempPath(),"Watchkeeper-Setup-"+Guid.NewGuid().ToString("N")+".exe");
                File.Copy(SetupEngine.Self,temp,false);
                using(Process.Start(new ProcessStartInfo(temp,remove?"--uninstall":"") {
                    UseShellExecute=false,WorkingDirectory=Path.GetDirectoryName(temp)
                }))return 0;
            }
            bool first;
            using(var guard=new Mutex(true,@"Local\Watchkeeper.Setup",out first)) {
                if(!first)throw new IOException("Watchkeeper Setup is already open.");
                return new Application().Run(new SetupWindow(remove));
            }
        } catch(Exception ex) {
            if(!verify)MessageBox.Show(ex.Message,"Watchkeeper Setup",MessageBoxButton.OK,MessageBoxImage.Error);
            return 1;
        }
    }
}
