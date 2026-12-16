// SPDX-License-Identifier: GPL-3.0-or-later
// CI smoke tests use the exact packaged release. No executable from the ZIP
// runs here. The launch and game-state callbacks are replaced for these tests.
#if UPDATE_SWAP_TEST
using System;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Security.Cryptography;

internal static class TestSwap {
    static void Check(bool ok,string label) {
        if(!ok) throw new Exception(label);
    }
    static string Hash(string path) {
        using(var file=File.OpenRead(path))
        using(var sha=SHA256.Create()) return BitConverter.ToString(sha.ComputeHash(file)).Replace("-","");
    }
    static void Reject(Action action,string name) {
        try { action(); }
        catch(InvalidDataException) { return; }
        throw new Exception("Accepted " + name);
    }
    static void BrokenPackage(string folder,string release,string version,string name,Action<ZipArchive> mutate) {
        var path=Path.Combine(folder,name+".zip");
        File.Copy(release,path);
        using(var archive=ZipFile.Open(path,ZipArchiveMode.Update)) mutate(archive);
        Reject(()=>UpdateSwap.Inspect(path,Hash(path),version),name);
    }
    static void VerifySwap(string folder,string release,string hash,string version,string scenario) {
        var app=Directory.CreateDirectory(Path.Combine(folder,scenario)).FullName;
        var stage=Directory.CreateDirectory(Path.Combine(app,".watchkeeper-update-"+Guid.NewGuid().ToString("N"))).FullName;
        File.Copy(release,Path.Combine(stage,"release.zip"));
        var exe=Path.Combine(app,"Watchkeeper.exe");
        var core=Path.Combine(app,"Microsoft.Web.WebView2.Core.dll");
        var docs=Path.Combine(app,"README.md");
        var settings=Path.Combine(app,"settings.json");
        var viewer=Directory.CreateDirectory(Path.Combine(app,"Viewer")).FullName;
        var game=Directory.CreateDirectory(Path.Combine(app,"optional","Watchkeeper","Scripts")).FullName;
        var layout=Path.Combine(viewer,"layouts.json");
        var mod=Path.Combine(game,"main.lua");
        File.WriteAllText(exe,"old version");
        File.WriteAllText(core,"old core");
        File.WriteAllText(docs,"old docs");
        File.WriteAllText(settings,"custom settings");
        File.WriteAllText(layout,"custom layout");
        File.WriteAllText(mod,"unchanged mod");
        var original=Directory.GetFiles(app).Select(p=>Path.GetFileName(p)).OrderBy(s=>s).ToArray();

        int guards=0, launches=0;
        bool didFail=false;
        Action<string> restart=path=>{
            launches++;
            Check(path==exe && File.ReadAllText(docs)!="old docs","Wrong restart path or missing files");
            if(scenario=="restart failure") throw new IOException("Simulated startup error");
        };
        Func<bool> block=()=>++guards==3 && scenario=="game started";
        // The lock forces a real Windows file replacement error midway through
        // the swap, after both a new file and an existing DLL have changed.
        using(var locked=scenario=="locked file" ? File.Open(docs,FileMode.Open,FileAccess.Read,FileShare.Read) : null) {
            try { UpdateSwap.TestInstall(app,stage,hash,version,restart,block); }
            catch(IOException) { if(scenario=="success")throw; didFail=true; }
            catch(UnauthorizedAccessException) { if(scenario=="success")throw; didFail=true; }
        }
        Check(File.ReadAllText(settings)=="custom settings" && File.ReadAllText(layout)=="custom layout"
              && File.ReadAllText(mod)=="unchanged mod","User files changed");
        Check(!File.Exists(Path.Combine(app,"release-notes.md")),"Unexpected additional files");
        Check(launches==((scenario=="success" || scenario=="restart failure") ? 1 : 0),"Wrong restart count for "+scenario);
        if(scenario=="success") {
            Check(!didFail,"Update should have succeeded");
            using(var archive=ZipFile.OpenRead(release)) {
                foreach(var entry in archive.Entries.Where(e=>e.FullName.StartsWith("Watchkeeper/",StringComparison.Ordinal))) {
                    using(var sha=SHA256.Create())
                    using(var f=entry.Open())
                        Check(BitConverter.ToString(sha.ComputeHash(f)).Replace("-","")==Hash(Path.Combine(app,entry.Name)),
                              "Wrong installed data " + entry.Name);
                }
            }
            Check(File.ReadAllText(Path.Combine(stage,"previous","Watchkeeper.exe"))=="old version","Missing rollback file");
        } else {
            Check(didFail,"Expected failure " + scenario);
            Check(Directory.GetFiles(app).Select(p=>Path.GetFileName(p)).OrderBy(s=>s).SequenceEqual(original),
                  "Rollback left files behind, " + scenario);
            Check(File.ReadAllText(exe)=="old version" && File.ReadAllText(core)=="old core"
                  && File.ReadAllText(docs)=="old docs","Failed to restore original files");
        }
    }
    static int Main(string[] args) {
        if(args.Length!=2) throw new ArgumentException("Use TestSwap.exe windows-zip release-version");
        string path=Path.GetFullPath(args[0]),version=args[1],hash=Hash(path);
        var folder=Path.Combine(Path.GetTempPath(),"Watchkeeper tests "+Guid.NewGuid().ToString("N"));
        Check(!Directory.Exists(folder),"Unexpected existing folder");
        Directory.CreateDirectory(folder);
        try {
            Check(!UpdateSwap.StartupComplete(),"Ordinary launch requested a tracking update");
            UpdateSwap.TryApply(new[]{"--updated",Guid.NewGuid().ToString("N")});
            Check(!UpdateSwap.StartupComplete() && !UpdateSwap.AwaitingStartup,
                  "Missing update helper authorized a tracking update");
            UpdateSwap.Inspect(path,hash,version);
            Reject(()=>UpdateSwap.Inspect(path,new string('0',64),version),"wrong SHA256");
            Reject(()=>UpdateSwap.Inspect(path,hash,"99.0.0-mismatch"),"wrong version");
            BrokenPackage(folder,path,version,"traversal",z=>z.CreateEntry("Watchkeeper/../outside"));
            BrokenPackage(folder,path,version,"unlisted",z=>z.CreateEntry("Watchkeeper/Unexpected.dll"));
            BrokenPackage(folder,path,version,"duplicate",z=>z.CreateEntry("Watchkeeper/Watchkeeper.exe"));
            BrokenPackage(folder,path,version,"missing",z=>z.GetEntry("Watchkeeper/WebView2Loader.dll").Delete());
            BrokenPackage(folder,path,version,"oversized",z=>{
                z.GetEntry("Watchkeeper/README.md").Delete();
                using(var s=z.CreateEntry("Watchkeeper/README.md").Open()) {
                    var block=new byte[65536];
                    for(int i=0;i<257;i++) s.Write(block,0,block.Length);
                }
            });
            Check(!File.Exists(Path.Combine(folder,"outside")),"Unexpected extraction");
            foreach(var scenario in new[]{"success","restart failure","game started","locked file"})
                VerifySwap(folder,path,hash,version,scenario);
            Console.WriteLine("Native archive validation, isolated replacement, locked-file and failed-start rollback, game guard and profile preservation passed.");
            return 0;
        } finally {
            // This fresh, private fixture contains only this test's synthetic files.
            Directory.Delete(folder,true);
        }
    }
}
#endif
