# Ruun – Game System für Foundry VTT (v14)

Umsetzung des **Ruun Regelwerks Version 7** (Regelwerk + Charakterblatt).
Getestet gegen die API-Dokumentation von Foundry v14 (verified 14.371).

## Installation
1. Den Ordner `ruun` (nicht den Inhalt) in `Data/systems/` kopieren.
2. Foundry neu starten, neue Welt mit dem System **Ruun** anlegen.
3. Unter *Einstellungen > Systemeinstellungen* lassen sich die Automatisierungen an- und ausschalten.

## Bedienung in Kürze
- **Angriffe und Zauber:** Aktion oder Makro starten und anschließend das Ziel mit Linksklick auf der Karte auswählen. Flächenzauber platzierst du per Linksklick; nach Bestätigung werden alle passenden Ziele im Kreisbereich ermittelt. Beim Übersprung klickst du die Ziele in Reihenfolge an und bestätigst mit Enter; Escape bricht die Auswahl ab. Fernkampfangriffe erkennen Nahkampf-Erschwernisse auch dann, wenn Reichweitenprüfung ausgeschaltet ist.
- Beim Start einer Kampfrunde werden Initiativwerte für alle Kampfteilnehmer ohne bestehenden Wert automatisch ausgewürfelt.
- **Eigenschaft anklicken** = Probe (W20, höchstens Wert). Mehrfachprobe mit bis zu 3 Würfeln über den Button darunter.
- **Ziele anvisieren (T)**, dann *Angriff* oder *Zaubern*. Treffer, Schaden, Kritisch, Resistenz und Rüstung/Volk werden berechnet.
- Zauber verbrauchen ihre Manakosten und eine Ladung des ausgewählten Manakristalls. Ohne Ziel, genügend Mana oder Kristallladung kann nicht gezaubert werden.
- **Schnellleiste:** Waffen und Zauber lassen sich per Drag & Drop auf die Schnellleiste ziehen, über das Lesezeichen-Symbol in den ersten freien Slot der aktuellen Seite legen oder mit dem Knopf in der Überschrift alle auf einmal ablegen.
- Treffer wirken **sofort** auf das anvisierte Ziel (Schaden, Heilung, Buff, Debuff). Ist das Ziel parierfähig, fragt ein Dialog beim Besitzer nach der Parade (ohne Zeitlimit), danach wird automatisch angewendet. Auf der Chat-Karte gibt es zusätzlich *Anwenden* und *Rückgängig* für die Spielleitung.
- **Zauber-Baukasten** im Reiter Magie: Element, Typus, Reichweite, Eigenschaften; Kosten werden live berechnet.
- Bei Heilungs- und Schadenszaubern kann jede Eigenschaft optional einen zusätzlichen W6 beitragen; Eigenschaften mit Zusatzwürfeln benötigen die Genehmigung des Spielleiters.
- Leichte und mittlere Waffen können im Gegenstandsbogen für den Zwei-Waffen-Kampf aktiviert werden. Ist die geführte Waffe dafür freigegeben und eine zweite leichte oder mittlere Waffe ausgerüstet, würfelt der Angriff (auch über ein Makro) mit einer Aktion beide Trefferwürfe gemeinsam auf einer Chat-Karte – auch wenn der erste verfehlt. Der zweite hat −2 auf den Trefferwurf und verursacht nur den Waffenwürfel-Schaden; jeder Treffer wird unabhängig nach den normalen Kampfeinstellungen angewendet.
- Im Inventar lassen sich Gold-, Silber- und Kupfermünzen eintragen. Die Anzahl kleiner, mittlerer und großer Manakristalle wird automatisch aus den Kristallen im Magie-Reiter gezählt.
- NPCs lassen sich als freundlich, feindlich oder Boss (feindlich) festlegen. Feindliche Ziele werden von Zaubern automatisch getroffen; Bosse können Schadenzauber parieren. Freundliche Ziele werden bei Heilung und Buffs automatisch getroffen, bei anderen Zaubern wird gewürfelt und eine Parade ist möglich.
- Im Dialog **Akteur erstellen** stehen direkt die Typen „NPC Freundlich“, „NPC Feindlich“ und „Boss“ neben „Charakter“ zur Auswahl. Schadenszauber und negative Buffs/Debuffs benötigen einen Trefferwurf mit W20 gleich oder unter dem ZG des Zaubernden; bei Sprungzaubern wird pro Ziel gewürfelt.
- Debuffs können von Charakteren, Bossen und freundlich gesinnten NPCs über die normale Paradeaktion auf der Chatkarte pariert werden. Feindliche NPCs erhalten keine Paradeoption.
- **Rasten**, **Schicksalskristall**, **Stufenaufstieg** per Button.
- Im Kampf-Tracker sieht man pro Teilnehmer 2 Aktionen (Kreise) und 1 Reaktion (Raute); sie werden zu Rundenbeginn zurückgesetzt.

