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
  ["Steinhaut", { element: "erde", type: "buff", range: "touch", buffAttr: "parade", buffValue: 1 }],
  ["Schwäche", { element: "wasser", type: "buff", range: "ranged", rangeUnits: 1, buffAttr: "kk", buffValue: -1 }],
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
  ["Ruun: Nachtruhe", "night", "icons/svg/sleep.svg"], ["Ruun: Hilfe", "help", "icons/svg/book.svg"]
].map(([name, action, img]) => ({
  name, type: "script", img, command: action === "help" ? "game.ruun.openHelp();" : `game.ruun.runMacro("${action}");`,
  ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER }
}));

const HELP_NAME = "Ruun – Spielerhilfe";
const HELP = [
  [
    "Angriff und Zielwahl",
    "<h2>So wählst du ein Ziel</h2>\n<p>Klicke auf eine Waffe oder einen Zauber (oder nutze das Makro in der Schnellleiste). Danach wählst du das Ziel mit <strong>Linksklick</strong> auf der Karte, ein Rechtsklick auf das Token ist nicht nötig.</p>\n<ul>\n<li>Ein gestrichelter Ring um dein Token zeigt die Reichweite. Am Mauszeiger steht die Entfernung zum Token.</li>\n<li>Ein Ziel außerhalb der Reichweite wird sofort abgelehnt. Nahkampf reicht 1 m weit, Fernkampf 100 m.</li>\n<li><strong>Esc</strong> bricht die Zielwahl ab. Karte verschieben (Rechts- oder Mittelklick) geht weiter.</li>\n</ul>\n<h2>Flächenzauber</h2>\n<p>Klicke dorthin, wo die Fläche liegen soll. Ein Kreis zeigt den Radius schon vor dem Klick. Schädliche Zauber treffen nur <strong>Feindliche</strong> im Kreis, Verbündete können nicht getroffen werden. Heilung und Verstärkung wirken nur auf Verbündete im Kreis.</p>\n<h2>Übersprung</h2>\n<p>Klicke die Ziele <strong>nacheinander in der Reihenfolge des Sprungs</strong> an (Nummern erscheinen an den Tokens). Mit <strong>Rücktaste</strong> nimmst du das letzte Ziel zurück, mit <strong>Enter</strong> bestätigst du. Das nächste Ziel darf höchstens 2 m vom vorherigen entfernt sein, sonst wird es schon beim Klicken abgelehnt. Nach einem Fehlschlag springt der Zauber trotzdem weiter.</p>"
  ],
  [
    "Würfe und Erschwernisse",
    "<h2>W20 unter dem Wert</h2>\n<p>Alle Würfe sind <strong>Roll-Under</strong>: Du würfelst höchstens deinen Wert. Eine natürliche 1 ist ein kritischer Erfolg.</p>\n<ul>\n<li><strong>Erschwernis (−N):</strong> Auf deinen Wurf wird N <em>addiert</em>. Eine 12 mit −1 zählt als 13.</li>\n<li><strong>Erleichterung (+N):</strong> Von deinem Wurf wird N <em>abgezogen</em>. Eine 12 mit +1 zählt als 11.</li>\n<li>Jede Schmerzstufe addiert +1 auf den Wurf (nicht beim Schicksalswurf).</li>\n</ul>\n<h2>Typische Modifikatoren</h2>\n<ul>\n<li>Fernkampf oder Fernkampf-Zauber im <strong>eigenen Nahkampf</strong>: −4. In einen <strong>fremden Nahkampf</strong> hinein: −2. Beides wird aus den Abständen erkannt und im Dialog vorgeschlagen.</li>\n<li>Ziel ist ein Halbling neben einem Verbündeten: −2.</li>\n<li>Übersprung: −1 für jedes weitere Ziel, wenn das vorherige getroffen wurde.</li>\n</ul>\n<p>Wirken mehrere Modifikatoren zusammen, steht das auf der Chat-Karte mit der Gesamtsumme.</p>"
  ],
  [
    "Parade und Schaden",
    "<h2>Ablauf nach einem Treffer</h2>\n<p>Wird ein Spielercharakter oder ein Boss getroffen, erscheint bei seinem Besitzer ein Dialog: <strong>Parieren?</strong> Es gibt kein Zeitlimit. Parieren kostet die Reaktion der Runde. Gelingt die Parade, wird nicht gewürfelt.</p>\n<p>Der <strong>Schaden wird erst gewürfelt, nachdem über die Parade entschieden ist</strong>. Danach wird er automatisch angewendet und als Zahl über dem Token gezeigt. Menschen können eine misslungene Parade mit Beharrlich wiederholen.</p>\n<p>Die Spielleitung kann angewendeten Schaden oder Heilung mit <strong>Rückgängig</strong> auf der Chat-Karte zurücknehmen.</p>\n<p>Ist kein Spielleiter online, kann nichts angewendet werden. Dann erscheint eine Warnung.</p>"
  ],
  [
    "Reaktionen und Bewegung",
    "<h2>Reaktionen, die dir angeboten werden</h2>\n<ul>\n<li><strong>Gelegenheitsangriff:</strong> Verlässt ein Gegner im Kampf deine Nahkampfreichweite, kannst du angreifen (Elfen sind ausgenommen).</li>\n<li><strong>Elf, Finte:</strong> Nach einem Fehlangriff gegen dich kannst du sofort kontern. Ein Treffer ist automatisch kritisch.</li>\n<li><strong>Tiefling, Vergeltungsfeuer:</strong> Wirst du getroffen, kannst du dem Angreifer 2W6 Feuerschaden zufügen.</li>\n<li><strong>Halbling, Glückspilz:</strong> Würde ein tödlicher oder kritischer Treffer dich treffen, kannst du ihn annullieren.</li>\n</ul>\n<h2>Bewegung</h2>\n<p>10 m pro Runde sind frei, mit einem <strong>Sprint</strong> (kostet eine Aktion) 20 m. Das System zählt mit und bietet den Sprint an, wenn du die freien 10 m überschreitest. Im Kampf-Tracker siehst du Aktionen (Kreise), Reaktion (Raute) und zurückgelegte Meter.</p>"
  ],
  [
    "Zauber und Mana",
    "<h2>Kosten</h2>\n<p>Jeder Zauber kostet <strong>Mana und zusätzlich eine Ladung eines Manakristalls</strong>. Fehlt eines von beiden, kann er nicht gewirkt werden. Ein Dialog lässt dich den Kristall wählen.</p>\n<h2>Fläche und Übersprung</h2>\n<p>Beide können Nahkampf oder Fernkampf sein. Fernkampf kostet zusätzlich 2 Mana je 50 m Reichweite. Für Fernkampf-Zauber gelten die Erschwernisse im Nahkampf (−4 und −2).</p>\n<h2>Buffs und Debuffs</h2>\n<p>Sie halten <strong>2 Kampfrunden</strong>. Standard-Elemente (Wasser, Erde, Feuer, Luft) ändern einen Wert um ±1, starke Elemente (Eisen, Natur, Licht, Sturm) um ±2. Kein Wert kann insgesamt um mehr als +2 verbessert oder −2 verringert werden. Das Drachenblut hält ebenfalls 2 Kampfrunden. Die temporären Punkte erscheinen im Token-Balken mit.</p>"
  ],
  [
    "Makros und Schnellleiste",
    "<h2>Waffen und Zauber in die Schnellleiste</h2>\n<ul>\n<li>Ziehe eine Waffe oder einen Zauber vom Charakterbogen auf die Schnellleiste.</li>\n<li>Oder klicke das Lesezeichen-Symbol an der Zeile (erster freier Platz der aktuellen Seite).</li>\n<li>Das Lesezeichen in der Überschrift legt alle Waffen oder alle Zauber auf einmal ab.</li>\n</ul>\n<h2>Fertige Makros</h2>\n<p>Die Spielleitung kann über den Knopf im Gegenstands-Verzeichnis Makros für Parade, Sprint, Probe, Mehrfachprobe, Initiative, Schaden erleiden und die drei Rasten anlegen. Ziehe sie aus dem Makro-Verzeichnis in die Schnellleiste. Rasten wirken auf alle ausgewählten Tokens.</p>"
  ],
  [
    "Rasten, Schmerz und Schicksal",
    "<h2>Rasten</h2>\n<ul>\n<li><strong>Kurze Rast</strong> (15 Min., höchstens 3x am Tag): KO/2 Lebenspunkte und KL/2 Manapunkte.</li>\n<li><strong>Lange Rast</strong> (1 Std., 1x am Tag): KO Lebenspunkte, KL Manapunkte, aktive Volksfähigkeit erneuert.</li>\n<li><strong>Nachtruhe</strong> (6 Std.): alles voll.</li>\n</ul>\n<p>Jede Rast beendet Buffs, Debuffs und das Drachenblut.</p>\n<h2>Schmerz und Schicksal</h2>\n<p>Pro verlorenem Drittel der Lebenspunkte steigt die Schmerzstufe um 1 (Symbol am Token). Bei 0 Lebenspunkten würfelst du den Schicksalswurf (&lt; 15, &lt; 10, &lt; 5). Beim vierten tödlichen Treffer gibt es keinen mehr."
  ]
];

async function ensureHelp() {
  const existing = game.journal.getName(HELP_NAME);
  if (existing) return { journal: existing, created: false };
  const journal = await JournalEntry.create({
    name: HELP_NAME, ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER },
    pages: HELP.map(([name, html], i) => ({
      name, type: "text", sort: (i + 1) * 100,
      text: { content: html, format: CONST.JOURNAL_ENTRY_PAGE_FORMATS.HTML }
    }))
  });
  return { journal, created: true };
}

/** Öffnet die Spielerhilfe (legt sie bei Bedarf an, wenn der Spielleiter fragt). */
export async function openHelp() {
  let journal = game.journal.getName(HELP_NAME);
  if (!journal) {
    if (!game.user.isGM) return ui.notifications.warn(t("RUUN.Defaults.noHelp"));
    journal = (await ensureHelp()).journal;
  }
  journal.sheet.render(true);
}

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

  const help = await ensureHelp();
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
  ui.notifications.info(`${t("RUUN.Defaults.done", { items: items.length, macros: newMacros.length })} ${help.created ? t("RUUN.Defaults.helpDone") : ""} ${table}`.replace(/\s+/g, " ").trim());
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
