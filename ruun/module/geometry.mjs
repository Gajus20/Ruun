/** Abstände zwischen Tokens (Regelwerk: Nahkampf 1 m, Fernkampf 100 m). Eine Rasterzelle entspricht 1 m. */

import { t } from "./config.mjs";

const unit = () => canvas.grid?.distance || 1;
const targetMarkers = new Map();
let targetMarkerTimer = null;

export const sceneReady = () => !!(canvas?.ready && canvas.scene);

function clearTargetMarkers() {
  clearTimeout(targetMarkerTimer);
  targetMarkerTimer = null;
  for (const [token, marker] of targetMarkers) {
    marker.parent?.removeChild(marker);
    marker.destroy();
  }
  targetMarkers.clear();
}

function showTargetNumber(token, number) {
  const marker = new PIXI.Text(String(number), {
    fontFamily: "Arial",
    fontSize: 24,
    fontWeight: "bold",
    fill: "#ffffff",
    stroke: "#111111",
    strokeThickness: 5
  });
  marker.anchor.set(0.5);
  marker.position.set(token.w / 2, -10);
  marker.zIndex = 1000;
  marker.eventMode = "none";
  token.addChild(marker);
  targetMarkers.set(token, marker);
}

/** Token-Dokument eines Akteurs auf der aktuellen Szene. */
export function tokenDocOf(actor) {
  if (!actor || !sceneReady()) return null;
  if (actor.token?.parent === canvas.scene) return actor.token;
  return (actor.getActiveTokens?.(false, true) ?? []).find(d => d.parent === canvas.scene) ?? null;
}

export function centerAt(doc, x = doc.x, y = doc.y) {
  const size = canvas.grid.size;
  return { x: x + (doc.width * size) / 2, y: y + (doc.height * size) / 2 };
}

/** Abstand zwischen den Rändern zweier Tokens in Metern. posA ersetzt optional die Position von a. */
export function edgeDistance(a, b, posA = null) {
  if (!sceneReady() || !a || !b) return null;
  const ca = centerAt(a, posA?.x ?? a.x, posA?.y ?? a.y);
  const cb = centerAt(b);
  const raw = canvas.grid.measurePath([ca, cb]).distance;
  const slack = Math.max(0, ((a.width + b.width) / 2 - 1) * unit());
  return Math.max(0, raw - slack);
}

/** Nahkampfreichweite = ein Feld (inklusive Diagonale). */
export const meleeReach = () => unit() * 1.5;
export const inMelee = d => d !== null && d !== undefined && d <= meleeReach() + 0.001;

export function distanceBetween(actorA, actorB) {
  const a = tokenDocOf(actorA), b = tokenDocOf(actorB);
  return a && b ? edgeDistance(a, b) : null;
}

/** Alle Tokens der Szene innerhalb von reach (Zahl in Metern oder "melee"), die der Filter zulässt. */
export function tokensWithin(doc, reach, filter = () => true) {
  if (!sceneReady() || !doc) return [];
  const limit = reach === "melee" ? meleeReach() : reach;
  return canvas.scene.tokens.contents.filter(o => {
    if (o.id === doc.id || !o.actor || !filter(o)) return false;
    const d = edgeDistance(o, doc);
    return d !== null && d <= limit + 0.001;
  });
}

/** Kleine Anzeige beim Zielwählen: Reichweitenring, Flächenvorschau, Sprungring und Entfernung am Mauszeiger. */
function createPreview({ origin, reach, radius, hop, color, kind }) {
  const make = cls => Object.assign(document.createElement("div"), { className: cls });
  const layer = make("ruun-picker-layer");
  const ring = origin && reach !== null ? make("ruun-pick-ring") : null;
  const area = kind === "point" && radius ? make("ruun-pick-area") : null;
  const hopRing = kind === "sequence" && hop ? make("ruun-pick-ring hop") : null;
  const label = make("ruun-pick-label");
  area?.style.setProperty("--pick-color", color);
  layer.append(...[ring, area, hopRing, label].filter(Boolean));
  document.body.append(layer);
  const state = { client: null, point: null, selected: [], hovered: null, raf: 0 };

  const rect = () => (canvas.app.canvas ?? canvas.app.view).getBoundingClientRect();
  const toClient = p => {
    const g = canvas.tokens.toGlobal(new PIXI.Point(p.x, p.y)), r = rect(), screen = canvas.app.renderer.screen;
    return { x: r.left + g.x * r.width / screen.width, y: r.top + g.y * r.height / screen.height };
  };
  const pxPerMeter = () => (canvas.grid.size / (canvas.grid.distance || 1)) * canvas.stage.scale.x
    * (rect().width / canvas.app.renderer.screen.width);
  const place = (node, center, meters) => {
    const c = toClient(center), d = 2 * meters * pxPerMeter();
    Object.assign(node.style, { left: `${c.x}px`, top: `${c.y}px`, width: `${d}px`, height: `${d}px` });
  };

  const tick = () => {
    if (ring) place(ring, centerAt(origin), reach === "melee" ? meleeReach() : reach);
    if (area) { area.hidden = !state.point; if (state.point) place(area, state.point, radius); }
    if (hopRing) {
      const last = state.selected.at(-1);
      hopRing.hidden = !last;
      if (last) place(hopRing, centerAt(last.token), hop);
    }
    const doc = state.hovered;
    label.hidden = !(doc && state.client);
    if (doc && state.client) {
      const d = origin && doc.id !== origin.id ? edgeDistance(origin, doc) : null;
      label.textContent = d === null ? doc.name : `${doc.name} · ${Math.round(d * 10) / 10} m`;
      Object.assign(label.style, { left: `${state.client.x + 16}px`, top: `${state.client.y + 16}px` });
    }
    state.raf = requestAnimationFrame(tick);
  };
  tick();
  return { state, destroy() { cancelAnimationFrame(state.raf); layer.remove(); } };
}

