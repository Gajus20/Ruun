import { RUUN, t } from "./config.mjs";

/**
 * Zeigt aktive Buffs, Debuffs und das Drachenblut als kleine Plaketten über dem Token, damit niemand
 * dafür ins Charakterblatt schauen muss. Die Anzeige liegt als HTML über der Karte (unabhängig von der Pixi-Version).
 */

const labels = new Map();
let layer = null;

const esc = s => foundry.utils.escapeHTML(String(s));
const sign = n => `${n > 0 ? "+" : "−"}${Math.abs(n)}`;
const shortName = key => t(RUUN.derivedBuffKeys.includes(key) ? `RUUN.DerivedShort.${key}` : `RUUN.AttrShort.${key}`);
const MAX_CHIPS = 4;

/** Plaketten eines Akteurs: Buffs/Debuffs mit Restrunden und temporäre Punkte. */
export function chipsFor(actor) {
  const s = actor?.system;
  if (!s?.buffs) return [];
  const chips = s.buffs.map(b => ({
    cls: b.value < 0 ? "down" : "up",
    text: `${shortName(b.attr)} ${sign(b.value)}`,
    rounds: b.remaining,
    title: `${b.label}: ${shortName(b.attr)} ${sign(b.value)} · ${b.remaining} ${t("RUUN.Sheet.rounds")}`
  }));
  const temp = Math.max(s.lp?.temp ?? 0, s.mp?.temp ?? 0);
  if (s.tempRounds > 0 && temp > 0) {
    chips.push({
      cls: "temp", text: `${t("RUUN.Sheet.tempShort")} +${temp}`, rounds: s.tempRounds,
      title: `${t("RUUN.Sheet.temp")}: LP +${s.lp.temp}, MP +${s.mp.temp} · ${s.tempRounds} ${t("RUUN.Sheet.rounds")}`
    });
  }
  return chips;
}

export function chipsHtml(chips) {
  const shown = chips.slice(0, MAX_CHIPS).map(c =>
    `<span class="bl-chip ${c.cls}" title="${esc(c.title)}">${esc(c.text)}<i>${c.rounds}</i></span>`);
  if (chips.length > MAX_CHIPS) shown.push(`<span class="bl-chip more">+${chips.length - MAX_CHIPS}</span>`);
  return shown.join("");
}

function clear() {
  for (const { el } of labels.values()) el.remove();
  labels.clear();
}

function tick() {
  requestAnimationFrame(tick);
  if (!layer || !canvas?.ready || !canvas.tokens || !game.settings.get("ruun", "buffLabels")) {
    if (labels.size) clear();
    return;
  }
  const view = canvas.app.canvas ?? canvas.app.view;
  const rect = view.getBoundingClientRect(), screen = canvas.app.renderer.screen;
  const seen = new Set();
  for (const token of canvas.tokens.placeables) {
    const chips = token.visible && token.actor ? chipsFor(token.actor) : [];
    if (!chips.length) continue;
    const id = token.document.id;
    seen.add(id);
    let entry = labels.get(id);
    if (!entry) {
      entry = { el: Object.assign(document.createElement("div"), { className: "ruun-buff-label" }), sig: "" };
      layer.append(entry.el);
      labels.set(id, entry);
    }
    const sig = JSON.stringify(chips);
    if (sig !== entry.sig) { entry.sig = sig; entry.el.innerHTML = chipsHtml(chips); }
    const g = canvas.tokens.toGlobal(new PIXI.Point(token.x + token.w / 2, token.y));
    entry.el.style.left = `${rect.left + g.x * rect.width / screen.width}px`;
    entry.el.style.top = `${rect.top + g.y * rect.height / screen.height}px`;
  }
  for (const [id, entry] of labels) {
    if (!seen.has(id)) { entry.el.remove(); labels.delete(id); }
  }
}

export function registerBuffDisplay() {
  layer = Object.assign(document.createElement("div"), { className: "ruun-buff-layer" });
  document.body.append(layer);
  Hooks.on("canvasTearDown", clear);
  tick();
}