## Annahmen, die im Regelwerk offen waren
- Natürliche 1 gilt immer als kritischer Erfolg (und Erfolg); Schmerzstufen addieren sich auf den W20.
- Kritischer Treffer verdoppelt nur Würfel, keine festen Zahlen (auch nicht das „+3“ der Waffe).
- Fern-/Zauberangriff im eigenen Nahkampf −4, in fremden Nahkampf −2 (gilt für TN, TF und ZG; kein Halbieren).
- Attributsgrenzen: Stufe 1 max. 15, danach max. 20, auf Stufe 10 eine Eigenschaft bis 22.
- Buffs/Debuffs laufen als eigene Liste am Charakter. Am Token erscheinen sie als reine Anzeige-Symbole ohne Spielwirkung (die Werte rechnet das System selbst).

## Neu in Version 1.1.0
**Fehlerbehebungen:** Verfehlte Angriffe und Zauber erzeugen wieder eine Chat-Karte. Der Schnellleisten-Knopf findet freie Slots. Der fehlende Text im Zauberdialog ist ergänzt. Der Start-Hook ist abgesichert, alte NSC-Typen werden beim Laden migriert.

**Regeln:**
- Kein Wert kann durch Buffs oder Debuffs um mehr als +2 verbessert oder −2 verringert werden (gilt für die Summe aller Effekte auf einen Wert).
- Alle Buffs, Debuffs und das Drachenblut halten 2 Kampfrunden und verschwinden dann. Sie enden außerdem bei jeder Rast und am Ende des Kampfes.
- Stur hebt nur aktuell wirkende negative Effekte auf und verhindert keine neuen.

**Automatisierung** (einzeln in den Systemeinstellungen abschaltbar):
- **Anzeige am Ziel:** Schaden, Heilung und Buffs erscheinen als schwebende Zahl über dem Token (für alle sichtbar). Buffs/Debuffs und Schmerzstufen zeigen ein Symbol am Token.
- **Rückgängig-Knopf** auf der Chat-Karte (Schaden, Heilung, Buff).
- **Reichweiten:** Nahkampf 1 m, Fernkampf 100 m, Zauber 50 m je Stufe, Übersprung 2 m. Außer Reichweite wird nicht gewürfelt. Voraussetzung: 1 Feld = 1 m.
- **Nahkampf-Lage:** −4 (Schütze im Nahkampf) und −2 (Ziel im fremden Nahkampf) werden aus den Token-Abständen vorgeschlagen und lassen sich im Dialog ändern. Der Halbling erkennt Verbündete in Reichweite selbst (das Häkchen im Bogen gilt nur ohne Token).
- **Flächenzauber:** Der Radius wird kurz als Vorlage angezeigt, alle Tokens darin werden Ziel (Mittelpunkt: Zaubernder oder erstes Ziel).
- **Gelegenheitsangriffe:** Verlässt ein Token im Kampf die Nahkampfreichweite eines Gegners, bekommt dieser den Angriff angeboten (Elfen ausgenommen, kostet die Reaktion).
- **Bewegung:** Meter pro Runde werden gezählt (10 m frei, 20 m mit Sprint). Bei Überschreitung wird der Sprint angeboten.
- **Völker:** Elf-Finte nach einem Fehlangriff gegen ihn, Tiefling-Vergeltungsfeuer nach einem Treffer, Glückspilz-Abfrage beim Spieler selbst.
- **Standardinhalte:** Beim ersten Start (und über den Knopf im Gegenstands-Verzeichnis) lassen sich Standardwaffen, -rüstungen, -schilde, Manakristalle, Beispielzauber, die Tabelle „Schlimme Dinge“ und Makros (Parade, Probe, Rasten …) anlegen. Sie landen als Welt-Inhalte im Ordner „Ruun Standard“, nicht in einem Kompendium.

