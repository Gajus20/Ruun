import { t } from "./config.mjs";

export const SOCKET = "system.ruun";
const CARD_TPL = "systems/ruun/templates/chat-card.hbs";
const { DialogV2 } = foundry.applications.api;

/* ------------------------------ Helfer ------------------------------ */

export function getTargets() {
  return [...game.user.targets].filter(tok => tok.actor).map(tok => ({ token: tok.document, actor: tok.actor }));
}

export function dispositionOf(actor) {
  if (["npcFriendly", "npcHostile", "boss"].includes(actor.type)) {
    return actor.type === "npcFriendly"
      ? CONST.TOKEN_DISPOSITIONS.FRIENDLY
      : CONST.TOKEN_DISPOSITIONS.HOSTILE;
  }
  if (actor.type === "npc") {
    return actor.system.npcType === "friendly"
      ? CONST.TOKEN_DISPOSITIONS.FRIENDLY
      : CONST.TOKEN_DISPOSITIONS.HOSTILE;
  }
  const tok = actor.getActiveTokens?.()[0];
  if (tok) return tok.document.disposition;
  return CONST.TOKEN_DISPOSITIONS.FRIENDLY;
}
export const isAlly = (a, b) => dispositionOf(a) === dispositionOf(b);

/** Verdoppelt alle Würfel einer Formel (kritischer Treffer): 2d6 + 1d6 -> 4d6 + 2d6. */
export const doubleDice = formula => formula.replace(/(\d+)d(\d+)/gi, (m, n, d) => `${Number(n) * 2}d${d}`);

export const signed = n => (n < 0 ? `− ${Math.abs(n)}` : `+ ${n}`);

/** W20 Roll-Under. Positive modifiers ease and reduce the result; negative modifiers hinder. */
export async function rollD20(actor, threshold, { critRange = 1, pain = true, modifier = 0, modifiers = [] } = {}) {
  const p = pain ? (actor.system.derived?.pain ?? 0) : 0;
  const formula = `1d20${p ? " + @p" : ""}`;
  const roll = await new Roll(formula, { p }).evaluate();
  const natural = roll.dice[0].results[0].result;
  const total = natural + p - modifier;
  const success = natural === 1 || total <= threshold;
  const crit = success && natural <= critRange;
  const sources = [...modifiers];
  if (p) sources.push({ label: t("RUUN.Card.pain"), value: -p, kind: "pain" });
  return { roll, natural, pain: p, modifier, modifiers: sources, total, threshold, success, crit };
}

export const cardRoll = (r, label) => ({
  label, natural: r.natural, pain: r.pain, modifier: r.modifier ?? 0,
  adjusted: r.total, modifiers: (r.modifiers ?? []).filter(m => m.value).map(m => ({
    label: m.label, value: m.value, kind: m.kind,
    display: `${m.value > 0 ? "+" : "−"}${Math.abs(m.value)} ${t(m.value > 0 ? "RUUN.Card.ease" : "RUUN.Card.difficulty")}`
  })),
  total: r.total, threshold: r.threshold, success: r.success, crit: r.crit
});

export function targetEntry(actor, outcome, extra = {}) {
  return {
    actorUuid: actor.uuid,
    name: actor.token?.name ?? actor.prototypeToken?.name ?? actor.name,
    img: actor.token?.texture?.src ?? actor.img,
    outcome,
    canParry: !!actor.system.derived?.canParry,
    parried: false,
    parryTried: false,
    applied: false,
    appliedText: "",
    ...extra
  };
}

export async function resolveActor(uuid) {
  const doc = await fromUuid(uuid);
  return doc?.actor ?? doc;
}

export const field = (label, input) =>
  `<div class="form-group"><label>${label}</label><div class="form-fields">${input}</div></div>`;

export async function askDialog({ title, content, okLabel }) {
  return DialogV2.prompt({
    window: { title },
    content: `<div class="ruun-dialog">${content}</div>`,
    rejectClose: false,
    modal: true,
    ok: {
      label: okLabel ?? t("RUUN.Dialog.ok"),
      callback: (event, button) => new foundry.applications.ux.FormDataExtended(button.form).object
    }
  });
}

