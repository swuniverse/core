# Auftrag des Hutten (Daily-Event)

Status: **Rahmen angebunden** (Entities, Migration, Tagesziehung im Wartungstick, Endpunkte, Header-Avatar mit Countdown, Popup Annehmen/Ablehnen, Vorrang der Saison-Events). **Szenario "privates Trümmerfeld" umgesetzt** (Aufträge 01 Bergungsauftrag und 02 Der verlorene Droid). **Noch nicht gebaut:** die **Alle zehn Aufträge sind umgesetzt:** 01, 02, 03 (Datenkurier), 04 und 09 (Piraten), 05 und 06 (Spice-Schmuggel), 07 (Sabotage), 08 (Geleitschutz), 10 (Notsignal). Nicht in `main` integriert. Entsteht isoliert auf dem Branch
`claude/hutten-daily-event-ec9875`; Integration in den Server später in einem Schritt (mehrere Tage Arbeit).

## Grundregel: Schiffsanforderung ist nur ein Hinweis

Der Satz „zur Erfüllung wird ein Frachtschiff/Kampfschiff/Schweres Kampfschiff benötigt" im gelben Effekttext
ist eine **Empfehlung, keine Prüfung**. Der Spieler wählt sein Schiff selbst; fliegt er mit einem Frachter in
einen Kampf, ist das sein Risiko. Es gibt keine Größen- oder Rollenprüfung bei der Annahme. (Ein Schiff mit
freiem Laderaum braucht er natürlich trotzdem, um die Ware aufzunehmen.)

## Grundregel: keine Hyperraum-Korridore

Orte werden **nie als Hyperraum-Korridor oder Route** angegeben, nur als Sektor bzw. Feld. Der Fundort kann
im Hyperraum liegen (einzelnes Feld), aber nie als Korridor.

## Erweiterbarkeit

Der Pool kann später erweitert werden: neue Aufträge kommen als Eintrag in `HUTTEN_DAILY_POOL`
(`hutten-daily.pool.ts`); die Ziehung nimmt alle Einträge gleich wahrscheinlich. Ein neuer Szenario-Typ
braucht zusätzlich seine Hooks in der Integration.

## Sekundäres Event: Vorrang der Saison-Events

Der Hutten-Auftrag ist **sekundär**. Solange ein **primäres** Event läuft, wird **kein neuer Auftrag
gezogen**: Weihnachten/Lebenstag (1. bis 24. Dezember, `LIFE_DAY_GIFT`) und Ostern (Ostersonntag bis +6 Tage,
`SPRING_CAPSULE`). Umgesetzt in `hutten-daily.events.ts` (`mayDrawHuttenMission`), gleiche Zeiträume wie
`SeasonalAnomalyService`. Sind die Saison-Events per `SEASONAL_ANOMALIES_ENABLED=false` abgeschaltet,
blockieren sie nicht.

- Entscheidend ist der Berlin-Tag **zum Zeitpunkt der Ziehung** (03:00): Am 1.12. 03:00 wird nicht mehr
  gezogen, am 25.12. 03:00 wieder.
- Ein bei Eventbeginn noch offener Auftrag (angenommen am 30.11.) läuft bis zu seiner Frist (03:00 des
  1.12.) und endet dann als **Soft Finish**: Status `EXPIRED`, **keine Strafe**. Während des Events gibt es also keinen
  Auftrag, keinen Header-Avatar und keinen Countdown.
- Weitere primäre Events später: Zeitraum in `primaryEventWindows` ergänzen (bei der Integration besser aus
  einer gemeinsamen Quelle mit dem Saison-Service).

## Technische Anbindung (umgesetzt)

- **Tabellen** (Migration `20261205120000-add-hutten-daily`): `hutten_daily_draws` (eine Ziehung pro
  Berlin-Tag, Frist `expiresAt` = nächste Ziehung) und `hutten_daily_assignments` (Auftrag je Spieler und
  Ziehung; Status `OFFERED`, `ACCEPTED`, `DECLINED`, `COMPLETED`, `FAILED`, `EXPIRED`).
- **Lazy-Zeilen:** Die Zeile eines Spielers entsteht erst, wenn er den Auftrag zum ersten Mal sieht
  (`GET /hutten-daily/current`); dabei wird sein zufälliger Sektor gewürfelt und gespeichert. Wer nie online
  ist, hat keine Zeile und kann nicht scheitern.
- **Tick:** `HuttenDailyMaintenanceService` ist ein `MAINTENANCE_HANDLERS`-Eintrag im 03:00-Wartungstick
  (`TickModule`). Er beendet abgelaufene Aufträge (angenommen → `FAILED` mit -50 Ansehen, außer beim
  Soft Finish; unbeantwortet → `EXPIRED`) und zieht den neuen Auftrag.
- **Endpunkte:** `GET /hutten-daily/current`, `POST /hutten-daily/accept`, `POST /hutten-daily/decline`,
  Admin: `POST /hutten-daily/admin/draw` (optional `{ "missionKey": "..." }`) löst die heutige Ziehung sofort
  (neu) aus, zum Testen.
- **WebSocket:** `WsEventType.HUTTEN_DAILY_UPDATED` bei neuer Ziehung oder beendeten Aufträgen.
- **Frontend:** `HuttenDailyBadge` im Header neben der Forschung: Avatar + Countdown, bei `OFFERED` und
  `ACCEPTED` sichtbar; Klick öffnet das Popup (Annehmen/Ablehnen bzw. Schließen).
- **Sektor:** Zufälliger Sektor einer nicht versteckten Ebene ohne Noobzone. Die Karte hat 4x4 = 16 Sektoren
  zu je 12x12 Feldern; nummeriert **zeilenweise von links oben, ab 1** (Sektor 1 links oben, Sektor 4
  rechts oben, Sektor 5 zweite Reihe links, Sektor 16 rechts unten). Im Text steht nur die Nummer
  („in Sektor 5"). Berechnung: `sectorY * Spalten + sectorX + 1`.
- **Schnittstelle für die Szenarien:** `HuttenDailyService.complete(userId)` bucht das Ansehen und setzt
  `COMPLETED`; `fail(userId)` setzt `FAILED` mit -50. Credits werden noch **nicht** gebucht (kommen mit dem
  Roost-Deal).

## Hutten-Punkte und Freispiel Sabacc

Für **jeden erfüllten Auftrag** gibt es **1 Hutten-Punkt**; **je 10 Hutten-Punkte ein Freispiel Sabacc**.
Umsetzung (`HuttenDailyService.complete`): Tabelle `hutten_daily_points` (`points` insgesamt, `freePlays`
gutgeschrieben). Der zehnte, zwanzigste, ... Punkt schreibt **automatisch** ein freies `LotteryTicket`
(Sabacc-Los) für den laufenden Monat gut; Punkte werden dabei nicht verbraucht, sie zählen weiter. Das Popup
zeigt „Hutten-Punkte: n (noch k bis zum nächsten Freispiel Sabacc)". Scheitern, Ablehnen und Verfall geben
keinen Punkt. Bei jedem gutgeschriebenen Freispiel schickt der Hutten-NPC dem Spieler eine **Order 66**: „Für deinen
unermüdlichen Einsatz, lade ich dich zu einer Runde Sabacc auf meine Kosten ein." (automatische Gutschrift
bestätigt).

