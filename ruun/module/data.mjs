import { RUUN } from "./config.mjs";

const f = foundry.data.fields;
const { TypeDataModel } = foundry.abstract;

const int = (initial = 0, o = {}) => new f.NumberField({ required: true, nullable: false, integer: true, initial, ...o });
const str = (initial = "", o = {}) => new f.StringField({ required: true, blank: true, initial, ...o });
const bool = (initial = false) => new f.BooleanField({ required: true, initial });

/** Maximale LP/MP nach Regelwerk (Stufe, KO, KL, Boni). */
export function vitalMax(level, ko, kl, bonus = {}, overrides = {}) {
  const lp = overrides?.lp > 0 ? overrides.lp : 15 + ko + 2 * (level - 1) + (bonus.lp ?? 0);
  const mp = overrides?.mp > 0 ? overrides.mp : 10 + kl + (level - 1) + (bonus.mp ?? 0);
  return { lp, mp };
}

/** Zauber-Baukasten: berechnet Kosten und Effekt aus den vier Bausteinen. */
export function computeSpell(sp) {
  const el = RUUN.elements[sp.element] ?? RUUN.elements.feuer;
  const n = Math.max(1, Math.floor(Number(sp.rangeUnits) || 1));
  let rangeCost = 0, meters = 0, radius = 0, targets = 1, units = n;
  let ranged = sp.range === "ranged";
  switch (sp.range) {
    case "ranged": rangeCost = 2 * n; meters = 50 * n; break;
    case "area": units = Math.min(n, 2); rangeCost = 2 * units; radius = 2 * units; targets = null; break;
    case "jump": units = Math.min(n, 2); rangeCost = units; targets = 2 * units; break;
    default: units = 0;
  }
  // Fläche und Übersprung können Nahkampf oder Fernkampf sein. Fernkampf kostet die Reichweite zusätzlich (2 MP je 50 m).
  const du = Math.max(1, Math.min(10, Math.floor(Number(sp.distanceUnits) || 1)));
  if ((sp.range === "area" || sp.range === "jump") && sp.reachRanged) {
    ranged = true;
    meters = 50 * du;
    rangeCost += 2 * du;
  }
  const typeCost = sp.type === "buff" ? 0 : 2;
  const slots = ["a", "b", "c"].map(k => sp.traits?.[k]).filter(Boolean);
  const active = slots.filter(tr => (tr.text ?? "").trim() || tr.dice || tr.flat);
  const traitCost = [0, 2, 6, 12][active.length];
  let dice = "", flat = 0;
  if (sp.type === "damage") [dice, flat] = el.strong ? ["1d6", 4] : ["2d6", 0];
  if (sp.type === "heal") [dice, flat] = el.strong ? ["1d6", 2] : ["1d6", 0];
  const extraDice = active.reduce((n2, tr) => n2 + (tr.dice || 0), 0);
  const extraFlat = active.reduce((n2, tr) => n2 + (tr.flat || 0), 0);
  return {
    cost: el.cost + typeCost + rangeCost + traitCost,
    elementCost: el.cost, typeCost, rangeCost, traitCost,
    traitCount: active.length, strong: el.strong,
    meters, radius, targets, units, dice, flat, extraDice, extraFlat, ranged, distanceUnits: du,
    buffMax: el.strong ? 2 : 1
  };
}

/* ------------------------------ Akteure ------------------------------ */

export class CharacterData extends TypeDataModel {
  static defineSchema() {
    const attr = () => new f.SchemaField({ value: int(8, { min: 1, max: 40 }) });
    return {
      volk: str("mensch", { blank: false, choices: RUUN.volks }),
      level: int(1, { min: 1, max: 10 }),
      currency: new f.SchemaField({ gold: int(0, { min: 0 }), silver: int(0, { min: 0 }), copper: int(0, { min: 0 }) }),
      attributes: new f.SchemaField(Object.fromEntries(RUUN.attrKeys.map(k => [k, attr()]))),
      lp: new f.SchemaField({ value: int(23, { min: 0 }), max: int(23, { min: 0 }), temp: int(0, { min: 0 }) }),
      mp: new f.SchemaField({ value: int(18, { min: 0 }), max: int(18, { min: 0 }), temp: int(0, { min: 0 }) }),
      actions: new f.SchemaField({ value: int(2, { min: 0 }), max: int(2, { min: 0 }) }),
      reactions: new f.SchemaField({ value: int(1, { min: 0 }), max: int(1, { min: 0 }) }),
      bonus: new f.SchemaField({
        initiative: int(), spellDamage: int(), physDamage: int(), lp: int(), mp: int()
      }),
      mods: new f.SchemaField({ initiative: int(), parade: int(), tn: int(), tf: int() }),
      resistances: new f.SetField(new f.StringField({ choices: Object.keys(RUUN.elements) })),
      abilityUsed: int(0, { min: 0 }),
      tempRounds: int(0, { min: 0 }),
      moved: new f.NumberField({ required: true, nullable: false, initial: 0, min: 0 }),
      sprinted: bool(),
      fate: new f.SchemaField({ used: int(0, { min: 0, max: 4 }) }),
      rests: new f.SchemaField({ short: int(0, { min: 0 }), long: int(0, { min: 0 }) }),
      besideAlly: bool(),
      buffs: new f.ArrayField(new f.SchemaField({
        id: str(), label: str(), attr: str("mu"), value: int(0), remaining: int(2)
      })),
      biography: str("")
    };
  }
}

