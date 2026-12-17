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

/** W20 Roll-Under. Schmerzstufen addieren sich auf den Wurf (nicht bei Schicksalswürfen). */
export async function rollD20(actor, threshold, { critRange = 1, pain = true } = {}) {
  const p = pain ? (actor.system.derived?.pain ?? 0) : 0;
  const roll = await new Roll(p ? "1d20 + @p" : "1d20", { p }).evaluate();
  const natural = roll.dice[0].results[0].result;
  const total = roll.total;
  const success = natural === 1 || total <= threshold;
  const crit = success && natural <= critRange;
  return { roll, natural, pain: p, total, threshold, success, crit };
}

export const cardRoll = (r, label) => ({
  label, natural: r.natural, pain: r.pain, total: r.total, threshold: r.threshold, success: r.success, crit: r.crit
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
  }
  const labels = { hit: "RUUN.Card.hit", miss: "RUUN.Card.miss", auto: "RUUN.Card.auto", skipped: "RUUN.Card.skipped" };
  c.targets?.forEach((tg, i) => {
    tg.index = i;
    tg.resolvedEffect = tg.effect ?? c.effect;
    tg.statusLabel = tg.applied ? (tg.appliedText || t("RUUN.Card.applied"))
      : tg.parried ? t("RUUN.Card.parried") : t(labels[tg.outcome] ?? "RUUN.Card.hit");
    tg.cls = tg.applied ? "applied" : tg.parried ? "parried" : tg.outcome;
    const live = !tg.applied && !tg.parried && ["hit", "auto"].includes(tg.outcome) && !!tg.resolvedEffect;
    tg.showApply = live;
    const parryableEffect = tg.resolvedEffect.type === "damage"
      || (tg.resolvedEffect.type === "buff" && tg.resolvedEffect.value < 0);
    tg.showParry = live && parryableEffect && tg.outcome === "hit" && tg.canParry
      && !tg.parryTried && c.parryable;
    tg.showEffect = !!tg.resolvedEffect;
  });
  c.anyApply = !!c.targets?.some(tg => tg.showApply);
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
  if (auto && card.targets?.some(tg => tg.effect || card.effect) && game.settings.get("ruun", "autoApply")) {
    const d = decorate(card);
    for (const tg of d.targets) {
      const instant = tg.showApply && (tg.outcome === "auto" || !tg.canParry || !card.parryable);
      if (instant) await requestGM({ action: "apply", messageId: message.id, index: tg.index });
    }
  }
  return message;
}

async function updateCard(message, card) {
  const content = await renderCard(card);
  return message.update({ content, "flags.ruun.card": card });
}

/* ---------------------- Aktionen auf Chat-Karten ---------------------- */

export function registerChat() {
  Hooks.on("renderChatMessageHTML", onRenderMessage);
  game.socket.on(SOCKET, payload => { if (game.user.isActiveGM) runGM(payload); });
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
    tg.appliedText = res?.summary ?? "";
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