## Testdatum (Admin-Center, nur lokal)

Im Admin-Center (Quick Actions, Karte „Auftrag des Hutten: Testdatum") lässt sich ein **Datum nur für den
Hutten-Auftrag** setzen. `HuttenDailyClock` springt auf 03:00:10 Berlin des Tages und läuft mit der echten
Zeit weiter; so lassen sich Weihnachten und Ostern (Vorrang, Soft Finish), Fristablauf und Scheitern prüfen.
„Echte Zeit" setzt zurück, „Tick-Lauf" wickelt ab und zieht zur simulierten Zeit. Der Wartungstick nutzt bei
gesetztem Datum ebenfalls die simulierte Zeit. Nur im Speicher (Neustart = echte Zeit). **In Produktion
(`NODE_ENV=production`) gibt es die Konsole nicht:** `GET admin/clock` meldet `enabled: false`, das Admin-Center blendet die Karte aus,
und alle Testendpunkte (`admin/clock` setzen, `admin/draw`, `admin/run-daily`, `admin/chase-tick`) antworten mit 403. Endpunkte: `GET/POST /hutten-daily/admin/clock`,
`POST /hutten-daily/admin/run-daily`, `POST /hutten-daily/admin/draw`. Der Countdown im Header folgt der
Serverzeit (`serverNow`), nicht der Browseruhr.

## Szenario "privates Trümmerfeld" (Aufträge 01 und 02, umgesetzt)

- **Zugang:** `HuttenDailySalvageService` (`HuttenScenarioPort`). Beim **Annehmen** legt er 1 (Auftrag 01) bzw. 3
  (Auftrag 02) Trümmerfelder im Sektor des Spielers an: Zeilen in `spacecraft_wrecks` mit neuer Spalte
  `ownerUserId` (Migration `20261205140000`). In einem Feld liegt 1× die Ware, die anderen sind leer.
- **Fundorte:** Hyperraum-Felder (begehbar, ohne Handelsposten und Station) und Systemfelder (begehbar, ohne
  Kolonie, ohne Sonne, ohne Handelsposten und Station), gleichverteilt über alle passenden Felder des Sektors;
  `ELIGIBLE_LOCATIONS_SQL`. Sonnenfelder werden über Himmelsobjekte der Klassen 9001/9002 auf dem Feld erkannt
  (**zu prüfen** gegen echte Daten).
- **Privat:** Karte (LSS), Nahbereichssensor und Bergen (`recoverWreckCargo`) filtern auf `ownerUserId`; der
  Wrack-Zerfall im Tick überspringt private Felder.
- **Ware:** `Ware_ZEIT_*` mit den Commodity-IDs **90 bis 95** (`HUTTEN_GOOD_COMMODITY_IDS`), eingetragen in
  `game-data/data/commodities/stu-commodity-map.yaml` (Repo `game-data`, außerhalb des Worktrees, nicht
  committet), Bilder `assets/commodities/90..95.png` (Repo `assets`, nicht committet). `bound: true`, damit sie
  nicht an andere Spieler gehen.
- **Bergen → Deal:** `TransferService.registerWreckRecoveryListener`; nach dem Bergen der Ware entsteht ein
  **privates Angebot** am Roost (`trade_deals.forUserId`, Migration `20261205150000`): Ware gegen Aurodium
  (Credits). Sichtbar und annehmbar nur für den Spieler; keine Benachrichtigung der anderen.
- **Annehmen → erfüllt:** `TradeDealService.registerPrivateDealListener`; die Annahme ruft
  `HuttenDailyService.complete` (Hutten-Punkt, ggf. Freispiel). Die Credits kommen aus dem Deal selbst.
- **Aufräumen** (`cleanup`): bei Erfüllung, Scheitern und Ablauf (auch Soft Finish) werden Trümmerfelder und
  Deal entfernt und die Ware aus Schiffen (`cargo_items`, `cargoUsed`) und Handelskonto gelöscht.
- **Pool:** Gezogen werden nur Aufträge mit fertigem Szenario (`HUTTEN_ACTIVE_POOL`); der Admin kann mit
  `POST /hutten-daily/admin/draw` jeden Auftrag erzwingen (ohne Szenario nur der Rahmen).
- **Bekannte Lücke:** Das Angebot am Roost sieht nur, wer eine Hutten-Lizenz hat (bestehende Regel der
  Deals-Seite). Wer keine hat, sieht das private Angebot nicht.

## Aufträge ohne Signatur zahlen doppelt

Trümmerfelder haben **keine Signatur** und lassen sich nicht orten. Aufträge, die danach suchen lassen,
zahlen **Faktor 2** (`NO_SIGNATURE_REWARD_FACTOR`, Credits und Ansehen): **Bergungsauftrag** (2 Credits),
**Der verlorene Droid** (2 Credits, gleiche Suche mit drei Feldern, mitgezogen) und **Notsignal**
(2 Etappen: 2 Credits/40 Ansehen, 3: 2/60, 4: 4/80). Die Angaben bei den einzelnen Aufträgen unten nennen noch
die Grundwerte.

## Systemnachricht bei Erfolg

Bei jedem erfüllten Auftrag geht eine Systemnachricht an den Spieler: „Hutten Auftrag [Titel] erfolgreich
abgeschlossen" (`MessagingService.sendSystem`, Ordner Systemmeldungen). Bei **Scheitern** (angenommen, nicht erfüllt
und nicht beim Soft Finish) kommt „Hutten Auftrag [Titel] gescheitert (-50 Ansehen)". Ablehnen, Verfall und
Soft Finish senden nichts.

## Szenario "Datenkurier" (Auftrag 03, umgesetzt)

- **Kurierschiff:** `HuttenDailyCourierService.start` legt über `NpcFleetService.spawnPrivateShip` ein echtes Schiff
  der Klasse `NEUTRAL_FREIGHTER_YT1300` an (Besitzer Hutten-Kartell-NPC, bemannt, einsatzbereit, **Alarmstufe
  Grün**), im Sektor des Spielers auf einem zulässigen Feld (gleiche Regeln wie die Trümmerfelder), mit 1×
  `Ware_ZEIT_Data` im Laderaum. Es bleibt stehen.
- **Nur für den Spieler:** Spalte `spacecraft.privateToUserId` (Migration `20261205160000`);
  `isHiddenFromViewer` blendet das Schiff für alle anderen aus (Sensoren, Karte, Scans, Alarmreaktionen).