export class NpcData extends CharacterData {
  /** Alte Typen (normal/elite) werden zu "feindlich". */
  static migrateData(source) {
    if (["normal", "elite"].includes(source.npcType)) source.npcType = "hostile";
    return super.migrateData(source);
  }

  static defineSchema() {
    return {
      ...super.defineSchema(),
      npcType: str("hostile", { blank: false, choices: ["friendly", "hostile", "boss"] }),
      overrides: new f.SchemaField({ lp: int(0, { min: 0 }), mp: int(0, { min: 0 }) })
    };
  }
}

/* ---------------------------- Gegenstände ---------------------------- */

class ItemBase extends TypeDataModel {
  static defineSchema() {
    return { description: str("") };
  }
}

export class WeaponData extends ItemBase {
  static defineSchema() {
    return {
      ...super.defineSchema(),
      category: str("medium", { blank: false, choices: ["light", "medium", "heavy"] }),
      ranged: bool(),
      equipped: bool(),
      dualWield: bool(),
      element: str(""),
      hitMod: int(),
      bonus: int()
    };
  }
  prepareDerivedData() {
    const c = RUUN.weapon[this.category] ?? RUUN.weapon.medium;
    this.tnMod = c.tn + this.hitMod;
    this.dice = c.dice;
    this.flat = c.flat + this.bonus;
    this.critRange = c.critRange;
    this.twoHanded = this.category === "heavy";
    this.canDualWield = this.category !== "heavy";
  }
}

export class ArmorData extends ItemBase {
  static defineSchema() {
    return {
      ...super.defineSchema(),
      category: str("light", { blank: false, choices: ["light", "medium", "heavy"] }),
      equipped: bool()
    };
  }
  prepareDerivedData() {
    const c = RUUN.armor[this.category] ?? RUUN.armor.light;
    this.ini = c.ini;
    this.pa = c.pa;
    this.reduction = c.red;
    this.requiresStrength = c.req;
  }
}

export class ShieldData extends ItemBase {
  static defineSchema() {
    return {
      ...super.defineSchema(),
      category: str("light", { blank: false, choices: ["light", "medium", "heavy"] }),
      equipped: bool()
    };
  }
  prepareDerivedData() {
    const c = RUUN.shield[this.category] ?? RUUN.shield.light;
    this.pa = c.pa;
    this.requiresStrength = c.req;
  }
}

export class SpellData extends ItemBase {
  static defineSchema() {
    const trait = () => new f.SchemaField({
      text: str(""), dice: int(0, { min: 0, max: 3 }), flat: int(0, { min: 0, max: 6 })
    });
    return {
      ...super.defineSchema(),
      element: str("feuer", { blank: false, choices: Object.keys(RUUN.elements) }),
      type: str("damage", { blank: false, choices: ["buff", "heal", "damage"] }),
      buffAttr: str("mu"),
      buffValue: int(1, { min: -2, max: 2 }),
      range: str("touch", { blank: false, choices: ["touch", "ranged", "area", "jump"] }),
      rangeUnits: int(1, { min: 1, max: 10 }),
      reachRanged: bool(),
      distanceUnits: int(1, { min: 1, max: 10 }),
      traits: new f.SchemaField({ a: trait(), b: trait(), c: trait() }),
      approved: bool(),
      prepared: bool(true)
    };
  }
  prepareDerivedData() {
    this.calc = computeSpell(this);
    // Buff/Debuff: Wasser, Erde, Feuer, Luft höchstens ±1, Eisen, Natur, Licht, Sturm höchstens ±2
    const max = this.calc.buffMax;
    this.buffValue = Math.max(-max, Math.min(max, this.buffValue));
  }
}

export class CrystalData extends ItemBase {
  static defineSchema() {
    return {
      ...super.defineSchema(),
      size: str("small", { blank: false, choices: ["small", "medium", "large"] }),
      charges: int(3, { min: 0 })
    };
  }
  prepareDerivedData() {
    this.maxCharges = RUUN.crystal[this.size] ?? 3;
  }
}

export class GearData extends ItemBase {
  static defineSchema() {
    return { ...super.defineSchema(), quantity: int(1, { min: 0 }) };
  }
}
