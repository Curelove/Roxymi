module.exports = String.raw`
.bm7-root .bm-entry{
  --ps-ink:color-mix(in srgb,var(--bm7-accent) 75%,var(--bm7-ink));
  --ps-paper:var(--bm7-surface);
  --ps-wire:color-mix(in srgb,var(--bm7-ink) 22%,transparent);
  background:linear-gradient(152deg,var(--bm7-accent-soft),transparent 38%),var(--ps-paper)!important;
  border:1px solid var(--bm7-line);border-radius:19px;overflow:hidden;outline:0;
  font-weight:400;font-size:13px;line-height:1.45;letter-spacing:normal;text-align:left;
}
.bm7-root[data-bm7-theme=glow] .bm-entry{--ps-paper:color-mix(in srgb,var(--bm7-bg) 92%,var(--bm7-surface))}
.bm7-root[data-bm7-theme=roxy] .bm-entry{border-radius:9px 18px 18px 9px;border-inline-start:4px double var(--bm7-line)}
.bm7-root[data-bm7-theme=cinema] .bm-entry{--ps-ink:var(--bm7-accent)}
.bm7-root .bm-entry:not(.bm8-dw-in):not(.bm8-dw-lite-in){animation:none}
.bm7-root .bm-entry.is-sheet{border-radius:20px 20px 0 0}
.bm7-root .bm-entry .bm7-pop-inner{padding:17px 19px;max-height:min(88dvh,720px);gap:0;overscroll-behavior:contain}
.bm7-root .bm-entry.is-sheet .bm7-pop-inner{padding:12px 17px calc(16px + env(safe-area-inset-bottom,0px))}
.bm-entry *{box-sizing:border-box;min-width:0}
.bm-ps.is-sheet .bm-entry-name small,.bm-entry [hidden],.bm-entry.is-sheet .bm-entry-x{display:none!important}
.bm-entry small,.bm-entry .bm-ps-map,.bm-entry .bm-rate-sync-note{font-size:12px;color:var(--bm7-ink-2)}
.bm-entry .bm-entry-head,.bm-entry .bm-ps-value,.bm-entry .bm-ps-tools,.bm-entry .bm-ps-actions,.bm-entry .bm-rate-sync-note,.bm-entry .bm-talk-author,.bm-entry .bm-talk-nav,.bm-entry .bm-talk-tabs{display:flex;align-items:center;gap:8px;flex:none}
.bm-entry .bm-entry-name,.bm-ps-actions>span,.bm-ps-tools>b,.bm-talk-author>strong,.bm-talk-nav>small{flex:1}
.bm-entry-name strong,.bm-talk-author strong{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:15px}
.bm-entry-head .bm-ps-art{width:34px;height:46px}
.bm-ps-art{display:grid;place-items:center;position:relative;overflow:hidden;flex:none;width:31px;height:43px;color:var(--ps-ink);background:var(--bm7-accent-soft);border-radius:4px;box-shadow:var(--bm7-shadow)}
.bm-ps-art img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.bm7-root .bm-entry button.bm-entry-btn{appearance:none!important;background:transparent!important;height:auto!important;min-height:32px!important;display:inline-flex;align-items:center;justify-content:center;gap:5px;flex:none;padding:5px 8px!important;color:var(--ps-ink)!important;font-size:13px!important;line-height:1.4;font-weight:600;border:0!important;border-radius:8px!important;box-shadow:none!important;white-space:nowrap;cursor:pointer}
.bm7-root .bm-entry button.icon-only{width:32px;padding:0!important;color:var(--bm7-ink-2)!important}
.bm7-root .bm-entry button.bm-entry-btn:hover,.bm7-root .bm-entry button.selected,.bm7-root .bm-entry button[aria-pressed=true]{background:var(--bm7-accent-soft)!important;color:var(--ps-ink)!important}
.bm7-root .bm-entry button.is-main,.bm7-root .bm-entry button.is-main:hover{background:var(--bm7-accent)!important;color:var(--bm7-accent-ink)!important;padding:7px 16px!important}
.bm7-root .bm-entry button.is-main:hover{box-shadow:var(--bm7-shadow-lift)!important}
.bm7-root .bm-entry button:disabled{opacity:.5;cursor:default}
.bm7-root .bm-entry :is(button,input,textarea,select):focus-visible{outline:2px solid var(--ps-ink)!important;outline-offset:1px}
.bm-entry .bm-ps-value{justify-content:center;gap:12px;margin-top:5px}
.bm7-root .bm-entry button.bm-ps-step{border:1px solid var(--ps-wire)!important;border-radius:50%!important}
.bm7-root .bm-entry input.bm-ps-field{width:110px;height:62px!important;padding:0!important;appearance:none!important;font-size:46px!important;line-height:1!important;font-weight:780!important;letter-spacing:-.055em;font-variant-numeric:tabular-nums;text-align:center;color:var(--ps-ink)!important;background:transparent!important;border:none!important;box-shadow:none!important}
.bm-entry input.bm-ps-field::placeholder{font-size:32px;color:var(--bm7-ink-2)}
.bm-ps-map{text-align:center;min-height:18px}
.bm-ps-scale{position:relative;margin:12px 10px 16px;flex:none;height:49px}
.bm-ps-rail{position:absolute;top:10px;left:0;right:0;height:3px;background:linear-gradient(to right,var(--ps-ink) var(--pct),var(--ps-wire) var(--pct));border-radius:2px}
.bm-ps-rail:after,.bm-ps-rail:before{content:"";position:absolute;left:0;right:-1px;top:6px;height:5px;background:repeating-linear-gradient(to right,var(--ps-wire) 0 1px,transparent 1px calc((100% - 1px)/50))}
.bm-ps-rail:after{height:10px;background:repeating-linear-gradient(to right,var(--bm7-ink-2) 0 1px,transparent 1px calc((100% - 1px)/10))}
.bm7-root .bm-entry input.bm-ps-range{position:absolute;left:-9px;top:-7px;width:calc(100% + 18px)!important;height:38px!important;appearance:none!important;background:transparent!important;box-shadow:none!important;border:0!important;margin:0!important;padding:0!important;cursor:ew-resize;touch-action:pan-y;z-index:2}
.bm-entry .bm-ps-range::-webkit-slider-runnable-track{background:transparent!important;border:none!important;height:18px!important;box-shadow:none!important}
.bm-entry .bm-ps-range::-webkit-slider-thumb{appearance:none!important;margin:0!important;width:18px!important;height:18px!important;border:4px solid var(--ps-ink)!important;border-radius:50%!important;background:var(--bm7-surface)!important;box-shadow:0 2px 6px var(--ps-wire)!important}
.bm-ps-numbers{position:absolute;left:0;right:0;top:30px;display:flex;justify-content:space-between;color:var(--bm7-ink-2);font-size:12px}
.bm-ps-numbers span{width:20px;margin:0 -10px;text-align:center}
.bm-ps-tools{border-top:1px solid var(--bm7-line);padding:10px 0 8px}
.bm7-root .bm-entry :is(input.bm-ps-find,textarea,select){appearance:none!important;background:var(--bm7-surface-2)!important;color:var(--bm7-ink)!important;box-shadow:none!important;border:1px solid var(--bm7-line)!important;padding:5px 9px!important;font-size:12px!important;border-radius:7px!important}
.bm7-root .bm-entry input.bm-ps-find{width:46%;height:29px!important}
.bm-entry input.bm-ps-find::placeholder,.bm-entry textarea::placeholder{color:var(--bm7-ink-2);opacity:1}
.bm-ps-refs{display:flex;flex-direction:column;justify-content:center;min-height:54px;flex:none}
.bm7-root .bm-entry button.bm-ps-ref{width:100%;gap:10px;padding:5px 6px!important;color:var(--bm7-ink)!important}
.bm-ps-ref>svg{color:var(--bm7-ink-2)}
.bm-ps-ref[aria-pressed=true]>svg{color:var(--ps-ink);fill:currentColor}
.bm-ps-ref-text{flex:1;display:flex;align-items:center;gap:10px;text-align:left}
.bm-ps-ref-text strong{order:2;font-size:16px;font-weight:700;font-variant-numeric:tabular-nums;color:var(--ps-ink)}
.bm-ps-ref-text span{flex:1;overflow:hidden;text-overflow:ellipsis}
.bm-entry .bm-rate-sync-note{border-top:1px solid var(--bm7-line);justify-content:space-between;margin:9px 0 5px;padding-top:6px;min-height:35px}
.bm-entry .bm-ps-actions{gap:3px}
.bm-entry .bm-entry-status:not(:empty){margin:8px 0;color:var(--bm7-ink);white-space:normal;overflow-wrap:anywhere}
.bm-entry .bm-talk-tabs{margin:14px 0 0;padding:0 0 9px;border-bottom:1px solid var(--bm7-line)}
.bm-entry .bm-talk-body{overflow:auto;overscroll-behavior:contain;max-height:53dvh;min-height:190px;white-space:normal;overflow-wrap:anywhere}
.bm-entry .bm-talk-body p{margin:9px 0 13px;line-height:1.7;white-space:pre-wrap;color:var(--bm7-ink)}
.bm-entry .bm-talk-body article{border-bottom:1px solid var(--bm7-line);padding:14px 3px 5px}
.bm-entry .bm-talk-author strong{font-size:13px;color:var(--ps-ink)}
.bm-entry .bm-talk-author b{color:color-mix(in srgb,var(--bm7-gold) 65%,var(--bm7-ink))}
.bm-entry .bm-talk-nav{justify-content:space-between;padding:7px 0;flex-wrap:wrap;gap:6px 8px}
.bm-entry .bm-talk-nav-left,.bm-entry .bm-talk-nav-right{display:inline-flex;align-items:center;gap:6px;flex:none}
.bm-entry .bm-talk-ignore-spoiler{display:inline-flex;align-items:center;gap:5px;min-height:30px;padding:2px 8px 2px 6px;border-radius:8px;font-size:12.5px;font-weight:600;color:var(--bm7-ink);background:var(--bm7-surface-2);border:1px solid var(--bm7-line);cursor:pointer;user-select:none;white-space:nowrap}
.bm-entry .bm-talk-ignore-spoiler:hover{border-color:color-mix(in srgb,var(--ps-ink) 45%,var(--bm7-line))}
.bm-entry .bm-talk-ignore-spoiler input{width:14px;height:14px;margin:0;accent-color:var(--ps-ink);cursor:pointer;flex:none}
.bm-entry .bm-talk-spoiler-hint{margin:2px 0 6px;padding:6px 10px;border-radius:8px;font-size:12px;line-height:1.5;color:var(--bm7-ink-2);background:var(--bm7-surface-2)}
.bm-talk-body>.bm-talk-nav:first-child{position:sticky;top:0;background:var(--ps-paper);z-index:1}
.bm7-root .bm-entry textarea,.bm7-root .bm-entry select{display:block;width:100%;margin:7px 0;font-size:14px!important}
.bm7-root .bm-entry textarea{resize:vertical;min-height:115px;line-height:1.6}
.bm7-root .bm-entry button.bm-talk-spoiler{color:var(--bm7-ink-2)!important;font-weight:400;margin:6px 0}
@media(max-width:370px){.bm7-root .bm-entry .bm-ps-actions button{padding:6px!important;font-size:12px!important}}
@media(prefers-reduced-motion:reduce){.bm7-root .bm-entry,.bm7-root button.bm7-hero-myscore{transition:none!important;animation:none!important}}
`;