- **Übergabe:** Bewegungsreaktion (`MOVEMENT_REACTIONS`): erreicht ein Schiff des Spielers das Feld des Kuriers,
  wandert die Ware in dessen Laderaum (nur bei freiem Laderaum), danach entsteht der private Roost-Deal.
- **Wehrt sich im regulären Kampf, wenn angegriffen.** Wird er zerstört, entsteht ein **privates Wrack** mit der
  Ware (`SpacecraftDestructionService` übernimmt `privateToUserId` als `ownerUserId`); wer sie birgt, löst den
  Deal ebenfalls aus. Der Auftrag scheitert dabei nicht.
- **Aufräumen:** Schiff samt Besatzung, private Wracks, Deal und Ware werden entfernt.
- **Aufbau:** `HuttenDailyScenarioRouter` verteilt auf Trümmerfeld- und Kurier-Szenario;
  `HuttenDailyRoostDealService` legt den Deal an und erfüllt den Auftrag bei der Annahme.
- **Offen:** Übergabe nur beim Eintreffen auf dem Feld (kein späterer Versuch bei vollem Laderaum); „Andockreichweite"
  ist als „gleiches Feld" gedeutet.

## Szenario "Stelle den Piraten" (Aufträge 04 und 09, umgesetzt)

- **Schiffe:** `HuttenDailyHuntService.start` legt 1 (Auftrag 04) bzw. 3 (Auftrag 09) K-52 Strongarm auf
  **verschiedenen Feldern** des Sektors an: Besitzer Piraten-NPC, **Alarmstufe Rot**, bemannt, mit den Modulen des
  ST-70-Standardplans, nur für den Spieler sichtbar (`privateToUserId`), je 1× `Ware_ZEIT_Pirat` im Laderaum.
- **Kampf:** regulär. Beim Eintreffen auf dem Feld greift die Alarmreaktion an; die K-52 ist stark (ein Spieler-
  Korvette verliert gegen sie).
- **Beute:** Wird eine K-52 zerstört, bleibt ein **privates Wrack** mit der Ware **und den üblichen Modul-Teilen**.
- **Deal:** Nach dem Bergen der geforderten Menge (1× bzw. 3×) erscheint der private Deal am Roost
  (Ware × Anzahl gegen Credits); die Annahme erfüllt den Auftrag (Credits aus dem Deal, Ansehen und Punkt aus
  `complete`). Kein Teilerfolg: bei Fristablauf mit weniger Ware gilt der Auftrag als gescheitert.
- **Aufräumen:** übrige K-52, private Wracks, Deal und Ware werden entfernt.
- **Getestet:** Auftrag 04 komplett durchgespielt (Annehmen, Kampf, Wrack, Bergen, Deal, Erfüllung, Aufräumen).
  Auftrag 09 läuft über dieselbe Logik (Unit-Tests), im Spiel nicht durchgespielt.

## Szenario "Notsignal" (Auftrag 10, umgesetzt)

- **Kette:** 2 bis 4 (bei der Annahme gewürfelt, `params.stages`) private Hinweis-Trümmerfelder in **verschiedenen
  Sektoren** (das erste im genannten Sektor), dann ein privater **treibender YT-1300-Frachter** in einem weiteren Sektor.
- **Hinweis:** In jedem Trümmerfeld liegt ein Datenspeicher. Wird er geborgen, ist er **verbraucht** (aus dem Laderaum
  entfernt) und der Hutten schickt per **Order 66**: „Gut gemacht, scheinbar stammt das Signal von Sektor N." (N = Sektor
  des nächsten Trümmerfelds bzw. des Frachters). Keine Hyperraum-Korridore, nur Sektoren.
- **Frachter:** Erreicht ein Schiff des Spielers sein Feld, übergibt er **Cargo und Datenspeicher** (nur bei Platz für beide)
  einmalig und verschwindet danach.
- **Deals:** Ein Trade-Deal kennt nur eine geforderte Ware. Deshalb entstehen **zwei private Deals** (je eine Ware, die
  Belohnung ist hälftig auf beide verteilt, die erste bekommt einen Rest). Erfüllt ist der Auftrag, wenn **beide** angenommen sind.
- **Lohn:** Faktor 2 (keine Signatur): 2 Etappen 2 Credits/40 Ansehen, 3: 2/60, 4: 4/80.
- **Getestet:** Komplett durchgespielt (4 Etappen), die Reise zwischen den Sektoren per Datenbank abgekürzt.

## Einmalige Übergabe (Kurier und Frachter)

Wer automatisch etwas übergibt, tut es **genau einmal**: Die Übergabe wird atomar beansprucht (`UPDATE ... RETURNING`
im selben Vorgang wie das Verschieben der Ware) und das Schiff **verschwindet danach**, steht also nicht mehr da und
übergibt nichts ein zweites Mal. Die Deals sind einmalig (`dealId`), ein Auftrag wird nur im Status ANGENOMMEN erfüllt.
Hinweis zur Technik: TypeORM liefert bei `UPDATE/DELETE ... RETURNING` `[Zeilen, Anzahl]`; `returnedRows()` wertet das aus.

## Szenario "Spice-Schmuggel" (Auftrag 05, umgesetzt)

- **Treffpunkt im Gegnerraum:** Der genannte Sektor wird aus den Sektoren mit Feldern der gegnerischen Fraktionszone
  (`galaxy_fields.factionZone`: Rebellen-Spieler → Imperiumszone, Imperium-Spieler → Rebellenzone) gewählt, der Ort
  ebenfalls in dieser Zone (`eligibleLocationsSql(true)`). Ein Szenario kann den Sektor über `pickSector` vorgeben.
- **Schmugglerschiff:** K-52 des Hutten-NPC (private, grün) mit 1× `Ware_ZEIT_spice`; übergibt automatisch bei Ankunft
  (gleiche einmalige Übergabe wie der Kurier) und verschwindet; der Deal am Roost entsteht dabei.
- **Verfolger:** `HuttenDailySmuggleService` plant bei der Annahme 3 bis 10 Jäger in Wellen (höchstens 10 gleichzeitig).
  Sobald das Schiff mit der Ware **ein Feld weit** vom Treffpunkt entfernt ist, entsteht bei jedem weiteren Feldwechsel
  die nächste Welle **auf dem Feld des Spielers** (frische Jäger des gegnerischen Fraktions-NPC, Alarmstufe Rot, **für
  alle sichtbar**), und die Alarmreaktion lässt sie sofort angreifen. Nach der letzten Welle kommen keine mehr.
- **Aufräumen:** übrige Jäger verschwinden mit der nächsten Ziehung (`removePublicNpcShip`), ebenso Schiff, Deal, Ware.
- **Getestet:** 05 im Spiel durchgespielt (3 Jäger in 2 Wellen, Erfüllung, Aufräumen). Der „Verfolger" ist ein
  Hinterhalt auf dem Feld, kein Schiff, das dem Spieler nachfliegt.

