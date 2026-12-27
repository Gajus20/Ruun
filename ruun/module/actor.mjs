import { RUUN, t, clampBuff } from "./config.mjs";
import { vitalMax } from "./data.mjs";
import * as C from "./chat.mjs";
import * as G from "./geometry.mjs";

const { DialogV2 } = foundry.applications.api;
const fl = Math.floor;
const E = key => (key ? t(`RUUN.Element.${key}`) : t("RUUN.Element.physical"));
const attrLabel = k => t(`RUUN.Attr.${k}`);
const isDead = actor => !!actor?.statuses?.has("dead");
const ELEMENT_COLORS = {
  wasser: "#4a90d9", erde: "#8b6b3f", feuer: "#e0603a", luft: "#c9e4f0",
  eisen: "#9aa6b2", natur: "#5fae5f", licht: "#f3e08a", sturm: "#8a7fd6"
};

/** Halbling-Passiv: steht er neben einem Verbündeten? Mit Token automatisch, sonst über das Häkchen im Bogen. */
function besideAlly(actor) {
  const doc = G.tokenDocOf(actor);
  if (!doc) return !!actor.system.besideAlly;
  return G.tokensWithin(doc, "melee", d => !d.hidden && !isDead(d.actor) && d.actor !== actor && C.isAlly(actor, d.actor)).length > 0;
}
const halflingMod = actor => (actor.system.volk === "halbling" && besideAlly(actor) ? 2 : 0);

const meleeField = detected => C.field(t("RUUN.Dialog.rangedMelee"), `<select name="melee">
  <option value=""${!detected ? " selected" : ""}>–</option>
  <option value="own"${detected === "own" ? " selected" : ""}>${t("RUUN.Dialog.ownMelee")}</option>
  <option value="foreign"${detected === "foreign" ? " selected" : ""}>${t("RUUN.Dialog.foreignMelee")}</option></select>`);
const NPC_TYPES = new Set(["npc", "npcFriendly", "npcHostile", "boss"]);
const isNpc = actor => NPC_TYPES.has(actor.type);
const npcKind = actor => ({
  npcFriendly: "friendly", npcHostile: "hostile", boss: "boss"
}[actor.type] ?? actor.system.npcType ?? "hostile");

export default class RuunActor extends Actor {
  /* --------------------------- Daten --------------------------- */

  getRollData() {
    const data = { ...super.getRollData() };
    data.initiative = this.system.derived?.initiative ?? 10;
    return data;
  }

  /** Aktueller Kampfteilnehmer (nur im laufenden Kampf). */
  get combatant() {
    const combat = game.combat;
    if (!combat?.started) return null;
    return this.token
      ? combat.combatants.find(c => c.tokenId === this.token.id)
      : combat.combatants.find(c => c.actorId === this.id);
  }

  prepareDerivedData() {
    super.prepareDerivedData();
    const s = this.system;
    const buffSum = key => clampBuff(s.buffs.filter(b => b.attr === key).reduce((n, b) => n + b.value, 0));
    for (const k of RUUN.attrKeys) s.attributes[k].eff = s.attributes[k].value + buffSum(k);
    const e = k => s.attributes[k].eff;
    const armor = this.items.find(i => i.type === "armor" && i.system.equipped);
    const shield = this.items.find(i => i.type === "shield" && i.system.equipped);
    const d = (s.derived = {});
    d.moveLimit = s.sprinted ? 20 : 10;

    d.initiative = 10 + e("ge") + (armor?.system.ini ?? 0) + s.bonus.initiative + s.mods.initiative + buffSum("initiative");
    d.parade = fl((e("ge") + e("in")) / 2) + (armor?.system.pa ?? 0) + (shield?.system.pa ?? 0)
      + (s.volk === "dragoner" ? 1 : 0) + s.mods.parade + buffSum("parade");
    d.tn = fl((e("kg") + e("kk")) / 2) + s.mods.tn + buffSum("tn");
    d.tf = fl((e("kg") + e("ge")) / 2) + s.mods.tf + buffSum("tf");
    d.dmgNK = fl((e("kk") - 10) / 2);
    d.dmgFK = fl((e("ge") - 10) / 2);
    d.armorReduction = armor?.system.reduction ?? 0;
    d.resistances = new Set([...s.resistances, ...(s.volk === "tiefling" ? ["feuer"] : [])]);

    const max = vitalMax(s.level, e("ko"), e("kl"), s.bonus, isNpc(this) ? s.overrides : {});
    s.lp.max = max.lp;
    s.mp.max = max.mp;
    s.lp.value = Math.min(s.lp.value, max.lp);
    s.mp.value = Math.min(s.mp.value, max.mp);
    const lost = max.lp - s.lp.value;
    d.pain = max.lp > 0 ? Math.min(3, fl((lost * 3) / max.lp)) : 0;

    d.abilityMax = s.level >= 4 ? 2 : 1;
    d.abilityLeft = Math.max(0, d.abilityMax - s.abilityUsed);
    d.spellMax = s.level >= 7 ? 12 : 6;
    d.spellsPrepared = this.items.filter(i => i.type === "spell" && i.system.prepared).length;
    d.pointsSpent = RUUN.attrKeys.reduce((n, k) => n + s.attributes[k].value - 8, 0);
    d.pointsBudget = 40 + 2 * (s.level - 1);
    d.canParry = this.type === "character" || (isNpc(this) && ["friendly", "boss"].includes(npcKind(this)));
    d.hasFate = this.type === "character" || (isNpc(this) && npcKind(this) === "boss");
  }

  async _preCreate(data, options, user) {
    const allowed = await super._preCreate(data, options, user);
    if (allowed === false) return false;
    const kind = npcKind(this);
    const proto = {
      bar1: { attribute: "lp" }, bar2: { attribute: "mp" },
      displayBars: CONST.TOKEN_DISPLAY_MODES.OWNER, displayName: CONST.TOKEN_DISPLAY_MODES.OWNER_HOVER,
      disposition: this.type === "character" || kind === "friendly"
        ? CONST.TOKEN_DISPOSITIONS.FRIENDLY : CONST.TOKEN_DISPOSITIONS.HOSTILE
    };
    // Einzelfiguren (Charaktere, freundliche NSC, Bosse) sind mit ihrem Akteur verknüpft, damit Änderungen
    // (Rast, Heilung, Werte) auf der Karte ankommen. Feindliche NSC bleiben unverknüpft: jedes Token hat eigene LP.
    if (this.type === "character" || kind === "friendly" || kind === "boss") proto.actorLink = true;
    this.updateSource({
      ...(isNpc(this) ? { system: { npcType: kind } } : {}),
      prototypeToken: proto
    });
  }

  /** Bleibt ein Charakter auf vollen LP/MP, wenn sich das Maximum ändert (Charaktererstellung, Stufenaufstieg). */
  async _preUpdate(changes, options, user) {
    const allowed = await super._preUpdate(changes, options, user);
    if (allowed === false) return false;
    const sys = changes.system;
    if (this.type === "npc" && sys?.npcType) {
      const disposition = sys.npcType === "friendly"
        ? CONST.TOKEN_DISPOSITIONS.FRIENDLY : CONST.TOKEN_DISPOSITIONS.HOSTILE;
      foundry.utils.setProperty(changes, "prototypeToken.disposition", disposition);
    }
    if (sys && ("level" in sys || sys.attributes || sys.bonus || sys.overrides)) {
      const merged = foundry.utils.mergeObject(this.system.toObject(), sys, { inplace: false });
      const a = merged.attributes;
      const next = vitalMax(merged.level, a.ko.value, a.kl.value, merged.bonus, isNpc(this) ? merged.overrides : {});
      if (this.system.lp.value >= this.system.lp.max && sys.lp?.value === undefined) foundry.utils.setProperty(changes, "system.lp.value", next.lp);
      if (this.system.mp.value >= this.system.mp.max && sys.mp?.value === undefined) foundry.utils.setProperty(changes, "system.mp.value", next.mp);
    }
  }

