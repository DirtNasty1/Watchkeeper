// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Web.Script.Serialization;

// Shared by Setup and the installed viewer. A file belongs to Setup only
// if its exact mod-relative name and SHA-256 are recorded in Owned.
internal sealed class SetupReceipt {
    internal const string FileName="setup.json";
    internal const string Live="Watchkeeper";
    const int Limit=16384;
    static JavaScriptSerializer Json() {
        return new JavaScriptSerializer {MaxJsonLength=Limit,RecursionLimit=6};
    }
    public string Product {get;set;}
    public string Bin {get;set;}
    public bool Desktop {get;set;}
    public bool Tracking {get;set;}
    public bool Automatic {get;set;}
    public Dictionary<string,string> Owned {get;set;}
    public string[] App {get;set;}
    internal byte[] Original {get;private set;}

    internal static SetupReceipt Read(string path) {
        SetupFiles.CheckPath(path);
        if(!File.Exists(path))return null;
        if(new FileInfo(path).Length<=Limit) {
            var bytes=File.ReadAllBytes(path);
            var record=Json().Deserialize<SetupReceipt>(Encoding.UTF8.GetString(bytes).TrimStart('\uFEFF'));
            if(record!=null && record.Product=="Watchkeeper" && record.Owned!=null &&
                record.App!=null && record.App.Contains("Watchkeeper.exe")) {
                record.Original=bytes;
                return record;
            }
        }
        throw new InvalidDataException("Watchkeeper's install record is damaged. Setup left your installation in place.");
    }
    internal byte[] Encode() {
        var bytes=Encoding.UTF8.GetBytes(Json().Serialize(this));
        if(bytes.Length>Limit)throw new InvalidDataException("The Watchkeeper install record is too large.");
        return bytes;
    }
}
