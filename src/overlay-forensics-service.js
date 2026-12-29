"use strict";

/**
 * 屏幕异常横条 / 置顶浮窗一键抓证诊断服务
 * -------------------------------------------------------------------------
 * 当用户观看动画（如弹弹play）或游戏时，若屏幕出现无法点击消除的纯色横条或异常置顶层，
 * 可一键（或 3 秒延时切回播放器后）静默抓证，生成包含：
 *   1. Windows 全桌面所有可见 TopMost / Layered / 播放器 / Electron / Obsidian 窗口的完整 Z-Order 栈
 *      （PID、进程名、可执行路径、窗口类名、标题、WindowRect / ClientRect / 非客户区顶高、DWM 扩展框与 Cloaked 状态、
 *      Win32 Style / ExStyle 标志位、OS WindowRgn 裁剪盒）；
 *   2. 多显示器物理/DPI 拓扑与鼠标光标下方穿透层叠栈；
 *   3. Bangumi Manager 侧边手札胶囊与观片伴随服务的实时内存状态、双端租约及最近 80 条生命周期事件；
 *   4. 可疑置顶横条或本插件胶囊区域的真实屏幕合成像素裁切图（CopyFromScreen PNG）。
 *
 * 所有产物落盘于 %LOCALAPPDATA%\BangumiManager\diagnostics\（同步刷新 latest-overlay-forensics.json），
 * 自动复制可直接发给本地 Agent 的诊断路径摘要，避免“事后现象消失查不出根因”。
 */

const { Notice } = require("obsidian");
const {
  tryRequireNode,
  isDesktopNodeAvailable,
  isMobileEnv,
  isStandaloneDesktop,
  revealItemInFolderCrossPlatform
} = require("./platform-env.js");

const MAX_RETAINED_REPORTS = 20;
const IGNORED_SHELL_CLASSES = new Set([
  "shell_traywnd",
  "shell_secondarytraywnd",
  "progman",
  "workerw",
  "windows.ui.core.corewindow",
  "dv2controlhost",
  "edgeuinputtopwndclass"
]);

function resolveDiagnosticsDir(customDeps = {}) {
  if (customDeps.diagnosticsDir) return customDeps.diagnosticsDir;
  const pathMod = customDeps.path || tryRequireNode("path");
  const osMod = customDeps.os || tryRequireNode("os");
  if (!pathMod || !osMod) return "";
  const isWin = typeof process !== "undefined" && process.platform === "win32";
  const localAppData = isWin && process.env && process.env.LOCALAPPDATA ? process.env.LOCALAPPDATA : "";
  if (localAppData) {
    return pathMod.join(localAppData, "BangumiManager", "diagnostics");
  }
  return pathMod.join(osMod.tmpdir(), "bangumi-manager-diagnostics");
}

function formatStampForFile(date = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return (
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-` +
    `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
  );
}

function parseWin32StyleFlags(styleNum, exStyleNum) {
  const st = Number(styleNum) >>> 0;
  const ex = Number(exStyleNum) >>> 0;
  return {
    styleHex: `0x${st.toString(16).toUpperCase().padStart(8, "0")}`,
    exStyleHex: `0x${ex.toString(16).toUpperCase().padStart(8, "0")}`,
    isVisible: Boolean(st & 0x10000000),
    isPopup: Boolean(st & 0x80000000),
    hasCaption: (st & 0x00c00000) === 0x00c00000,
    hasBorder: Boolean(st & 0x00800000),
    hasDlgFrame: Boolean(st & 0x00400000),
    hasThickFrame: Boolean(st & 0x00040000),
    hasSysMenu: Boolean(st & 0x00080000),
    isTopMost: Boolean(ex & 0x00000008),
    isTransparentClickThrough: Boolean(ex & 0x00000020),
    isToolWindow: Boolean(ex & 0x00000080),
    isAppWindow: Boolean(ex & 0x00040000),
    isLayered: Boolean(ex & 0x00080000),
    isNoActivate: Boolean(ex & 0x08000000)
  };
}

