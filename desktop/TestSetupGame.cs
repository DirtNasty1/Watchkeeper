// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.IO;

internal static class TestSetupGame {
    static void Check(bool ok,string label) {
        if (!ok) throw new Exception("Game setup test failed: "+label);
    }
    static void Rejected(Action run,string expected) {
        try { run(); }
        catch (Exception ex) when (ex is IOException || ex is InvalidDataException) {
            Check(ex.Message.Contains(expected),ex.Message);
            return;
        }
        throw new Exception("Expected rejection: "+expected);
    }
    internal static void Run(string temp) {
        string root = Path.Combine(temp,"setup-game"), steam = Path.Combine(root,"Steam");
        string library = Path.Combine(root,"Extra library"), apps = Path.Combine(library,"steamapps");
        string bin = Path.Combine(apps,@"common\Voyage\Voyage\Binaries\Win64");
        Directory.CreateDirectory(Path.Combine(steam,"steamapps"));
        Directory.CreateDirectory(bin);
        File.WriteAllText(Path.Combine(steam,@"steamapps\libraryfolders.vdf"),
            "\"1\" { \"path\" \""+library.Replace(@"\",@"\\")+"\" }");
        Check(SetupGame.FindInSteam(new[]{steam})==null,"folder without the game");
        File.WriteAllText(Path.Combine(bin,"VoyageSteam-Win64-Shipping.exe"),"test");
        Check(SetupGame.FindInSteam(new[]{steam})==bin,"second Steam library");
        Check(SetupGame.FindInSteam(new[]{null,"",library})==bin,"direct Steam library");
        var manifest = Path.Combine(apps,"appmanifest_1783560.acf");
        File.WriteAllText(manifest,"\"installdir\" \"..\\common\\Voyage\"");
        Check(SetupGame.FindInSteam(new[]{steam})==null,"unsafe manifest");
        File.WriteAllText(manifest,"\"installdir\" \"Voyage\"");
        Check(SetupGame.FindInSteam(new[]{steam})==bin,"game manifest");
        Check(!SetupGame.HasLoader(bin) && SetupGame.LoaderIssue(bin)==null,"clean game");
        SetupGame.CheckMod(bin,"Watchkeeper");
        var archive = Path.Combine(root,"UE4SS-modified.zip");
        using (var file = File.Create(archive)) file.SetLength(8524045);
        Check(SetupGame.FindDownload(root)==null,"auto-selected a modified loader");
        Rejected(()=>SetupGame.ReadLoader(archive,bin),"original UE4SS");
        Check(!Directory.Exists(Path.Combine(bin,"ue4ss")),"invalid archive extracted");
        var dll = Path.Combine(bin,"dwmapi.dll");
        File.WriteAllText(dll,"keep me");
        Check(!SetupGame.HasLoader(bin) && SetupGame.LoaderIssue(bin)!=null,"partial installation");
        Rejected(()=>SetupGame.ReadLoader(archive,bin),"overwrite");
        Check(File.ReadAllText(dll)=="keep me","overwrote loader");
        var mods = Path.Combine(bin,@"ue4ss\Mods");
        Directory.CreateDirectory(Path.Combine(mods,@"shared\UEHelpers"));
        File.WriteAllText(Path.Combine(bin,@"ue4ss\UE4SS.dll"),"test");
        Check(!SetupGame.HasLoader(bin) && SetupGame.LoaderIssue(bin).Contains("UEHelpers"),"missing bridge dependency");
        File.WriteAllText(Path.Combine(mods,@"shared\UEHelpers\UEHelpers.lua"),"test");
        Check(SetupGame.HasLoader(bin),"working loader");
        File.WriteAllText(dll,"");
        Check(!SetupGame.HasLoader(bin) && SetupGame.LoaderIssue(bin)!=null,"empty loader file");
        File.WriteAllText(dll,"keep me");
        var list = Path.Combine(mods,"mods.txt");
        string disabled = "; Watchkeeper : 0\r\nOther : 1\r\n  watchkeeperautoopen : 0 ; user preference\r\n";
        File.WriteAllText(list,disabled);
        SetupGame.CheckMod(bin,"Watchkeeper");
        Rejected(()=>SetupGame.CheckMod(bin,"WatchkeeperAutoOpen"),"disabled");
        Check(File.ReadAllText(list)==disabled,"changed mods.txt");
        File.WriteAllText(list,"Watchkeeper : 0\nWatchkeeperAutoOpen : 1\n");
        Rejected(()=>SetupGame.CheckMod(bin,"Watchkeeper"),"disabled");
        SetupGame.CheckMod(bin,"WatchkeeperAutoOpen");
        var ini = Path.Combine(bin,@"ue4ss\UE4SS-settings.ini");
        File.WriteAllText(ini,"ModsFolderPath = ../alternate");
        Rejected(()=>SetupGame.CheckMod(bin,"WatchkeeperAutoOpen"),"custom mod location");
        File.WriteAllText(ini,"ModsFolderPath =\nControllingModsTxt =\n");
        Check(SetupGame.HasLoader(bin),"default mod location");
        File.WriteAllText(Path.Combine(bin,@"ue4ss\UE4SS.log"),"Fatal Error: failed to start");
        Check(!SetupGame.HasLoader(bin) && SetupGame.LoaderIssue(bin).Contains("startup error"),"loader startup failure");
        Console.WriteLine("Steam discovery, loader validation and mod preference checks passed.");
    }
}
