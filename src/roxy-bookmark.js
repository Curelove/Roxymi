// The shrine opens only for a verified local receipt. Ordinary pokes and
// the earlier hundred-tap game remain available without a receipt.
const receipt=require("./support-receipt");
const {cabinet}=require("./support-art");
// The same white shrine charm, reduced to a 24 x 14 pixel silhouette.
// It enters from the miniature shrine above and to the side of the sprite.
const souvenir="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 14" shape-rendering="crispEdges">'+
  '<path fill="#49364f" d="M0 0h6v1h12V0h6v6h-3v1h-2v2h-2v2h-1v3H8v-3H7V9H5V7H3V6H0z"/>'+
  '<path fill="#ede1d7" d="M1 1h5v1h12V1h5v4h-3v1h-2v2h-2v2h-1v3H9v-3H8V8H6V6H4V5H1z"/>'+
  '<path fill="#fffdf4" d="M1 1h4v1h14V1h4v1h-3v1H4V2H1zM2 4h20v1h-3v1h-2v2h-2v2h-1v2h-4v-2H9V8H7V6H5V5H2z"/>'+
  '<path fill="#292542" d="M9 3h2v1h2V3h2v3h-2v1h1v1h-2V6h-1v2h-1V6H9z"/>'+
  '<path fill="#957fb1" d="M11 4h2v1h-2z"/></svg>');
const clamp = (x, min = 0, max = 1) => Math.min(max, Math.max(min, x));
const mix = (a, b, k) => a + (b - a) * k;
function ease(value) {
  const x = clamp(value);
  return x * x * (3 - 2 * x);
}
const arc = x => 4 * x * (1 - x);

function makeTapGate(coord) {
  const times = [];
  return {
    clear() { times.length = 0; },
    tap(now) {
      if (now < (coord.bookmarkRestUntil || 0)) return false;
      while (times.length && now - times[0] > 1650) times.shift();
      times.push(now);
      if (times.length < 5) return false;
      times.length = 0;
      return true;
    },
    // Only a scene which actually started consumes its cooldown, including across remounts.
    started(now) { coord.bookmarkRestUntil = now + 75000; }
  };
}

function hasCustomPortrait(settings) {
  return Object.values(settings?.customMascotPortraits || {}).some(v => String(v || "").trim());
}

// Origin = middle of the character's feet. All measures here are local CSS pixels.
// Prefer a nearby real card. When none is in view, use the mascot's own dock.
function findLedge(bounds, h, panels) {
  let best = null, cost = Infinity;
  for (const rect of panels) {
    const l = Math.max(rect.left, bounds.left) + 32;
    const r = Math.min(rect.right, bounds.right) - 32;
    const y = rect.top - 10;
    if (l > r || y < bounds.top + h * .85 || y > bounds.bottom - 18 || y < -h * 2.05) continue;
    const x = clamp(-1.24 * h, l, r);
    if (x > -.57 * h) continue;
    const price = Math.hypot(x + h * 1.24, (y + h * .61) * .8);
    if (price < cost) { best = { x, y }; cost = price; }
  }
  return best || { x: clamp(-.75 * h, bounds.left + 26, bounds.right - 26), y: -10 };
}

// Keep the sprite and its shadow inside the same pane even when the mouse leaves it.
function constrain(point, bounds, h) {
  return {
    x: clamp(point.x, bounds.left + h * .33, bounds.right - h * .33),
    y: clamp(point.y, bounds.top + h * 1.04, bounds.bottom - 5)
  };
}

function directionOf(dx, dy) {
  // Discrete directions prevent flicker between almost identical tilts.
  const i = (Math.round(Math.atan2(dy, dx) * 3 / Math.PI) + 6) % 6;
  return ["e", "se", "sw", "w", "nw", "ne"][i];
}

function fly(t, h, ledge, top) {
  const start = { x: -.64*h, y: -.96*h };
  if (t < 650) {
    const p = ease((t-100) / 300);
    return { x: start.x, y: start.y + (1 - p)*10, angle: mix(7, -9, p), opacity: p };
  }
  const p = clamp((t - 650) / 1250);
  const crest = Math.max(top + 25, Math.min(start.y, ledge.y) - h * .58);
  const lift = ease(p / .36), drop = clamp((p - .36) / .64);
  const sway = Math.sin(p * Math.PI * 4) * arc(p);
  return {
    x: mix(start.x, ledge.x, ease(p)) + h * .16 * sway,
    y: mix(start.y, crest, lift) + (ledge.y - crest) * drop * drop,
    angle: mix(-9, -3, p) + 27 * sway,
    opacity: 1
  };
}