**Zusätzliche Annahmen:** Die Finte kostet eine Reaktion. Flächenzauber haben keine Reichweitenbegrenzung zum Mittelpunkt, weil das Regelwerk dazu nichts sagt. Die Bewegung wird als Luftlinie gemessen. Elf-Finte und Gelegenheitsangriff benötigen eine ausgerüstete Waffe.

## Neu in Version 1.2.0
- **Zaubervorschau:** Vor dem Wirken werden Kosten, Ziele, Würfelmodus und zielbezogene Trefferwerte inklusive Nahkampfmodifikatoren angezeigt.
- **Effektdauer:** Buff-/Debuff-Symbole an Tokens zeigen nun auch ihre verbleibenden Runden; die Effekte sind zusätzlich im Kampf-Reiter sichtbar.
- **Aktion rückgängig:** SL können über die Chatkarte eine ganze Attacke oder einen Zauber zurücknehmen, inklusive angewandter Effekte, Paraden und verbrauchter Ressourcen.
- **Begegnungen:** SL können Kampfgruppen samt Initiative und temporären Buffs speichern und auf derselben Szene wieder in den Kampf laden.
- **Chatkarten:** Mehrziel-Aktionen zeigen eine kompakte Treffer-/Anwendungszusammenfassung.

## Neu in Version 1.1.9
- **Flächenzauber:** Die Radiusvorlage verschwindet direkt nach der Zauberauflösung statt noch bis zum Timeout auf der Karte zu bleiben. Bei Abbruch oder fehlenden Zielen wird sie ebenfalls entfernt.

## Neu in Version 1.1.8
- **Fernkampf im Nahkampf:** Die Erschwernis wird je Ziel bestimmt: −4 nur, wenn der Angreifer selbst mit genau diesem Ziel im Nahkampf ist; −2, wenn dieses Ziel mit einem Verbündeten des Angreifers kämpft. Andere Flächenziele erhalten dadurch keine pauschale Erschwernis.

## Neu in Version 1.1.7
- **Übersprungzauber:** Auch nach einem Fehlschlag wird das nächste gewählte Ziel separat geprüft. Nummern erscheinen korrekt über den ausgewählten Tokens.
- **Wurf-Anzeige:** Chatkarten zeigen Rohwurf, angepassten Wurf, Zielwert und jede Erleichterung/Erschwernis mit Quelle. Erleichterungen stehen mit Plus, Erschwernisse mit Minus.

## Neu in Version 1.1.6
- **Kampfbeginn:** Fehlende Initiativen werden beim Start der Kampfrunde automatisch gewürfelt; der Combat-Tracker beginnt beim höchsten Wert und führt absteigend fort.
- **Übersprungzauber:** Nummern der angeklickten Ziele werden direkt auf der Karte angezeigt.