  async _onUpdate(changes, options, userId) {
    super._onUpdate(changes, options, userId);
    if (userId !== game.user.id || this.type !== "npc" || !changes.system?.npcType) return;
    const disposition = npcKind(this) === "friendly"
      ? CONST.TOKEN_DISPOSITIONS.FRIENDLY : CONST.TOKEN_DISPOSITIONS.HOSTILE;
    await Promise.all(this.getActiveTokens()
      .filter(token => token.document.disposition !== disposition)
      .map(token => token.document.update({ disposition })));
  }

  /* ------------------------ Aktionsökonomie ------------------------ */

  /** Zieht eine Aktion oder Reaktion ab (nur im laufenden Kampf). Gibt false zurück, wenn keine mehr übrig ist. */
  async _spend(kind) {
    if (!game.settings.get("ruun", "autoActions") || !this.combatant) return true;
    const v = this.system[kind].value;
    if (v <= 0) {
      ui.notifications.warn(t(kind === "actions" ? "RUUN.Warn.noActions" : "RUUN.Warn.noReactions"));
      return false;
    }
    await this.update({ [`system.${kind}.value`]: v - 1 });
    return true;
  }

  async _spendMana(cost) {
    const mp = this.system.mp;
    const fromTemp = Math.min(mp.temp, cost);
    await this.update({ "system.mp.temp": mp.temp - fromTemp, "system.mp.value": mp.value - (cost - fromTemp) });
  }

  async _chatNote(html) {
    return ChatMessage.create({ content: `<div class="ruun-note">${html}</div>`, speaker: ChatMessage.getSpeaker({ actor: this }) });
  }

  /* ------------------------------ Proben ------------------------------ */

  async rollAttribute(keys = [], { multi = false } = {}) {
    const s = this.system;
    const sel = (name, cur, blank) => `<select name="${name}">${blank ? '<option value="">–</option>' : ""}`
      + RUUN.attrKeys.map(k => `<option value="${k}"${k === cur ? " selected" : ""}>${attrLabel(k)} (${s.attributes[k].eff})</option>`).join("")
      + "</select>";
    let html = C.field(t("RUUN.Dialog.attr1"), sel("a1", keys[0] ?? "mu", false));
    if (multi) html += C.field(t("RUUN.Dialog.attr2"), sel("a2", "", true)) + C.field(t("RUUN.Dialog.attr3"), sel("a3", "", true));
    html += C.field(t("RUUN.Dialog.mod"), '<input type="number" name="mod" value="0" step="1">');
    const o = await C.askDialog({ title: t("RUUN.Dialog.check"), content: html });
    if (!o) return;
    const chosen = [o.a1, o.a2, o.a3].filter(Boolean);
    const mod = Number(o.mod) || 0;
    const rolls = [], cards = [];
    let ones = 0, allOk = true;
    for (const k of chosen) {
      const modifiers = mod ? [{ label: t("RUUN.Card.manualModifier"), value: mod }] : [];
      const r = await C.rollD20(this, s.attributes[k].eff, { modifier: mod, modifiers });
      rolls.push(r.roll);
      cards.push(C.cardRoll(r, attrLabel(k)));
      if (r.natural === 1) ones++;
      if (!r.success) allOk = false;
    }
    const n = chosen.length;
    const crit = allOk && ones >= (n === 3 ? 2 : n);
    const card = {
      kind: "check", title: t("RUUN.Card.check"), img: this.img, actorUuid: this.uuid, rolls: cards,
      subtitle: mod ? t("RUUN.Card.modifier", { mod: C.signed(mod) }) : "", notes: []
    };
    if (n > 1) {
      card.verdict = crit ? t("RUUN.Card.crit") : allOk ? t("RUUN.Card.success") : t("RUUN.Card.fail");
      card.verdictCls = crit ? "crit" : allOk ? "ok" : "fail";
    }
    await C.postCard(card, { rolls, actor: this, auto: false });
  }

  /* ------------------------------ Angriff ------------------------------ */

  async _attackDialog(weapon, target, detected = "") {
    const s = this.system, d = s.derived, ws = weapon.system;
    const others = ws.equipped && ws.dualWield && ws.category !== "heavy"
      ? this.items.filter(i => i.type === "weapon" && i.system.equipped
        && i.id !== weapon.id && i.system.category !== "heavy")
      : [];
    let html = target ? `<p class="hint">${t("RUUN.Dialog.target", { name: target.token?.name ?? target.actor.name })}</p>` : `<p class="hint">${t("RUUN.Dialog.noTarget")}</p>`;
    html += C.field(t("RUUN.Dialog.mod"), '<input type="number" name="mod" value="0" step="1">');
    if (ws.ranged) html += meleeField(detected);
    html += C.field(t("RUUN.Dialog.opportunity"), '<input type="checkbox" name="opportunity">');
    if (others.length > 1) {
      html += C.field(t("RUUN.Dialog.secondWeapon"), `<select name="secondId">${others.map((w, index) => `<option value="${w.id}"${index === 0 ? " selected" : ""}>${w.name}</option>`).join("")}</select>`);
    }
    if (s.volk === "elf" && d.abilityLeft > 0) html += C.field(t("RUUN.Ability.elf.title"), '<input type="checkbox" name="finte">');
    if (s.volk === "ork" && d.abilityLeft > 0) html += C.field(t("RUUN.Ability.ork.title"), '<input type="checkbox" name="might">');
    const o = await C.askDialog({ title: weapon.name, content: html });
    if (!o) return null;
    return {
      mod: Number(o.mod) || 0, melee: o.melee || "", opportunity: !!o.opportunity,
      secondId: o.secondId || others[0]?.id || "", finte: !!o.finte, might: !!o.might
    };
  }

  /** Fernkampfmodifikator bezogen auf das einzelne Ziel und dessen Nahkampfpartner. */
  _meleeSituation(ranged, target) {
    if (!ranged || !target) return "";
    const me = G.tokenDocOf(this), tg = target.token?.document ?? target.token ?? G.tokenDocOf(target.actor);
    if (!me || !tg) return "";
    const nearby = G.tokensWithin(tg, "melee", doc => !doc.hidden && !isDead(doc.actor));
    if (nearby.some(doc => doc.id === me.id)) return "own";
    if (nearby.some(doc => doc.id !== me.id && C.isAlly(this, doc.actor))) return "foreign";
    return "";
  }

