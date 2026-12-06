## feat(hutten-daily): Auftrag des Hutten, tägliches Event mit zehn Aufträgen

### Was ist das?
Ein neues **sekundäres Daily-Event**. Jede Nacht (03:00 Berlin, im Wartungstick) wird ein Auftrag aus dem `Hutten_daily_Pool`
gezogen. Der Spieler klickt im Header auf den Hutten-Avatar (mit Countdown bis zur nächsten Ziehung) und nimmt den Auftrag
an oder lehnt ihn ab. Erfüllt er ihn, gibt es Credits (und je nach Auftrag Ansehen) über einen **privaten Deal am Roost**,
einen Hutten-Punkt und eine Systemnachricht. **Je 10 Hutten-Punkte schreiben ein Freispiel Sabacc gut** (Order 66 des Hutten).

- Scheitern (angenommen, nicht erfüllt): −50 Ansehen und Systemnachricht. Ablehnen und nie gelesen: keine Strafe.
- **Vorrang haben Weihnachten (1.–24.12.) und Ostern:** dann wird nicht gezogen, offene Aufträge enden ohne Strafe.
- Trümmerfelder haben keine Signatur: Aufträge, die danach suchen lassen, zahlen den doppelten Lohn.

### Die zehn Aufträge
| # | Auftrag | Kern |
|---|---|---|
| 01 | Bergungsauftrag | privates Trümmerfeld im Sektor, Ware bergen |
| 02 | Der verlorene Droid | drei private Trümmerfelder, in einem die Ware |
| 03 | Der Datenkurier | privates YT-1300-Kurierschiff übergibt bei Ankunft |
| 04 / 09 | Stelle den Piraten / die Piraten | K-52 (1 bzw. 3) auf Alarm Rot, privates Wrack mit Beute |
| 05 | Spice-Schmuggel | Treffpunkt im Gegnerraum, Jäger-Wellen auf dem Rückweg |
| 06 | Gefährlicher Spice-Schmuggel | zweistufig: Rohspice → Tausch gegen Spice, zwei Jäger-Pläne |
| 07 | Sabotage im Fraktionsraum | Korvetten-Scout + Schutzjäger, danach Verstärkung |
| 08 | Geleitschutz | Frachter folgt dem Spieler, Piraten verfolgen ihn |
| 10 | Notsignal | 2–4 Hinweis-Trümmerfelder, treibender Frachter, zwei Deals |

Verfolger (Jäger/Piraten) rücken **jede Minute** bis zu 9 Felder auf ihr Ziel vor, solange die Energie reicht.

### Was berührt andere Module? (bitte besonders prüfen)
- **Raumschiffe:** `spacecraft_wrecks.ownerUserId` (private Wracks: Sensor, Karte, Bergen, kein Zerfall),
  `spacecraft.privateToUserId` (private Schiffe über `isHiddenFromViewer`), Zerstörung privater Schiffe erzeugt ein
  privates Wrack. Neue Listener: `TransferService.registerWreckRecoveryListener`,
  `SpacecraftDestructionService.registerPrivateShipDestroyedListener`.
- **Handel:** `trade_deals.forUserId` (private Angebote), `TradeDealService.registerPrivateDealListener`.
- **Kampf:** `CombatService.registerPrivateShipAttackListener`; `AlertReactionModule` exportiert den Service.
- **NPC-Flotte:** `spawnPrivateShip`, `removePrivateShip`, `removePublicNpcShip`.
- **Nahbereichssensor:** liefert jetzt auch `modules` (vorher fehlte das Feld, das Bergen-Fenster stürzte ab) und Warennamen; die
  Sensortabelle zeigt `debris.png`.
- **Migrationen (5):** `20261205120000` bis `20261205160000`, alle additiv.
- Neuer NPC `NpcKey.PIRATES`, neue Klasse `NEUTRAL_CORVETTE_K52` (Rumpfkopie ST-70), WS-Ereignis `HUTTEN_DAILY_UPDATED`.

### ⚠️ Gehört nicht in dieses Repo, muss separat rein
- **`game-data`:** Waren `Ware_ZEIT_*` (IDs 90–95) in `data/commodities/stu-commodity-map.yaml`, Klasse K-52 in
  `data/ship-building/ship-classes.yaml`.
- **`assets`:** `commodities/90.png`–`95.png`, `ships/debris.png`, `ships/k52-strongarm.png`.
Ohne beides fehlen Waren, Schiffsklasse und Bilder.

### Testwerkzeuge
Testdatum, Ziehung erzwingen, Tick-Lauf und Verfolgungslauf gibt es nur außerhalb der Produktion (403 bei `NODE_ENV=production`,
die Konsole im Admin-Center auf der Ticks-Seite blendet sich aus).

### Getestet
- 133 Unit-Tests im Modul (Ziehung, Event-Vorrang, Fundorte, Belohnung, Zeitumstellung, alle Szenarien mit simulierten Daten).
- Alle zehn Aufträge **im Spiel durchgespielt** (lokales Docker, über die API; weite Reisen per Datenbank abgekürzt).
- Backend- und Frontend-Typecheck sauber.

### Nicht getestet / bekannt
- Frontend-Tests laufen im Worktree nicht (nur Linux-Bindings): `HuttenDailyBadge.spec.tsx` ist ungelaufen.
- `shuttle.spec.ts` schlägt im Worktree fehl (braucht echte `game-data`, unabhängig von dieser Änderung).
- **`TODO(server-fehler)`** in `combat.service.ts`: nach der Zerstörung eines Schiffs im Kampf (auch im Alarm-Kampf einer Ankunft)
  speichert der Kampf noch dessen Module → FK-Fehler, 500. Bestand, nicht Teil dieses PR, nur markiert.
- Die K-52 ist für Spielerschiffe sehr stark (Balance offen).
- Jäger „jagen" per Minutenlauf und Hinterhalt auf dem Feld, sie fliegen nicht selbst; Bewegung nur im selben Raum
  (Hyperraum oder dasselbe System).
- Die Hutten-Lizenz ist für das Deals-Fenster nötig (bestehende Regel); wer keine hat, sieht das private Angebot nicht.
- Energie der NPC-Schiffe wird nicht nachgeladen.

Design und Entscheidungen: `apps/backend/src/modules/hutten-daily/DESIGN.md`.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