function classifyWin32OverlayWindow(winInfo, ctx = {}) {
  if (!winInfo || typeof winInfo !== "object") {
    return { isOurCapsuleHwnd: false, isSuspiciousOverlayBar: false, suspicionReasons: [] };
  }
  const reasons = [];
  const ourHwnd = Number(ctx.ourCapsuleHwnd) || 0;
  const hwnd = Number(winInfo.hwnd) || 0;
  const isOurCapsuleHwnd = Boolean(ourHwnd > 0 && hwnd === ourHwnd);

  const clsLower = String(winInfo.className || "").toLowerCase();
  const procLower = String(winInfo.processName || "").toLowerCase();
  const isShellChrome = IGNORED_SHELL_CLASSES.has(clsLower) || procLower === "explorer.exe";

  const flags = winInfo.flags || parseWin32StyleFlags(winInfo.style, winInfo.exStyle);
  const wr = winInfo.windowRect || {};
  const w = Math.max(0, Number(wr.width) || (Number(wr.right) - Number(wr.left)) || 0);
  const h = Math.max(0, Number(wr.height) || (Number(wr.bottom) - Number(wr.top)) || 0);
  const ncTop = Number(winInfo.nonClientTopHeight) || 0;
  const rgnType = Number(winInfo.windowRgnType) || 0;
  const cloaked = Number(winInfo.dwmCloaked) || 0;
  const isOffscreenMinimized =
    (Number(wr.right) <= -10000 && Number(wr.bottom) <= -10000) ||
    (Number(wr.left) >= 30000 && Number(wr.top) >= 30000);

  if (!cloaked && !isShellChrome && !isOffscreenMinimized && w > 0 && h > 0) {
    if (flags.isTopMost && flags.isLayered && (flags.hasCaption || ncTop > 0)) {
      reasons.push("topmost_layered_with_caption_or_nc_top");
    }
    if (flags.isTopMost && w >= 180 && h >= 14 && h <= 160 && w / Math.max(h, 1) >= 2.0) {
      reasons.push("topmost_horizontal_bar_geometry");
    }
    if (
      flags.isTopMost &&
      flags.isLayered &&
      flags.isTransparentClickThrough &&
      clsLower.includes("chrome_widgetwin") &&
      w >= 300 &&
      h >= 300 &&
      rgnType === 0
    ) {
      reasons.push("unclipped_large_electron_clickthrough_overlay");
    }
    if (isOurCapsuleHwnd && (flags.hasCaption || ncTop > 0 || rgnType === 0)) {
      reasons.push("our_capsule_frame_or_region_anomaly");
    }
  }

  return {
    isOurCapsuleHwnd,
    isSuspiciousOverlayBar: reasons.length > 0,
    suspicionReasons: reasons
  };
}