  /** Prüft Nahkampfreichweite (1 m) bzw. Fernkampfreichweite (100 m). */
  _inRange(weapon, target) {
    if (!target || !game.settings.get("ruun", "checkRange")) return true;
    const me = G.tokenDocOf(this), targetDoc = target.token?.document ?? target.token ?? G.tokenDocOf(target.actor);
    const dist = me && targetDoc ? G.edgeDistance(me, targetDoc) : G.distanceBetween(this, target.actor);
    if (dist === null) return true;
    const ranged = weapon.system.ranged;
    const ok = ranged ? dist <= 100 : G.inMelee(dist);
    if (!ok) ui.notifications.warn(t(ranged ? "RUUN.Warn.outOfRange" : "RUUN.Warn.outOfReach", { dist: Math.round(dist * 10) / 10 }));
    return ok;
  }

  async attack(weapon, { params = null, retry = false, target: targetOverride = null, preset = null } = {}) {
    let target = targetOverride;
    if (!target && retry) {
      const again = params?.targetUuid ? await C.resolveActor(params.targetUuid) : null;
      target = again ? { token: G.tokenDocOf(again), actor: again } : (C.getTargets()[0] ?? null);
    }
    if (!target && !retry) {
      const reach = game.settings.get("ruun", "checkRange") ? (weapon.system.ranged ? 100 : "melee") : null;
      target = await G.pickTarget(t("RUUN.Dialog.pickTarget"), { actor: this, reach });
      if (!target) return;
    }
    if (retry) {
      return this._performAttack(weapon, params, target, !!params.second, null, {
        actorUuid: this.uuid, abilityUses: 1
      });
    }
    const detected = this._meleeSituation(weapon.system.ranged, target);
    const o = preset
      ? { mod: 0, melee: detected, opportunity: !!preset.opportunity, secondId: "", finte: !!preset.finte, might: false }
      : await this._attackDialog(weapon, target, detected);
    if (!o) return;
    if (o.opportunity && target?.actor.system.volk === "elf") return ui.notifications.warn(t("RUUN.Warn.elfNoOpportunity"));
    if (!o.opportunity && !this._inRange(weapon, target)) return;
    const actionKind = o.opportunity || o.finte ? "reactions" : "actions";
    if (!(await this._spend(actionKind))) return;
    if (o.finte || o.might) await this.update({ "system.abilityUsed": this.system.abilityUsed + 1 });
    const resourceUndo = {
      actorUuid: this.uuid,
      actionKind: game.settings.get("ruun", "autoActions") && this.combatant ? actionKind : null,
      abilityUses: o.finte || o.might ? 1 : 0
    };
    const secondWeapon = this.items.get(o.secondId);
    const validSecond = secondWeapon?.type === "weapon" && secondWeapon.system.equipped
      && secondWeapon.system.category !== "heavy" ? secondWeapon : null;
    await this._performAttack(weapon, o, target, false, validSecond, resourceUndo);
  }

  async _performAttack(weapon, o, target, second, secondWeapon = null, resourceUndo = null) {
    const s = this.system, d = s.derived;
    const e = k => s.attributes[k].eff;
    const attacks = [ { weapon, second } ];
    if (secondWeapon) attacks.push({ weapon: secondWeapon, second: true });

    const resolveAttack = async ({ weapon: attackWeapon, second: isSecond }) => {
      const ws = attackWeapon.system, ranged = ws.ranged, notes = [];
      const modifiers = [];
      if (ws.tnMod) modifiers.push({ label: t("RUUN.Card.weaponModifier"), value: ws.tnMod });
      if (o.mod) modifiers.push({ label: t("RUUN.Card.manualModifier"), value: o.mod });
      if (ws.tnMod) notes.push(t("RUUN.Note.weaponMod", { mod: C.signed(ws.tnMod) }));
      if (ranged && o.melee === "own") { modifiers.push({ label: t("RUUN.Card.ownMeleeSource"), value: -4 }); notes.push(t("RUUN.Note.ownMelee")); }
      if (ranged && o.melee === "foreign") { modifiers.push({ label: t("RUUN.Card.foreignMeleeSource"), value: -2 }); notes.push(t("RUUN.Note.foreignMelee")); }
      if (isSecond) { modifiers.push({ label: t("RUUN.Card.secondAttackSource"), value: -2 }); notes.push(t("RUUN.Note.secondAttack")); }
      if (target && halflingMod(target.actor)) { modifiers.push({ label: t("RUUN.Card.halflingSource"), value: -2 }); notes.push(t("RUUN.Note.halfling")); }

      const modifier = modifiers.reduce((sum, item) => sum + item.value, 0);
      const r = await C.rollD20(this, ranged ? d.tf : d.tn, { critRange: ws.critRange, modifier, modifiers });
      let effect = null, damageRoll = null;
      if (r.success) {
        const crit = r.crit || (!isSecond && !!o.finte);
        let formula = crit ? C.doubleDice(ws.dice) : ws.dice;
        if (!isSecond) {
          let flat = ws.flat + (ranged ? d.dmgFK : d.dmgNK) + s.bonus.physDamage;
          if (s.volk === "ork") flat += 1;
          if (o.might) flat += fl((ranged ? e("ge") : e("kg")) / 2);
          formula += ` ${flat < 0 ? "-" : "+"} ${Math.abs(flat)}`;
        }
        // Der Schaden wird erst gewürfelt, wenn über die Parade entschieden ist (siehe chat.mjs, Anwenden).
        effect = {
          type: "damage", total: null, formula, element: ws.element, crit,
          label: t("RUUN.Card.damageOf", { el: E(ws.element) }), breakdown: ""
        };
        if (!isSecond && o.finte && !r.crit) notes.push(t("RUUN.Note.finteCrit"));
      }
      return { weapon: attackWeapon, second: isSecond, ranged, r, damageRoll, effect, notes };
    };
    const results = await Promise.all(attacks.map(resolveAttack));
    const rolls = results.flatMap(result => [result.r.roll, ...(result.damageRoll ? [result.damageRoll] : [])]);
    const notes = results.flatMap(result => result.notes);
    const dualWield = results.length > 1;
    const card = {
      kind: "attack", title: weapon.name, img: weapon.img, actorUuid: this.uuid,
      subtitle: o.opportunity ? t("RUUN.Card.opportunity") : "",
      rolls: results.map(result => ({
        ...C.cardRoll(result.r, t(result.second ? "RUUN.Card.secondAttackRoll" : "RUUN.Card.attackRoll")),
        label: `${t(result.second ? "RUUN.Card.secondAttackRoll" : "RUUN.Card.attackRoll")} · ${result.weapon.name}`
      })),
      effect: dualWield ? null : results[0].effect,
      notes,
      targets: target ? results.map(result => C.targetEntry(target.actor, result.r.success ? "hit" : "miss", {
        effect: dualWield ? result.effect : undefined,
        attackLabel: dualWield ? `${result.weapon.name}${result.second ? ` · ${t("RUUN.Card.secondAttack")}` : ""}` : "",
        melee: !result.ranged
      })) : [],
      melee: results.every(result => !result.ranged), parryable: true, resourceUndo
    };
    if (s.volk === "mensch" && !dualWield && !results[0].r.success && d.abilityLeft > 0) {
      card.retry = { kind: "attack", weaponUuid: weapon.uuid, params: { ...o, secondId: "", second, targetUuid: target?.actor?.uuid } };
    }
    await C.postCard(card, { rolls, actor: this });
  }

  /* ------------------------------ Parade ------------------------------ */