const BOOKMARK_STYLES = `
.curator-roxy-widget[data-roxy-play] .curator-roxy-pixel-fallback {
  animation:none !important;transition:none !important;
}
.curator-roxy-widget:is([data-roxy-play="pickup"],[data-roxy-play="sigh"],[data-roxy-play="return"]) .curator-roxy-hit-zone {pointer-events:none !important}
.curator-roxy-widget .rx-bookmark {
  position:absolute; z-index:7; left:50%; bottom:0; margin:0 0 -20px -20px;
  width:40px; height:40px; display:grid; place-items:center; pointer-events:none;
  -webkit-touch-callout:none; touch-action:none; user-select:none;
  filter:drop-shadow(0 2px 2px rgba(60,34,23,.27));
}
.curator-roxy-widget[data-roxy-play="land"] .rx-bookmark {cursor:grab; pointer-events:auto}
.curator-roxy-widget[data-roxy-play="chase"] .rx-bookmark {cursor:grabbing; pointer-events:auto}

.rx-bookmark .rx-slip {
  display:block;width:36px;height:21px;image-rendering:pixelated;
  background-position:center;background-repeat:no-repeat;background-size:contain;
  pointer-events:none;
}
.curator-roxy-widget .rx-mini-shrine {
  position:absolute;left:50%;bottom:0;z-index:6;width:54px;height:50px;
  margin:0 0 -25px -27px;pointer-events:none;
  background-position:center;background-repeat:no-repeat;background-size:contain;
  filter:drop-shadow(0 0 8px #ffbd6377);
}
.rx-bookmark-sigh {position:absolute;left:50%;bottom:0;pointer-events:none;z-index:6}
.rx-bookmark-sigh::after {
  content:"";position:absolute;width:11px;height:8px;display:block;background:#f5faff;
  border-radius:55%;box-shadow:-4px -4px #f5faff,-8px 0 #f5faff,6px 3px 0 -2px #f5faff;
  filter:drop-shadow(0 0 1px #7996b5);
}
.curator-roxy-widget[data-roxy-play="blush"] .curator-roxy-pixel-fallback::after {
  content:"";position:absolute;left:50%;top:32%;width:calc(var(--rx-face-unit)*.205);
  height:calc(var(--rx-face-unit)*.05); transform:translate(-53%,-50%);
  background:radial-gradient(ellipse at 17% 50%,#f86b77db,transparent 28%),
             radial-gradient(ellipse at 83% 50%,#f86b77db,transparent 28%);
}
`;

