# Multi-Account-Prüfung

## Einführung

1. Die Migration `20270109090000-multi-account.ts` mit dem regulären Migrationslauf vor dem Backend ausrollen. Für lokale Entwicklung mit gesetzter `DATABASE_URL` gibt es `npm run typeorm:migrate`. Der Befehl führt alle ausstehenden Migrationen aus. Die neuen Tabellen werden ausschließlich per Migration angelegt.
2. Einen dauerhaften zufälligen Wert für `MULTI_ACCOUNT_SECRET` auf allen Backend-Instanzen identisch setzen. Ohne eigenen Schlüssel verwendet der Dienst `JWT_SECRET`, ersatzweise einen pro Prozess zufälligen Wert. Ein Schlüsselwechsel unterbricht die Zuordnung zu bisherigen Browser- und IP-Kennungen. Produktion erfordert HTTPS für das Cookie.
3. Vor Aktivierung die Spieler über Zweck, Kennungen, Zugriffe und Speicherfristen informieren. Den Umgang mit gemeinsam genutzten Geräten und die Spielregeln im Team festlegen.
4. Unter **Administration → Spieler → Multi-Accounts → Regeln** die Erfassung aktivieren. Browser und Lieferungen sind getrennt wählbar. Bei mehreren Backend-Prozessen lesen andere Instanzen die Konfiguration spätestens beim nächsten stündlichen Abgleich. Datenbankbedingungen verhindern weitere Einträge nach Deaktivierung.
5. Die ersten Wochen zur Beobachtung nutzen. Den Fall über die Spielerliste oder die Kontopaare öffnen, Allianz, Handel und Nachrichten der Spieler an die Administration berücksichtigen. Keine automatische Sanktion. Eine Blockierung in der bestehenden Spielerliste setzt auch die Löschmarke.

### IP-Abgleich

Der Server wertet IP-Adressen erst mit `MULTI_ACCOUNT_IP=true` aus. Bei einem Reverse Proxy in `MULTI_ACCOUNT_TRUSTED_PROXIES` die expliziten vertrauenswürdigen Proxy-Adressen oder CIDRs kommasepariert angeben. Diese Option setzt Express `trust proxy` für die Anwendung. Vorher prüfen, dass der externe Proxy die Weiterleitungsheader korrekt setzt und nur kontrollierte Proxys als vertrauenswürdig gelten. Ohne sichere Zuordnung den Abgleich deaktiviert lassen. Ein Abschalten löscht bereits erfasste Ereignisse nicht.

## Auswertung

Die Admin-Navigation aktualisiert sich alle fünf Minuten. **Neu bewerten** fragt sofort neu ab. Die Berechnung läuft beim Abruf außerhalb des Spielticks. Nacht- und Tagesgrenzen richten sich nach UTC. Die Übersicht enthält Kontopaare, keine Feststellung über die Identität einer Person.

| Beobachtung im gewählten Zeitraum | Punkte |
|---|---:|
| Dieselbe IP am gleichen Tag, ab drei gemeinsamen Tagen | 5 bzw. 15 |
| Gemeinsames signiertes Browser-Cookie bei Logins | 35 |
| Wechsel im selben Browser, standardmäßig fünfmal in jeweils höchstens 120 Sekunden | 20 |
| Registrierungen im selben Browser innerhalb einer Stunde | 10 |
| Einseitige direkte Lieferungen an mindestens drei Tagen | 20 |
| Empfänger hat mindestens drei solche Zulieferer | zusätzlich 20 |

Maximal 100 Punkte. Standardmäßig liegt die Warnschwelle bei 40, die kritische Schwelle bei 80. Eine einzelne Signalkategorie kann allein keine kritische Meldung erzeugen. NPCs sind ausgeschlossen. Netzwerke mit mehr als 20 verschiedenen Spielern werden für den IP-Abgleich ignoriert.

Die Lieferanalyse erfasst Schiffsladung, Schiff-Kolonie-Fracht und Schiffstorpedos nach erfolgreicher Transaktion. Schon eine direkte Rücklieferung im Zeitraum hebt die Einstufung als einseitig auf. Warenwerte, Produktion, Bauhilfe und Handelsgeschäfte werden nicht gegeneinander verrechnet. Die letzten Handelsgeschäfte dienen in der Detailansicht als Kontext. Protokollierung erfolgt asynchron und kann bei Prozessabbruch oder Datenbankausfall Lücken haben.

## Haushalte und Aufbewahrung

Unter **Einstellungen → Haushalt** kann ein Spieler eine Mitspieler-ID und eine kurze Begründung einreichen. Eine Freigabe gilt paarweise und unterdrückt nur IP-Punkte. Administratoren können sie zurücksetzen. Beide Beteiligten sehen den Haushaltsstatus, Admin-Notizen bleiben intern. Als unbedenklich oder abgeschlossen markierte Paare bleiben bis zur Wiedereröffnung außerhalb des kritischen Zählers.

Die stündliche Bereinigung entfernt Anmeldeereignisse nach 30 Tagen, direkte Lieferprotokolle nach 90 Tagen und Prüfprotokolle nach 180 Tagen. Abgeschlossene Fälle ohne bestätigten oder beantragten Haushalt werden nach 180 Tagen ohne Protokolleintrag entfernt. Andere Prüfstatus bleiben bis zur Änderung oder Kontolöschung gespeichert. Das signierte Browser-Cookie gilt 90 Tage. Das neue Modul persistiert keine Klartext-IP und keine Rohwerte des Browser-Cookies. Die bestehende Handelshistorie folgt weiter ihren eigenen Regeln.

## Automatische Aktivierung beim hybriden Produktionsdeployment

Das Produktionsskript ermittelt die IPv4-Adresse von Caddy im Netz `core_default` per Docker-Inspektion und vergleicht das Gateway mit dem Bind-Host. Es übernimmt nur die einzelne Containeradresse in die Proxy-Liste. Bei fehlender Zuordnung bleibt der IP-Abgleich aus. Bei einem Wechsel der Containeradresse muss das Backend mit aktualisierter Konfiguration neu gestartet werden. Ohne genau einen aufgelösten Weiterleitungsschritt wird bei konfiguriertem Proxy keine IP gespeichert.

Die einmalige Migration `20270110090000-enable-caddy-monitor.ts` aktiviert die Erfassung bei freigegebenem IP-Abgleich und konfiguriertem Proxy, sofern keine protokollierte manuelle Regeländerung vorliegt. Eine explizite Vorgabe `MULTI_ACCOUNT_IP=false` verhindert die automatische Aktivierung. Spätere Änderungen über die Administration bleiben erhalten. Die Konfiguration setzt eine direkte Verbindung der Spieler zu Caddy voraus.