  async parry({ messageId = null, index = 0, retry = false, prompted = false } = {}) {
    const d = this.system.derived;
    if (!d.canParry) { ui.notifications.warn(t("RUUN.Warn.cannotParry")); return false; }
    if (!retry && !(await this._spend("reactions"))) return false;
    const r = await C.rollD20(this, d.parade);
    const card = {
      kind: "parry", title: t("RUUN.Combat.parry"), img: this.img, actorUuid: this.uuid,
      rolls: [C.cardRoll(r, t("RUUN.Combat.parry"))],
      notes: [r.success ? t("RUUN.Card.parryOk") : t("RUUN.Card.parryFail")]
    };
    if (this.system.volk === "mensch" && !r.success && d.abilityLeft > 0 && !prompted) card.retry = { kind: "parry", parry: { messageId, index } };
    await C.postCard(card, { rolls: [r.roll], actor: this, auto: false });
    if (messageId) {
      const changes = {
        [`targets.${index}.parryTried`]: true,
        [`targets.${index}.parried`]: r.success
      };
      if (!retry && game.settings.get("ruun", "autoActions") && this.combatant) {
        changes[`targets.${index}.parryResourceUndo.actorUuid`] = this.uuid;
        changes[`targets.${index}.parryResourceUndo.reactions`] = 1;
      }
      if (retry && this.system.volk === "mensch") {
        changes[`targets.${index}.parryResourceUndo.actorUuid`] = this.uuid;
        changes[`targets.${index}.parryResourceUndo.abilityUses`] = 1;
      }
      await C.requestGM({ action: "patch", messageId, changes });
    }
    return r.success;
  }

  /* ------------------------------- Magie ------------------------------- */

