"use strict";

/**
 * 双端悬浮窗冲突防线与跨进程时长同步锁 (Phase A)
 * -------------------------------------------------------------------------
 * 解决 Obsidian 插件版 与 Bangumi Manager 独立桌面端 同时运行时：
 *   1. 两端在屏幕相同位置重叠挂载两个透明置顶侧边手札胶囊、互相抢焦点的问题；
 *   2. 两端同时消费 bm-game-watcher.exe 完工记录并争抢写入同一份 data.json 的竞态。
 *
 * 设计要点：
 * - 零额外端口/守护进程：通过系统本机用户运行目录下的轻量 JSON 租约文件协调。
 * - PID 存活探测 + 12 秒心跳超时：任一端异常崩溃后自动清理僵尸租约，绝不误报假冲突。
 * - 支持策略：desktop_first（推荐默认，独立桌面端优先）、obsidian_first、manual（先开先得）
 *   以及用户一键「改由当前窗口接管」强制切换。
 */

const { tryRequireNode, isDesktopNodeAvailable, isMobileEnv, isStandaloneDesktop } = require("./platform-env.js");

const LEASE_TTL_MS = 12000;
const HEARTBEAT_INTERVAL_MS = 3500;
const PLAYTIME_LOCK_TTL_MS = 15000;
const VALID_POLICIES = new Set(["desktop_first", "obsidian_first", "manual"]);

const BOOT_NONCE = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

function normalizeDualHostPolicy(raw) {
  const clean = String(raw || "").trim();
  return VALID_POLICIES.has(clean) ? clean : "desktop_first";
}

function getHostLabel(hostKind) {
  return hostKind === "desktop" ? "独立桌面端" : "Obsidian 插件版";
}

function normalizeVaultPathForCompare(rawPath) {
  return String(rawPath || "")
    .trim()
    .replace(/\\/g, "/")
    .replace(/\/+$/, "")
    .toLowerCase();
}

function resolveVaultBasePath(plugin) {
  try {
    const adapter = plugin?.app?.vault?.adapter;
    if (adapter && typeof adapter.getBasePath === "function") {
      return String(adapter.getBasePath() || "").trim();
    }
    if (adapter && typeof adapter.basePath === "string") {
      return adapter.basePath.trim();
    }
  } catch (_) {}
  return "";
}

