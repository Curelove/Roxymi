"use strict";

const { applyPreview, canSelect, previewChanges, failedDraft } = require("./mobile-sync");

// Both transports end here. The phone submits values, never a choice of which
// fields win. The draft lives only while this settings window is open.
const reviewStyle = [
  ".rx-review{container-type:inline-size;--rr-rule:var(--background-modifier-border,#8794a550);--rr-accent:var(--interactive-accent,#6376ac);}",
  ".rx-review h2:focus{outline:none}",
  ".rx-review .rx-r-list{max-height:min(49vh,520px);overflow:auto;overscroll-behavior:contain;padding-right:5px;margin:10px 0 0;border-bottom:1px solid var(--rr-rule)}",
  ".rx-review .rx-r-row{border-top:1px solid var(--rr-rule);padding:12px 0 13px}",
  ".rx-review .rx-r-row h3{font-size:1.05em;line-height:1.5;margin:0 0 5px;overflow-wrap:anywhere}",
  ".rx-review .rx-r-note{font-size:.9em;color:var(--text-muted);line-height:1.5}",
  ".rx-review .rx-r-alert{font-weight:550;color:var(--rx-mobile-warning,#985110)}",
  ".theme-dark .rx-review .rx-r-alert{color:var(--rx-mobile-warning,#f4c083)}",
  ".rx-review .rx-r-field{display:grid;align-items:center;grid-template-columns:minmax(96px,1fr) repeat(2,minmax(0,1.16fr));gap:6px;margin:6px 0 0;font-variant-numeric:tabular-nums}",
  ".rx-review .rx-r-title{display:flex;flex-wrap:wrap;column-gap:6px;align-items:baseline}",
  ".rx-review .rx-r-title strong{font-weight:550}",
  ".rx-review .rx-r-value{display:flex;align-items:center;justify-content:center;gap:5px;padding:6px 4px;min-height:37px;box-sizing:border-box;text-align:center;font-weight:500;border:1px solid transparent;border-radius:7px;line-height:1.45}",
  ".rx-review .rx-r-value span:first-of-type{font-size:.9em;color:var(--text-muted)}",
  ".rx-review label.rx-r-value{cursor:pointer;border-color:var(--rr-rule);user-select:none}",
  ".rx-review label.rx-r-value:hover,.rx-review label.rx-r-value:has(:checked){border-color:var(--rr-accent)}",
  ".rx-review label.rx-r-value:has(:checked){background:color-mix(in srgb,var(--rr-accent) 12%,transparent)}",
  ".rx-review label.rx-r-value:has(:focus-visible){outline:2px solid var(--rr-accent);outline-offset:1px}",
  ".rx-review .rx-r-value input[type=radio]{appearance:auto;position:static;opacity:1;cursor:pointer;flex:0 0 14px;width:14px;height:14px;padding:0;margin:0;accent-color:var(--rr-accent);box-shadow:none}",
  ".rx-review .rx-r-value input[type=radio]::before,.rx-review .rx-r-value input[type=radio]::after{display:none}",
  ".rx-review .rx-r-page{justify-content:center;color:var(--text-muted);font-size:.92em}",
  ".rx-review .rx-r-foot{display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap;padding:10px 0 2px}",
  ".rx-review .rx-r-foot strong{font-weight:600;font-variant-numeric:tabular-nums}",
  ".rx-review .rx-r-foot .rx-actions{margin:0}",
  ".rx-review button:disabled{opacity:.55;cursor:default}",
  "@container(max-width:445px){.rx-review .rx-r-field{grid-template-columns:repeat(2,minmax(0,1fr));margin-top:9px}.rx-review .rx-r-title{grid-column:1/-1}.rx-review .rx-r-foot .rx-actions{width:100%;justify-content:space-between}.rx-review .rx-r-list{max-height:45vh}}",
  "@container(max-width:265px){.rx-review .rx-r-field{grid-template-columns:1fr}.rx-review .rx-r-value{justify-content:start}}"
].join("\n");

