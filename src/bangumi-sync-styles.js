"use strict";

// Keep the host's theme palette and the native close control. This container,
// including the account pane, has exactly one vertical scroll owner.
module.exports = String.raw`
.modal.bm11-sync-modal {
  --bm11-bs-pad:24px;
  --bm11-bs-gap:20px;
  --bm11-bs-faint:color-mix(in srgb,var(--bm7-ink-2) 82%,var(--bm7-ink));
  --bm11-bs-link:color-mix(in srgb,var(--bm7-accent) 84%,var(--bm7-ink));
  --bm11-bs-active:color-mix(in srgb,var(--bm7-accent) 8%,var(--bm7-surface));
  --bm11-bs-rail:color-mix(in srgb,var(--bm7-surface-2) 65%,var(--bm7-surface));
  --bm11-bs-columns:minmax(0,1fr) minmax(0,1.24fr) 230px;
  --bm11-bs-separator:solid;
  width:min(1110px,96vw)!important;
  max-width:96vw!important;
  height:min(86vh,820px)!important;
  max-height:92vh!important;
  padding:0!important;
  display:flex!important;
  flex-direction:column!important;
  background:var(--bm7-surface)!important;
  color:var(--bm7-ink)!important;
  border:1px solid var(--bm7-line)!important;
  border-radius:17px!important;
  box-shadow:var(--bm7-shadow-lift)!important;
  overflow:hidden!important;
  container:bmReview / inline-size;
}
.modal.bm11-sync-modal[data-bm7-theme=roxy]{--bm11-bs-separator:dashed}
.modal.bm11-sync-modal[data-bm7-theme=glow]{--bm7-surface:var(--bm7-rx-paper);backdrop-filter:blur(20px)}
.modal.bm11-sync-modal .modal-content {
  flex:1 1 auto!important;min-height:0!important;padding:0!important;margin:0!important;overflow:hidden!important;
}
.modal.bm11-sync-modal .modal-close-button {
  color:var(--bm7-ink-2)!important;top:15px!important;right:12px!important;
  display:flex!important;align-items:center!important;justify-content:center!important;width:32px!important;height:32px!important;
}
.modal.bm11-sync-modal .modal-header:has(.modal-title:empty){display:none!important}
.bm11-sync-shell {
  font: 13px/1.55 var(--font-interface,system-ui,sans-serif);
  font-variant-numeric:tabular-nums;
  min-width:0;min-height:0;height:100%;display:flex;flex-direction:column;
  color:var(--bm7-ink);overflow-wrap:anywhere;
}
.bm11-sync-shell * {min-width:0;box-sizing:border-box}
.bm11-sync-shell svg {flex:0 0 auto}
.bm11-sync-shell strong {font-weight:630}
.bm11-sync-shell button[type=button] {
  display:inline-flex!important;align-items:center!important;justify-content:center!important;gap:5px!important;
  box-shadow:none!important;text-shadow:none!important;background:transparent!important;border:0!important;
  color:var(--bm11-bs-faint)!important;font:inherit!important;letter-spacing:normal!important;font-weight:540!important;
  width:auto!important;height:auto!important;min-height:32px!important;line-height:1.4!important;padding:5px 8px!important;
  cursor:pointer!important;white-space:nowrap!important;border-radius:6px!important;margin:0!important;
}
.bm11-sync-shell button[type=button]:hover:not(:disabled) {background:var(--bm7-accent-soft)!important;color:var(--bm11-bs-link)!important}
.bm11-sync-shell button[type=button]:disabled {cursor:default!important;opacity:.51!important}
.bm11-sync-shell button[type=button]:focus-visible,.bm11-sync-shell input.bm11-bs-switch:focus-visible {
  outline:2px solid var(--bm7-accent)!important;outline-offset:-2px!important}
.bm11-sync-shell button.bm11-bs-primary[type=button] {
  min-height:36px!important;background:var(--bm7-accent)!important;color:var(--bm7-accent-ink)!important;font-weight:640!important;
  padding-inline:16px!important;border-radius:8px!important}
.bm11-sync-shell button.bm11-bs-primary[type=button]:hover:not(:disabled) {
  color:var(--bm7-accent-ink)!important;background:color-mix(in srgb,var(--bm7-accent) 90%,var(--bm7-ink))!important}
.bm11-sync-shell .bm11-bs-actions,.bm11-bs-head,.bm11-bs-tools,.bm11-bs-tabs,.bm11-bs-message,.bm11-bs-note,.bm11-sync-footer,.bm11-bs-title,.bm11-bs-search,.bm11-bs-info,.bm11-bs-meta,.bm11-bs-profile,.bm11-bs-permission,.bm11-bs-promise,.bm11-bs-rule,.bm11-bs-form {
  display:flex;align-items:center
}
.bm11-bs-head {flex:none;gap:17px;padding:14px 58px 12px var(--bm11-bs-pad);min-height:61px}
.bm11-bs-head h2.bm11-bs-title {
  gap:9px;font:700 18px/1.5 var(--font-interface,system-ui,sans-serif);letter-spacing:0;
  padding:0;margin:0;color:var(--bm7-ink);white-space:nowrap;flex:none;border:0
}
.bm11-bs-title svg,.bm11-bs-note svg,.bm11-bs-accent,.bm11-bs-outcome {color:var(--bm11-bs-link)}
.bm11-bs-status {white-space:pre;overflow:hidden;text-overflow:ellipsis;color:var(--bm11-bs-faint)}
.bm11-bs-head button[type=button].bm11-bs-plain {margin-left:auto!important;flex:none!important;color:var(--bm11-bs-link)!important}
.bm11-bs-tools {justify-content:space-between;gap:12px;padding:0 var(--bm11-bs-pad);border-bottom:1px solid var(--bm7-line);flex:none}
.bm11-bs-tabs {gap:20px;align-self:stretch}
.bm11-bs-tabs button[type=button].bm11-bs-tab {
  position:relative!important;min-height:44px!important;padding:6px 0 11px!important;border-radius:0!important;gap:6px!important}
.bm11-bs-tabs .bm11-bs-tab[type=button][aria-pressed=true] {color:var(--bm11-bs-link)!important;font-weight:670!important}
.bm11-bs-tabs .bm11-bs-tab[type=button]:hover:not(:disabled) {background:transparent!important}
.bm11-bs-tab[aria-pressed=true]::after {content:"";position:absolute;bottom:-1px;left:0;right:0;height:2px;background:var(--bm7-accent)}
.bm11-bs-count,.bm11-bs-same,.bm11-bs-meta,.bm11-bs-caution,.bm11-bs-danger,.bm11-bs-faint,.bm11-bs-promise,.bm11-bs-note,.bm11-bs-accent,.bm11-bs-side {font-size:12px}
.bm11-bs-count {opacity:.87;font-weight:520}
.bm11-sync-shell .bm11-bs-actions {gap:6px;flex:none}
.bm11-bs-tools .bm11-bs-actions {padding:0 0 9px}
.bm11-bs-search {width:210px;gap:7px;padding:0 9px;background:var(--bm11-bs-rail);color:var(--bm7-ink-2);border-radius:7px}
.bm11-bs-search:focus-within {outline:1px solid var(--bm7-accent)}
.bm11-sync-shell input[type=search].bm11-sync-search,.bm11-sync-shell input.bm11-sync-token-inp {
  color:var(--bm7-ink)!important;border:0!important;background:transparent!important;font:inherit!important;
  box-shadow:none!important;outline:0!important;height:32px;width:100%;padding:0!important;margin:0
}
.bm11-sync-shell input::placeholder {color:var(--bm7-ink-2);opacity:.91}
.bm11-bs-message {gap:9px;margin:10px var(--bm11-bs-pad);padding:0 0 0 12px;border-left:2px solid var(--bm7-gold);color:var(--bm11-bs-faint);min-height:24px}
.bm11-bs-message button[type=button].bm11-bs-link {margin-left:auto!important;flex:none!important}
.bm11-bs-danger {color:color-mix(in srgb,var(--bm7-live) 68%,var(--bm7-ink))}
.bm11-bs-caution {color:color-mix(in srgb,var(--bm7-gold) 54%,var(--bm7-ink))}
.bm11-sync-body {min-height:0;flex:1;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;scroll-padding-top:40px}
.bm11-bs-columns,.bm11-sync-row {display:grid;grid-template-columns:var(--bm11-bs-columns);align-items:center;gap:var(--bm11-bs-gap);padding:12px var(--bm11-bs-pad)}
.bm11-bs-columns {
  position:sticky;top:0;z-index:1;background:var(--bm11-bs-rail);color:var(--bm11-bs-faint);
  padding-block:7px;font-size:12px;font-weight:580;
  grid-template-columns:minmax(0,1fr) minmax(0,.62fr) minmax(0,.62fr) 230px;
}
.bm11-bs-columns span:nth-child(3) {padding-left:10px}
.bm11-bs-columns span:last-child {text-align:center}
.bm11-sync-row {border-bottom:1px var(--bm11-bs-separator) var(--bm7-line);min-height:81px}
.bm11-sync-row[data-decision=keep]:hover {background:color-mix(in srgb,var(--bm7-surface-2) 34%,transparent)}
.bm11-sync-row:not([data-decision=keep]) {background:var(--bm11-bs-active);box-shadow:inset 3px 0 var(--bm7-accent)}
.bm11-bs-info {gap:13px}
.bm11-bs-work {display:block;line-height:1.5;font-size:14px}
.bm11-bs-meta {gap:1px 9px;flex-wrap:wrap;color:var(--bm11-bs-faint);margin-top:3px}
.bm11-bs-cover {display:grid;place-items:center;flex:none;position:relative;width:39px;height:54px;border-radius:3px 5px 5px 3px;color:var(--bm11-bs-link);background:var(--bm7-accent-soft);overflow:hidden}
.bm11-bs-cover img {position:absolute;width:100%;height:100%;inset:0;object-fit:cover}
.bm11-sync-shell button[type=button].bm11-bs-link {font-size:12px!important;color:var(--bm11-bs-link)!important;min-height:22px!important;padding:0!important;text-decoration:underline!important;text-underline-offset:3px!important}
.bm11-bs-values {display:grid;grid-template-columns:1fr 1fr;gap:3px 0;line-height:1.6}
.bm11-bs-field {display:grid;grid-template-columns:1fr 44px 1fr;align-items:center}
.bm11-bs-values > *:not(.bm11-bs-side) {grid-column:1/-1}
.bm11-bs-side {display:none}
.bm11-bs-same,.bm11-bs-side,.bm11-bs-note,.bm11-bs-faint,.bm11-bs-promise {color:var(--bm11-bs-faint)}
.bm11-bs-new {display:flex;align-items:baseline;gap:1px 6px;flex-wrap:wrap}
.bm11-bs-new>*,.bm11-bs-note>*,.bm11-bs-meta>*,.bm11-bs-field>span>span {max-width:100%;overflow-wrap:anywhere}
.bm11-bs-new strong,.bm11-bs-note strong {white-space:normal}
.bm11-bs-new s {font-size:12px;color:var(--bm7-ink-2)}
.bm11-bs-new strong,.bm11-bs-arrow {color:var(--bm11-bs-link)}
.bm11-bs-arrow {font:18px/1 system-ui,sans-serif;text-align:center}
.bm11-bs-dash {height:0;margin:0 9px;border-top:1px dashed var(--bm7-line)}
.bm11-sync-tri {display:grid;grid-template-columns:1fr .8fr 1fr;padding:3px;gap:2px;border-radius:9px;background:var(--bm7-seg-bg)}
.bm11-sync-tri button[type=button].bm11-tri-btn {gap:2px!important;padding-inline:3px!important;min-height:30px!important;font-size:13px!important}
.bm11-sync-tri .bm11-tri-btn[type=button][aria-pressed=true] {
  color:var(--bm7-seg-active-ink)!important;background:var(--bm7-seg-active-bg)!important;box-shadow:var(--bm7-seg-active-shadow)!important
}
.bm11-sync-tri .bm11-tri-btn[type=button][aria-pressed=true]:not([data-tri-val=keep]) {background:var(--bm7-accent)!important;color:var(--bm7-accent-ink)!important}
.bm11-bs-outcome {text-align:center}
.bm11-sync-footer {flex:none;border-top:1px solid var(--bm7-line);padding:13px var(--bm11-bs-pad);gap:10px;justify-content:space-between;background:var(--bm11-bs-rail)}
.bm11-bs-note {flex-wrap:wrap;gap:2px 10px}
.bm11-bs-note strong {font-size:13px}
.bm11-bs-state {display:grid;justify-items:center;gap:10px;text-align:center;padding:56px 24px;color:var(--bm11-bs-faint)}
.bm11-bs-state strong {font-size:17px;color:var(--bm7-ink)}
.bm11-bs-skeleton {height:40px;margin:0 var(--bm11-bs-pad) 20px;opacity:.5;background:linear-gradient(90deg,var(--bm7-surface-2) 0 27%,transparent 27% 30%,var(--bm7-surface-2) 30% 69%,transparent 69% 75%,var(--bm7-surface-2) 75%)}
.bm11-bs-account {display:grid;grid-template-columns:2fr 1fr;border-top:1px solid var(--bm7-line);min-height:100%}
.bm11-bs-guide,.bm11-bs-rules {padding:22px 28px}
.bm11-bs-profile,.bm11-bs-step {gap:15px}
.bm11-bs-profile {padding-bottom:18px;border-bottom:1px solid var(--bm7-line)}
.bm11-bs-initial,.bm11-bs-index {display:grid;place-items:center;border-radius:50%;color:var(--bm11-bs-link);flex:none;font-weight:700}
.bm11-bs-initial {width:44px;height:44px;font-size:18px;background:var(--bm7-accent-soft)}
.bm11-bs-index {width:25px;height:25px;border:1px solid var(--bm11-bs-link)}
.bm11-bs-step {display:flex;align-items:flex-start;margin-top:23px}
.bm11-bs-step>div {flex:1}
.bm11-bs-step strong,.bm11-bs-profile strong,.bm11-bs-rule strong {font-size:14px}
.bm11-bs-faint {display:block;margin:4px 0}
.bm11-bs-step .bm11-bs-actions,.bm11-bs-form {flex-wrap:wrap;margin-top:12px;gap:8px}
.bm11-sync-shell button[type=button].bm11-bs-outlined {border:1px solid var(--bm7-line)!important;border-radius:7px!important;padding-inline:10px!important}
.bm11-bs-permission {gap:9px;padding:6px 0;border-bottom:1px dotted var(--bm7-line);flex-wrap:wrap}
.bm11-bs-permission svg {color:var(--bm11-bs-link)}
.bm11-bs-scope {font:12px/1.5 monospace;margin-left:10px;color:var(--bm11-bs-faint)}
.bm11-sync-shell input.bm11-sync-token-inp {flex:1 0 min(100%,175px);padding:0 10px!important;height:36px;border:1px solid var(--bm7-line)!important;border-radius:7px}
.bm11-sync-shell input.bm11-sync-token-inp:focus {border-color:var(--bm7-accent)!important}
.bm11-bs-rules {border-left:1px solid var(--bm7-line);background:color-mix(in srgb,var(--bm7-surface-2) 34%,transparent)}
.bm11-bs-rules h3 {font-size:16px;color:var(--bm7-ink);margin:0}
.bm11-bs-rule {gap:15px;align-items:flex-start;justify-content:space-between;padding:18px 0;border-bottom:1px solid var(--bm7-line);cursor:pointer}
.bm11-bs-rule input.bm11-bs-switch[type=checkbox] {
  appearance:none!important;flex:none;position:relative;width:37px!important;height:21px!important;
  background:color-mix(in srgb,var(--bm7-ink) 22%,transparent)!important;
  border:none!important;border-radius:12px!important;cursor:pointer;margin:1px 0 0
}
.bm11-bs-rule input.bm11-bs-switch[type=checkbox]::before {content:"";position:absolute;left:3px;top:3px;width:15px;height:15px;border-radius:50%;background:var(--bm7-surface)}
.bm11-bs-rule input.bm11-bs-switch[type=checkbox]::after {display:none!important}
.bm11-bs-rule input.bm11-bs-switch[type=checkbox]:checked {background:var(--bm7-accent)!important}
.bm11-bs-rule input.bm11-bs-switch[type=checkbox]:checked::before {left:19px;background:var(--bm7-accent-ink)}
.bm11-bs-promise {gap:7px;align-items:flex-start;margin-top:15px}
.bm11-bs-promise svg {color:var(--bm11-bs-link);margin-top:2px}
@container bmReview (max-width:950px) {
  .bm11-sync-shell {--bm11-bs-pad:16px;--bm11-bs-gap:13px}
  .bm11-bs-tabs {gap:12px}
  .bm11-bs-search {width:170px}
  .bm11-bs-cover {display:none}
}
@container bmReview (max-width:840px) {
  .bm11-bs-tools {flex-direction:column;align-items:stretch;gap:0}
  .bm11-bs-tools .bm11-bs-actions {order:-1;padding:0}
  .bm11-bs-search {flex:1}
  .bm11-bs-columns {display:none}
  .bm11-sync-row {grid-template-columns:1fr 1fr;align-items:start}
  .bm11-bs-cover {display:grid;width:36px;height:49px}
  .bm11-bs-info {grid-column:1/-1}
  .bm11-bs-side {display:block}
  .bm11-bs-side:nth-child(2){padding-left:22px}
  .bm11-bs-account {grid-template-columns:1fr}
  .bm11-bs-rules {border-left:none;border-top:1px solid var(--bm7-line)}
  .bm11-bs-guide,.bm11-bs-rules {padding:18px var(--bm11-bs-pad)}
  .bm11-bs-status {display:none}
}
@container bmReview (max-width:580px) {
  .bm11-sync-shell {--bm11-bs-pad:13px;--bm11-bs-gap:8px}
  .bm11-bs-head {gap:4px;padding-right:45px;padding-block:10px}
  .bm11-bs-head h2.bm11-bs-title {font-size:16px;gap:6px}
  .bm11-bs-head button[type=button].bm11-bs-plain {padding-inline:3px!important}
  .bm11-bs-tabs {justify-content:space-between;gap:3px}
  .bm11-bs-tabs .bm11-bs-tab[type=button] {font-size:12px!important;gap:3px!important;min-height:40px!important;padding:8px 0!important;white-space:normal!important;flex-wrap:wrap!important}
  .bm11-bs-tools .bm11-bs-actions {gap:1px}
  .bm11-bs-tools .bm11-bs-actions button[type=button] {font-size:12px!important;padding-inline:4px!important}
  .bm11-sync-row {grid-template-columns:1fr}
  .bm11-sync-footer {flex-direction:column;align-items:stretch;padding-block:9px;gap:6px}
  .bm11-sync-footer .bm11-bs-actions>button {flex:1!important}
  .bm11-bs-info {gap:9px}
  .bm11-bs-work {font-size:13px}
  .bm11-bs-scope {margin-left:0}
  .bm11-bs-step {gap:9px}
  .bm11-bs-permission {gap:5px}
  .bm11-bs-form button[type=button].bm11-bs-primary {flex:auto!important}
  .bm11-bs-note {gap:1px 5px}
  .bm11-bs-field {grid-template-columns:1fr 30px 1fr}
  .bm11-bs-side:nth-child(2){padding-left:15px}
}
@container bmReview (max-width:330px) {
  .bm11-bs-tabs {display:grid;grid-template-columns:repeat(2,1fr)}
  .bm11-bs-tabs .bm11-bs-tab[type=button] {min-height:32px!important;padding-block:5px!important}
  .bm11-bs-head svg,.bm11-bs-note svg {display:none}
  .bm11-bs-head h2.bm11-bs-title {font-size:14px}
  .bm11-bs-step .bm11-bs-index {display:none}
}
@media (max-height:480px) {
  .modal.bm11-sync-modal {height:97vh!important;max-height:97vh!important}
  .bm11-sync-footer {padding-block:6px}
  .bm11-sync-shell .bm11-bs-head {min-height:46px;padding-block:6px}
}
`;