function createCapsuleConflictGuard(customDeps = {}) {
  const fsMod = customDeps.fs || tryRequireNode("fs");
  const pathMod = customDeps.path || tryRequireNode("path");
  const osMod = customDeps.os || tryRequireNode("os");
  const nowFn = typeof customDeps.now === "function" ? customDeps.now : () => Date.now();
  const isPidAliveFn =
    typeof customDeps.isPidAlive === "function"
      ? customDeps.isPidAlive
      : (pid) => {
          const n = Number(pid);
          if (!Number.isFinite(n) || n <= 0) return false;
          if (typeof process === "undefined") return false;
          if (n === process.pid) return true;
          try {
            process.kill(n, 0);
            return true;
          } catch (err) {
            return Boolean(err && err.code === "EPERM");
          }
        };

  const getHostKindFn =
    typeof customDeps.getHostKind === "function"
      ? customDeps.getHostKind
      : () => (isStandaloneDesktop() ? "desktop" : "obsidian");

  const getPidFn =
    typeof customDeps.getPid === "function"
      ? customDeps.getPid
      : () => (typeof process !== "undefined" && Number(process.pid) ? Number(process.pid) : 0);

  const instanceNonce = customDeps.instanceNonce || BOOT_NONCE;

  function isSupported() {
    if (customDeps.forceSupported === true) return true;
    return Boolean(isDesktopNodeAvailable() && !isMobileEnv() && fsMod && pathMod && osMod);
  }

  function getHostIdentity(plugin = null) {
    const hostKind = getHostKindFn();
    const pid = getPidFn();
    return {
      hostKind,
      hostLabel: getHostLabel(hostKind),
      pid,
      instanceId: `${hostKind}-${pid}-${instanceNonce}`,
      vaultPath: resolveVaultBasePath(plugin)
    };
  }

  function resolveRuntimeDir() {
    if (customDeps.runtimeDir) return customDeps.runtimeDir;
    if (!pathMod || !osMod) return "";
    const isWin = typeof process !== "undefined" && process.platform === "win32";
    const localAppData = isWin && process.env && process.env.LOCALAPPDATA ? process.env.LOCALAPPDATA : "";
    if (localAppData) {
      return pathMod.join(localAppData, "BangumiManager", "runtime");
    }
    return pathMod.join(osMod.tmpdir(), "bangumi-manager-runtime");
  }

  function getLeasePath() {
    const dir = resolveRuntimeDir();
    return dir && pathMod ? pathMod.join(dir, "capsule-lease.json") : "";
  }

  function readJsonSafe(filePath) {
    if (!fsMod || !filePath) return null;
    try {
      if (!fsMod.existsSync(filePath)) return null;
      const raw = fsMod.readFileSync(filePath, "utf8").replace(/^\uFEFF/, "").trim();
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : null;
    } catch (_) {
      return null;
    }
  }

  function writeJsonAtomic(filePath, data) {
    if (!fsMod || !pathMod || !filePath) return false;
    try {
      fsMod.mkdirSync(pathMod.dirname(filePath), { recursive: true });
      const tmp = `${filePath}.${getPidFn()}.${Math.random().toString(36).slice(2, 7)}.tmp`;
      fsMod.writeFileSync(tmp, JSON.stringify(data, null, 2), "utf8");
      try {
        fsMod.renameSync(tmp, filePath);
      } catch (_) {
        fsMod.copyFileSync(tmp, filePath);
        try {
          fsMod.unlinkSync(tmp);
        } catch (_2) {}
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  function isLeaseActive(lease, nowMs = nowFn()) {
    if (!lease || typeof lease !== "object") return false;
    const pid = Number(lease.pid);
    const hb = Number(lease.heartbeatAtMs || lease.startedAtMs || 0);
    if (!Number.isFinite(pid) || pid <= 0 || !Number.isFinite(hb) || hb <= 0) return false;
    if (nowMs - hb > LEASE_TTL_MS) return false;
    return isPidAliveFn(pid);
  }

  function readActiveCapsuleLease() {
    if (!isSupported()) return null;
    const leasePath = getLeasePath();
    const doc = readJsonSafe(leasePath);
    if (!doc) return null;
    if (!isLeaseActive(doc)) {
      return null;
    }
    return doc;
  }

  function buildConflictDescriptor(myId, otherLease, { mode, policy, resolution }) {
    const ownerHost = resolution === "took_over" ? myId.hostKind : otherLease.ownerHost;
    const ownerHostLabel = getHostLabel(ownerHost);
    const otherHostLabel = getHostLabel(otherLease.ownerHost);
    const sameVault =
      Boolean(myId.vaultPath && otherLease.vaultPath) &&
      normalizeVaultPathForCompare(myId.vaultPath) === normalizeVaultPathForCompare(otherLease.vaultPath);

    return {
      detectedAtMs: nowFn(),
      mode: mode || otherLease.mode || "game",
      policy: normalizeDualHostPolicy(policy),
      resolution, // "yielded" | "took_over" | "lost_to_takeover"
      myHost: myId.hostKind,
      myHostLabel: myId.hostLabel,
      otherHost: otherLease.ownerHost,
      otherHostLabel,
      otherPid: Number(otherLease.pid) || 0,
      otherVaultPath: String(otherLease.vaultPath || ""),
      sameVault,
      ownerHost,
      ownerHostLabel,
      summary:
        resolution === "yielded" || resolution === "lost_to_takeover"
          ? `检测到【${otherHostLabel}】与【${myId.hostLabel}】同时开启了侧边手札浮窗，为避免双浮窗重叠抢焦点，当前已由【${ownerHostLabel}】统一显示。`
          : `检测到【${otherHostLabel}】也在运行浮窗，已按当前优先级切换为由【${ownerHostLabel}】统一接管显示。`,
      solutionHint:
        "你可以点击下方「改由当前窗口接管」立即切换显示归属，或在「设置 → 侧边手札胶囊 → 双端同时运行时浮窗归属策略」调整默认优先级，或直接关闭其中一端的侧边手札浮窗。"
    };
  }

  function shouldTakeOverExisting(myHostKind, existingHostKind, policy) {
    if (policy === "desktop_first") {
      return myHostKind === "desktop" && existingHostKind !== "desktop";
    }
    if (policy === "obsidian_first") {
      return myHostKind === "obsidian" && existingHostKind !== "obsidian";
    }
    return false;
  }

  function tryAcquireCapsuleLease(plugin, opts = {}) {
    const myId = getHostIdentity(plugin);
    if (!isSupported()) {
      return { acquired: true, supported: false, lease: null, conflict: null };
    }
    const mode = opts.mode === "anime" ? "anime" : "game";
    const dockSide = opts.dockSide === "left" ? "left" : "right";
    const policy = normalizeDualHostPolicy(opts.policy || plugin?.settings?.gameCapsule?.dualHostPolicy);
    const forceTakeover = Boolean(opts.forceTakeover);
    const nowMs = nowFn();
    const leasePath = getLeasePath();

    const existing = readActiveCapsuleLease();
    if (existing && existing.instanceId === myId.instanceId) {
      const updated = Object.assign({}, existing, {
        mode,
        dockSide,
        vaultPath: myId.vaultPath || existing.vaultPath || "",
        heartbeatAtMs: nowMs
      });
      writeJsonAtomic(leasePath, updated);
      return { acquired: true, supported: true, lease: updated, conflict: null };
    }

    if (existing && existing.instanceId !== myId.instanceId) {
      const canTakeOver = forceTakeover || shouldTakeOverExisting(myId.hostKind, existing.ownerHost, policy);
      if (!canTakeOver) {
        return {
          acquired: false,
          supported: true,
          lease: existing,
          conflict: buildConflictDescriptor(myId, existing, {
            mode,
            policy,
            resolution: "yielded"
          })
        };
      }

      const nextLease = {
        ownerHost: myId.hostKind,
        ownerHostLabel: myId.hostLabel,
        instanceId: myId.instanceId,
        pid: myId.pid,
        vaultPath: myId.vaultPath,
        mode,
        dockSide,
        startedAtMs: nowMs,
        heartbeatAtMs: nowMs,
        takeoverSeq: (Number(existing.takeoverSeq) || 0) + 1,
        replacedInstanceId: existing.instanceId,
        replacedHost: existing.ownerHost
      };
      writeJsonAtomic(leasePath, nextLease);
      return {
        acquired: true,
        supported: true,
        lease: nextLease,
        tookOverFrom: existing,
        conflict: buildConflictDescriptor(myId, existing, {
          mode,
          policy,
          resolution: "took_over"
        })
      };
    }

    const freshLease = {
      ownerHost: myId.hostKind,
      ownerHostLabel: myId.hostLabel,
      instanceId: myId.instanceId,
      pid: myId.pid,
      vaultPath: myId.vaultPath,
      mode,
      dockSide,
      startedAtMs: nowMs,
      heartbeatAtMs: nowMs,
      takeoverSeq: 1
    };
    writeJsonAtomic(leasePath, freshLease);
    return { acquired: true, supported: true, lease: freshLease, conflict: null };
  }

  function renewCapsuleLease(plugin, opts = {}) {
    const myId = getHostIdentity(plugin);
    if (!isSupported()) {
      return { stillOwned: true, conflict: null };
    }
    const mode = opts.mode === "anime" ? "anime" : "game";
    const dockSide = opts.dockSide === "left" ? "left" : "right";
    const policy = normalizeDualHostPolicy(opts.policy || plugin?.settings?.gameCapsule?.dualHostPolicy);
    const leasePath = getLeasePath();
    const existing = readActiveCapsuleLease();

    if (existing && existing.instanceId !== myId.instanceId) {
      return {
        stillOwned: false,
        takenOverBy: existing,
        conflict: buildConflictDescriptor(myId, existing, {
          mode,
          policy,
          resolution: "lost_to_takeover"
        })
      };
    }

    const nowMs = nowFn();
    const nextLease = Object.assign(
      {
        ownerHost: myId.hostKind,
        ownerHostLabel: myId.hostLabel,
        instanceId: myId.instanceId,
        pid: myId.pid,
        vaultPath: myId.vaultPath,
        startedAtMs: existing?.startedAtMs || nowMs,
        takeoverSeq: Number(existing?.takeoverSeq) || 1
      },
      existing || {},
      {
        mode,
        dockSide,
        heartbeatAtMs: nowMs
      }
    );
    writeJsonAtomic(leasePath, nextLease);
    return { stillOwned: true, lease: nextLease, conflict: null };
  }

  function releaseCapsuleLease(plugin = null) {
    if (!isSupported()) return false;
    const myId = getHostIdentity(plugin);
    const leasePath = getLeasePath();
    const existing = readJsonSafe(leasePath);
    if (!existing || existing.instanceId === myId.instanceId) {
      try {
        if (fsMod.existsSync(leasePath)) fsMod.unlinkSync(leasePath);
        return true;
      } catch (_) {
        return false;
      }
    }
    return false;
  }

  function inspectDualHostStatus(plugin = null) {
    const myId = getHostIdentity(plugin);
    if (!isSupported()) {
      return { supported: false, myHost: myId.hostKind, myHostLabel: myId.hostLabel, activeLease: null, otherActive: false };
    }
    const activeLease = readActiveCapsuleLease();
    const otherActive = Boolean(activeLease && activeLease.instanceId !== myId.instanceId);
    return {
      supported: true,
      myHost: myId.hostKind,
      myHostLabel: myId.hostLabel,
      activeLease,
      otherActive,
      otherHostLabel: otherActive ? getHostLabel(activeLease.ownerHost) : ""
    };
  }

  /* ==================== 跨进程游戏时长同步排他锁 ==================== */

  function sanitizeLockSlug(raw) {
    const clean = String(raw || "default")
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "_")
      .slice(0, 48);
    return clean || "default";
  }

  function getPlaytimeLockPath(vaultKey = "default") {
    const dir = resolveRuntimeDir();
    return dir && pathMod ? pathMod.join(dir, `playtime-sync-${sanitizeLockSlug(vaultKey)}.lock`) : "";
  }

  function acquirePlaytimeSyncLock(vaultKey = "default") {
    if (!isSupported()) return { acquired: true, noop: true, release: () => {} };
    const lockPath = getPlaytimeLockPath(vaultKey);
    if (!lockPath) return { acquired: true, noop: true, release: () => {} };
    const myId = getHostIdentity();
    const nowMs = nowFn();

    try {
      fsMod.mkdirSync(pathMod.dirname(lockPath), { recursive: true });
    } catch (_) {}

    const tryCreate = () => {
      const fd = fsMod.openSync(lockPath, "wx");
      try {
        fsMod.writeFileSync(
          fd,
          JSON.stringify({
            instanceId: myId.instanceId,
            hostKind: myId.hostKind,
            pid: myId.pid,
            acquiredAtMs: nowMs
          }),
          "utf8"
        );
      } finally {
        fsMod.closeSync(fd);
      }
    };

    try {
      tryCreate();
    } catch (err) {
      if (!err || err.code !== "EEXIST") {
        return { acquired: true, noop: true, release: () => {} };
      }
      // Check if existing lock is stale (dead PID or TTL expired)
      const holder = readJsonSafe(lockPath);
      const holderAge = holder ? nowMs - (Number(holder.acquiredAtMs) || 0) : PLAYTIME_LOCK_TTL_MS + 1;
      const holderAlive = holder ? isPidAliveFn(holder.pid) : false;
      if (holder && holderAlive && holderAge <= PLAYTIME_LOCK_TTL_MS) {
        return { acquired: false, heldBy: holder, release: () => {} };
      }
      try {
        fsMod.unlinkSync(lockPath);
      } catch (_) {}
      try {
        tryCreate();
      } catch (_) {
        return { acquired: false, heldBy: readJsonSafe(lockPath), release: () => {} };
      }
    }

    let released = false;
    return {
      acquired: true,
      lockPath,
      release: () => {
        if (released) return;
        released = true;
        try {
          const cur = readJsonSafe(lockPath);
          if (!cur || cur.instanceId === myId.instanceId) {
            if (fsMod.existsSync(lockPath)) fsMod.unlinkSync(lockPath);
          }
        } catch (_) {}
      }
    };
  }

  return {
    LEASE_TTL_MS,
    HEARTBEAT_INTERVAL_MS,
    PLAYTIME_LOCK_TTL_MS,
    normalizeDualHostPolicy,
    getHostLabel,
    getHostIdentity,
    resolveRuntimeDir,
    getLeasePath,
    readActiveCapsuleLease,
    tryAcquireCapsuleLease,
    renewCapsuleLease,
    releaseCapsuleLease,
    inspectDualHostStatus,
    acquirePlaytimeSyncLock
  };
}

const defaultGuard = createCapsuleConflictGuard();

module.exports = Object.assign({}, defaultGuard, {
  createCapsuleConflictGuard
});