## Neu in Version 1.1.5
- **Übersprungzauber:** Jedes Ziel erhält einen eigenen Treffer- und Schadenswurf. Nach jedem erfolgreichen Treffer steigt die Erschwernis für das nächste Ziel um 1 (−1, −2, −3 …), nach einem Fehlschlag springt der Zauber trotzdem weiter; Nahkampf-Erschwernisse werden pro Ziel ermittelt.
- **Flächenzauber:** Für jedes feindliche Ziel im Radius wird separat auf Treffen gewürfelt; der Schaden wird nur einmal gewürfelt und für alle Treffer verwendet.
- **Chat-Karte:** Ziele sind nummeriert und Treffer, Fehlschläge und Paraden farblich hervorgehoben. Erschwernisse werden vom W20-Ergebnis abgezogen, Erleichterungen verringern es.

## Neu in Version 1.1.1
- **Schaden nach der Parade:** Angriffe und Zauber würfeln zuerst nur den Treffer. Der Schaden wird erst gewürfelt, nachdem über die Parade entschieden ist (bei Dice So Nice mit Animation). Flächenzauber teilen einen Schadenswurf; Übersprungzauber würfeln pro Ziel eigenen Schaden. Wurde pariert, wird der jeweilige Schaden nicht gewürfelt.
- **Fläche und Übersprung als Nahkampf oder Fernkampf:** Im Baukasten und im Zauberbogen gibt es dafür ein Häkchen. Fernkampf kostet zusätzlich 2 MP je 50 m Reichweite. Die Reichweite gilt dann für das erste Ziel bzw. den Mittelpunkt, die Nahkampf-Lage (−4/−2) wird wie bei Fernkampf berücksichtigt.
- **Reihenfolge beim Übersprung:** Im Zauberdialog legst du fest, auf welches Ziel der Zauber zuerst springt (1 = zuerst). Ziele ohne Position werden nicht getroffen.
- **Verträglichkeit mit anderen Add-ons:** Alle Stilregeln des Systems sind jetzt auf Ruun-Fenster begrenzt und greifen nicht mehr in Oberflächen anderer Module ein. Die Registrierung des nicht mehr vorhandenen Typs „npc“ ist entfernt.

## Hinweise zu anderen Add-ons
- Ruun-Daten für Add-ons, die einen Attributpfad abfragen: Lebenspunkte `system.lp.value` / `system.lp.max` (temporär `system.lp.temp`), Manapunkte `system.mp.value` / `system.mp.max`. Eine Bewegungsgeschwindigkeit gibt es nicht als Wert (10 m, mit Sprint 20 m).
- **Token Warp** sucht beim Start Integrationsdateien für das System (`integrations/speeds/ruun.js`, `integrations/hit-points/ruun.js`). Die gibt es nur im Modul selbst, daher die 404-Meldungen in der Konsole. Geschwindigkeits- und Lebenspunkte-Funktionen von Token Warp sind für Ruun nicht verfügbar. Der Fehler `event.target.closest is not a function` stammt aus Token Warp selbst.
- Die Konflikt-Warnungen von libWrapper betreffen FA Nexus, Baileywiki Mass Edit und Monk's Active Tile Triggers untereinander.

## Neu in Version 1.1.2
- **Verknüpfte Tokens:** Neue freundliche NSC und Bosse sind mit ihrem Akteur verknüpft (wie Charaktere). Eine Rast, Heilung oder Wertänderung im Reiter „Akteure“ kommt dann auch bei den Tokens auf der Karte an. Feindliche NSC bleiben unverknüpft, damit jedes Token eigene Lebenspunkte hat. Bereits angelegte Akteure ändern sich nicht: Im Token-Dialog (Reiter „Identität“) lässt sich „Akteurdaten verknüpfen“ je Akteur umschalten.
- **Rast-Makros** (Kurze Rast, Lange Rast, Nachtruhe) wirken auf alle ausgewählten Tokens.
- Hinweis: Öffnet man einen NSC über sein Token auf der Karte, bearbeitet man die Kopie dieses einen Tokens. Öffnet man ihn im Reiter „Akteure“, bearbeitet man die Vorlage.