const attention = f => f.kind === "conflict" || f.kind === "confirm" || f.kind === "blocked";
function rank(row) {
  if (!row.fields.length) return 1;
  if (row.fields.some(attention)) return row.fields.some(canSelect) ? 0 : 1;
  return row.fields.some(canSelect) ? 2 : 3;
}
function describe(field, value, phone = false) {
  if (value == null) return phone ? "清除评分" : "未评分";
  return value + (field.key === "score" ? " 分" : " 集");
}

let nextReview = 0;
function createMobileReview(root, { body, add, plugin, run }) {
  const prefix = "rx-r-" + ++nextReview + "-";
  const view = add(root, "div", "", "rx-ms rx-review");
  view.hidden = true;
  add(view, "style", reviewStyle);
  const heading = add(view, "h2");
  heading.tabIndex = -1;
  const hint = add(view, "p");
  const list = add(view, "div", "", "rx-r-list");
  const pager = add(view, "div", "", "rx-actions rx-r-page");
  const foot = add(view, "div", "", "rx-r-foot");
  const counts = add(foot, "strong");
  counts.setAttribute("role", "status");
  const actions = add(foot, "div", "", "rx-actions");
  const back = add(actions, "button", "返回");
  const submit = add(actions, "button", "", "mod-cta");
  const status = add(view, "div", "", "rx-live");
  status.setAttribute("role", "status");
  const resume = add(body, "button", "继续核对手机改动");
  body.querySelector("h2").after(resume);
  resume.hidden = true;
  const pageSize = 10;
  let plan, rows, pageIndex, outcome;
  const show = () => {
    body.hidden = true;
    view.hidden = false;
    heading.focus({preventScroll:true});
    view.scrollIntoView({block:"start"});
  };
  const reset = () => {
    plan = rows = outcome = null;
    view.hidden = true;
    resume.hidden = true;
    body.hidden = false;
    list.replaceChildren();
    pager.replaceChildren();
  };
  back.onclick = () => {
    view.hidden = true;
    body.hidden = false;
    resume.hidden = false;
    resume.textContent = outcome ? "查看上次写入结果" : "继续核对手机改动";
    resume.focus({preventScroll:true});
    body.scrollIntoView({block:"start"});
  };
  resume.onclick = show;

  function updateCounts() {
    const changed = rows.filter(row => row.fields.some(f => plan.selected.has(f))).length;
    const total = rows.reduce((sum, row) => sum + row.fields.filter(canSelect).length, 0);
    counts.textContent = total
      ? "选用手机 " + plan.selected.size + " 项 · 保留电脑 " + (total - plan.selected.size) + " 项"
      : "没有可写入的改动";
    submit.textContent = changed ? "确认写入 " + changed + " 部" : "未选择手机值";
    submit.disabled = !changed;
    submit.hidden = !total;
  }

  function renderField(line, row, field, index) {
    const title = field.key === "score" ? "评分" : "进度";
    const group = add(line, "div", "", "rx-r-field");
    const available = canSelect(field);
    const label = add(group, "div", "", "rx-r-title");
    add(label, "strong", title);
    const original = "导出时 " + describe(field, field.before);
    add(label, "span", original, "rx-r-note");
    if (available) {
      group.setAttribute("role", "radiogroup");
      group.setAttribute("aria-label", [row.title, title, original, field.reason].join(" "));
    }
    for (const phone of [false, true]) {
      const cell = add(group, available ? "label" : "div", "", "rx-r-value");
      if (available) {
        const radio = add(cell, "input");
        radio.type = "radio";
        radio.name = prefix + index + "-" + field.key;
        radio.value = phone ? "phone" : "computer";
        radio.checked = phone === plan.selected.has(field);
        radio.onchange = () => {
          if (!radio.checked) return;
          if (phone) plan.selected.add(field);
          else plan.selected.delete(field);
          updateCounts();
        };
      }
      add(cell, "span", phone ? "手机" : "电脑");
      add(cell, "span", describe(field, phone ? field.phone : field.computer, phone && field.kind !== "same"));
    }
    if (field.kind === "same") add(line, "div", "两端相同，无需写入", "rx-r-note");
    else if (attention(field)) add(line, "div",
      field.reason + (available ? "，请核对后选择" : "，本项不写入"), "rx-r-note rx-r-alert");
  }

  function renderPage() {
    list.replaceChildren();
    const start = pageIndex * pageSize;
    rows.slice(start, start + pageSize).forEach((row, i) => {
      const line = add(list, "div", "", "rx-r-row");
      add(line, "h3", row.title);
      if (outcome) {
        const state = outcome.get(row);
        add(line, "div", state === "applied" ? "已写入 · " + row.fields
          .filter(f => plan.selected.has(f)).map(f => describe(f, f.phone, true)).join("、") :
          state === "failed" ? "笔记有变化或写入未确认，请重新核对" :
          row.reason && !row.fields.some(canSelect) ? row.reason : "保留电脑记录",
          state === "failed" ? "rx-r-note rx-issue" : "rx-r-note");
      } else if (!row.fields.length) add(line, "div", row.reason, "rx-r-note rx-r-alert");
      else row.fields.forEach(field => renderField(line, row, field, start + i));
    });
    list.scrollTop = 0;
    const pages = Math.ceil(rows.length / pageSize);
    pager.hidden = pages <= 1;
    pager.replaceChildren();
    if (pager.hidden) return;
    for (const dir of [-1, 1]) {
      const turn = add(pager, "button", dir < 0 ? "上一页" : "下一页");
      turn.disabled = pageIndex + dir < 0 || pageIndex + dir >= pages;
      turn.onclick = () => {
        pageIndex += dir;
        renderPage();
        list.tabIndex = -1;
        list.focus({preventScroll:true});
      };
      if (dir < 0) add(pager, "span", (pageIndex + 1) + " / " + pages + " 页");
    }
  }

  async function preview(input) {
    const fresh = await previewChanges(plugin, input);
    plan = fresh;
    rows = [...plan.rows].sort((a,b) => rank(a) - rank(b));
    pageIndex = 0;
    outcome = null;
    heading.textContent = "核对手机改动";
    hint.textContent = !rows.length ? "手机没有传回新的进度或评分。" :
      "共 " + rows.length + " 部。两端都改过、进度退回或清空评分时，默认保留电脑值。" +
      (rows.length > pageSize ? "确认会写入所有页选中的手机值。" : "只写入选中的手机值。") + "每部作品本轮只能写一次。";
    status.textContent = "";
    status.classList.remove("rx-issue");
    renderPage();
    updateCounts();
    show();
  }

  submit.onclick = () => run(status, async () => {
    if (outcome) return preview(failedDraft(plan, outcome));
    status.textContent = "正在逐部核对并写入…";
    const { applied, failed, historyError, outcomes } = await applyPreview(plugin, plan);
    outcome = outcomes;
    rows.sort((a, b) => Number(outcome.get(b) === "failed") - Number(outcome.get(a) === "failed"));
    pageIndex = 0;
    heading.textContent = "已写入 " + applied.length + " 部";
    hint.textContent = historyError ? "未能保存本次写入标记。请先核实记录，继续前导出新清单。" :
      failed.length ? "重新核对时，只会列出这次选中但未确认写入的项目。" :
      "电脑记录已更新。下次记录前，请从电脑导出新清单。";
    counts.textContent = "保留 " + (rows.length - outcomes.size) + " 部" +
      (failed.length ? " · 待核对 " + failed.length + " 部" : "");
    status.textContent = "";
    submit.textContent = "重新核对";
    submit.hidden = !failed.length || !!historyError;
    renderPage();
    show();
  });
  return { preview, reset };
}

module.exports = { createMobileReview };