/* ------------------------------ Karten ------------------------------ */

function decorate(card) {
  const c = foundry.utils.deepClone(card);
  for (const r of c.rolls ?? []) {
    r.resultLabel = r.crit ? t("RUUN.Card.crit") : r.success ? t("RUUN.Card.success") : t("RUUN.Card.fail");
    r.cls = r.crit ? "crit" : r.success ? "ok" : "fail";
    // Mehrere Kampfmodifikatoren (z. B. eigener Nahkampf und Halbling) wirken zusammen: das ausdrücklich zeigen
    const stacked = (r.modifiers ?? []).filter(m => m.kind !== "pain" && m.value);
    if (stacked.length > 1) {
      const sign = n => `${n > 0 ? "+" : "−"}${Math.abs(n)}`;
      r.stackNote = t("RUUN.Card.stacked", {
        parts: stacked.map(m => `${sign(m.value)} ${m.label}`).join(", "),
        total: sign(stacked.reduce((n, m) => n + m.value, 0))
      });
    }
  }
  if (c.effect) c.effect.pending = c.effect.type === "damage" && (c.effect.total === null || c.effect.total === undefined);
  const labels = { hit: "RUUN.Card.hit", miss: "RUUN.Card.miss", auto: "RUUN.Card.auto", skipped: "RUUN.Card.skipped" };
  c.targets?.forEach((tg, i) => {
    tg.index = i;
    if (c.numberTargets && tg.targetNumber === undefined) tg.targetNumber = i + 1;
    tg.resolvedEffect = tg.effect ?? c.effect;
    tg.statusLabel = tg.applied ? (tg.appliedText || t("RUUN.Card.applied"))
      : tg.parried ? t("RUUN.Card.parried") : t(labels[tg.outcome] ?? "RUUN.Card.hit");
    tg.cls = tg.applied ? "applied" : tg.parried ? "parried" : tg.outcome;
    const live = !c.actionUndone && !tg.applied && !tg.parried && ["hit", "auto"].includes(tg.outcome) && !!tg.resolvedEffect;
    tg.showApply = live;
    const eff = tg.resolvedEffect;
    if (eff) eff.pending = eff.type === "damage" && (eff.total === null || eff.total === undefined);
    const parryableEffect = !!eff && (eff.type === "damage" || (eff.type === "buff" && eff.value < 0));
    tg.showParry = live && parryableEffect && tg.outcome === "hit" && tg.canParry
      && !tg.parryTried && c.parryable;
    tg.showEffect = !!tg.resolvedEffect;
    tg.showUndo = !!tg.applied && !!tg.undo;
    if (tg.undone && !tg.applied && !tg.parried) tg.statusLabel = t("RUUN.Card.undone");
    if (c.actionUndone && ["hit", "auto"].includes(tg.outcome)) tg.statusLabel = t("RUUN.Card.undone");
  });
  c.anyApply = !!c.targets?.some(tg => tg.showApply);
  c.showActionUndo = !!c.resourceUndo && !c.actionUndone;
  if (c.targets?.length) {
    const hits = c.targets.filter(tg => ["hit", "auto"].includes(tg.outcome)).length;
    const misses = c.targets.filter(tg => tg.outcome === "miss").length;
    const applied = c.targets.filter(tg => tg.applied).length;
    c.targetSummary = t("RUUN.Card.targetSummary", { total: c.targets.length, hits, misses, applied });
  }
  c.showRetry = !!c.retry && !c.retry.used;
  return c;
}

export async function renderCard(card) {
  return foundry.applications.handlebars.renderTemplate(CARD_TPL, { card: decorate(card) });
}

/** Erstellt eine Chat-Karte. Wendet danach (falls aktiviert) Effekte automatisch an. */
export async function postCard(card, { rolls = [], actor = null, auto = true } = {}) {
  const content = await renderCard(card);
  const message = await ChatMessage.create({
    content, rolls, speaker: ChatMessage.getSpeaker({ actor }), flags: { ruun: { card } }
  });
  if (auto) await autoResolve(message, card);
  return message;
}