function bindBookmark({ widget, stage, actor, sprite, container, plugin, coord, prepare, pose }) {
  const doc = widget.ownerDocument;
  const win = doc.defaultView;
  const motion = win.matchMedia?.("(prefers-reduced-motion: reduce)");
  const gate = makeTapGate(coord);
  const pane = container.closest(".workspace-leaf-content, .bangumi-score-dashboard-view") || container;
  const mode = () => container.dataset.activeMode;
  const enabled = () => (
    !motion?.matches && container.dataset.bm7Motion !== "off" &&
    container.dataset.bm7MotionTier !== "off" && container.dataset.bm7MotionTier !== "lite" &&
    widget.isConnected && container.isConnected && !doc.hidden &&
    widget.classList.contains("is-pixel-fallback-mode") &&
    !widget.matches(".is-pane-hidden,.is-minimized,.is-narrow-pane-collapsed,.is-runaway,.is-plushie-mode") &&
    plugin.settings.enableRoxy2DMascotMaster !== false && !hasCustomPortrait(plugin.settings) &&
    !coord.isPinballFlying2D && !coord.runaway2D && !coord.plushieState2D
  );
  let cancel = null, lastMode = mode(), attempt = 0;
  function stop() {
    attempt++;
    gate.clear();
    if (cancel) cancel();
  }

  function tap(now, shiftKey) {
    if (lastMode !== mode()) { lastMode = mode(); gate.clear(); }
    if (shiftKey || !enabled()) { gate.clear(); return false; }
    if (cancel || !gate.tap(now)) return false;
    const id = ++attempt, requested=win.performance.now(), sourceMode=mode();
    // Keep the normal fifth-click response when there is no receipt. Never
    // treat a stale or failed verification as permission to play.
    receipt.verified(win).then(ok=>{
      if (!ok || id!==attempt || cancel || !enabled() || mode()!==sourceMode ||
          win.performance.now()-requested>1100) return;
      start(now);
    }).catch(()=>{if(id===attempt)stop()});
    return false;
  }

  function start(now) {
    const box = stage.getBoundingClientRect(), view = pane.getBoundingClientRect();
    const s = box.width / stage.offsetWidth;
    const h = sprite.offsetHeight;
    if (!(s > 0 && Number.isFinite(s)) || !h || (sprite.complete && !sprite.naturalWidth)) return false;
    const left = box.left + box.width / 2, bottom = box.bottom;
    const project = r => ({ left:(r.left-left)/s, right:(r.right-left)/s, top:(r.top-bottom)/s });
    const bounds = project({
      left:Math.max(0, view.left), right:Math.min(win.innerWidth, view.right), top:Math.max(0, view.top)
    });
    bounds.bottom = (Math.min(win.innerHeight, view.bottom) - bottom) / s;
    if (bounds.left > -h || bounds.right < h*.31 || bounds.top > -h*1.4 || bounds.bottom < 0) return false;
    const panels = container.querySelectorAll(".bm7-panel,.bm7-hero,.curator-starter-card,.curator-gallery-grid,.curator-catalog-header");
    const ledge = findLedge(bounds, h, Array.from(panels, el => project(el.getBoundingClientRect())));
    const note = doc.createElement("span"), sigh = doc.createElement("span");
    note.className = "rx-bookmark";
    const slip=note.appendChild(doc.createElement("span"));
    slip.className="rx-slip";
    slip.style.backgroundImage='url("'+souvenir+'")';
    const shrine=doc.createElement("span");
    shrine.className="rx-mini-shrine";
    shrine.setAttribute("aria-hidden","true");
    shrine.style.backgroundImage='url("'+cabinet+'")';
    sigh.className = "rx-bookmark-sigh";
    note.setAttribute("aria-hidden", "true");
    sigh.setAttribute("aria-hidden", "true");
    note.style.opacity = sigh.style.opacity = "0";
    stage.append(shrine,note,sigh);
    actor.style.setProperty("--rx-face-unit", h+"px");
    const rig = container.querySelector(".bm8-roxy-panel-slot")?._bm8RoxyRig;
    const glance = () => rig?.glanceAt?.(note.getBoundingClientRect(), 860);
    const begin = win.performance.now();
    let frame, pid = null, holdAt, moved = false, cursor, startPoint, startPaper;
    let figure = { x:0, y:0 }, paper = ledge, fetchFrom, fetchAt = begin + 3280, shown;
    const initialState = widget.dataset.roxyState;
    const listeners = new win.AbortController();
    const listen = (node, event, fn, capture = false) =>
      node.addEventListener(event, fn, {signal:listeners.signal, capture});
    const release = () => {
      const old = pid;
      pid = null;
      // The browser may already have released the contact at the edge of a window.
      try { if (old !== null && note.hasPointerCapture?.(old)) note.releasePointerCapture(old); } catch (_) {}
    };

    cancel = () => {
      cancel = null;
      listeners.abort();
      release();
      win.cancelAnimationFrame(frame);
      note.remove(); sigh.remove(); shrine.remove();
      delete widget.dataset.roxyPlay;
      delete widget.dataset.roxyDirection;
      actor.style.removeProperty("--rx-face-unit");
      actor.style.transform = "";
      if (widget.isConnected && sprite.style.display !== "none") pose(initialState || "explain");
    };
    const beginFetch = () => {
      release();
      fetchAt = win.performance.now();
    };
    const pos = e => ({ x:(e.clientX-left)/s, y:(e.clientY-bottom)/s });
    listen(note,"pointerdown", e => {
      if (widget.dataset.roxyPlay !== "land" || e.button !== 0 || e.isPrimary === false || pid !== null) return;
      e.preventDefault(); e.stopPropagation();
      pid = e.pointerId;
      try { note.setPointerCapture?.(pid); } catch (_) { return beginFetch(); }
      startPoint = cursor = pos(e);
      startPaper = paper;
      holdAt = win.performance.now();
      fetchAt = Infinity;
    });
    listen(note,"contextmenu", e => e.preventDefault());
    listen(note,"click", e => { e.stopPropagation(); e.preventDefault(); });
    listen(win,"pointermove", e => {
      if (e.pointerId !== pid) return;
      cursor = pos(e);
      const dx = cursor.x - startPoint.x, dy = cursor.y - startPoint.y;
      if (!moved && Math.hypot(dx, dy) < 6) return;
      moved = true;
      paper = {
        x:clamp(startPaper.x + dx, bounds.left + 22, bounds.right - 22),
        y:clamp(startPaper.y + dy, bounds.top + 22, bounds.bottom - 22)
      };
      if (cursor.x < bounds.left || cursor.x > bounds.right || cursor.y < bounds.top || cursor.y > bounds.bottom) beginFetch();
    });
    listen(win,"pointerup", e => { if (e.pointerId === pid) beginFetch(); });
    const abortPointer = e => { if (e.pointerId === pid) stop(); };
    listen(win,"pointercancel", abortPointer);
    listen(note,"lostpointercapture", abortPointer);
    listen(win,"blur", stop);
    listen(win,"resize", stop);
    listen(win,"pagehide", stop);
    listen(doc,"visibilitychange", stop);
    // Independent panes can scroll without disturbing the active scene.
    listen(doc,"scroll", e => {
      if (e.target === doc || e.target === pane || pane.contains(e.target) || e.target.contains?.(pane)) stop();
    }, true);
    listen(doc,"keydown", e => { if (e.key === "Escape") stop(); });
    if (motion?.addEventListener) listen(motion,"change",stop);

    function phase(name, state) {
      if (widget.dataset.roxyPlay !== name) widget.dataset.roxyPlay = name;
      if (state !== shown) { shown = state; pose(state); }
    }
    function place(node, point, angle, opacity = 1) {
      node.style.transform = "translate3d("+point.x+"px,"+point.y+"px,0) rotate("+angle+"deg)";
      node.style.opacity = String(opacity);
    }
    let last = begin, facing = "w";
    function tick(clock) {
      if (!cancel) return;
      if (!enabled() || mode() !== lastMode || !note.isConnected || sprite.style.display === "none") return stop();
      const t = Math.max(clock - begin, 0);
      let lean = 0, flip = false;
      if(t<1150){
        const lift=ease(t/240),fade=1-ease((t-660)/420);
        place(shrine,{x:-h*.64,y:-h*.96+6+8*(1-lift)},0,lift*fade);
      }else if(shrine.isConnected)shrine.remove();
      if (pid !== null && ((!moved && clock - holdAt > 620) || clock - holdAt > 12000)) beginFetch();
      if (t < 1900) {
        phase(t < 650 ? "blush" : "wind", t < 650 ? "surprised" : "panic");
        paper = fly(t, h, ledge, bounds.top);
        if (paper.x < bounds.left + 22) paper.x = bounds.left + 22;
        place(note, paper, paper.angle, paper.opacity);
        lean = t < 650 ? -4 * Math.sin(Math.PI * t/650) : 6 * Math.sin(Math.PI * (t-650)/1250);
      } else if (clock < fetchAt) {
        if (!moved) paper = ledge;
        if (widget.dataset.roxyPlay === "wind") glance();
        if (pid !== null && moved) {
          phase("chase","panic");
          const dx = paper.x - figure.x, dy = paper.y - figure.y + h*.58;
          const distance = Math.hypot(dx,dy);
          const k = clamp((clock-last)*.38 / Math.max(distance,1)) * clamp((distance-h*.34)/(h*.34));
          figure = constrain({ x:figure.x + dx*k, y:figure.y + dy*k }, bounds, h);
          if (distance > h*.35) facing = directionOf(dx,dy);
          if (widget.dataset.roxyDirection !== facing) widget.dataset.roxyDirection = facing;
          flip = facing.includes("e");
          lean = (flip ? 1 : -1) * (facing.length === 1 ? 10 : facing.startsWith("n") ? 4 : 16);
        } else {
          phase("land","warn");
        }
        place(note, paper, moved ? -12 : -3);
      } else {
        const dt = clock - fetchAt;
        if (!fetchFrom) { fetchFrom = figure; glance(); }
        const reach = constrain({ x:paper.x+h*.18, y:paper.y+h*.57 }, bounds, h);
        const hop = ease(dt/475), back = ease((dt-1320)/565);
        figure = constrain({
          x:mix(mix(fetchFrom.x, reach.x, hop), 0, back),
          y:mix(mix(fetchFrom.y, reach.y, hop), 0, back) - h*(.18*arc(hop) + .22*arc(back))
        }, bounds, h);
        lean = -12 * arc(hop) + 8 * arc(back);
        phase(dt < 750 ? "pickup" : dt < 1320 ? "sigh" : "return", dt < 750 ? "explain" : dt < 1320 ? "blocked" : "success");
        const catchUp = ease((dt-305)/190), tuck = ease((dt-540)/225);
        place(note, {
          x:mix(paper.x, figure.x - h*(.16-.16*tuck), catchUp),
          y:mix(paper.y, figure.y - h*(.65+.065*tuck), catchUp)
        }, mix(moved ? -12 : -3, -14, catchUp), 1 - tuck);
        const breath = clamp((dt-750)/540);
        place(sigh, { x:figure.x-h*(.185 + .17*breath), y:figure.y-h*(.645+.07*breath) }, 0, arc(breath));
        if (dt >= 1885) return stop();
      }
      actor.style.transform = "translate3d("+figure.x+"px,"+figure.y+"px,0) rotate("+lean+"deg) scaleX("+(flip ? -1 : 1)+")";
      last = clock;
      frame = win.requestAnimationFrame(tick);
    }
    gate.started(now);
    prepare();
    tick(begin);
    return true;
  }
  return { stop, tap, busy:() => !!cancel };
}

module.exports = { bindBookmark, BOOKMARK_STYLES, makeTapGate, findLedge, constrain, directionOf, fly, hasCustomPortrait };