## Neu in Version 1.3.0
- **Übersprung:** Die Erschwernis beträgt −1 je getroffenem Vorgänger (vorher −2). Erschwernis −N addiert N auf den W20-Wurf, Erleichterung +N zieht N ab, weil Ruun ein Roll-Under-System ist.
- **Zielwahl:** Die Reichweite wird schon beim Klick geprüft, ein Ring zeigt sie an, am Mauszeiger steht die Entfernung. Flächenzauber zeigen den Radius vor dem Klick. Beim Übersprung wird auch der Sprungabstand (2 m) beim Klick geprüft, ein gelber Ring zeigt ihn, die Rücktaste nimmt das letzte Ziel zurück. Escape beendet nur noch die Zielwahl und öffnet nicht mehr zusätzlich das Foundry-Menü.
- **Beharrlich** (Mensch, Angriff wiederholen) greift jetzt das ursprüngliche Ziel an, auch wenn kein Token als Ziel markiert ist.
- **Temporäre Punkte (Drachenblut)** erscheinen in den Token-Balken für LP und MP. Verluste über den Balken mindern zuerst die temporären Punkte.
- **Hinweis bei gestapelten Modifikatoren:** Wirken mehrere Erschwernisse oder Erleichterungen zusammen, zeigt die Chat-Karte die Summe.
- **Ohne Spielleiter:** Läuft keine SL-Sitzung, erscheint eine Warnung, statt dass Schaden oder Paraden stillschweigend ausbleiben.
- **Spielerhilfe:** Der Import der Standardinhalte legt zusätzlich das Journal „Ruun – Spielerhilfe“ (Zielwahl, Würfe, Parade, Reaktionen, Zauber, Makros, Rasten) und das Makro „Ruun: Hilfe“ an. Bestehende Welten holen das über den Knopf im Gegenstands-Verzeichnis nach.
- Schadenszauber treffen Verbündete nicht automatisch (sie würfeln), Flächenzauber können sie nicht treffen.

## Neu in Version 1.3.1
- **Buffs über dem Token:** Aktive Buffs, Debuffs und das Drachenblut erscheinen als kleine Plaketten über jedem sichtbaren Token, zum Beispiel `PA +2 ②`, `KK −2 ①`, `Temp +11 ②` (Wert und Restrunden, grün = Buff, rot = Debuff, blau = temporäre Punkte). Bis zu vier Plaketten, weitere als „+n“. Fährt man mit der Maus über eine Plakette, steht der Zaubername dabei. Die Anzeige verschwindet, sobald der Effekt abläuft. Ein- und ausschaltbar in den Systemeinstellungen („Buffs über dem Token anzeigen“, gilt nur für den jeweiligen Spieler).

## Neu in Version 1.4.0 (Regelwerk Version 7.1)
- **Buff/Debuff-Stärke nach Element:** Wasser, Erde, Feuer und Luft ändern einen Wert um höchstens ±1, Eisen, Natur, Licht und Sturm um höchstens ±2. Baukasten und Zauberbogen begrenzen die Eingabe entsprechend, bereits vorhandene Zauber werden beim Laden angepasst. Die Obergrenze von insgesamt ±2 je Wert bleibt bestehen.
- **Beispielzauber** „Steinhaut“ (Erde, Parade +1) und „Schwäche“ (Wasser, KK −1) wurden an die neue Regel angepasst.
- Bestätigt und unverändert übernommen: Fernkampf im eigenen Nahkampf −4 und in einen fremden Nahkampf −2 gelten für TN, TF und ZG. Der Übersprung macht nach einem Fehlschlag mit dem nächsten Ziel weiter, −1 auf Treffen je nächstem Ziel nur nach einem Treffer. Die frühere Regel „Trefferwert wird halbiert“ ist entfallen und war nie eingebaut.
- Das Journal „Ruun – Spielerhilfe“ wird beim Import nicht überschrieben. In bestehenden Welten das Journal löschen und den Import erneut starten, um die neue Fassung zu erhalten.