async function updateCard(message, card) {
  const content = await renderCard(card);
  return message.update({ content, "flags.ruun.card": card });
}

/* ---------------------- Aktionen auf Chat-Karten ---------------------- */

export function registerChat() {
  Hooks.on("renderChatMessageHTML", onRenderMessage);
  game.socket.on(SOCKET, payload => {
    const handler = socketHandlers[payload.action];
    if (handler) return handler(payload);
    if (game.user.isActiveGM) runGM(payload);
  });
}

function onRenderMessage(message, html) {
  const card = message.flags?.ruun?.card;
  if (!card) return;
  html.querySelectorAll("[data-perm]").forEach(el => {
    const actor = el.dataset.uuid ? fromUuidSync(el.dataset.uuid) : null;
    const owner = actor ? !!(actor.actor ?? actor).isOwner : game.user.isGM;
    let ok = el.dataset.perm === "gm" ? game.user.isGM : owner;
    if (ok && el.dataset.retry && actor) {
      const a = actor.actor ?? actor;
      ok = a.system?.volk === "mensch" && a.system.derived?.abilityLeft > 0;
    }
    if (!ok) el.remove();
  });
  html.querySelectorAll("[data-ruun-action]").forEach(el =>
    el.addEventListener("click", ev => onCardAction(ev, message)));
}

async function onCardAction(ev, message) {
  ev.preventDefault();
  const btn = ev.currentTarget;
  const action = btn.dataset.ruunAction;
  const index = Number(btn.dataset.index);
  const card = message.flags.ruun.card;
  btn.disabled = true;
  try {
    if (action === "apply") return await requestGM({ action: "apply", messageId: message.id, index });
    if (action === "undo") return await requestGM({ action: "undo", messageId: message.id, index });
    if (action === "undoAction") return await requestGM({ action: "undoAction", messageId: message.id });
    if (action === "applyAll") {
      const d = decorate(card);
      for (const tg of d.targets) if (tg.showApply) await requestGM({ action: "apply", messageId: message.id, index: tg.index });
      return;
    }
    if (action === "parry") {
      const actor = await resolveActor(card.targets[index].actorUuid);
      if (!actor?.isOwner) return ui.notifications.warn(t("RUUN.Warn.notOwner"));
      return await actor.parry({ messageId: message.id, index });
    }
    if (action === "retry") {
      const actor = await resolveActor(card.actorUuid);
      if (!actor?.isOwner) return ui.notifications.warn(t("RUUN.Warn.notOwner"));
      if (actor.system.volk !== "mensch" || actor.system.derived.abilityLeft <= 0) return ui.notifications.warn(t("RUUN.Warn.noAbility"));
      await actor.update({ "system.abilityUsed": actor.system.abilityUsed + 1 });
      await requestGM({ action: "patch", messageId: message.id, changes: { "retry.used": true } });
      if (card.retry.kind === "attack") {
        const weapon = await fromUuid(card.retry.weaponUuid);
        if (weapon) await actor.attack(weapon, { params: card.retry.params, retry: true });
      } else if (card.retry.kind === "parry") {
        await actor.parry({ ...card.retry.parry, retry: true });
      }
    }
  } finally {
    btn.disabled = false;
  }
}

/* ------------------------ Spielleiter-Aktionen ------------------------ */

let queue = Promise.resolve();
const enqueue = fn => (queue = queue.then(fn).catch(err => console.error("Ruun |", err)));

export async function requestGM(payload) {
  if (game.user.isActiveGM) return runGM(payload);
  if (!game.users.activeGM) {
    // Ohne anwesenden Spielleiter kann niemand Schaden anwenden oder Paraden eintragen
    ui.notifications.warn(t("RUUN.Warn.noGM"));
    return;
  }
  game.socket.emit(SOCKET, payload);
}

function runGM(payload) {
  return enqueue(() => handlers[payload.action]?.(payload));
}

async function getMessage(id) {
  let m = game.messages.get(id);
  for (let i = 0; i < 6 && !m; i++) {
    await new Promise(r => setTimeout(r, 250));
    m = game.messages.get(id);
  }
  return m;
}

