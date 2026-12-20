import { t } from "./config.mjs";

/** Zu Beginn jeder Runde: 2 Aktionen + 1 Reaktion, Bewegung zurücksetzen, Buffs laufen eine Runde herunter. */
async function onUpdateCombat(combat, changes) {
  if (!game.user.isActiveGM) return;
  if (changes.started === true && combat.started) {
    const pending = combat.combatants.filter(c => c.initiative === null || c.initiative === undefined);
    if (pending.length) await combat.rollInitiative(pending.map(c => c.id), { updateTurn: true });
  }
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
  Hooks.on("renderCombatTracker", onRenderTracker);
  Hooks.on("updateActor", (actor, changes) => {
    const s = changes.system;
    if (s?.actions || s?.reactions || s?.moved !== undefined || s?.sprinted !== undefined) ui.combat?.render();
  });
}
