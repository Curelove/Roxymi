"use strict";

const DESKTOP_STYLE_ID = "bm-desktop-host-style";

const DESKTOP_HOST_CSS = `
[hidden] { display: none !important; }

:root, body.theme-light {
  color-scheme: light;
  --background-primary: #fbfaf7;
  --background-primary-alt: #f3f0ea;
  --background-secondary: #f2efe9;
  --background-secondary-alt: #e7e2d8;
  --background-modifier-border: rgba(32, 28, 24, 0.14);
  --background-modifier-border-hover: rgba(32, 28, 24, 0.28);
  --background-modifier-border-focus: #6e56cf;
  --background-modifier-form-field: #ffffff;
  --background-modifier-hover: rgba(32, 28, 24, 0.06);
  --text-normal: #1e1d1b;
  --text-muted: #5f5b55;
  --text-faint: #847e75;
  --text-accent: #5b45b8;
  --text-error: #c93b3b;
  --text-on-accent: #ffffff;
  --interactive-accent: #6e56cf;
  --interactive-accent-hover: #5b45b8;
  --icon-color: #5f5b55;
  --icon-color-hover: #1e1d1b;
  --color-accent-2: #8c6be6;
  --color-blue: #2e77d0;
  --color-green: #455f72;
  --color-orange: #c97324;
  --color-red: #c93b3b;
  --color-yellow: #b6841c;
  --font-interface: "Microsoft YaHei UI", "PingFang SC", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  --font-text: "Microsoft YaHei UI", "PingFang SC", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  --font-text-theme: "Microsoft YaHei UI", "PingFang SC", sans-serif;
  --font-monospace: "Cascadia Mono", "Consolas", "SFMono-Regular", monospace;
  --layer-modal: 50;
  --ribbon-background: #ece8e0;
  --safe-area-inset-top: 0px;
  --safe-area-inset-bottom: 0px;
}

body.theme-dark {
  color-scheme: dark;
  --background-primary: #1a191b;
  --background-primary-alt: #212024;
  --background-secondary: #222125;
  --background-secondary-alt: #2b292f;
  --background-modifier-border: rgba(255, 255, 255, 0.12);
  --background-modifier-border-hover: rgba(255, 255, 255, 0.24);
  --background-modifier-border-focus: #9a86f2;
  --background-modifier-form-field: #151417;
  --background-modifier-hover: rgba(255, 255, 255, 0.08);
  --text-normal: #ebe9ef;
  --text-muted: #aba6b3;
  --text-faint: #7c7785;
  --text-accent: #b3a4ff;
  --text-error: #ff6b6f;
  --text-on-accent: #ffffff;
  --interactive-accent: #7f6bf0;
  --interactive-accent-hover: #9180f5;
  --icon-color: #aba6b3;
  --icon-color-hover: #ebe9ef;
  --color-accent-2: #a594f9;
  --color-blue: #5aa3ff;
  --color-green: #acbccd;
  --color-orange: #e39449;
  --color-red: #ff6b6f;
  --color-yellow: #e3b34f;
  --ribbon-background: #171618;
}

* { box-sizing: border-box; }
html, body {
  margin: 0;
  padding: 0;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: var(--background-primary);
  color: var(--text-normal);
  font-family: var(--font-interface);
  font-size: 14px;
  line-height: 1.5;
}

#bm-desktop-root {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--bm7-bg, var(--background-primary));
  color: var(--bm7-ink, var(--text-normal));
}

/* ==================== Integrated Frameless Window Titlebar ==================== */
.bm-desktop-titlebar {
  height: 38px;
  flex: 0 0 38px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 0 0 0 14px;
  background: color-mix(in srgb, var(--bm7-bg, var(--background-primary)) 84%, var(--bm7-surface, var(--background-secondary)));
  border-bottom: 1px solid color-mix(in srgb, var(--bm7-line, var(--background-modifier-border)) 68%, transparent);
  color: var(--bm7-ink, var(--text-normal));
  user-select: none;
  -webkit-app-region: drag;
  position: relative;
  z-index: 30;
  transition: background-color 0.2s ease, border-color 0.2s ease, color 0.2s ease;
}

.bm-desktop-shell.is-onboarding .bm-desktop-titlebar {
  background: color-mix(in srgb, var(--background-primary) 88%, var(--background-secondary));
}

.bm-desktop-topbar-left,
.bm-desktop-topbar-right {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.bm-desktop-topbar-left {
  flex: 1 1 auto;
}

.bm-desktop-topbar-right {
  flex: 0 0 auto;
  height: 100%;
}

.bm-desktop-titlebar button,
.bm-desktop-titlebar a,
.bm-desktop-titlebar input,
.bm-desktop-titlebar [role="button"],
.bm-win-controls {
  -webkit-app-region: no-drag;
}

.bm-titlebar-brand {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  flex: 0 0 auto;
}

.bm-titlebar-seal {
  width: 24px;
  height: 24px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: transparent;
  color: var(--bm7-accent, var(--interactive-accent));
  flex-shrink: 0;
  overflow: visible;
}

.bm-titlebar-seal-img {
  width: 24px;
  height: 24px;
  display: block;
  object-fit: contain;
  pointer-events: none;
}

.bm-desktop-brand {
  font-weight: 700;
  font-size: 13px;
  letter-spacing: 0.01em;
  color: var(--bm7-ink, var(--text-normal));
  white-space: nowrap;
}

.bm-titlebar-sep {
  width: 1px;
  height: 14px;
  background: color-mix(in srgb, var(--bm7-line, var(--background-modifier-border)) 88%, transparent);
  flex-shrink: 0;
}

.bm-titlebar-vault-btn {
  appearance: none;
  height: 26px;
  max-width: 260px;
  padding: 0 9px;
  border-radius: 7px;
  border: 1px solid transparent;
  background: color-mix(in srgb, var(--bm7-ink, var(--text-normal)) 5%, transparent);
  color: var(--bm7-ink, var(--text-normal));
  font-size: 12px;
  font-weight: 600;
  font-family: inherit;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  transition: background-color 0.14s ease, border-color 0.14s ease;
}

.bm-titlebar-vault-btn:hover {
  background: var(--bm7-surface-3, var(--background-modifier-hover));
  border-color: var(--bm7-line, var(--background-modifier-border));
}

.bm-titlebar-vault-btn.is-sample {
  color: var(--bm7-accent, var(--interactive-accent));
  background: color-mix(in srgb, var(--bm7-accent, var(--interactive-accent)) 10%, transparent);
}

.bm-titlebar-vault-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
}

.bm-titlebar-vault-chevron {
  opacity: 0.68;
  flex-shrink: 0;
  display: inline-flex;
}

.bm-desktop-coexist-chip {
  font-size: 11.5px;
  height: 23px;
  padding: 0 8px;
  border-radius: 5px;
  border: 1px solid color-mix(in srgb, var(--bm7-line, var(--background-modifier-border)) 92%, transparent);
  background: color-mix(in srgb, var(--bm7-surface, var(--background-primary)) 76%, transparent);
  color: var(--bm7-ink-2, var(--text-muted));
  white-space: nowrap;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex-shrink: 0;
}

.bm-coexist-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: currentColor;
  opacity: 0.72;
  flex-shrink: 0;
}

.bm-desktop-coexist-chip.is-active {
  color: var(--bm7-ink, var(--text-normal));
  border-color: color-mix(in srgb, var(--bm7-accent, var(--interactive-accent)) 28%, var(--bm7-line, var(--background-modifier-border)));
  background: color-mix(in srgb, var(--bm7-surface, var(--background-primary)) 86%, var(--bm7-surface-2, var(--background-secondary)));
}

.bm-desktop-coexist-chip.is-active .bm-coexist-dot {
  background: var(--bm7-accent, var(--interactive-accent));
  opacity: 0.85;
}

.bm-desktop-coexist-chip.is-merged {
  color: var(--bm7-ink, var(--text-normal));
  border-color: color-mix(in srgb, var(--bm7-gold, #c98a3b) 42%, var(--bm7-line, var(--background-modifier-border)));
  background: color-mix(in srgb, var(--bm7-surface, var(--background-primary)) 88%, var(--bm7-surface-2, var(--background-secondary)));
}

.bm-titlebar-tools {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding-right: 4px;
}

.bm-desktop-shell-btn {
  appearance: none;
  height: 26px;
  padding: 0 9px;
  border-radius: 7px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--bm7-ink-2, var(--text-muted));
  font-size: 12px;
  font-weight: 600;
  font-family: inherit;
  cursor: pointer;
  white-space: nowrap;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  transition: background-color 0.14s ease, color 0.14s ease, border-color 0.14s ease;
}

.bm-desktop-shell-btn:hover {
  background: var(--bm7-surface-3, var(--background-modifier-hover));
  color: var(--bm7-ink, var(--text-normal));
  border-color: color-mix(in srgb, var(--bm7-line, var(--background-modifier-border)) 75%, transparent);
}

.bm-desktop-shell-btn.is-accent {
  color: var(--bm7-accent, var(--interactive-accent));
  background: color-mix(in srgb, var(--bm7-accent, var(--interactive-accent)) 10%, transparent);
}

.bm-desktop-shell-btn.is-accent:hover {
  background: color-mix(in srgb, var(--bm7-accent, var(--interactive-accent)) 18%, transparent);
}

.bm-desktop-shell-btn svg,
.bm-titlebar-vault-btn svg {
  flex-shrink: 0;
}

.bm-win-controls {
  display: inline-flex;
  align-items: stretch;
  height: 38px;
  margin-left: 2px;
  flex-shrink: 0;
}

.bm-win-btn {
  appearance: none;
  width: 42px;
  height: 38px;
  border: none;
  background: transparent;
  color: var(--bm7-ink-2, var(--text-muted));
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  padding: 0;
  transition: background-color 0.12s ease, color 0.12s ease;
}

.bm-win-btn:hover {
  background: color-mix(in srgb, var(--bm7-ink, var(--text-normal)) 10%, transparent);
  color: var(--bm7-ink, var(--text-normal));
}

.bm-win-btn.is-close:hover {
  background: #d94343;
  color: #ffffff;
}

@media (max-width: 510px) {
  .bm-titlebar-vault-label,.bm-titlebar-vault-chevron { display:none; }
  .bm-desktop-topbar-left,.bm-desktop-topbar-right { gap:3px; }
  .bm-titlebar-vault-btn { padding-inline:4px; }
  .bm-desktop-titlebar { padding-left:6px; gap:3px; }
  .bm-desktop-titlebar .bm-win-btn { width:29px; }
  .bm-desktop-shell-btn { padding-inline:4px; }
  .bm-titlebar-tools { gap:1px; padding:0; }
}
@media (max-width: 780px) {
  .bm-desktop-brand { display: none; }
  .bm-titlebar-sep { display: none; }
  .bm-titlebar-vault-btn { max-width: 150px; }
  .bm-desktop-coexist-chip { display: none; }
  .bm-shell-btn-hide-sm { display: none; }
  .bm-win-btn { width: 36px; }
}

/* ==================== Stage Host & 3D Full-Bleed Adaptation ==================== */
.bm-desktop-stage-host {
  flex: 1 1 auto;
  min-height: 0;
  position: relative;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--bm7-bg, var(--background-primary));
}

.bm-desktop-stage-host > .workspace-leaf-content {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.bm-desktop-stage-host > .workspace-leaf-content > .view-header {
  display: none;
}

.bm-desktop-stage-host > .workspace-leaf-content > .view-content {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  padding: 6px 12px 12px;
}

/* ==================== Archival Welcome Foyer (Onboarding) ==================== */
.bm-foyer-wrap {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: clamp(22px, 3.6vw, 44px) clamp(18px, 3.6vw, 40px);
  background:
    radial-gradient(62% 70% at 14% 12%, color-mix(in srgb, var(--interactive-accent) 11%, transparent) 0%, transparent 70%),
    radial-gradient(54% 62% at 88% 84%, color-mix(in srgb, #c98f4b 13%, transparent) 0%, transparent 72%),
    linear-gradient(155deg, var(--background-primary) 0%, var(--background-secondary) 100%);
}

.bm-foyer-wrap.is-drag-over::after {
  content: "松开即可打开该档案文件夹";
  position: fixed;
  inset: 52px 24px 24px;
  border: 2px dashed var(--interactive-accent);
  border-radius: 18px;
  background: color-mix(in srgb, var(--background-primary) 88%, var(--interactive-accent) 12%);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 18px;
  font-weight: 700;
  color: var(--interactive-accent);
  z-index: 40;
  pointer-events: none;
}

.bm-foyer-corner-marks {
  position: absolute;
  inset: 18px;
  pointer-events: none;
  opacity: 0.42;
}

.bm-foyer-corner-marks::before,
.bm-foyer-corner-marks::after {
  content: "";
  position: absolute;
  width: 24px;
  height: 24px;
  border-color: color-mix(in srgb, var(--text-faint) 62%, transparent);
  border-style: solid;
}

.bm-foyer-corner-marks::before {
  top: 0;
  left: 0;
  border-width: 1.5px 0 0 1.5px;
}

.bm-foyer-corner-marks::after {
  right: 0;
  bottom: 0;
  border-width: 0 1.5px 1.5px 0;
}

.bm-foyer-stage {
  position: relative;
  z-index: 1;
  width: min(1080px, 100%);
  margin: auto 0;
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.bm-foyer-return-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding: 10px 14px;
  border-radius: 12px;
  background: color-mix(in srgb, var(--background-primary) 86%, transparent);
  border: 1px solid var(--background-modifier-border);
}

.bm-foyer-return-info {
  font-size: 13px;
  color: var(--text-muted);
}

.bm-foyer-return-info strong {
  color: var(--text-normal);
}

.bm-foyer-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.04fr) minmax(320px, 0.96fr);
  gap: clamp(24px, 3.6vw, 44px);
  align-items: center;
}

@media (max-width: 880px) {
  .bm-foyer-wrap {
    align-items: flex-start;
  }
  .bm-foyer-grid {
    grid-template-columns: 1fr;
    gap: 24px;
  }
}

.bm-foyer-hero {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}

.bm-foyer-kicker {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  align-self: flex-start;
  padding: 5px 11px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--interactive-accent) 10%, var(--background-primary));
  border: 1px solid color-mix(in srgb, var(--interactive-accent) 26%, var(--background-modifier-border));
  color: var(--text-accent);
  font-size: 12px;
  font-weight: 700;
}

.bm-foyer-title {
  margin: 0;
  font-size: clamp(25px, 3vw, 34px);
  font-weight: 800;
  line-height: 1.24;
  letter-spacing: -0.015em;
  color: var(--text-normal);
}

.bm-foyer-subtitle {
  margin: 0;
  font-size: 14px;
  line-height: 1.72;
  color: var(--text-muted);
  max-width: 48ch;
}

/* Fanned Archival Cel-Folios */
.bm-foyer-folios-stage {
  position: relative;
  margin-top: 4px;
  padding: 20px 20px 14px;
  border-radius: 16px;
  border: 1px solid color-mix(in srgb, var(--background-modifier-border) 88%, transparent);
  background: linear-gradient(165deg, color-mix(in srgb, var(--background-primary) 78%, var(--background-secondary)), color-mix(in srgb, var(--background-secondary) 86%, var(--background-primary)));
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.35), 0 8px 24px -18px rgba(0, 0, 0, 0.2);
  cursor: pointer;
  overflow: hidden;
  transition: border-color 0.2s ease, transform 0.2s ease, box-shadow 0.2s ease;
}

.bm-foyer-folios-stage:hover {
  border-color: color-mix(in srgb, var(--interactive-accent) 46%, var(--background-modifier-border));
  transform: translateY(-2px);
  box-shadow: 0 14px 32px -18px rgba(24, 20, 16, 0.28);
}

.bm-foyer-pegbar {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 28px;
  margin-bottom: 14px;
  opacity: 0.65;
}

.bm-foyer-peg-hole {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  border: 1px solid var(--text-faint);
}

.bm-foyer-peg-slot {
  width: 24px;
  height: 6px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--interactive-accent) 55%, var(--text-faint));
  background: color-mix(in srgb, var(--interactive-accent) 12%, transparent);
}

.bm-foyer-folios-fan {
  display: flex;
  align-items: flex-end;
  justify-content: center;
  height: 196px;
  padding: 6px 10px 4px;
}

.bm-foyer-folio-card {
  width: 130px;
  height: 178px;
  padding: 5px;
  border-radius: 9px;
  background: var(--background-primary);
  border: 1px solid var(--background-modifier-border);
  box-shadow: 0 10px 24px -10px rgba(0, 0, 0, 0.28);
  position: relative;
  flex-shrink: 0;
  transition: transform 0.28s cubic-bezier(0.22, 1, 0.36, 1);
}

.bm-foyer-folio-card img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  border-radius: 5px;
  display: block;
}

.bm-foyer-folio-card.is-left {
  transform: translateX(8px) translateY(8px) rotate(-7.5deg);
  z-index: 1;
}

.bm-foyer-folio-card.is-center {
  transform: translateY(-4px);
  z-index: 3;
}

.bm-foyer-folio-card.is-right {
  transform: translateX(-8px) translateY(10px) rotate(7.5deg);
  z-index: 2;
}

.bm-foyer-folios-stage:hover .bm-foyer-folio-card.is-left {
  transform: translateX(-2px) translateY(4px) rotate(-10.5deg);
}

.bm-foyer-folios-stage:hover .bm-foyer-folio-card.is-center {
  transform: translateY(-9px) scale(1.03);
}

.bm-foyer-folios-stage:hover .bm-foyer-folio-card.is-right {
  transform: translateX(2px) translateY(6px) rotate(10.5deg);
}

.bm-foyer-folios-stage.is-busy {
  opacity: 0.65;
  pointer-events: none;
}

.bm-foyer-folios-caption {
  margin-top: 12px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12px;
  color: var(--text-muted);
  flex-wrap: wrap;
}

.bm-foyer-folios-cap-text {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
}

.bm-foyer-folios-tag {
  font-size: 11px;
  font-weight: 700;
  padding: 1px 7px;
  border-radius: 999px;
  background: color-mix(in srgb, #c98f4b 16%, transparent);
  color: #a36a28;
  border: 1px solid color-mix(in srgb, #c98f4b 34%, transparent);
  white-space: nowrap;
}

body.theme-dark .bm-foyer-folios-tag {
  color: #e5ad63;
}

.bm-foyer-folios-cta {
  color: var(--text-accent);
  font-weight: 700;
  white-space: nowrap;
}

.bm-foyer-traits {
  display: flex;
  flex-wrap: wrap;
  gap: 10px 18px;
  padding-top: 2px;
}

.bm-foyer-trait {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
  color: var(--text-muted);
}

.bm-foyer-trait svg {
  color: var(--text-accent);
  flex-shrink: 0;
}

/* Right Action Column */
.bm-foyer-actions-col {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
}

.bm-foyer-recent-panel {
  padding: 13px 14px;
  border-radius: 13px;
  border: 1px solid var(--background-modifier-border);
  background: color-mix(in srgb, var(--background-primary) 82%, var(--background-secondary));
  display: flex;
  flex-direction: column;
  gap: 9px;
}

.bm-foyer-section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12px;
  font-weight: 700;
  color: var(--text-muted);
}

.bm-foyer-recent-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.bm-foyer-recent-row {
  display: flex;
  align-items: center;
  gap: 8px;
  border-radius: 9px;
  border: 1px solid var(--background-modifier-border);
  background: var(--background-primary);
  padding: 4px 6px 4px 4px;
  transition: border-color 0.14s ease, background-color 0.14s ease;
}

.bm-foyer-recent-row:hover {
  border-color: color-mix(in srgb, var(--interactive-accent) 55%, var(--background-modifier-border));
  background: var(--background-primary-alt);
}

.bm-foyer-recent-open {
  appearance: none;
  flex: 1 1 auto;
  min-width: 0;
  border: none;
  background: transparent;
  color: var(--text-normal);
  text-align: left;
  padding: 5px 6px;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 9px;
  font-family: inherit;
}

.bm-foyer-recent-open:disabled {
  opacity: 0.55;
  cursor: wait;
}

.bm-foyer-recent-ico {
  width: 28px;
  height: 28px;
  border-radius: 7px;
  background: color-mix(in srgb, var(--interactive-accent) 11%, transparent);
  color: var(--text-accent);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.bm-foyer-recent-meta {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.bm-foyer-recent-name-line {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.bm-foyer-recent-name {
  font-size: 13px;
  font-weight: 700;
  color: var(--text-normal);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.bm-foyer-recent-obs-tag {
  font-size: 11px;
  font-weight: 600;
  padding: 1px 7px;
  border-radius: 5px;
  border: 1px solid color-mix(in srgb, var(--bm7-line, var(--background-modifier-border)) 95%, transparent);
  background: color-mix(in srgb, var(--bm7-surface, var(--background-primary)) 82%, var(--bm7-surface-2, var(--background-secondary)));
  color: var(--bm7-ink-2, var(--text-muted));
  flex-shrink: 0;
}

.bm-foyer-recent-path {
  font-size: 12px;
  color: var(--text-faint);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.bm-foyer-recent-remove {
  appearance: none;
  width: 26px;
  height: 26px;
  border-radius: 6px;
  border: none;
  background: transparent;
  color: var(--text-faint);
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.bm-foyer-recent-remove:hover {
  background: var(--background-modifier-hover);
  color: var(--text-normal);
}

/* ==================== 1-of-2 Mutually Exclusive Fork Doors ==================== */
.bm-foyer-fork-section {
  display: flex;
  flex-direction: column;
  gap: 11px;
  padding: 16px;
  border-radius: 16px;
  border: 1px solid var(--background-modifier-border);
  background: color-mix(in srgb, var(--background-primary) 78%, var(--background-secondary));
}

.bm-foyer-fork-head {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.bm-foyer-fork-head-left {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.bm-foyer-fork-label {
  font-size: 14px;
  font-weight: 800;
  color: var(--text-normal);
}

.bm-foyer-fork-pill {
  font-size: 11px;
  font-weight: 700;
  padding: 1px 8px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--interactive-accent) 12%, transparent);
  border: 1px solid color-mix(in srgb, var(--interactive-accent) 32%, transparent);
  color: var(--text-accent);
}

.bm-foyer-fork-sub {
  font-size: 12px;
  color: var(--text-faint);
}

.bm-foyer-fork-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  gap: 10px;
  align-items: stretch;
}

.bm-foyer-fork-or {
  display: flex;
  align-items: center;
  justify-content: center;
  position: relative;
  padding: 0 2px;
}

.bm-foyer-fork-or::before {
  content: "";
  position: absolute;
  top: 12px;
  bottom: 12px;
  left: 50%;
  width: 1px;
  background: var(--background-modifier-border);
}

.bm-foyer-fork-or-badge {
  position: relative;
  z-index: 1;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 11.5px;
  font-weight: 800;
  color: var(--text-muted);
  background: var(--background-primary);
  border: 1px solid var(--background-modifier-border);
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.08);
}

.bm-foyer-door-card {
  appearance: none;
  width: 100%;
  min-width: 0;
  text-align: left;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 16px 15px 14px;
  border-radius: 13px;
  border: 1.5px solid var(--background-modifier-border);
  background: var(--background-primary);
  color: var(--text-normal);
  font-family: inherit;
  cursor: pointer;
  transition: border-color 0.16s ease, background-color 0.16s ease, transform 0.18s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.18s ease;
}

.bm-foyer-door-card.is-existing {
  background: linear-gradient(
    160deg,
    color-mix(in srgb, var(--interactive-accent) 7%, var(--background-primary)) 0%,
    var(--background-primary) 72%
  );
}

.bm-foyer-door-card.is-create {
  background: linear-gradient(
    160deg,
    color-mix(in srgb, #c98f4b 8%, var(--background-primary)) 0%,
    var(--background-primary) 72%
  );
}

.bm-foyer-door-card:hover:not(:disabled) {
  transform: translateY(-2px);
  box-shadow: 0 12px 26px -16px rgba(0, 0, 0, 0.34);
}

.bm-foyer-door-card.is-existing:hover:not(:disabled) {
  border-color: var(--interactive-accent);
  background: color-mix(in srgb, var(--interactive-accent) 10%, var(--background-primary));
}

.bm-foyer-door-card.is-create:hover:not(:disabled) {
  border-color: #c28741;
  background: color-mix(in srgb, #c98f4b 11%, var(--background-primary));
}

.bm-foyer-door-card:disabled {
  opacity: 0.6;
  cursor: wait;
}

.bm-foyer-door-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.bm-foyer-door-ico {
  width: 36px;
  height: 36px;
  border-radius: 10px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.bm-foyer-door-card.is-existing .bm-foyer-door-ico {
  background: var(--interactive-accent);
  color: var(--text-on-accent);
}

.bm-foyer-door-card.is-create .bm-foyer-door-ico {
  background: color-mix(in srgb, #c98f4b 18%, var(--background-secondary));
  color: #a36a28;
}

body.theme-dark .bm-foyer-door-card.is-create .bm-foyer-door-ico {
  color: #e6ae65;
}

.bm-foyer-door-badge {
  font-size: 11px;
  font-weight: 700;
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid var(--background-modifier-border);
  background: color-mix(in srgb, var(--background-secondary) 80%, transparent);
  color: var(--text-muted);
  white-space: nowrap;
}

.bm-foyer-door-title {
  font-size: 15px;
  font-weight: 800;
  color: var(--text-normal);
  line-height: 1.3;
}

.bm-foyer-door-desc {
  font-size: 12.5px;
  line-height: 1.56;
  color: var(--text-muted);
  flex: 1 1 auto;
}

.bm-foyer-door-foot {
  margin-top: 2px;
  padding-top: 9px;
  border-top: 1px dashed var(--background-modifier-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.bm-foyer-door-cta {
  font-size: 12.5px;
  font-weight: 700;
  color: var(--text-accent);
}

.bm-foyer-door-card.is-create .bm-foyer-door-cta {
  color: #a36a28;
}

body.theme-dark .bm-foyer-door-card.is-create .bm-foyer-door-cta {
  color: #e6ae65;
}

.bm-foyer-choice-arrow {
  color: var(--text-faint);
  transition: transform 0.16s ease, color 0.16s ease;
  display: inline-flex;
}

.bm-foyer-door-card:hover .bm-foyer-choice-arrow {
  transform: translateX(3px);
  color: var(--text-accent);
}

.bm-foyer-drop-whisper {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 7px;
  padding: 9px 13px;
  border-radius: 11px;
  border: 1px dashed color-mix(in srgb, var(--background-modifier-border) 95%, transparent);
  background: color-mix(in srgb, var(--background-primary) 50%, transparent);
  font-size: 12px;
  color: var(--text-muted);
  line-height: 1.5;
}

.bm-foyer-drop-ico {
  color: var(--text-faint);
  display: inline-flex;
  flex-shrink: 0;
}

.bm-foyer-inline-sample-link {
  appearance: none;
  border: none;
  background: transparent;
  padding: 0;
  margin-left: auto;
  font-family: inherit;
  font-size: 12px;
  font-weight: 700;
  color: var(--text-accent);
  cursor: pointer;
  white-space: nowrap;
  display: none;
}

.bm-foyer-inline-sample-link:hover {
  text-decoration: underline;
}

@media (max-width: 880px) {
  .bm-foyer-inline-sample-link {
    display: inline-block;
  }
}

@media (max-width: 620px) {
  .bm-foyer-fork-grid {
    grid-template-columns: 1fr;
    gap: 8px;
  }
  .bm-foyer-fork-or::before {
    top: 50%;
    bottom: auto;
    left: 12px;
    right: 12px;
    width: auto;
    height: 1px;
  }
}

.bm-foyer-status-banner {
  padding: 10px 13px;
  border-radius: 10px;
  font-size: 12.5px;
  line-height: 1.5;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.bm-foyer-status-banner.is-loading {
  background: color-mix(in srgb, var(--interactive-accent) 10%, var(--background-primary));
  border: 1px solid color-mix(in srgb, var(--interactive-accent) 32%, transparent);
  color: var(--text-normal);
}

.bm-foyer-status-banner.is-error {
  background: color-mix(in srgb, var(--text-error) 10%, var(--background-primary));
  border: 1px solid color-mix(in srgb, var(--text-error) 36%, transparent);
  color: var(--text-normal);
}

/* ==================== Obsidian Modal Shim & Theme Parity ==================== */
.modal-container {
  position: fixed;
  inset: 0;
  z-index: var(--layer-modal, 50);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
}

.modal-bg {
  position: fixed;
  inset: 0;
  background: rgba(12, 12, 16, 0.54);
}

.modal {
  position: relative;
  z-index: 1;
  width: min(760px, 94vw);
  max-height: 88vh;
  display: flex;
  flex-direction: column;
  background: color-mix(in srgb, var(--bm7-surface, var(--background-primary)) 90%, var(--bm7-bg, var(--background-primary)));
  color: var(--bm7-ink, var(--text-normal));
  border: 1px solid var(--bm7-line, var(--background-modifier-border));
  border-radius: 16px;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.34);
  overflow: hidden;
}

.modal.bm7-root[data-bm7-theme="glow"] {
  --bm7-surface: var(--bm7-rx-paper, #f7f4f8);
  --bm7-surface-2: #ede8f2;
  --bm7-surface-3: #e3ddeb;
  background: var(--bm7-rx-paper, #f7f4f8) !important;
}

.theme-dark .modal.bm7-root[data-bm7-theme="glow"] {
  --bm7-surface: var(--bm7-rx-paper, #1d1b22);
  --bm7-surface-2: #25222d;
  --bm7-surface-3: #2f2b3a;
  background: var(--bm7-rx-paper, #1d1b22) !important;
}

.modal.bm7-root[data-bm7-theme="cinema"] {
  --background-modifier-form-field: #141210;
  --background-modifier-border-focus: #e0a458;
}

.modal-close-button {
  position: absolute;
  top: 12px;
  right: 14px;
  width: 30px;
  height: 30px;
  border-radius: 8px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  color: var(--bm7-ink-2, var(--text-muted));
  z-index: 6;
  transition: background-color 0.14s ease, color 0.14s ease;
}

.modal-close-button::before {
  content: "×";
  font-size: 20px;
  line-height: 1;
}

.modal-close-button:hover {
  background: var(--bm7-surface-3, var(--background-modifier-hover));
  color: var(--bm7-ink, var(--text-normal));
}

.modal-header {
  padding: 14px 48px 11px 20px;
  border-bottom: 1px solid var(--bm7-line, var(--background-modifier-border));
  flex: 0 0 auto;
}

.modal-header:has(.modal-title:empty) {
  display: none;
}

.modal-title {
  font-size: 16px;
  font-weight: 700;
}

.modal-content {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding: 16px 20px 20px;
}

/* ==================== Two-Pane Desktop Settings Center ==================== */
.modal.bm-desktop-settings-modal {
  width: min(1040px, 94vw);
  height: min(840px, 88vh);
}

.modal.bm-desktop-settings-modal .modal-header {
  display: none;
}

.modal.bm-desktop-settings-modal .modal-close-button {
  top: 13px;
  right: 16px;
}

.modal.bm-desktop-settings-modal .modal-content {
  padding: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.bm-sc-shell {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-height: 0;
  min-width: 0;
}

.bm-sc-topbar {
  height: 54px;
  flex: 0 0 54px;
  padding: 0 54px 0 20px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  border-bottom: 1px solid var(--bm7-line, var(--background-modifier-border));
  background: color-mix(in srgb, var(--bm7-surface-2, var(--background-secondary)) 72%, var(--bm7-surface, var(--background-primary)));
}

.bm-sc-topbar-title {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.bm-sc-topbar-title h2 {
  margin: 0;
  font-size: 15.5px;
  font-weight: 800;
  color: var(--bm7-ink, var(--text-normal));
  white-space: nowrap;
}

.bm-sc-vault-pill {
  font-size: 12px;
  padding: 2px 9px;
  border-radius: 999px;
  border: 1px solid var(--bm7-line, var(--background-modifier-border));
  background: var(--bm7-surface, var(--background-primary));
  color: var(--bm7-ink-2, var(--text-muted));
  max-width: 280px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.bm-sc-body {
  flex: 1 1 auto;
  min-height: 0;
  display: grid;
  grid-template-columns: 244px minmax(0, 1fr);
}

.bm-sc-rail {
  border-right: 1px solid var(--bm7-line, var(--background-modifier-border));
  background: color-mix(in srgb, var(--bm7-surface-2, var(--background-secondary)) 68%, var(--bm7-bg, var(--background-primary)));
  display: flex;
  flex-direction: column;
  min-height: 0;
  min-width: 0;
}

.bm-sc-rail-scroll {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding: 14px 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.bm-sc-rail-group {
  font-size: 11.5px;
  font-weight: 700;
  color: var(--bm7-ink-3, var(--text-faint));
  padding: 8px 10px 4px;
}

.bm-sc-nav-btn,
.modal.bm-desktop-settings-modal button.bm-sc-nav-btn {
  appearance: none !important;
  width: 100%;
  text-align: left !important;
  border: 1px solid transparent !important;
  background: transparent !important;
  color: var(--bm7-ink-2, var(--text-muted)) !important;
  border-radius: 9px !important;
  padding: 8px 10px !important;
  font-size: 13px !important;
  font-weight: 600 !important;
  cursor: pointer;
  display: flex !important;
  align-items: center;
  gap: 8px;
  box-shadow: none !important;
  transition: background-color 0.14s ease, color 0.14s ease, border-color 0.14s ease;
}

.bm-sc-nav-btn:hover,
.modal.bm-desktop-settings-modal button.bm-sc-nav-btn:hover {
  background: var(--bm7-surface-3, var(--background-modifier-hover)) !important;
  color: var(--bm7-ink, var(--text-normal)) !important;
}

.bm-sc-nav-btn.is-active,
.modal.bm-desktop-settings-modal button.bm-sc-nav-btn.is-active {
  background: var(--bm7-surface, var(--background-primary)) !important;
  color: var(--bm7-accent, var(--interactive-accent)) !important;
  border-color: color-mix(in srgb, var(--bm7-accent, var(--interactive-accent)) 32%, var(--bm7-line, var(--background-modifier-border))) !important;
  font-weight: 700 !important;
  box-shadow: 0 2px 8px -4px rgba(0, 0, 0, 0.22) !important;
}

.bm-sc-chapter-btn,
.modal.bm-desktop-settings-modal button.bm-sc-chapter-btn {
  appearance: none !important;
  width: 100%;
  text-align: left !important;
  border: none !important;
  background: transparent !important;
  color: var(--bm7-ink-2, var(--text-muted)) !important;
  border-radius: 7px !important;
  padding: 6px 10px 6px 18px !important;
  font-size: 12.5px !important;
  font-weight: 500 !important;
  line-height: 1.4 !important;
  cursor: pointer;
  display: flex !important;
  align-items: flex-start;
  justify-content: space-between;
  gap: 6px;
  box-shadow: none !important;
  position: relative;
}

.bm-sc-chapter-btn::before {
  content: "";
  position: absolute;
  left: 8px;
  top: 13px;
  width: 3.5px;
  height: 3.5px;
  border-radius: 50%;
  background: currentColor;
  opacity: 0.48;
}

.bm-sc-chapter-btn:hover,
.modal.bm-desktop-settings-modal button.bm-sc-chapter-btn:hover {
  background: var(--bm7-surface-3, var(--background-modifier-hover)) !important;
  color: var(--bm7-ink, var(--text-normal)) !important;
}

.bm-sc-chapter-btn.is-active,
.modal.bm-desktop-settings-modal button.bm-sc-chapter-btn.is-active {
  color: var(--bm7-accent, var(--interactive-accent)) !important;
  background: color-mix(in srgb, var(--bm7-accent, var(--interactive-accent)) 10%, transparent) !important;
  font-weight: 700 !important;
}

.bm-sc-rail-footer {
  padding: 10px 12px;
  border-top: 1px solid var(--bm7-line, var(--background-modifier-border));
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12px;
  color: var(--bm7-ink-3, var(--text-faint));
}

.bm-sc-stage {
  min-width: 0;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  padding: 18px 24px 28px;
  scroll-padding-top: 250px;
  background: color-mix(in srgb, var(--bm7-surface, var(--background-primary)) 94%, var(--bm7-bg, var(--background-primary)));
}

/* Harmonize plugin spotlight sticky HUD inside SettingsCenterModal */
.bm-desktop-settings-host .bgm-settings-top-hud-mount {
  top: -18px !important;
  margin: -18px -24px 14px -24px !important;
  padding: 12px 24px 8px !important;
  background: color-mix(in srgb, var(--bm7-surface, var(--background-primary)) 96%, var(--bm7-bg, var(--background-primary))) !important;
}

.bm-desktop-settings-host .bgm-settings-sticky-hud {
  padding: 10px 13px 8px !important;
  gap: 7px !important;
  border-color: color-mix(in srgb, var(--bm7-accent, #8f683d) 30%, var(--bm7-line, var(--background-modifier-border))) !important;
  background: color-mix(in srgb, var(--bm7-surface, var(--background-primary)) 94%, var(--bm7-surface-2, var(--background-secondary))) !important;
}

.bm-desktop-settings-host .bgm-settings-compass-chip {
  padding: 2px 8px !important;
  min-height: 24px !important;
  font-size: 11.5px !important;
}

.bm-desktop-settings-host .bgm-settings-spotlight-wrap {
  flex: 1 1 280px !important;
  min-width: 240px;
}

.bm-desktop-settings-host .bgm-settings-spotlight-input {
  padding-right: 134px !important;
  text-overflow: ellipsis;
}

.bm-desktop-settings-host [data-bgm-setting-anchor],
.bm-desktop-settings-host .setting-item,
.bm-desktop-settings-host h3 {
  scroll-margin-top: 304px !important;
}

.bm-sc-desktop-pane {
  display: flex;
  flex-direction: column;
  gap: 18px;
  max-width: 780px;
}

.bm-sc-section-title {
  margin: 0 0 8px;
  font-size: 14px;
  font-weight: 700;
  color: var(--bm7-ink, var(--text-normal));
}

.bm-sc-vault-card {
  padding: 18px;
  border-radius: 14px;
  border: 1px solid var(--bm7-line, var(--background-modifier-border));
  background: var(--bm7-surface-2, var(--background-secondary));
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.bm-sc-vault-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.bm-sc-vault-name {
  font-size: 17px;
  font-weight: 800;
  color: var(--bm7-ink, var(--text-normal));
}

.bm-sc-vault-status {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 600;
  padding: 3px 9px;
  border-radius: 5px;
  border: 1px solid color-mix(in srgb, var(--bm7-line, var(--background-modifier-border)) 95%, transparent);
  background: color-mix(in srgb, var(--bm7-surface, var(--background-primary)) 78%, transparent);
  color: var(--bm7-ink-2, var(--text-muted));
  letter-spacing: 0.01em;
}

.bm-sc-vault-status::before {
  content: "";
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--bm7-ink-3, var(--text-faint));
  flex-shrink: 0;
}

.bm-sc-vault-status.is-ok {
  color: var(--bm7-ink, var(--text-normal));
  border-color: color-mix(in srgb, var(--bm7-accent, var(--interactive-accent)) 28%, var(--bm7-line, var(--background-modifier-border)));
  background: color-mix(in srgb, var(--bm7-surface, var(--background-primary)) 90%, var(--bm7-surface-2, var(--background-secondary)));
}

.bm-sc-vault-status.is-ok::before {
  background: var(--bm7-accent, var(--interactive-accent));
}

.bm-sc-path-box {
  padding: 8px 11px;
  border-radius: 8px;
  border: 1px solid var(--bm7-line, var(--background-modifier-border));
  background: var(--bm7-surface, var(--background-primary));
  font-family: var(--font-monospace);
  font-size: 12px;
  color: var(--bm7-ink-2, var(--text-muted));
  word-break: break-all;
  user-select: all;
}

.bm-sc-btn-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.bm-sc-pref-card {
  padding: 14px 16px;
  border-radius: 12px;
  border: 1px solid var(--bm7-line, var(--background-modifier-border));
  background: var(--bm7-surface-2, var(--background-secondary));
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.bm-sc-pref-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
}

.bm-sc-pref-info {
  flex: 1 1 260px;
  min-width: 0;
}

.bm-sc-pref-label {
  font-size: 13.5px;
  font-weight: 700;
  color: var(--bm7-ink, var(--text-normal));
}

.bm-sc-pref-desc {
  font-size: 12px;
  color: var(--bm7-ink-2, var(--text-muted));
  margin-top: 2px;
  line-height: 1.5;
}

.bm-sc-seg {
  display: inline-flex;
  padding: 3px;
  gap: 2px;
  border-radius: 9px;
  background: var(--bm7-seg-bg, var(--background-secondary-alt));
  border: 1px solid var(--bm7-line, var(--background-modifier-border));
}

.modal.bm-desktop-settings-modal button.bm-sc-seg-btn {
  appearance: none !important;
  border: none !important;
  background: transparent !important;
  color: var(--bm7-ink-2, var(--text-muted)) !important;
  border-radius: 6px !important;
  padding: 4px 11px !important;
  font-size: 12px !important;
  font-weight: 600 !important;
  box-shadow: none !important;
  cursor: pointer;
}

.modal.bm-desktop-settings-modal button.bm-sc-seg-btn.is-active {
  background: var(--bm7-seg-active-bg, var(--bm7-surface, #fff)) !important;
  color: var(--bm7-seg-active-ink, var(--bm7-ink, var(--text-normal))) !important;
  box-shadow: var(--bm7-seg-active-shadow, 0 1px 4px rgba(0, 0, 0, 0.14)) !important;
}

.bm-sc-recent-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.bm-sc-recent-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid var(--bm7-line, var(--background-modifier-border));
  background: var(--bm7-surface, var(--background-primary));
}

.bm-sc-recent-meta {
  flex: 1 1 auto;
  min-width: 0;
}

.bm-sc-recent-title {
  font-size: 13px;
  font-weight: 700;
  color: var(--bm7-ink, var(--text-normal));
  display: flex;
  align-items: center;
  gap: 6px;
}

.bm-sc-recent-sub {
  font-size: 12px;
  color: var(--bm7-ink-3, var(--text-faint));
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

@media (max-width: 820px) {
  .bm-sc-body {
    grid-template-columns: 1fr;
    grid-template-rows: auto minmax(0, 1fr);
  }
  .bm-sc-rail {
    border-right: none;
    border-bottom: 1px solid var(--bm7-line, var(--background-modifier-border));
  }
  .bm-sc-rail-scroll {
    flex-direction: row;
    flex-wrap: nowrap;
    overflow-x: auto;
    padding: 8px 12px;
    gap: 6px;
    scrollbar-width: auto;
  }
  .bm-sc-rail-group,
  .bm-sc-rail-footer {
    display: none;
  }
  .bm-sc-nav-btn,
  .bm-sc-chapter-btn,
  .modal.bm-desktop-settings-modal button.bm-sc-nav-btn,
  .modal.bm-desktop-settings-modal button.bm-sc-chapter-btn {
    width: auto !important;
    white-space: nowrap;
    padding: 5px 11px !important;
    flex-shrink: 0;
  }
  .bm-sc-chapter-btn::before { display: none; }
  .bm-sc-stage { padding: 14px 16px 22px; }
  .bm-desktop-settings-host .bgm-settings-top-hud-mount {
    top: -14px !important;
    margin: -14px -16px 12px -16px !important;
    padding: 12px 16px 8px !important;
  }
}

/* ==================== Obsidian Setting / Form Shim ==================== */
.setting-item {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding: 12px 0;
  border-bottom: 1px solid var(--bm7-line, var(--background-modifier-border));
}
.setting-item:last-child { border-bottom: none; }
.setting-item-heading { padding-top: 18px; font-weight: 700; }
.setting-item-info { flex: 1 1 auto; min-width: 0; }
.setting-item-name { font-size: 14px; font-weight: 600; color: var(--bm7-ink, var(--text-normal)); }
.setting-item-description { margin-top: 3px; font-size: 12.5px; color: var(--bm7-ink-2, var(--text-muted)); line-height: 1.48; }
.setting-item-control { flex: 0 0 auto; display: flex; align-items: center; gap: 8px; }

.setting-item-control input[type="text"],
.setting-item-control textarea,
.modal input[type="text"],
.modal input[type="number"],
.modal input[type="search"],
.modal textarea,
.modal select.dropdown,
.setting-item-control select.dropdown {
  background: var(--background-modifier-form-field);
  color: var(--bm7-ink, var(--text-normal));
  border: 1px solid var(--bm7-line, var(--background-modifier-border));
  border-radius: 7px;
  padding: 5px 9px;
  font-size: 13px;
  font-family: inherit;
}

.setting-item-control input[type="text"]:focus,
.setting-item-control textarea:focus,
.modal input:focus,
.modal textarea:focus,
.modal select:focus {
  outline: none;
  border-color: var(--bm7-accent, var(--background-modifier-border-focus));
}

.setting-item-control button,
.modal button:not(.bm7-theme-card):not(.bm7-seg-btn):not(.curator-top-btn):not(.bm-sc-nav-btn):not(.bm-sc-chapter-btn):not(.bm-sc-seg-btn) {
  padding: 6px 12px;
  border-radius: 7px;
  border: 1px solid var(--bm7-line, var(--background-modifier-border));
  background: var(--bm7-surface-2, var(--background-secondary));
  color: var(--bm7-ink, var(--text-normal));
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
}
.setting-item-control button:hover,
.modal button:not(.bm7-theme-card):not(.bm7-seg-btn):not(.curator-top-btn):not(.bm-sc-nav-btn):not(.bm-sc-chapter-btn):not(.bm-sc-seg-btn):hover {
  background: var(--bm7-surface-3, var(--background-modifier-hover));
}
button.mod-cta {
  background: var(--bm7-accent, var(--interactive-accent)) !important;
  border-color: var(--bm7-accent, var(--interactive-accent)) !important;
  color: var(--bm7-accent-ink, var(--text-on-accent)) !important;
}
button.mod-cta:hover {
  filter: brightness(1.06);
}
button.mod-warning {
  background: var(--text-error) !important;
  border-color: var(--text-error) !important;
  color: #fff !important;
}
.checkbox-container {
  position: relative;
  width: 40px;
  height: 22px;
  border-radius: 999px;
  background: var(--background-secondary-alt);
  border: 1px solid var(--bm7-line, var(--background-modifier-border));
  cursor: pointer;
  transition: background-color 0.16s ease;
  flex-shrink: 0;
}
.checkbox-container input[type="checkbox"] {
  /* The parent switch handles clicks. Native checkboxes toggle before bubbling. */
  pointer-events: none;
  position: absolute;
  inset: 0;
  opacity: 0;
  margin: 0;
  cursor: pointer;
}
.checkbox-container::after {
  content: "";
  position: absolute;
  top: 2px;
  left: 2px;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: #ffffff;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.28);
  transition: transform 0.16s ease;
}
.checkbox-container.is-enabled {
  background: var(--bm7-accent, var(--interactive-accent));
  border-color: var(--bm7-accent, var(--interactive-accent));
}
.checkbox-container.is-enabled::after { transform: translateX(18px); }
.checkbox-container.is-disabled { opacity: 0.48; pointer-events: none; }
.bm-slider-wrap { display: inline-flex; align-items: center; gap: 8px; }
.bm-slider-value { min-width: 28px; font-size: 12px; color: var(--bm7-ink-2, var(--text-muted)); font-variant-numeric: tabular-nums; }

/* ==================== Menu & Notice ==================== */
.menu.bm-standalone-menu {
  z-index: 120;
  min-width: 196px;
  max-width: 310px;
  padding: 5px;
  background: color-mix(in srgb, var(--bm7-surface, var(--background-primary)) 90%, var(--bm7-bg, var(--background-primary)));
  color: var(--bm7-ink, var(--text-normal));
  border: 1px solid var(--bm7-line, var(--background-modifier-border));
  border-radius: 10px;
  box-shadow: 0 14px 36px rgba(0, 0, 0, 0.26);
}
.menu-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  border-radius: 7px;
  font-size: 13px;
  color: var(--bm7-ink, var(--text-normal));
  cursor: pointer;
}
.menu-item:hover:not(.is-disabled):not(.is-label) { background: var(--bm7-surface-3, var(--background-modifier-hover)); }
.menu-item.is-disabled { opacity: 0.45; cursor: not-allowed; }
.menu-item-icon { width: 16px; height: 16px; display: inline-flex; align-items: center; justify-content: center; color: var(--bm7-ink-2, var(--text-muted)); }
.menu-separator { height: 1px; margin: 4px 6px; background: var(--bm7-line, var(--background-modifier-border)); }

.notice-container {
  position: fixed;
  top: 48px;
  right: 16px;
  z-index: 130;
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-width: 340px;
  pointer-events: none;
}
.notice {
  pointer-events: auto;
  padding: 10px 14px;
  border-radius: 10px;
  background: color-mix(in srgb, var(--bm7-surface, var(--background-secondary)) 88%, var(--bm7-bg, var(--background-secondary)));
  color: var(--bm7-ink, var(--text-normal));
  border: 1px solid var(--bm7-line, var(--background-modifier-border));
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.22);
  font-size: 13px;
  line-height: 1.45;
  cursor: pointer;
}

.menu.bm-standalone-menu.bm7-root[data-bm7-theme="glow"],
.notice.bm7-root[data-bm7-theme="glow"] {
  --bm7-surface: var(--bm7-rx-paper, #f7f4f8);
  --bm7-surface-2: #ede8f2;
  --bm7-surface-3: #e3ddeb;
  background: var(--bm7-rx-paper, #f7f4f8) !important;
}

.theme-dark .menu.bm-standalone-menu.bm7-root[data-bm7-theme="glow"],
.theme-dark .notice.bm7-root[data-bm7-theme="glow"] {
  --bm7-surface: var(--bm7-rx-paper, #1d1b22);
  --bm7-surface-2: #25222d;
  --bm7-surface-3: #2f2b3a;
  background: var(--bm7-rx-paper, #1d1b22) !important;
}

/* ==================== Built-in Archival Markdown Note Drawer ==================== */
.bm-note-drawer-backdrop {
  position: fixed;
  inset: 0;
  z-index: 70;
  background: rgba(12, 12, 16, 0.42);
  display: flex;
  justify-content: flex-end;
}

.bm-note-drawer {
  width: min(680px, 94vw);
  height: 100%;
  background: color-mix(in srgb, var(--bm7-surface, var(--background-primary)) 94%, var(--bm7-bg, var(--background-primary)));
  color: var(--bm7-ink, var(--text-normal));
  border-left: 1px solid var(--bm7-line, var(--background-modifier-border));
  box-shadow: -16px 0 44px rgba(0, 0, 0, 0.26);
  display: flex;
  flex-direction: column;
  position: relative;
}

.bm-note-drawer.bm7-root[data-bm7-theme="glow"] {
  --bm7-surface: var(--bm7-rx-paper, #f7f4f8);
  --bm7-surface-2: #ede8f2;
  --bm7-surface-3: #e3ddeb;
  background: var(--bm7-rx-paper, #f7f4f8) !important;
}

.theme-dark .bm-note-drawer.bm7-root[data-bm7-theme="glow"] {
  --bm7-surface: var(--bm7-rx-paper, #1d1b22);
  --bm7-surface-2: #25222d;
  --bm7-surface-3: #2f2b3a;
  background: var(--bm7-rx-paper, #1d1b22) !important;
}

.bm-note-drawer.bm7-root[data-bm7-theme="cinema"] {
  --background-modifier-form-field: #141210;
}

.bm-nd-header {
  padding: 14px 18px 12px;
  border-bottom: 1px solid var(--bm7-line, var(--background-modifier-border));
  background: color-mix(in srgb, var(--bm7-surface-2, var(--background-secondary)) 72%, var(--bm7-surface, var(--background-primary)));
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 10px;
}

.bm-nd-title-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.bm-nd-title-block { min-width: 0; flex: 1 1 auto; }
.bm-nd-title { font-size: 16px; font-weight: 800; color: var(--bm7-ink, var(--text-normal)); word-break: break-word; line-height: 1.3; }
.bm-nd-path { font-size: 12px; color: var(--bm7-ink-3, var(--text-faint)); word-break: break-word; margin-top: 3px; }
.bm-nd-actions { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }

.bm-nd-btn {
  appearance: none;
  height: 30px;
  padding: 0 11px;
  border-radius: 8px;
  border: 1px solid var(--bm7-line, var(--background-modifier-border));
  background: var(--bm7-surface, var(--background-primary));
  color: var(--bm7-ink, var(--text-normal));
  font-size: 12px;
  font-weight: 600;
  font-family: inherit;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  white-space: nowrap;
  transition: background-color 0.14s ease, border-color 0.14s ease;
}

.bm-nd-btn:hover:not(:disabled) {
  background: var(--bm7-surface-3, var(--background-modifier-hover));
  border-color: color-mix(in srgb, var(--bm7-accent, var(--interactive-accent)) 42%, var(--bm7-line, var(--background-modifier-border)));
}

.bm-nd-btn:disabled { opacity: 0.48; cursor: default; }

.bm-nd-btn.is-primary.is-dirty,
.bm-nd-btn.is-accent {
  background: var(--bm7-accent, var(--interactive-accent));
  border-color: var(--bm7-accent, var(--interactive-accent));
  color: var(--bm7-accent-ink, var(--text-on-accent));
}

.bm-nd-btn.is-icon-only {
  width: 30px;
  padding: 0;
  justify-content: center;
}

.bm-nd-dirty-bar {
  padding: 10px 18px;
  border-bottom: 1px solid color-mix(in srgb, var(--color-orange) 36%, var(--bm7-line, var(--background-modifier-border)));
  background: color-mix(in srgb, var(--color-orange) 12%, var(--bm7-surface, var(--background-secondary)));
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  font-size: 12.5px;
  color: var(--bm7-ink, var(--text-normal));
}

.bm-nd-dirty-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.bm-nd-body {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding: 20px 24px 28px;
}

.bm-nd-body.is-editing {
  overflow: hidden;
  display: flex;
  flex-direction: column;
  padding: 14px 18px 18px;
}

/* Archival Dossier Header Card */
.bm-nd-frontmatter-card {
  display: flex;
  gap: 16px;
  padding: 16px;
  border-radius: 14px;
  border: 1px solid var(--bm7-line, var(--background-modifier-border));
  background: color-mix(in srgb, var(--bm7-surface-2, var(--background-secondary)) 74%, var(--bm7-surface, var(--background-primary)));
  margin-bottom: 20px;
  align-items: flex-start;
}

.bm-nd-fm-cover-wrap {
  flex: 0 0 92px;
}

.bm-nd-fm-cover {
  width: 92px;
  height: 130px;
  object-fit: cover;
  border-radius: 8px;
  border: 1px solid var(--bm7-line, var(--background-modifier-border));
  box-shadow: 0 6px 16px -6px rgba(0, 0, 0, 0.28);
  display: block;
}

.bm-nd-fm-main {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 9px;
}

.bm-nd-fm-heading {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.bm-nd-fm-title {
  font-size: 18px;
  font-weight: 800;
  color: var(--bm7-ink, var(--text-normal));
  line-height: 1.25;
}

.bm-nd-fm-subtitle {
  font-size: 12.5px;
  color: var(--bm7-ink-2, var(--text-muted));
}

.bm-nd-fm-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.bm-nd-fm-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 9px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  background: var(--bm7-surface, var(--background-primary));
  border: 1px solid var(--bm7-line, var(--background-modifier-border));
  color: var(--bm7-ink, var(--text-normal));
}

.bm-nd-fm-badge.is-accent {
  background: var(--bm7-accent-soft, color-mix(in srgb, var(--interactive-accent) 13%, transparent));
  border-color: color-mix(in srgb, var(--bm7-accent, var(--interactive-accent)) 35%, transparent);
  color: var(--bm7-accent, var(--interactive-accent));
}

.bm-nd-fm-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 4px 16px;
  padding-top: 4px;
  border-top: 1px dashed var(--bm7-line, var(--background-modifier-border));
}

@media (max-width: 520px) {
  .bm-nd-frontmatter-card { flex-direction: column; }
  .bm-nd-fm-grid { grid-template-columns: 1fr; }
}

.bm-nd-fm-kv {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  font-size: 12px;
  padding: 2px 0;
  min-width: 0;
}

.bm-nd-fm-key {
  color: var(--bm7-ink-3, var(--text-faint));
  flex-shrink: 0;
}

.bm-nd-fm-val {
  color: var(--bm7-ink, var(--text-normal));
  font-weight: 600;
  text-align: right;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.bm-nd-fm-tags {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
  padding-top: 2px;
}

.bm-nd-fm-tag {
  font-size: 12px;
  padding: 1px 8px;
  border-radius: 6px;
  background: color-mix(in srgb, var(--bm7-ink, var(--text-normal)) 6%, transparent);
  color: var(--bm7-ink-2, var(--text-muted));
}

.bm-nd-fm-tag-more {
  appearance: none;
  border: 1px dashed var(--bm7-line, var(--background-modifier-border));
  background: transparent;
  color: var(--bm7-accent, var(--interactive-accent));
  font-size: 12px;
  font-weight: 600;
  padding: 1px 8px;
  border-radius: 6px;
  cursor: pointer;
}

/* Markdown Reading Canvas */
.bm-nd-md-body {
  max-width: 66ch;
  font-size: 14px;
  line-height: 1.74;
  color: var(--bm7-ink, var(--text-normal));
  word-break: break-word;
}

.bm-nd-h {
  margin: 20px 0 8px;
  line-height: 1.35;
  color: var(--bm7-ink, var(--text-normal));
}
.bm-nd-h1 { font-size: 19px; font-weight: 800; }
.bm-nd-h2 { font-size: 16.5px; font-weight: 700; border-bottom: 1px solid var(--bm7-line, var(--background-modifier-border)); padding-bottom: 5px; }
.bm-nd-h3 { font-size: 14.5px; font-weight: 700; }
.bm-nd-p { margin: 8px 0; }
.bm-nd-hr { border: none; border-top: 1px solid var(--bm7-line, var(--background-modifier-border)); margin: 16px 0; }
.bm-nd-list { margin: 6px 0 12px; padding-left: 20px; }

.bm-nd-quote {
  margin: 12px 0;
  padding: 10px 14px;
  border-left: 3px solid var(--bm7-accent, var(--interactive-accent));
  background: color-mix(in srgb, var(--bm7-surface-2, var(--background-secondary)) 72%, var(--bm7-surface, var(--background-primary)));
  border-radius: 0 10px 10px 0;
}

.bm-nd-table {
  width: 100%;
  border-collapse: collapse;
  margin: 10px 0 14px;
  font-size: 13px;
}

.bm-nd-table th,
.bm-nd-table td {
  border: 1px solid var(--bm7-line, var(--background-modifier-border));
  padding: 6px 10px;
  text-align: left;
}

.bm-nd-table th {
  background: var(--bm7-surface-2, var(--background-secondary));
  color: var(--bm7-ink-2, var(--text-muted));
  font-weight: 600;
}

.bm-nd-inline-img {
  max-width: min(100%, 420px);
  max-height: 250px;
  width: auto;
  height: auto;
  object-fit: contain;
  border-radius: 8px;
  border: 1px solid var(--bm7-line, var(--background-modifier-border));
  margin: 8px 0;
  display: block;
  cursor: zoom-in;
}

.bm-nd-quote .bm-nd-inline-img {
  max-height: 170px;
}

.bm-nd-embed-link-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 11px 14px;
  margin: 10px 0;
  border-radius: 10px;
  border: 1px solid var(--bm7-line, var(--background-modifier-border));
  background: var(--bm7-surface-2, var(--background-secondary));
}

.bm-nd-embed-link-meta {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.bm-nd-embed-link-title {
  font-size: 13px;
  font-weight: 700;
  color: var(--bm7-ink, var(--text-normal));
}

.bm-nd-embed-link-sub {
  font-size: 12px;
  color: var(--bm7-ink-2, var(--text-muted));
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.bm-nd-wikilink {
  border: none;
  background: none;
  padding: 0 2px;
  color: var(--bm7-accent, var(--text-accent));
  text-decoration: underline;
  text-underline-offset: 2px;
  cursor: pointer;
  font: inherit;
}

.bm-nd-ext-link {
  color: var(--bm7-accent, var(--text-accent));
  text-decoration: underline;
  text-underline-offset: 2px;
}

.bm-nd-timecode-btn {
  display: inline-flex;
  align-items: center;
  padding: 1px 7px;
  margin: 0 2px;
  border-radius: 5px;
  border: 1px solid color-mix(in srgb, var(--bm7-accent, var(--interactive-accent)) 45%, transparent);
  background: color-mix(in srgb, var(--bm7-accent, var(--interactive-accent)) 12%, transparent);
  color: var(--bm7-accent, var(--text-accent));
  font-size: 12px;
  font-family: var(--font-monospace);
  cursor: pointer;
}

.bm-nd-timecode-btn:hover {
  background: color-mix(in srgb, var(--bm7-accent, var(--interactive-accent)) 22%, transparent);
}

.bm-nd-code-inline {
  padding: 1px 5px;
  border-radius: 4px;
  background: var(--bm7-surface-2, var(--background-secondary));
  font-family: var(--font-monospace);
  font-size: 12.5px;
}

.bm-nd-code-block {
  padding: 12px;
  border-radius: 8px;
  background: var(--bm7-surface-2, var(--background-secondary));
  border: 1px solid var(--bm7-line, var(--background-modifier-border));
  overflow-x: auto;
  font-family: var(--font-monospace);
  font-size: 12.5px;
}

.bm-nd-editor {
  width: 100%;
  flex: 1 1 auto;
  height: auto;
  min-height: 0;
  box-sizing: border-box;
  resize: none;
  padding: 14px;
  border-radius: 10px;
  border: 1px solid var(--bm7-line, var(--background-modifier-border));
  background: var(--background-modifier-form-field);
  color: var(--bm7-ink, var(--text-normal));
  font-family: var(--font-monospace);
  font-size: 13px;
  line-height: 1.6;
}

.bm-nd-editor:focus {
  outline: none;
  border-color: var(--bm7-accent, var(--interactive-accent));
}

.bm-nd-lightbox {
  position: fixed;
  inset: 0;
  z-index: 140;
  background: rgba(10, 10, 14, 0.82);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 28px;
  cursor: zoom-out;
}

.bm-nd-lightbox img {
  max-width: 92vw;
  max-height: 88vh;
  border-radius: 10px;
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.55);
}

/* Software updates */
.bm-sc-update-card .bm-sc-pref-row,.bm-sc-update-card .bm-sc-btn-row{flex-wrap:wrap;gap:10px}
.bm-sc-update-card .bm-sc-update-brand{min-width:190px;flex:1 1 270px}
.bm-sc-update-card [hidden]{display:none!important}
.bm-sc-upd-notes-body{white-space:pre-wrap;overflow-wrap:anywhere}

.bm-titlebar-update-pill {
  color: var(--bm7-accent, var(--interactive-accent)) !important;
  background: color-mix(in srgb, var(--bm7-accent, var(--interactive-accent)) 14%, transparent) !important;
  border: 1px solid color-mix(in srgb, var(--bm7-accent, var(--interactive-accent)) 36%, transparent) !important;
}

.bm-titlebar-update-pill:hover {
  background: color-mix(in srgb, var(--bm7-accent, var(--interactive-accent)) 22%, transparent) !important;
}

.bm-foyer-kicker-icon {
  width: 18px;
  height: 18px;
  display: block;
  object-fit: contain;
  flex-shrink: 0;
  pointer-events: none;
}

.bm-sc-update-brand {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
  flex: 1 1 280px;
}

.bm-sc-update-icon {
  width: 44px;
  height: 44px;
  display: block;
  object-fit: contain;
  flex-shrink: 0;
  pointer-events: none;
}

.bm-sc-update-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.bm-sc-upd-status:empty {
  display: none;
}

.bm-sc-upd-msg {
  display: block;
  font-size: 12.5px;
  line-height: 1.5;
  color: var(--bm7-ink-2, var(--text-muted));
}

.bm-sc-upd-msg.is-ok {
  color: var(--bm7-ok, var(--color-green));
}

.bm-sc-upd-msg.is-err {
  color: var(--color-red, #d94343);
}

.bm-sc-upd-progress {
  width: 100%;
  height: 6px;
  border-radius: 999px;
  overflow: hidden;
  background: color-mix(in srgb, var(--bm7-ink, var(--text-normal)) 10%, transparent);
}

.bm-sc-upd-progress-fill {
  height: 100%;
  width: 0%;
  border-radius: 999px;
  background: var(--bm7-accent, var(--interactive-accent));
  transition: width 0.22s ease;
}

.bm-sc-upd-notes {
  padding: 10px 12px;
  border-radius: 9px;
  border: 1px solid var(--bm7-line, var(--background-modifier-border));
  background: color-mix(in srgb, var(--bm7-surface-2, var(--background-secondary)) 75%, transparent);
}

.bm-sc-upd-notes-title {
  font-size: 12.5px;
  font-weight: 700;
  color: var(--bm7-ink, var(--text-normal));
  margin-bottom: 4px;
}

.bm-sc-upd-notes-body {
  font-size: 12px;
  line-height: 1.55;
  color: var(--bm7-ink-2, var(--text-muted));
  white-space: pre-wrap;
}

.bm-sc-topbar{position:relative;z-index:44}
.bm-sc-search{display:flex;align-items:center;position:relative;flex:0 1 370px;min-width:120px;}
.bm-sc-search .bm-sc-ico{position:absolute;left:12px;pointer-events:none;color:var(--bm7-ink-3)}
.bm-desktop-settings-modal .bm-sc-search input[type=search]{
 width:100%;min-width:0;height:34px!important;font:inherit;
 padding:4px 12px 4px 34px!important;font-size:13px;
 box-shadow:none!important;border:1px solid var(--bm7-line)!important;border-radius:9px;
 color:var(--bm7-ink)!important;background:var(--bm7-surface)!important;
}
.bm-desktop-settings-modal .bm-sc-search input[type=search]:focus{border-color:var(--bm7-accent)!important;outline:2px solid color-mix(in srgb,var(--bm7-accent) 14%,transparent);}
.bm-sc-search-list{position:absolute;z-index:5;right:0;top:calc(100% + 6px);
 width:min(440px,calc(100vw - 122px));max-height:min(430px,54vh);overflow:auto;overscroll-behavior:contain;
 padding:6px;border:1px solid var(--bm7-line);border-radius:12px;background:var(--bm7-surface);color:var(--bm7-ink);box-shadow:0 12px 38px rgb(0 0 0/.16);}
.bm-sc-search-row,.bm-sc-missing{display:flex;align-items:center;justify-content:space-between;font-size:13px;gap:10px;padding:10px 11px;line-height:1.45;overflow-wrap:anywhere;}
.bm-sc-search-row{cursor:pointer;border-radius:7px}
.bm-sc-search-row small{font-size:12px;color:var(--bm7-ink-3);max-width:46%;flex:none;text-align:right}
.bm-sc-search-row[aria-selected=true],.bm-sc-search-row:hover,.bm-desktop-settings-modal .bm-sc-found:not(.bm-sc-desktop-pane){
 background:color-mix(in srgb,var(--bm7-accent) 9%,var(--bm7-surface))!important;color:var(--bm7-accent)!important;
}
.bm-desktop-settings-modal .bm-sc-found{outline:0;}
.bm-desktop-settings-modal .bm-sc-found:not(.bm-sc-desktop-pane){box-shadow:inset 3px 0 var(--bm7-accent);}
.bm-desktop-settings-host .bgm-settings-sticky-hud .bgm-settings-spotlight-capsule[hidden],
.bm-desktop-settings-host .bgm-settings-sticky-hud .bgm-settings-compass-rail[hidden],
.bm-desktop-settings-host .bgm-settings-hud-title,.bm-desktop-settings-host .bgm-settings-hud-mode-badge,
.bm-sc-search-list[hidden]{display:none!important;}
.bm-desktop-settings-host .bgm-settings-hud-top{gap:8px;}
.bm-desktop-settings-host .bgm-settings-sticky-hud{border:none!important;box-shadow:none!important;padding:0!important;background:none!important;}
.bm-desktop-settings-host .bgm-settings-top-hud-mount{border-bottom:1px solid var(--bm7-line);background:var(--bm7-surface)!important;}
.bm-desktop-settings-host .bm-sc-task-select{
 order:-1;font:inherit;font-size:13px;max-width:100%;min-height:34px;padding:4px 10px;
 border:1px solid var(--bm7-line);border-radius:8px;background-color:var(--bm7-surface);
 color:var(--bm7-ink);cursor:pointer;
}
.bm-desktop-settings-host .bm-sc-task-select:focus-visible{outline:2px solid var(--bm7-accent);outline-offset:2px;}
.bm-desktop-settings-host .setting-item,.bm-desktop-settings-host h3{scroll-margin-top:16px!important;}
@media(max-width:820px){
 .bm-sc-chapter-list{display:contents}
 .bm-sc-topbar-title .bm-sc-vault-pill{display:none;}
 .bm-sc-search{flex:1 1 auto;}
 .bm-sc-topbar-title{flex:none}
}
@media(max-width:470px){
 .bm-sc-topbar-title .bm-sc-ico{display:none;}
 .bm-sc-topbar{padding-left:10px;gap:7px;}
 .bm-sc-search-list{width:calc(100vw - 105px);}
}
`;

function injectHostStyles() {
  if (typeof document === "undefined" || !document.head) return;
  let el = document.getElementById(DESKTOP_STYLE_ID);
  if (!el) {
    el = document.createElement("style");
    el.id = DESKTOP_STYLE_ID;
    document.head.appendChild(el);
  }
  el.textContent = DESKTOP_HOST_CSS;
}

module.exports = {
  DESKTOP_STYLE_ID,
  DESKTOP_HOST_CSS,
  injectHostStyles
};