const handlers = {
  async apply({ messageId, index }) {
    const message = await getMessage(messageId);
    if (!message) return;
    const card = foundry.utils.deepClone(message.flags.ruun.card);
    const tg = card.targets?.[index];
    const e = tg?.effect ?? card.effect;
    if (!tg || tg.applied || tg.parried || !e) return;
    const actor = await resolveActor(tg.actorUuid);
    if (!actor) return;
    // Erst jetzt, nach der Entscheidung über die Parade, wird der Schaden gewürfelt.
    if (e.type === "damage" && (e.total === null || e.total === undefined)) await rollPending(e);
    let res;
    if (e.type === "damage") {
      res = await actor.applyDamage({
        amount: e.total, element: e.element, melee: tg.melee ?? !!card.melee, attackerUuid: card.actorUuid, crit: !!e.crit
      });
    } else if (e.type === "heal") {
      res = await actor.applyHealing(e.total);
    } else if (e.type === "buff") {
      res = await actor.addBuff({ label: card.title, attr: e.attr, value: e.value, remaining: 2 });
    }
    tg.applied = true;
    tg.undone = false;
    tg.appliedText = res?.summary ?? "";
    tg.undo = res?.before ?? null;
    await updateCard(message, card);
    Hooks.callAll("ruunApplied", { message, card, index, actor, effect: e, result: res });
  },

  async undo({ messageId, index }) {
    const message = await getMessage(messageId);
    if (!message) return;
    const card = foundry.utils.deepClone(message.flags.ruun.card);
    const tg = card.targets?.[index];
    if (!tg?.applied || !tg.undo) return;
    const actor = await resolveActor(tg.actorUuid);
    if (!actor) return;
    await actor.undoApplied(tg.undo);
    tg.applied = false;
    tg.undone = true;
    tg.undo = null;
    tg.appliedText = "";
    await updateCard(message, card);
  },

  async undoAction({ messageId }) {
    if (!game.user.isActiveGM) return;
    const message = await getMessage(messageId);
    if (!message) return;
    const card = foundry.utils.deepClone(message.flags.ruun.card);
    const resources = card.resourceUndo;
    if (!resources || card.actionUndone) return;

    const source = await resolveActor(resources.actorUuid);
    if (!source) return ui.notifications.warn(t("RUUN.Warn.actorNotFound"));
    const crystal = resources.crystalId ? source.items.get(resources.crystalId) : null;
    if (resources.crystalId && resources.crystalCharges && !crystal) {
      return ui.notifications.warn(t("RUUN.Warn.crystalNotFound"));
    }
    const reversible = (card.targets ?? []).filter(tg => (tg.applied && tg.undo) || tg.parryResourceUndo);
    const actors = await Promise.all(reversible.map(tg => resolveActor(tg.actorUuid)));
    if (actors.some(actor => !actor)) return ui.notifications.warn(t("RUUN.Warn.actorNotFound"));
    for (const [tg, actor] of reversible.map((target, index) => [target, actors[index]]).reverse()) {
      if (tg.applied && tg.undo) {
        await actor.undoApplied(tg.undo);
        tg.applied = false;
        tg.undone = true;
        tg.undo = null;
        tg.appliedText = "";
      }
      const parryResources = tg.parryResourceUndo;
      if (parryResources) {
        const updates = {};
        if (parryResources.reactions) {
          updates["system.reactions.value"] = Math.min(
            actor.system.reactions.max, actor.system.reactions.value + parryResources.reactions
          );
        }
        if (parryResources.abilityUses) {
          updates["system.abilityUsed"] = Math.max(0, actor.system.abilityUsed - parryResources.abilityUses);
        }
        if (Object.keys(updates).length) await actor.update(updates);
        tg.parried = false;
        tg.parryTried = false;
        tg.parryResourceUndo = null;
      }
    }

    const updates = {};
    if (resources.actionKind) {
      const resource = source.system[resources.actionKind];
      updates[`system.${resources.actionKind}.value`] = Math.min(resource.max, resource.value + 1);
    }
    const tempMpExpired = resources.mpTemp && resources.tempRounds > 0 && source.system.tempRounds <= 0;
    if (resources.mpTemp && !tempMpExpired) {
      updates["system.mp.temp"] = source.system.mp.temp + resources.mpTemp;
    }
    const mpRefund = (resources.mpValue ?? 0) + (tempMpExpired ? resources.mpTemp : 0);
    if (mpRefund) {
      updates["system.mp.value"] = Math.min(source.system.mp.max, source.system.mp.value + mpRefund);
    }
    if (resources.abilityUses) {
      updates["system.abilityUsed"] = Math.max(0, source.system.abilityUsed - resources.abilityUses);
    }
    if (Object.keys(updates).length) await source.update(updates);
    if (crystal && resources.crystalCharges) {
      await crystal.update({
        "system.charges": Math.min(crystal.system.maxCharges, crystal.system.charges + resources.crystalCharges)
      });
    }
    card.actionUndone = true;
    await updateCard(message, card);
  },

  async patch({ messageId, changes }) {
    const message = await getMessage(messageId);
    if (!message) return;
    const card = foundry.utils.deepClone(message.flags.ruun.card);
    for (const [path, value] of Object.entries(changes)) foundry.utils.setProperty(card, path, value);
    await updateCard(message, card);
  }
};


