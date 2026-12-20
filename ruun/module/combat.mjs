import { t } from "./config.mjs";
import { askDialog, field } from "./chat.mjs";

const initiativeTasks = new Map();
const ENCOUNTERS_SETTING = "encounters";

async function saveEncounter() {
  if (!game.user.isGM) return;
  const scene = canvas.scene, combat = game.combat;
  if (!scene || !combat || combat.scene?.id !== scene.id) {
    return ui.notifications.warn(t("RUUN.Combat.encounterNoCombat"));
  }
  const tokens = combat.combatants.filter(c => c.tokenId && scene.tokens.get(c.tokenId));
  if (!tokens.length) return ui.notifications.warn(t("RUUN.Combat.encounterNoTokens"));
  const result = await askDialog({
    title: t("RUUN.Combat.saveEncounter"),
    content: field(t("RUUN.Combat.encounterName"), '<input type="text" name="name" required>')
  });
  const name = result?.name?.trim();
  if (!name) return;
  const encounters = game.settings.get("ruun", ENCOUNTERS_SETTING) ?? [];
  const index = encounters.findIndex(encounter => encounter.name.toLocaleLowerCase() === name.toLocaleLowerCase());
  if (index >= 0) {
    const replace = await foundry.applications.api.DialogV2.confirm({
      window: { title: t("RUUN.Combat.saveEncounter") },
      content: `<p>${t("RUUN.Combat.replaceEncounter", { name: foundry.utils.escapeHTML(name) })}</p>`,
      rejectClose: false
    });
    if (!replace) return;
  }
  const encounter = {
    id: foundry.utils.randomID(), name, sceneId: scene.id,
    combatants: tokens.map(c => ({
      tokenId: c.tokenId, actorId: c.actorId, initiative: c.initiative, defeated: c.defeated,
      buffs: c.actor?.system.buffs?.map(buff => ({ ...buff })) ?? []
    }))
  };
  if (index >= 0) encounters[index] = encounter;
  else encounters.push(encounter);
  await game.settings.set("ruun", ENCOUNTERS_SETTING, encounters);
  ui.notifications.info(t("RUUN.Combat.encounterSaved", { name }));
}

async function loadEncounter() {
  if (!game.user.isGM) return;
  const scene = canvas.scene;
  if (!scene) return ui.notifications.warn(t("RUUN.Warn.canvasUnavailable"));
  const encounters = game.settings.get("ruun", ENCOUNTERS_SETTING) ?? [];
  if (!encounters.length) return ui.notifications.warn(t("RUUN.Combat.noEncounters"));
  const result = await askDialog({
    title: t("RUUN.Combat.loadEncounter"),
    content: field(t("RUUN.Combat.loadEncounter"), `<select name="id" required>${encounters.map(encounter =>
      `<option value="${foundry.utils.escapeHTML(encounter.id)}">${foundry.utils.escapeHTML(encounter.name)}</option>`
    ).join("")}</select>`)
  });
  const encounter = encounters.find(entry => entry.id === result?.id);
  if (!encounter) return;
  if (encounter.sceneId !== scene.id) {
    return ui.notifications.warn(t("RUUN.Combat.encounterWrongScene", { name: encounter.name }));
  }
  const restoreEffects = await foundry.applications.api.DialogV2.confirm({
    window: { title: t("RUUN.Combat.loadEncounter") },
    content: `<p>${t("RUUN.Combat.restoreEncounterEffects")}</p>`,
    rejectClose: false
  });
  if (!restoreEffects) return;
  const available = encounter.combatants.filter(entry => scene.tokens.get(entry.tokenId));
  if (!available.length) return ui.notifications.warn(t("RUUN.Combat.encounterNoTokens"));

  let combat = game.combat?.scene?.id === scene.id ? game.combat : null;
  combat ??= await Combat.create({ scene: scene.id, active: true });
  const existing = new Map(combat.combatants.map(entry => [entry.tokenId, entry]));
  const added = available.filter(entry => !existing.has(entry.tokenId));
  for (const entry of available) {
    const combatant = existing.get(entry.tokenId);
    if (combatant) await combatant.update({ initiative: entry.initiative, defeated: entry.defeated });
  }
  if (added.length) {
    await combat.createEmbeddedDocuments("Combatant", added.map(entry => ({
      sceneId: scene.id, tokenId: entry.tokenId, actorId: entry.actorId,
      initiative: entry.initiative, defeated: entry.defeated
    })));
  }
  const restoredActors = new Set();
  for (const entry of available) {
    if (restoredActors.has(entry.actorId)) continue;
    restoredActors.add(entry.actorId);
    const actor = scene.tokens.get(entry.tokenId)?.actor;
    if (!actor || !Array.isArray(entry.buffs)) continue;
    await actor.update({ "system.buffs": entry.buffs.map(buff => ({ ...buff })) });
    await actor._syncBuffEffects?.();
  }
  ui.notifications.info(t("RUUN.Combat.encounterLoaded", { name: encounter.name, count: added.length }));
}

