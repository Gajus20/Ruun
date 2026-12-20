import { t } from "./config.mjs";
import { askLocal } from "./chat.mjs";

const FOLDER = "Ruun Standard";

const weapons = [
  ["Leichte Nahkampfwaffe", "light", false], ["Mittlere Nahkampfwaffe", "medium", false], ["Schwere Nahkampfwaffe", "heavy", false],
  ["Leichte Fernkampfwaffe", "light", true], ["Mittlere Fernkampfwaffe", "medium", true], ["Schwere Fernkampfwaffe", "heavy", true]
].map(([name, category, ranged]) => ({
  name, type: "weapon", img: "icons/svg/sword.svg", system: { category, ranged }
}));

const armors = [["Leichte Rüstung", "light"], ["Mittlere Rüstung", "medium"], ["Schwere Rüstung", "heavy"]]
  .map(([name, category]) => ({ name, type: "armor", img: "icons/svg/statue.svg", system: { category } }));

const shields = [["Leichtes Schild", "light"], ["Mittleres Schild", "medium"], ["Schweres Schild", "heavy"]]
  .map(([name, category]) => ({ name, type: "shield", img: "icons/svg/shield.svg", system: { category } }));

const crystals = [["Kleiner Manakristall", "small", 3], ["Mittlerer Manakristall", "medium", 6], ["Großer Manakristall", "large", 12]]
  .map(([name, size, charges]) => ({ name, type: "crystal", img: "icons/svg/light.svg", system: { size, charges } }));

const noTraits = { a: { text: "" }, b: { text: "" }, c: { text: "" } };
const spells = [
  ["Feuerstrahl", { element: "feuer", type: "damage", range: "ranged", rangeUnits: 1 }],
  ["Feuerball", { element: "feuer", type: "damage", range: "area", rangeUnits: 1, reachRanged: true, distanceUnits: 1 }],
  ["Heilendes Licht", { element: "licht", type: "heal", range: "touch" }],
  ["Steinhaut", { element: "erde", type: "buff", range: "touch", buffAttr: "parade", buffValue: 2 }],
  ["Schwäche", { element: "wasser", type: "buff", range: "ranged", rangeUnits: 1, buffAttr: "kk", buffValue: -2 }],
  ["Blitzkette", { element: "sturm", type: "damage", range: "jump", rangeUnits: 2 }]
].map(([name, system]) => ({
  name, type: "spell", img: "icons/svg/aura.svg", system: { traits: noTraits, approved: true, prepared: false, ...system }
}));

const badThings = [
  "Tiefe Wunde: Der Charakter blutet stark und ist benommen.", "Verstauchung: Ein Gelenk schmerzt, jede Bewegung fällt schwer.",
  "Gebrochene Rippe: Atmen tut weh.", "Narbe: Eine dauerhafte, auffällige Narbe bleibt zurück.",
  "Ohnmacht: Der Charakter bleibt eine Weile bewusstlos.", "Zitternde Hände: Die Waffe liegt unsicher in der Hand.",
  "Dröhnender Kopf: Töne und Farben verschwimmen.", "Verlorene Ausrüstung: Ein Gegenstand ist fort.",
  "Alte Wunde: Sie bricht bei Anstrengung wieder auf.", "Glück im Unglück: Nichts weiter geschieht."
];

const macros = [
  ["Ruun: Parade", "parry", "icons/svg/shield.svg"], ["Ruun: Sprint", "sprint", "icons/svg/wing.svg"],
  ["Ruun: Probe", "check", "icons/svg/d20.svg"], ["Ruun: Mehrfachprobe", "multi", "icons/svg/d20-grey.svg"],
  ["Ruun: Initiative", "initiative", "icons/svg/clockwork.svg"], ["Ruun: Schaden erleiden", "takeDamage", "icons/svg/blood.svg"],
  ["Ruun: Kurze Rast", "short", "icons/svg/sleep.svg"], ["Ruun: Lange Rast", "long", "icons/svg/sleep.svg"],
  ["Ruun: Nachtruhe", "night", "icons/svg/sleep.svg"]
].map(([name, action, img]) => ({
  name, type: "script", img, command: `game.ruun.runMacro("${action}");`,
  ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER }
}));

/** Legt Standardausrüstung, Beispielzauber, eine Tabelle "Schlimme Dinge" und Makros in der Welt an (nur SL). */
export async function importDefaults() {
  if (!game.user.isGM) return ui.notifications.warn(t("RUUN.Defaults.gmOnly"));
  let folder = game.folders.find(f => f.type === "Item" && f.name === FOLDER);
  folder ??= await Folder.create({ name: FOLDER, type: "Item" });
  const have = new Set(game.items.filter(i => i.folder?.id === folder.id).map(i => `${i.type}:${i.name}`));
  const items = [...weapons, ...armors, ...shields, ...crystals, ...spells]
    .filter(i => !have.has(`${i.type}:${i.name}`)).map(i => ({ ...i, folder: folder.id }));
  if (items.length) await Item.createDocuments(items);

  const newMacros = macros.filter(m => !game.macros.some(x => x.name === m.name));
  if (newMacros.length) await Macro.createDocuments(newMacros);

  let table = "";
  if (!game.tables.getName("Schlimme Dinge")) {
    try {
      await RollTable.create({
        name: "Schlimme Dinge", formula: "1d10",
        results: badThings.map((text, i) => ({ type: "text", name: text, description: text, range: [i + 1, i + 1], weight: 1 }))
      });
      table = t("RUUN.Defaults.tableDone");
    } catch (err) {
      console.warn("Ruun | Tabelle konnte nicht angelegt werden", err);
      table = t("RUUN.Defaults.tableFailed");
    }
  }
  ui.notifications.info(`${t("RUUN.Defaults.done", { items: items.length, macros: newMacros.length })} ${table}`.trim());
}

/** Beim ersten Start der Welt einmal anbieten. */
export async function offerDefaults() {
  if (!game.user.isGM || game.settings.get("ruun", "defaultsOffered")) return;
  await game.settings.set("ruun", "defaultsOffered", true);
  const yes = await askLocal({
    title: t("RUUN.Defaults.title"), content: `<p>${t("RUUN.Defaults.prompt")}</p>`,
    yes: t("RUUN.Defaults.yes"), no: t("RUUN.Defaults.no"), icon: "fa-solid fa-box-open"
  });
  if (yes) await importDefaults();
}

/** Knopf im Gegenstands-Verzeichnis, um die Standardinhalte jederzeit zu importieren. */
export function registerDefaultsButton() {
  Hooks.on("renderItemDirectory", (app, html) => {
    try {
      const root = html instanceof HTMLElement ? html : html[0];
      if (!game.user.isGM || !root || root.querySelector(".ruun-import")) return;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ruun-import";
      btn.innerHTML = `<i class="fa-solid fa-box-open"></i> ${t("RUUN.Defaults.button")}`;
      btn.addEventListener("click", () => importDefaults());
      (root.querySelector(".header-actions") ?? root.querySelector("header") ?? root).append(btn);
    } catch (err) {
      console.warn("Ruun | Import-Knopf nicht angelegt", err);
    }
  });
}