/* ===================== Abfragen, Reaktionen, Anzeige am Ziel ===================== */

const socketHandlers = {};
const reactions = {};
const pending = new Map();

export const onSocket = (action, fn) => { socketHandlers[action] = fn; };
export const registerReaction = (kind, fn) => { reactions[kind] = fn; };

/** Spieler, der das Ziel steuert (sonst der aktive SL). */
export function ownerOf(actor) {
  const player = game.users.find(u => u.active && !u.isGM && actor.testUserPermission(u, "OWNER"));
  return player ?? game.users.activeGM;
}

/** Ja/Nein-Frage ohne Zeitlimit. Schließen des Fensters zählt als "Nein". */
export async function askLocal({ title, content, yes, no, icon = "fa-solid fa-check" }) {
  const r = await DialogV2.wait({
    window: { title }, content, rejectClose: false,
    buttons: [
      { action: "yes", label: yes, icon, default: true, callback: () => true },
      { action: "no", label: no, callback: () => false }
    ]
  });
  return r === true;
}

/** Auswahl zwischen mehreren Möglichkeiten (z. B. Waffen). Gibt die id oder null zurück. */
export async function askChoice({ title, content, choices, no }) {
  const r = await DialogV2.wait({
    window: { title }, content, rejectClose: false,
    buttons: [
      ...choices.map((c, i) => ({ action: `c${i}`, label: c.label, default: i === 0, callback: () => c.id })),
      { action: "no", label: no, callback: () => null }
    ]
  });
  return r ?? null;
}

/** Stellt einem bestimmten Benutzer eine Ja/Nein-Frage (auch über das Netzwerk). */
export async function askUser(user, spec) {
  if (!user) return false;
  if (user.id === game.user.id) return askLocal(spec);
  return new Promise(resolve => {
    const id = foundry.utils.randomID();
    pending.set(id, resolve);
    game.socket.emit(SOCKET, { action: "ask", id, userId: user.id, from: game.user.id, spec });
  });
}
onSocket("ask", async p => {
  if (p.userId !== game.user.id) return;
  const value = await askLocal(p.spec);
  game.socket.emit(SOCKET, { action: "answer", id: p.id, to: p.from, value });
});
onSocket("answer", p => {
  if (p.to !== game.user.id) return;
  pending.get(p.id)?.(!!p.value);
  pending.delete(p.id);
});

/** Reaktion beim Besitzer auslösen (lokal oder per Socket). */
export async function promptReaction(user, payload) {
  if (!user) return;
  if (user.id === game.user.id) return reactions[payload.kind]?.(payload);
  game.socket.emit(SOCKET, { action: "reaction", userId: user.id, ...payload });
}
onSocket("reaction", p => { if (p.userId === game.user.id) return reactions[p.kind]?.(p); });

