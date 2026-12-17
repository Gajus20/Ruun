import { RUUN } from "./config.mjs";
import * as models from "./data.mjs";
import RuunActor from "./actor.mjs";
import RuunItem from "./item.mjs";
import { RuunActorSheet, RuunItemSheet } from "./sheets.mjs";
import { registerChat } from "./chat.mjs";
import { registerCombatHooks } from "./combat.mjs";

Hooks.once("init", () => {
  console.log("Ruun | Initialisiere das Ruun Regelwerk (Version 7)");
  CONFIG.RUUN = RUUN;

  CONFIG.Actor.documentClass = RuunActor;
  CONFIG.Item.documentClass = RuunItem;
  CONFIG.Actor.dataModels = {
    character: models.CharacterData,
    npc: models.NpcData,
    npcFriendly: models.NpcData,
    npcHostile: models.NpcData,
    boss: models.NpcData
  };
  CONFIG.Item.dataModels = {
    weapon: models.WeaponData, armor: models.ArmorData, shield: models.ShieldData,
    spell: models.SpellData, crystal: models.CrystalData, gear: models.GearData
  };

  // Initiative: fester Wert (10 + GE + Boni), der höhere Wert gewinnt
  CONFIG.Combat.initiative = { formula: "@initiative", decimals: 0 };

  const sheets = foundry.applications.apps.DocumentSheetConfig;
  sheets.registerSheet(foundry.documents.Actor, "ruun", RuunActorSheet, {
    types: ["character", "npc", "npcFriendly", "npcHostile", "boss"], makeDefault: true, label: "RUUN.Sheet.actor"
  });
  sheets.registerSheet(foundry.documents.Item, "ruun", RuunItemSheet, {
    makeDefault: true, label: "RUUN.Sheet.item"
  });

  game.settings.register("ruun", "autoActions", {
    name: "RUUN.Settings.autoActions", hint: "RUUN.Settings.autoActionsHint",
    scope: "world", config: true, type: Boolean, default: true
  });
  game.settings.register("ruun", "autoApply", {
    name: "RUUN.Settings.autoApply", hint: "RUUN.Settings.autoApplyHint",
    scope: "world", config: true, type: Boolean, default: true
  });
  game.settings.register("ruun", "parrySpells", {
    name: "RUUN.Settings.parrySpells", hint: "RUUN.Settings.parrySpellsHint",
    scope: "world", config: true, type: Boolean, default: false
  });
  game.settings.register("ruun", "badThingsTable", {
    name: "RUUN.Settings.badThings", hint: "RUUN.Settings.badThingsHint",
    scope: "world", config: true, type: String, default: ""
  });

  const esc = Handlebars.escapeExpression;
  Handlebars.registerHelper("ruunOptions", (list, selected, blank) => {
    let html = typeof blank === "string"
      ? `<option value=""${!selected ? " selected" : ""}>${esc(blank)}</option>` : "";
    html += list.map(o => `<option value="${esc(o.value)}"${String(o.value) === String(selected) ? " selected" : ""}>${esc(o.label)}</option>`).join("");
    return new Handlebars.SafeString(html);
  });

  return foundry.applications.handlebars.loadTemplates([
    "systems/ruun/templates/actor-sheet.hbs",
    "systems/ruun/templates/item-sheet.hbs",
    "systems/ruun/templates/spell-builder.hbs",
    "systems/ruun/templates/level-up.hbs",
    "systems/ruun/templates/chat-card.hbs"
  ]);
});

Hooks.once("ready", async () => {
  for (const actor of game.actors.filter(a => a.type === "npc" && ["normal", "elite"].includes(a.system.npcType))) {
    await actor.update({ "system.npcType": "hostile" });
  }
  registerChat();
  registerCombatHooks();
});