function buildWin32ForensicsPowerShell(ourHwnd, cropPngPath, captureCrop) {
  const safeCropPath = String(cropPngPath || "").replace(/'/g, "''");
  const wantCrop = captureCrop && safeCropPath ? "$true" : "$false";
  return `
$ProgressPreference = 'SilentlyContinue'
Add-Type -AssemblyName System.Drawing
Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;

public static class BmOverlayForensics {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X, Y; }
  public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
  public delegate bool MonEnumProc(IntPtr hMon, IntPtr hdc, ref RECT r, IntPtr lParam);

  [DllImport("user32.dll")] public static extern IntPtr SetProcessDpiAwarenessContext(IntPtr v);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc cb, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool EnumDisplayMonitors(IntPtr hdc, IntPtr clip, MonEnumProc cb, IntPtr lParam);
  [DllImport("shcore.dll")] public static extern int GetDpiForMonitor(IntPtr hMon, int dpiType, out uint dx, out uint dy);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr h, int idx);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr h, ref POINT pt);
  [DllImport("user32.dll")] public static extern int GetWindowRgnBox(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT pt);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder sb, int max);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder sb, int max);
  [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr h, int attr, out RECT r, int size);
  [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr h, int attr, out int v, int size);

  private static string Esc(string s) {
    if (string.IsNullOrEmpty(s)) return "";
    var sb = new StringBuilder(s.Length + 8);
    foreach (char c in s) {
      if (c == '\\\\') sb.Append("\\\\\\\\");
      else if (c == '"') sb.Append("\\\\\\"");
      else if (c == '\\r') sb.Append("\\\\r");
      else if (c == '\\n') sb.Append("\\\\n");
      else if (c == '\\t') sb.Append("\\\\t");
      else if (c < 32) sb.AppendFormat("\\\\u{0:X4}", (int)c);
      else sb.Append(c);
    }
    return sb.ToString();
  }

  public static string CollectJson(long ourCapHwnd) {
    try { SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch {}
    var sb = new StringBuilder(16384);
    POINT cur = new POINT();
    GetCursorPos(out cur);
    IntPtr fgHwnd = GetForegroundWindow();

    var monitors = new List<string>();
    EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, (IntPtr hMon, IntPtr hdc, ref RECT r, IntPtr l) => {
      uint dx = 96, dy = 96;
      try { GetDpiForMonitor(hMon, 0, out dx, out dy); } catch {}
      bool isPrimary = (r.Left == 0 && r.Top == 0);
      monitors.Add(string.Format(
        "{{\\"left\\":{0},\\"top\\":{1},\\"right\\":{2},\\"bottom\\":{3},\\"width\\":{4},\\"height\\":{5},\\"dpi\\":{6},\\"scaleFactor\\":{7:0.00},\\"primary\\":{8}}}",
        r.Left, r.Top, r.Right, r.Bottom, r.Right - r.Left, r.Bottom - r.Top, dx, dx / 96.0, isPrimary ? "true" : "false"
      ));
      return true;
    }, IntPtr.Zero);

    var procNameCache = new Dictionary<uint, string>();
    var procPathCache = new Dictionary<uint, string>();
    var windows = new List<string>();
    var underCursor = new List<string>();
    int zIndex = 0;

    EnumWindows((IntPtr hWnd, IntPtr lParam) => {
      if (!IsWindowVisible(hWnd) || IsIconic(hWnd)) return true;
      RECT wr;
      if (!GetWindowRect(hWnd, out wr)) return true;
      int w = wr.Right - wr.Left;
      int h = wr.Bottom - wr.Top;
      if (w <= 0 || h <= 0) return true;

      zIndex++;
      int st = GetWindowLong(hWnd, -16);
      int ex = GetWindowLong(hWnd, -20);
      bool isTopMost = (ex & 0x00000008) != 0;
      bool isLayered = (ex & 0x00080000) != 0;
      bool isTransparent = (ex & 0x00000020) != 0;
      long hv = hWnd.ToInt64();
      bool isOurs = (ourCapHwnd > 0 && hv == ourCapHwnd);
      bool isFg = (hWnd == fgHwnd);

      uint pid = 0;
      GetWindowThreadProcessId(hWnd, out pid);
      string procName = "";
      string exePath = "";
      if (pid > 0) {
        if (!procNameCache.TryGetValue(pid, out procName)) {
          try {
            var p = Process.GetProcessById((int)pid);
            procName = p.ProcessName + ".exe";
            try { exePath = p.MainModule != null ? p.MainModule.FileName : ""; } catch {}
          } catch { procName = ""; }
          procNameCache[pid] = procName;
          procPathCache[pid] = exePath;
        } else {
          procPathCache.TryGetValue(pid, out exePath);
        }
      }

      string pLow = (procName ?? "").ToLowerInvariant();
      bool isInterestingProc =
        pLow.Contains("bangumi") ||
        pLow.Contains("obsidian") ||
        pLow.Contains("dandanplay") ||
        pLow.Contains("potplayer") ||
        pLow.Contains("mpv") ||
        pLow.Contains("vlc") ||
        pLow.Contains("electron");

      bool hitCursor = (cur.X >= wr.Left && cur.X <= wr.Right && cur.Y >= wr.Top && cur.Y <= wr.Bottom);
      if (!isTopMost && !isLayered && !isOurs && !isInterestingProc && !isFg && !hitCursor) {
        return true;
      }

      int cloaked = 0;
      try { DwmGetWindowAttribute(hWnd, 14, out cloaked, 4); } catch {}
      if (cloaked != 0 && !isOurs) return true;

      var sbCls = new StringBuilder(256);
      var sbTit = new StringBuilder(512);
      GetClassName(hWnd, sbCls, sbCls.Capacity);
      GetWindowText(hWnd, sbTit, sbTit.Capacity);

      RECT cr;
      GetClientRect(hWnd, out cr);
      POINT cpt = new POINT();
      ClientToScreen(hWnd, ref cpt);
      int ncTop = cpt.Y - wr.Top;

      RECT ext = new RECT();
      try { DwmGetWindowAttribute(hWnd, 9, out ext, Marshal.SizeOf(typeof(RECT))); } catch {}
      RECT rgn = new RECT();
      int rgnType = 0;
      try { rgnType = GetWindowRgnBox(hWnd, out rgn); } catch {}

      string entry = string.Format(
        "{{\\"zIndex\\":{0},\\"hwnd\\":{1},\\"pid\\":{2},\\"processName\\":\\"{3}\\",\\"exePath\\":\\"{4}\\",\\"className\\":\\"{5}\\",\\"title\\":\\"{6}\\",\\"style\\":{7},\\"exStyle\\":{8},\\"isForeground\\":{9},\\"dwmCloaked\\":{10},\\"nonClientTopHeight\\":{11},\\"windowRect\\":{{\\"left\\":{12},\\"top\\":{13},\\"right\\":{14},\\"bottom\\":{15},\\"width\\":{16},\\"height\\":{17}}},\\"clientRect\\":{{\\"screenLeft\\":{18},\\"screenTop\\":{19},\\"width\\":{20},\\"height\\":{21}}},\\"dwmExtendedFrameBounds\\":{{\\"left\\":{22},\\"top\\":{23},\\"right\\":{24},\\"bottom\\":{25}}},\\"windowRgnType\\":{26},\\"windowRgnBox\\":{{\\"left\\":{27},\\"top\\":{28},\\"right\\":{29},\\"bottom\\":{30}}}}}",
        zIndex, hv, pid, Esc(procName), Esc(exePath), Esc(sbCls.ToString()), Esc(sbTit.ToString()),
        (uint)st, (uint)ex, isFg ? "true" : "false", cloaked, ncTop,
        wr.Left, wr.Top, wr.Right, wr.Bottom, w, h,
        cpt.X, cpt.Y, cr.Right, cr.Bottom,
        ext.Left, ext.Top, ext.Right, ext.Bottom,
        rgnType, rgn.Left, rgn.Top, rgn.Right, rgn.Bottom
      );

      if (hitCursor && underCursor.Count < 16) {
        underCursor.Add(string.Format(
          "{{\\"zIndex\\":{0},\\"hwnd\\":{1},\\"pid\\":{2},\\"processName\\":\\"{3}\\",\\"className\\":\\"{4}\\",\\"isTopMost\\":{5},\\"isTransparent\\":{6}}}",
          zIndex, hv, pid, Esc(procName), Esc(sbCls.ToString()), isTopMost ? "true" : "false", isTransparent ? "true" : "false"
        ));
      }

      if (isTopMost || isLayered || isOurs || isInterestingProc || isFg) {
        if (windows.Count < 80) windows.Add(entry);
      }
      return true;
    }, IntPtr.Zero);

    sb.Append("{\\"cursor\\":{\\"x\\":").Append(cur.X).Append(",\\"y\\":").Append(cur.Y).Append("},");
    sb.Append("\\"foregroundHwnd\\":").Append(fgHwnd.ToInt64()).Append(",");
    sb.Append("\\"monitors\\":[").Append(string.Join(",", monitors)).Append("],");
    sb.Append("\\"underCursorStack\\":[").Append(string.Join(",", underCursor)).Append("],");
    sb.Append("\\"windows\\":[").Append(string.Join(",", windows)).Append("]}");
    return sb.ToString();
  }
}
"@
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
[void][BmOverlayForensics]::SetProcessDpiAwarenessContext([IntPtr](-4))
$rawJson = [BmOverlayForensics]::CollectJson(${Number(ourHwnd) || 0})
if (${wantCrop}) {
  try {
    $parsed = $rawJson | ConvertFrom-Json
    $targetWin = $null
    foreach ($w in $parsed.windows) {
      if ($w.hwnd -eq ${Number(ourHwnd) || 0} -and ${Number(ourHwnd) || 0} -gt 0) {
        $targetWin = $w
        break
      }
    }
    if (-not $targetWin) {
      foreach ($w in $parsed.windows) {
        $isTop = (($w.exStyle -band 8) -ne 0)
        $ww = [int]$w.windowRect.width
        $hh = [int]$w.windowRect.height
        $cls = ([string]$w.className).ToLowerInvariant()
        if ($isTop -and $ww -ge 180 -and $hh -ge 14 -and $hh -le 180 -and $cls -ne "shell_traywnd" -and $cls -ne "shell_secondarytraywnd") {
          $targetWin = $w
          break
        }
      }
    }
    if ($targetWin) {
      $rx = [int]$targetWin.windowRect.left - 24
      $ry = [int]$targetWin.windowRect.top - 24
      $rw = [Math]::Min(1200, [Math]::Max(80, [int]$targetWin.windowRect.width + 48))
      $rh = [Math]::Min(900, [Math]::Max(80, [int]$targetWin.windowRect.height + 48))
      $bmp = New-Object System.Drawing.Bitmap($rw, $rh)
      $g = [System.Drawing.Graphics]::FromImage($bmp)
      $g.CopyFromScreen($rx, $ry, 0, 0, $bmp.Size)
      $g.Dispose()
      $bmp.Save('${safeCropPath}', [System.Drawing.Imaging.ImageFormat]::Png)
      $bmp.Dispose()
    }
  } catch {}
}
Write-Output $rawJson
`;
}

function runWin32ForensicsSnapshot(ourHwnd, cropPngPath, captureCrop = true) {
  return new Promise((resolve) => {
    if (typeof process === "undefined" || process.platform !== "win32") {
      resolve({ ok: false, reason: "non_windows", data: null });
      return;
    }
    const cp = tryRequireNode("child_process");
    const fsMod = tryRequireNode("fs");
    const pathMod = tryRequireNode("path");
    const osMod = tryRequireNode("os");
    if (!cp || !fsMod || !pathMod || !osMod || typeof cp.execFile !== "function") {
      resolve({ ok: false, reason: "no_node", data: null });
      return;
    }
    const tmpScript = pathMod.join(osMod.tmpdir(), `bm-overlay-forensics-${process.pid}-${Date.now()}.ps1`);
    try {
      const psBody = buildWin32ForensicsPowerShell(ourHwnd, cropPngPath, captureCrop);
      fsMod.writeFileSync(tmpScript, `\uFEFF${psBody}`, "utf8");
      cp.execFile(
        "powershell.exe",
        ["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-ExecutionPolicy", "Bypass", "-File", tmpScript],
        { encoding: "utf8", windowsHide: true, timeout: 12000, maxBuffer: 6 * 1024 * 1024 },
        (err, stdout, stderr) => {
          try {
            if (fsMod.existsSync(tmpScript)) fsMod.unlinkSync(tmpScript);
          } catch (_) {}
          const raw = String(stdout || "").trim();
          if (err || !raw) {
            resolve({ ok: false, reason: String(stderr || err?.message || "empty_output").slice(0, 260), data: null });
            return;
          }
          try {
            const firstBrace = raw.indexOf("{");
            const parsed = JSON.parse(firstBrace >= 0 ? raw.slice(firstBrace) : raw);
            resolve({ ok: true, data: parsed });
          } catch (parseErr) {
            resolve({ ok: false, reason: `json_parse_failed: ${parseErr.message}`, data: null });
          }
        }
      );
    } catch (err) {
      try {
        if (fsMod.existsSync(tmpScript)) fsMod.unlinkSync(tmpScript);
      } catch (_2) {}
      resolve({ ok: false, reason: err?.message || "spawn_failed", data: null });
    }
  });
}

function pruneOldDiagnosticFiles(fsMod, pathMod, dirPath) {
  try {
    const files = fsMod
      .readdirSync(dirPath)
      .filter((n) => /^overlay-forensics-\d{8}-\d{6}\.(?:json|png)$/.test(n))
      .map((name) => {
        const full = pathMod.join(dirPath, name);
        let mtime = 0;
        try {
          mtime = fsMod.statSync(full).mtimeMs || 0;
        } catch (_) {}
        return { name, full, mtime };
      })
      .sort((a, b) => b.mtime - a.mtime);
    const keepLimit = MAX_RETAINED_REPORTS * 2;
    for (let i = keepLimit; i < files.length; i++) {
      try {
        fsMod.unlinkSync(files[i].full);
      } catch (_) {}
    }
  } catch (_) {}
}

function buildForensicsSummaryText(report, jsonPath, cropPath = "") {
  const suspicious = Array.isArray(report?.suspiciousWindows) ? report.suspiciousWindows : [];
  const cap = report?.capsule || {};
  const lines = [
    `[Bangumi Manager 置顶浮窗现场诊断报告]`,
    `- 抓取时间：${report?.capturedAtIso || ""}`,
    `- 运行宿主：${report?.environment?.hostKind === "desktop" ? "Bangumi Manager 独立桌面端" : "Obsidian 插件版"} (Electron ${report?.environment?.electronVersion || "unknown"}, Plugin v${report?.environment?.pluginVersion || "unknown"})`,
    `- 本端侧边胶囊：${cap.mounted ? `已挂载 (HWND=${cap.hwnd || 0}, mode=${cap.mode}, shape=${cap.shapeMode}, expanded=${cap.expanded})` : "未挂载"}`,
    `- 检测到可见置顶/相关窗口：${Array.isArray(report?.win32?.windows) ? report.win32.windows.length : 0} 个；其中可疑横条/异常层：${suspicious.length} 个`
  ];
  if (suspicious.length > 0) {
    const ordered = suspicious
      .slice()
      .sort((a, b) => Number(Boolean(b.isOurCapsuleHwnd)) - Number(Boolean(a.isOurCapsuleHwnd)));
    for (const sw of ordered.slice(0, 5)) {
      const r = sw.windowRect || {};
      const selfTag = sw.isOurCapsuleHwnd ? "[本端胶囊异常] " : "";
      lines.push(
        `  · 可疑窗口：${selfTag}${sw.processName || "unknown"} (PID ${sw.pid}, HWND ${sw.hwnd}, 类名 ${sw.className || "-"}) 区域 (${r.left},${r.top}) ${r.width}x${r.height}，非客户区顶高 ${sw.nonClientTopHeight || 0}px，原因：${(sw.suspicionReasons || []).join(", ")}`
      );
    }
  } else {
    lines.push("  · 未发现带标题栏/异常横条特征的置顶层（若异常仍肉眼可见，请把下方 JSON 路径连同屏幕截图直接发给本地 Agent）。");
  }
  lines.push(`- 完整 JSON 报告：${jsonPath}`);
  if (cropPath) {
    lines.push(`- 现场合成像素裁切图：${cropPath}`);
  }
  return lines.join("\n");
}

async function copyTextSafe(text) {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (_) {}
  try {
    const electron = tryRequireNode("electron");
    if (electron?.clipboard && typeof electron.clipboard.writeText === "function") {
      electron.clipboard.writeText(text);
      return true;
    }
  } catch (_) {}
  return false;
}

async function captureOverlayForensicsReport(plugin, opts = {}) {
  if (!isDesktopNodeAvailable() || isMobileEnv()) {
    if (opts.showNotice !== false && Notice) {
      new Notice("屏幕置顶浮窗抓证仅在 Windows 桌面端可用。", 3500);
    }
    return { ok: false, reason: "unsupported_platform" };
  }

  const fsMod = tryRequireNode("fs");
  const pathMod = tryRequireNode("path");
  const osMod = tryRequireNode("os");
  if (!fsMod || !pathMod || !osMod) {
    return { ok: false, reason: "no_node_fs" };
  }

  const diagDir = resolveDiagnosticsDir(opts);
  fsMod.mkdirSync(diagDir, { recursive: true });
  const now = new Date();
  const stamp = formatStampForFile(now);
  const jsonPath = pathMod.join(diagDir, `overlay-forensics-${stamp}.json`);
  const latestPath = pathMod.join(diagDir, "latest-overlay-forensics.json");
  const cropPath = pathMod.join(diagDir, `overlay-forensics-${stamp}-crop.png`);

  let capsuleSnap = null;
  try {
    const capSvc = require("./game-floating-capsule-service.js");
    if (capSvc && typeof capSvc.getCapsuleDiagnosticsSnapshot === "function") {
      capsuleSnap = capSvc.getCapsuleDiagnosticsSnapshot(plugin);
    }
  } catch (_) {}

  let companionSnap = null;
  try {
    const comp = require("./media-companion-core.js");
    if (comp && typeof comp.getMediaCompanionDiagnosticsSnapshot === "function") {
      companionSnap = comp.getMediaCompanionDiagnosticsSnapshot(plugin);
    }
  } catch (_) {}

  const ourHwnd = Number(capsuleSnap?.hwnd) || 0;
  const wantCrop = opts.captureCrop !== false;
  const win32Res =
    typeof opts.mockWin32Runner === "function"
      ? await opts.mockWin32Runner(ourHwnd, cropPath, wantCrop)
      : await runWin32ForensicsSnapshot(ourHwnd, cropPath, wantCrop);

  const rawWindows = Array.isArray(win32Res?.data?.windows) ? win32Res.data.windows : [];
  const enrichedWindows = rawWindows.map((w) => {
    const flags = parseWin32StyleFlags(w.style, w.exStyle);
    const verdict = classifyWin32OverlayWindow(Object.assign({}, w, { flags }), {
      ourCapsuleHwnd: ourHwnd,
      capsuleExpanded: Boolean(capsuleSnap?.expanded)
    });
    return Object.assign({}, w, { flags }, verdict);
  });
  const suspiciousWindows = enrichedWindows
    .filter((w) => w.isSuspiciousOverlayBar)
    .sort((a, b) => Number(Boolean(b.isOurCapsuleHwnd)) - Number(Boolean(a.isOurCapsuleHwnd)));
  const actualCropPath = wantCrop && fsMod.existsSync(cropPath) ? cropPath : "";

  const report = {
    schemaVersion: 1,
    capturedAtMs: now.getTime(),
    capturedAtIso: now.toISOString(),
    triggerReason: String(opts.reason || "manual"),
    environment: {
      hostKind: isStandaloneDesktop() ? "desktop" : "obsidian",
      platform: typeof process !== "undefined" ? process.platform : "",
      arch: typeof process !== "undefined" ? process.arch : "",
      pid: typeof process !== "undefined" ? process.pid : 0,
      electronVersion: typeof process !== "undefined" && process.versions ? process.versions.electron || "" : "",
      chromeVersion: typeof process !== "undefined" && process.versions ? process.versions.chrome || "" : "",
      pluginVersion: String(plugin?.manifest?.version || "")
    },
    capsule: capsuleSnap,
    mediaCompanion: companionSnap,
    win32: {
      ok: Boolean(win32Res && win32Res.ok),
      error: win32Res && !win32Res.ok ? String(win32Res.reason || "") : "",
      cursor: win32Res?.data?.cursor || null,
      foregroundHwnd: win32Res?.data?.foregroundHwnd || 0,
      monitors: win32Res?.data?.monitors || [],
      underCursorStack: win32Res?.data?.underCursorStack || [],
      windows: enrichedWindows
    },
    suspiciousWindows,
    artifacts: {
      jsonPath,
      latestPath,
      cropPath: actualCropPath
    }
  };

  const jsonBody = JSON.stringify(report, null, 2);
  fsMod.writeFileSync(jsonPath, jsonBody, "utf8");
  fsMod.writeFileSync(latestPath, jsonBody, "utf8");
  pruneOldDiagnosticFiles(fsMod, pathMod, diagDir);

  const summaryText = buildForensicsSummaryText(report, jsonPath, actualCropPath);
  const copied = opts.copyToClipboard !== false ? await copyTextSafe(summaryText) : false;

  if (opts.showNotice !== false && Notice) {
    const susHint =
      suspiciousWindows.length > 0
        ? `发现 ${suspiciousWindows.length} 个可疑置顶层（首个：${suspiciousWindows[0].processName || "未知进程"}）`
        : `已记录 ${enrichedWindows.length} 个置顶/相关窗口`;
    new Notice(
      `浮窗抓证完成：${susHint}。报告已保存${copied ? "，且路径摘要已复制到剪贴板，可直接粘贴发给本地 Agent。" : `：${jsonPath}`}`,
      6500
    );
  }

  return {
    ok: true,
    report,
    jsonPath,
    latestPath,
    cropPath: actualCropPath,
    summaryText,
    copied
  };
}

function scheduleDelayedOverlayForensics(plugin, delaySec = 3, opts = {}) {
  const sec = Math.max(1, Math.min(15, Math.round(Number(delaySec) || 3)));
  if (Notice) {
    new Notice(
      `将在 ${sec} 秒后静默抓取全屏置顶浮窗现场，请立即切回弹弹play 或出现异常横条的画面…`,
      Math.max(2500, sec * 1000)
    );
  }
  return new Promise((resolve) => {
    setTimeout(async () => {
      try {
        const res = await captureOverlayForensicsReport(
          plugin,
          Object.assign({}, opts, { reason: `delayed_${sec}s` })
        );
        resolve(res);
      } catch (err) {
        resolve({ ok: false, reason: err?.message || "delayed_capture_failed" });
      }
    }, sec * 1000);
  });
}

function openOverlayForensicsFolder(customDeps = {}) {
  const dir = resolveDiagnosticsDir(customDeps);
  const fsMod = customDeps.fs || tryRequireNode("fs");
  if (!dir || !fsMod) return false;
  try {
    fsMod.mkdirSync(dir, { recursive: true });
    revealItemInFolderCrossPlatform(dir);
    return true;
  } catch (_) {
    return false;
  }
}

module.exports = {
  resolveDiagnosticsDir,
  parseWin32StyleFlags,
  classifyWin32OverlayWindow,
  buildForensicsSummaryText,
  captureOverlayForensicsReport,
  scheduleDelayedOverlayForensics,
  openOverlayForensicsFolder
};
