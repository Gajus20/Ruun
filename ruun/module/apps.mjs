import { RUUN, t } from "./config.mjs";
import { computeSpell } from "./data.mjs";

const { HandlebarsApplicationMixin, ApplicationV2 } = foundry.applications.api;
const FormData = () => foundry.applications.ux.FormDataExtended;

const opts = (keys, prefix, extra = () => "") => keys.map(k => ({ value: k, label: t(`${prefix}.${k}`) + extra(k) }));

/* ----------------------------- Zauber-Baukasten ----------------------------- */

async function onBuilderSubmit(event, form, formData) {
  const o = formData.object;
  const actor = this.actor;
  const d = actor.system.derived;
  const canAddDice = ["damage", "heal"].includes(o.type);
  const traits = {
    a: { text: o.t1 ?? "", dice: canAddDice ? Number(o.t1Dice) || 0 : 0 },
    b: { text: o.t2 ?? "", dice: canAddDice ? Number(o.t2Dice) || 0 : 0 },
    c: { text: o.t3 ?? "", dice: canAddDice ? Number(o.t3Dice) || 0 : 0 }
  };
  const hasTraits = Object.values(traits).some(tr => tr.text.trim() || tr.dice);
  const prepared = d.spellsPrepared < d.spellMax;
  const data = {
    name: (o.name || "").trim() || t("RUUN.Builder.defaultName"),
    type: "spell",
    img: "icons/svg/aura.svg",
    system: {
      element: o.element, type: o.type, buffAttr: o.buffAttr,
      buffValue: Math.max(-(RUUN.elements[o.element]?.strong ? 2 : 1), Math.min(RUUN.elements[o.element]?.strong ? 2 : 1, Number(o.buffValue) || 0)),
      range: o.range, rangeUnits: Number(o.rangeUnits) || 1, reachRanged: !!o.reachRanged,
      distanceUnits: Number(o.distanceUnits) || 1, traits, prepared, approved: game.user.isGM
    }
  };
  const [item] = await actor.createEmbeddedDocuments("Item", [data]);
  if (!prepared) ui.notifications.warn(t("RUUN.Warn.spellStoreFull"));
  if (hasTraits && !game.user.isGM) ui.notifications.info(t("RUUN.Builder.needsApproval"));
  item?.sheet?.render(true);
}

export class SpellBuilder extends HandlebarsApplicationMixin(ApplicationV2) {
  constructor(actor, options = {}) {
    super(options);
    this.actor = actor;
  }

  static DEFAULT_OPTIONS = {
    id: "ruun-spell-builder",
    tag: "form",
    classes: ["ruun", "ruun-app"],
    window: { title: "RUUN.Builder.title", icon: "fa-solid fa-wand-sparkles" },
    position: { width: 540, height: "auto" },
    form: { handler: onBuilderSubmit, closeOnSubmit: true }
  };

  static PARTS = { form: { template: "systems/ruun/templates/spell-builder.hbs" } };

  async _prepareContext() {
    return {
      elements: opts(Object.keys(RUUN.elements), "RUUN.Element", k => ` (${RUUN.elements[k].cost} MP)`),
      types: opts(["damage", "heal", "buff"], "RUUN.SpellType"),
      ranges: opts(["touch", "ranged", "area", "jump"], "RUUN.Range"),
      attrs: [
        ...RUUN.attrKeys.map(k => ({ value: k, label: t(`RUUN.Attr.${k}`) })),
        ...RUUN.derivedBuffKeys.map(k => ({ value: k, label: t(`RUUN.Derived.${k}`) }))
      ]
    };
  }

  _onRender(context, options) {
    if (options.isFirstRender) {
      this.element.addEventListener("change", () => this._preview());
      this.element.addEventListener("input", () => this._preview());
    }
    this._preview();
  }

