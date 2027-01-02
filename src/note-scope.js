"use strict";

// A review or a rewatch log can itself quote progress lines and metadata
// tables. Treat the first such heading as a hard boundary, including CRLF.
function metadataPart(text) {
  const at = text.search(/^[ \t]{0,3}#{1,6}[ \t]*(?:观片手记与评价|观片手札|个人总结|重刷记录)[ \t]*#*[ \t]*\r?$/m);
  return at < 0 ? text : text.slice(0, at);
}

// Only accept unambiguous scalar values in the standard header. The phone
// saw the value from the library, never a second copy from a custom template.
function noteFieldIssues(content, current, score) {
  const head = metadataPart(content);
  const fm = head.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  const body = head.slice(fm?.[0].length || 0);
  const yaml = fm?.[1] || "";
  const issues = {};
  const seen = new Set();
  const progress = (source, raw) => {
    if (seen.has(source) || raw == null) {
      issues.watchedEpisodes = "笔记里有重复或无法识别的进度，请先在电脑核对";
      return;
    }
    seen.add(source);
    const n = raw.trim().replace(/^(['"])(.*)\1$/, "$2").trim();
    if (!/^\d+(?:\.\d+)?$/.test(n) || Number(n) !== current) {
      issues.watchedEpisodes = "电脑笔记里的集数不一致，请先核对属性和正文";
    }
  };
  for (const line of yaml.split(/\r?\n/)) {
    const key = line.split(":", 1)[0].trim().replace(/^(['"])(.*)\1$/, "$2");
    if (key === "已观看集数") progress("yaml", line.match(/^已观看集数[ \t]*:(.*)$/)?.[1]);
    if (line.includes("**已观看集数")) progress("yaml", null);
    if (key !== "我的评分" && key !== "我的评分已清除") continue;
    if (seen.has(key) || !line.startsWith(key) || !line.includes(":")) {
      issues.score = "电脑笔记里的评分属性不明确，请先核对";
    }
    seen.add(key);
  }
  for (const line of body.split(/\r?\n/)) {
    const cell = line.match(/^(?:>[ \t]*)?\|[ \t]*(?:\*\*)?(已观看集数|我的评分)(?:\*\*)?[ \t]*\|([^|]*)\|/);
    if (cell?.[1] === "已观看集数") {
      progress("table", cell[2]);
    } else if (line.includes("**已观看集数")) {
      const marker = line.match(/^[ \t]*(?:>[ \t]*)?\*\*已观看集数[ \t]*(?:[：:][ \t]*\*\*|\*\*[ \t]*[：:])[ \t]*(\d+(?:\.\d+)?)[ \t]*(?:集|话)?[ \t]*$/);
      progress("body", marker?.[1]);
    }
    if (cell?.[1] === "我的评分") {
      const value = cell[2].trim();
      if (seen.has("scoreCell") || (score !== undefined && /^\d+(?:\.\d+)?$/.test(value) && Number(value) !== score)) {
        issues.score = "电脑笔记里的评分不一致，请先核对属性和表格";
      }
      seen.add("scoreCell");
    }
  }
  return issues;
}

module.exports = { metadataPart, noteFieldIssues };
