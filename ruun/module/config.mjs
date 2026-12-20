/** Konstanten des Ruun Regelwerks (Version 7). */
export const RUUN = {
  // 8 Grundeigenschaften + 2 Kampfeigenschaften
  attrKeys: ["mu", "kl", "in", "ch", "ff", "ge", "ko", "kk", "kg", "zg"],
  // Werte, die Buffs/Debuffs zusätzlich verändern dürfen
  derivedBuffKeys: ["initiative", "parade", "tn", "tf"],

  elements: {
    wasser: { cost: 1, strong: false },
    erde: { cost: 1, strong: false },
    feuer: { cost: 1, strong: false },
    luft: { cost: 1, strong: false },
    eisen: { cost: 2, strong: true },
    natur: { cost: 2, strong: true },
    licht: { cost: 2, strong: true },
    sturm: { cost: 2, strong: true }
  },

  volks: ["mensch", "elf", "zwerg", "halbling", "ork", "tiefling", "dragoner"],

  weapon: {
    light: { tn: 1, dice: "1d3", flat: 3, critRange: 2 },
    medium: { tn: 0, dice: "1d6", flat: 4, critRange: 1 },
    heavy: { tn: -1, dice: "2d6", flat: 3, critRange: 1 }
  },
  armor: {
    light: { ini: 3, pa: 3, red: 0, req: false },
    medium: { ini: 1, pa: 1, red: 1, req: false },
    heavy: { ini: -2, pa: 0, red: 3, req: true }
  },
  shield: {
    light: { pa: 1, req: false },
    medium: { pa: 2, req: false },
    heavy: { pa: 3, req: true }
  },
  crystal: { small: 3, medium: 6, large: 12 },

  // Schicksalswürfe: Schwellenwerte (Wurf <= Schwelle bestanden)
  fate: [15, 10, 5],

  // Attributsgrenzen (weiche Warnung im Bogen, hart im Stufenaufstieg)
  attrMax: { start: 15, normal: 20, peak: 22 },

  // Buffs/Debuffs: kein Wert darf um mehr als +2 verbessert oder -2 verringert werden, Dauer 2 Kampfrunden
  buffCap: 2,
  buffRounds: 2
};

export const clampBuff = n => Math.max(-RUUN.buffCap, Math.min(RUUN.buffCap, n));

export const t = (key, data) => (data ? game.i18n.format(key, data) : game.i18n.localize(key));
