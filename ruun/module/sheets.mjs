import { RUUN, t } from "./config.mjs";
import { SpellBuilder, LevelUp } from "./apps.mjs";

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ActorSheetV2, ItemSheetV2 } = foundry.applications.sheets;

const opts = (keys, prefix) => keys.map(k => ({ value: k, label: t(`${prefix}.${k}`) }));
const itemOf = (sheet, target) => sheet.document.items.get(target.closest("[data-item-id]")?.dataset.itemId);
const sgn = n => (n > 0 ? `+${n}` : `${n}`);
const ICONS = {
  weapon: "icons/svg/sword.svg", armor: "icons/svg/statue.svg", shield: "icons/svg/shield.svg",
  spell: "icons/svg/aura.svg", crystal: "icons/svg/light.svg", gear: "icons/svg/item-bag.svg"
};

function pickImage(sheet) {
  const doc = sheet.document;
  return new foundry.applications.apps.FilePicker.implementation({
    type: "image", current: doc.img, callback: path => doc.update({ img: path })
  }).render(true);
}

/* ------------------------------ Aktionen ------------------------------ */

const actorActions = {
  setTab(event, target) { this.tabGroups.primary = target.dataset.tab; this.render(); },
  ruunEditImage() { return pickImage(this); },
  rollAttribute(event, target) { return this.document.rollAttribute([target.dataset.attr]); },
  rollMulti() { return this.document.rollAttribute([], { multi: true }); },
  rollInitiative() { return this.document.rollInitiative({ createCombatants: true }); },
  attack(event, target) { const i = itemOf(this, target); return i && this.document.attack(i); },
  cast(event, target) { const i = itemOf(this, target); return i && this.document.castSpell(i); },
  async createMacro(event, target) {
    const item = itemOf(this, target);
    if (!item || !["weapon", "spell"].includes(item.type)) return;

    const action = item.type === "weapon" ? "attack" : "castSpell";
    const macroName = `${this.document.name} — ${item.name}`;
    let macro = game.macros.find(m => m.flags?.ruun?.itemUuid === item.uuid);
    if (!macro) {
      const command = `const item = await fromUuid(${JSON.stringify(item.uuid)});
if (!item?.parent) return ui.notifications.error("Die verknüpfte Waffe oder der Zauber ist nicht mehr verfügbar.");
await item.parent.${action}(item);`;
      macro = await Macro.create({
        name: macroName,
        type: "script",
        img: item.img,
        command,
        flags: { ruun: { itemUuid: item.uuid } },
        ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER }
      });
    }

    const hotbar = game.user.getHotbarMacros();
    const macroOf = entry => entry?.macro ?? entry ?? null;
    const existingSlot = hotbar.findIndex(entry => macroOf(entry)?.id === macro.id);
    if (existingSlot >= 0) {
      return ui.notifications.info(t("RUUN.Sheet.macroAlreadyOnHotbar", { slot: existingSlot + 1 }));
    }
    const freeSlot = hotbar.findIndex(entry => !macroOf(entry));
    if (freeSlot < 0) {
      return ui.notifications.warn(t("RUUN.Sheet.macroHotbarFull", { name: macro.name }));
    }
    await game.user.assignHotbarMacro(macro, freeSlot + 1);
    ui.notifications.info(t("RUUN.Sheet.macroAdded", { name: macro.name, slot: freeSlot + 1 }));
  },
  parry() { return this.document.parry(); },
  sprint() { return this.document.sprint(); },
  takeDamage() { return this.document.takeDamage(); },
  rest(event, target) { return this.document.rest(target.dataset.kind); },
  useAbility() { return this.document.useAbility(); },
  levelUp() { return new LevelUp(this.document).render(true); },
  openBuilder() { return new SpellBuilder(this.document).render(true); },
  resetFate() { return this.document.resetFate(); },
  removeBuff(event, target) { return this.document.removeBuff(target.dataset.id); },

  async createItem(event, target) {
    const type = target.dataset.type;
    const [item] = await this.document.createEmbeddedDocuments("Item", [{
      name: t(`TYPES.Item.${type}`), type, img: ICONS[type]
    }]);
    item?.sheet.render(true);
  },
  editItem(event, target) { return itemOf(this, target)?.sheet.render(true); },
  async deleteItem(event, target) {
    const item = itemOf(this, target);
    if (!item) return;
    const ok = await foundry.applications.api.DialogV2.confirm({
      window: { title: t("RUUN.Sheet.delete") }, content: `<p>${t("RUUN.Sheet.deleteConfirm", { name: item.name })}</p>`, rejectClose: false
    });
    if (ok) await item.delete();
  },
  toggleEquip(event, target) {
    const item = itemOf(this, target);
    return item?.update({ "system.equipped": !item.system.equipped });
  },
  togglePrepared(event, target) {
    const item = itemOf(this, target);
    if (!item) return;
    const d = this.document.system.derived;
    if (!item.system.prepared && d.spellsPrepared >= d.spellMax) return ui.notifications.warn(t("RUUN.Warn.spellStoreFull"));
    return item.update({ "system.prepared": !item.system.prepared });
  },
  adjustCharges(event, target) {
    const item = itemOf(this, target);
    if (!item) return;
    const v = Math.clamp(item.system.charges + Number(target.dataset.delta), 0, item.system.maxCharges);
    return item.update({ "system.charges": v });
  },
  adjustQuantity(event, target) {
    const item = itemOf(this, target);
    return item?.update({ "system.quantity": Math.max(0, item.system.quantity + Number(target.dataset.delta)) });
  },

  togglePip(event, target) {
    const kind = target.dataset.kind, i = Number(target.dataset.index);
    const cur = this.document.system[kind].value;
    return this.document.update({ [`system.${kind}.value`]: i < cur ? i : i + 1 });
  },
  toggleFate(event, target) {
    const i = Number(target.dataset.index), cur = this.document.system.fate.used;
    return this.document.update({ "system.fate.used": i < cur ? i : i + 1 });
  },
  toggleResist(event, target) {
    const set = new Set(this.document.system.resistances);
    const k = target.dataset.element;
    set.has(k) ? set.delete(k) : set.add(k);
    return this.document.update({ "system.resistances": [...set] });
  },
  fullRestore() {
    const s = this.document.system;
    return this.document.update({ "system.lp.value": s.lp.max, "system.mp.value": s.mp.max, "system.lp.temp": 0, "system.mp.temp": 0 });
  },
  newDay() {
    return this.document.update({ "system.rests.short": 0, "system.rests.long": 0 });
  }
};