/**
 * Zielwahl per Linksklick. kind: "single" (ein Token), "point" (Punkt für Flächen), "sequence" (Tokens in Reihenfolge, Enter bestätigt).
 * actor/reach/hop: Reichweite wird schon beim Klick geprüft (reach: Meter, "melee" oder null), hop: Sprungweite zum vorherigen Ziel.
 */
function pickCanvas({ kind, max = 1, prompt, actor = null, reach = null, hop = null, radius = 0, color = "#78a6d8" }) {
  if (!sceneReady() || !canvas.tokens || !canvas.stage) {
    ui.notifications.warn(t("RUUN.Warn.canvasUnavailable"));
    return Promise.resolve(null);
  }
  clearTargetMarkers();
  ui.notifications.info(prompt);
  const origin = actor ? tokenDocOf(actor) : null;
  const preview = createPreview({ origin, reach, radius, hop, color, kind });
  return new Promise(resolve => {
    const selected = preview.state.selected;
    const view = canvas.app?.canvas ?? canvas.app?.view ?? canvas.app?.renderer?.view;
    const round = n => Math.round(n * 10) / 10;
    const toCanvas = event => {
      const rect = view.getBoundingClientRect();
      const screen = canvas.app.renderer.screen;
      return canvas.tokens.toLocal(new PIXI.Point(
        (event.clientX - rect.left) * screen.width / rect.width,
        (event.clientY - rect.top) * screen.height / rect.height
      ));
    };
    const tokenAt = point => {
      const size = canvas.grid.size;
      return [...canvas.tokens.placeables].reverse().find(token => {
        const doc = token.document;
        return doc.actor && !doc.hidden && !doc.actor.statuses?.has("dead")
          && point.x >= doc.x && point.x <= doc.x + doc.width * size
          && point.y >= doc.y && point.y <= doc.y + doc.height * size;
      });
    };
    const reachProblem = doc => {
      if (!origin || reach === null || doc.id === origin.id) return null;
      const d = edgeDistance(origin, doc);
      if (d === null || (reach === "melee" ? inMelee(d) : d <= reach)) return null;
      return t("RUUN.Pick.outOfReach", { name: doc.name, dist: round(d), reach: reach === "melee" ? t("RUUN.Pick.melee") : `${reach} m` });
    };
    const hopProblem = doc => {
      if (hop === null || !selected.length) return null;
      const prev = selected.at(-1).token;
      const d = edgeDistance(prev, doc);
      if (d === null || d <= hop + 0.5) return null;
      return t("RUUN.Pick.outOfHop", { name: doc.name, prev: prev.name, dist: round(d), hop });
    };
    const redrawMarkers = () => {
      clearTargetMarkers();
      selected.forEach((entry, i) => entry.token.object && showTargetNumber(entry.token.object, i + 1));
    };
    const pickToken = token => {
      const doc = token?.document;
      if (!doc?.actor || doc.hidden || doc.actor.statuses?.has("dead")) return;
      const problem = (kind === "sequence" && selected.length) ? hopProblem(doc) : reachProblem(doc);
      if (problem) return ui.notifications.warn(problem);
      const target = { token: doc, actor: doc.actor };
      if (kind === "single") return finish(target);
      if (selected.some(entry => entry.token.id === target.token.id) || selected.length >= max) return;
      selected.push(target);
      redrawMarkers();
      ui.notifications.info(t("RUUN.Dialog.selectedTargetCount", {
        n: selected.length, name: target.token.name ?? target.actor.name, max
      }));
    };
    const onTokenClick = token => {
      if (kind !== "point") pickToken(token);
    };
    const finish = value => {
      Hooks.off("clickLeftToken", onTokenClick);
      view?.removeEventListener("pointerdown", onPointerDown, true);
      view?.removeEventListener("pointermove", onPointerMove, true);
      document.removeEventListener("keydown", onKeyDown, true);
      Hooks.off("canvasTearDown", onTearDown);
      preview.destroy();
      if (kind === "sequence" && selected.length) {
        targetMarkerTimer = setTimeout(clearTargetMarkers, 30000);
      } else {
        clearTargetMarkers();
      }
      resolve(value);
    };
    const onTearDown = () => finish(null);
    const swallow = event => { event.preventDefault(); event.stopPropagation(); event.stopImmediatePropagation(); };
    const onKeyDown = event => {
      if (event.key === "Escape") {
        swallow(event);                       // verhindert, dass Foundry zusätzlich das Hauptmenü öffnet
        finish(null);
      } else if (kind === "sequence" && event.key === "Enter" && selected.length) {
        swallow(event);
        finish([...selected]);
      } else if (kind === "sequence" && ["Backspace", "Delete"].includes(event.key) && selected.length) {
        swallow(event);
        selected.pop();
        redrawMarkers();
      }
    };
    const onPointerMove = event => {
      const point = toCanvas(event);
      preview.state.client = { x: event.clientX, y: event.clientY };
      preview.state.point = point;
      preview.state.hovered = kind === "point" ? null : (tokenAt(point)?.document ?? null);
    };
    const onPointerDown = event => {
      if (event.button !== 0 || !view) return;
      const point = toCanvas(event);
      if (kind === "point") {
        swallow(event);
        if (origin && reach !== null) {
          const d = distanceToPoint(actor, point);
          if (d !== null && !(reach === "melee" ? inMelee(d) : d <= reach)) {
            return ui.notifications.warn(t("RUUN.Pick.pointOutOfReach", { dist: round(d), reach: reach === "melee" ? t("RUUN.Pick.melee") : `${reach} m` }));
          }
        }
        return finish({ x: point.x, y: point.y });
      }
      const placeable = tokenAt(point);
      if (!placeable) return;
      swallow(event);
      pickToken(placeable);
    };
    Hooks.on("clickLeftToken", onTokenClick);
    view?.addEventListener("pointerdown", onPointerDown, true);
    view?.addEventListener("pointermove", onPointerMove, true);
    document.addEventListener("keydown", onKeyDown, true);
    Hooks.once("canvasTearDown", onTearDown);
  });
}

