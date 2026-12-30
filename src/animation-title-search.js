"use strict";

// Keep the punctuation-sensitive match first. Search variants are for retrieval
// and comparison only, never the displayed title, file name or subject identity.
function normalized(value) {
  return String(value ?? "").normalize("NFKC").trim().toLowerCase().replace(/\s+/gu, " ");
}
function titleKey(value) {
  return normalized(value).replace(/[\s\p{P}\p{S}\p{Cf}]/gu, "");
}

function aliasesFromSubject(subject) {
  const found = new Set();
  const primary = new Set([normalized(subject?.name), normalized(subject?.name_cn)]);
  if (!Array.isArray(subject?.infobox)) return [];
  for (const entry of subject.infobox) {
    if (!/^(?:别名|別名|中文名|英文名|其他译名|又名)$/u.test(String(entry?.key || "").trim())) continue;
    for (const a of Array.isArray(entry.value) ? entry.value : [entry.value]) {
      const raw = typeof a === "string" ? a : a?.v;
      if (typeof raw !== "string") continue;
      const alias = raw.replace(/[\p{Cc}\s]+/gu, " ").trim();
      if (alias && alias.length <= 180 && !primary.has(normalized(alias))) found.add(alias);
      if (found.size >= 18) return [...found];
    }
  }
  return [...found];
}

// Local filtering never initiates network requests or sends review text.
function matchesTitle(item, query) {
  const raw = normalized(query), key = titleKey(raw);
  if (!raw) return true;
  const aliases = Array.isArray(item.titleAliases) ? item.titleAliases : String(item.titleAliases || "").split(" | ");
  const names = [item.name || item.title, item.japaneseName || item.original || item.originalName, ...aliases];
  return names.some(name => name && (normalized(name).includes(raw) ||
    (key && (key.length >= 2 ? titleKey(name).includes(key) : titleKey(name) === key))));
}

// Only rank candidates the provider actually returned. Unknown abbreviations,
// spelling errors and short titles retain the provider's original order.
function titleScore(raw, key, name) {
  if (!name) return 0;
  if (normalized(name) === raw) return 100;
  if (!key) return 0;
  const title = titleKey(name);
  if (key === title) return 98;
  if (key.length < 2 || !title.includes(key)) return 0;
  return 68 + 28 * key.length / title.length;
}
function rankSubjects(query, subjects) {
  const raw = normalized(query), key = titleKey(raw);
  const hits = new Map();
  for (const item of subjects) {
    if (!item || !/^[1-9]\d*$/.test(String(item.id)) || (item.type != null && Number(item.type) !== 2)) continue;
    const direct = Math.max(titleScore(raw, key, item.name), titleScore(raw, key, item.name_cn));
    let score = direct, alias = "";
    for (const name of aliasesFromSubject(item)) {
      const s = titleScore(raw, key, name);
      // An exact alias can outrank a loose substring, not a close primary title.
      const priority = s >= 98 ? 89 : s * 0.88;
      if (priority > score) { score = priority; alias = name; }
    }
    const id = String(item.id);
    if (!hits.has(id) || hits.get(id).score < score) hits.set(id, { item, score, alias });
  }
  return [...hits.values()].sort((a, b) => b.score - a.score);
}

function variantQueries(query) {
  const clean = normalized(query);
  if (clean.length > 180 || titleKey(clean).length < 4) return [];
  const chunks = clean.split(/[\s\p{P}\p{S}\p{Cf}]+/gu).filter(part => part.length >= 3);
  chunks.sort((a, b) => b.length - a.length);
  const alternatives = [titleKey(clean), ...chunks].filter(s => s && s !== clean);
  return [...new Set(alternatives)].slice(0, 2);
}

async function searchByTitle(query, lookup) {
  const first = await lookup(query, 6000);
  const primary = rankSubjects(query, first);
  if (primary[0]?.score >= 89) return primary;
  // Bound extras to two subqueries against the same API. If a variant fails,
  // keep useful results from the original search. Drop unmatched variant noise.
  const extras = await Promise.all(variantQueries(query).map(async part => {
    try { return await lookup(part, 2500); } catch (_) { return []; }
  }));
  if (!extras.length) return primary;
  const initial = new Set(primary.map(r => String(r.item.id)));
  return rankSubjects(query, first.concat(...extras)).filter(h => h.score >= 68 || initial.has(String(h.item.id)));
}

module.exports = { titleKey, aliasesFromSubject, matchesTitle, rankSubjects, searchByTitle };