## Szenario "Geleitschutz" (Auftrag 08, umgesetzt)

- **Frachter:** Beim Annehmen entsteht am **Basishandelsposten der eigenen Fraktion** (Netzwerk 1 Imperium, 2 Rebellen; der
  erste aktive Posten) ein privater Hutten-Frachter (YT-1300, Alarm Grün) mit 1× Cargo.
- **Folgen:** Sobald ein Schiff des Spielers auf dem Feld des Frachters eintrifft, ist er abgeholt und **folgt diesem
  Schiff Feld für Feld** (Bewegungsreaktion, 2 Energie je Feld). Reicht die Energie nicht oder wird er abgehängt, **bleibt
  er stehen**; kehrt der Spieler zu ihm zurück, folgt er wieder.
- **Verfolgung:** Die Piraten **verfolgen** den Frachter: überlebende folgen ihm auf jedes neue Feld und greifen bei jedem Schritt
  erneut an, bis sie zerstört sind.
- **Piraten:** Nach **2 bis 8 mitgeflogenen Feldern** erscheint die erste Welle K-52 der Piraten (Alarm **Rot**; für alle sichtbar), danach alle 1 bis 3 Felder die nächste, **insgesamt höchstens 6**. Jede Welle
  greift über den Kampfauflöser den **Frachter** an. Der Frachter wehrt sich mit seinen Modulen.
- **Scheitern (-50 Ansehen):** Frachter **zerstört** (Haken `registerPrivateShipDestroyedListener` im
  Zerstörungsdienst) oder vom Spieler **gezielt angegriffen** (Haken `registerPrivateShipAttackListener` in `CombatService.attack`).
  Kampf der Piraten gegen den Frachter zählt nicht als Angriff des Spielers (kein Friendly Fire).
- **Ankunft am Roost:** Der Frachter verschwindet, die Ware wird **automatisch ins Handelskonto** am Roost gebucht und der
  Deal erscheint (2 Credits, +25 Ansehen bei Erfüllung).
- **Aufräumen:** Frachter, Piraten, Deal und Ware.
- **Getestet:** Durchgespielt: Abholen, 26 Felder Begleitung mit 3 Piraten-Wellen, Ankunft, Deal, Erfüllung; Angriff des
  Spielers auf den Frachter (Auftrag gescheitert). Nicht im Spiel getestet: Zerstörung durch die Piraten, leere Energie.

## Szenario "Gefährlicher Spice-Schmuggel" (Auftrag 06, umgesetzt)

Zweistufige Erweiterung von 05 (`HuttenDailyCourierService`, `params.courier` plus `params.leg2`):
1. **Stufe 1:** K-52 des Hutten im Gegnerraum mit 1× **Rohspice** übergibt bei Ankunft einmalig. Kein Deal. Der Hutten schickt per
   **Order 66** „Teil 2": „Hier hast du das Rohgewürz. Aber die Hutten verlangen das gute Zeug! Bring diese Lieferung zu
   Sektor N - dort können sie dir helfen." Auf dem Weg dorthin kommen die ersten Jäger-Wellen (3 bis 10 insgesamt, wie bei 05).
2. **Stufe 2:** Erst nach der ersten Übergabe entsteht in einem **anderen Sektor des Gegnerraums** ein zweites Schmugglerschiff
   mit 1× Spice. Erreicht das Schiff mit dem Rohspice dessen Feld, werden **Rohspice gegen Spice getauscht** (einmalig, ohne
   Rohspice kein Tausch). Danach entsteht der Deal am Roost (Spice, 3 Credits), die Station verschwindet und ein **neuer
   Jäger-Plan** (3 bis 10) gilt für den Weg zum Roost. Beim Tausch schickt der Hutten eine Order 66: „Hier hast du dein Spice.
   Jetzt komm zur Basis. Beeil dich!"
3. **Aufräumen:** beide Stationen, alle Jäger beider Strecken, Deal und beide Waren.
- **Getestet:** komplett durchgespielt (Stufe 1, Teil-2-Nachricht, Welle 1, Tausch, Deal, neuer Plan, Erfüllung).

## Szenario "Sabotage im Fraktionsraum" (Auftrag 07, umgesetzt)

- **Scout:** Korvetten-Scout der Gegenseite (Rebellen-Spieler: IGV-55 Listener `EMPIRE_CORVETTE_LISTENER`; Imperium-Spieler: Braha'tok
  `REBEL_CORVETTE_BRAHATOK`), **privat, Alarm Rot**, im Gegnerraum des genannten Sektors, mit 1× Datenspeicher im Laderaum.
- **Schutzjäger:** 3 bis 5 Jäger der Gegenseite auf demselben Feld (**für alle sichtbar**, Alarm Rot, verschwinden mit der
  nächsten Ziehung). Sie greifen bei der Ankunft an.
- **Beute:** Wird der Scout zerstört, bleibt ein privates Wrack mit Datenspeicher und den üblichen Modul-Teilen.
- **Verstärkung:** Sobald der Spieler danach **ein Feld weit** vom Wrack weg ist, kommen 2 bis 4 Jäger (Schutzjäger + Verstärkung
  höchstens 9, also unter 10 gleichzeitig), greifen sofort an und **verfolgen** das auslösende Schiff Feld für Feld
  (neuer Alarmkampf bei jedem Schritt) bis zum Roost (dort ist Kampf verboten).
- **Deal:** Erscheint beim Bergen des Datenspeichers (3 Credits, +50 Ansehen bei Erfüllung).
- **Aufräumen:** Scout, Schutzjäger, Verstärkung, Wrack, Deal, Ware.

## Verfolgung im Minutentakt (alle Aufträge mit Jägern oder Piraten)

Es gab im Spiel bisher keinen Lauf für Verfolger (vorhanden: Haupttick stündlich, Minutentick der Werften, NPC-Flotte stündlich,
Wartung 03:00). `HuttenDailyChaseService` (`@Cron(EVERY_MINUTE)`, ursprünglich 5 Minuten geplant) bewegt die Verfolger der angenommenen Aufträge **auf ihr Ziel zu**:
- **Wer:** Jäger der Schmuggel-Aufträge (05, 06) → das Schiff, das die Wellen ausgelöst hat (`chase.targetShipId`); Verstärkung der
  Sabotage (07) → das auslösende Schiff; Piraten des Geleitschutzes (08) → der **Frachter**. Die Schutzjäger der Sabotage bleiben
  am Scout stehen.
- **Wie weit:** höchstens **9 Felder je Lauf (also je Minute)**, solange die Energie reicht (Energie ÷ `flightEnergyCost` der Klasse); Weg erst
  waagerecht, dann senkrecht, nur über begehbare Felder (weiteste begehbare Stelle). Reine Wegberechnung in `hutten-daily-chase.ts`.
