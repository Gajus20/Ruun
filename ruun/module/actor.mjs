import { RUUN, t } from "./config.mjs";
import { vitalMax } from "./data.mjs";
import * as C from "./chat.mjs";

const { DialogV2 } = foundry.applications.api;
const fl = Math.floor;
const E = key => (key ? t(`RUUN.Element.${key}`) : t("RUUN.Element.physical"));
const attrLabel = k => t(`RUUN.Attr.${k}`);
const halflingMod = actor => (actor.system.volk === "halbling" && actor.system.besideAlly ? 2 : 0);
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
    const buffSum = key => s.buffs.filter(b => b.attr === key).reduce((n, b) => n + b.value, 0);
    for (const k of RUUN.attrKeys) s.attributes[k].eff = s.attributes[k].value + buffSum(k);
    const e = k => s.attributes[k].eff;
    const armor = this.items.find(i => i.type === "armor" && i.system.equipped);
    const shield = this.items.find(i => i.type === "shield" && i.system.equipped);
    const d = (s.derived = {});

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
    if (this.type === "character") proto.actorLink = true;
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
      const r = await C.rollD20(this, s.attributes[k].eff + mod);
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

  async _attackDialog(weapon, target) {
    const s = this.system, d = s.derived, ws = weapon.system;
    const others = ws.equipped && ws.dualWield && ws.category !== "heavy"
      ? this.items.filter(i => i.type === "weapon" && i.system.equipped
        && i.id !== weapon.id && i.system.category !== "heavy")
      : [];
    let html = target ? `<p class="hint">${t("RUUN.Dialog.target", { name: target.token?.name ?? target.actor.name })}</p>` : `<p class="hint">${t("RUUN.Dialog.noTarget")}</p>`;
    html += C.field(t("RUUN.Dialog.mod"), '<input type="number" name="mod" value="0" step="1">');
    if (ws.ranged) {
      html += C.field(t("RUUN.Dialog.rangedMelee"), `<select name="melee"><option value="">–</option>
        <option value="own">${t("RUUN.Dialog.ownMelee")}</option><option value="foreign">${t("RUUN.Dialog.foreignMelee")}</option></select>`);
    }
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

  async attack(weapon, { params = null, retry = false } = {}) {
    const target = C.getTargets()[0] ?? null;
    if (!target && !retry) return ui.notifications.warn(t("RUUN.Warn.selectTarget"));
    if (retry) return this._performAttack(weapon, params, target, !!params.second);
    const o = await this._attackDialog(weapon, target);
    if (!o) return;
    if (o.opportunity && target?.actor.system.volk === "elf") return ui.notifications.warn(t("RUUN.Warn.elfNoOpportunity"));
    if (!(await this._spend(o.opportunity ? "reactions" : "actions"))) return;
    if (o.finte || o.might) await this.update({ "system.abilityUsed": this.system.abilityUsed + 1 });
    const secondWeapon = this.items.get(o.secondId);
    const validSecond = secondWeapon?.type === "weapon" && secondWeapon.system.equipped
      && secondWeapon.system.category !== "heavy" ? secondWeapon : null;
    await this._performAttack(weapon, o, target, false, validSecond);
  }

  async _performAttack(weapon, o, target, second, secondWeapon = null) {
    const s = this.system, d = s.derived;
    const e = k => s.attributes[k].eff;
    const attacks = [ { weapon, second } ];
    if (secondWeapon) attacks.push({ weapon: secondWeapon, second: true });

    const resolveAttack = async ({ weapon: attackWeapon, second: isSecond }) => {
      const ws = attackWeapon.system, ranged = ws.ranged, notes = [];
      let thr = (ranged ? d.tf : d.tn) + ws.tnMod + o.mod;
      if (ws.tnMod) notes.push(t("RUUN.Note.weaponMod", { mod: C.signed(ws.tnMod) }));
      if (ranged && o.melee === "own") { thr -= 4; notes.push(t("RUUN.Note.ownMelee")); }
      if (ranged && o.melee === "foreign") { thr -= 2; notes.push(t("RUUN.Note.foreignMelee")); }
      if (isSecond) { thr -= 2; notes.push(t("RUUN.Note.secondAttack")); }
      if (target && halflingMod(target.actor)) { thr -= 2; notes.push(t("RUUN.Note.halfling")); }

      const r = await C.rollD20(this, thr, { critRange: ws.critRange });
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
        damageRoll = await new Roll(formula).evaluate();
        effect = {
          type: "damage", total: Math.max(0, damageRoll.total), formula, element: ws.element, crit,
          label: t("RUUN.Card.damageOf", { el: E(ws.element) }), breakdown: damageRoll.result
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
      melee: results.every(result => !result.ranged), parryable: true
    };
    if (s.volk === "mensch" && !dualWield && !results[0].r.success && d.abilityLeft > 0) {
      card.retry = { kind: "attack", weaponUuid: weapon.uuid, params: { ...o, secondId: "", second } };
    }
    await C.postCard(card, { rolls, actor: this });
  }

  /* ------------------------------ Parade ------------------------------ */

  async parry({ messageId = null, index = 0, retry = false } = {}) {
    const d = this.system.derived;
    if (!d.canParry) return ui.notifications.warn(t("RUUN.Warn.cannotParry"));
    if (!retry && !(await this._spend("reactions"))) return;
    const r = await C.rollD20(this, d.parade);
    const card = {
      kind: "parry", title: t("RUUN.Combat.parry"), img: this.img, actorUuid: this.uuid,
      rolls: [C.cardRoll(r, t("RUUN.Combat.parry"))],
      notes: [r.success ? t("RUUN.Card.parryOk") : t("RUUN.Card.parryFail")]
    };
    if (this.system.volk === "mensch" && !r.success && d.abilityLeft > 0) card.retry = { kind: "parry", parry: { messageId, index } };
    await C.postCard(card, { rolls: [r.roll], actor: this, auto: false });
    if (messageId) {
      await C.requestGM({ action: "patch", messageId, changes: { [`targets.${index}.parryTried`]: true, [`targets.${index}.parried`]: r.success } });
    }
    return r.success;
  }

  /* ------------------------------- Magie ------------------------------- */

  async castSpell(spell) {
    const s = this.system, d = s.derived, sp = spell.system, c = sp.calc;
    if (!sp.prepared) return ui.notifications.warn(t("RUUN.Warn.notPrepared"));
    if (c.traitCount && !sp.approved && !game.user.isGM) return ui.notifications.warn(t("RUUN.Warn.needsApproval"));
    const targets = C.getTargets();
    if (!targets.length) return ui.notifications.warn(t("RUUN.Warn.selectTarget"));
    const crystals = this.items.filter(i => i.type === "crystal" && i.system.charges > 0);
    if (!crystals.length) return ui.notifications.warn(t("RUUN.Warn.noCrystalCharges"));
    if (s.mp.value + s.mp.temp < c.cost) return ui.notifications.warn(t("RUUN.Warn.noMana"));

    let html = C.field(t("RUUN.Dialog.spellCrystal"), `<select name="crystal" required>`
      + crystals.map(cr => `<option value="${cr.id}">${foundry.utils.escapeHTML(cr.name)} (${cr.system.charges} ${t("RUUN.Item.charges")})</option>`).join("")
      + "</select>");
    html += C.field(t("RUUN.Dialog.mod"), '<input type="number" name="mod" value="0" step="1">');
    if (sp.range !== "touch") {
      html += C.field(t("RUUN.Dialog.rangedMelee"), `<select name="melee"><option value="">–</option>
        <option value="own">${t("RUUN.Dialog.ownMelee")}</option><option value="foreign">${t("RUUN.Dialog.foreignMelee")}</option></select>`);
    }
    if (s.volk === "ork" && d.abilityLeft > 0 && sp.type === "damage") html += C.field(t("RUUN.Ability.ork.title"), '<input type="checkbox" name="might">');
    const o = await C.askDialog({ title: spell.name, content: `<p class="hint">${t("RUUN.Dialog.spellCost", { n: c.cost })}</p>${html}` });
    if (!o) return;

    const mod = Number(o.mod) || 0;
    const crystal = this.items.get(o.crystal);
    if (!crystal || crystal.type !== "crystal" || crystal.system.charges < 1) {
      return ui.notifications.warn(t("RUUN.Warn.noCrystalCharges"));
    }
    if (this.system.mp.value + this.system.mp.temp < c.cost) return ui.notifications.warn(t("RUUN.Warn.noMana"));
    if (!(await this._spend("actions"))) return;
    await this._spendMana(c.cost);
    await crystal.update({ "system.charges": crystal.system.charges - 1 });
    if (o.might) await this.update({ "system.abilityUsed": this.system.abilityUsed + 1 });

    let thr0 = s.attributes.zg.eff + mod;
    const notes = [];
    if (o.melee === "own") { thr0 -= 4; notes.push(t("RUUN.Note.ownMelee")); }
    if (o.melee === "foreign") { thr0 -= 2; notes.push(t("RUUN.Note.foreignMelee")); }

    const list = targets.length ? targets : (sp.type === "damage" ? [] : [{ actor: this }]);
    const rolls = [], cardRolls = [], entries = [];
    let main = null, jumpIndex = 0, jumpContinues = true;
    const spellTargets = list.slice(0, sp.range === "jump" ? c.targets : list.length);
    const needsHitRoll = sp.type === "damage" || (sp.type === "buff" && sp.buffValue < 0);
    const automaticForTarget = tg => sp.type === "heal"
      || (sp.type === "buff" && sp.buffValue >= 0 && C.isAlly(this, tg.actor))
      || (!needsHitRoll && !C.isAlly(this, tg.actor));
    if (sp.range === "jump") {
      for (const tg of spellTargets) {
        if (!jumpContinues) {
          entries.push(C.targetEntry(tg.actor, "skipped"));
          continue;
        }
        if (automaticForTarget(tg)) {
          entries.push(C.targetEntry(tg.actor, "auto"));
          jumpIndex++;
          continue;
        }
        const r = await C.rollD20(this, thr0 - jumpIndex - halflingMod(tg.actor));
        rolls.push(r.roll);
        cardRolls.push(C.cardRoll(r, tg.token?.name ?? tg.actor.name));
        main ??= r;
        entries.push(C.targetEntry(tg.actor, r.success ? "hit" : "miss"));
        jumpIndex++;
        if (!r.success) jumpContinues = false;
      }
    } else {
      if (needsHitRoll) {
        main = await C.rollD20(this, thr0);
        rolls.push(main.roll);
        cardRolls.push(C.cardRoll(main, t("RUUN.Card.spellRoll")));
      }
      for (const tg of spellTargets) {
        if (automaticForTarget(tg)) {
          entries.push(C.targetEntry(tg.actor, "auto"));
          continue;
        }
        const hit = main && (main.natural === 1 || main.total <= thr0 - halflingMod(tg.actor));
        entries.push(C.targetEntry(tg.actor, hit ? "hit" : "miss"));
      }
    }
    if (sp.range === "jump" && jumpIndex > 1) notes.push(t("RUUN.Note.jump"));

    const crit = !!main?.crit;
    const anyHit = entries.length ? entries.some(x => ["hit", "auto"].includes(x.outcome)) : !!main?.success;
    let effect = null;
    const diceParts = [c.dice, c.extraDice ? `${c.extraDice}d6` : ""].filter(Boolean).join(" + ");
    if (sp.type === "damage" && anyHit) {
      let flat = c.flat + c.extraFlat + s.bonus.spellDamage;
      if (s.volk === "ork") flat += 1;
      if (o.might) flat += fl(s.attributes.zg.eff / 2);
      const formula = `${crit ? C.doubleDice(diceParts) : diceParts} ${flat < 0 ? "-" : "+"} ${Math.abs(flat)}`;
      const dr = await new Roll(formula).evaluate();
      rolls.push(dr);
      effect = {
        type: "damage", total: Math.max(0, dr.total), formula, element: sp.element, crit,
        label: t("RUUN.Card.damageOf", { el: E(sp.element) }), breakdown: dr.result
      };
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
      rolls: cardRolls, effect, targets: entries, notes,
      melee: sp.range === "touch", parryable: sp.type === "damage"
        || (sp.type === "buff" && sp.buffValue < 0)
    };
    await C.postCard(card, { rolls, actor: this });
  }

  /* ------------------------ Schaden & Heilung ------------------------ */

  async applyDamage({ amount, element = "", melee = false, attackerUuid = null, crit = false }) {
    const s = this.system, d = s.derived;
    if (this.statuses.has("dead")) return { dealt: 0, summary: t("RUUN.Card.alreadyDead") };
    const bits = [];
    let dmg = Math.max(0, Math.floor(amount));
    if (element && d.resistances.has(element)) { dmg = Math.ceil(dmg / 2); bits.push(t("RUUN.Card.resisted")); }
    let red = d.armorReduction;
    if (s.volk === "zwerg") red += 1;
    if (element && s.volk === "mensch") red += 1;
    if (red) { dmg = Math.max(0, dmg - red); bits.push(t("RUUN.Card.reduced", { n: red })); }

    const lethal = dmg > 0 && dmg >= s.lp.value + s.lp.temp;
    if (dmg > 0 && s.volk === "halbling" && d.abilityLeft > 0 && (crit || lethal)) {
      const yes = await DialogV2.confirm({
        window: { title: t("RUUN.Ability.halbling.title") },
        content: `<p>${t("RUUN.Dialog.luckPrompt", { name: this.name })}</p>`, rejectClose: false
      });
      if (yes) {
        await this.update({ "system.abilityUsed": s.abilityUsed + 1 });
        return { dealt: 0, summary: t("RUUN.Card.annulled") };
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
    if (hp === 0 && prev > 0) await this._onZeroLp();
    const summary = [t("RUUN.Card.damageTaken", { n: dmg }), ...bits].join(" · ");
    return { dealt: dmg, summary };
  }

  async applyHealing(amount) {
    const s = this.system;
    const before = s.lp.value;
    const v = Math.min(s.lp.max, before + Math.max(0, amount));
    await this.update({ "system.lp.value": v });
    if (v > 0 && this.statuses.has("dead")) await this.toggleStatusEffect("dead", { active: false });
    return { summary: t("RUUN.Card.healed", { n: v - before }) };
  }

  async addBuff({ label, attr, value, remaining = 2 }) {
    const buffs = this.system.buffs.map(b => ({ ...b }));
    buffs.push({ id: foundry.utils.randomID(), label, attr, value, remaining });
    await this.update({ "system.buffs": buffs });
    return { summary: t("RUUN.Card.buffApplied") };
  }

  async removeBuff(id) {
    await this.update({ "system.buffs": this.system.buffs.filter(b => b.id !== id).map(b => ({ ...b })) });
  }

  /** Wird zu Beginn jeder Kampfrunde aufgerufen. */
  async tickBuffs() {
    const buffs = this.system.buffs;
    if (!buffs.length) return;
    await this.update({ "system.buffs": buffs.map(b => ({ ...b, remaining: b.remaining - 1 })).filter(b => b.remaining > 0) });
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
    await this.update(upd);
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
        await this.update({ "system.lp.temp": n, "system.mp.temp": n });
        return this._chatNote(t("RUUN.Ability.dragoner.msg", { name: this.name, n }));
      }
      case "tiefling": {
        if (!(await this._spend("reactions"))) return;
        await use();
        const roll = await new Roll("2d6").evaluate();
        await C.postCard({
          kind: "ability", title, img: this.img, actorUuid: this.uuid, rolls: [], parryable: false,
          effect: { type: "damage", total: roll.total, formula: "2d6", element: "feuer", crit: false, label: t("RUUN.Card.damageOf", { el: E("feuer") }), breakdown: roll.result },
          targets: C.getTargets().map(tg => C.targetEntry(tg.actor, "auto"))
        }, { rolls: [roll], actor: this });
      }
    }
  }

  async resetFate() {
    await this.update({ "system.fate.used": 0 });
    await this._chatNote(t("RUUN.Fate.reset", { name: this.name }));
  }

  async sprint() {
    if (!(await this._spend("actions"))) return;
    await this._chatNote(t("RUUN.Combat.sprintMsg", { name: this.name }));
  }
}