  async castSpell(spell) {
    const s = this.system, d = s.derived, sp = spell.system, c = sp.calc;
    if (!sp.prepared) return ui.notifications.warn(t("RUUN.Warn.notPrepared"));
    if (c.traitCount && !sp.approved && !game.user.isGM) return ui.notifications.warn(t("RUUN.Warn.needsApproval"));
    const isArea = sp.range === "area";
    const crystals = this.items.filter(i => i.type === "crystal" && i.system.charges > 0);
    if (!crystals.length) return ui.notifications.warn(t("RUUN.Warn.noCrystalCharges"));
    if (s.mp.value + s.mp.temp < c.cost) return ui.notifications.warn(t("RUUN.Warn.noMana"));

    let targets = [], centerPoint = null;
    const pickReach = game.settings.get("ruun", "checkRange") ? (c.ranged ? c.meters : "melee") : null;
    if (isArea) {
      centerPoint = await G.pickPoint(t("RUUN.Dialog.pickAreaCenter"), {
        actor: this, reach: pickReach, radius: c.radius, color: ELEMENT_COLORS[sp.element]
      });
      if (!centerPoint) return;
    } else if (sp.range === "jump") {
      targets = await G.pickOrderedTargets(c.targets, t("RUUN.Dialog.pickOrderedTargets", { max: c.targets }), {
        actor: this, reach: pickReach, hop: 2
      });
      if (!targets?.length) return;
    } else {
      const target = await G.pickTarget(t("RUUN.Dialog.pickTarget"), { actor: this, reach: pickReach });
      if (!target) return;
      targets = [target];
    }

    const resolved = await this._resolveSpellTargets(spell, targets, { centerPoint });
    if (!resolved) return;
    const clearAreaTemplate = async () => {
      await resolved.clearTemplate?.();
      resolved.clearTemplate = null;
    };
    targets = resolved.targets;
    const baseThreshold = s.attributes.zg.eff;
    const needsHitRoll = sp.type === "damage" || (sp.type === "buff" && sp.buffValue < 0);
    const automaticForTarget = tg => sp.type === "heal"
      || (sp.type === "buff" && sp.buffValue >= 0 && C.isAlly(this, tg.actor))
      || (!needsHitRoll && !C.isAlly(this, tg.actor));
    const perTargetRolls = isArea || sp.range === "jump";
    const previewRows = targets.map((tg, index) => {
      const name = foundry.utils.escapeHTML(tg.token?.name ?? tg.actor.name);
      if (!needsHitRoll || automaticForTarget(tg)) {
        return `<li><strong>${index + 1}. ${name}</strong><span>${t("RUUN.Dialog.previewAutomatic")}</span></li>`;
      }
      const situation = this._meleeSituation(c.ranged, tg);
      const modifiers = [];
      if (situation === "own") modifiers.push({ label: t("RUUN.Card.ownMeleeSource"), value: -4 });
      if (situation === "foreign") modifiers.push({ label: t("RUUN.Card.foreignMeleeSource"), value: -2 });
      if (halflingMod(tg.actor)) modifiers.push({ label: t("RUUN.Card.halflingSource"), value: -2 });
      const modifier = modifiers.reduce((sum, item) => sum + item.value, 0);
      const threshold = baseThreshold + modifier;
      const sources = modifiers.map(item => `${item.value > 0 ? "+" : "−"}${Math.abs(item.value)} ${item.label}`).join(" · ");
      const jumpHint = sp.range === "jump" && index > 0
        ? ` · ${t("RUUN.Dialog.previewJumpModifier")}` : "";
      return `<li><strong>${index + 1}. ${name}</strong><span>${t("RUUN.Dialog.previewThreshold", { base: baseThreshold, threshold })}${sources ? ` · ${sources}` : ""}${jumpHint}</span></li>`;
    }).join("");
    const previewMethod = sp.type === "heal" ? t("RUUN.Dialog.previewHealingRoll")
      : needsHitRoll ? (perTargetRolls ? t("RUUN.Dialog.previewPerTarget") : t("RUUN.Dialog.previewSingleRoll"))
        : t("RUUN.Dialog.previewNoHit");
    const preview = `<div class="ruun-spell-preview"><p>${t("RUUN.Dialog.previewCost", {
      mp: c.cost, targets: targets.length,
      method: previewMethod
    })}</p>${previewRows ? `<ul>${previewRows}</ul>` : ""}<small>${t("RUUN.Dialog.previewManualMod")}</small></div>`;
    let html = C.field(t("RUUN.Dialog.spellCrystal"), `<select name="crystal" required>`
      + crystals.map(cr => `<option value="${cr.id}">${foundry.utils.escapeHTML(cr.name)} (${cr.system.charges} ${t("RUUN.Item.charges")})</option>`).join("")
      + "</select>");
    html += C.field(t("RUUN.Dialog.mod"), '<input type="number" name="mod" value="0" step="1">');
    if (c.ranged && !perTargetRolls) {
      const situations = targets.map(target => this._meleeSituation(true, target));
      const detected = situations.includes("own") ? "own" : situations.includes("foreign") ? "foreign" : "";
      html += meleeField(detected);
    }
    if (s.volk === "ork" && d.abilityLeft > 0 && sp.type === "damage") html += C.field(t("RUUN.Ability.ork.title"), '<input type="checkbox" name="might">');
    const o = await C.askDialog({ title: spell.name, content: `${preview}${html}` });
    if (!o) { await clearAreaTemplate(); return; }

    const mod = Number(o.mod) || 0;
    const crystal = this.items.get(o.crystal);
    if (!crystal || crystal.type !== "crystal" || crystal.system.charges < 1) {
      await clearAreaTemplate();
      return ui.notifications.warn(t("RUUN.Warn.noCrystalCharges"));
    }
    if (this.system.mp.value + this.system.mp.temp < c.cost) {
      await clearAreaTemplate();
      return ui.notifications.warn(t("RUUN.Warn.noMana"));
    }
    const mpTempSpent = Math.min(this.system.mp.temp, c.cost);
    const mpValueSpent = c.cost - mpTempSpent;
    if (!(await this._spend("actions"))) { await clearAreaTemplate(); return; }
    await this._spendMana(c.cost);
    await crystal.update({ "system.charges": crystal.system.charges - 1 });
    if (o.might) await this.update({ "system.abilityUsed": this.system.abilityUsed + 1 });
    const resourceUndo = {
      actorUuid: this.uuid,
      actionKind: game.settings.get("ruun", "autoActions") && this.combatant ? "actions" : null,
      mpTemp: mpTempSpent, mpValue: mpValueSpent,
      tempRounds: this.system.tempRounds,
      crystalId: crystal.id, crystalCharges: 1, abilityUses: o.might ? 1 : 0
    };

    const notes = [...resolved.notes];
    if (!perTargetRolls && o.melee === "own") notes.push(t("RUUN.Note.ownMelee"));
    if (!perTargetRolls && o.melee === "foreign") notes.push(t("RUUN.Note.foreignMelee"));

    const list = targets.length ? targets : (sp.type === "damage" ? [] : [{ actor: this }]);
    const rolls = [], cardRolls = [], entries = [];
    let main = null, jumpPenalty = 0;
    const spellTargets = list.slice(0, sp.range === "jump" ? c.targets : list.length);
    const hitResults = [];
    if (perTargetRolls && needsHitRoll) {
      for (const [index, tg] of spellTargets.entries()) {
        const targetNumber = index + 1;
        if (automaticForTarget(tg)) {
          entries.push(C.targetEntry(tg.actor, "auto", { targetNumber }));
          continue;
        }
        const situation = this._meleeSituation(c.ranged, tg);
        const modifiers = [];
        if (mod) modifiers.push({ label: t("RUUN.Card.manualModifier"), value: mod });
        if (situation === "own") modifiers.push({ label: t("RUUN.Card.ownMeleeSource"), value: -4 });
        if (situation === "foreign") modifiers.push({ label: t("RUUN.Card.foreignMeleeSource"), value: -2 });
        if (halflingMod(tg.actor)) modifiers.push({ label: t("RUUN.Card.halflingSource"), value: -2 });
        if (sp.range === "jump" && jumpPenalty) {
          modifiers.push({ label: t("RUUN.Card.jumpSource"), value: -jumpPenalty });
        }
        const modifier = modifiers.reduce((sum, item) => sum + item.value, 0);
        const r = await C.rollD20(this, baseThreshold, { modifier, modifiers });
        const name = tg.token?.name ?? tg.actor.name;
        rolls.push(r.roll);
        cardRolls.push(C.cardRoll(r, `${targetNumber}. ${name}`));
        hitResults[index] = r;
        main ??= r;
        entries.push(C.targetEntry(tg.actor, r.success ? "hit" : "miss", { targetNumber }));
        if (r.success && sp.range === "jump") jumpPenalty += 1;
      }
    } else {
      if (needsHitRoll) {
        const target = spellTargets[0];
        const halfPenalty = target ? halflingMod(target.actor) : 0;
        if (halfPenalty) notes.push(t("RUUN.Note.halfling"));
        const modifiers = [];
        if (mod) modifiers.push({ label: t("RUUN.Card.manualModifier"), value: mod });
        if (o.melee === "own") modifiers.push({ label: t("RUUN.Card.ownMeleeSource"), value: -4 });
        if (o.melee === "foreign") modifiers.push({ label: t("RUUN.Card.foreignMeleeSource"), value: -2 });
        if (halfPenalty) modifiers.push({ label: t("RUUN.Card.halflingSource"), value: -2 });
        const modifier = modifiers.reduce((sum, item) => sum + item.value, 0);
        main = await C.rollD20(this, baseThreshold, { modifier, modifiers });
        rolls.push(main.roll);
        cardRolls.push(C.cardRoll(main, t("RUUN.Card.spellRoll")));
      }
      for (const [index, tg] of spellTargets.entries()) {
        const targetNumber = index + 1;
        if (automaticForTarget(tg)) {
          entries.push(C.targetEntry(tg.actor, "auto", { targetNumber }));
          continue;
        }
        entries.push(C.targetEntry(tg.actor, main?.success ? "hit" : "miss", { targetNumber }));
      }
    }
    if (sp.range === "jump" && jumpPenalty) notes.push(t("RUUN.Note.jump"));

    const crit = perTargetRolls && needsHitRoll
      ? hitResults.some(r => r?.success && r.crit)
      : !!main?.crit;
    const anyHit = entries.length ? entries.some(x => ["hit", "auto"].includes(x.outcome)) : !!main?.success;
    let effect = null;
    const diceParts = [c.dice, c.extraDice ? `${c.extraDice}d6` : ""].filter(Boolean).join(" + ");
    if (sp.type === "damage" && anyHit) {
      let flat = c.flat + c.extraFlat + s.bonus.spellDamage;
      if (s.volk === "ork") flat += 1;
      if (o.might) flat += fl(s.attributes.zg.eff / 2);
      const makeDamageEffect = isCrit => {
        const formula = `${isCrit ? C.doubleDice(diceParts) : diceParts} ${flat < 0 ? "-" : "+"} ${Math.abs(flat)}`;
        return {
          type: "damage", total: null, formula, element: sp.element, crit: isCrit,
          label: t("RUUN.Card.damageOf", { el: E(sp.element) }), breakdown: ""
        };
      };
      if (sp.range === "jump") {
        for (const [index, entry] of entries.entries()) {
          if (entry.outcome === "hit") entry.effect = makeDamageEffect(!!hitResults[index]?.crit);
        }
      } else {
        effect = makeDamageEffect(crit);
      }
    } else if (sp.type === "heal") {
      const formula = `${diceParts} + ${c.flat + c.extraFlat}`;
      const hr = await new Roll(formula).evaluate();
      rolls.push(hr);
      effect = { type: "heal", total: hr.total, formula, label: t("RUUN.Card.healing"), breakdown: hr.result };
    } else if (sp.type === "buff" && anyHit) {
      const attrName = RUUN.derivedBuffKeys.includes(sp.buffAttr) ? t(`RUUN.Derived.${sp.buffAttr}`) : attrLabel(sp.buffAttr);
      effect = {
        type: "buff", attr: sp.buffAttr, value: sp.buffValue, total: sp.buffValue,
        label: t("RUUN.Card.buffLabel", { attr: attrName, value: sp.buffValue > 0 ? `+${sp.buffValue}` : sp.buffValue }),
        breakdown: t("RUUN.Card.twoRounds")
      };
    }
    for (const tr of ["a", "b", "c"]) if (sp.traits[tr].text?.trim()) notes.push(sp.traits[tr].text.trim());

    const card = {
      kind: "spell", title: spell.name, img: spell.img, actorUuid: this.uuid,
      subtitle: `${E(sp.element)} · ${t("RUUN.Card.mpCost", { n: c.cost })} · ${t("RUUN.Card.crystalCharge")}: ${crystal.name}`,
      rolls: cardRolls, effect, targets: entries, numberTargets: true, notes,
      resourceUndo,
      melee: sp.range === "touch", parryable: sp.type === "damage"
        || (sp.type === "buff" && sp.buffValue < 0)
    };
    await clearAreaTemplate();
    await C.postCard(card, { rolls, actor: this });
  }

  /* ------------------------ Schaden & Heilung ------------------------ */

