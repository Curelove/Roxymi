// Only public work IDs and short editorial captions. Never ship image bytes or a CDN mirror.
const OFFICIAL = "https://mushokutensei.jp/character/";
const themes = [
  ["动画官网", [
    ["meikyu01", "旅行装"],
    ["chara3rd06", "白色法袍"],
    ["charasub02", "神态差分"],
    ["charasub3rd06", "帽檐与侧影"]
  ].map(([key, caption]) => ({
    key, caption, page: OFFICIAL, artist: "《无职转生》动画官网", label: "动画官网 · 洛琪希 · " + caption
  }))],
  ...[
    ["水魔法", [
      ["87221736", "12394319", "ダリク", "迎面而来的水球"],
      ["131661822", "22166830", "loong", "月下水弧"],
      ["100495852", "66807813", "DIno", "雪中的祈祷"],
      ["88992477", "60444940", "鷹なゆ", "光与水滴"],
      ["87054130", "599004", "TETUG", "悬浮的晶石"]
    ]],
    ["旅途", [
      ["96371759", "210847", "KeG", "向日葵与云"],
      ["105592423", "10680274", "LUNIA", "冬日森林"],
      ["93645106", "5758034", "茶ー味ー", "草原的风"],
      ["95383201", "75839707", "日記長", "暮色与发辫"],
      ["143334970", "53701085", "夏色まる", "旅人的侧影"]
    ]],
    ["日常", [
      ["107064480", "66535902", "包包", "图书室"],
      ["101132838", "77158654", "エリス喫茶店", "教师节"],
      ["95587794", "1566647", "Ayul@お仕事募集中", "午后茶点"],
      ["87122943", "12854076", "からはい", "手杖与披肩"],
      ["87123965", "50780803", "たまごサンド", "扶正帽檐"]
    ]]
  ].map(([theme, rows]) => [theme, rows.map(([key, user, artist, caption]) => ({
    key, user, artist, caption, page: "https://www.pixiv.net/artworks/" + key, label: "Pixiv #" + key + " · 分享预览"
  }))])
];
const works = themes.flatMap(([, rows]) => rows);
const count = works.length;
// Keep links and the "already saved" state of earlier editions without relabeling a user's records.
function sourceRow(label) {
  const legacy = {"动画官网 · 洛琪希 · 迷宫篇": "meikyu01", "动画官网 · 洛琪希 · 神态三视图":"charasub02"};
  return works.find(r => r.label === label || legacy[label] === r.key ||
    (r.user && (label === "Pixiv #" + r.key || label === "Pixiv #" + r.key + " · 本机画作" || label === "Pixiv #" + r.key + " · 原帖预览")));
}
function matchesSource(label, saved) {
  const source = sourceRow(label);
  return !!source && source === sourceRow(saved);
}
const aliases = new Set([
  "洛琪希", "洛克希", "洛琪希米格路迪亚", "洛琪希米格路迪亞", "洛琪希米格鲁迪亚",
  "ロキシー", "ロキシーミグルディア", "roxy", "roxymigurdia", "无职转生洛琪希", "無職転生ロキシー"
]);
function matches(keyword, age) {
  const word = String(keyword || "").normalize("NFKC").toLowerCase().replace(/[\s·・_.-]/g, "");
  return age !== "r18" && aliases.has(word);
}

// Look up a current image at its original source, never execute a provider's HTML or iframe.
function officialImage(row, html) {
  const url = "https://mushokutensei.jp/wp-content/themes/mushoku_re/img/character/img_" + row.key + ".png";
  if (!works.includes(row) || row.user || !html.includes('data-imgload="' + url + '"')) throw Error("官网立绘已变更");
  return url;
}
function sharingImage(row, data) {
  const url = String(data?.thumbnail_url || "");
  if (!works.includes(row) || !row.user || data?.work_type !== "illust" || data?.provider_name !== "pixiv" ||
      data?.author_url !== "https://www.pixiv.net/users/" + row.user ||
      !/^https:\/\/embed\.pixiv\.net\/decorate\.php\?illust_id=\d+&mdate=\d+$/.test(url) ||
      new URL(url).searchParams.get("illust_id") !== row.key) throw Error("作者页预览不可用");
  return url;
}

