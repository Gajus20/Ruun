# Ruun – Game System für Foundry VTT (v14)

Umsetzung des **Ruun Regelwerks Version 7** (Regelwerk + Charakterblatt).
Getestet gegen die API-Dokumentation von Foundry v14 (verified 14.371).

## Installation
1. Den Ordner `ruun` (nicht den Inhalt) in `Data/systems/` kopieren.
2. Foundry neu starten, neue Welt mit dem System **Ruun** anlegen.
3. Unter *Einstellungen > Systemeinstellungen* lassen sich die Automatisierungen an- und ausschalten.

## Bedienung in Kürze
- **Eigenschaft anklicken** = Probe (W20, höchstens Wert). Mehrfachprobe mit bis zu 3 Würfeln über den Button darunter.
- **Ziele anvisieren (T)**, dann *Angriff* oder *Zaubern*. Treffer, Schaden, Kritisch, Resistenz und Rüstung/Volk werden berechnet.
- Zauber verbrauchen ihre Manakosten und eine Ladung des ausgewählten Manakristalls. Ohne Ziel, genügend Mana oder Kristallladung kann nicht gezaubert werden.
- Über das Makro-Symbol neben Waffen und Zaubern lassen sich passende Makros direkt dem ersten freien Schnellleisten-Slot der aktuellen Seite zuweisen.
- Auf der Chat-Karte: *Parieren* (Spieler des Ziels), *Anwenden* (Spielleiter, bei Gegnern ohne Parade automatisch).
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
- Parade nur gegen Waffenangriffe (Option: auch gegen Zauber).
- Attributsgrenzen: Stufe 1 max. 15, danach max. 20, auf Stufe 10 eine Eigenschaft bis 22.
- Buffs/Debuffs laufen als eigene Liste am Charakter (2 Runden) und nutzen nicht die Active Effects.