/* ------------------------------ Actor-Bogen ------------------------------ */

export class RuunActorSheet extends HandlebarsApplicationMixin(ActorSheetV2) {
  static DEFAULT_OPTIONS = {
    classes: ["ruun", "ruun-sheet", "actor"],
    position: { width: 880, height: 800 },
    window: { resizable: true },
    form: { submitOnChange: true },
    actions: actorActions
  };

  static PARTS = {
    sheet: { template: "systems/ruun/templates/actor-sheet.hbs", scrollable: [".rs-body"] }
  };

  tabGroups = { primary: "overview" };

  async _prepareContext(options) {
    const ctx = await super._prepareContext(options);
    const actor = this.document, s = actor.system, d = s.derived;
    const isNpc = ["npc", "npcFriendly", "npcHostile", "boss"].includes(actor.type);
    const items = actor.items.contents.sort((a, b) => a.sort - b.sort);
    const by = type => items.filter(i => i.type === type);
    const cat = c => t(`RUUN.Cat.${c}`);

    Object.assign(ctx, { actor, system: s, d, isNpc, isGM: game.user.isGM, editable: this.isEditable });

    ctx.isHalbling = s.volk === "halbling";
    ctx.volkOptions = opts(RUUN.volks, "RUUN.Volk");
    ctx.showNpcType = actor.type === "npc";
    ctx.npcTypeOptions = opts(["friendly", "hostile", "boss"], "RUUN.NpcType");
    ctx.volkPassive = t(`RUUN.Ability.${s.volk}.passive`);
    ctx.volkActive = t(`RUUN.Ability.${s.volk}.active`);
    ctx.volkPassiveTitle = t(`RUUN.Ability.${s.volk}.passiveTitle`);
    ctx.volkActiveTitle = t(`RUUN.Ability.${s.volk}.title`);

    const capNormal = s.level === 1 ? RUUN.attrMax.start : RUUN.attrMax.normal;
    ctx.attrs = RUUN.attrKeys.map(k => {
      const a = s.attributes[k];
      return {
        key: k, label: t(`RUUN.Attr.${k}`), short: t(`RUUN.AttrShort.${k}`), value: a.value, eff: a.eff,
        buffed: a.eff !== a.value, over: !isNpc && a.value > (s.level >= 10 ? RUUN.attrMax.peak : capNormal), combat: k === "kg" || k === "zg"
      };
    });
    ctx.pointsOver = !isNpc && d.pointsSpent > d.pointsBudget;

    ctx.derivedRows = [
      { label: t("RUUN.Derived.initiative"), value: d.initiative, hint: "10 + GE" },
      { label: t("RUUN.Derived.parade"), value: d.parade, hint: "(GE + IN) / 2" },
      { label: t("RUUN.Derived.tn"), value: d.tn, hint: "(KG + KK) / 2" },
      { label: t("RUUN.Derived.tf"), value: d.tf, hint: "(KG + GE) / 2" },
      { label: t("RUUN.Derived.dmgNK"), value: sgn(d.dmgNK), hint: "(KK − 10) / 2" },
      { label: t("RUUN.Derived.dmgFK"), value: sgn(d.dmgFK), hint: "(GE − 10) / 2" }
    ];

    const pips = (kind) => Array.from({ length: s[kind].max }, (_, i) => ({ index: i, full: i < s[kind].value, kind }));
    ctx.actionPips = pips("actions");
    ctx.reactionPips = pips("reactions");
    ctx.abilityPips = Array.from({ length: d.abilityMax }, (_, i) => ({ used: i >= d.abilityLeft }));
    ctx.fatePips = RUUN.fate.map((thr, i) => ({ index: i, thr, used: i < s.fate.used }));
    ctx.fateDead = s.fate.used >= 4;
    ctx.lpPct = s.lp.max ? Math.round((s.lp.value / s.lp.max) * 100) : 0;
    ctx.mpPct = s.mp.max ? Math.round((s.mp.value / s.mp.max) * 100) : 0;
    ctx.painLabel = d.pain ? t("RUUN.Sheet.painStage", { n: d.pain }) : t("RUUN.Sheet.noPain");

    ctx.elementChips = Object.keys(RUUN.elements).map(k => ({
      key: k, label: t(`RUUN.Element.${k}`), active: d.resistances.has(k), locked: s.volk === "tiefling" && k === "feuer"
    }));
    ctx.buffs = s.buffs.map(b => ({
      ...b, attrLabel: RUUN.derivedBuffKeys.includes(b.attr) ? t(`RUUN.Derived.${b.attr}`) : t(`RUUN.Attr.${b.attr}`),
      valueLabel: sgn(b.value), neg: b.value < 0
    }));
    ctx.restInfo = { short: `${s.rests.short}/3`, long: `${s.rests.long}/1` };
    ctx.painClass = `pain-${d.pain}`;

    ctx.weapons = by("weapon").map(i => ({
      id: i.id, name: i.name, img: i.img, equipped: i.system.equipped,
      meta: `${cat(i.system.category)} · ${i.system.ranged ? t("RUUN.Item.ranged") : t("RUUN.Item.melee")} · TN ${sgn(i.system.tnMod)} · ${i.system.dice.toUpperCase()}${i.system.flat >= 0 ? "+" : ""}${i.system.flat}`
    }));
    ctx.armors = by("armor").map(i => ({
      id: i.id, name: i.name, img: i.img, equipped: i.system.equipped,
      meta: `${cat(i.system.category)} · INI ${sgn(i.system.ini)} · PA ${sgn(i.system.pa)}${i.system.reduction ? ` · −${i.system.reduction} ${t("RUUN.Item.damage")}` : ""}`
    }));
    ctx.shields = by("shield").map(i => ({
      id: i.id, name: i.name, img: i.img, equipped: i.system.equipped, meta: `${cat(i.system.category)} · PA ${sgn(i.system.pa)}`
    }));
    ctx.spells = by("spell").map(i => ({
      id: i.id, name: i.name, img: i.img, prepared: i.system.prepared, pending: i.system.calc.traitCount > 0 && !i.system.approved,
      meta: `${t(`RUUN.Element.${i.system.element}`)} · ${t(`RUUN.SpellType.${i.system.type}`)} · ${t(`RUUN.Range.${i.system.range}`)} · ${i.system.calc.cost} MP`
    }));
    ctx.crystals = by("crystal").map(i => ({
      id: i.id, name: i.name, img: i.img, charges: i.system.charges, max: i.system.maxCharges, size: t(`RUUN.Crystal.${i.system.size}`)
    }));
    ctx.inventoryCrystals = ["large", "medium", "small"].map(size => ({
      size, label: t(`RUUN.Crystal.${size}`), count: by("crystal").filter(i => i.system.size === size).length
    }));
    ctx.gear = by("gear").map(i => ({ id: i.id, name: i.name, img: i.img, quantity: i.system.quantity }));

    const tab = this.tabGroups.primary;
    const tabList = ["overview", "combat", "magic", "notes"];
    ctx.tabs = tabList.map(k => ({ key: k, label: t(`RUUN.Tab.${k}`), active: tab === k }));
    ctx.tab = Object.fromEntries(tabList.map(k => [k, tab === k]));
    return ctx;
  }
}