  async applyDamage({ amount, element = "", melee = false, attackerUuid = null, crit = false }) {
    const s = this.system, d = s.derived;
    if (this.statuses.has("dead")) return { dealt: 0, summary: t("RUUN.Card.alreadyDead") };
    const before = { lp: s.lp.value, temp: s.lp.temp, fate: s.fate.used, dead: false, abilityUsed: s.abilityUsed };
    const bits = [];
    let dmg = Math.max(0, Math.floor(amount));
    if (element && d.resistances.has(element)) { dmg = Math.ceil(dmg / 2); bits.push(t("RUUN.Card.resisted")); }
    let red = d.armorReduction;
    if (s.volk === "zwerg") red += 1;
    if (element && s.volk === "mensch") red += 1;
    if (red) { dmg = Math.max(0, dmg - red); bits.push(t("RUUN.Card.reduced", { n: red })); }

    const lethal = dmg > 0 && dmg >= s.lp.value + s.lp.temp;
    if (dmg > 0 && s.volk === "halbling" && d.abilityLeft > 0 && (crit || lethal)) {
      const yes = await C.askUser(C.ownerOf(this), {
        title: t("RUUN.Ability.halbling.title"),
        content: `<p>${t("RUUN.Dialog.luckPrompt", { name: this.name })}</p>`,
        yes: t("RUUN.Ability.halbling.title"), no: t("RUUN.Dialog.noLuck"), icon: "fa-solid fa-clover"
      });
      if (yes) {
        await this.update({ "system.abilityUsed": s.abilityUsed + 1 });
        C.floatText(this, t("RUUN.Card.annulled"), "buff");
        return { dealt: 0, summary: t("RUUN.Card.annulled"), before };
      }
    }

    const prev = s.lp.value;
    let hp = prev;
    if (dmg > 0) {
      const absorbed = Math.min(s.lp.temp, dmg);
      hp = Math.max(0, prev - (dmg - absorbed));
      await this.update({ "system.lp.value": hp, "system.lp.temp": s.lp.temp - absorbed });
    }
    if (melee && attackerUuid && s.volk === "tiefling") {
      const attacker = await C.resolveActor(attackerUuid);
      if (attacker) {
        await attacker.applyDamage({ amount: 1, element: "feuer" });
        bits.push(t("RUUN.Card.auraBurn", { name: attacker.name }));
      }
    }
    C.floatText(this, dmg > 0 ? `−${dmg}` : "0", "damage");
    if (hp === 0 && prev > 0) await this._onZeroLp();
    before.dead = false;
    const summary = [t("RUUN.Card.damageTaken", { n: dmg }), ...bits].join(" · ");
    return { dealt: dmg, summary, before };
  }

  /** Token-Balken und Direktänderungen berücksichtigen temporäre Punkte: Verluste mindern zuerst die temporären Punkte. */
  async modifyTokenAttribute(attribute, value, isDelta = false, isBar = true) {
    const pool = ["lp", "mp"].includes(attribute) ? this.system[attribute] : null;
    if (!pool || !isBar || !pool.temp) return super.modifyTokenAttribute(attribute, value, isDelta, isBar);
    const combined = pool.value + pool.temp;
    const next = Math.max(0, Math.min(pool.max + pool.temp, isDelta ? combined + value : value));
    let newValue = pool.value, newTemp = pool.temp;
    if (next >= combined) newValue = Math.min(pool.max, pool.value + (next - combined));
    else {
      const loss = combined - next, absorbed = Math.min(pool.temp, loss);
      newTemp = pool.temp - absorbed;
      newValue = Math.max(0, pool.value - (loss - absorbed));
    }
    return this.update({ [`system.${attribute}.value`]: newValue, [`system.${attribute}.temp`]: newTemp });
  }

  async applyHealing(amount) {
    const s = this.system;
    const before = s.lp.value;
    const snapshot = { lp: s.lp.value, temp: s.lp.temp, fate: s.fate.used, dead: this.statuses.has("dead"), abilityUsed: s.abilityUsed };
    const v = Math.min(s.lp.max, before + Math.max(0, amount));
    await this.update({ "system.lp.value": v });
    if (v > 0 && this.statuses.has("dead")) await this.toggleStatusEffect("dead", { active: false });
    C.floatText(this, `+${v - before}`, "heal");
    return { summary: t("RUUN.Card.healed", { n: v - before }), before: snapshot };
  }

  /** Buff/Debuff für 2 Kampfrunden. Insgesamt höchstens +2 bzw. −2 je Wert. */
  async addBuff({ label, attr, value, remaining = RUUN.buffRounds }) {
    const id = foundry.utils.randomID();
    const buffs = this.system.buffs.map(b => ({ ...b }));
    const total = buffs.filter(b => b.attr === attr).reduce((n, b) => n + b.value, 0) + value;
    buffs.push({ id, label, attr, value, remaining });
    await this.update({ "system.buffs": buffs });
    await this._syncBuffEffects();
    const name = RUUN.derivedBuffKeys.includes(attr) ? t(`RUUN.Derived.${attr}`) : attrLabel(attr);
    const capped = Math.abs(total) > RUUN.buffCap;
    C.floatText(this, `${name} ${value > 0 ? "+" : ""}${value}`, value < 0 ? "debuff" : "buff");
    const text = t(value < 0 ? "RUUN.Card.debuffApplied" : "RUUN.Card.buffApplied") + (capped ? ` · ${t("RUUN.Card.buffCapped", { cap: RUUN.buffCap })}` : "");
    return { summary: text, before: { buffId: id } };
  }

  async removeBuff(id) {
    await this.update({ "system.buffs": this.system.buffs.filter(b => b.id !== id).map(b => ({ ...b })) });
    await this._syncBuffEffects();
  }

  /** Wird zu Beginn jeder Kampfrunde aufgerufen: Buffs, Debuffs und temporäre Punkte (Drachenblut) laufen 2 Runden. */
  async tickBuffs() {
    const s = this.system;
    const upd = {};
    if (s.buffs.length) upd["system.buffs"] = s.buffs.map(b => ({ ...b, remaining: b.remaining - 1 })).filter(b => b.remaining > 0);
    if (s.tempRounds > 0) {
      upd["system.tempRounds"] = s.tempRounds - 1;
      if (s.tempRounds - 1 <= 0) Object.assign(upd, { "system.lp.temp": 0, "system.mp.temp": 0 });
    }
    if (!Object.keys(upd).length) return;
    await this.update(upd);
    await this._syncBuffEffects();
  }

  /** Alles, was nur im Kampf gilt, beenden (Kampfende, Rasten). */
  async clearTimed() {
    const s = this.system;
    await this.update({
      "system.buffs": [], "system.tempRounds": 0, "system.lp.temp": 0, "system.mp.temp": 0,
      "system.actions.value": s.actions.max, "system.reactions.value": s.reactions.max, "system.moved": 0, "system.sprinted": false
    });
    await this._syncBuffEffects();
  }

  /** Beginn einer neuen Kampfrunde. */
  async resetRound() {
    const s = this.system;
    await this.update({
      "system.actions.value": s.actions.max, "system.reactions.value": s.reactions.max,
      "system.moved": 0, "system.sprinted": false
    });
  }