/** Wendet Wirkungen sofort an. Parierfähige Ziele werden vorher nach einer Parade gefragt (ohne Zeitlimit). */
async function autoResolve(message, card) {
  if (game.settings.get("ruun", "autoApply")) {
    const prompt = game.settings.get("ruun", "parryPrompt");
    for (const tg of decorate(card).targets) {
      if (!tg.showApply) continue;
      const apply = () => requestGM({ action: "apply", messageId: message.id, index: tg.index });
      if (!tg.showParry) { await apply(); continue; }
      if (!prompt) continue;
      const actor = await resolveActor(tg.actorUuid);
      const owner = actor ? ownerOf(actor) : null;
      const noReaction = actor?.combatant && actor.system.reactions.value <= 0;
      if (!owner || noReaction) { await apply(); continue; }
      await promptReaction(owner, {
        kind: "parry", messageId: message.id, index: tg.index, actorUuid: tg.actorUuid, source: card.title
      });
    }
  }
  Hooks.callAll("ruunCardPosted", message, card);
}

registerReaction("parry", async ({ messageId, index, actorUuid, source }) => {
  const actor = await resolveActor(actorUuid);
  if (actor) {
    const yes = await askLocal({
      title: t("RUUN.Combat.parry"),
      content: `<p>${t("RUUN.Dialog.parryPrompt", { name: actor.name, source })}</p><p class="hint">${t("RUUN.Dialog.parryValue", { pa: actor.system.derived.parade })}</p>`,
      yes: t("RUUN.Combat.parry"), no: t("RUUN.Dialog.noParry"), icon: "fa-solid fa-shield-halved"
    });
    if (yes) {
      const ok = await actor.parry({ messageId, index, prompted: true });
      if (!ok && actor.system.volk === "mensch" && actor.system.derived.abilityLeft > 0) {
        const again = await askLocal({
          title: t("RUUN.Ability.mensch.title"), content: `<p>${t("RUUN.Dialog.retryPrompt")}</p>`,
          yes: t("RUUN.Ability.mensch.retry"), no: t("RUUN.Dialog.noParry"), icon: "fa-solid fa-rotate-right"
        });
        if (again) {
          await actor.update({ "system.abilityUsed": actor.system.abilityUsed + 1 });
          await actor.parry({ messageId, index, retry: true, prompted: true });
        }
      }
    }
  }
  await requestGM({ action: "apply", messageId, index });
});

/* ---- Anzeige am Token: schwebender Text für alle Spieler ---- */

const FLOAT_COLORS = { damage: "#ff6b63", heal: "#6fe0a0", buff: "#7fb5ff", debuff: "#e0a050" };

export function showFloat(uuid, text, kind) {
  if (!canvas?.ready) return;
  let actor;
  try { actor = fromUuidSync(uuid); } catch { return; }
  actor = actor?.actor ?? actor;
  for (const token of actor?.getActiveTokens?.() ?? []) {
    canvas.interface.createScrollingText(token.center, text, {
      anchor: CONST.TEXT_ANCHOR_POINTS.TOP, fill: FLOAT_COLORS[kind] ?? "#ffffff",
      stroke: "#000000", strokeThickness: 5, fontSize: 38, jitter: 0.25
    });
  }
}
onSocket("float", p => showFloat(p.uuid, p.text, p.kind));

export function floatText(actor, text, kind) {
  showFloat(actor.uuid, text, kind);
  game.socket.emit(SOCKET, { action: "float", uuid: actor.uuid, text, kind });
}


/** Würfelt den Schaden einer Karte (mit Dice So Nice, falls vorhanden). Gemeinsame Effekte werden nur einmal gewürfelt. */
async function rollPending(effect) {
  const roll = await new Roll(effect.formula).evaluate();
  effect.total = Math.max(0, roll.total);
  effect.breakdown = roll.result;
  try { await game.dice3d?.showForRoll(roll, game.user, true); } catch (err) { console.warn("Ruun | Dice So Nice", err); }
}