export const pickTarget = (prompt, opts = {}) => pickCanvas({ kind: "single", prompt, ...opts });
export const pickPoint = (prompt, opts = {}) => pickCanvas({ kind: "point", prompt, ...opts });
export const pickOrderedTargets = (max, prompt, opts = {}) => pickCanvas({ kind: "sequence", max, prompt, ...opts });

/** Alle nicht verborgenen Tokens, deren Mittelpunkt innerhalb eines Kreisbereichs liegt. */
export function tokensWithinPoint(point, radius, filter = () => true) {
  if (!sceneReady() || !point) return [];
  return canvas.scene.tokens.contents.filter(doc => {
    if (!doc.actor || doc.hidden || !filter(doc)) return false;
    const center = centerAt(doc);
    const distance = canvas.grid.measurePath([point, center]).distance;
    return distance <= radius + 0.001;
  });
}

/** Entfernung von einer Canvas-Position zum Mittelpunkt des Akteur-Tokens. */
export function distanceToPoint(actor, point) {
  const doc = tokenDocOf(actor);
  if (!doc || !point) return null;
  return canvas.grid.measurePath([centerAt(doc), point]).distance;
}

/** Messung einer Strecke zwischen zwei Positionen eines Tokens (für die Bewegungszählung). */
export function pathDistance(doc, from, to) {
  if (!sceneReady()) return 0;
  return canvas.grid.measurePath([centerAt(doc, from.x, from.y), centerAt(doc, to.x, to.y)]).distance;
}

/** Kreisförmige Vorlage kurz anzeigen (Flächenzauber). */
export async function flashTemplate(center, radius, color = "#78a6d8", ms = 4000) {
  try {
    if (!sceneReady()) return;
    const [doc] = await canvas.scene.createEmbeddedDocuments("MeasuredTemplate", [{
      t: "circle", user: game.user.id, x: center.x, y: center.y, distance: radius, direction: 0,
      fillColor: color, borderColor: "#ffffff"
    }]);
    const timer = setTimeout(() => doc?.delete().catch(() => {}), ms);
    return async () => {
      clearTimeout(timer);
      if (doc?.parent) await doc.delete();
    };
  } catch (err) {
    console.warn("Ruun | Vorlage konnte nicht angezeigt werden", err);
  }
}