  /** Macht einen angewendeten Schaden/Heilung/Buff rückgängig. */
  async undoApplied(snap) {
    if (snap.buffId) return this.removeBuff(snap.buffId);
    await this.update({
      "system.lp.value": snap.lp, "system.lp.temp": snap.temp, "system.fate.used": snap.fate, "system.abilityUsed": snap.abilityUsed
    });
    if (!snap.dead && this.statuses.has("dead")) {
      await this.toggleStatusEffect("dead", { active: false });
      for (const c of game.combat?.combatants ?? []) if (c.actorId === this.id && c.defeated) await c.update({ defeated: false });
    }
    C.floatText(this, "↺", "buff");
  }

  /** Sichtbare Symbole am Token für Buffs/Debuffs (ändern keine Spielwerte). */
  async _syncBuffEffects() {
    try {
      const buffs = this.system.buffs;
      const have = this.effects.filter(e => e.getFlag("ruun", "buffId"));
      const stale = have.filter(e => !buffs.some(b => b.id === e.getFlag("ruun", "buffId"))).map(e => e.id);
      if (stale.length) await this.deleteEmbeddedDocuments("ActiveEffect", stale);
      const current = new Map(have.map(effect => [effect.getFlag("ruun", "buffId"), effect]));
      const updates = buffs.flatMap(buff => {
        const effect = current.get(buff.id);
        if (!effect) return [];
        const attrName = RUUN.derivedBuffKeys.includes(buff.attr) ? t(`RUUN.Derived.${buff.attr}`) : attrLabel(buff.attr);
        const name = `${buff.label}: ${attrName} ${buff.value > 0 ? "+" : ""}${buff.value} · ${buff.remaining} ${t("RUUN.Sheet.rounds")}`;
        return effect.name === name ? [] : [{ _id: effect.id, name }];
      });
      if (updates.length) await this.updateEmbeddedDocuments("ActiveEffect", updates);
      const missing = buffs.filter(b => !have.some(e => e.getFlag("ruun", "buffId") === b.id));
      if (missing.length) {
        await this.createEmbeddedDocuments("ActiveEffect", missing.map(b => {
          const name = RUUN.derivedBuffKeys.includes(b.attr) ? t(`RUUN.Derived.${b.attr}`) : attrLabel(b.attr);
          return {
            name: `${b.label}: ${name} ${b.value > 0 ? "+" : ""}${b.value} · ${b.remaining} ${t("RUUN.Sheet.rounds")}`,
            img: b.value < 0 ? "icons/svg/downgrade.svg" : "icons/svg/upgrade.svg",
            flags: { ruun: { buffId: b.id } }
          };
        }));
      }
    } catch (err) {
      console.warn("Ruun | Effekt-Symbol konnte nicht synchronisiert werden", err);
    }
  }

  /** Schmerzstufe als Token-Symbol. */
  async _syncPainEffect() {
    try {
      const stage = this.system.derived?.pain ?? 0;
      const existing = this.effects.find(e => e.getFlag("ruun", "pain") !== undefined);
      if (!stage) return void (await existing?.delete());
      const name = t("RUUN.Sheet.painStage", { n: stage });
      if (!existing) {
        await this.createEmbeddedDocuments("ActiveEffect", [{ name, img: "icons/svg/blood.svg", flags: { ruun: { pain: stage } } }]);
      } else if (existing.getFlag("ruun", "pain") !== stage) {
        await existing.update({ name, "flags.ruun.pain": stage });
      }
    } catch (err) {
      console.warn("Ruun | Schmerz-Symbol konnte nicht gesetzt werden", err);
    }
  }

  async _onZeroLp() {
    const s = this.system, d = s.derived;
    const tableName = game.settings.get("ruun", "badThingsTable");
    if (tableName) await game.tables.getName(tableName)?.draw();
    if (!d.hasFate) return this._die();
    const n = s.fate.used;
    if (n >= 3) {
      await this._chatNote(t("RUUN.Fate.final", { name: this.name }));
      return this._die();
    }
    const thr = RUUN.fate[n];
    const r = await C.rollD20(this, thr, { pain: false });
    await this.update({ "system.fate.used": n + 1, ...(r.success ? { "system.lp.value": 1 } : {}) });
    await C.postCard({
      kind: "fate", title: t("RUUN.Fate.title"), subtitle: t("RUUN.Fate.throwN", { n: n + 1, thr }),
      img: this.img, actorUuid: this.uuid, rolls: [C.cardRoll(r, t("RUUN.Fate.roll"))],
      notes: [r.success ? t("RUUN.Fate.survived") : t("RUUN.Fate.died")]
    }, { rolls: [r.roll], actor: this, auto: false });
    if (!r.success) await this._die();
  }

  async _die() {
    try {
      await this.toggleStatusEffect("dead", { active: true, overlay: true });
      for (const c of game.combat?.combatants ?? []) if (c.actorId === this.id && !c.defeated) await c.update({ defeated: true });
    } catch (err) {
      console.warn("Ruun | Tod konnte nicht vollständig markiert werden", err);
    }
  }

  async takeDamage() {
    const opts = `<option value="">${t("RUUN.Element.physical")}</option>`
      + Object.keys(RUUN.elements).map(k => `<option value="${k}">${E(k)}</option>`).join("");
    const o = await C.askDialog({
      title: t("RUUN.Combat.takeDamage"),
      content: C.field(t("RUUN.Dialog.amount"), '<input type="number" name="amount" value="1" min="0" step="1">')
        + C.field(t("RUUN.Dialog.element"), `<select name="element">${opts}</select>`)
    });
    if (!o) return;
    const res = await this.applyDamage({ amount: Number(o.amount) || 0, element: o.element });
    await this._chatNote(`<strong>${this.name}</strong>: ${res.summary}`);
  }

  /* -------------------------- Rasten & Fähigkeiten -------------------------- */

  async rest(kind) {
    const s = this.system;
    const ko = s.attributes.ko.eff, kl = s.attributes.kl.eff;
    const upd = {};
    let lp, mp;
    if (kind === "short") {
      if (s.rests.short >= 3) return ui.notifications.warn(t("RUUN.Warn.shortRestLimit"));
      lp = fl(ko / 2); mp = fl(kl / 2);
      upd["system.rests.short"] = s.rests.short + 1;
    } else if (kind === "long") {
      if (s.rests.long >= 1) return ui.notifications.warn(t("RUUN.Warn.longRestLimit"));
      lp = ko; mp = kl;
      Object.assign(upd, { "system.rests.long": s.rests.long + 1, "system.abilityUsed": 0, "system.lp.temp": 0, "system.mp.temp": 0 });
    } else {
      lp = s.lp.max; mp = s.mp.max;
      Object.assign(upd, {
        "system.rests.short": 0, "system.rests.long": 0, "system.abilityUsed": 0, "system.lp.temp": 0, "system.mp.temp": 0
      });
    }
    const nlp = Math.min(s.lp.max, s.lp.value + lp), nmp = Math.min(s.mp.max, s.mp.value + mp);
    upd["system.lp.value"] = nlp;
    upd["system.mp.value"] = nmp;
    Object.assign(upd, { "system.buffs": [], "system.tempRounds": 0, "system.lp.temp": 0, "system.mp.temp": 0 });
    await this.update(upd);
    await this._syncBuffEffects();
    await this._chatNote(t(`RUUN.Rest.msg_${kind}`, { name: this.name, lp: nlp - s.lp.value, mp: nmp - s.mp.value }));
  }