// Use only the regular page preview that the public post itself advertises.
// Original files, derived CDN URLs, third-party hosts and private posts are excluded.
function regularPreview(row, data) {
  const post = data?.body;
  const url = post?.urls?.regular;
  if (!works.includes(row) || !row.user || data?.error !== false ||
      post?.id !== row.key || post?.userId !== row.user || post?.illustType !== 0 ||
      post.xRestrict !== 0 || post.isMasked || post.isLoginOnly !== false || post.isUnlisted !== false ||
      !Number.isSafeInteger(post.width) || !Number.isSafeInteger(post.height) ||
      post.width <= 0 || post.height <= 0 || typeof url !== "string" ||
      !/^https:\/\/i\.pximg\.net\/img-master\/img\/\d{4}(?:\/\d{2}){5}\/\d+_p0_master1200\.jpg$/.test(url) ||
      !url.endsWith("/" + row.key + "_p0_master1200.jpg")) {
    throw Object.assign(Error("原帖预览不可用"), { unavailable:true });
  }
  return {url, ratio:post.width / post.height};
}

async function get(request, url, headers) {
  let timer;
  try {
    const response = await Promise.race([
      request({ url, method: "GET", throw:false, ...(headers && {headers}) }),
      new Promise((_, reject) => { timer = setTimeout(() => reject(Error("连接超时")), 12000); })
    ]);
    if (response.status !== 200) throw Object.assign(Error("来源暂不可用"), {status:response.status});
    return response;
  } finally {
    clearTimeout(timer);
  }
}

function checkedImage(buffer) {
  const bytes = new Uint8Array(buffer);
  if (bytes.length < 64 || bytes.length > 4 * 1024 * 1024) throw Error("预览大小异常");
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff &&
      bytes[bytes.length - 2] === 0xff && bytes[bytes.length - 1] === 0xd9) {
    return { bytes, ext: ".jpg", mime: "image/jpeg" };
  }
  const header = [137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82];
  if (!header.every((v,i) => bytes[i] === v)) {
    throw Error("不是有效的预览图");
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const width = view.getUint32(16), height = view.getUint32(20);
  if (!width || !height || width * height > 8000000) throw Error("预览尺寸异常");
  return { bytes, ext: ".png", mime: "image/png" };
}

function sourceButton(host, label, open) {
  const row = sourceRow(label);
  if (!row) return;
  const link = host.createEl("a", {
    cls: "bm-art-source", text: (row.user ? "原帖全图" : "角色官网") + " ↗",
    attr: { href: row.page, target: "_blank", rel: "noopener noreferrer" }
  });
  link.onclick = event => {
    event.stopPropagation();
    if (open(row.page)) event.preventDefault();
  };
}

