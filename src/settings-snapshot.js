"use strict";

// Mobile previews, links and confirmations all hold the original receipt and
// individual row objects. Reading an identical JSON snapshot must not revoke
// them. Compare every scalar (including "used") and the original row order.
// A future nested field conservatively makes the receipt a new one.
const own = (record, key) => Object.prototype.hasOwnProperty.call(record, key);
function sameRecord(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object" ||
      Array.isArray(a) || Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length &&
    keys.every(key => own(b, key) && Object.is(a[key], b[key]));
}

function sameMobileReceipt(old, next) {
  if (!old || !next || typeof old.batch !== "string" || !old.batch || old.batch !== next.batch ||
      !Array.isArray(old.rows) || !Array.isArray(next.rows) || old.rows.length !== next.rows.length) return false;
  if (old === next) return true;
  const { rows, scope, ...meta } = old;
  const { rows: incoming, scope: currentScope, ...currentMeta } = next;
  if (!sameRecord(meta, currentMeta) || !sameRecord(scope, currentScope)) return false;
  for (let i = 0; i < rows.length; i++) {
    if (!sameRecord(rows[i], incoming[i])) return false;
  }
  return true;
}

// Snapshots are JSON. Only a strict change to one or both playback caches
// can skip the full refresh. A new setting, changed option, array reorder,
// deleted record or mixed edit must still follow the normal refresh path.
function sameValue(a, b, depth = 0) {
  if (Object.is(a, b)) return true;
  if (depth >= 64 || !a || !b || typeof a !== "object" || typeof b !== "object" ||
      Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length &&
    keys.every(key => own(b, key) && sameValue(a[key], b[key], depth + 1));
}

function isPlaybackOnly(target, next) {
  const {recentAnimeWatchTimestamps: recent, animeCompanion: companion, ...rest} = target;
  const {recentAnimeWatchTimestamps: recentNext, animeCompanion: companionNext, ...restNext} = next;
  if (sameValue(recent, recentNext) && sameValue(companion?.resumePositions, companionNext?.resumePositions)) {
    return false;
  }
  if (!sameValue(rest, restNext)) return false;
  if (companion === companionNext) return true;
  if (!companion || !companionNext || typeof companion !== "object" || typeof companionNext !== "object" ||
      Array.isArray(companion) || Array.isArray(companionNext)) return false;
  const {resumePositions, ...options} = companion;
  const {resumePositions: incoming, ...optionsNext} = companionNext;
  return sameValue(options, optionsNext);
}

function applySettingsSnapshot(target, next) {
  const playbackOnly = isPlaybackOnly(target, next);
  const receipt = target.mobileSyncReceipt;
  const keep = sameMobileReceipt(receipt, next.mobileSyncReceipt);
  for (const key of Object.keys(target)) {
    if (!own(next, key)) delete target[key];
  }
  Object.assign(target, next);
  if (keep) target.mobileSyncReceipt = receipt;
  return playbackOnly;
}
module.exports = { applySettingsSnapshot, sameMobileReceipt };
