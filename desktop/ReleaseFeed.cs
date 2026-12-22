// SPDX-License-Identifier: GPL-3.0-or-later
using System.Web.Script.Serialization;
#if UPDATE_SWAP_TEST
using System;
using System.Text.RegularExpressions;
#endif

// The Nexus edition serves local version and patch notes only. It has no
// release feed client, repository setting or external navigation API.
internal static class ReleaseFeed {
    internal static readonly string Info=new JavaScriptSerializer().Serialize(new {
        version=BuildInfo.Version,repository="",canInstall=false,
        patchNotes=BuildInfo.PatchNotes
    });
#if UPDATE_SWAP_TEST
    // Pure string validators for the upstream regression fixtures only.
    static readonly Regex Name=new Regex(@"\A(?=.{1,39}/)[a-zA-Z0-9]+(?:-[a-zA-Z0-9]+)*/(?!\.+\z)(?!.*\.[gG][iI][tT]\z)[a-zA-Z0-9_.-]{1,100}\z");
    internal static bool Valid(string repo) {
        return !String.IsNullOrEmpty(repo) && repo.Length<=140 && Name.IsMatch(repo) &&
            (BuildInfo.Repository.Length==0 || repo==BuildInfo.Repository);
    }
    internal static bool PermittedPage(string address,string repo) {
        if(!Valid(repo) || address==null || address.Length>800)return false;
        var root="https://github.com/"+repo+"/releases/";
        if(!address.StartsWith(root,StringComparison.Ordinal))return false;
        var tail=address.Substring(root.Length);
        // Match the viewer's semantic versions, then require the same version in the file name.
        const string number=@"(?:0|[1-9][0-9]*)";
        const string pre=@"(?!0[0-9]+(?:[.+/]|\z))[a-zA-Z0-9-]+";
        const string token="("+number+@"(?:\."+number+@"){2}(?:-"+pre+@"(?:\."+pre+@")*)?"+
            @"(?:\+[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)*)?)";
        return Regex.IsMatch(tail,@"\Atag/v?"+token+@"\z") ||
            Regex.IsMatch(tail,@"\Adownload/v?"+token+@"/(?:Watchkeeper-Windows-\1\.zip|Watchkeeper-Setup-\1\.exe)\z");
    }
    // Only the two query fields needed to review a draft. Never accept a
    // destination, labels, assignees or other issue options from the viewer.
    internal static bool FeedbackPage(string address) {
        const string form="https://github.com/DirtNasty1/Watchkeeper/issues/new";
        if(address==form)return true;
        if(address==null || address.Length>1900 || !address.StartsWith(form+"?title=",StringComparison.Ordinal))return false;
        return Regex.IsMatch(address.Substring(form.Length),
            @"\A\?title=%5B(?:Bug|Suggestion)%5D%20(?:[A-Za-z0-9._~-]|%[a-fA-F0-9]{2})+&body=(?:[A-Za-z0-9._~-]|%[a-fA-F0-9]{2})+\z");
    }
    internal static bool CanOpen(string address){return FeedbackPage(address);}
#endif
}