async function ensureInitiative(combat) {
  if (!game.user.isActiveGM) return;
  const id = combat.id ?? combat.uuid;
  if (initiativeTasks.has(id)) return initiativeTasks.get(id);
  const task = (async () => {
    const pending = combat.combatants.filter(c => c.initiative === null || c.initiative === undefined);
    if (pending.length) await combat.rollInitiative(pending.map(c => c.id), { updateTurn: false });
    if (combat.started && combat.combatants.length) {
      await combat.update({ turn: 0 });
    }
  })();
  initiativeTasks.set(id, task);
  try {
    await task;
  } finally {
    initiativeTasks.delete(id);
  }
}

/** Zu Beginn jeder Runde: 2 Aktionen + 1 Reaktion, Bewegung zurücksetzen, Buffs laufen eine Runde herunter. */
async function onUpdateCombat(combat, changes) {
  if (!game.user.isActiveGM) return;
  if (changes.started === true && combat.started) await ensureInitiative(combat);
  if (!("round" in changes) || combat.round < 1) return;
  const done = new Set();
  for (const c of combat.combatants) {
    const actor = c.actor;
    if (!actor || done.has(actor.uuid)) continue;
    done.add(actor.uuid);
    await actor.resetRound();
    if (changes.round > 1) await actor.tickBuffs();
  }
}

const pipHtml = (kind, max, value) =>
  Array.from({ length: max }, (_, i) =>
    `<span class="pip ${kind}${i < value ? " full" : ""}" data-kind="${kind}" data-index="${i}"></span>`).join("");

/** Fügt jedem Kampfteilnehmer im Tracker Aktions-/Reaktionspunkte hinzu. */
function onRenderTracker(app, html) {
  const root = html instanceof HTMLElement ? html : html[0];
  if (!root) return;
  if (game.user.isGM && !root.querySelector(".ruun-encounter-controls")) {
    const header = root.querySelector(".directory-header .header-actions")
      ?? root.querySelector(".header-actions")
      ?? root.querySelector(".directory-header")
      ?? root.querySelector(".combat-tracker-header")
      ?? root;
    if (header) {
      const controls = document.createElement("div");
      controls.className = "ruun-encounter-controls";
      controls.innerHTML = `<button type="button" data-ruun-encounter="save">${t("RUUN.Combat.saveEncounter")}</button><button type="button" data-ruun-encounter="load">${t("RUUN.Combat.loadEncounter")}</button>`;
      controls.querySelector('[data-ruun-encounter="save"]').addEventListener("click", saveEncounter);
      controls.querySelector('[data-ruun-encounter="load"]').addEventListener("click", loadEncounter);
      header.append(controls);
    }
  }
  root.querySelectorAll("li.combatant").forEach(li => {
    const combatant = game.combat?.combatants.get(li.dataset.combatantId);
    const actor = combatant?.actor;
    if (!actor?.system?.actions || li.querySelector(".ruun-pips")) return;
    const wrap = document.createElement("div");
    wrap.className = "ruun-pips";
    wrap.title = t("RUUN.Combat.pipsHint");
    wrap.innerHTML = pipHtml("actions", actor.system.actions.max, actor.system.actions.value)
      + pipHtml("reactions", actor.system.reactions.max, actor.system.reactions.value)
      + `<span class="move-count" title="${t("RUUN.Move.hint")}">${actor.system.moved}/${actor.system.derived.moveLimit} m</span>`;
    (li.querySelector(".token-name") ?? li).append(wrap);
    wrap.addEventListener("click", ev => {
      const pip = ev.target.closest(".pip");
      if (!pip || !actor.isOwner) return;
      ev.stopPropagation();
      const kind = pip.dataset.kind, i = Number(pip.dataset.index);
      const cur = actor.system[kind].value;
      actor.update({ [`system.${kind}.value`]: i < cur ? i : i + 1 });
    });
  });
}

export function registerCombatHooks() {
  Hooks.on("updateCombat", onUpdateCombat);
  Hooks.on("combatStart", ensureInitiative);
  Hooks.on("renderCombatTracker", onRenderTracker);
  Hooks.on("updateActor", (actor, changes) => {
    const s = changes.system;
    if (s?.actions || s?.reactions || s?.moved !== undefined || s?.sprinted !== undefined) ui.combat?.render();
  });
}