  _preview() {
    const o = new (FormData())(this.element).object;
    const canAddDice = ["damage", "heal"].includes(o.type);
    const calc = computeSpell({
      element: o.element, type: o.type, range: o.range, rangeUnits: Number(o.rangeUnits) || 1,
      reachRanged: !!o.reachRanged, distanceUnits: Number(o.distanceUnits) || 1,
      traits: {
        a: { text: o.t1, dice: canAddDice ? Number(o.t1Dice) || 0 : 0 },
        b: { text: o.t2, dice: canAddDice ? Number(o.t2Dice) || 0 : 0 },
        c: { text: o.t3, dice: canAddDice ? Number(o.t3Dice) || 0 : 0 }
      }
    });
    const q = sel => this.element.querySelector(sel);
    q("[data-cost]").textContent = calc.cost;
    q("[data-parts]").textContent = t("RUUN.Builder.parts", {
      el: calc.elementCost, ty: calc.typeCost, ra: calc.rangeCost, tr: calc.traitCost
    });
    let effect = "";
    const dice = [calc.dice, calc.extraDice ? `${calc.extraDice}d6` : ""].filter(Boolean).join(" + ");
    const flat = calc.flat + calc.extraFlat;
    if (o.type === "damage") effect = `${dice}${flat ? ` + ${flat}` : ""} ${t("RUUN.Builder.damage")}`;
    if (o.type === "heal") effect = `${dice}${flat ? ` + ${flat}` : ""} ${t("RUUN.Builder.heal")}`;
    if (o.type === "buff") effect = t("RUUN.Builder.buffInfo");
    let reach = { ranged: `${calc.meters} m`, area: `${calc.radius} m ${t("RUUN.Builder.radius")}`, jump: `${calc.targets} ${t("RUUN.Builder.targets")}`, touch: t("RUUN.Range.touch") }[o.range];
    const shape = o.range === "area" || o.range === "jump";
    if (shape) reach += calc.ranged ? ` · ${t("RUUN.Builder.rangedAt", { m: calc.meters })}` : ` · ${t("RUUN.Range.touch")}`;
    q("[data-effect]").textContent = `${effect} · ${reach}`;
    q("[data-buff]").hidden = o.type !== "buff";
    const input = q("[name=buffValue]");
    input.min = -calc.buffMax;
    input.max = calc.buffMax;
    if (Math.abs(Number(input.value)) > calc.buffMax) input.value = Math.sign(Number(input.value)) * calc.buffMax;
    q("[data-buff-limit]").textContent = t("RUUN.Builder.buffLimit", { max: calc.buffMax });
    this.element.querySelectorAll("[data-trait-dice]").forEach(el => { el.hidden = !canAddDice; });
    q("[data-units]").hidden = o.range === "touch";
    q("[data-reach]").hidden = !shape;
    q("[data-distance]").hidden = !(shape && o.reachRanged);
  }
}

/* ----------------------------- Stufenaufstieg ----------------------------- */

async function onLevelUpSubmit(event, form, formData) {
  const o = formData.object;
  const actor = this.actor, s = actor.system;
  const newLevel = s.level + 1;
  const gain = {};
  if (o.double) gain[o.double] = 2;
  else for (const k of RUUN.attrKeys) if (o[`attr_${k}`]) gain[k] = 1;
  if (Object.values(gain).reduce((a, b) => a + b, 0) !== 2) return ui.notifications.warn(t("RUUN.LevelUp.needTwo"));

  const upd = { "system.level": newLevel };
  for (const [k, v] of Object.entries(gain)) {
    const nv = s.attributes[k].value + v;
    const cap = o.double === k ? RUUN.attrMax.peak : RUUN.attrMax.normal;
    if (nv > cap) return ui.notifications.warn(t("RUUN.LevelUp.tooHigh", { attr: t(`RUUN.Attr.${k}`), cap }));
    upd[`system.attributes.${k}.value`] = nv;
  }
  switch (o.bonus) {
    case "initiative": upd["system.bonus.initiative"] = s.bonus.initiative + 2; break;
    case "spellDamage": upd["system.bonus.spellDamage"] = s.bonus.spellDamage + 1; break;
    case "physDamage": upd["system.bonus.physDamage"] = s.bonus.physDamage + 1; break;
    default:
      upd["system.bonus.lp"] = s.bonus.lp + 2;
      upd["system.bonus.mp"] = s.bonus.mp + 2;
  }
  await actor.update(upd);
  const ms = { 4: "RUUN.LevelUp.ms4", 7: "RUUN.LevelUp.ms7", 10: "RUUN.LevelUp.ms10" }[newLevel];
  await actor._chatNote(t("RUUN.LevelUp.msg", { name: actor.name, level: newLevel }) + (ms ? ` ${t(ms)}` : ""));
  this.close();
}

export class LevelUp extends HandlebarsApplicationMixin(ApplicationV2) {
  constructor(actor, options = {}) {
    super(options);
    this.actor = actor;
  }

  static DEFAULT_OPTIONS = {
    id: "ruun-level-up",
    tag: "form",
    classes: ["ruun", "ruun-app"],
    window: { title: "RUUN.LevelUp.title", icon: "fa-solid fa-arrow-up" },
    position: { width: 460, height: "auto" },
    form: { handler: onLevelUpSubmit, closeOnSubmit: false }
  };

  static PARTS = { form: { template: "systems/ruun/templates/level-up.hbs" } };

  async _prepareContext() {
    const s = this.actor.system;
    const newLevel = s.level + 1;
    return {
      maxed: s.level >= 10,
      newLevel,
      peak: newLevel === 10,
      attrs: RUUN.attrKeys.map(k => ({ key: k, label: t(`RUUN.Attr.${k}`), value: s.attributes[k].value })),
      bonuses: [
        { value: "initiative", label: t("RUUN.LevelUp.bonus_initiative"), checked: true },
        { value: "spellDamage", label: t("RUUN.LevelUp.bonus_spellDamage") },
        { value: "physDamage", label: t("RUUN.LevelUp.bonus_physDamage") },
        { value: "vitals", label: t("RUUN.LevelUp.bonus_vitals") }
      ],
      gains: t("RUUN.LevelUp.gains", { lp: 2, mp: 1 })
    };
  }
}