// Share a single official-page lookup per drawer. A filter change cancels queued work.
function createBrowser(request) {
  const local = require("./gallery-local-previews.js").localReferences?.();
  let officialPage, pauseUntil = 0;
  const previews = new Map();
  async function imageAsset(bytesIn, linked = false) {
    const {bytes, ext, mime} = checkedImage(bytesIn);
    const src = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(Error("预览读取失败"));
      reader.readAsDataURL(new Blob([bytes], {type:mime}));
    });
    const img = new Image();
    img.src = src;
    await img.decode();
    if (!img.naturalWidth || img.naturalWidth * img.naturalHeight > 8000000) throw Error("预览尺寸异常");
    return {bytes, ext, src, linked, ratio:img.naturalWidth / img.naturalHeight};
  }
  async function load(row, current) {
    if (previews.has(row)) return previews.get(row);
    let url;
    if (row.user) {
      if (local?.connected) {
        try {
          const buffer = await local.read(row.key);
          if (buffer && current()) {
            const linked = await imageAsset(buffer, true);
            if (current()) previews.set(row, linked);
            return linked;
          }
        } catch (_) { /* An absent local copy can still have a public preview. */ }
        if (!current()) return;
      }
      if (Date.now() < pauseUntil) throw Error("请稍后再试");
      // The regular preview is read directly by the visitor's client. Only Save
      // writes a file to the library. Keep the associated post as the source.
      let detail;
      try {
        const origin = new URL(row.page).origin;
        const response = await get(request, origin + "/ajax/illust/" + row.key + "?lang=zh");
        if (!current()) return;
        detail = regularPreview(row, response.json);
        const photo = await get(request, detail.url, {Referer:origin + "/"});
        if (!current()) return;
        const asset = await imageAsset(photo.arrayBuffer);
        if (Math.abs(asset.ratio / detail.ratio - 1) > 0.01) throw Error("预览构图不符");
        asset.online = true;
        if (current()) previews.set(row, asset);
        return asset;
      } catch (err) {
        const status = err?.status ?? err?.response?.status;
        if (status === 429) pauseUntil = Date.now() + 60000;
        if (err?.unavailable || [401,404,410,429].includes(status) || (!detail && status === 403)) throw err;
        if (!current()) return;
      }
      const endpoint = "https://embed.pixiv.net/oembed.php?url=" + encodeURIComponent(row.page);
      url = sharingImage(row, (await get(request, endpoint)).json);
    } else {
      if (!officialPage) officialPage = get(request, OFFICIAL).catch(err => { officialPage = null; throw err; });
      url = officialImage(row, (await officialPage).text);
    }
    if (!current()) return;
    const asset = await imageAsset((await get(request, url)).arrayBuffer);
    if (current() && !row.user) previews.set(row, asset);
    return current() ? asset : null;
  }
  return function render(host, { state, open, preview, saved, save, character, notice }) {
    const bar = host.createDiv("bm-art-themes");
    const active = themes.find(([name]) => name === state.artTheme) || themes[0];
    for (const theme of themes) {
      const tab = bar.createEl("button", {
        cls: "curator-btn", text: theme[0],
        attr: { type: "button", "aria-pressed": String(theme === active) }
      });
      tab.onclick = () => {
        if (state.artTheme === theme[0]) return;
        state.artTheme = theme[0];
        host.empty();
        render(host, { state, open, preview, saved, save, character, notice });
      };
    }
    const isPixiv = !!active[1][0].user;
    const note = bar.createSpan({cls:"bm-art-note",text:isPixiv
      ? "优先读取本机或原帖预览 · 点击画作放大" : "《无职转生》动画官网 · 点击画作放大"});
    if (isPixiv && local) {
      const link = bar.createEl("button", {cls:"curator-btn bm-art-link",attr:{type:"button"},
        text:local.connected ? "断开本机画作" : "关联本机画作"});
      link.title = local.connected ? "仅断开预览，不会删除任何图片。" :
        "选取存有 pixiv_作品编号.jpg 或 作品编号_p0.jpg 的文件夹。仅在本机按编号读取。";
      link.onclick = async () => {
        link.disabled = true;
        try {
          if (local.connected) await local.disconnect();
          else if (!await local.choose(works.filter(r => r.user).map(r => r.key))) return;
          previews.clear();
          if (link.isConnected) {
            host.empty();
            render(host, { state, open, preview, saved, save, character, notice });
          }
        } catch (err) { notice(err.message?.startsWith("未匹配") ? err.message : "未能切换预览，请检查本机目录。"); }
        finally { link.disabled = false; }
      };
    }
    const grid = host.createDiv("curator-illust-online-grid bm-art-grid " + (isPixiv ? "is-prints" : "is-characters"));
    grid.setAttribute("aria-label", active[0] + "精选");
    const shown = new Map();
    function describeGroup() {
      const counts = {};
      for (const kind of shown.values()) counts[kind] = (counts[kind] || 0) + 1;
      if (counts.local === active[1].length) note.textContent = "本组由本机读取 · 未上传";
      else if (counts.online === active[1].length) note.textContent = "来自 Pixiv 原帖 · 点击画作放大";
      else if (shown.size === active[1].length) {
        note.textContent = [["local","本机画作"],["online","原帖预览"],["share","分享局部"],["error","未载入"]]
          .filter(([key]) => counts[key]).map(([key,title]) => title + " " + counts[key]).join(" · ");
      }
    }
    const pending = state._savingPicks || (state._savingPicks = new Map());
    const tasks = active[1].map((row, index) => {
      const card = grid.createDiv("curator-illust-online-card bm-art-card");
      card.style.setProperty("--plate-index", String(index));
      const title = "洛琪希 · " + row.caption;
      // Keep a degraded sharing thumbnail only in the visible card. The next
      // visit tries the regular preview again even if this one was saved.
      let displayed;
      const source = () => displayed?.linked ? "Pixiv #" + row.key + " · 本机画作"
        : displayed?.online ? "Pixiv #" + row.key + " · 原帖预览" : row.label;
      const box = card.createDiv("bm-art-display");
      const info = card.createDiv("curator-illust-online-info");
      const meta = info.createDiv("bm-art-meta");
      meta.createSpan({cls:"bm-art-number", text:String(index + 1).padStart(2,"0")});
      const category = meta.createSpan({text:isPixiv ? "Pixiv" : index < 2 ? "角色立绘" : "表情设定"});
      info.createDiv({cls:"curator-illust-online-title", text:row.caption});
      if (row.user) info.createDiv({cls:"curator-illust-online-sub", text:row.artist, attr:{title: row.artist}});
      const actions = info.createDiv("bm-art-actions");
      sourceButton(actions, row.label, open);
      const btn = actions.createEl("button", { cls: "curator-btn bm-art-save", attr:{type:"button"} });
      function sync() {
        const inGallery = saved(source());
        btn.disabled = inGallery || pending.has(row.label) || !displayed;
        btn.textContent = inGallery ? "已入画册" : pending.has(row.label) ? "保存中…" : row.user && !displayed?.linked ? "保存预览" : "存入画册";
      }
      sync();
      pending.get(row.label)?.then(sync);
      btn.onclick = async () => {
        const asset = displayed;
        if (!asset || btn.disabled || saved(source()) || pending.has(row.label)) return;
        let settled;
        pending.set(row.label, new Promise(resolve => { settled = resolve; }));
        sync();
        try {
          await save({
            title: title + (row.user && !asset.linked ? " · 分享预览" : ""), characterName: character() || "洛琪希",
            animeTitle: "无职转生", tags: ["洛琪希", active[0], row.artist],
            sourceLabel: source(), downloadSizeTier: row.user ? "preview" : "original",
            fileBuffer: asset.bytes, fileExt: asset.ext
          });
          notice("已保存到本地画册 · " + title);
        } catch (_) {
          notice("保存失败，请核对画册目录后重试。");
        } finally {
          pending.delete(row.label);
          settled();
          sync();
        }
      };

      const waiting = () => {
        box.empty();
        box.createSpan({ cls:"bm-art-note", text:"正在读取预览…" });
      };
      waiting();
      async function show() {
        if (!card.isConnected) return;
        waiting();
        try {
          const asset = await load(row, () => card.isConnected);
          if (!card.isConnected || !asset) return;
          const img = new Image();
          img.alt = title + " · " + row.artist;
          img.src = asset.src;
          await img.decode();
          displayed = asset;
          if (row.user) {
            category.textContent = asset.linked ? "本机画作" : asset.online ? "原帖预览" : "分享局部";
            shown.set(row, asset.linked ? "local" : asset.online ? "online" : "share");
            describeGroup();
            card.style.setProperty("--image-ratio", String(asset.ratio));
            card.classList.add(asset.linked ? "is-linked" : asset.online ? "is-online" : "is-share");
          }
          if (!card.isConnected) return;
          box.empty();
          const zoom = box.createEl("button", { cls:"bm-art-preview", attr:{ type:"button", "aria-label":"放大预览 " + img.alt } });
          zoom.appendChild(img);
          if (row.key === "charasub02") zoom.classList.add("is-expressions");
          box.classList.add("is-ready");
          zoom.onclick = () => preview({
            id:row.label, title:img.alt, characterName:"洛琪希", animeTitle:"无职转生",
            imageUrl:asset.src, sourceType:"character", sourceLabel:source()
          });
          sync();
        } catch (_) {
          if (!card.isConnected) return;
          previews.delete(row);
          displayed = null;
          if (row.user) { shown.set(row, "error"); describeGroup(); }
          btn.disabled = true;
          box.empty();
          box.createSpan({ cls:"bm-art-message", text: row.user ? "未能载入 Pixiv 预览" : "未能载入官网立绘" });
          const retry = box.createEl("button", {cls:"curator-btn bm-art-retry", text:"重试"});
          retry.onclick = () => { if (!row.user) officialPage = null; show(); };
        }
      }
      return show;
    });
    async function worker() {
      while (grid.isConnected && tasks.length) await tasks.shift()();
    }
    queueMicrotask(() => { worker(); worker(); });
  };
}

module.exports = { matches, matchesSource, themes, count, officialImage, sharingImage, regularPreview, checkedImage, sourceButton, createBrowser };