- **Im selben Raum:** im Hyperraum auf derselben Ebene, im System im selben System. Ist das Ziel in einem System und der Jäger im
  Hyperraum, fliegt er bis zum Feld des Systems, aber nicht hinein.
- **Angriff:** Auf dem Feld des Ziels greifen sie an: bei Spielerzielen wie bei einer Ankunft (Alarmreaktion), beim Geleitschutz
  als Kampf gegen den Frachter. Wer bereits auf dem Feld steht, greift bei jedem Lauf wieder an.
- **Test:** `POST /hutten-daily/admin/chase-tick` löst den Lauf sofort aus.

## Ablauf

1. **Ziehung** im Wartungstick (`MaintenanceService`, Cron 03:00 Europe/Berlin): ein zufälliger Eintrag aus
   dem `Hutten_daily_Pool`. Offene Aufträge des Vortags werden vorher abgewickelt (siehe Scheitern/Aufräumen).
2. **Zustellung** pro Spieler als Popup (Vorlage: `OrderBroadcastOverlay`, NPC Hutten), aber mit
   **Annehmen / Ablehnen** statt Bestätigen. Gelber Effekttext unter der Beschreibung.
3. **Annehmen**: für diesen Spieler wird eine Instanz angelegt (eigener, zufälliger Fundort, siehe unten).
   Frist = Restzeit bis zur nächsten Ziehung.
4. **Ablehnen**: Auftrag beendet, keine Strafe.
5. **Nie gelesen** (z. B. 3 Tage offline): weder angenommen noch abgelehnt, **kein Scheitern**; der
   unbeantwortete Auftrag verfällt still mit der nächsten Ziehung.

## Pool-Eintrag 01: Bergungsauftrag

