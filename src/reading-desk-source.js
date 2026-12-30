"use strict";

const { buildRealActivityEventMap, getLastUserActivityInfo } = require("./continue-watching-sort.js");

function text(value) {
  return String(value ?? "").trim();
}

function count(value) {
  const n = parseInt(value, 10);
  return Number.isSafeInteger(n) && n > 0 ? n : 0;
}

const states = new Map([
  ["已看", "看过"], ["看过", "看过"], ["看完", "看过"], ["已看完", "看过"], ["collect", "看过"],
  ["在看", "在看"], ["追番中", "在看"], ["观看中", "在看"], ["do", "在看"],
  ["想看", "想看"], ["待看", "想看"], ["wish", "想看"],
  ["搁置", "搁置"], ["暂停", "搁置"], ["on_hold", "搁置"],
  ["抛弃", "抛弃"], ["弃番", "抛弃"], ["已弃", "抛弃"], ["dropped", "抛弃"]
]);

function resolveCover(plugin, item) {
  const raw = item.cover || item.coverUrl;
  if (!raw) return "";
  try {
    const url = plugin.getCoverResourceUrl(raw, item.file?.path || "");
    return /^(?:https?:|data:image\/|blob:|app:|file:|bm-vault:|bm-fs:)/i.test(url) ? url : "";
  } catch (_) {
    return "";
  }
}

// Keep the catalog read-only. Local media probing and source selection belong to an
// explicit play action, never to filtering, changing the camera or opening the room.
async function getShelf(plugin) {
  if (!plugin || plugin.unloaded) return [];
  const items = await plugin.collectDashboardItems({ skipTagHydration: true });
  if (plugin.unloaded) return [];
  const log = plugin.settings?.animeActivityLog;
  const events = buildRealActivityEventMap(Array.isArray(log) ? log.map(ev => ({
    key: ev?.filePath || ev?.animeName,
    timestamp: ev?.timestamp,
    type: ev?.type,
    derived: ev?.derived
  })) : []);
  let context;
  const stage = () => context || (context = require("./v07-adapters.js").createAnimeStageContext(plugin, items));

  return items.filter(Boolean).map(item => {
    const sample = Boolean(item.isSamplePreviewItem);
    const title = text(item.name || item.file?.basename || item.japaneseName) || "未命名";
    const original = text(item.japaneseName || item.originalName);
    const status = states.get(text(item.state)) || "未设置";
    const progress = count(item.watchedEpisodes ?? item.WatchedEpisodes);
    const total = count(item.totalEpisodes);
    const score = Number(item.personalScore);
    const tags = [...new Set(String(item.tags || "").split(/[,，;；#\[\]"']+/)
      .map(text).filter(t => t && !/^bangumi$/i.test(t)))];
    const studio = text(item.studio);
    const summary = text(item.summary) ||
      [tags.slice(0, 4).join(" · "), studio, item.director && (item.director + " 监督")].filter(Boolean).join("　");
    const record = {
      id: text(item.file?.path || item.filePath || item.subjectId || title),
      title, original, titleAliases: item.titleAliases, cover: resolveCover(plugin, item), progress, total, status,
      year: text(item.year), studio, tags, summary, sample,
      updated: getLastUserActivityInfo(plugin, item, events).ts,
      director:text(item.director),airDate:text(item.airDate),season:text(item.season),animeType:text(item.animeType),mediaFormat:text(item.mediaFormat),
      synopsis:text(item.summary),reviews:(item.reviews||[]).map(r=>({text:text(r.text)})).filter(r=>r.text),
      async readText(){
        if(sample||plugin.unloaded||!item.file)return "";
        const v=plugin.app.vault;
        return v.cachedRead? v.cachedRead(item.file) : v.read(item.file)
      },
      async detail() {
        if (plugin.unloaded) return;
        if (sample) return require("./review-studio-service.js").openAnimeReviewStudioModal(plugin, item);
        return plugin.app.workspace.getLeaf(false).openFile(item.file);
      }
    };
    const source = Number(item.publicScore ?? item.bangumiScore ?? item.preciseScore);
    if (Number.isFinite(source) && source>0 && source<=10) record.publicScore=source;
    // Load vault images through the host. Never read arbitrary paths supplied by a note.
    const path = text(item.cover || item.coverUrl).replaceAll("\\","/");
    if (/^[^/:]+\/[^:]+\.(png|webp|jpg|jpeg|avif)$/i.test(path) && !path.split("/").includes("..") && plugin.app?.vault?.adapter?.readBinary) {
      record.coverBytes=()=>plugin.app.vault.adapter.readBinary(path);
    }
    if (!item.personalScoreCleared && Number.isFinite(score) && score > 0 && score <= 10) record.score = score;
    if (!sample && status !== "看过" && (!total || progress < total)) {
      record.play = async () => {
        if (plugin.unloaded) return;
        const ctx = stage();
        const episode = progress + 1;
        const local = ctx.getLocal(item);
        // A later downloaded episode must not silently replace a missing one.
        const exact = local && Number(local.nextEpisodeNumber) === episode ? local : null;
        return ctx.actions.play(item, exact, episode);
      };
    }
    return record;
  });
}

module.exports = { getShelf };
