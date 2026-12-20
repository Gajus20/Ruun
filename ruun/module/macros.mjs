import { t } from "./config.mjs";

const TYPES = ["weapon", "spell"];

/** Erster freier Slot, zuerst auf der aktuellen Seite der Schnellleiste. */
function freeSlot() {
  const used = new Set(Object.keys(game.user.hotbar ?? {}).map(Number));
  const page = ui.hotbar?.page ?? 1;
  const order = [
    ...Array.from({ length: 10 }, (_, i) => (page - 1) * 10 + i + 1),
    ...Array.from({ length: 50 }, (_, i) => i + 1)
  ];
  return order.find(s => !used.has(s)) ?? null;
}

export async function ensureMacro(item) {
  const existing = game.macros.find(m => m.flags?.ruun?.itemUuid === item.uuid);
  if (existing) return existing;
  const action = item.type === "weapon" ? "attack" : "castSpell";
  const command = `const item = await fromUuid(${JSON.stringify(item.uuid)});\n`
    + `if (!item?.parent) return ui.notifications.error(${JSON.stringify(t("RUUN.Macro.missing"))});\n`
    + `await item.parent.${action}(item);`;
  return Macro.create({
    name: `${item.parent.name} — ${item.name}`, type: "script", img: item.img, command,
    flags: { ruun: { itemUuid: item.uuid } },
    ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER }
  });
}

/** Legt Waffe oder Zauber als Makro in die Schnellleiste (slot = null: erster freier Slot). */
export async function pinItem(item, slot = null) {
  if (!item?.parent || !TYPES.includes(item.type)) return { macro: null, assigned: false };
  let macro;
  try {
    macro = await ensureMacro(item);
  } catch (err) {
    ui.notifications.error(t("RUUN.Macro.noPermission"));
    return { macro: null, assigned: false };
  }
  const hotbar = game.user.hotbar ?? {};
  const onBar = Object.entries(hotbar).find(([, id]) => id === macro.id);
  if (onBar && slot === null) return { macro, assigned: false, slot: Number(onBar[0]), already: true };
  const target = slot ?? freeSlot();
  if (!target) return { macro, assigned: false, full: true };
  await game.user.assignHotbarMacro(macro, target);
  return { macro, assigned: true, slot: target };
}

export async function pinOne(item) {
  const r = await pinItem(item);
  if (r.assigned) ui.notifications.info(t("RUUN.Macro.added", { name: item.name, slot: r.slot }));
  else if (r.already) ui.notifications.info(t("RUUN.Macro.already", { name: item.name, slot: r.slot }));
  else if (r.full) ui.notifications.warn(t("RUUN.Macro.full"));
}

export async function pinAll(actor, types = TYPES) {
  let added = 0;
  for (const item of actor.items.filter(i => types.includes(i.type))) {
    const r = await pinItem(item);
    if (r.assigned) added++;
    if (r.full) { ui.notifications.warn(t("RUUN.Macro.full")); break; }
  }
  ui.notifications.info(t("RUUN.Macro.addedMany", { n: added }));
}

/** Waffen/Zauber per Drag & Drop auf die Schnellleiste ziehen. */
export function registerMacroHooks() {
  Hooks.on("hotbarDrop", (bar, data, slot) => {
    if (data?.type !== "Item" || !data.uuid) return;
    let item;
    try { item = fromUuidSync(data.uuid); } catch { return; }
    if (!item?.parent || !TYPES.includes(item.type)) return;
    pinItem(item, slot);
    return false;
  });
}

/* ---------------- Allgemeine Makros (Parade, Proben, Rasten ...) ---------------- */

const ACTIONS = {
  parry: a => a.parry(),
  sprint: a => a.sprint(),
  check: a => a.rollAttribute(["mu"]),
  multi: a => a.rollAttribute([], { multi: true }),
  initiative: a => a.rollInitiative({ createCombatants: true }),
  takeDamage: a => a.takeDamage(),
  short: a => a.rest("short"),
  long: a => a.rest("long"),
  night: a => a.rest("night")
};

const GROUP = new Set(["short", "long", "night"]);

export async function runMacro(name) {
  const controlled = (canvas.tokens?.controlled ?? []).map(tok => tok.actor).filter(Boolean);
  // Rasten wirken auf alle ausgewählten Tokens, alles andere auf das erste
  const actors = GROUP.has(name) && controlled.length ? [...new Set(controlled)] : [controlled[0] ?? game.user.character].filter(Boolean);
  if (!actors.length) return ui.notifications.warn(t("RUUN.Macro.noActor"));
  for (const actor of actors) await ACTIONS[name]?.(actor);
}