- Titel: Bergungsauftrag
- Text: „Ein Schiff unserer Organisation ist bei einem Raumgefecht zerstört worden, es hat wertvolle Ladung an
  Board. Finde es und bring mir die Ladung — eine Belohnung wartet auf dich. Das Schiff wurde zuletzt in
  Sektor [#] gesehen."
- Effekt (gelb): „Einfache Mission, zur Erfüllung wird ein Frachtschiff benötigt. Bei Erfolg: 1 Credit.
  Bei Scheitern: -50 Ansehen."
- Belohnung: 1 Credit (Platzhalter-Wert, später anpassen). Strafe: -50 Ansehen (`prestige.change`).

### Fundort (pro Spieler zufällig, Sektoren dürfen sich überschneiden)

- **Hyperraum:** jedes Feld, außer Handelsposten und Felder mit Raumstation.
- **System:** jedes Feld, solange darunter keine Spielerkolonie liegt und es kein Sonnenfeld ist.
- Das Trümmerfeld ist nur für den annehmenden Spieler sichtbar und eine **neutrale Signatur**
  (keine Anomalie o. ä.). Grafik: `debris.png`.
- Inhalt: genau 1× `Ware_ZEIT_Cargo`, zu bergen mit einem Frachtschiff.

### Abschluss

- Sobald die Ware geladen ist, erscheint am Roost (Hutten-Handelsposten, `huttPost()`) ein Deal nur für
  diesen Spieler, der nach der Ware fragt. Der Spieler bringt sie ins Handelskonto und nimmt den Deal an →
  1 Credit. Muster: `TradeDealService.take`.
- Ein Versuch pro Tag, ein Spawn pro Annahme.

### Scheitern (-50 Ansehen)

- Frist läuft ab, **nachdem der Auftrag angenommen wurde**.
- Das Schiff, das die Ware trägt, wird zerstört.
- Kein Scheitern bei Ablehnen und bei nie gelesenem Auftrag.

### Aufräumen bei der nächsten Ziehung

Trümmerfeld, Roost-Deal und geladene/ins Konto gebrachte `Ware_ZEIT_Cargo` der Instanz werden gelöscht.

## Pool-Eintrag 02: Der verlorene Droid

- Titel: Der verlorene Droid
- Text: „Ein Schiff unserer Organisation ist bei einem Raumgefecht zerstört worden, es hat einen Droiden mit
  wertvollen Informationen an Board. Finde es und bring mir die Ladung — eine Belohnung wartet auf dich.
  Das Schiff wurde zuletzt in Sektor [#] gesehen."
- Effekt (gelb), Belohnung, Strafe, Scheitern und Aufräumen wie Eintrag 01
  („Einfache Mission, zur Erfüllung wird ein Frachtschiff benötigt. Bei Erfolg: 1 Credit. Bei Scheitern:
  -50 Ansehen.").
- **Drei Trümmerfelder** statt eines, alle im genannten Sektor, nur für diesen Spieler sichtbar, gleiche
  Fundort-Regeln wie Eintrag 01 (inkl. kein Sonnenfeld). In **genau einem** davon liegt 1× `Ware_ZEIT_Gonk`;
  die anderen zwei sind leer. Der Spieler muss suchen.
- Abschluss wie Eintrag 01: Deal am Roost nach `Ware_ZEIT_Gonk`, Ware ins Handelskonto, Deal annehmen →
  1 Credit. Beim Aufräumen werden alle drei Felder und die Ware gelöscht.
- Grafik der Ware: `Ware_ZEIT_Gonk.png`.

## Pool-Eintrag 03: Der Datenkurier

- Titel: Der Datenkurier
- Text: „Einer unserer Kontaktleute sitzt auf einem Datenspeicher, der nicht in falsche Hände geraten darf.
  Hol ihn ab und bring ihn zu mir. Du wirst dafür bezahlt." Sektor [#] wird im Text genannt.
- Effekt (gelb): „Einfache Mission, zur Erfüllung wird ein Frachtschiff benötigt." Belohnung: 1 Credit.
  Strafe bei Scheitern: -50 Ansehen (bestätigt).
- Bei Annahme erscheint im Sektor ein **Kurierschiff (YT-1300)**, neutraler NPC, Alarmstufe Grün, an einer
  nur für den Spieler sichtbaren Position (gleiche Fundort-Regeln wie 01, kein Sonnenfeld).
- Es führt 1× `Ware_ZEIT_Data` mit und **übergibt sie automatisch**, sobald der Spieler in Andockreichweite
  kommt. Keine Gegner; der Spieler muss nur den Ort finden.
- Danach Deal am Roost wie bei 01/02 → 1 Credit. Scheitern und Aufräumen wie 01; zusätzlich wird das
  Kurierschiff entfernt (Ablauf der Frist, nächste Ziehung).
- Grafik der Ware: `Ware_ZEIT_Data.png`.

## Pool-Eintrag 04: Stelle den Piraten

- Titel: Stelle den Piraten
- Text: „Ein Pirat macht unserer Organisation das Leben schwer, bring ihn zur Strecke! Das Schiff wurde
  zuletzt in Sektor [#] gesehen."
- Effekt (gelb): „Gefährliche Mission, zur Erfüllung wird ein Kampfschiff benötigt."
  Belohnung: 1 Credit **und +50 Ansehen**. Misserfolg: -50 Ansehen.
- Bei Annahme erscheint irgendwo im Sektor (Fundort-Regeln wie 01, kein Sonnenfeld) ein Schiff der Klasse
  **K-52 „Strongarm"** (Zerstörer/Kanonenboot, Rumpfkopie des ST-70) des **Piraten-NPC** auf **Alarmstufe Rot**.
  Es existiert nur für diesen Spieler.
- Der Spieler muss es zerstören. Im entstehenden Trümmerfeld liegt im Frachtraum zusätzlich zur regulären Beute
  1× `Ware_ZEIT_Pirat` (Grafik `Ware_Zeit_Pirat.png`), die er bergen muss.
- Danach Roost-Deal wie bei 01–03 → 1 Credit und 50 Ansehen. Ware geladen, aber nicht rechtzeitig
  abgeschlossen: wird bei der nächsten Ziehung gelöscht (Auftrag gescheitert, -50 Ansehen).
- Grafik des Schiffs: `S3O7` unter `/Users/martsch/Desktop/SWU/SWU Assets/Schiffe/Schiffsgrafiken`.

## Pool-Eintrag 05: Spice-Schmuggel

- Titel: Spice-Schmuggel
- Text: „Ich habe einen kleinen Transportauftrag. Triff das Schiff bei [Koordinaten] und übernimm die Fracht."
  Die Koordinaten liegen **im Fraktionsraum des Gegners** (Imperium-Spieler → Rebellenraum, Rebell →
  Imperiumsraum).
- Effekt (gelb): „Fragwürdige Mission, zur Erfüllung wird ein Kampfschiff benötigt."
  Belohnung: **2 Credits**. Misserfolg: -50 Ansehen.
- An der Stelle erscheint ein **K-52 des Hutten-NPC** (`HUTT_CARTEL`) mit 1× `Ware_ZEIT_spice`
  (Grafik `Ware_ZEIT_spice.png`). Die Ware muss zum Hutten-Handelsposten **The Roost** gebracht werden.
- Auf der Strecke spawnen **3 bis 10 gegnerische Jäger** (Fraktions-NPC des Gegners, z. B.
  `EMPIRE_FIGHTER_TIE_LN` bzw. `REBEL_FIGHTER_X_WING`), die den Spieler jagen.
- Danach Roost-Deal wie bei 01–04 → 2 Credits. Ware geladen, aber nicht rechtzeitig abgeschlossen: wird bei
  der nächsten Ziehung gelöscht (Auftrag gescheitert, -50 Ansehen).
- **Übergabe:** automatisch bei Andockreichweite, wie beim Kurier.
- **Jäger-Auslöser:** Sobald das Spielerschiff mit der Ware **ein Feld weit** fliegt, tauchen entlang der
  Strecke Jäger auf und jagen den Spieler, gern in **Wellen**. Gesamtzahl 3 bis 10, **höchstens 10
  gleichzeitig**.
- **Sichtbarkeit:** Die K-52 existiert nur für den Spieler. Die **Jäger sind für alle sichtbar** (und
  angreifbar) und **verschwinden mit der nächsten Ziehung**. Das Aufräumen löscht sie.
- **Jäger-Herkunft:** frische Instanzen aus dem Fraktionspool des Gegners (kein vorhandenes NPC-Flottenschiff).
- **Fraktionen:** Imperium und Allianz (Rebellen) sind die beiden Spielerfraktionen; der Gegner ist jeweils
  die andere. Spieler beider Fraktionen sind abgedeckt (Annahme: es gibt keine Spieler ohne Fraktion).
- **K-52 abgeschossen:** Trümmerfeld (privat) mit der Ware, wie beim Kurier; der Auftrag läuft weiter.
- Die K-52 wird hier wiederverwendet (Schiffsklasse siehe Eintrag 04, diesmal als Hutten-Schiff).

## Pool-Eintrag 06: Gefährlicher Spice-Schmuggel

Zweistufige Variante von Eintrag 05 (gleiche Regeln für Übergabe, Jäger-Wellen, Sichtbarkeit,
Fraktionen und Aufräumen).

- Titel: Gefährlicher Spice-Schmuggel
- Text: „Ich habe einen kleinen Transportauftrag. Triff das Schiff bei [Koordinaten] und übernimm die
  Fracht." Koordinaten im Fraktionsraum des Gegners.
- Effekt (gelb): „Fragwürdige Mission, zur Erfüllung wird ein **Schweres** Kampfschiff benötigt."
  Belohnung: **3 Credits**. Misserfolg: -50 Ansehen.
- **Stufe 1:** An der Stelle erscheint eine K-52 des Hutten-NPC mit 1× `Ware_ZEIT_Rohspice`
  (`Ware_ZEIT_Rohspice.png`). Sie übergibt automatisch. Dann kommt **Teil 2** als Nachricht:
  „Hier hast du das Rohgewürz. Aber die Hutten verlangen das gute Zeug! Bring diese Lieferung zu
  [Koordinaten] – dort können sie dir helfen." (zweite Koordinate ebenfalls im Gegnerraum).
- Auf dem Weg zu den zweiten Koordinaten: 3 bis 10 gegnerische Jäger jagen den Spieler.
- **Stufe 2:** An den zweiten Koordinaten wartet eine weitere K-52 des Hutten mit 1× `Ware_ZEIT_spice`
  (`Ware_ZEIT_spice.png`). Das Rohspice wird dort abgegeben, das Spice übernommen (Annahme: Tausch).
- **Stufe 3:** Das Spice muss zum Roost. Auch auf dieser Strecke 3 bis 10 gegnerische Jäger.
- Danach Roost-Deal nach `Ware_ZEIT_spice` → 3 Credits. Nicht rechtzeitig: die Ware wird bei der nächsten
  Ziehung gelöscht (gescheitert, -50 Ansehen).
- **Entschieden:** Rohspice wird bei der zweiten K-52 gegen das Spice getauscht (Rohspice verschwindet). Die
  zweite K-52 erscheint erst nach der ersten Übergabe. Wird eine K-52 vor der Übergabe zerstört, entsteht ein
  privates Trümmerfeld mit der Ware. Die Jäger-Wellen zählen auf beiden Strecken getrennt (je 3 bis 10,
  höchstens 10 gleichzeitig). Der Roost-Deal erscheint erst nach dem Tausch, nicht schon mit dem Rohspice.
- Beide K-52 existieren nur für den Spieler, die Jäger sind für alle sichtbar und verschwinden mit der
  nächsten Ziehung.

## Pool-Eintrag 07: Sabotage im Fraktionsraum

- Titel: Sabotage im Fraktionsraum
- Text: „Der feindliche Aufklärer [Koordinate] deckt unsere Routen auf. Schalte ihn aus und nimm mit, was du in
  den Trümmern findest. Aber sei vorsichtig, die Aufklärer sind nicht allein."
- Effekt (gelb): „Gefährliche Mission, zur Erfüllung wird ein Schweres Kampfschiff benötigt." (nur Hinweis)
  Belohnung: **3 Credits und +50 Ansehen**. Misserfolg: -50 Ansehen.
- Bei Annahme erscheint an der Koordinate im Fraktionsraum des Gegners ein **Korvetten-Scout** (NPC, nur für
  den Spieler sichtbar), geschützt von **3 bis 5 Jägern**.
- Wird der Scout zerstört, bleibt ein (privates) Trümmerfeld mit 1× `Ware_ZEIT_Data` zurück.
- Scout-Klasse je Gegnerfraktion: Rebellen **Braha'tok** (`REBEL_CORVETTE_BRAHATOK`), Imperium **IGV-55 Listener**
  (`EMPIRE_CORVETTE_LISTENER`, laut Migration `20261129140000-cartographer-buildplans`). Ein Imperium-Spieler trifft also auf
  den Braha'tok, ein Rebell auf die IGV-55.
- Die 3 bis 5 **Schutzjäger sind für alle sichtbar** und verschwinden mit der nächsten Ziehung.
- Danach spawnen **2 bis 4 Verstärkungsjäger**, sobald der Spieler nach der Zerstörung **1 Feld weit**
  geflogen ist. Sie verfolgen ihn **bis zum Roost**. Die Obergrenze von 10 gleichzeitigen Jägern zählt die
  Schutzjäger mit.
- Das Trümmerfeld des Scouts enthält zusätzlich die reguläre Beute (Module-Teile).
- Der Roost-Deal erscheint nach dem Aufsammeln der Ware → 3 Credits und 50 Ansehen.

## Pool-Eintrag 08: Geleitschutz

- Titel: Geleitschutz
- Text: „Ein Frachter von uns muss durch unsichere Gebiete. Begleite ihn sicher zum Handelsposten. Schaffst du
  es, zahlen wir gut. Fliege zu deinem Handelsposten und bringe den Frachter sicher her, er wartet dort
  bereits auf dich."
- Effekt (gelb): „Gefährliche Mission, zur Erfüllung wird ein Kampfschiff benötigt." (nur Hinweis)
  Belohnung: **2 Credits und 25 Ansehen**. Misserfolg: -50 Ansehen.
- Bei Annahme erscheint am **Fraktionshandelsposten des Spielers** ein **Hutten-Frachter** (NPC, YT-1300) mit
  1× `Ware_ZEIT_Cargo` an Bord. Sobald der Spieler am **gleichen Feld** ist, **folgt der Frachter ihm zum
  Roost**.
- **Folgen:** Der Frachter fliegt dem Spieler hinterher und bemüht sich, immer auf demselben Feld zu sein.
  Wird er abgehängt (z. B. Energiespeicher leer), **bleibt er stehen bis zum Tick** (nächste Ziehung).
- Auf der Strecke greifen **Piraten-Schiffe den Frachter an, nicht den Spieler**: Sie erscheinen nach
  **2 bis 8 geflogenen Feldern**, **in Wellen**, insgesamt **maximal 6**. Schiffsklasse ist die **K-52**
  (Piraten-NPC aus Eintrag 04). Sie sind **für alle sichtbar** und verschwinden mit der nächsten Ziehung.
- Der Frachter wehrt sich gegen die Piraten und ist nur für den Spieler sichtbar. Er ist der **Freund des
  Spielers**: kein Friendly Fire (Waffen des Spielers treffen ihn nicht, auch nicht im Gefecht). Greift der
  Spieler ihn **aktiv an**, gilt der Auftrag als gescheitert.
- Wird der Frachter zerstört, ist die Mission **gescheitert** (-50 Ansehen).
- Erreicht er den Roost, wird die Ware **automatisch ins Handelskonto gebucht** und der Deal erscheint
  → 2 Credits und 25 Ansehen.
- Neu bei diesem Auftrag: Der Spieler trägt keine Ware, sondern eskortiert. Die Ware hängt am NPC-Schiff.

## Pool-Eintrag 09: Stelle die Piraten

Variante von Eintrag 04 (gleiche Regeln: K-52 des Piraten-NPC auf Alarmrot, nur für den Spieler existent,
privates Trümmerfeld mit regulärer Beute und `Ware_ZEIT_Pirat`, Roost-Deal, Aufräumen).

- Titel: Stelle die Piraten (Text wie 04, im Plural: „Piraten", mehrere Schiffe)
- Statt einem Schiff sind es **3 verschiedene Schiffe auf unterschiedlichen Feldern im selben Sektor**.
- Belohnung: **3 Credits** und 50 Ansehen (Annahme, wie 04). Misserfolg: -50 Ansehen.
- **Entschieden:** Jedes der drei Schiffe lässt bei der Zerstörung 1× `Ware_ZEIT_Pirat` fallen; der
  Roost-Deal verlangt alle drei (3× Ware) und gibt 3 Credits **und 50 Ansehen**. Alle drei Schiffe sind K-52;
  „verschieden" heißt nur andere Felder.
- **Kein Teilerfolg:** Der Deal verlangt 3×, daher gibt es mit weniger Ware keinen Abschluss. Läuft die Zeit
  ab, ist der Auftrag gescheitert (-50 Ansehen). (So verstanden aus „Teilerfolg, exakt"; bei Gegenteil melden.)

## Pool-Eintrag 10: Notsignal

- Titel: Notsignal
- Text: „Wir haben ein schwaches Notsignal in Sektor [#] aufgefangen, aber die Quelle ist nicht genau zu
  orten. Findet den Sender und bring zurück, was er bei sich hat."
- Effekt (gelb): „Einfache Mission, zur Erfüllung wird ein Frachtschiff benötigt." (nur Hinweis)
  Erfolg: **1 Credit und 20 Ansehen** (steigt mit den Etappen, siehe unten). Misserfolg: -50 Ansehen.
- Das Signal wird in **Etappen** angepeilt (jeder Sektor kann variieren, Fundort-Regeln wie 01):
  1. Bei Annahme erhält der Spieler nur den Sektor [#].
  2. Dort erscheint ein **Trümmerfeld**, das einen **Hinweis** zur nächsten Position gibt, z. B. einen
     Sektor (keine Hyperraum-Korridore, siehe Grundregel).
  3. Das letzte Trümmerfeld (bei 2 Etappen das zweite) führt zur **Fundstelle**: ein treibender **YT-1300-Frachter** („das Modul").
  4. Fracht des Frachters: **je 1× `Ware_ZEIT_Cargo` und `Ware_ZEIT_Data`**; der Deal fordert **beides**.
- **Hinweis-Mechanik:** In jedem Hinweis-Trümmerfeld liegt eine `Ware_ZEIT_Data`. Sobald sie ins Schiff
  **transferiert** wird, erscheint eine **Order-66-Nachricht des Hutten-NPC**, z. B. „Gut gemacht, scheinbar
  stammt das Signal von #" (# = nächste Position). Die Ware ist danach **verbraucht** (verschwindet).
- **Etappen:** Es sind **2 bis 4 Trümmerfelder** (zufällig), dann der Frachter. Belohnung nach Länge:
  2 Etappen → 1 Credit, 20 Ansehen; 3 Etappen → 1 Credit, 30 Ansehen; 4 Etappen → 2 Credits, 40 Ansehen.
- Alle Trümmerfelder und der Frachter sind **nur für diesen Spieler sichtbar**. Der Frachter bleibt nach dem
  Ausladen bis zur nächsten Ziehung stehen. „2 bis 4" zählt nur die Hinweis-Trümmerfelder.
- Der Roost-Deal erscheint **erst nach dem Fund** (Ware geladen) → Belohnung nach Etappenzahl.

## Header-Anzeige (Frontend)

Ist ein Hutten-Auftrag **aktiv** (angenommen, noch nicht abgeschlossen oder gescheitert), erscheint ganz oben
im **Header neben der aktuellen Forschung** (`apps/frontend/src/components/layout/header.tsx`, Link
`/research`) der **NPC-Avatar des Hutten** mit einem **Countdown** bis zur nächsten Ziehung (03:00
Europe/Berlin), also der Restzeit des Auftrags.

- Avatar: der Hutten-Avatar der NPC-Handelsnetze (`Avatar_Neutral.png`, `npcTradeNetworkImage(3)` in
  `lib/assets.ts`).
- Verhalten (Annahme): Klick öffnet den Auftragstext (Popup mit Beschreibung und gelbem Effekt) und den
  aktuellen Stand. Nach Abschluss oder Scheitern verschwindet die Anzeige. Der Avatar erscheint
  **auch beim offenen, unbeantworteten** Auftrag (entschieden), damit der Spieler sieht, dass einer wartet.
  Der Countdown läuft clientseitig und synchronisiert sich per Websocket/Status beim Laden.

## Bekannte Probleme (TODO)

- **Serverfehler im Kampf (nicht Hutten):** Zwei Angriffe kurz nacheinander auf dasselbe Ziel, das beim ersten
  Angriff zerstört wird, liefern einen 500 (`FK_spacecraft_modules_spacecraft`). Markiert als
  `TODO(server-fehler)` in `combat.service.ts` (`attack`). Derselbe Fehler tritt auch im Alarm-Kampf bei der Ankunft auf einem
  Feld auf, wenn dort ein Schiff zerstört wird (Bewegung endet mit 500, der Zustand ist trotzdem gespeichert).

## Offen (noch zu klären)

- Eintrag 03, Kurierschiff (entschieden): echtes Spacecraft, nur für den Spieler sichtbar, bleibt stehen,
  neutral, wehrt sich aber im regulären Kampf, wenn es angegriffen wird. Zerstört der Spieler es, entsteht
  ein Trümmerfeld mit der Ware (`Ware_ZEIT_Data`) – der Auftrag ist **nicht** gescheitert, die Ware kann dort
  geborgen werden. Das Trümmerfeld bleibt privat; der Aufräum-Schritt löscht es mit.
- Eintrag 04, **vorbereitet** (umgesetzt): `NpcKey.PIRATES` (Konto „Piraten", ohne Fraktion, `users.id` wird beim
  Start angelegt) und die Schiffsklasse `NEUTRAL_CORVETTE_K52` „K-52 Strongarm Kanonenboot" in
  `game-data/data/ship-building/ship-classes.yaml` (Rumpfkopie von `SALVAGE_CORVETTE_ST_70`: gleiche Werte und
  Rumpf `stuRumpId: 2301`, `isNpc: true`, `buildMode: WRECK`, also nicht baubar), Bild `assets/ships/k52-strongarm.png`
  (aus `S3O7s.png`, Zuordnung in `lib/assets.ts`), Masse in `anomaly-mass.ts`. Die Klasse hat keinen eigenen
  Standard-Bauplan: `spawnPrivateShip({ planHullKey: 'SALVAGE_CORVETTE_ST_70' })` nimmt dessen Module.
  Die Missionen 04/05/06/08/09 selbst fehlen noch.
- Eintrag 04, entschieden: Grafik `S3O7s.png` (Seitenansicht, Nahbereichssensor). `S3O7t.png` (Cursor-
  Draufsicht) wird nur gebraucht, falls das Schiff je an einen Spieler geht. Beute: das übliche Wrack-
  Ergebnis des zerstörten Schiffs (Teile der Module, wie bei jedem Wrack) plus 1× `Ware_ZEIT_Pirat`.
  Trümmerfeld bleibt privat (gilt auch für das Wrack des Kuriers). Das Wrack liegt dann nicht in
  `spacecraft_wrecks`, sondern braucht eine Besitzer-Spalte oder eigene Tabelle.
- Wird der Deal am Roost erst sichtbar, wenn die Ware geladen ist (wie in Eintrag 01 beschrieben)?
  Bei Eintrag 02 gilt dasselbe; ein früherer Deal würde den Fundort verraten.
- Sind die drei Felder verschiedene Felder im Sektor (Annahme: ja, keine zwei auf demselben Feld)?
- Sind leere Felder erkennbar erst nach dem Absuchen, oder zeigt der Sensor den Inhalt?

- Commodity `Ware_ZEIT_Cargo` ist im Code nicht definiert (Commodities liegen in der DB): Migration mit
  Neuanlage, Grafik `Ware_ZEIT_Cargo.png` (Ordner „Rohstoffe 72"). Es gibt eine ganze Familie `Ware_ZEIT_*`
  (Data, Gonk, Rohspice, spice, Pirat) für spätere Aufträge.
- Wie die Ware aus dem Trümmerfeld geborgen wird (Interaktion am Feld, Frachtraumprüfung).
- Hook-Stellen: Sichtbarkeit in Karte/LSS/Nahbereichs-Sensor pro Spieler, Deal pro Spieler am Roost,
  Zerstörungs-Hook für das Frachtschiff.
- Das Trümmerfeld sollte **keine** `spacecraft_wrecks`-Zeile sein (Wrack-Zerfall im Tick, kein Besitzer).

## Geplante Struktur (isoliert)

Eigenes Modul `modules/hutten-daily` mit eigenen Tabellen (Auftrag je Tag, Instanz je Spieler), Migration,
reiner Pool-/Fundort-Logik in `packages/shared` ohne Abhängigkeit zu Handel und Starmap. Hooks in andere
Module erst bei der Server-Integration.