  async useAbility() {
    const s = this.system, d = s.derived;
    if (d.abilityLeft <= 0) return ui.notifications.warn(t("RUUN.Warn.noAbility"));
    const title = t(`RUUN.Ability.${s.volk}.title`);
    const use = () => this.update({ "system.abilityUsed": s.abilityUsed + 1 });
    switch (s.volk) {
      case "mensch": case "elf": case "ork":
        return ui.notifications.info(t(`RUUN.Ability.${s.volk}.hint`));
      case "zwerg": {
        await use();
        await this.update({ "system.buffs": s.buffs.filter(b => b.value >= 0).map(b => ({ ...b })) });
        await this._syncBuffEffects();
        const ids = this.effects.filter(ef => ef.statuses.size).map(ef => ef.id);
        if (ids.length) await this.deleteEmbeddedDocuments("ActiveEffect", ids);
        return this._chatNote(t("RUUN.Ability.zwerg.msg", { name: this.name }));
      }
      case "halbling":
        await use();
        return this._chatNote(t("RUUN.Ability.halbling.msg", { name: this.name }));
      case "dragoner": {
        const n = 10 + s.level;
        await use();
        await this.update({ "system.lp.temp": n, "system.mp.temp": n, "system.tempRounds": RUUN.buffRounds });
        return this._chatNote(t("RUUN.Ability.dragoner.msg", { name: this.name, n }));
      }
      case "tiefling": {
        const targets = C.getTargets();
        if (!targets.length) return ui.notifications.warn(t("RUUN.Warn.selectTarget"));
        return this.vergeltungsfeuer(targets);
      }
    }
  }

  /** Tiefling-Aktiv: 2W6 Feuerschaden als Reaktion auf den Angreifer. */
  async vergeltungsfeuer(targets) {
    if (this.system.derived.abilityLeft <= 0) return ui.notifications.warn(t("RUUN.Warn.noAbility"));
    if (!(await this._spend("reactions"))) return;
    await this.update({ "system.abilityUsed": this.system.abilityUsed + 1 });
    const roll = await new Roll("2d6").evaluate();
    await C.postCard({
      kind: "ability", title: t("RUUN.Ability.tiefling.title"), img: this.img, actorUuid: this.uuid, rolls: [], parryable: false,
      effect: { type: "damage", total: roll.total, formula: "2d6", element: "feuer", crit: false, label: t("RUUN.Card.damageOf", { el: E("feuer") }), breakdown: roll.result },
      targets: targets.map(tg => C.targetEntry(tg.actor, "auto"))
    }, { rolls: [roll], actor: this });
  }

  async resetFate() {
    await this.update({ "system.fate.used": 0 });
    await this._chatNote(t("RUUN.Fate.reset", { name: this.name }));
  }

  /** Sprint: 1 Aktion für doppelte Bewegung (20 m statt 10 m). */
  async sprint() {
    if (this.system.sprinted) return ui.notifications.info(t("RUUN.Move.alreadySprinted"));
    if (!(await this._spend("actions"))) return false;
    await this.update({ "system.sprinted": true });
    await this._chatNote(t("RUUN.Combat.sprintMsg", { name: this.name }));
    return true;
  }

  /** Zählt zurückgelegte Meter in der Runde (10 m frei, 20 m mit Sprint) und bietet bei Überschreitung den Sprint an. */
  async addMovement(dist) {
    const moved = Math.round((this.system.moved + dist) * 10) / 10;
    await this.update({ "system.moved": moved });
    if (moved <= this.system.derived.moveLimit) return;
    if (!this.system.sprinted && this.system.actions.value > 0) {
      const yes = await C.askLocal({
        title: t("RUUN.Move.title"), content: `<p>${t("RUUN.Move.exceeded", { name: this.name, moved, free: 10 })}</p>`,
        yes: t("RUUN.Move.useSprint"), no: t("RUUN.Move.no"), icon: "fa-solid fa-person-running"
      });
      if (yes && (await this.sprint()) && moved <= 20) return;
    }
    ui.notifications.warn(t("RUUN.Move.over", { name: this.name, moved, limit: this.system.derived.moveLimit }));
  }

  /** Zauber: Reichweiten prüfen (Nahkampf 1 m oder Fernkampf) und Flächen in Ziele umwandeln. Null = nichts zu treffen. */
  async _resolveSpellTargets(spell, targets, o) {
    const sp = spell.system, c = sp.calc, notes = [];
    const nameOf = tg => tg.token?.name ?? tg.actor.name;
    const check = game.settings.get("ruun", "checkRange");
    const reachOk = d => (c.ranged ? d <= c.meters : G.inMelee(d));
    const distTo = tg => {
      if (tg.actor === this) return 0;
      const me = G.tokenDocOf(this), targetDoc = tg.token?.document ?? tg.token ?? G.tokenDocOf(tg.actor);
      return me && targetDoc ? G.edgeDistance(me, targetDoc) : G.distanceBetween(this, tg.actor);
    };
    if (sp.range === "area") {
      const center = o.centerPoint;
      if (!center) return null;
      if (check) {
        const d = G.distanceToPoint(this, center);
        if (d !== null && !reachOk(d)) { ui.notifications.warn(t("RUUN.Warn.spellOutOfRange")); return null; }
      }
      const clearTemplate = await G.flashTemplate(center, c.radius, ELEMENT_COLORS[sp.element], 60000);
      const harmful = sp.type === "damage" || (sp.type === "buff" && sp.buffValue < 0);
      const disposition = C.dispositionOf(this);
      const inside = G.tokensWithinPoint(center, c.radius, d => !isDead(d.actor) && d.actor !== this
        && (harmful ? C.dispositionOf(d.actor) !== disposition : C.dispositionOf(d.actor) === disposition))
        .map(d => ({ token: d, actor: d.actor }));
      if (!inside.length) {
        await clearTemplate?.();
        ui.notifications.warn(t("RUUN.Warn.noTargetsInArea"));
        return null;
      }
      notes.push(t("RUUN.Note.area", { n: inside.length, r: c.radius }));
      return { targets: inside, notes, clearTemplate };
    }
    if (!check) return { targets, notes };
    const kept = [];
    for (const tg of targets) {
      const d = distTo(tg);
      let ok = true, hopFail = null;
      if (d !== null) {
        if (sp.range === "jump" && kept.length) {
          const previous = kept.at(-1);
          const prevDoc = previous.token?.document ?? previous.token ?? G.tokenDocOf(previous.actor);
          const targetDoc = tg.token?.document ?? tg.token ?? G.tokenDocOf(tg.actor);
          const hop = prevDoc && targetDoc ? G.edgeDistance(prevDoc, targetDoc) : G.distanceBetween(previous.actor, tg.actor); // Sprungweite 2 m
          ok = hop === null || hop <= 2.5;
          if (!ok) hopFail = { prev: nameOf(previous), dist: Math.round(hop * 10) / 10 };
        } else ok = reachOk(d);
      }
      if (ok) kept.push(tg);
      else if (hopFail) {
        const msg = t("RUUN.Note.outOfHop", { name: nameOf(tg), ...hopFail });
        notes.push(msg);
        ui.notifications.warn(msg);
      } else notes.push(t("RUUN.Note.outOfRange", { name: nameOf(tg) }));
    }
    if (!kept.length) { ui.notifications.warn(t("RUUN.Warn.spellOutOfRange")); return null; }
    return { targets: kept, notes };
  }
}
