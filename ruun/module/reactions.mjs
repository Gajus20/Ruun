import { t } from "./config.mjs";
import * as C from "./chat.mjs";
import * as G from "./geometry.mjs";

/** Reaktionen und Bewegung: Gelegenheitsangriffe, Elf-Finte, Tiefling-Vergeltungsfeuer, Bewegungszählung. */

const positions = new Map();
const isDead = a => !!a?.statuses?.has("dead");
const equippedWeapons = (actor, ranged) => actor.items.filter(i => i.type === "weapon" && i.system.equipped
  && (ranged === undefined || i.system.ranged === ranged));
const targetOf = actor => ({ token: G.tokenDocOf(actor), actor });
const inCombat = tokenDoc => game.combat?.started && game.combat.combatants.some(c => c.tokenId === tokenDoc.id);

/* ---------------------------- Bewegung ---------------------------- */

async function onTokenMoved(doc, from, to) {
  const actor = doc.actor;
  if (!actor || !inCombat(doc)) return;
  if (game.settings.get("ruun", "trackMovement")) {
    const dist = G.pathDistance(doc, from, to);
    if (dist > 0.01) await actor.addMovement(dist);
  }
  if (game.settings.get("ruun", "autoOpportunity")) await checkOpportunity(doc, from);
}

/** Verlässt ein Token die Nahkampfreichweite eines Gegners, wird diesem ein Gelegenheitsangriff angeboten. */
async function checkOpportunity(doc, from) {
  const actor = doc.actor;
  if (actor.system.volk === "elf") return; // Elfen können nicht Ziel von Gelegenheitsangriffen werden
  const mine = C.dispositionOf(actor);
  for (const other of canvas.scene.tokens) {
    const oa = other.actor;
    if (!oa || other.id === doc.id || other.hidden || isDead(oa) || !inCombat(other)) continue;
    if (C.dispositionOf(oa) === mine) continue;
    if (game.settings.get("ruun", "autoActions") && oa.system.reactions.value <= 0) continue;
    const weapons = equippedWeapons(oa, false);
    if (!weapons.length) continue;
    const before = G.edgeDistance(doc, other, from);
    const after = G.edgeDistance(doc, other);
    if (!(G.inMelee(before) && !G.inMelee(after))) continue;
    await C.promptReaction(C.ownerOf(oa), {
      kind: "opportunity", attackerUuid: oa.uuid, targetUuid: actor.uuid,
      weapons: weapons.map(w => ({ id: w.id, name: w.name }))
    });
  }
}

C.registerReaction("opportunity", async ({ attackerUuid, targetUuid, weapons }) => {
  const attacker = await C.resolveActor(attackerUuid), target = await C.resolveActor(targetUuid);
  if (!attacker || !target || isDead(attacker)) return;
  const id = await C.askChoice({
    title: t("RUUN.Reaction.opportunityTitle"),
    content: `<p>${t("RUUN.Reaction.opportunity", { target: target.name, attacker: attacker.name })}</p>`,
    choices: weapons.map(w => ({ id: w.id, label: w.name })), no: t("RUUN.Reaction.no")
  });
  const weapon = id && attacker.items.get(id);
  if (weapon) await attacker.attack(weapon, { target: targetOf(target), preset: { opportunity: true } });
});

/* ---------------------- Elf: Finte nach einem Fehlangriff ---------------------- */

Hooks.on("ruunCardPosted", async (message, card) => {
  if (card.kind !== "attack" || !game.settings.get("ruun", "reactionOffers")) return;
  const attacker = await C.resolveActor(card.actorUuid);
  if (!attacker) return;
  const seen = new Set();
  for (const tg of card.targets ?? []) {
    if (tg.outcome !== "miss" || seen.has(tg.actorUuid)) continue;
    seen.add(tg.actorUuid);
    const elf = await C.resolveActor(tg.actorUuid);
    if (!elf || elf.system.volk !== "elf" || isDead(elf) || elf.system.derived.abilityLeft <= 0) continue;
    if (C.isAlly(elf, attacker) || (elf.combatant && elf.system.reactions.value <= 0)) continue;
    const weapons = equippedWeapons(elf);
    if (!weapons.length) continue;
    await C.promptReaction(C.ownerOf(elf), {
      kind: "finte", elfUuid: elf.uuid, attackerUuid: attacker.uuid, weapons: weapons.map(w => ({ id: w.id, name: w.name }))
    });
  }
});

