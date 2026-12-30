// Small Windows companion for the Electron main process. Never requests elevation.
// All preparation happens before the running instance is asked to close.
using System;
using System.IO;
using System.Diagnostics;
using System.Security.Cryptography;
using System.Threading;
using System.Collections.Generic;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;

internal static class RoxymiUpdate {
    const string Exe = "Bangumi-Manager.exe";
    const string Manifest = @"resources\app\package.json";
    static readonly string Work = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\');
    static string Install, Payload, Backup, Version, RelaunchArgs;
    static readonly List<string> Files = new List<string>();
    static readonly List<string> Changed = new List<string>();

    static void Check(bool value) { if (!value) throw new InvalidDataException(); }
    static bool Same(string a, string b) {
        return String.Equals(Path.GetFullPath(a), Path.GetFullPath(b), StringComparison.OrdinalIgnoreCase);
    }
    static void Signal(string name) {
        using (File.Open(Path.Combine(Work, name), FileMode.CreateNew, FileAccess.Write)) {}
    }
    static string Safe(string root, string relative) {
        string name = Path.GetFullPath(Path.Combine(root, relative));
        Check(name.StartsWith(root + "\\", StringComparison.OrdinalIgnoreCase));
        for (string p = name; !Same(p,root); p = Path.GetDirectoryName(p)) {
            if (File.Exists(p) || Directory.Exists(p))
                Check((File.GetAttributes(p) & FileAttributes.ReparsePoint) == 0);
        }
        return name;
    }
    static void CheckVersion(string root) {
        var pkg = new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(
            File.ReadAllText(Safe(root,Manifest)));
        Check((string)pkg["name"] == "bangumi-manager-desktop" && (string)pkg["version"] == Version);
        Check(File.Exists(Safe(root,Exe)));
    }
    static void Copy(string src, string dest, bool replace) {
        Directory.CreateDirectory(Path.GetDirectoryName(dest));
        File.Copy(src, dest, replace);
    }
    static void PreparePortable() {
        CheckVersion(Payload);
        foreach (string file in Directory.GetFiles(Payload, "*", SearchOption.AllDirectories)) {
            string name = file.Substring(Payload.Length+1);
            Check(Same(file, Safe(Payload,name)));
            Check(!name.StartsWith(".") && !name.EndsWith("data.json", StringComparison.OrdinalIgnoreCase));
            string dest = Safe(Install,name);
            Check(!Directory.Exists(dest));
            if (File.Exists(dest)) {
                Check((File.GetAttributes(dest) & FileAttributes.ReadOnly) == 0);
            }
            Files.Add(name);
        }
        Check(Files.Count > 0);
        string rel = @".update-backup\" + DateTime.UtcNow.ToString("yyyyMMdd-HHmmss-fff") + "-" + Guid.NewGuid().ToString("N").Substring(0,6);
        Backup = Safe(Install,rel);
        Check(!Directory.Exists(Backup));
        Directory.CreateDirectory(Backup);
    }
    static void ReplacePortable() {
        foreach (string name in Files) {
            string to = Safe(Install,name);
            if (File.Exists(to)) Copy(to, Safe(Backup,name), false);
            Changed.Add(name);
            Copy(Safe(Payload,name), to, true);
        }
    }
    static void RestorePortable() {
        Changed.Reverse();
        foreach (string name in Changed) {
            string save = Safe(Backup,name), to = Safe(Install,name);
            if (File.Exists(save)) Copy(save, to, true);
            else if (File.Exists(to)) File.Delete(to);
        }
    }
    static void Relaunch() {
        var start = new ProcessStartInfo(Safe(Install,Exe), RelaunchArgs) {
            UseShellExecute = false, WorkingDirectory = Install
        };
        if (RelaunchArgs.Contains("--test-inactive")) start.WindowStyle = ProcessWindowStyle.Hidden;
        using (var next = Process.Start(start)) {
            if (next.WaitForExit(1500) && next.ExitCode != 0) throw new IOException();
        }
    }
    static int Run(string[] args) {
        Check(args.Length==7 && Path.GetFileName(Work).StartsWith("roxymi-switch-"));
        int pid = Int32.Parse(args[0]);
        string mode=args[1], archive=Path.GetFullPath(args[2]), hash=args[3];
        Version=args[4];
        Check(Regex.IsMatch(Version, @"^\d+\.\d+\.\d+(-beta\.\d+)?$"));
        Check(mode=="installer" || mode=="portable-zip");
        bool portable = mode=="portable-zip";
        string expected = portable ? "Roxymi-v"+Version+"-win-x64.zip" : "Roxymi-Setup-"+Version+"-win-x64.exe";
        Check(Path.GetFileName(archive)==expected && Path.GetFileName(Path.GetDirectoryName(archive))==hash);
        RelaunchArgs="";
        if (args[5].Length>0) {
            string profile=Path.GetFullPath(args[5]).TrimEnd('\\');
            RelaunchArgs="\"--user-data-dir="+profile+"\"";
            if (args[6].Length>0) {
                string vault=Path.GetFullPath(args[6]).TrimEnd('\\');
                RelaunchArgs+=" \"--vault="+vault+"\"";
            }
        }
        if (Environment.GetEnvironmentVariable("BM_DESKTOP_TEST_INACTIVE")=="1")
            RelaunchArgs+=" --test-inactive --disable-sync --disable-background-networking --disable-extensions --no-first-run";
        using (var parent=Process.GetProcessById(pid))
        using (var stream=File.Open(archive,FileMode.Open,FileAccess.Read,FileShare.Read)) {
            string exe=parent.MainModule.FileName;
            Install=Path.GetDirectoryName(exe);
            Check(Same(exe,Safe(Install,Exe)));
            Check(File.Exists(Safe(Install,Manifest)));
            using (var sha=SHA256.Create())
                Check(BitConverter.ToString(sha.ComputeHash(stream)).Replace("-","").ToLowerInvariant()==hash);
            if (portable) {
                Payload=Safe(Work,@"extracted\Bangumi-Manager-win-x64");
                PreparePortable();
            }
            Signal("ready");
            for (int i=0; i<400 && !File.Exists(Path.Combine(Work,"proceed")); i++) Thread.Sleep(50);
            if (!File.Exists(Path.Combine(Work,"proceed")) || !parent.WaitForExit(90000)) return 3;
            Thread.Sleep(450);
            try {
                if (portable) ReplacePortable();
                else {
                    var setup = new ProcessStartInfo(archive,"/S /currentuser /D="+Install) {
                        UseShellExecute=false, CreateNoWindow=true, WorkingDirectory=Work
                    };
                    using (var job=Process.Start(setup)) { job.WaitForExit(); Check(job.ExitCode==0); }
                }
                CheckVersion(Install);
                Relaunch();
            } catch {
                if (portable) RestorePortable();
                Signal("failed");
                Relaunch();
                return 4;
            }
            if (portable) {
                // Only clean the freshly extracted package, never the installation or backup.
                try {
                    if (Same(Payload,Path.Combine(Work,@"extracted\Bangumi-Manager-win-x64"))) {
                        foreach (string name in Files) File.Delete(Safe(Payload,name));
                    }
                } catch (IOException) {}
            }
            Signal("complete");
            return 0;
        }
    }
    static int Main(string[] args) {
        try { return Run(args); }
        catch (Exception) { return 2; }
    }
}
