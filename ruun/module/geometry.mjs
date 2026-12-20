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

function pickCanvas({ kind, max = 1, prompt }) {
  if (!sceneReady() || !canvas.tokens || !canvas.stage) {
    ui.notifications.warn(t("RUUN.Warn.canvasUnavailable"));
    return Promise.resolve(null);
  }
  clearTargetMarkers();
  ui.notifications.info(prompt);
  return new Promise(resolve => {
    const selected = [];
    const view = canvas.app?.view ?? canvas.app?.canvas ?? canvas.app?.renderer?.view;
    const pickToken = token => {
      const doc = token?.document;
      if (!doc?.actor || doc.hidden || doc.actor.statuses?.has("dead")) return;
      const target = { token: doc, actor: doc.actor };
      if (kind === "single") return finish(target);
      if (selected.some(entry => entry.token.id === target.token.id) || selected.length >= max) return;
      selected.push(target);
      showTargetNumber(token, selected.length);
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
      document.removeEventListener("keydown", onKeyDown, true);
      Hooks.off("canvasTearDown", onTearDown);
      if (kind === "sequence" && selected.length) {
        targetMarkerTimer = setTimeout(clearTargetMarkers, 30000);
      } else {
        clearTargetMarkers();
      }
      resolve(value);
    };
    const onTearDown = () => finish(null);
    const onKeyDown = event => {
      if (event.key === "Escape") {
        event.preventDefault();
        finish(null);
      } else if (kind === "sequence" && event.key === "Enter" && selected.length) {
        event.preventDefault();
        finish([...selected]);
      }
    };
    const onPointerDown = event => {
      if (event.button !== 0 || !view) return;
      const rect = view.getBoundingClientRect();
      const screen = canvas.app.renderer.screen;
      const global = new PIXI.Point(
        (event.clientX - rect.left) * screen.width / rect.width,
        (event.clientY - rect.top) * screen.height / rect.height
      );
      const point = canvas.tokens.toLocal(global);
      if (kind === "point") {
        event.preventDefault();
        event.stopImmediatePropagation();
        return finish({ x: point.x, y: point.y });
      }
      const size = canvas.grid.size;
      const placeable = [...canvas.tokens.placeables].reverse().find(token => {
        const doc = token.document;
        return doc.actor && !doc.hidden && !doc.actor.statuses?.has("dead")
          && point.x >= doc.x && point.x <= doc.x + doc.width * size
          && point.y >= doc.y && point.y <= doc.y + doc.height * size;
      });
      if (!placeable) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      pickToken(placeable);
    };
    Hooks.on("clickLeftToken", onTokenClick);
    view?.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown, true);
    Hooks.once("canvasTearDown", onTearDown);
  });
}

export const pickTarget = prompt => pickCanvas({ kind: "single", prompt });
export const pickPoint = prompt => pickCanvas({ kind: "point", prompt });
export const pickOrderedTargets = (max, prompt) => pickCanvas({ kind: "sequence", max, prompt });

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