C.registerReaction("finte", async ({ elfUuid, attackerUuid, weapons }) => {
  const elf = await C.resolveActor(elfUuid), attacker = await C.resolveActor(attackerUuid);
  if (!elf || !attacker || elf.system.derived.abilityLeft <= 0) return;
  const id = await C.askChoice({
    title: t("RUUN.Ability.elf.title"),
    content: `<p>${t("RUUN.Reaction.finte", { name: elf.name, attacker: attacker.name })}</p>`,
    choices: weapons.map(w => ({ id: w.id, label: w.name })), no: t("RUUN.Reaction.no")
  });
  const weapon = id && elf.items.get(id);
  if (weapon) await elf.attack(weapon, { target: targetOf(attacker), preset: { finte: true } });
});

/* ------------- Tiefling: Vergeltungsfeuer, wenn er getroffen wurde ------------- */

Hooks.on("ruunApplied", async ({ card, actor, effect }) => {
  if (effect?.type !== "damage" || actor.system.volk !== "tiefling" || !game.settings.get("ruun", "reactionOffers")) return;
  if (isDead(actor) || actor.system.derived.abilityLeft <= 0) return;
  if (actor.combatant && actor.system.reactions.value <= 0) return;
  const attacker = await C.resolveActor(card.actorUuid);
  if (!attacker || attacker === actor || isDead(attacker)) return;
  await C.promptReaction(C.ownerOf(actor), { kind: "vergeltung", actorUuid: actor.uuid, attackerUuid: attacker.uuid });
});

C.registerReaction("vergeltung", async ({ actorUuid, attackerUuid }) => {
  const actor = await C.resolveActor(actorUuid), attacker = await C.resolveActor(attackerUuid);
  if (!actor || !attacker || actor.system.derived.abilityLeft <= 0) return;
  const yes = await C.askLocal({
    title: t("RUUN.Ability.tiefling.title"),
    content: `<p>${t("RUUN.Reaction.vergeltung", { name: actor.name, attacker: attacker.name })}</p>`,
    yes: t("RUUN.Ability.tiefling.title"), no: t("RUUN.Reaction.no"), icon: "fa-solid fa-fire"
  });
  if (yes) await actor.vergeltungsfeuer([targetOf(attacker)]);
});

/* ----------------------------- Hooks ----------------------------- */

function rememberPositions() {
  if (!G.sceneReady()) return;
  for (const tok of canvas.scene.tokens) positions.set(tok.id, { x: tok.x, y: tok.y });
}

function onTokenUpdate(doc, changes, options, userId) {
  if (!("x" in changes) && !("y" in changes)) return;
  const from = positions.get(doc.id);
  const to = { x: doc.x, y: doc.y };
  positions.set(doc.id, to);
  if (userId !== game.user.id || !from || doc.parent !== canvas.scene) return;
  if (from.x === to.x && from.y === to.y) return;
  onTokenMoved(doc, from, to).catch(err => console.warn("Ruun | Bewegung", err));
}

/** Schmerzstufe als Token-Symbol nachführen. */
function onActorUpdate(actor, changes, options, userId) {
  const s = changes.system;
  if (userId !== game.user.id || !s || !actor.system?.derived) return;
  if (s.lp || s.attributes || s.level || s.bonus || s.overrides) actor._syncPainEffect?.();
}

/** Nach dem Kampf enden alle Kampfeffekte (Buffs, Debuffs, Drachenblut). */
async function onDeleteCombat(combat) {
  if (!game.user.isActiveGM) return;
  const done = new Set();
  for (const c of combat.combatants) {
    const actor = c.actor;
    if (!actor || done.has(actor.uuid)) continue;
    done.add(actor.uuid);
    await actor.clearTimed();
  }
}

export function registerReactionHooks() {
  Hooks.on("canvasReady", rememberPositions);
  Hooks.on("createToken", doc => positions.set(doc.id, { x: doc.x, y: doc.y }));
  Hooks.on("deleteToken", doc => positions.delete(doc.id));
  Hooks.on("updateToken", onTokenUpdate);
  Hooks.on("updateActor", onActorUpdate);
  Hooks.on("deleteCombat", onDeleteCombat);
  rememberPositions();
}