/* ------------------------------ Item-Bogen ------------------------------ */

export class RuunItemSheet extends HandlebarsApplicationMixin(ItemSheetV2) {
  static DEFAULT_OPTIONS = {
    classes: ["ruun", "ruun-sheet", "item"],
    position: { width: 520, height: 560 },
    window: { resizable: true },
    form: { submitOnChange: true },
    actions: { ruunEditImage() { return pickImage(this); } }
  };

  static PARTS = {
    sheet: { template: "systems/ruun/templates/item-sheet.hbs", scrollable: [".rs-body"] }
  };

  async _prepareContext(options) {
    const ctx = await super._prepareContext(options);
    const item = this.document, s = item.system, type = item.type;
    Object.assign(ctx, { item, system: s, isGM: game.user.isGM, editable: this.isEditable, type });
    ctx.typeLabel = t(`TYPES.Item.${type}`);
    ctx.isWeapon = type === "weapon";
    ctx.isArmor = type === "armor";
    ctx.isShield = type === "shield";
    ctx.isSpell = type === "spell";
    ctx.isCrystal = type === "crystal";
    ctx.isGear = type === "gear";
    ctx.canDualWield = s.canDualWield;
    ctx.catOptions = opts(["light", "medium", "heavy"], "RUUN.Cat");
    ctx.elementOptions = opts(Object.keys(RUUN.elements), "RUUN.Element");
    ctx.weaponElementOptions = [{ value: "", label: t("RUUN.Element.physical") }, ...ctx.elementOptions];
    ctx.typeOptions = opts(["damage", "heal", "buff"], "RUUN.SpellType");
    ctx.rangeOptions = opts(["touch", "ranged", "area", "jump"], "RUUN.Range");
    ctx.sizeOptions = opts(["small", "medium", "large"], "RUUN.Crystal");
    ctx.buffAttrOptions = [
      ...RUUN.attrKeys.map(k => ({ value: k, label: t(`RUUN.Attr.${k}`) })),
      ...RUUN.derivedBuffKeys.map(k => ({ value: k, label: t(`RUUN.Derived.${k}`) }))
    ];
    if (ctx.isWeapon) ctx.weaponInfo = `TN ${sgn(s.tnMod)} · ${s.dice.toUpperCase()}${s.flat >= 0 ? "+" : ""}${s.flat}${s.critRange > 1 ? ` · ${t("RUUN.Item.critTwo")}` : ""}${s.twoHanded ? ` · ${t("RUUN.Item.twoHanded")}` : ""}`;
    if (ctx.isArmor) ctx.armorInfo = `INI ${sgn(s.ini)} · PA ${sgn(s.pa)}${s.reduction ? ` · −${s.reduction} ${t("RUUN.Item.damage")}` : ""}${s.requiresStrength ? ` · ${t("RUUN.Item.needsStrength")}` : ""}`;
    if (ctx.isShield) ctx.shieldInfo = `PA ${sgn(s.pa)}${s.requiresStrength ? ` · ${t("RUUN.Item.needsStrength")}` : ""}`;
    if (ctx.isSpell) {
      const c = s.calc;
      ctx.spellCost = c.cost;
      ctx.spellParts = t("RUUN.Builder.parts", { el: c.elementCost, ty: c.typeCost, ra: c.rangeCost, tr: c.traitCost });
      const eff = s.type === "buff" ? t("RUUN.Builder.buffInfo") : `${c.dice}${c.flat ? `+${c.flat}` : ""}${c.extraDice ? `+${c.extraDice}d6` : ""}${c.extraFlat ? `+${c.extraFlat}` : ""}`.toUpperCase();
      ctx.spellEffect = eff;
      ctx.spellReach = { touch: t("RUUN.Range.touch"), ranged: `${c.meters} m`, area: `${c.radius} m ${t("RUUN.Builder.radius")}`, jump: `${c.targets} ${t("RUUN.Builder.targets")}` }[s.range];
      ctx.showUnits = s.range !== "touch";
      ctx.showBuff = s.type === "buff";
      ctx.needsApproval = c.traitCount > 0 && !s.approved;
    }
    return ctx;
  }
}
