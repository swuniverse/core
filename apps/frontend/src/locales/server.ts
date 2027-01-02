/**
 * Texts the server sends, recognised and translated by `lib/server-text.ts`.
 * Keys are the source texts with their values as `{{0}}`, `{{1}}`, ... in order.
 * In a translation `{{0}}` is inserted unchanged (names, numbers), `{{0:t}}` is translated
 * when known, and `{{0:T}}` makes the entry apply only when the value is known.
 */

/** English by German source text. Terms follow GLOSSARY.md in this folder. */
export const serverEn: Record<string, string> = {
  // Sentences the server joins from several parts
  'Feld {{0}}': 'field {{0}}',
  'Gebäude {{0}}': 'Building {{0}}',
  'In Sektor {{0}}|{{1}} befinden sich {{2}} {{3}}': 'There are {{2}} {{3:t}} in sector {{0}}|{{1}}',
  'In Sektor {{0}}|{{1}} befindet sich {{2}} {{3}}': 'There is {{2}} {{3:t}} in sector {{0}}|{{1}}',
  'Eigene Schiffe auf {{0}}, Kampf in Sektor {{1}}\n{{2}}':
    'Own ships on {{0:t}}, battle in sector {{1}}\n{{2:t}}',
  'Fremde Schiffe auf {{0}}, Kampf in Sektor {{1}}\n{{2}}':
    'Foreign ships on {{0:t}}, battle in sector {{1}}\n{{2:t}}',
  '{{0}} auf die {{1}}': '{{0:T}} at the {{1}}',
  'Die {{0}} feuert auf das Gebäude {{1}} auf Feld {{2}}':
    'The {{0}} fires at the building {{1:t}} on field {{2}}',
  'Die {{0}} feuert mit einem {{1}} auf das Gebäude {{2}} auf Feld {{3}}':
    'The {{0}} fires a {{1:t}} at the building {{2:t}} on field {{3}}',
  'Die {{0}} feuert einen {{1}} auf das Gebäude {{2}} auf Feld {{3}}':
    'The {{0}} fires a {{1:t}} at the building {{2:t}} on field {{3}}',
  'Die {{0}} transferiert in Sektor {{1}} {{2}} Energie in die Batterie der {{3}}':
    'In sector {{1}}, the {{0}} transfers {{2}} energy to the battery of the {{3}}',
  'Die {{0}} in Sektor {{1}} befindet sich in der Korona einer Sonne.':
    'The {{0}} in sector {{1}} is in the corona of a sun.',
  '{{0}} auf {{1}}': '{{0:t}} on {{1:t}}',
  '{{0}} von der {{1}} hat nun {{2}} ({{3}}) Expertise für {{4}}':
    '{{0}} of the {{1}} now has {{2}} ({{3}}) expertise for {{4:t}}',
  '{{0}} von der {{1}} hat nun {{2}} ({{3}}) Expertise (Rang {{4}}) für {{5}}':
    '{{0}} of the {{1}} now has {{2}} ({{3}}) expertise (rank {{4:t}}) for {{5:t}}',
  'Die {{0}} hat folgende Waren zur Kolonie {{1}} transferiert: {{2}} {{3}}':
    'The {{0}} transferred the following goods to colony {{1}}: {{2}} {{3:t}}',
  'Die {{0}} hat folgende Waren von der Kolonie {{1}} transferiert: {{2}} {{3}}':
    'The {{0}} transferred the following goods from colony {{1}}: {{2}} {{3:t}}',
  'Die Kolonie {{0}} hat folgende Waren zur {{1}} verladen: {{2}} {{3}}':
    'Colony {{0}} loaded the following goods onto the {{1}}: {{2}} {{3:t}}',
  'Die Kolonie {{0}} hat folgende Waren von der {{1}} verladen: {{2}} {{3}}':
    'Colony {{0}} unloaded the following goods from the {{1}}: {{2}} {{3:t}}',
  '[b][color=yellow]Alarm-Gelb[/color][/b]': '[b][color=yellow]Yellow Alert[/color][/b]',
  '[b][color=red]Alarm Rot[/color][/b]': '[b][color=red]Red Alert[/color][/b]',
  'Das Schiff hat abgedockt': 'The ship has undocked',
  'Erhöhung der Alarmstufe wurde durchgeführt, Grün -> Gelb': 'The alert level was raised, Green -> Yellow',
  'Die Schilde konnten wegen aktiviertem Traktorstrahl nicht aktiviert werden':
    'The shields could not be activated because the tractor beam is active',
  'Nicht genügend Energie vorhanden um auf Alarm-Gelb zu wechseln':
    'Not enough energy to switch to Yellow Alert',
  '{{0}} regeneriert {{1}} Schildenergie.': '{{0}} regenerates {{1}} shield energy.',
  'unbekannten Feldtyp': 'unknown field type',
  '-- Schilde brechen zusammen!': '-- Shields collapse!',
  'gesamte Flotte': 'entire fleet',
  '{{0}} in Sektor {{1}}': '{{0:t}} in sector {{1}}',
  '{{0}}: System Tarnung deaktiviert\n{{1}}': '{{0}}: cloaking system deactivated\n{{1:t}}',
  '{{0}}: Nicht genug Besatzung': '{{0}}: Not enough crew',
  '{{0}}: Wurmloch durchflogen': '{{0}}: passed through a wormhole',
  '{{0}} ({{1}}) · Ebene {{2}}': '{{0}} ({{1}}) · Layer {{2}}',
  '{{0}} · Ebene {{1}}': '{{0}} · Layer {{1}}',
  '{{0}} · Sektor {{1}}': '{{0}} · Sector {{1}}',
  '[b][color=red]Alarm Rot:[/color][/b] {{0}}': '[b][color=red]Red Alert:[/color][/b] {{0:t}}',
  '[b][color=yellow]Alarm-Gelb:[/color][/b] {{0}}': '[b][color=yellow]Yellow Alert:[/color][/b] {{0:t}}',
  'Dein Ansehen wurde von der Spielleitung um {{0}} geändert.\nGrund: {{1}}':
    'Your prestige was changed by {{0}} by the game team.\nReason: {{1}}',
  'Schiffsklasse fehlt': 'Ship class is missing',
  'Unbekannte Schiffsklasse': 'Unknown ship class',
  'ans Imperium': 'with the Empire',
  '{{0}}: {{1}}': '{{0}}: {{1:T}}',
  '[[effect]]{{0}}': '[[effect]]{{0:T}}',
  'Effekt: {{0}}': 'Effect: {{0:T}}',
  ', dazu {{0}} Droiden als Besatzung': ', plus {{0}} droids as crew',
  'Das Wrack auf Feld {{0}} wurde repariert: {{1}} liegt im Inventar, dazu {{2}} Droiden als Besatzung.':
    'The wreck on field {{0}} was repaired: {{1:t}} is in the inventory, plus {{2}} droids as crew.',
  'Das Wrack auf Feld {{0}} wurde repariert: {{1}} liegt im Inventar.':
    'The wreck on field {{0}} was repaired: {{1:t}} is in the inventory.',
  'Unbekannte Zeiteinheit': 'Unknown time unit',
  'Der Empfänger muss eine positive Ganzzahl sein': 'The recipient must be a positive integer',
  'Die Nachricht muss Text sein': 'The message must be text',
  'Die Nachricht muss mindestens 5 Zeichen lang sein': 'The message must be at least 5 characters long',
  'Die Nachricht darf höchstens 10.000 Zeichen lang sein':
    'The message must not be longer than 10,000 characters',
  'Die Sendungs-ID ist ungültig': 'The delivery ID is invalid',
  'Der Betreff muss Text sein': 'The subject must be text',
  'Der Betreff darf nicht leer sein': 'The subject must not be empty',
  'Der Betreff darf höchstens 255 Zeichen lang sein': 'The subject must not be longer than 255 characters',
  'Unbekanntes Versandmedium': 'Unknown delivery method',
  'Enterversuch in Sektor {{0}}': 'Boarding attempt in sector {{0}}',
  'Die {{0}} entsendet ein Enterkommando auf die {{1}}': 'The {{0}} sends a boarding party to the {{1}}',
  'Hüllenstärke: {{0}} (±{{1}}% je Stufe über/unter der Schiffsgröße)': 'Hull strength: {{0}} (±{{1}}% per level above/below the ship size)',
  'Schildkapazität: {{0}} (±{{1}}% je Stufe über/unter der Schiffsgröße)': 'Shield capacity: {{0}} (±{{1}}% per level above/below the ship size)',
  'Transfer von {{0}} {{1}} zur {{2}} nicht möglich - kein freier Lagerplatz vorhanden':
    'Transfer of {{0}} {{1:t}} to the {{2}} not possible - no free storage space available',
  'Transfer von {{0}} {{1}} von der {{2}} nicht möglich - kein freier Lagerplatz auf {{3}} vorhanden':
    'Transfer of {{0}} {{1:t}} from the {{2}} not possible - no free storage space on {{3:t}} available',
  'Es wurden nur {{0}} {{1}} zur {{2}} transferiert (Lagerplatz begrenzt)':
    'Only {{0}} {{1:t}} were transferred to the {{2}} (storage space limited)',
  'Es wurden nur {{0}} {{1}} von der {{2}} transferiert (Lagerplatz begrenzt)':
    'Only {{0}} {{1:t}} were transferred from the {{2}} (storage space limited)',
  'Es wurden {{0}} {{1}} zur {{2}} transferiert': '{{0}} {{1:t}} were transferred to the {{2}}',
  'Es wurden {{0}} {{1}} von der {{2}} transferiert': '{{0}} {{1:t}} were transferred from the {{2}}',
  'von': 'from',
  'gekauft': 'bought',
  'verkauft': 'sold',
  'blockiert': 'blockaded',
  'verteidigt': 'defended',
  'storniert': 'cancelled',
  'aktiviert': 'activated',
  'deaktiviert': 'deactivated',
  'nichts': 'nothing',
  'unbekannten': 'unknown',
  'Die Spielregeln/der Datenschutzhinweis wurde(n) nicht akzeptiert':
    'The game rules/privacy notice were not accepted',

  // alert-reaction
  'Flotte(n) auf [b][color=red]Alarm Rot![/color][/b]': 'Fleet(s) on [b][color=red]Red Alert![/color][/b]',
  'Einzelschiff(e) auf [b][color=red]Alarm Rot![/color][/b]':
    'Single ship(s) on [b][color=red]Red Alert![/color][/b]',
  'Flotte(n) auf [b][color=yellow]Alarm-Gelb![/color][/b]':
    'Fleet(s) on [b][color=yellow]Yellow Alert![/color][/b]',
  'Einzelschiff(e) auf [b][color=yellow]Alarm-Gelb![/color][/b]':
    'Single ship(s) on [b][color=yellow]Yellow Alert![/color][/b]',
  'Die {{0}} von Spieler {{1}} ist in Sektor {{2}} eingeflogen und hat dabei die {{3}} von Spieler {{4}} gezogen':
    'The {{0}} of player {{1}} entered sector {{2}}, towing the {{3}} of player {{4}}',
  '{{0}} fremder Schiffe auf Feld {{1}}|{{2}}, Angriff durchgeführt':
    '{{0:t}} by foreign ships on field {{1}}|{{2}}, attack carried out',
  'Alarm': 'Alert',
  'Die {{0}} versucht die {{1}} in Sektor {{2}} mit dem Traktorstrahl zu erfassen.':
    'The {{0}} is trying to lock its tractor beam onto the {{1}} in sector {{2}}.',
  'Die {{0}} versucht die {{1}} in Sektor {{2}} zu entern.':
    'The {{0}} is trying to board the {{1}} in sector {{2}}.',
  '{{0}}\nFolgende Aktionen wurden ausgeführt:\n{{1}}':
    '{{0:t}}\nThe following actions were carried out:\n{{1:t}}',

  // alliance
  'Das Banner darf höchstens 200 KB groß sein': 'The banner must not be larger than 200 KB',
  'Das Banner muss eine PNG-Datei sein': 'The banner must be a PNG file',
  'Das Banner darf höchstens 600 × 150 Pixel groß sein':
    'The banner must not be larger than 600 × 150 pixels',
  'Die PNG-Datei ist beschädigt': 'The PNG file is damaged',
  'Die PNG-Datei enthält zusätzliche Daten hinter dem Bildende':
    'The PNG file contains additional data after the end of the image',
  'Animierte PNG-Dateien sind nicht erlaubt': 'Animated PNG files are not allowed',
  'Die Allianz existiert nicht': 'The alliance does not exist',
  'Die Allianz hat kein Banner': 'The alliance has no banner',
  'Dazu fehlt Dir die Berechtigung': 'You do not have permission to do that',
  'Bitte wähle eine PNG-Datei aus': 'Please choose a PNG file',
  'Depot der Allianz zugeordnet': 'Depot assigned to the alliance',
  'Depotzuordnung gelöst': 'Depot assignment released',
  'Du bist in keiner Allianz': 'You are not in an alliance',
  'Station wird gerade geändert; bitte erneut versuchen':
    'Station is being changed right now; please try again',
  'Station ist keine Depotstation': 'Station is not a depot station',
  'Dazu fehlt Dir das Recht, Allianzdepots einzusehen': 'You do not have the right to view alliance depots',
  'Ware {{0}}': 'Good {{0}}',
  'Depotstation ist nicht betriebsbereit': 'Depot station is not operational',
  'Station nicht gefunden': 'Station not found',
  'Zu viele diplomatische Aktionen. Bitte versuche es gleich erneut':
    'Too many diplomatic actions. Please try again in a moment',
  'Du legst zu schnell neue Themen an. Bitte warte einen Moment':
    'You are creating new topics too quickly. Please wait a moment',
  'Du schreibst zu schnell Beiträge. Bitte warte einen Moment':
    'You are writing posts too quickly. Please wait a moment',
  'Du bearbeitest zu schnell Beiträge. Bitte warte einen Moment':
    'You are editing posts too quickly. Please wait a moment',
  'Du änderst das Banner zu schnell. Bitte warte einen Moment':
    'You are changing the banner too quickly. Please wait a moment',
  'Du kannst nur Rollen mit Rechten verwalten, die Du selbst besitzt':
    'You can only manage roles with permissions that you have yourself',
  'Rolle nicht gefunden': 'Role not found',
  'Die Präsidentenrolle steht immer an erster Stelle': 'The president\'s role always comes first',
  'Ungültige Rolle': 'Invalid role',
  'Du bist bereits Mitglied einer Allianz': 'You are already a member of an alliance',
  'Du musst zuerst eine Fraktion wählen': 'You must choose a faction first',
  'Dieser Allianzname ist bereits vergeben': 'This alliance name is already taken',
  'Die Bewerbung existiert nicht': 'The application does not exist',
  'Das Vertragswerk ist nicht verfügbar': 'The treaty is not available',
  'Der Beziehungsvorschlag ist nicht verfügbar': 'The relation proposal is not available',
  'Für dieses Allianzpaar existiert bereits ein Beziehungsvorschlag':
    'There is already a relation proposal for these two alliances',
  'Für diese Beziehung existiert bereits ein Änderungsvorschlag':
    'There is already a change proposal for this relation',
  'Dies ist kein gültiger Beziehungsvorschlag': 'This is not a valid relation proposal',
  'Der Siedler ist kein Mitglied dieser Allianz': 'The settler is not a member of this alliance',
  'Dieser Siedler ist kein gültiges Ziel': 'This settler is not a valid target',
  'Ungültiger Such-Cursor': 'Invalid search cursor',
  'Der Suchbegriff ist zu lang': 'The search term is too long',
  'Der Siedler ist bereits Mitglied einer Allianz': 'The settler is already a member of an alliance',
  'Du hast Dich bei dieser Allianz bereits beworben': 'You have already applied to this alliance',
  'Die Allianz wurde gerade geändert. Bitte lade die Seite neu und versuche es erneut':
    'The alliance was just changed. Please reload the page and try again',
  'Es herrscht bereits Krieg': 'You are already at war',
  'den Krieg erklärt': 'declared war',
  'einen Beziehungsvorschlag gesendet': 'sent a relation proposal',
  'Diese Allianz ist kein gültiges Kriegsziel': 'This alliance is not a valid target for war',
  '{{0}} hat im Namen der Allianz {{1}} den Krieg erklärt':
    '{{0}} declared war on behalf of the alliance {{1}}',
  'eine Beziehungsänderung vorgeschlagen': 'proposed a change of the relation',
  'die Beziehungsänderung angenommen': 'accepted the change of the relation',
  'die Beziehungsänderung abgelehnt': 'rejected the change of the relation',
  'die Beziehungsänderung zurückgezogen': 'withdrew the change of the relation',
  'die Beziehung beendet': 'ended the relation',
  'den Beziehungsvorschlag angenommen': 'accepted the relation proposal',
  'den Beziehungsvorschlag abgelehnt': 'rejected the relation proposal',
  'den Beziehungsvorschlag zurückgezogen': 'withdrew the relation proposal',
  'Spieler nicht gefunden': 'Player not found',
  'Du kannst Dich nur bei Allianzen Deiner Fraktion bewerben':
    'You can only apply to alliances of your faction',
  'Diese Allianz nimmt derzeit keine Bewerbungen an':
    'This alliance is not accepting applications at the moment',
  'Der Siedler {{0}} hat sich für die Allianz beworben': 'The settler {{0}} applied to join the alliance',
  'Deine Bewerbung wurde akzeptiert - Du bist jetzt Mitglied der Allianz {{0}}':
    'Your application was accepted - you are now a member of the alliance {{0}}',
  'Der Siedler {{0}} wurde bei einer anderen Allianz aufgenommen':
    'The settler {{0}} was admitted to another alliance',
  'Du musst das Präsidentenamt zuerst übergeben, bevor Du die Allianz verlassen kannst':
    'You must hand over the presidency before you can leave the alliance',
  'Du kannst Dich nicht selbst rauswerfen. Nutze dafür den Austritt':
    'You cannot expel yourself. Leave the alliance instead',
  'Deine Mitgliedschaft in der Allianz {{0}} wurde beendet':
    'Your membership in the alliance {{0}} was ended',
  'Die Allianz {{0}} wurde aufgelöst': 'The alliance {{0}} was disbanded',
  'Der Siedler {{0}} ist der Allianz {{1}} beigetreten': 'The settler {{0}} joined the alliance {{1}}',
  '{{0}}. Eure Beziehung ({{1}}) wurde dadurch beendet': '{{0:t}}. This ended your relation ({{1:t}})',
  '{{0}}. Ein offener Beziehungsvorschlag ({{1}}) ist dadurch entfallen':
    '{{0:t}}. An open relation proposal ({{1:t}}) was dropped as a result',
  'Der Siedler {{0}} hat die Allianz verlassen': 'The settler {{0}} left the alliance',
  'Der {{0}} {{1}} ist ausgeschieden. {{2}} ist neuer {{3}} der Allianz {{4}}':
    'The {{0:t}} {{1}} has left. {{2}} is the new {{3:t}} of the alliance {{4}}',
  'Du kannst Deine eigenen Rollen nicht ändern': 'You cannot change your own roles',
  'Du wurdest zum {{0}} der Allianz {{1}} ernannt': 'You were appointed {{0:t}} of the alliance {{1}}',
  'Du wurdest von Deinem Posten in der Allianz {{0}} entbunden':
    'You were relieved of your post in the alliance {{0}}',
  'Du wurdest von der Rolle {{0}} in der Allianz {{1}} entbunden':
    'You were relieved of the role {{0:t}} in the alliance {{1}}',
  'Du bist bereits Präsident': 'You are already president',
  'Deine Bewerbung bei der Allianz {{0}} wurde abgelehnt':
    'Your application to the alliance {{0}} was rejected',
  'Ungültiger Chronik-Cursor': 'Invalid chronicle cursor',
  '{{0}} hat im Namen der Allianz {{1}} {{2}}': '{{0}} {{2:T}} on behalf of the alliance {{1}}',
  '{{0}} hat {{1}}': '{{0}} {{1:T}}',
  'erklärt': 'declared',
  'geändert': 'changed',
  '{{0}} und {{1}}: {{2}} {{3}}': '{{0}} and {{1}}: {{2:T}} {{3:T}}',
  'Unbesetzt': 'Vacant',
  'Der Name muss aus mindestens {{0}} Zeichen bestehen': 'The name must be at least {{0}} characters long',
  'Der Name darf höchstens {{0}} Zeichen lang sein': 'The name must not be longer than {{0}} characters',
  'Die Beschreibung darf höchstens 10.000 Zeichen lang sein':
    'The description must not be longer than 10,000 characters',
  'Diese Homepage-Adresse ist nicht gültig': 'This homepage address is not valid',
  'Der RGB-Code ist ungültig, erwartet wird z. B. #11ff67':
    'The RGB code is invalid, expected format e.g. #11ff67',
  'Der Rollentitel muss {{0}} bis {{1}} Zeichen lang sein':
    'The role title must be {{0}} to {{1}} characters long',
  'Das Forum oder der Beitrag existiert nicht': 'The forum or post does not exist',
  'Der Boardname muss aus {{0}} bis {{1}} Zeichen bestehen':
    'The board name must be {{0}} to {{1}} characters long',
  'Der Titel muss aus {{0}} bis {{1}} Zeichen bestehen': 'The title must be {{0}} to {{1}} characters long',
  'Der Beitrag muss aus {{0}} bis {{1}} Zeichen bestehen': 'The post must be {{0}} to {{1}} characters long',
  'Eine Allianz kann höchstens {{0}} Boards haben': 'An alliance can have at most {{0}} boards',
  'Die Kolonie existiert nicht': 'The colony does not exist',

  // anomaly
  'Kopfgeldjäger': 'Bounty Hunter',
  'Frühlings-Kapsel': 'Spring Capsule',
  'Saisonale Anomalien sind deaktiviert': 'Seasonal anomalies are disabled',
  'Schiff nicht gefunden': 'Ship not found',
  'Saisonale Anomalie nicht gefunden': 'Seasonal anomaly not found',
  'Die Anomalie liegt nicht auf deinem Feld': 'The anomaly is not on your field',
  'Nur Spieler können Sammelwaren erhalten': 'Only players can receive collectibles',
  'Nicht genügend Crew': 'Not enough crew',
  'Du hast heute bereits Spuren des Kopfgeldjägers ausgewertet':
    'You have already followed up on the bounty hunter\'s trail today',
  'Der Frachtraum ist voll': 'The cargo hold is full',
  '{{0}} Ansehen für die Jagd auf den Kopfgeldjäger': '{{0}} prestige for hunting the bounty hunter',
  '500 Ansehen für die letzte Frühlings-Kapsel': '500 prestige for the last spring capsule',
  ' und {{0}} Ansehen': ' and {{0}} prestige',
  ' Der Kopfgeldjäger ist entkommen.': ' The bounty hunter has escaped.',
  '{{0}} Ansehen erhalten. Der Kopfgeldjäger ist entkommen.':
    'Received {{0}} prestige. The bounty hunter has escaped.',
  'Dreckige Rebellen haben einen Kopfgeldjäger beauftragt, um einen von uns zu entführen! Hiermit gebe ich Ihnen den Auftrag: Lokalisieren Sie den Kopfgeldjäger und stellen Sie ihn!\nAls Hilfestellung haben wir Ihren Technikern erklärt, wie sie die Sensoren modifizieren können.':
    'Filthy Rebels have hired a bounty hunter to kidnap one of us! I hereby give you the order: locate the bounty hunter and confront them!\nTo help you, we have explained to your engineers how to modify the sensors.',
  'Die Schergen des Moff machen sich nicht einmal mehr selbst die Finger schmutzig! Das Imperium hat einen Kopfgeldjäger beauftragt, um einen von uns zu entführen! Hiermit gebe ich Ihnen den Auftrag: Lokalisieren Sie den Kopfgeldjäger und stellen Sie ihn!\nAls Hilfestellung haben wir Ihren Technikern erklärt, wie sie die Sensoren modifizieren können.':
    'The Moff\'s henchmen do not even get their own hands dirty anymore! The Empire has hired a bounty hunter to kidnap one of us! I hereby give you the order: locate the bounty hunter and confront them!\nTo help you, we have explained to your engineers how to modify the sensors.',
  'Haben Sie Neuigkeiten vom Kopfgeldjäger?': 'Do you have any news about the bounty hunter?',
  'Er wurde gefasst! Wir haben es denen gezeigt.': 'The bounty hunter was caught! We showed them.',
  'In Sektor {{0}} ist aufgrund des immensen Energiepotentials eine Subraumellipse entstanden!':
    'Due to the immense energy potential, a subspace ellipse has formed in sector {{0}}!',
  '- die Schilde wurden entladen': '- the shields were discharged',
  '- der Schildemitter wurde um {{0}}% beschädigt': '- the shield emitter was damaged by {{0}}%',
  'Subraumellipse in Sektor {{0}}': 'Subspace ellipse in sector {{0}}',

  // auth
  'Falls ein Konto existiert, wurde eine E-Mail verschickt': 'If an account exists, an email has been sent',
  'Kontolöschung bestätigt': 'Account deletion confirmed',
  'Admins können nicht gelöscht werden': 'Admins cannot be deleted',
  'Das Passwort wurde geändert': 'The password was changed',
  'Unbekannte Berechtigung': 'Unknown permission',
  'Die E-Mail-Adresse ist blockiert': 'The email address is blocked',
  'Dein Spieleraccount ist zur Löschung vorgesehen': 'Your player account is scheduled for deletion',
  'Dein Spieleraccount ist noch für {{0}} Ticks gesperrt. Begründung: {{1}}':
    'Your player account is locked for another {{0}} ticks. Reason: {{1}}',
  'Bitte bestätige zuerst deine E-Mail-Adresse': 'Please confirm your email address first',
  'Neutrale Händler für Deals, Auktionen, Sabacc und den Hutten-Handelsposten.':
    'Neutral traders for deals, auctions, Sabacc and the Hutt trading post.',
  'Imperiales Versorgungsamt': 'Imperial Supply Office',
  'Betreiber des imperialen Basishandelsnetzes.': 'Operator of the Imperial basic trade network.',
  'Rebellen-Nachschub': 'Rebel Supply',
  'Nachschubkommando der Rebellenallianz': 'Rebel Alliance Supply Command',
  'Betreiber des Basishandelsnetzes der Rebellenallianz.':
    'Operator of the Rebel Alliance\'s basic trade network.',
  'Besitzer der Rettungskapseln.': 'Owner of the escape pods.',
  'Piraten': 'Pirates',
  'Freibeuter und Schmuggler, Gegner in den Aufträgen des Hutten.':
    'Privateers and smugglers, opponents in the Hutt\'s missions.',
  'Aktion nicht möglich, Spieler ist nicht berechtigt': 'Action not possible, the player is not authorized',

  // awards
  'Stationsforschung abgeschlossen': 'Station research completed',
  'Interstellare Forschung abgeschlossen': 'Interstellar research completed',
  'Eine Datenbankkategorie vervollständigt': 'Completed a database category',
  'Der Spieler hat die Raumfahrt gemeistert': 'The player has mastered space travel',
  'Der Spieler hat alle Planetentypen entdeckt': 'The player has discovered all planet types',
  'Der Spieler hat alle Sternensystemtypen entdeckt': 'The player has discovered all star system types',
  'Eine Galaxieebene vollständig erkundet': 'Fully explored a galaxy layer',
  'Gewinner des Hutten-Sabacc': 'Winner of the Hutt Sabacc',
  'Herausragende Rolle im Rollenspiel': 'Outstanding role in roleplaying',
  'Verdienste um die Gemeinschaft': 'Services to the community',
  'Auszeichnung des Oberkommandos der Rebellenallianz': 'Commendation from the Rebel Alliance High Command',
  'Rüge des Oberkommandos der Rebellenallianz': 'Reprimand from the Rebel Alliance High Command',
  'Auszeichnung des Imperialen Oberkommandos': 'Commendation from Imperial High Command',
  'Rüge des Imperialen Oberkommandos': 'Reprimand from Imperial High Command',
  'Gunst des Hutten-Kartells': 'Favor of the Hutt Cartel',
  'Missgunst des Hutten-Kartells': 'Disfavor of the Hutt Cartel',
  '{{0}} Ansehen erhalten für den Erhalt des Awards "{{1}}"':
    'Received {{0}} prestige for the award "{{1:t}}"',
  'Du hast den Award {{0}} erhalten': 'You received the award {{0:t}}',
  'Danke {{0}} für deine Suche nach Bugs! Du hast diesen Monat mit Abstand die meisten gefunden!':
    'Thank you {{0}} for hunting bugs! You found by far the most this month!',
  'Effekt: 30 Tage +5 % auf die Produktion von Doonium, Kunststoff und Durastahl':
    'Effect: 30 days of +5% production of Doonium, Plastic and Durasteel',
  'Kleine Schritte': 'Small Steps',
  'Ihr habt die Ersten Schritte in der Finsternis des Alls gemacht und Anschluss {{faction}} gefunden. Das war gute Arbeit.\nAb jetzt wird es einfacher! An diesem Kreuzer könnt ihr eure Vorräte auffüllen und mit anderen Bürgern in Kontakt treten.\nWir übergeben Ihnen diesen BDX Droiden, diese kleinen Kundschafter sind beharrlich und werden Ihnen beim Aufbau der Kolonie helfen.':
    'You have taken your first steps in the darkness of space and found your place {{faction:t}}. That was good work.\nFrom now on it gets easier! At this cruiser you can restock your supplies and get in touch with other citizens.\nWe are handing over this BDX droid to you. These little scouts are persistent and will help you build up your colony.',
  'Bau- und Geoengineering-Zeiten: -5 %': 'Construction and geoengineering times: -5%',
  'Werft Inspektor': 'Shipyard Inspector',
  'Gratulation, Ihre unermüdliche Analysearbeit hat dafür gesorgt, dass unsere Mechaniker künftig auf komplette Datenbank bestände zugreifen können.\nAls Dank übergeben wir euch einen WAC-47 Reperatur Droiden, wir wissen, dass diese Baureihe leichte Mängel hat, dennoch wird er sicher hilfreich sein':
    'Congratulations, your tireless analysis has made sure that our mechanics can access complete databases from now on.\nAs a thank you, we are handing over a WAC-47 repair droid. We know that this series has minor flaws, but it will surely be helpful',
  'Bau- und Reparaturzeit von Schiffen und Stationen: -10 %':
    'Construction and repair time of ships and stations: -10%',
  'Schrottplatz Nomade': 'Scrapyard Nomad',
  'Ihr habt Schiffe gefunden, die nicht einmal mehr in Museen stehen — und das aus gutem Grund.\nDamit Ihr das nächste mal, wenn Ihr vor uns steht, nicht wieder so ölverschmiert seid, überstellen wir euch eine B2EMO Bergungsunterstützungseinheit.':
    'You have found ships that are not even displayed in museums anymore — and for good reason.\nSo that you are not covered in oil again the next time you stand before us, we are transferring a B2EMO salvage support unit to you.',
  'Demontage von Schiffen und Modulen: +20 % Erfolgschance':
    'Dismantling of ships and modules: +20% chance of success',
  'Kundschafter': 'Scout',
  'Eure Kundschafter konnten ihre Datenbanken komplettieren! Behaltet den Kundschafter-Droiden. Wir brauchen ihn nicht mehr.':
    'Your scouts were able to complete their databases! Keep the scout droid. We do not need it anymore.',
  'Schaltet die Forschung Mittlere Asteroiden-Kolonisierung frei':
    'Unlocks the research Medium Asteroid Colonization',
  'Astro-Droide': 'Astro Droid',
  'Eure Kundschafter konnten ihre Datenbanken komplettieren! Wir programmieren gerade einen R5 Droiden mit den neuesten Daten, er wird euch sicher eine Hilfe sein.':
    'Your scouts were able to complete their databases! We are just programming an R5 droid with the latest data, it will surely be a help to you.',
  'Schaltet die Forschung Leichte Asteroiden-Kolonisierung frei':
    'Unlocks the research Light Asteroid Colonization',
  'Hyperantrieb: +5 % (aufgerundet)': 'Hyperdrive: +5% (rounded up)',
  'Eure Kundschafter konnten ihre Datenbanken komplettieren! Wir programmieren gerade einen Navigations Droiden mit den neuesten Daten, er wird euch sicher eine Hilfe sein.':
    'Your scouts were able to complete their databases! We are just programming a navigation droid with the latest data, it will surely be a help to you.',
  'Schaltet die Forschung Schwere Asteroiden-Kolonisierung frei':
    'Unlocks the research Heavy Asteroid Colonization',
  'Systemreichweite: +5 % (aufgerundet)': 'System range: +5% (rounded up)',
  'Testpilot': 'Test Pilot',
  'Du bist einer dieser wagemutigen Helden die das Fundament unseres Erfolgs legen! Furchtlos ins Cockpit springen, obwohl noch nicht einmal die Lebenserhaltung in Funktion war. Unser Dank ist dir sicher — solltest du den Weg zurück finden.':
    'You are one of those daring heroes who lay the foundation of our success! Fearlessly jumping into the cockpit although not even the life support was working yet. You have our thanks — should you find your way back.',
  '30 Tage +5 % Produktion von Doonium, Kunststoff und Durastahl (stapelbar)':
    '30 days of +5% production of Doonium, Plastic and Durasteel (stackable)',
  'Protokoll Droide': 'Protocol Droid',
  'Ihre Anwesenheit ist eine Freude! Es ist Zeit, Danke zu sagen.':
    'Your presence is a pleasure! It is time to say thank you.',
  'Protokoll Chef': 'Protocol Chief',
  'Ihre Anwesenheit ist eine Ehre! Es ist Zeit, Danke zu sagen.':
    'Your presence is an honor! It is time to say thank you.',
  'Leider sind ihre Datenbanken veraltet — der Droide kann so nicht funktionieren!':
    'Unfortunately its databases are outdated — the droid cannot work like this!',
  'an die Allianz': 'with the Alliance',
  '{{0}}Effekt: {{1}}': '{{0}}Effect: {{1:t}}',

  // colonization
  'Ziel nicht gefunden': 'Target not found',
  'Ziel ist kein SWU-Planet': 'Target is not an SWU planet',
  'Ziel ist nicht kolonisierbar': 'Target cannot be colonized',
  'Unbekannter Zieltyp': 'Unknown target type',
  'Kolonieklasse ist nicht freigeschaltet oder unbewohnbar': 'Colony class is not unlocked or uninhabitable',
  'Ziel ist bereits kolonisiert': 'Target is already colonized',
  'Dieser Asteroid ist für dich erschöpft': 'This asteroid is exhausted for you',
  'Kolonielimit für {{0}} erreicht ({{1}}/{{2}})': 'Colony limit for {{0:t}} reached ({{1}}/{{2}})',
  'Forschung fehlt: {{0}}': 'Research missing: {{0:t}}',
  'Kolonieschiff nicht gefunden': 'Colony ship not found',
  'Schiffsklasse nicht gefunden': 'Ship class not found',
  'Auf diesem Planeten gibt es kein Feld, auf dem die Kolonie gegründet werden kann':
    'There is no field on this planet where the colony can be founded',
  'Schiff kann keine Kolonie gründen': 'Ship cannot found a colony',
  'Zone muss gewählt werden': 'A zone must be chosen',
  'Gewählte Zone ist nicht kolonisierbar': 'The chosen zone cannot be colonized',
  'Ungültiges Startfeld': 'Invalid starting field',
  'Ungültiges Startfeld: Die Kolonie kann nur auf einem Feld der erlaubten Feldtypen gegründet werden':
    'Invalid starting field: the colony can only be founded on a field of the allowed field types',
  'Für die Kommandozentrale muss ein freies Feld gewählt werden':
    'A free field must be chosen for the Command Center',
  'Die Kolonisierungssphäre von {{0}} wurde verbraucht.': 'The colonization sphere of {{0}} was used up.',
  'Das Kolonieschiff {{0}} wurde verbraucht.': 'The colony ship {{0}} was used up.',
  '{{0}} wurde übernommen. {{1}}': '{{0}} was taken over. {{1:t}}',
  '{{0}} wurde gegründet. {{1}}': '{{0}} was founded. {{1:t}}',
  'Schiff ist kein Kolonieschiff und trägt keine Kolonisierungssphäre':
    'Ship is not a colony ship and does not carry a colonization sphere',
  'Die Kolonisierungssphäre ist zerstört': 'The colonization sphere is destroyed',
  'Kolonieschiff hat kein Startgebäude konfiguriert': 'Colony ship has no starting building configured',
  'Kolonieschiff muss betriebsbereit sein': 'Colony ship must be operational',
  'Kolonieschiff muss im Sternsystem sein': 'Colony ship must be in the star system',
  'Kolonieschiff ist nicht im Zielsystem': 'Colony ship is not in the target system',
  'Kolonieschiff muss exakt auf dem Zielfeld stehen': 'Colony ship must be exactly on the target field',
  'Kolonisierung in der Noobzone nur für neue Accounts erlaubt':
    'Colonization in the beginner zone is only allowed for new accounts',
  'Kolonielimit in dieser Noobzone erreicht ({{0}}/{{1}})':
    'Colony limit in this beginner zone reached ({{0}}/{{1}})',
  'In dieser Zone findet die Kommandozentrale kein Feld': 'The Command Center finds no field in this zone',
  'Aus dem gesperrten Untergrund an die Oberfläche verlegt: {{0}}': 'Moved from the locked underground to the surface: {{0:t}}',
  '{{0}} wurde in eine SWU-Kolonie umgewandelt.': '{{0}} was converted into an SWU colony.',
  'Die Kolonie ist bereits eine SWU-Kolonie': 'The colony is already an SWU colony',
  'Nur Planeten- und Mondkolonien können umgewandelt werden':
    'Only planet and moon colonies can be converted',
  'Für diese Planetenklasse gibt es keine SWU-Entsprechung':
    'There is no SWU equivalent for this planet class',
  'Die Kolonie wird blockiert': 'The colony is blockaded',
  'Warte, bis Bau, Terraforming und Kuppelbau abgeschlossen sind':
    'Wait until construction, terraforming and dome construction are finished',
  'Ware #{{0}}': 'Good #{{0}}',
  'Unbekanntes Gebäude {{0}}': 'Unknown building {{0}}',
  'Phrik': 'Phrik',
  'Kyber': 'Kyber',
  'Hypermaterie': 'Hypermatter',
  'Tibanna': 'Tibanna',
  'Rohstoff {{0}}': 'Resource {{0}}',

  // colony
  'Werftauftrag pausiert': 'Shipyard job paused',
  'Werftauftrag storniert': 'Shipyard job cancelled',
  '{{0}} ({{1}}) wurde storniert. Erstattet: {{2}}.': '{{0:t}} ({{1}}) was cancelled. Refunded: {{2:t}}.',
  '{{0}} wurde {{1}}.': '{{0:t}} was {{1:t}}.',
  'Automatische Aktivierung deaktiviert': 'Automatic activation disabled',
  'Gebäude zu beschädigt': 'Building too damaged',
  'Aktivierung nicht möglich': 'Activation not possible',
  'Nicht genug freie Arbeiter': 'Not enough free workers',
  '{{0}} wurde aufgegeben. Dieser Asteroid ist verbraucht. Eine Rückkehr nicht mehr möglich.':
    '{{0}} was abandoned. This asteroid is used up. A return is no longer possible.',
  '{{0}} wurde aufgegeben. Gebäude und Storage bleiben zurück.':
    '{{0}} was abandoned. Buildings and storage are left behind.',
  'kein {{0}}': 'no {{0:t}}',
  'Rohstoff': 'Resource',
  'Nicht genug Energie': 'Not enough energy',
  'Nicht genug {{0}} verfügbar ({{1}} vorhanden)': 'Not enough {{0:t}} available ({{1}} on hand)',
  'Effekt-Ressource': 'Effect resource',
  'Aktive Untergrund-Logistik erforderlich': 'Active underground logistics required',
  'Aktive orbitale Wartung erforderlich': 'Active orbital maintenance required',
  'Aktivierung fehlgeschlagen': 'Activation failed',
  'Kein Gebäude': 'No building',
  'Gebäude #{{0}}': 'Building #{{0}}',
  'Unbekanntes Gebäude': 'Unknown building',
  'Gebäude im Bau': 'Building under construction',
  'Nicht beschädigt': 'Not damaged',
  'Nicht genug Energie: benötigt {{0}}, vorhanden {{1}}':
    'Not enough energy: {{0}} required, {{1}} available',
  'Nicht genug {{0}}: benötigt {{1}}, vorhanden {{2}}': 'Not enough {{0:t}}: {{1}} required, {{2}} available',
  'Zentralgebäude geschützt': 'Central building is protected',
  'Bereits deaktiviert': 'Already deactivated',
  'Bereits aktiv': 'Already active',
  'Gebäude nicht gefunden.': 'Building not found.',
  'Feld nicht gefunden.': 'Field not found.',
  'Gebäude stillgelegt': 'Building shut down',
  'Gebäude abgerissen': 'Building demolished',
  '{{0}} auf Feld {{1}} wird nicht mehr angeboten und wurde abgerissen. Die Baukosten wurden vollständig erstattet.':
    '{{0:t}} on field {{1}} is no longer available and was demolished. The construction costs were fully refunded.',
  '{{0}} auf Feld {{1}} wurde abgerissen.': '{{0:t}} on field {{1}} was demolished.',
  '{{0}} auf Feld {{1}} wurde repariert.': '{{0:t}} on field {{1}} was repaired.',
  '{{0}} Gebäude repariert, {{1}} übersprungen.': '{{0}} buildings repaired, {{1}} skipped.',
  'Auf diesem Feld wird nicht gebaut': 'Nothing is being built on this field',
  'Benötigt eine gebaute Werft': 'Requires a completed shipyard',
  'Benötigt eine gebaute Torpedo-, Modul- oder Fabrikationsunterstützung':
    'Requires completed torpedo, module or fabrication support',
  'Benötigt ein gebautes Schild- oder Verteidigungsgebäude':
    'Requires a completed shield or defense building',
  'Benötigt ein gebautes Landefeld, einen Raumbahnhof oder Raumhafen':
    'Requires a completed landing pad, spaceport or starport',
  '{{0}} von {{1}} Aufträgen angenommen': '{{0}} of {{1}} jobs accepted',
  'Modulen in Auftrag gegeben': 'modules ordered',
  'Torpedos hergestellt': 'torpedoes produced',
  'Es wurden keine {{0}}: {{1}}': 'No {{0:t}}: {{1:t}}',
  'Module in Auftrag gegeben': 'modules ordered',
  'Es wurden {{0}} {{1}}: {{2}}': '{{0}} {{1:t}}: {{2:t}}',
  'Es wurden {{0}} von {{1}} {{2}}: {{3}}': '{{0}} of {{1}} {{2:t}}: {{3:t}}',
  'Das Schiff ist zerstört.': 'The ship is destroyed.',
  'Das Schiff befindet sich nicht im Orbit dieser Kolonie.': 'The ship is not in orbit of this colony.',
  'Nur Flottenführer können Orbitaufträge erteilen.': 'Only fleet leaders can give orbit orders.',
  'Das Schiff ist nicht einsatzbereit.': 'The ship is not operational.',
  'Die Kolonie ist unbewohnt.': 'The colony is uninhabited.',
  'Die Flotte hat bereits einen Orbitauftrag.': 'The fleet already has an orbit order.',
  'Diese Flotte verteidigt die Kolonie bereits.': 'This fleet is already defending the colony.',
  'Diese Flotte blockiert die Kolonie bereits.': 'This fleet is already blockading the colony.',
  'Aktion nicht möglich, der Spieler befindet sich im Urlaubsmodus!':
    'Action not possible, the player is in vacation mode!',
  'Aktion nicht möglich, die Kolonie wird blockiert!': 'Action not possible, the colony is blockaded!',
  'Aktion nicht möglich, die Kolonie wird verteidigt!': 'Action not possible, the colony is being defended!',
  'Aktion nicht möglich, die Kolonie verfügt über aktive Orbitalverteidigung':
    'Action not possible, the colony has active orbital defenses',
  'Die Flotte hat keinen Orbitauftrag.': 'The fleet has no orbit order.',
  'Flug während Kolonie-Verteidigung nicht möglich': 'Flight not possible while defending a colony',
  'Flug während Kolonie-Blockierung nicht möglich': 'Flight not possible while blockading a colony',
  'Die Flotte {{0}} von Spieler {{1}} hat die {{2}} der Kolonie {{3}} aufgehoben':
    'The fleet {{0}} of player {{1}} ended the {{2:t}} of the colony {{3}}',
  'Die {{0}} wurde mit dem Traktorstrahl gezogen, daher hat die Flotte {{1}} die {{2}} der Kolonie {{3}} eingestellt':
    'The {{0}} was towed by tractor beam, so the fleet {{1}} stopped the {{2:t}} of the colony {{3}}',
  'Kolonie {{0}}': 'Colony {{0}}',
  'Crewtransfer nicht verfügbar': 'Crew transfer not available',
  'Schiff ist nicht im Kolonieorbit': 'Ship is not in colony orbit',
  'Die Kolonie {{0}} versorgt die {{1}}: {{2}}': 'The colony {{0}} supplies the {{1}}: {{2:t}}',
  'Die Flotte {{0}} hat die Blockierung der Kolonie {{1}} aufgehoben':
    'The fleet {{0}} lifted the blockade of the colony {{1}}',
  'Die Flotte {{0}} hat die Verteidigung der Kolonie {{1}} beendet':
    'The fleet {{0}} ended the defense of the colony {{1}}',
  'Die Kolonie {{0}} wird nun von der Flotte {{1}} {{2}}':
    'The colony {{0}} is now being {{2:t}} by the fleet {{1}}',
  'Modul #{{0}}': 'Module #{{0}}',
  'Untergrund-Wissen': 'Underground Knowledge',
  'Gebaeude #{{0}}': 'Building #{{0}}',
  'Schiffsklasse #{{0}}': 'Ship class #{{0}}',
  'Schiff ist nicht im eigenen Kolonieorbit': 'Ship is not in the orbit of an own colony',
  'Aktiver Raumhafen erforderlich': 'Active spaceport required',
  'Schiff kann nicht im Hangar landen': 'Ship cannot land in the hangar',
  'Flotte #{{0}}': 'Fleet #{{0}}',
  'Einzelschiff': 'Single ship',
  'Dieses Schiff hat keine Shuttle-Kapazität.': 'This ship has no shuttle capacity.',
  'Nur Reparaturjobs können reaktiviert werden.': 'Only repair jobs can be reactivated.',
  'Nur pausierte Reparaturjobs können reaktiviert werden.': 'Only paused repair jobs can be reactivated.',
  'Reparaturen sind während einer Blockade gesperrt.': 'Repairs are locked during a blockade.',
  'Aktive passende Werft erforderlich.': 'Active suitable shipyard required.',
  'Bevoelkerung': 'Population',
  'Basis-Forschung': 'Basic Research',
  'Ionenkanone': 'Ion Cannon',
  'Ausweichchance: {{0}}%': 'Evade chance: {{0}}%',
  'Hüllenstärke: {{0}}': 'Hull strength: {{0}}',
  'Schildkapazität: {{0}}': 'Shield capacity: {{0}}',
  'Sensorreichweite: {{0}}{{1}}': 'Sensor range: {{0}}{{1}}',
  'Warp/Hyperdrive: {{0}}': 'Hyperdrive: {{0}}',
  'Reaktorleistung: {{0}}': 'Reactor output: {{0}}',
  'Energieleistung: {{0}}': 'Energy output: {{0}}',
  'Energiewaffenschaden: {{0}}': 'Energy weapon damage: {{0}}',
  'Torpedoleistung: {{0}}': 'Torpedo output: {{0}}',
  'Trefferchance großer Schiffe gegen Jäger: {{0}}': 'Hit chance of large ships against fighters: {{0}}',
  'Schaden an Schilden: {{0}}': 'Damage to shields: {{0}}',
  'Schaden an der Hülle: {{0}}': 'Damage to the hull: {{0}}',
  'Energiekosten: {{0}}': 'Energy costs: {{0}}',
  'Standard-Deflektorschild': 'Standard Deflector Shield',
  'Sublicht-Ionenantrieb': 'Sublight Ion Drive',
  'Basis': 'Base',
  'Warpdrive': 'Hyperdrive',
  'Standard-Hyperantrieb': 'Standard Hyperdrive',
  'Hypermaterie-Reaktor': 'Hypermatter Reactor',
  'Waffenschaden': 'Weapon damage',
  'Leichter Turbolaser': 'Light Turbolaser',
  'Leicht': 'Light',
  'Energieverteiler': 'Energy Distributor',
  'Ersatzbatterie: +{{0}}': 'Backup battery: +{{0}}',
  'Durastahl-Panzerung': 'Durasteel Armor',
  'Durastahl': 'Durasteel',
  'Proton': 'Proton',
  'Quantum': 'Quantum',
  'Schweres Quantum': 'Heavy Quantum',
  'Plasma': 'Plasma',
  'Schweres Plasma': 'Heavy Plasma',
  'Torpedoschutz: {{0}}': 'Torpedo protection: {{0:t}}',
  '{{0}}: {{1}} ({{2}} ggü. {{3}})': '{{0:T}}: {{1}} ({{2}} vs. {{3:t}})',
  'Sandbox nicht gefunden.': 'Sandbox not found.',
  'Untergrund-Wissen erforderlich.': 'Underground Knowledge required.',
  'Ungültiger Schaltmodus.': 'Invalid switching mode.',
  'Unbekannte Sandbox-Aktion.': 'Unknown sandbox action.',
  'Der Name muss zwischen 1 und 100 Zeichen lang sein.':
    'The name must be between 1 and 100 characters long.',
  'Kolonie nicht gefunden.': 'Colony not found.',
  'Starterplanet ist nicht verfügbar': 'Starter planet is not available',
  'Himmelskörper hat keine gespeicherte Kolonieklasse': 'Celestial body has no stored colony class',
  'Kein Asteroidenfeld': 'Not an asteroid field',
  'Es wurden {{0}} entsorgt.': 'Disposed of {{0}}.',
  'Reparatur: {{0}}': 'Repair: {{0}}',
  'Die Reparatur von {{0}} wurde auf {{1}} gestartet.': 'The repair of {{0}} was started on {{1}}.',
  '{{0}} Retrofit': '{{0:t}} Refit',
  'Umrüstung: {{0}}': 'Refit: {{0}}',
  '{{0}} wurde reaktiviert.': '{{0:t}} was reactivated.',
  'Dieses Schiff wird als Rumpf auf dem Landefeld gebaut, nicht per Modulbau':
    'This ship is built as a hull on the landing pad, not from modules',
  'Ein Bauplan mit diesem Namen existiert bereits.': 'A build plan with this name already exists.',
  'Die Reparatur von {{0}} wurde abgeschlossen.': 'The repair of {{0}} was completed.',
  'Effekt #{{0}}': 'Effect #{{0}}',
  'Die Crewausbildung wurde wegen des lokalen Crewlimits abgebrochen.':
    'Crew training was cancelled because of the local crew limit.',
  'Die Crewausbildung wurde wegen des globalen Crewlimits abgebrochen.':
    'Crew training was cancelled because of the global crew limit.',
  '{{0}} Einwohner sind ausgewandert': '{{0}} inhabitants emigrated',
  'Es sind {{0}} Arbeitslose ausgewandert': '{{0}} unemployed inhabitants emigrated',
  'Es sind alle Arbeitslosen ausgewandert': 'All unemployed inhabitants emigrated',
  'Waehle deinen ersten Planeten und gruende deine Kolonie.':
    'Choose your first planet and found your colony.',
  'Nahrungsforschung': 'Food Research',
  'Forschung laeuft. Fehlt Doonium, pausiert der Fortschritt automatisch.':
    'Research is running. If Doonium is missing, progress pauses automatically.',
  'Erweitere deine Nahrungsproduktion auf Wasserfelder. Kostet Doonium pro Tick.':
    'Expand your food production to water fields. Costs Doonium per tick.',
  'Wasserenergieanlage': 'Hydropower Plant',
  'Schalte eine fruehe Energieoption fuer Wasserfelder frei.':
    'Unlock an early energy option for water fields.',
  'Grundstoffchemie': 'Basic Chemistry',
  'Schalte chemische Komponenten als naechsten Industriezweig frei.':
    'Unlock chemical components as the next branch of industry.',
  'Kostet {{0}} pro Tick.': 'Costs {{0:t}} per tick.',
  'Schaltet den naechsten Entwicklungsschritt frei.': 'Unlocks the next development step.',
  'Werfthub fertigstellen': 'Finish the Shipyard Hub',
  'Werfthub bauen': 'Build a Shipyard Hub',
  'Der Werfthub ist im Bau. Nach Fertigstellung beginnt der Schiffbaupfad.':
    'The Shipyard Hub is under construction. The shipbuilding path starts once it is finished.',
  'Baue einen Werfthub auf einem passenden Koloniefeld.': 'Build a Shipyard Hub on a suitable colony field.',
  'Erstes Schiff bauen': 'Build Your First Ship',
  'Deine Werft ist bereit. Plane jetzt dein erstes Schiff mit Kosten und Bauzeit.':
    'Your shipyard is ready. Now plan your first ship with its costs and build time.',
  'Erstes Schiff einsetzen': 'Use Your First Ship',
  'Dein erstes Schiff ist bereit. Jetzt werden Bewegung, Erkundung und Transfer relevant.':
    'Your first ship is ready. Movement, exploration and transfer now become relevant.',
  'Unerlaubter Torpedo-Typ': 'Torpedo type not allowed',
  'Kolonieschilde wurden um {{0}} Punkte geladen.': 'Colony shields were charged by {{0}} points.',
  '{{0}} ist auf der Kolonie gelandet.': '{{0}} landed on the colony.',
  'Jäger, Shuttles und Arbeitsdroiden werden in der Jägerwerft gebaut, nicht am Landefeld':
    'Fighters, shuttles and Work Droids are built in the fighter shipyard, not on the landing pad',
  '{{0}}: Es wurden daher nur {{1}} Stück gebaut': '{{0:t}}: only {{1}} were built as a result',
  '{{0}} × {{1}} gebaut': '{{0}} × {{1:t}} built',
  '{{0}} wurde aus dem Hangar gestartet.': '{{0}} was launched from the hangar.',
  'Nicht genug ausgebildete Crew: benötigt {{0}}, vorhanden {{1}}':
    'Not enough trained crew: {{0}} required, {{1}} available',

  // combat
  '[b][color=orange]Kolonie-Verteidigung[/color][/b]': '[b][color=orange]Colony Defense[/color][/b]',
  'Die {{0}} konnte nicht feuern (Nahbereichssensoren, Energie oder einsatzbereite Waffe fehlen) – es wurden keine Schüsse abgegeben':
    'The {{0}} could not fire (short-range sensors, energy or an operational weapon missing) – no shots were fired',
  'Das Schiff wird von einem Traktorstrahl gehalten': 'The ship is held by a tractor beam',
  'Traktorstrahl ist aktiviert': 'Tractor beam is activated',
  'Die Schilde wurden aktiviert': 'The shields were activated',
  'Die Nahbereichssensoren wurden aktiviert': 'The short-range sensors were activated',
  'Die Energiewaffe wurde aktiviert': 'The energy weapon was activated',
  'Der Torpedowerfer wurde aktiviert': 'The torpedo launcher was activated',
  'Schiffsbesitzer hat sich vor dem Kampf geändert': 'The ship\'s owner changed before the battle',
  'Schiff hat den Kampfsektor verlassen': 'Ship has left the battle sector',
  'Ionensturm am Ort': 'Ion storm at the location',
  'Subraumellipse am Ort': 'Subspace ellipse at the location',
  'Aktionen der {{0}}': 'Actions of the {{0:t}}',
  'Die {{0}} feuert mit einem {{1}} auf die {{2}}': 'The {{0}} fires at the {{2}} with a {{1:t}}',
  'Die {{0}} feuert einen {{1}} auf die {{2}}': 'The {{0}} fires a {{1:t}} at the {{2}}',
  'Die {{0}} wurde verfehlt': 'The {{0}} was missed',
  'Kampfvorbereitung': 'Battle preparation',
  '- Hüllenschaden: {{0}} - Status: {{1}}': '- Hull damage: {{0}} - Status: {{1}}',
  '- Folgendes System wurde beschädigt: Unbekannt': '- The following system was damaged: Unknown',
  '- Folgendes System wurde deaktiviert: {{0}}': '- The following system was deactivated: {{0:t}}',
  '- Kritischer Hüllen-Treffer': '- Critical hull hit',
  'Panzerung absorbiert {{0}} Schaden.': 'Armor absorbs {{0}} damage.',
  '-- Das Schiff wurde zerstört!': '-- The ship was destroyed!',
  '-- Das Schiff wurde zerstört': '-- The ship was destroyed',
  '- Hüllenschaden': '- Hull damage',
  '- Der Schaden zerstört': '- The damage destroys',
  'Beeinträchtigung der Zielerfassung durch {{0}}': 'Targeting impaired by {{0:t}}',
  'Beeinträchtigung der Ausweichmanöver durch {{0}}': 'Evasive maneuvers impaired by {{0:t}}',
  'Verstärkung der Energiewaffen durch {{0}}': 'Energy weapons amplified by {{0:t}}',
  'Abschwächung der Energiewaffen durch {{0}}': 'Energy weapons weakened by {{0:t}}',
  'Angreifendes Schiff nicht gefunden': 'Attacking ship not found',
  'einem Angriff': 'an attack',
  'Ein Schiff im Hangar kann nicht angreifen': 'A ship in a hangar cannot attack',
  'Das Schiff ist kampfunfähig': 'The ship is disabled',
  'Eigene Schiffe können nicht angegriffen werden': 'You cannot attack your own ships',
  'Das Schiff muss untätig sein, um einen Kampf zu beginnen': 'The ship must be idle to start a battle',
  'Das Ziel ist bereits zerstört': 'The target is already destroyed',
  'Das Ziel muss sich auf demselben Feld befinden': 'The target must be on the same field',
  'Das Ziel ist nicht erreichbar': 'The target cannot be reached',
  'Kampf in Sektor {{0}}\n\n': 'Battle in sector {{0}}\n\n',
  'Verlassene Kolonien können nicht angegriffen werden': 'Abandoned colonies cannot be attacked',
  'Die eigene Kolonie kann nicht angegriffen werden': 'You cannot attack your own colony',
  'Die Kolonie muss sich im selben Orbit befinden': 'The colony must be in the same orbit',
  'Koloniewerte fehlen': 'Colony values missing',
  'Gewähltes Feld nicht gefunden': 'Chosen field not found',
  'Auf dem gewählten Feld steht kein fertiges Gebäude': 'There is no completed building on the chosen field',
  'Untergrundfelder können nicht angegriffen werden': 'Underground fields cannot be attacked',
  'Die Orbitale Ionenkanonen-Batterie feuert': 'The Orbital Ion Cannon Battery fires',
  'Das Orbitale Torpedogeschütz feuert einen {{0}}': 'The Orbital Torpedo Launcher fires a {{0:t}}',
  '- Gebäudeschaden: {{0}}': '- Building damage: {{0}}',
  '-- Das Gebäude wurde zerstört!': '-- The building was destroyed!',
  'Das Gebäude {{0}} auf Kolonie {{1}} wurde von der {{2}} zerstört':
    'The building {{0:t}} on colony {{1}} was destroyed by the {{2}}',
  '- Gebäudeschaden: {{0}} - Status: {{1}}': '- Building damage: {{0}} - Status: {{1}}',
  'Kampf in Sektor {{0}}, Kolonie {{1}}\n{{2}}': 'Battle in sector {{0}}, colony {{1}}\n{{2:t}}',
  'Die Kolonie wurde von der {{0}} angegriffen.': 'The colony was attacked by the {{0}}.',
  'feuert mit einem {{0}}': 'fires a {{0:t}}',
  'feuert einen {{0}}': 'fires a {{0:t}}',

  // contacts
  'Du kannst Dich nicht selbst auf die Kontaktliste setzen': 'You cannot add yourself to the contact list',
  'Dieser Spieler existiert nicht': 'This player does not exist',
  'Dieser Spieler befindet sich bereits auf Deiner Kontaktliste':
    'This player is already on your contact list',
  'Der Kommentar darf höchstens 255 Zeichen lang sein': 'The comment must not be longer than 255 characters',
  'Ungültige Kontaktfreigaben': 'Invalid contact permissions',
  'Kontakt nicht gefunden': 'Contact not found',
  'Ungültiger Kontaktmodus': 'Invalid contact mode',
  'Der Siedler betrachtet Dich von nun an als {{0}}': 'The settler now regards you as {{0:t}}',
  'Du kannst Dich nicht selbst ignorieren': 'You cannot ignore yourself',
  'Dieser Spieler befindet sich bereits auf Deiner Ignorierliste':
    'This player is already on your ignore list',

  // crew-species
  'Männer': 'men',
  'Frauen': 'women',
  'Der Name muss mit einem Großbuchstaben beginnen und darf nur Buchstaben, einzelne Leerzeichen sowie einzelne Apostrophe oder Backticks enthalten':
    'The name must start with a capital letter and may only contain letters, single spaces and single apostrophes or backticks',
  'Das Männerverhältnis muss eine Zahl zwischen 0 und 100 sein':
    'The male share must be a number between 0 and 100',
  'Die Zufallsrate muss eine Zahl zwischen 1 und 100 sein':
    'The random rate must be a number between 1 and 100',
  'Für {{0}} Grafik {{1}} wurde keine Datei hochgeladen':
    'No file was uploaded for image {{1}} of the {{0:t}}',
  'Grafik {{0}} für {{1}} muss eine PNG-Datei mit 51x52 Pixeln und höchstens 10 KB sein':
    'Image {{0}} for {{1:t}} must be a PNG file with 51x52 pixels and at most 10 KB',
  'Ohne Fraktion können keine Crew-Spezies eingereicht werden':
    'You cannot submit a crew species without a faction',
  'Du kannst maximal drei eigene Crew-Spezies erstellen':
    'You can create at most three crew species of your own',
  'Nur eigene abgelehnte Crew-Spezies können erneut eingereicht werden':
    'Only your own rejected crew species can be submitted again',
  'Diese Crew-Spezies kann nicht geändert werden': 'This crew species cannot be changed',
  'Grafik nicht gefunden': 'Image not found',
  'Die Crew-Spezies kann nicht moderiert werden': 'The crew species cannot be moderated',
  'Der Ablehnungsgrund darf höchstens 2000 Zeichen enthalten':
    'The reason for rejection must not be longer than 2000 characters',
  'Deine Crew-Spezies {{0}} wurde akzeptiert': 'Your crew species {{0}} was accepted',
  'Deine Crew-Spezies {{0}} wurde abgelehnt': 'Your crew species {{0}} was rejected',
  '\n\nBegründung: {{0}}': '\n\nReason: {{0}}',
  '\n\nDu kannst sie unter Einstellungen > Crew-Spezies überarbeiten und erneut einreichen':
    '\n\nYou can revise it under Settings > Crew Species and submit it again',
  'Die Crew-Spezies kann nicht geändert werden': 'The crew species cannot be changed',
  'Diese Crew-Spezies kann nur vor der Entscheidung geändert werden':
    'This crew species can only be changed before the decision',
  'Es muss mindestens eine spielbare Fraktion gewählt werden': 'At least one playable faction must be chosen',
  'Die Crew-Spezies {{0}} wurde von Spieler {{1}} überarbeitet und erneut zur Freigabe eingereicht':
    'The crew species {{0}} was revised by player {{1}} and submitted for approval again',
  'Die Crew-Spezies {{0}} wurde von Spieler {{1}} zur Freigabe eingereicht':
    'The crew species {{0}} was submitted for approval by player {{1}}',

  // dashboard
  'Forschung #{{0}}': 'Research #{{0}}',
  'Niedrige Hüllenintegrität': 'Low hull integrity',

  // database
  'Ware nicht gefunden': 'Good not found',
  'männlich': 'male',
  'Der Crewmanname darf nicht leer sein': 'The crewman\'s name must not be empty',
  'Der Crewmanname enthält Steuerzeichen': 'The crewman\'s name contains control characters',
  'Der Crewmanname ist zu lang': 'The crewman\'s name is too long',
  'Crewmitglied nicht gefunden': 'Crew member not found',
  'Verborgenes Schiff': 'Hidden ship',
  'Es können höchstens {{0}} Crewmitglieder auf einmal entlassen werden':
    'At most {{0}} crew members can be dismissed at once',
  'Neuer Datenbankeintrag: {{0}} (+{{1}} Ansehen)': 'New database entry: {{0:t}} (+{{1}} prestige)',
  'Region nicht katalogisiert': 'Region not cataloged',
  'Planetentyp nicht katalogisiert': 'Planet type not cataloged',
  'Systemtyp nicht katalogisiert': 'System type not cataloged',
  'Rangliste nicht gefunden': 'Ranking not found',
  'Diese Liste ist immer aktuell.': 'This list is always up to date.',
  'In dieser Liste werden die 10 Spieler mit den meisten Entdeckungen im Spiel aufgeführt.':
    'This list shows the 10 players with the most discoveries in the game.',
  'Zu Entdeckungen zählen Sternensysteme, Schiffsklassen, Planetentypen, Handelsposten und RPG-Schiffe, die unter anderem durch das Scannen bestimmter Objekte erlangt und danach in der Datenbank eingesehen werden können.':
    'Discoveries include star systems, ship classes, planet types, trading posts and RPG ships, which are gained, among other things, by scanning certain objects and can then be viewed in the database.',
  'In dieser Liste werden die 10 Spieler mit den meisten abgeschlossenen Forschungen im Spiel aufgeführt.':
    'This list shows the 10 players with the most completed research in the game.',
  'In dieser Liste werden die 10 Spieler mit der meisten Crew auf Schiffen und Stationen aufgeführt.':
    'This list shows the 10 players with the most crew on ships and stations.',
  'In dieser Liste werden die 10 Spieler mit den meisten Flugbewegungen in den letzten 48 Stunden aufgeführt.':
    'This list shows the 10 players with the most flight movements in the last 48 hours.',
  'Die erste Zahl steht für die insgesamt geflogenen Felder, die zweite für die Anzahl der beteiligten Schiffe.':
    'The first number is the total of fields flown, the second is the number of ships involved.',
  'Da es sich dabei um sensible Informationen handelt, werden keine Spielernamen angezeigt.':
    'Since this is sensitive information, no player names are shown.',
  'In dieser Liste werden die 10 Spieler mit der besten RPG-Bewertung im Spiel aufgeführt.':
    'This list shows the 10 players with the best RPG rating in the game.',
  'In dieser Liste werden die 10 Spieler mit dem höchsten Besitz an Aurodium – der zentralen Handelswährung im Spiel – aufgeführt.':
    'This list shows the 10 players with the largest holdings of Aurodium – the central trade currency in the game.',
  'In dieser Liste werden die 10 Handelsposten mit den meisten Transaktionen in den letzten 7 Tagen aufgeführt.':
    'This list shows the 10 trading posts with the most transactions in the last 7 days.',
  'In dieser Liste werden die 10 Spieler mit den imposantesten Kolonien im Spiel aufgeführt.':
    'This list shows the 10 players with the most impressive colonies in the game.',
  'Gezählt werden alle fertigen Gebäude auf sämtlichen Kolonien. Der Punktestand kann sich jeden Tick ändern.':
    'All completed buildings on all colonies are counted. The score can change every tick.',
  'In dieser Liste werden die 10 Spieler mit der ergiebigsten Produktion im Spiel aufgeführt.':
    'This list shows the 10 players with the most productive colonies in the game.',
  'Gezählt werden alle aktiven Produktionsanlagen auf sämtlichen Kolonien. Der Punktestand kann sich jeden Tick ändern.':
    'All active production facilities on all colonies are counted. The score can change every tick.',
  'In dieser Liste werden die 10 Spieler mit den meisten zufriedenen Arbeitern im Spiel aufgeführt.':
    'This list shows the 10 players with the most satisfied workers in the game.',
  'Als zufrieden gelten alle Arbeiter, die durch die accountweite Grundversorgung abgedeckt sind.':
    'All workers covered by the account-wide Basic Supplies count as satisfied.',
  'Alle Commander, Fraktionen und Kolonie-Fortschritt.': 'All commanders, factions and colony progress.',
  'Top Forscher, Ansehen und Kolonieaufbau.': 'Top researchers, prestige and colony development.',
  'Typ {{0}}': 'Type {{0}}',
  'System nicht gefunden': 'System not found',
  'Schiffsrumpf nicht katalogisiert': 'Ship hull not cataloged',
  'Stationsrumpf nicht katalogisiert': 'Station hull not cataloged',
  'Geflogene Felder': 'Fields flown',
  'Transaktionen (7 Tage)': 'Transactions (7 days)',
  'Entdeckungen': 'Discoveries',
  'Abgeschlossene Forschungen': 'Completed research',
  'Positive Bewertungen': 'Positive ratings',
  'Fertige Gebäude': 'Completed buildings',
  'Zufriedene Arbeiter': 'Satisfied workers',
  'Aktive Produktionsanlagen': 'Active production facilities',
  'System {{0}} · {{1}}:{{2}}': 'System {{0}} · {{1}}:{{2}}',

  // faction
  'Droiden': 'Droids',
  'Oldtimer': 'Vintage Hulls',
  'Unbekannte Fraktion.': 'Unknown faction.',
  'Diese Fraktion ist derzeit nicht wählbar.': 'This faction cannot be chosen at the moment.',
  'Bei dieser Fraktion sind alle vorgesehenen Spielerplätze belegt.':
    'All player slots of this faction are taken.',

  // game-data
  'Schwerer Turbolaser': 'Heavy Turbolaser',
  'Protonentorpedo-Werfer': 'Proton Torpedo Launcher',
  'Imperiale Torpedorampe': 'Imperial Torpedo Launcher',
  'Unbekannte Fraktion': 'Unknown faction',

  // game-status
  'Der Tick läuft gerade. Bitte versuche es gleich noch einmal.':
    'The tick is running right now. Please try again in a moment.',
  'Eine Wartung des Spiels ist angekündigt.': 'Maintenance of the game has been announced.',
  'Das Spiel befindet sich derzeit in Wartung.': 'The game is currently under maintenance.',

  // holonet
  'Der Text muss mindestens 50 Zeichen lang sein.': 'The text must be at least 50 characters long.',
  'Der Text darf höchstens 20000 Zeichen lang sein.': 'The text must not be longer than 20000 characters.',
  'Ungültige HoloNet-Kategorie.': 'Invalid HoloNet category.',
  'Beitrag nicht gefunden.': 'Post not found.',
  'Der Beitrag gehört bereits zu einem Plot.': 'The post already belongs to a plot.',
  'Nur der Autor kann eigene Beiträge direkt zuordnen.':
    'Only the author can assign their own posts directly.',
  'Nur ROLEPLAY-Beiträge können einem Plot zugeordnet werden.':
    'Only ROLEPLAY posts can be assigned to a plot.',
  'Der Autor dieses Beitrags existiert nicht mehr.': 'The author of this post no longer exists.',
  'Spieler #{{0}} möchte deinen Beitrag "{{1}}" dem Plot "{{2}}" zuordnen.':
    'Player #{{0}} wants to assign your post "{{1}}" to the plot "{{2}}".',
  'Dein Antrag für den Beitrag "{{0}}" wurde angenommen.': 'Your request for the post "{{0}}" was accepted.',
  'Antrag nicht gefunden.': 'Request not found.',
  'Nur der Autor kann über diesen Antrag entscheiden.': 'Only the author can decide on this request.',
  'Über diesen Antrag wurde bereits entschieden.': 'This request has already been decided.',
  'Der Beitrag kann diesem Plot nicht zugeordnet werden.': 'The post cannot be assigned to this plot.',
  'Ungültiger RPG-Plot.': 'Invalid RPG plot.',
  'Dieser Beitrag kann nur 10 Minuten lang bearbeitet werden.':
    'This post can only be edited for 10 minutes.',
  'Der Text muss mindestens 10 Zeichen lang sein.': 'The text must be at least 10 characters long.',
  'Dieser Beitrag kann nur 10 Minuten lang gelöscht werden.': 'This post can only be deleted for 10 minutes.',
  'Die Begründung darf höchstens 500 Zeichen lang sein.':
    'The reason must not be longer than 500 characters.',
  'Der HoloNet-Beitrag mit der ID {{0}} wurde vom Admin {{1}} gelöscht.{{2}}':
    'The HoloNet post with ID {{0}} was deleted by admin {{1}}.{{2:t}}',
  ' Begründung: {{0}}': ' Reason: {{0}}',
  'Der Kommentar muss 3 bis 250 Zeichen lang sein.': 'The comment must be 3 to 250 characters long.',
  '{{0}} hat deinen HoloNet-Beitrag "{{1}}" kommentiert: {{2}}':
    '{{0}} commented on your HoloNet post "{{1}}": {{2}}',
  '{{0}} hat den HoloNet-Beitrag "{{1}}" ebenfalls kommentiert: {{2}}':
    '{{0}} also commented on the HoloNet post "{{1}}": {{2}}',
  '{{0}} Ansehen erhalten für eine positive Holonet-Bewertung':
    'Received {{0}} prestige for a positive HoloNet rating',
  'Es sind höchstens 10 gültige Charakter-IDs erlaubt.': 'At most 10 valid character IDs are allowed.',
  'Charakter {{0}} nicht gefunden.': 'Character {{0}} not found.',
  'Dein Charakter {{0}} wurde im HoloNet-Beitrag {{1}} erwähnt':
    'Your character {{0}} was mentioned in the HoloNet post {{1}}',
  'RPG-Plot nicht gefunden.': 'RPG plot not found.',
  'Der RPG-Plot ist bereits beendet.': 'The RPG plot has already ended.',
  'Nur Schreiber dürfen Beiträge zu diesem Plot verfassen.': 'Only writers may write posts for this plot.',
  'Der Spieler {{0}} hat einen neuen Beitrag zum Plot "{{1}}" hinzugefügt.':
    'The player {{0}} added a new post to the plot "{{1}}".',
  'Der Titel muss 6 bis 80 Zeichen lang sein.': 'The title must be 6 to 80 characters long.',

  // hutten-daily
  'Kurierschiff': 'Courier Ship',
  'Dem Auftrag fehlt ein Sektor': 'The mission has no sector',
  'Die Ebene des Auftrags existiert nicht mehr': 'The layer of the mission no longer exists',
  'Im Sektor ist kein Platz für das Kurierschiff': 'There is no room for the courier ship in the sector',
  'Schmugglerschiff': 'Smuggler Ship',
  'Es gibt keinen zweiten Sektor im Gegnerraum': 'There is no second sector in enemy space',
  'Hier hast du das Rohgewürz. Aber die Hutten verlangen das gute Zeug! Bring diese Lieferung zu Sektor {{0}} - dort können sie dir helfen.':
    'Here is the raw spice. But the Hutts demand the good stuff! Take this delivery to sector {{0}} - they can help you there.',
  'Hier hast du dein Spice. Jetzt komm zur Basis. Beeil dich!':
    'Here is your spice. Now come to the base. Hurry!',
  'Treibender Frachter': 'Drifting Freighter',
  'Gut gemacht, scheinbar stammt das Signal von Sektor {{0}}.':
    'Well done, the signal apparently comes from sector {{0}}.',
  'Im Sektor ist kein Platz für das Trümmerfeld': 'There is no room for the debris field in the sector',
  'Es gibt nicht genug freie Sektoren für das Notsignal':
    'There are not enough free sectors for the distress signal',
  'Keine Schiffsklasse für das Trümmerfeld': 'No ship class for the debris field',
  'Hutten-Frachter': 'Hutt Freighter',
  'Handelsposten für den Geleitschutz nicht gefunden': 'Trading post for the escort not found',
  'Im Sektor ist kein Platz für die Piratenschiffe': 'There is no room for the pirate ships in the sector',
  'Im Sektor ist kein Platz für den Aufklärer': 'There is no room for the scout ship in the sector',
  'Aufklärer': 'Scout Ship',
  'Schutzjäger': 'Escort Fighter',
  'Verstärkungsjäger': 'Reinforcement Fighter',
  'Im Sektor ist kein Platz für die Trümmerfelder': 'There is no room for the debris fields in the sector',
  'Jäger der Gegenseite': 'Enemy Fighter',
  '{{0}} Credits': '{{0}} Credits',
  '{{0}} und {{1}} Ansehen': '{{0:t}} and {{1}} prestige',
  '{{0}} Mission, zur Erfüllung wird ein {{1}} benötigt.': '{{0:t}} mission, requires a {{1:t}}.',
  'Bei Scheitern: {{0}} Ansehen': 'On failure: {{0}} prestige',
  'Bei Erfolg: ab {{0}}': 'On success: from {{0:t}}',
  'Bei Erfolg: {{0}}': 'On success: {{0:t}}',
  'Bergungsauftrag': 'Salvage Mission',
  'Ein Schiff unserer Organisation ist bei einem Raumgefecht zerstört worden, es hat wertvolle Ladung an Board. Finde es und bring mir die Ladung — eine Belohnung wartet auf dich.\nDas Schiff wurde zuletzt in Sektor {{sector}} gesehen.':
    'A ship of our organization was destroyed in a space battle. It has valuable cargo on board. Find it and bring me the cargo — a reward awaits you.\nThe ship was last seen in sector {{sector}}.',
  'Einfache': 'Easy',
  'Frachtschiff': 'freighter',
  'Der verlorene Droid': 'The Lost Droid',
  'Ein Schiff unserer Organisation ist bei einem Raumgefecht zerstört worden, es hat einen Droiden mit wertvollen Informationen an Board. Finde es und bring mir die Ladung — eine Belohnung wartet auf dich.\nDas Schiff wurde zuletzt in Sektor {{sector}} gesehen.':
    'A ship of our organization was destroyed in a space battle. It has a droid with valuable information on board. Find it and bring me the cargo — a reward awaits you.\nThe ship was last seen in sector {{sector}}.',
  'Der Datenkurier': 'The Data Courier',
  'Einer unserer Kontaktleute sitzt auf einem Datenspeicher, der nicht in falsche Hände geraten darf. Hol ihn ab und bring ihn zu mir. Du wirst dafür bezahlt.\nDer Kontakt wartet in Sektor {{sector}}.':
    'One of our contacts is sitting on a data storage device that must not fall into the wrong hands. Pick it up and bring it to me. You will be paid for it.\nThe contact is waiting in sector {{sector}}.',
  'Stelle den Piraten': 'Hunt the Pirate',
  'Ein Pirat macht unserer Organisation das Leben schwer, bring ihn zur Strecke!\nDas Schiff wurde zuletzt in Sektor {{sector}} gesehen.':
    'A pirate is making life difficult for our organization, hunt them down!\nThe ship was last seen in sector {{sector}}.',
  'Schwere': 'Hard',
  'Kampfschiff': 'combat ship',
  'Spice-Schmuggel': 'Spice Smuggling',
  'Ich habe einen kleinen Transportauftrag. Triff das Schiff in Sektor {{sector}} und übernimm die Fracht.':
    'I have a small transport job. Meet the ship in sector {{sector}} and take over the cargo.',
  'Fragwürdige': 'Shady',
  'Gefährlicher Spice-Schmuggel': 'Dangerous Spice Smuggling',
  'Schweres Kampfschiff': 'heavy combat ship',
  'Sabotage im Fraktionsraum': 'Sabotage in Faction Space',
  'Der feindliche Aufklärer in Sektor {{sector}} deckt unsere Routen auf. Schalte ihn aus und nimm mit, was du in den Trümmern findest. Aber sei vorsichtig, die Aufklärer sind nicht allein.':
    'The enemy scout ship in sector {{sector}} is exposing our routes. Take it out and grab whatever you find in the wreckage. But be careful, the scouts are not alone.',
  'Gefährliche': 'Dangerous',
  'Geleitschutz': 'Escort',
  'Ein Frachter von uns muss durch unsichere Gebiete. Begleite ihn sicher zum Handelsposten. Schaffst du es, zahlen wir gut.\nFliege zu deinem Handelsposten und bringe den Frachter sicher her, er wartet dort bereits auf dich.':
    'A freighter of ours has to pass through unsafe territory. Escort it safely to the trading post. If you make it, we pay well.\nFly to your trading post and bring the freighter here safely, it is already waiting for you there.',
  'Stelle die Piraten': 'Hunt the Pirates',
  'Piraten machen unserer Organisation das Leben schwer, bring sie zur Strecke!\nDie Schiffe wurden zuletzt in Sektor {{sector}} gesehen.':
    'Pirates are making life difficult for our organization, hunt them down!\nThe ships were last seen in sector {{sector}}.',
  'Sehr schwere': 'Very hard',
  'Notsignal': 'Distress Signal',
  'Wir haben ein schwaches Notsignal in Sektor {{sector}} aufgefangen, aber die Quelle ist nicht genau zu orten. Findet den Sender und bring zurück, was er bei sich hat.':
    'We picked up a weak distress signal in sector {{sector}}, but the source cannot be located precisely. Find the transmitter and bring back whatever it carries.',
  'Für deinen unermüdlichen Einsatz, lade ich dich zu einer Runde Sabacc auf meine Kosten ein.':
    'For your tireless efforts, I invite you to a round of Sabacc at my expense.',
  'Der Auftrag wurde bereits beantwortet': 'The mission has already been answered',
  'Auftrag des Hutten erfüllt: {{0}}': 'Hutt mission fulfilled: {{0:t}}',
  'Hutten Auftrag {{0}} erfolgreich abgeschlossen': 'Hutt mission {{0:t}} completed successfully',
  'Auftrag des Hutten gescheitert: {{0}}': 'Hutt mission failed: {{0:t}}',
  'Hutten Auftrag {{0}} gescheitert ({{1}} Ansehen)': 'Hutt mission {{0:t}} failed ({{1}} prestige)',
  'Unbekannter Auftrag': 'Unknown mission',
  'Heute gibt es keinen Auftrag': 'There is no mission today',

  // messaging
  ' auf Feld {{0}}': ' on field {{0}}',
  '{{0}}{{1}} wurde deaktiviert ({{2}}).': '{{0:t}}{{1:t}} was deactivated ({{2:t}}).',
  'Das Lager der Kolonie ist voll.': 'The colony\'s storage is full.',
  '{{0}}{{1}} wurde fertiggestellt und aktiviert.': '{{0:t}}{{1:t}} was completed and activated.',
  '{{0}}{{1}} wurde fertiggestellt, aber nicht aktiviert ({{2}}).':
    '{{0:t}}{{1:t}} was completed but not activated ({{2:t}}).',
  'Grund unbekannt': 'reason unknown',
  ' Es wurden {{0}} Orbitalgebäude reaktiviert.': ' {{0}} orbital buildings were reactivated.',
  'Geoengineering auf Feld {{0}} abgeschlossen: {{1}} wurde in {{2}} umgewandelt.':
    'Geoengineering on field {{0}} completed: {{1:t}} was converted to {{2:t}}.',
  'Geoengineering auf Feld {{0}} abgeschlossen: {{1}} ({{2}}).':
    'Geoengineering on field {{0}} completed: {{1:t}} ({{2:t}}).',
  'Geoengineering auf Feld {{0}} wurde abgeschlossen.': 'Geoengineering on field {{0}} was completed.',
  'Das Wrack auf Feld {{0}} wurde repariert{{1}}{{2}}.':
    'The wreck on field {{0}} was repaired{{1:t}}{{2:t}}.',
  ': {{0}} liegt im Inventar': ': {{0:t}} is in the inventory',
  'Die Kuppel auf Feld {{0}} wurde fertiggestellt.': 'The dome on field {{0}} was completed.',
  '{{0}} Crew hat die Kolonie wegen Limitüberschreitung verlassen.':
    '{{0}} crew left the colony because the limit was exceeded.',
  'Unbekannte Zielgruppe': 'Unknown target group',
  'Du kannst Dir keine Nachricht schicken': 'You cannot send yourself a message',
  'Dieser Siedler existiert nicht': 'This settler does not exist',
  'Der Siedler ignoriert Dich': 'The settler is ignoring you',
  'Ordner nicht gefunden': 'Folder not found',
  'Ordnername muss 1–40 Zeichen enthalten': 'Folder name must be 1–40 characters long',
  'Ungültige Sortierrichtung': 'Invalid sort direction',
  'Ungültige Nachrichtenauswahl': 'Invalid message selection',
  'Nur eigene persönliche Nachrichten sind verschiebbar': 'Only your own personal messages can be moved',

  // news
  'News nicht gefunden': 'News item not found',

  // onboarding
  'Nahrung erforschen': 'Research food production',
  'Imperiales Oberkommando': 'Imperial High Command',
  'Oberkommando der Rebellenallianz': 'Rebel Alliance High Command',
  'Willkommen in der Galaxis!\n\nDeine Heimatwelt wurde erfolgreich als Kolonie registriert. Sichere zunächst Energie, Bevölkerung und Rohstoffe und baue Deine Infrastruktur schrittweise aus.\n\nNutze die Forschung, um neue Gebäude, Schiffe und Systeme freizuschalten. Im HoloNet findest Du Neuigkeiten und Diskussionen, während die Datenbank Dein Wissen über Waren, Systeme und bekannte Einrichtungen bündelt.\n\nWenn Du gemeinsam mit anderen Siedlern handeln und planen möchtest, kannst Du einer Allianz beitreten oder selbst eine gründen.\n\nViel Erfolg bei Deinen ersten Schritten.\n\n[i]– {{0}}[/i]':
    'Welcome to the galaxy!\n\nYour homeworld was successfully registered as a colony. First secure energy, population and raw materials, and expand your infrastructure step by step.\n\nUse research to unlock new buildings, ships and systems. On the HoloNet you will find news and discussions, while the database gathers your knowledge about goods, systems and known facilities.\n\nIf you want to trade and plan together with other settlers, you can join an alliance or found one yourself.\n\nGood luck with your first steps.\n\n[i]– {{0:t}}[/i]',

  // order-broadcast
  'Ihre Leistungen sind beeindruckend. Sie wurden daher zum {{0}} befördert.':
    'Your achievements are impressive. You have therefore been promoted to {{0:t}}.',

  // research
  'Die Forschung {{0}} wurde zurückgenommen. ': 'The research {{0:t}} was reverted. ',
  '{{0}} von {{1}} Forschungspunkten wurden Ihren aktiven Forschungen gutgeschrieben.':
    '{{0}} of {{1}} research points were credited to your active research.',
  'Die Forschung {{0}} erfordert einen Award und wurde abgebrochen. ':
    'The research {{0:t}} requires an award and was cancelled. ',
  'Forschung \'{{0}}\' wurde abgeschlossen': 'Research \'{{0:t}}\' was completed',
  'Als Belohnung für den Abschluss der Forschung wurde dir ein Schiff vom Typ {{0}} überstellt':
    'As a reward for completing the research, a ship of the type {{0:t}} was transferred to you',

  // rpg
  'Der Plot "{{0}}" wurde gelöscht, da er veraltet ist und keine Beiträge enthält.':
    'The plot "{{0}}" was deleted because it is outdated and contains no posts.',
  'Dieser Spieler schreibt bereits an diesem Plot': 'This player is already writing on this plot',
  'Du wurdest dem RPG-Plot \'{{0}}\' als Schreiber hinzugefügt':
    'You were added to the RPG plot \'{{0}}\' as a writer',
  'Der Ersteller kann nicht entfernt werden': 'The creator cannot be removed',
  'Schreiber nicht gefunden': 'Writer not found',
  'Du wurdest aus dem RPG-Plot \'{{0}}\' als Schreiber entfernt':
    'You were removed from the RPG plot \'{{0}}\' as a writer',
  'RPG-Plot nicht gefunden': 'RPG plot not found',
  'Nur der Ersteller darf diesen Plot verwalten': 'Only the creator may manage this plot',
  'Der RPG-Plot ist bereits beendet': 'The RPG plot has already ended',
  'Der Titel muss 6 bis 80 Zeichen lang sein': 'The title must be 6 to 80 characters long',
  'Die Beschreibung darf höchstens 5.000 Zeichen lang sein':
    'The description must not be longer than 5,000 characters',
  'Du kannst höchstens 20 Charaktere anlegen': 'You can create at most 20 characters',
  'Charakter nicht gefunden': 'Character not found',
  'Kein Zugriff auf diesen Charakter': 'No access to this character',
  'Der Charaktername muss 1 bis 60 Zeichen lang sein': 'The character name must be 1 to 60 characters long',
  'Der Avatar muss PNG, JPEG oder WebP sein': 'The avatar must be a PNG, JPEG or WebP',

  // settings
  'Dieser Spieler ist bereits blockiert': 'This player is already blocked',
  'Ungültiger Farbcode': 'Invalid color code',
  'Die E-Mail-Adresse ist ungültig': 'The email address is invalid',
  'Die E-Mail-Adresse wird bereits verwendet': 'The email address is already in use',
  'Ungültiger Spielername': 'Invalid player name',
  'Dieser Spielername ist bereits vergeben': 'This player name is already taken',
  'Urlaubsmodus ist noch gesperrt. Letzte Aktivierung ist weniger als eine Woche her!':
    'Vacation mode is still locked. The last activation was less than a week ago!',
  'Rangnamen dürfen nur Buchstaben, einzelne Leerzeichen, Apostrophe und Akzentzeichen enthalten':
    'Rank names may only contain letters, single spaces, apostrophes and accents',

  // shared/alliance
  'Gelöschter Siedler': 'Deleted settler',

  // shared/spacecraft
  '{{0}} darf nicht leer sein': '{{0:t}} must not be empty',
  '{{0}} ist zu lang (Maximum: {{1}} Zeichen mit BB-Code)':
    '{{0:t}} is too long (maximum: {{1}} characters with BBCode)',
  'BB-Codes im {{0}} sind nicht korrekt geschlossen': 'BBCode tags in the {{0:t}} are not closed correctly',
  'Ungültige Farbe im {{0}}': 'Invalid color in the {{0:t}}',
  '{{0}} darf nicht nur aus BB-Codes bestehen': '{{0:t}} must not consist only of BBCode',
  '{{0}} ist zu lang (Maximum: {{1}} sichtbare Zeichen)':
    '{{0:t}} is too long (maximum: {{1}} visible characters)',

  // shared/starmap
  'dünne Asteroiden': 'thin asteroids',
  'Leck am Hyperantrieb': 'Hyperdrive leak',
  'Leck am Reaktor': 'Reactor leak',
  'Leck im Energiesystem': 'Energy system leak',
  'Ausfall der Tarnung': 'Cloak failure',
  'Kurzzeitiger Ausfall der Nahbereichssensoren': 'Brief failure of the short-range sensors',
  'Störung der Langstreckensensoren': 'Long-range sensor disruption',
  'Störung der Schildemitter': 'Shield emitter disruption',
  'Versteckte Signaturen': 'Hidden signatures',
  'Verschleierung der Signaturen': 'Obscured signatures',
  'Versteckte Subraumspuren': 'Hidden subspace trails',
  'Steigerung des Energiewaffenschadens': 'Increased energy weapon damage',
  'Geringe Chance auf energetischen Bonus': 'Small chance of an energetic bonus',
  'Minderung des Energiewaffenschadens': 'Reduced energy weapon damage',
  'Beeinträchtigung der Zielerfassung': 'Impaired targeting',
  'Beeinträchtigung der Manövrierbarkeit': 'Impaired maneuverability',
  'Keine Piratenaktivität': 'No pirate activity',
  'Keine Anomalien': 'No anomalies',
  'Kein Messpunkt': 'No measuring point',
  'Kein Stationsbau': 'No station construction',
  'Blockade der Langstreckensensoren': 'Long-range sensor blockade',
  'Erdähnlich — ausgewogene Mischung aus Ozeanen, Landmassen und Polkappen':
    'Earth-like — balanced mix of oceans, landmasses and polar caps',
  'Bewaldet — dichte Vegetation, Wälder und fruchtbare Landflächen':
    'Forested — dense vegetation, forests and fertile land',
  'Ozeanisch — wasserreich mit wenigen Landmassen': 'Oceanic — rich in water with few landmasses',
  'Unbewohnbar — gebundene Rotation mit extremer Tag-/Nachtseite':
    'Uninhabitable — tidally locked with extreme day/night sides',
  'Unbewohnbar — gebundene Rotation mit extremen Temperaturzonen':
    'Uninhabitable — tidally locked with extreme temperature zones',
  'Marsähnlich/Ödland — karg und trocken, technologieabhängig kolonisierbar':
    'Mars-like/wasteland — barren and dry, colonizable depending on technology',
  'Wüstenbedeckt — lebensfeindlich, technologieabhängig kolonisierbar':
    'Desert-covered — hostile, colonizable depending on technology',
  'Eisbedeckt — lebensfeindlich, technologieabhängig kolonisierbar':
    'Ice-covered — hostile, colonizable depending on technology',
  'Eis-Wasser-Mix — P-Unterklasse mit geringen Wasserfeldern':
    'Ice-water mix — P subclass with few water fields',
  'Vulkanisch — extreme Klasse, technologieabhängig kolonisierbar':
    'Volcanic — extreme class, colonizable depending on technology',
  'Tundrabedeckt — lebensfeindlich, technologieabhängig kolonisierbar':
    'Tundra-covered — hostile, colonizable depending on technology',
  'Dichte Atmosphäre — extreme Klasse, technologieabhängig kolonisierbar':
    'Dense atmosphere — extreme class, colonizable depending on technology',
  'Unbewohnbar — reduktive Atmosphäre': 'Uninhabitable — reducing atmosphere',
  'Mondähnlich/Fels — lebensfeindlich, technologieabhängig kolonisierbar':
    'Moon-like/rock — hostile, colonizable depending on technology',
  'Gasriese — unbewohnbar': 'Gas giant — uninhabitable',
  'Gasriese mit Ring — unbewohnbar': 'Gas giant with ring — uninhabitable',
  'Klasse {{0}}': 'Class {{0}}',
  'Eisasteroidenfeld': 'Ice asteroid field',
  '{{0}} — technologieabhängig kolonisierbares Asteroidenfeld':
    '{{0:t}} — asteroid field colonizable depending on technology',
  'Unbekannte Klasse': 'Unknown class',
  'Erdähnlich': 'Earth-like',
  'Ozeanwelt': 'Ocean World',
  'Waldplanet': 'Forest Planet',
  'Gebirgswelt': 'Mountain World',
  'Tundraartig': 'Tundra-like',
  'Marsartig': 'Mars-like',
  'Arktisch': 'Arctic',
  'Archipel': 'Archipelago',
  'Mondartig': 'Moon-like',
  'Lavaplanet': 'Lava Planet',
  'Giftwelt': 'Toxic World',
  'Gasplanet A': 'Gas Planet A',
  'Gasplanet B': 'Gas Planet B',
  'Gasplanet C': 'Gas Planet C',
  'Gasplanet D': 'Gas Planet D',
  '{{0}} (Mond)': '{{0:T}} (Moon)',
  '{{0}} (Ring)': '{{0:T}} (Ring)',
  '{{0}} (Gebunden)': '{{0:T}} (Tidally Locked)',
  '{{0}} (Gebunden, Mond)': '{{0:T}} (Tidally Locked, Moon)',
  '{{0}} (Gebunden, Ring)': '{{0:T}} (Tidally Locked, Ring)',
  'Breite Range, da 3 Zonen echte Varianz brauchen': 'Wide range, because 3 zones need real variance',
  'Der Klassiker (Eyeball Planet): Tagseite geschmolzen/warm, Nachtseite vereist, Terminator = einziger bewohnbarer Ring':
    'The classic (eyeball planet): day side molten/warm, night side frozen, terminator = only habitable ring',
  'Meer verhindert Extremwerte (Waermepuffer)': 'The sea prevents extreme values (heat buffer)',
  'Tagseite offenes Meer, Nachtseite Packeis/Eispanzer, Terminator = Uebergang mit Eisschollen':
    'Day side open sea, night side pack ice/ice sheet, terminator = transition with ice floes',
  'Feuchtigkeit begrenzt Extreme nach oben': 'Humidity limits the upper extremes',
  'Braucht durchgaengig Feuchtigkeit, daher enger unten': 'Needs constant humidity, hence a narrower lower range',
  'Trockenheit laesst Tagesspitzen hoch': 'Dryness allows high daytime peaks',
  'Grosse Tag/Nacht-Schwankung typisch fuer duenne Atmo': 'Large day/night variation, typical of a thin atmosphere',
  'Passt zur ohnehin duennen Atmo - Tagseite Gluthitze, Nachtseite Frostwueste, Terminator = einzige gemaessigte Zone':
    'Fits the thin atmosphere - day side scorching heat, night side frozen desert, terminator = only temperate zone',
  'Hoehenlage drueckt Max stark runter': 'The altitude lowers the maximum considerably',
  'Kaum bis keine tropische Zone': 'Little to no tropical zone',
  'Riesige Schwankung mangels Atmo-Puffer': 'Huge variation for lack of an atmospheric buffer',
  'Kaum Atmo = kaum Pufferung, Tagseite mild, Nachtseite extrem kalt, Terminator = schmaler Uebergangsstreifen':
    'Hardly any atmosphere = hardly any buffering, day side mild, night side extremely cold, terminator = narrow transition strip',
  'Bleibt durchgehend unter Gefrierpunkt': 'Stays below freezing throughout',
  'Enge Range, quasi permanent tropisch': 'Narrow range, almost permanently tropical',
  'Extremste Range im ganzen System (keine Atmo = keine Pufferung)':
    'Most extreme range in the whole system (no atmosphere = no buffering)',
  'Keine Atmo = maximaler Kontrast (wie Merkur real).': 'No atmosphere = maximum contrast (like the real Mercury).',
  'Untere Grenze schon lebensfeindlich, Vulkanzonen weit drueber':
    'Even the lower limit is hostile to life, volcanic zones far above it',
  'Sterne-nahe Umlaufbahn oft Voraussetzung fuer gebundene Rotation sowieso':
    'An orbit close to the star is often a precondition for tidal locking anyway',
  'Dichte toxische Atmo haelt Hitze, aber kein Erdaehnlich-Level':
    'Dense toxic atmosphere holds heat, but not at an Earth-like level',
  'Dichte Atmo haelt Hitze, aber kein Erdaehnlich-Level': 'Dense atmosphere holds heat, but not at an Earth-like level',
  'Variante B - nur Quelldaten uebernommen': 'Variant B - source data only',
  'Variante C - nur Quelldaten uebernommen': 'Variant C - source data only',
  'Variante D - nur Quelldaten uebernommen': 'Variant D - source data only',
  'Kernregion': 'Core Region',
  'Zentralregion': 'Central Region',
  'Peripherieregion': 'Peripheral Region',

  // ship-gift
  'Ihre Fortschritte sind beeindruckend! Zum weiteren Aufbau wurde Ihnen ein Schiff abkommandiert.':
    'Your progress is impressive! A ship was assigned to you for further development.',
  'Saboteure haben bei der Endmontage Ihres Aufklärers Computer und Waffen manipuliert, aber keine Sorge, ein Trupp Anzellaner wurde bereits geschickt und repariert die betroffenen Systeme.':
    'Saboteurs tampered with the computer and weapons during the final assembly of your scout ship, but do not worry, a squad of Anzellans has already been sent and is repairing the affected systems.',

  // spacecraft
  'Kartographie-Messpunkt erreicht': 'Cartography measuring point reached',
  'Die {{0}} hat einen Messpunkt der {{1}} erreicht: {{2}}.':
    'The {{0}} reached a measuring point of the {{1:t}}: {{2}}.',
  'Regionskartographie': 'region cartography',
  'Systemkartographie': 'system cartography',
  'Alle Messpunkte wurden erreicht. Die Kartographie kann finalisiert werden.':
    'All measuring points were reached. The cartography can be finalized.',
  'Ungültiges Kartographieziel': 'Invalid cartography target',
  'Die Kartographie wird bereits finalisiert': 'The cartography is already being finalized',
  'Die Kartographie kann noch nicht finalisiert werden': 'The cartography cannot be finalized yet',
  'Kein Kartographieplan vorhanden': 'No cartography plan available',
  'Beförderung {{0}} -> {{1}}': 'Promotion {{0:t}} -> {{1:t}}',
  'Dieses Crewmitglied kann nicht befördert werden': 'This crew member cannot be promoted',
  'Das Limit für den Rang {{0}} ist erreicht': 'The limit for the rank {{0:t}} is reached',
  'Kadett': 'Cadet',
  'Crewmitglied': 'Crewman',
  'Fähnrich': 'Ensign',
  'Unterleutnant': 'Junior Lieutenant',
  'Leutnant': 'Lieutenant',
  'Oberleutnant': 'Lieutenant Commander',
  'Commodore': 'Commodore',
  'Admiral': 'Admiral',
  'das Erreichen eines Kartographie-Wegpunkts': 'reaching a cartography waypoint',
  'eine abgeschlossene Kartographierung': 'a completed cartography',
  'die Zerstörung eines Schiffs': 'destroying a ship',
  'die Übernahme eines Schiffs': 'taking over a ship',
  'die Bergung von Rettungskapseln': 'recovering escape pods',
  'eine abgeschlossene Reparatur': 'a completed repair',
  'den Scan eines fremden Schiffs': 'scanning a foreign ship',
  'einen ausgewichenen Angriff': 'an evaded attack',
  'die Flucht aus einem Traktorstrahl': 'escaping from a tractor beam',
  'eine Nachricht an einen fremden Kontakt': 'a message to a foreign contact',
  'das Erfassen mit dem Traktorstrahl': 'locking on with the tractor beam',
  'das Ausrufen der Alarmstufe Gelb oder Rot': 'calling yellow or red alert',
  'das Enttarnen eines fremden Schiffs': 'uncloaking a foreign ship',
  'einen Flug durch einen Ionensturm': 'flying through an ion storm',
  'den Scan einer fremden Kolonie': 'scanning a foreign colony',
  'eine Subraumanalyse eines fremden Schiffs': 'a subspace analysis of a foreign ship',
  'den Aufenthalt in einer Subraumellipse': 'staying in a subspace ellipse',
  'den Angriff auf eine fremde Kolonie': 'attacking a foreign colony',
  'die Errichtung eines Konstrukts': 'building a construct',
  'das Verladen von Waren': 'loading goods',
  'einen Hyperraumflug ohne Deflektorenergie': 'a hyperspace flight without deflector energy',
  'die Wartung des Schiffs': 'the maintenance of the ship',
  'Diese Crew-Spezies ist nicht ausgewählt': 'This crew species is not selected',
  'Diese Crew-Spezies kann nicht ausgewählt werden': 'This crew species cannot be selected',
  'Diese Crew-Spezies ist bereits ausgewählt': 'This crew species is already selected',
  'Es muss mindestens eine Crew-Spezies ausgewählt bleiben': 'At least one crew species must stay selected',
  'Unbekannter Transfertyp': 'Unknown transfer type',
  'Das Schiff muss untätig sein': 'The ship must be idle',
  'Das Schiff muss sich im Orbit einer Kolonie befinden': 'The ship must be in orbit of a colony',
  'Die Schilde sind aktiviert': 'The shields are activated',
  'Das Ziel hat die Schilde aktiviert': 'The target has activated its shields',
  'Die Tarnung ist aktiviert': 'The cloak is activated',
  'Transfer nicht möglich während eines Ionensturms': 'Transfer not possible during an ion storm',
  'Das Ziel wird blockiert.': 'The target is blockaded.',
  'Die Kolonie wird blockiert.': 'The colony is blockaded.',
  'Es lebt niemand auf dieser Kolonie': 'Nobody lives on this colony',
  'Ungenügend Crew vorhanden': 'Not enough crew available',
  'Station wird demontiert und kann nicht bemannt werden': 'Station is being dismantled and cannot be crewed',
  'Die {{0}} hat {{1}} Crewman {{2}} der {{3}} transferiert.':
    'The {{0}} transferred {{1}} crewmen {{2:t}} the {{3}}.',
  'zu': 'to',
  ', da das Schiff bemannt wurde': ', because the ship was crewed',
  'Einzelne Crewman können nur zwischen eigenen Schiffen und Kolonien transferiert werden':
    'Individual crewmen can only be transferred between your own ships and colonies',
  'Crewmitglied mehrfach ausgewählt': 'Crew member selected more than once',
  'Kein Platz für die Crew auf der {{0}}': 'No room for the crew on the {{0}}',
  'Der Posten {{0}} ist bereits besetzt': 'The post {{0:t}} is already taken',
  'Die {{0}} hat {{1}} Crewman zu der {{2}} transferiert.':
    'The {{0}} transferred {{1}} crewmen to the {{2}}.',
  'Die {{0}} hat {{1}} Crewman von der {{2}} transferiert.':
    'The {{0}} transferred {{1}} crewmen from the {{2}}.',
  'Deflektor außer Funktion.': 'Deflector out of order.',
  'Nicht genug Energie für den Deflektor.': 'Not enough energy for the deflector.',
  '{{0}}: Die {{1}} wurde in Sektor {{2}} beschädigt': '{{0:t}}: the {{1}} was damaged in sector {{2}}',
  'Die {{0}} wurde beim Einflug in Sektor {{1}} ({{2}}) zerstört':
    'The {{0}} was destroyed when entering sector {{1}} ({{2:t}})',
  'Der Flug': 'The flight',
  ', da das Schiff bewegt wurde': ', because the ship was moved',
  'Das Andocken wurde verweigert': 'Docking was denied',
  'Das Ziel existiert nicht': 'The target does not exist',
  'Die {{0}} von {{1}} hat an der Station {{2}} angedockt.':
    'The {{0}} of {{1}} docked at the station {{2}}.',
  'Es wurde keine Energiemenge angegeben': 'No energy amount was given',
  'Transfer nicht möglich': 'Transfer not possible',
  'Keine Energie vorhanden': 'No energy available',
  'Die Ersatzbatterie der {{0}} ist bereits voll': 'The backup battery of the {{0}} is already full',
  'Nicht genug Energie für den Transfer': 'Not enough energy for the transfer',
  'Es wurden {{0}} von {{1}} Energie zur {{2}} transferiert':
    '{{0}} of {{1}} energy were transferred to the {{2}}',
  'Es wurde {{0}} Energie zur {{1}} transferiert': '{{0}} energy was transferred to the {{1}}',
  'Rettungskapseln von ({{0}})': 'Escape pods of ({{0}})',
  'Position des Schiffs nicht gefunden': 'Position of the ship not found',
  '-- Die Rettungskapseln wurden zerstört, die Crew ist daher verstorben!':
    '-- The escape pods were destroyed, so the crew died!',
  '-- Keine Rettungskapseln vorhanden, die Crew ist daher verstorben!':
    '-- No escape pods available, so the crew died!',
  '-- Die Crew hat das Schiff in den Rettungskapseln verlassen!':
    '-- The crew left the ship in the escape pods!',
  'Rettungskapseln nicht gefunden': 'Escape pods not found',
  'Das Schiff ist nicht bereit': 'The ship is not ready',
  'Der Hyperantrieb ist aktiviert': 'The hyperdrive is activated',
  'Nicht genug Energie vorhanden': 'Not enough energy available',
  'In den Rettungskapseln befindet sich keine Crew': 'There is no crew in the escape pods',
  'Kein erreichbarer Handelsposten, an den die fremde Crew überstellt werden könnte':
    'No reachable trading post to which the foreign crew could be transferred',
  'Nicht genügend Crew vorhanden': 'Not enough crew available',
  'Nicht genug Crewkapazität': 'Not enough crew capacity',
  'Die {{0}} hat {{1}} deiner Crewmitglieder geborgen und an den Handelsposten "{{2}}" (Sektor {{3}}|{{4}}, Ebene {{5}}) überstellt.':
    'The {{0}} recovered {{1}} of your crew members and transferred them to the trading post "{{2}}" (sector {{3}}|{{4}}, layer {{5}}).',
  '{{0}} Crewmitglieder wurden von den Rettungskapseln geborgen':
    '{{0}} crew members were recovered from the escape pods',
  ', {{0}} weitere haben keinen Platz mehr an Bord': ', {{0}} more have no room left aboard',
  ', {{0}} fremde Crewmitglieder wurden an Handelsposten überstellt':
    ', {{0}} foreign crew members were transferred to trading posts',
  'Eigene Crew kann hier nicht abgelegt werden': 'Your own crew cannot be put off here',
  'in einer Rettungskapsel verlassen': 'in an escape pod',
  'verlassen und wurde exekutiert': 'and was executed',
  'Crewmitglied {{0}} hat die {{1}} {{2}}{{3}}.': 'Crew member {{0}} left the {{1}} {{2:t}}{{3:t}}.',
  ' (vom Crew-Eigner abgezogen)': ' (withdrawn by the crew\'s owner)',
  ' (vom Schiffseigner abgelegt)': ' (put off by the ship\'s owner)',
  'Das Crewmitglied hat das Schiff in einer Rettungskapsel verlassen.':
    'The crew member left the ship in an escape pod.',
  'Der Crewman wurde exekutiert!': 'The crewman was executed!',
  '{{0}} deiner Crewmitglieder sind aus Rettungskapseln gelandet: {{1}}.':
    '{{0}} of your crew members landed from escape pods: {{1:t}}.',
  'Hyperantriebsleck: {{0}} Ladung verloren.': 'Hyperdrive leak: {{0}} charge lost.',
  'Reaktorleck: {{0}} Reaktorladung verloren.': 'Reactor leak: {{0}} reactor charge lost.',
  'Energieleck: {{0}} Energie verloren.': 'Energy leak: {{0}} energy lost.',
  'Die Tarnvorrichtung wurde durch das Feld deaktiviert.':
    'The cloaking device was deactivated by the field.',
  'Nahbereichssensoren fallen für {{0}} Minuten aus.': 'Short-range sensors are down for {{0}} minutes.',
  'Schildstörung: {{0}} Schildladung verloren.': 'Shield disruption: {{0}} shield charge lost.',
  'Energetische Regeneration: {{0}} erhält {{1}} Ladung.':
    'Energetic regeneration: {{0:t}} receives {{1}} charge.',
  'Beim Einflug in Sektor {{0}} wurde die {{1}} zerstört':
    'The {{1}} was destroyed when entering sector {{0}}',
  'Das nächste Feld existiert nicht': 'The next field does not exist',
  'Das nächste Feld ist nicht passierbar': 'The next field is impassable',
  'Nur waagerechte oder senkrechte Bewegung möglich': 'Only horizontal or vertical movement possible',
  'Das Schiff befindet sich bereits am Ziel': 'The ship is already at its destination',
  'Flotte nicht gefunden': 'Fleet not found',
  'Flottenzustand ist gesperrt; bitte erneut versuchen': 'Fleet state is locked; please try again',
  'Flottenmitgliedschaft hat sich geändert; bitte erneut versuchen':
    'Fleet membership has changed; please try again',
  'Klasse #{{0}}': 'Class #{{0}}',
  '{{0}} konnte wegen Energiemangels nicht abgedockt werden':
    '{{0}} could not be undocked because of a lack of energy',
  'dem Flug': 'the flight',
  'Das Schiff befindet sich nicht in einem System. Nutze den Galaxieflug.':
    'The ship is not in a system. Use the galaxy flight.',
  'Während eines Kampfes ist keine Navigation möglich': 'Navigation is not possible during a battle',
  'Das Schiff befindet sich in einem System. Verlasse zuerst das System.':
    'The ship is in a system. Leave the system first.',
  'Während eines Kampfes ist kein Flug möglich': 'Flight is not possible during a battle',
  'dem Systemeintritt': 'entering the system',
  'Das Schiff befindet sich bereits in einem System': 'The ship is already in a system',
  'Während eines Kampfes kann kein System angeflogen werden': 'You cannot enter a system during a battle',
  'dem Systemaustritt': 'leaving the system',
  'Das Schiff befindet sich nicht in einem System': 'The ship is not in a system',
  'Während eines Kampfes kann das System nicht verlassen werden':
    'You cannot leave the system during a battle',
  'Stationen können nicht fliegen': 'Stations cannot fly',
  'Das Schiff ist zerstört': 'The ship is destroyed',
  'Das Schiff muss angedockt sein, um das System zu verlassen': 'The ship must be docked to leave the system',
  'Aktuelles Sternensystem nicht gefunden': 'Current star system not found',
  'Ziel außerhalb des Systems. Systemgröße: {{0}}x{{1}}':
    'Destination outside the system. System size: {{0}}x{{1}}',
  'Nicht genügend Energie für die Navigation': 'Not enough energy for navigation',
  'Nicht genügend Hyperantriebsladung für den Galaxieflug':
    'Not enough hyperdrive charge for the galaxy flight',
  'Die {{0}} wurde via Traktorstrahl bis {{1}} mitgezogen':
    'The {{0}} was towed along by tractor beam to {{1}}',
  'An dieser Position gibt es kein Sternensystem': 'There is no star system at this position',
  'Sternensystem nicht gefunden': 'Star system not found',
  'Die {{0}} wurde mit in das System gezogen': 'The {{0}} was towed into the system',
  'Position nicht gefunden': 'Position not found',
  'Die {{0}} wurde mit aus dem System gezogen': 'The {{0}} was towed out of the system',
  'Die {{0}} wird von einem Traktorstrahl gehalten': 'The {{0:t}} is held by a tractor beam',
  '{{0}} hat die Flotte verlassen: {{1}}': '{{0}} left the fleet: {{1:t}}',
  'Bewegungszustand ist gesperrt; bitte erneut versuchen': 'Movement state is locked; please try again',
  'Bewegungszustand ist veraltet; bitte erneut versuchen': 'Movement state is outdated; please try again',
  'Kein Hyperantrieb installiert': 'No hyperdrive installed',
  'Kein Sublichtantrieb installiert': 'No sublight drive installed',
  'Hyperantrieb zerstört': 'Hyperdrive destroyed',
  'Sublichtantrieb zerstört': 'Sublight drive destroyed',
  'Hyperantrieb kühlt noch ab': 'Hyperdrive is still cooling down',
  'Sublichtantrieb kühlt noch ab': 'Sublight drive is still cooling down',
  'Ohne Langstreckensensoren ist nur ein benachbartes Feld erreichbar':
    'Without long-range sensors only an adjacent field can be reached',
  'Kein passierbares Eintrittsfeld im System': 'No passable entry field in the system',
  'Hyperantrieb offline': 'Hyperdrive offline',
  'Nur der Flottenführer kann die Flotte bewegen': 'Only the fleet leader can move the fleet',
  'Flottenzustand hat sich geändert; bitte erneut versuchen': 'Fleet state has changed; please try again',
  'Schiff ist zerstört': 'Ship is destroyed',
  'Schiff ist nicht flugbereit': 'Ship is not ready to fly',
  'Nicht genug Crew': 'Not enough crew',
  'nicht flugbereit': 'not ready to fly',
  'Fixierte Flotte kann nicht fliegen: {{0}}: {{1}}': 'Fixed fleet cannot fly: {{0}}: {{1:t}}',
  'Zielschiff nicht gefunden': 'Target ship not found',
  'Abfänger muss auf einem Galaxiefeld stationär sein': 'Interceptor must be stationary on a galaxy field',
  'Hyperantrieb des Abfängers nicht einsatzbereit': 'The interceptor\'s hyperdrive is not operational',
  'Ziel befindet sich nicht im Hyperraum': 'Target is not in hyperspace',
  'Ziel ist nicht auf diesem Feld': 'Target is not on this field',
  'Die Flotte {{0}} wurde von der {{1}} abgefangen': 'The fleet {{0}} was intercepted by the {{1}}',
  'Die {{0}} wurde von der {{1}} abgefangen': 'The {{0}} was intercepted by the {{1}}',
  'Hyperraumfeld nicht verfügbar': 'Hyperspace field not available',
  '{{0}} wurde aus dem Hyperraum gezwungen': '{{0}} was forced out of hyperspace',
  '{{0}} wurde von {{1}} aus dem Hyperraum gezwungen.': '{{0}} was forced out of hyperspace by {{1}}.',
  'Dein Schiff {{0}}': 'Your ship {{0:t}}',
  'Das Ziel hat den Hyperantrieb aktiviert': 'The target has activated its hyperdrive',
  'Ziel ist zerstört': 'Target is destroyed',
  'Transfer nur zwischen Freunden erlaubt': 'Transfer only allowed between friends',
  'Die {{0}} in Sektor {{1}} befindet sich in einem gefährlichen Ionensturm.':
    'The {{0}} in sector {{1}} is in a dangerous ion storm.',
  'In Sektor {{0}} befindet sich ein gefährlicher Ionensturm.':
    'There is a dangerous ion storm in sector {{0}}.',
  'Die Schilde sind ausgefallen': 'The shields have failed',
  'Der {{0}} ist ausgefallen und kann vorerst nicht mehr aktiviert werden':
    'The {{0:t}} has failed and cannot be activated for now',
  'Langstreckensensoren liefern keine verwertbaren Daten': 'Long-range sensors provide no usable data',
  'Keine Schiffe': 'No ships',
  'Sprung nur außerhalb von Systemen möglich': 'Jump only possible outside of systems',
  'Fremdes Flottenmitglied': 'Foreign fleet member',
  'Stationen können nicht springen': 'Stations cannot jump',
  'dem Sprung': 'the jump',
  'Alle Schiffe müssen auf demselben Galaxiefeld sein': 'All ships must be on the same galaxy field',
  'Module nicht geladen': 'Modules not loaded',
  'Keine intakte Hyperraum-Spule': 'No intact hyperspace coil',
  'Intakter aktiver Hyperantrieb erforderlich': 'Intact active hyperdrive required',
  'Traktorstrahl muss deaktiviert sein': 'Tractor beam must be deactivated',
  'Sprungsystem kühlt noch ab': 'Jump system is still cooling down',
  'Mindestens 55 Energie erforderlich': 'At least 55 energy required',
  'Ungültige Zielkoordinaten': 'Invalid target coordinates',
  'Nur der Flottenführer kann springen': 'Only the fleet leader can jump',
  'Fixierte Flotten können nicht springen': 'Fixed fleets cannot jump',
  'Ein Schiff wird von einem Traktorstrahl gehalten': 'A ship is held by a tractor beam',
  'Zielebene ist nicht bekannt oder verborgen': 'Target layer is unknown or hidden',
  'Zielkoordinaten existieren nicht': 'Target coordinates do not exist',
  'Ziel ist nicht passierbar': 'Target is impassable',
  'Schiff ist bereits am Ziel': 'Ship is already at the destination',
  'Navicomputer-Sprung nach {{0}} {{1}}|{{2}}': 'Navicomputer jump to {{0:t}} {{1}}|{{2}}',
  'Sprungzustand ist gesperrt; bitte erneut versuchen': 'Jump state is locked; please try again',
  'Nur ein alternatives Reaktormodul darf eingebaut sein':
    'Only one alternative reactor module may be installed',
  'Kein intakter Ressourcen-Kollektor': 'No intact resource collector',
  'Kollektor kühlt ab': 'Collector is cooling down',
  'Schiff ist nicht einsatzbereit': 'Ship is not operational',
  'Schiff ist angedockt': 'Ship is docked',
  'Traktorstrahl ist aktiv': 'Tractor beam is active',
  'Hyperantrieb muss deaktiviert sein': 'Hyperdrive must be deactivated',
  'Schilde müssen deaktiviert sein': 'Shields must be deactivated',
  'Tarnung muss deaktiviert sein': 'Cloak must be deactivated',
  'Intakte aktive Nahbereichssensoren erforderlich': 'Intact active short-range sensors required',
  'Mindestens 15 Energie erforderlich': 'At least 15 energy required',
  'Es werden keine Ressourcen mehr gesammelt.': 'No more resources are being collected.',
  'Schiff wird von einem Traktorstrahl gehalten': 'Ship is held by a tractor beam',
  'Nicht genug Besatzung': 'Not enough crew',
  'Diese Ressource ist am aktuellen Feld nicht abbaubar':
    'This resource cannot be collected on the current field',
  'Lager ist voll': 'Storage is full',
  'Kollektor wurde abgeschaltet': 'Collector was switched off',
  'Schiff hat das Sammelfeld verlassen': 'Ship has left the collection field',
  'Ressource ist am Feld nicht mehr verfügbar': 'Resource is no longer available on the field',
  'Sammeln beendet: {{0}}.': 'Collecting stopped: {{0:t}}.',
  '{{0}} Sammeln beendet.': '{{0:t}} Collecting stopped.',
  'Der Lagerraum wurde beim Ressourcensammeln voll. Sammeln beendet.':
    'The storage became full while collecting resources. Collecting stopped.',
  'Ressourcensammeln wegen Flug abgebrochen.': 'Collecting resources cancelled because of the flight.',
  'Keine abbaubaren Ressourcen am Feld': 'No collectible resources on the field',
  'Es sind keine {{0}} bei den Koordinaten {{1}}|{{2}} vorhanden!':
    'There is no {{0:t}} at the coordinates {{1}}|{{2}}!',
  'Sammelzustand ist gesperrt; bitte erneut versuchen': 'Collection state is locked; please try again',
  'Unbekannte Umwandlung': 'Unknown conversion',
  'Die Zielware ist noch nicht durch Gebäudeproduktion freigeschaltet':
    'The target good has not been unlocked by building production yet',
  'Raffinerie wurde abgeschaltet': 'Refinery was switched off',
  'Zielware ist nicht durch Gebäudeproduktion freigeschaltet':
    'Target good is not unlocked by building production',
  'Umwandlung beendet: {{0}}.': 'Conversion stopped: {{0:t}}.',
  'Nicht genug {{0}}: {{1}} für eine vollständige Charge erforderlich.':
    'Not enough {{0:t}}: {{1}} required for a full batch.',
  'Nicht genug Lagerraum für die Zielware.': 'Not enough storage for the target good.',
  'Keine intakte Molekular-Raffinerie': 'No intact Molecular Refinery',
  'Raffinerie kühlt ab': 'Refinery is cooling down',
  'Raumschiff ist nicht einsatzbereit': 'Spacecraft is not operational',
  'Raffineriezustand ist gesperrt; bitte erneut versuchen': 'Refinery state is locked; please try again',
  'Schiffsanfragen ausgelastet; bitte erneut versuchen': 'Too many ship requests; please try again',
  'Szenenschiff wird gerade verwaltet': 'Scene ship is being managed right now',
  'Schiff wird gerade verwendet; bitte erneut versuchen': 'Ship is in use right now; please try again',
  '{{0}} Ansehen erhalten für die Entdeckung des RPG-Schiffs „{{1}}“':
    'Received {{0}} prestige for discovering the RPG ship “{{1}}”',
  'Nur für Administratoren': 'Only for administrators',
  'Ein eigener aktiver RPG-Plot ist erforderlich': 'An active RPG plot of your own is required',
  'Der Datenbankeintrag braucht einen Namen': 'The database entry needs a name',
  'Kein eigener RPG-Transponder zugeordnet': 'No RPG transponder of your own assigned',
  'Nur freie einsatzbereite Szenenschiffe können ausgeblendet werden':
    'Only free operational scene ships can be hidden',
  'Eigenes Szenenschiff nicht gefunden': 'Own scene ship not found',
  'Szenenschiff hat keinen gültigen Ort': 'Scene ship has no valid location',
  '{{0}} Ansehen erhalten für die Entdeckung des Schiffsrumpfs „{{1}}“':
    'Received {{0}} prestige for discovering the ship hull “{{1:t}}”',
  'Die Schildfrequenz ist nicht korrekt': 'The shield frequency is not correct',
  '{{0}} Energie erforderlich': '{{0}} energy required',
  'Ein getragenes Schiff muss zuerst starten': 'A carried ship must be launched first',
  'Kein intakter Schiffshangar': 'No intact ship hangar',
  'Träger ist nicht einsatzbereit': 'Carrier is not operational',
  'Ein Schiff kann sich nicht selbst aufnehmen': 'A ship cannot take itself aboard',
  'Ein getragenes Schiff kann keine Schiffe aufnehmen': 'A carried ship cannot take other ships aboard',
  'Fremde Schiffe müssen gekapert werden': 'Foreign ships must be captured',
  'Ziel ist kein Schiff': 'Target is not a ship',
  'Schiff ist bereits in einem Hangar': 'Ship is already in a hangar',
  'Schiff ist nicht am selben Feld': 'Ship is not on the same field',
  'Schiff ist an einen Traktorstrahl gebunden': 'Ship is bound to a tractor beam',
  'Schiff ist zu groß für einen Hangar': 'Ship is too large for a hangar',
  'Nicht genug Hangarpunkte frei': 'Not enough free hangar points',
  'Nicht genügend Crew-Quartiere frei': 'Not enough free crew quarters',
  'Schiff ist nicht in diesem Hangar': 'Ship is not in this hangar',
  'Ein getragenes Schiff muss zuerst selbst starten': 'A carried ship must be launched itself first',
  '{{0}} Hypermaterie erforderlich': '{{0}} Hypermatter required',
  'Raumschiff nicht gefunden': 'Spacecraft not found',
  'Nicht genug Waren im Lagerraum': 'Not enough goods in storage',
  'Crew nur bei eigenen Schiffen': 'Crew only for your own ships',
  'Keine Crew auf der {{0}} vorhanden': 'No crew on the {{0}}',
  '{{0}} Crewman an Bord gebracht': '{{0}} crewmen brought aboard',
  '{{0}} Crewman von Bord gebracht': '{{0}} crewmen brought off board',
  'Keine Energie oder Batteriekapazität verfügbar': 'No energy or battery capacity available',
  'Batterie um {{0}} Einheiten aufgeladen': 'Battery charged by {{0}} units',
  'Nicht genug Reaktorkapazität oder Rohstoffe': 'Not enough reactor capacity or raw materials',
  'Der Reaktor wurde um {{0}} Einheiten aufgeladen': 'The reactor was charged by {{0}} units',
  'Torpedotyp fehlt': 'Torpedo type missing',
  'Unbekannter Torpedotyp': 'Unknown torpedo type',
  'Torpedotyp ist für dieses Schiff nicht möglich': 'Torpedo type is not possible for this ship',
  'Geladenen Torpedotyp zuerst entladen': 'Unload the loaded torpedo type first',
  'Nicht genug Torpedokapazität': 'Not enough torpedo capacity',
  '{{0}} Torpedos geladen': '{{0}} torpedoes loaded',
  '{{0}} konnte wegen aktivierter Schilde nicht geladen werden':
    '{{0:t}} could not be loaded because the shields are activated',
  'Das Ziel wurde nicht gefunden': 'The target was not found',
  'Es kann nur ein Schiff mit Kolonisierungsfunktion genutzt werden':
    'Only one ship with a colonization function can be used',
  'Bauplan nicht gefunden': 'Build plan not found',
  'Diese Schiffsklasse ist noch nicht freigeschaltet': 'This ship class is not unlocked yet',
  'Ein Kolonieschiff ist bereits im Bau': 'A colony ship is already under construction',
  'Nicht genügend Waren für Ware #{{0}}': 'Not enough goods for good #{{0}}',
  'Modul #{{0}} fehlt im Lager': 'Module #{{0}} is missing in storage',
  'Ein Bauplan mit dieser Konfiguration existiert bereits: {{0}}':
    'A build plan with this configuration already exists: {{0}}',
  '{{0}} Buildplan': '{{0:t}} Build Plan',
  'Der Bauplanname darf nicht leer sein.': 'The build plan name must not be empty.',
  'Der Bauplanname enthält unzulässige Steuerzeichen.':
    'The build plan name contains invalid control characters.',
  'Der Bauplanname ist zu lang (maximal 255 Zeichen).':
    'The build plan name is too long (at most 255 characters).',
  'Kein Schiffslayout für {{0}} vorhanden': 'No ship layout available for {{0}}',
  'Fester Hangar-Modulslot fehlt': 'Fixed hangar module slot missing',
  '{{0}} hat eine feste Ausrüstung und wird als fertiger Rumpf im Jäger-Hangar gebaut':
    '{{0:t}} has fixed equipment and is built as a finished hull in the fighter hangar',
  '{{0}} wird in der Jägerwerft unter „Schiffbau“ mit eigenen Modulen gebaut':
    '{{0:t}} is built with your own modules under “Shipbuilding” in the fighter shipyard',
  '{{0}} hat eine feste Modulbelegung und kann nicht angepasst werden':
    '{{0:t}} has a fixed module layout and cannot be adapted',
  'Ungültige Modulauswahl': 'Invalid module selection',
  'Ware #{{0}} ist kein Schiffsmodul': 'Good #{{0}} is not a ship module',
  'Dieses Modul ist einer anderen Fraktion vorbehalten': 'This module is reserved for another faction',
  'Module #{{0}}': 'Module #{{0}}',
  'Forschung erforderlich: {{0}}': 'Research required: {{0:t}}',
  '{{0}} darf nur einmal im Rumpf verbaut werden': '{{0:t}} may only be installed once in the hull',
  '{{0}} kann keinen Schiffshangar aufnehmen': '{{0:t}} cannot take a ship hangar',
  '{{0}} nimmt höchstens {{1}} Schiffshangar auf': '{{0:t}} takes at most {{1}} ship hangars',
  'Ohne Sensoren ist das Schiff blind: ein Sensormodul ist Pflicht':
    'Without sensors the ship is blind: a sensor module is mandatory',
  'Ohne Astromechdroiden keine Waffen: der Astromechdroide ist Pflicht':
    'No weapons without astromech droids: the astromech droid is mandatory',
  'Reaktor überlastet: die Module brauchen {{0}} %, der Reaktor liefert {{1}} %':
    'Reactor overloaded: the modules need {{0}}%, the reactor delivers {{1}}%',
  '{{0}} braucht ein Modul in jedem Platz: {{1}} ist leer':
    '{{0:t}} needs a module in every slot: {{1:t}} is empty',
  'Schiff aufgenommen': 'Ship taken aboard',
  'Shuttle aufgenommen': 'Shuttle taken aboard',
  'Shuttle gelandet': 'Shuttle landed',
  'Nicht genug freie Crew': 'Not enough free crew',
  'Keine Änderung': 'No change',
  'Schiff ist nicht an der Station angedockt': 'Ship is not docked at the station',
  'Von fremden Schiffen können keine Shuttles entnommen werden':
    'No shuttles can be removed from foreign ships',
  'Die Station {{0}} transferiert Shuttles\n{{1}}': 'The station {{0}} is transferring shuttles\n{{1:t}}',
  'Ungültige Shuttle-Ware oder Menge': 'Invalid shuttle good or amount',
  'Shuttleplätze sind belegt': 'Shuttle slots are taken',
  'Nicht genug Shuttles im Quelllager': 'Not enough shuttles in the source storage',
  ' auf {{0}}': ' on {{0:t}}',
  'Diese Ware ist kein startbares Shuttle': 'This good is not a launchable shuttle',
  'Kein Shuttle im Lager': 'No shuttle in storage',
  'Wird gerade umgerüstet': 'Is being refitted right now',
  '{{0}} wird gerade umgerüstet': '{{0:t}} is being refitted right now',
  'Dieses Schiff steht nicht mehr im Hangar': 'This ship is no longer in the hangar',
  '{{0}} ist ein gelandetes Schiff und keine Fracht. Starte es zuerst':
    '{{0}} is a landed ship, not freight. Launch it first',
  '{{0}} wurde gestartet.': '{{0}} was launched.',
  'Ein Shuttle kann sich nicht selbst aufnehmen': 'A shuttle cannot take itself aboard',
  '{{0}} wurde aufgenommen.': '{{0}} was taken aboard.',
  'Auf {{0}} gelandet.': 'Landed on {{0}}.',
  'Tarnung ist aktiviert': 'Cloak is activated',
  'Schilde sind aktiviert': 'Shields are activated',
  'Hyperantrieb ist aktiviert': 'Hyperdrive is activated',
  'Schiffshangar kühlt ab': 'Ship hangar is cooling down',
  'Keine Shuttleplätze': 'No shuttle slots',
  'Ziel ist kein Shuttle': 'Target is not a shuttle',
  'Shuttle ist nicht am selben Feld': 'Shuttle is not on the same field',
  'Shuttle ist an einer anderen Station angedockt': 'Shuttle is docked at another station',
  'Schiffshangar ist belegt': 'Ship hangar is occupied',
  'Nicht genug Lagerraum': 'Not enough storage space',
  'Shuttle ist nicht einsatzbereit': 'Shuttle is not operational',
  'Shuttle muss Schilde, Hyperantrieb und Tarnung deaktivieren':
    'Shuttle must deactivate shields, hyperdrive and cloak',
  'Shuttle muss seine Flotte verlassen': 'Shuttle must leave its fleet',
  'Shuttle ist an einen Traktorstrahl gebunden': 'Shuttle is bound to a tractor beam',
  'Shuttle hat einen laufenden Systemauftrag': 'Shuttle has a running system job',
  'Schiff ist kein Shuttle': 'Ship is not a shuttle',
  'Shuttle ist nicht im Kolonieorbit': 'Shuttle is not in colony orbit',
  'Shuttle muss zuerst abdocken': 'Shuttle must undock first',
  'Aktiver Landeplatz erforderlich': 'Active landing pad required',
  'Nicht genug Crewplätze auf der Kolonie': 'Not enough crew quarters on the colony',
  'Nicht genug Kolonielager frei': 'Not enough free colony storage',
  'Shuttle-Zustand ist gesperrt; bitte erneut versuchen': 'Shuttle state is locked; please try again',
  'Dieser Rumpf ist nicht für die Signaturmaskierung bekannt oder geeignet':
    'This hull is unknown or unsuitable for signature masking',
  'Es werden {{0}} Energie benötigt': '{{0}} energy is required',
  'Dieses Schiff kann seine Signatur derzeit nicht maskieren':
    'This ship cannot mask its signature at the moment',
  'Signaturmaskierung ist nur im Galaxieraum möglich': 'Signature masking is only possible in galaxy space',
  'Ein aktiver intakter Hyperantrieb ist erforderlich': 'An active intact hyperdrive is required',
  '{{0}} konnte nicht aktiviert werden: {{1}}': '{{0:t}} could not be activated: {{1:t}}',
  'Nicht genügend Energie zum Wechsel der Alarmstufe': 'Not enough energy to change the alert level',
  '{{0}} bereits aktiviert': '{{0:t}} already activated',
  'Nicht ausreichend Crew': 'Not enough crew',
  'Der Hyperantrieb ist beschädigt': 'The hyperdrive is damaged',
  'Keine Energie für die Übernahme': 'No energy available for the takeover',
  'Nicht ausreichend Crew zum Wechsel der Alarmstufe': 'Not enough crew to change the alert level',
  'Tarnung verhindert den Wechsel zu Alarm Rot': 'Decloak before switching to Red Alert',
  'Alarm Gelb erfordert einen Bordcomputer': 'Yellow Alert requires an onboard computer',
  'Bitte die zugehörige Systemaktion verwenden': 'Please use the dedicated action for this system',
  'Dieses System wird automatisch gesteuert': 'This system is controlled automatically',
  'Der Peilsender verfolgt noch ein Ziel': 'The tracking device is still tracking a target',
  'Keine Torpedos vorhanden': 'No torpedoes available',
  'Kein funktionsfähiger Reaktor': 'No operational reactor',
  'Subraumfeldsensoren sind aktiviert': 'Subspace field sensors are active',
  'Laufende Reparatur oder Umrüstung abgebrochen': 'Repair or retrofit in progress cancelled',
  'Schildemitter sind erschöpft': 'Shield emitters are exhausted',
  'Schildstörung am Feld': 'Shield disruption on the field',
  'Noch keine Kolonie kolonisiert': 'No colony colonized yet',
  'Nahbereichssensoren im Cooldown': 'Short-range sensors on cooldown',
  'Nicht genügend Energie': 'Not enough energy',
  'Alarmstufe auf {{0}} geändert': 'Alert level changed to {{0:t}}',
  'Truppenquartiere': 'Troop Quarters',
  'Ungültiges Ziel': 'Invalid target',
  'Das Schiff wurde bei dem Angriff zerstört': 'The ship was destroyed in the attack',
  'Das Ziel wurde bei dem Angriff zerstört': 'The target was destroyed in the attack',
  'Eigene Schiffe können nicht geentert werden': 'You cannot board your own ships',
  'Nur Schiffe können geentert werden': 'Only ships can be boarded',
  'NPC-Schiffe können nicht geentert werden': 'NPC ships cannot be boarded',
  'Entern nicht möglich': 'Boarding not possible',
  'Keine einsatzfähigen Truppenquartiere vorhanden': 'No operational troop quarters available',
  'Aktion nicht möglich, keine Crew vorhanden!': 'Action not possible, no crew available!',
  'Das Ziel hat keine Crew': 'The target has no crew',
  'Nicht genügend Ansehen vorhanden, benötigt wird: {{0}}': 'Not enough prestige available, required: {{0}}',
  '-{{0}} Ansehen für einen Enterversuch auf die {{1}}': '-{{0}} prestige for an attempt to board the {{1}}',
  'Der Enterversuch ist gescheitert': 'The boarding attempt failed',
  'Die Crew der {{0}} wurde getötet. Übernahme kann nun erfolgen.':
    'The crew of the {{0}} was killed. The takeover can now take place.',
  'Es leben noch {{0}} Crewman auf der {{1}}.': '{{0}} crewmen are still alive on the {{1}}.',
  '{{0}} {{1}} des Spielers {{2}} von der {{3}} wurde im Kampf getötet.':
    '{{0:t}} {{1}} of player {{2}} from the {{3}} was killed in battle.',
  'Nachricht muss 1 bis 1000 Zeichen enthalten': 'Message must be 1 to 1000 characters long',
  'Empfänger nicht verfügbar': 'Recipient not available',
  'Empfänger befindet sich nicht auf diesem Feld': 'Recipient is not on this field',
  'Nachrichten sind im Hyperraum nicht möglich': 'Messages are not possible in hyperspace',
  'Nachricht nicht möglich': 'Message not possible',
  'Der Rundruf muss 1 bis 1000 Zeichen enthalten': 'The broadcast must be 1 to 1000 characters long',
  'Rundruf zu häufig, bitte später erneut versuchen': 'Too many broadcasts, please try again later',
  'Broadcast von {{0}}:\n{{1}}': 'Broadcast from {{0}}:\n{{1}}',
  'Der Logbucheintrag muss 1 bis 5000 Zeichen enthalten': 'The log entry must be 1 to 5000 characters long',
  'Logbucheintrag nicht gefunden': 'Log entry not found',
  'Der Notruf muss 1 bis 250 Zeichen enthalten': 'The distress call must be 1 to 250 characters long',
  'Notruf bereits aktiv': 'Distress call already active',
  'System {{0}} [{{1}},{{2}}]': 'System {{0}} [{{1}},{{2}}]',
  'Die Kolonie befindet sich nicht auf diesem Feld': 'The colony is not on this field',
  'Unbekannter Sektor': 'Unknown sector',
  'Crew {{0}}': 'Crew {{0}}',
  'Unbekannte Crewposition': 'Unknown crew position',
  'Diese Crewposition ist voll besetzt': 'This crew position is fully staffed',
  'Der Crewname fehlt': 'The crew name is missing',
  'Der Crewname ist zu lang': 'The crew name is too long',
  'Navigationscomputer': 'Navicomputer',
  'Spezialsysteme': 'Special systems',
  '- Projektil hat Schilde durchdrungen!': '- Projectile penetrated the shields!',
  '-- Das Schiff wurde kampfunfähig gemacht': '-- The ship was disabled',
  '- Hüllenschaden: {{0}}': '- Hull damage: {{0}}',
  '- Kritischer Hüllen-Treffer verursacht {{0}}% Systemschaden':
    '- Critical hull hit causes {{0}}% system damage',
  '- Kritischer Hüllen-Treffer zerstört System: {{0}}': '- Critical hull hit destroys system: {{0:t}}',
  '- Folgendes System wurde beschädigt: {{0}}': '- The following system was damaged: {{0:t}}',
  '- Der Schaden zerstört folgendes System: {{0}}': '- The damage destroys the following system: {{0:t}}',
  'Die {{0}} ({{1}})': 'The {{0}} ({{1:t}})',
  '{{0}} wurde in Sektor {{1}} von der {{2}} zerstört': '{{0:t}} was destroyed in sector {{1}} by the {{2}}',
  '{{0}} wurde beim Einflug in Sektor {{1}} zerstört': '{{0:t}} was destroyed when entering sector {{1}}',
  '{{0}} wurde bei einem Fluchtversuch in Sektor {{1}} zerstört':
    '{{0:t}} was destroyed during an escape attempt in sector {{1}}',
  '{{0}} hat sich in Sektor {{1}} selbst zerstört': '{{0:t}} self-destructed in sector {{1}}',
  '{{0}} wurde beim Einflug in Sektor {{1}} durch die Anomalie {{2}} zerstört':
    '{{0:t}} was destroyed by the anomaly {{2:t}} when entering sector {{1}}',
  'Der Selbstzerstörungscode war fehlerhaft': 'The self-destruct code was incorrect',
  'Für die Selbstzerstörung muss mindestens ein Crewmitglied an Bord sein':
    'At least one crew member must be aboard for the self-destruct',
  '[b][color=red]{{0}}[/color][/b] Ansehen erhalten für die Selbstzerstörung von: {{1}}':
    'Received [b][color=red]{{0}}[/color][/b] prestige for the self-destruct of: {{1:t}}',
  '{{0}} Ansehen erhalten für die Selbstzerstörung von: {{1}}':
    'Received {{0}} prestige for the self-destruct of: {{1:t}}',
  'Selbstzerstörung ausgeführt': 'Self-destruct carried out',
  '{{0}} Ansehen erhalten für die Zerstörung von: {{1}}': 'Received {{0}} prestige for destroying: {{1:t}}',
  '[b][color=red]{{0}}[/color][/b] Ansehen erhalten für die Zerstörung von: {{1}}':
    'Received [b][color=red]{{0}}[/color][/b] prestige for destroying: {{1:t}}',
  'Im Kampf zerstört': 'Destroyed in battle',
  'Durch Feldschaden zerstört': 'Destroyed by field damage',
  'Durch eine Anomalie zerstört': 'Destroyed by an anomaly',
  ', da das Schiff zerstört wurde': ', because the ship was destroyed',
  'Die im Traktorstrahl der {{0}} befindliche {{1}} wurde zerstört':
    'The {{1}} held in the tractor beam of the {{0}} was destroyed',
  'Die {{0}} wurde von der {{1}} abgedockt': 'The {{0}} was undocked by the {{1}}',
  'Das Schiff ist nicht an dieser Station angedockt': 'The ship is not docked at this station',
  'Die {{0}} wurde erfolgreich abgedockt': 'The {{0}} was undocked successfully',
  'Alle {{0}} Schiffe wurden erfolgreich abgedockt': 'All {{0}} ships were undocked successfully',
  'Die Station hält kein Schiff im Traktorstrahl': 'The station is not holding a ship in its tractor beam',
  'Zum Andocken wird 1 Energie benötigt': 'Docking requires 1 energy',
  'Zurzeit sind alle Dockplätze belegt': 'All docking slots are taken at the moment',
  'Aktion nicht möglich. Das Ziel befindet sich in einer Flotte.':
    'Action not possible. The target is in a fleet.',
  'Aktion nicht möglich. Das Ziel ist nicht auf Alarm Grün.':
    'Action not possible. The target is not on green alert.',
  'Andockvorgang abgeschlossen': 'Docking completed',
  'Die {{0}} wurde per Traktorstrahl an der Station {{1}} angedockt':
    'The {{0}} was docked at the station {{1}} by tractor beam',
  'Das Andocken oder Abdocken': 'Docking or undocking',
  'Ziel ist keine Station': 'Target is not a station',
  'Nur Schiffe können andocken': 'Only ships can dock',
  'Die Station ist nicht bereit': 'The station is not ready',
  'Flottenbefehl ausgeführt: Andocken an {{0}}': 'Fleet command carried out: docking with {{0}}',
  'Das Schiff ist bereits angedockt': 'The ship is already docked',
  'Das Schiff ist bereits an einer anderen Station angedockt':
    'The ship is already docked at another station',
  'Die Flotte befindet sich nicht am Feld der Station': 'The fleet is not on the station\'s field',
  'Aktion nicht möglich. Die Station hat die Schilde aktiviert':
    'Action not possible. The station has activated its shields',
  'Station aktiviert Andockleitsystem zur Flotte: {{0}}':
    'Station activates docking control for the fleet: {{0}}',
  'Es sind alle Dockplätze belegt': 'All docking slots are taken',
  '{{0}}Nicht genügend Energie vorhanden': '{{0}}Not enough energy available',
  'Das Schiff ist getarnt': 'The ship is cloaked',
  'Nur eigene Schiffe können andocken': 'Only your own ships can dock',
  'Das Schiff ist nicht bereit zum Andocken': 'The ship is not ready to dock',
  'Das Schiff befindet sich nicht am Feld der Station': 'The ship is not on the station\'s field',
  'Andocken nicht möglich': 'Docking not possible',
  'Die Reparatur wurde abgebrochen': 'The repair was cancelled',
  'Die Umrüstung wurde abgebrochen': 'The refit was cancelled',
  'Das Schiff ist nicht angedockt': 'The ship is not docked',
  'der Station': 'the station',
  'Zum Abdocken wird 1 Energie benötigt': 'Undocking requires 1 energy',
  'Abdockvorgang abgeschlossen': 'Undocking completed',
  'Nicht genügend Energie vorhanden': 'Not enough energy available',
  'Flottenbefehl ausgeführt: Abdocken von {{0}}': 'Fleet command carried out: undocking from {{0:t}}',
  'Hypermaterie-Transferkoppler': 'Hypermatter Transfer Coupler',
  'Die Menge muss eine positive ganze Zahl oder MAX sein':
    'The amount must be a positive whole number or MAX',
  'Nicht genug Reaktorladung oder Treibstoff im Lagerraum': 'Not enough reactor charge or fuel in storage',
  'Es wurden keine Schiffe ausgewählt': 'No ships were selected',
  'Ungültige Transferauswahl': 'Invalid transfer selection',
  'Keine Reaktorladung übertragen': 'No reactor charge transferred',
  'Die {{0}} hat in Sektor {{1}} den Reaktor der {{2}} aufgeladen':
    'The {{0}} charged the reactor of the {{2}} in sector {{1}}',
  '{{0}} Reaktorladung übertragen': '{{0}} reactor charge transferred',
  'Hyperantriebs-Notladegerät ist nicht verfügbar': 'Hyperdrive Emergency Charger is not available',
  'Hyperantriebs-Notladegerät ist noch nicht bereit': 'Hyperdrive Emergency Charger is not ready yet',
  'Nicht genügend Energiekapazität': 'Not enough energy capacity',
  'Nicht genügend Batterieladung': 'Not enough battery charge',
  'Dieses Schiff verfügt über keinen einsatzbereiten Hypermaterie-Transferkoppler':
    'This ship has no operational Hypermatter Transfer Coupler',
  'Hyperantrieb und Schilde müssen deaktiviert sein': 'Hyperdrive and shields must be deactivated',
  'Keine Reaktorladung vorhanden': 'No reactor charge available',
  'Nichts zu transferieren': 'Nothing to transfer',
  'Ein Schiff im Hangar muss zuerst gestartet werden': 'A ship in a hangar must be launched first',
  'Standby muss vor {{0}} beendet werden': 'Standby must be ended before {{0:t}}',
  'Reparaturen erfordern Alarmstufe Grün': 'Repairs require green alert',
  'Eine Reparatur läuft bereits': 'A repair is already in progress',
  'Während der Kartographie-Finalisierung ist keine Reparatur möglich':
    'No repair is possible while the cartography is being finalized',
  'Dieses System benötigt keine Eigenreparatur': 'This system does not need an onboard repair',
  'Nicht genügend Reparaturteile im Lager': 'Not enough repair parts in storage',
  'Die Reparatur der {{0}} wurde wegen unzureichender Crew abgebrochen.':
    'The repair of the {{0}} was cancelled because of insufficient crew.',
  'Die Crew der {{0}} hat das Zielsystem auf {{1}} % repariert.':
    'The crew of the {{0}} repaired the target system to {{1}}%.',
  'Der Reparaturversuch auf der {{0}} brachte keine Verbesserung.':
    'The repair attempt on the {{0}} brought no improvement.',
  '{{0}} der {{1}} hat die laufende Reparatur abgebrochen. Die eingesetzten Teile wurden zurückerstattet.':
    '{{0:t}} of the {{1}} cancelled the running repair. The parts used were refunded.',
  'Modul fehlt': 'Module missing',
  'Modul nicht gefunden': 'Module not found',
  'Cooldown noch {{0}} Min.': 'Cooldown for {{0}} more min.',
  'Cooldown {{0}}': 'Cooldown {{0}}',
  'System nicht verfügbar': 'System not available',
  'System zerstört': 'System destroyed',
  'einem Scan': 'a scan',
  'Ein zerstörtes Schiff kann nicht scannen': 'A destroyed ship cannot scan',
  'Schiff hat kein aktuelles Feld': 'Ship has no current field',
  'Gravitationswellenscanner ist nicht aktiv': 'Gravitational wave scanner is not active',
  'Nicht genügend Energie vorhanden ({{0}} benötigt)': 'Not enough energy available ({{0}} required)',
  'Zielfeld nicht gefunden': 'Target field not found',
  'Die Systemkarte ist nur außerhalb eines Systems verfügbar':
    'The system map is only available outside of a system',
  'Auf dem Feld liegt kein Sternensystem': 'There is no star system on the field',
  'Nur eine Sensorphalanx kann Sensorscans durchführen': 'Only a Sensor Phalanx can carry out sensor scans',
  'Langstreckensensoren sind nicht aktiv': 'Long-range sensors are not active',
  'Langstreckensensoren sind zerstört': 'Long-range sensors are destroyed',
  'Station hat kein aktuelles Feld': 'Station has no current field',
  'Zielfeld liegt außerhalb der Sensorreichweite': 'Target field is outside of sensor range',
  'Aktuelles Feld nicht gefunden': 'Current field not found',
  'Subraumfeldsensoren sind nicht betriebsbereit': 'Subspace field sensors are not operational',
  'Matrixsensoren sind nicht betriebsbereit': 'Matrix sensors are not operational',
  'Es wird 100 Energie für die Analyse benötigt': 'The analysis requires 100 energy',
  'Subraumspur nicht gefunden': 'Subspace trail not found',
  'Systemfeldscan erfordert ein Sternensystem': 'System field scan requires a star system',
  'Systemfeld nicht gefunden': 'System field not found',
  '{{0}} sind nicht aktiv': '{{0:t}} are not active',
  '{{0}} ist zerstört': '{{0:t}} is destroyed',
  'Für einen Oberflächenscan muss sich das Schiff in einem System befinden':
    'The ship must be in a system for a surface scan',
  'Matrixsensoren-Modul erforderlich': 'Matrix sensor module required',
  'Himmelskörper nicht gefunden': 'Celestial body not found',
  'Der Himmelskörper befindet sich nicht im aktuellen System':
    'The celestial body is not in the current system',
  'Der Himmelskörper hat keine scanbare Oberfläche': 'The celestial body has no scannable surface',
  'Der Himmelskörper liegt außerhalb der Sensorreichweite': 'The celestial body is outside of sensor range',
  'Für einen Kolonie-Scan muss sich das Schiff in einem System befinden':
    'The ship must be in a system for a colony scan',
  'Die Kolonie befindet sich nicht im aktuellen System': 'The colony is not in the current system',
  'Für einen Kolonie-Scan muss das Schiff die Kolonie umkreisen':
    'The ship must orbit the colony for a colony scan',
  'Kolonie-Scan nicht gefunden': 'Colony scan not found',
  'Schilde regeneriert: +{{0}}': 'Shields regenerated: +{{0}}',
  'Crewtransport-Modul': 'Crew Transport Module',
  'Ein beteiligtes Schiff ist bereits in einer Übernahme': 'A ship involved is already part of a takeover',
  'Nicht genug Ansehen': 'Not enough prestige',
  'Übernahme von {{0}} gestartet': 'Takeover of {{0}} started',
  'Die {{0}} von Spieler {{1}} hat mit der Übernahme der {{2}} begonnen.\n{{3}}\nÜbernahme erfolgt in {{4}} Runden.':
    'The {{0}} of player {{1}} has begun to take over the {{2}}.\n{{3:t}}\nThe takeover takes place in {{4}} rounds.',
  'Die Flotte wurde daher verlassen.\n': 'It therefore left the fleet.\n',
  'Keine laufende Übernahme': 'No takeover in progress',
  'Die Übernahme der {{0}} durch die {{1}} erfolgt in {{2}} Runde(n).':
    'The takeover of the {{0}} by the {{1}} takes place in {{2}} round(s).',
  'Die {{0}} ({{1}}) von Spieler {{2}} wurde in Sektor {{3}} durch {{4}} übernommen':
    'The {{0}} ({{1:t}}) of player {{2}} was taken over by {{4}} in sector {{3}}',
  'Die {{0}} wurde von Spieler {{1}} übernommen': 'The {{0}} was taken over by player {{1}}',
  'Die {{0}} von Spieler {{1}} wurde übernommen': 'The {{0}} of player {{1}} was taken over',
  'Nur fremde Schiffe können übernommen werden': 'Only foreign ships can be taken over',
  'Schiffe im Hangar können nicht übernommen werden': 'Ships in a hangar cannot be taken over',
  'Ziel muss sich auf demselben Feld befinden': 'Target must be on the same field',
  'Beide Schiffe müssen stillstehen': 'Both ships must be stationary',
  'Das Zielschiff ist bemannt': 'The target ship is crewed',
  'NPC-Schiffe können nicht übernommen werden': 'NPC ships cannot be taken over',
  'Der Spieler befindet sich im Urlaubsmodus': 'The player is in vacation mode',
  'Die Übernahme der {{0}} wurde abgebrochen{{1}}. Das eingesetzte Ansehen wurde erstattet.':
    'The takeover of the {{0}} was cancelled{{1:t}}. The prestige used was refunded.',
  'Abgebrochene Schiffsübernahme erstattet': 'Cancelled ship takeover refunded',
  'Das Torpedolager des Wracks ist nicht zugänglich': 'The wreck\'s torpedo storage is not accessible',
  'Torpedotransportmodul': 'Torpedo Transport Module',
  'Dieser Torpedotyp ist mit der Schiffsklasse nicht kompatibel':
    'This torpedo type is not compatible with the ship class',
  'Die Menge muss positiv sein': 'The amount must be positive',
  'Nicht genügend Torpedokapazität': 'Not enough torpedo capacity',
  'Dieses Schiff kann keine Torpedos tragen': 'This ship cannot carry torpedoes',
  'Torpedo nicht geladen': 'Torpedo not loaded',
  'Peilsender nicht verfügbar': 'Tracking device not available',
  'Es wird bereits ein Ziel verfolgt': 'A target is already being tracked',
  'Peilsender zerstört': 'Tracking device destroyed',
  'Peilsender kühlt noch ab': 'Tracking device is still cooling down',
  'Peilsender benötigt aktive intakte Kurz- und Langstreckensensoren':
    'Tracking device requires active intact short- and long-range sensors',
  'Ziel wird nicht verfolgt': 'Target is not being tracked',
  'Die {{0}} wurde in Sektor {{1}} vom Traktorstrahl der {{2}} erfasst':
    'The {{0}} was caught in sector {{1}} by the tractor beam of the {{2}}',
  'Der Traktorstrahl wurde auf die {{0}} gerichtet': 'The tractor beam was aimed at the {{0}}',
  'Das Ziel kann nicht erfasst werden': 'The target cannot be locked on',
  'Das Ziel befindet sich nicht am selben Feld': 'The target is not on the same field',
  'Traktorstrahl nur zwischen einsatzbereiten Schiffen möglich':
    'Tractor beam only possible between operational ships',
  'Ein beteiligtes Schiff verwendet bereits einen Traktorstrahl':
    'A ship involved is already using a tractor beam',
  'Kein Traktorstrahl installiert': 'No tractor beam installed',
  'Der Traktorstrahl wurde bei dem Angriff zerstört': 'The tractor beam was destroyed in the attack',
  'Traktorstrahl zerstört': 'Tractor beam destroyed',
  'die Tarnung aktiviert ist': 'the cloak is activated',
  'die Schilde aktiviert sind': 'the shields are activated',
  'das Schiff angedockt ist': 'the ship is docked',
  'das Schiff selbst von dem Traktorstrahl der {{0}} erfasst ist':
    'the ship itself is caught in the tractor beam of the {{0}}',
  '{{0}}: System Traktorstrahl konnte nicht aktiviert werden, weil {{1}}':
    '{{0}}: the tractor beam could not be activated because {{1:t}}',
  'Die {{0}} kann aufgrund der aktiven Schilde nicht erfasst werden':
    'The {{0}} cannot be locked on because its shields are active',
  'Nicht genug Energie für den Traktorstrahl': 'Not enough energy for the tractor beam',
  'Das Schiff wird nicht festgehalten': 'The ship is not being held',
  'Nicht genug Energie für Fluchtversuch (20 benötigt)':
    'Not enough energy for an escape attempt (20 required)',
  'Deflektorschilde sind nicht funktionsfähig': 'Deflector shields are not functional',
  'Der Fluchtversuch ist gelungen': 'The escape attempt succeeded',
  'Der Fluchtversuch ist fehlgeschlagen: Schilde {{0}} % beschädigt':
    'The escape attempt failed: shields damaged by {{0}}%',
  'Der Fluchtversuch ist fehlgeschlagen: Hülle {{0}} beschädigt':
    'The escape attempt failed: hull damaged by {{0}}',
  'Bei dem Fluchtversuch der {{0}} wurde der Traktorstrahl der {{1}} in Sektor {{2}} zerstört':
    'During the escape attempt of the {{0}} the tractor beam of the {{1}} was destroyed in sector {{2}}',
  'Die {{0}} wurde beim Fluchtversuch zerstört': 'The {{0}} was destroyed during the escape attempt',
  'Der Fluchtversuch der {{0}} ist gescheitert': 'The escape attempt of the {{0}} failed',
  'Torpedo Typ {{0}}': 'Torpedo type {{0}}',
  'Standby muss vor dem Flug beendet werden': 'Standby must be ended before the flight',
  'Standby muss vor einem Scan beendet werden': 'Standby must be ended before a scan',
  'Standby muss vor einem Angriff beendet werden': 'Standby must be ended before an attack',
  'Kartographie-Finalisierung erfordert ein Sternensystem oder eine Region':
    'Finalizing cartography requires a star system or a region',
  'Kartographie-Finalisierung ist in Bereitschaft nicht möglich':
    'Finalizing cartography is not possible in standby',
  'Kartographie-Finalisierung erfordert ein untätiges Schiff': 'Finalizing cartography requires an idle ship',
  'Die Finalisierung der Systemkartographie hat begonnen.': 'Finalizing the system cartography has begun.',
  'Die Finalisierung der Regionskartographie hat begonnen.': 'Finalizing the region cartography has begun.',
  'Kartographieplanung erfordert ein Sternensystem oder eine Region':
    'Planning cartography requires a star system or a region',
  'Das Sternensystem wurde bereits kartographiert': 'The star system has already been charted',
  'Die Region wurde bereits persönlich entdeckt': 'You have already discovered this region yourself',
  'Kartographie benötigt ein aktives intaktes Astrometrie-Labor sowie Kurz- und Langstreckensensoren':
    'Cartography requires an active intact astrometrics laboratory as well as short- and long-range sensors',
  'Nicht genug Crew für die Kartographie': 'Not enough crew for cartography',
  'Kartographieplan besteht bereits': 'Cartography plan already exists',
  'Die Kartographie kann nicht geplant werden': 'The cartography cannot be planned',
  'Ionensturm oder Subraumellipse am Ort': 'Ion storm or subspace ellipse at the location',
  'Die Kolonisierungssphäre ist ein passives System': 'The colonization sphere is a passive system',
  'Der Schiffshangar ist ein passives System': 'The ship hangar is a passive system',
  'Kooperationsuplink {{0}}': 'Cooperation uplink {{0:t}}',
  'Bitte das Raffinerie-Fenster verwenden': 'Please use the refinery window',
  'Bitte das Ressourcensammel-Fenster verwenden': 'Please use the resource collection window',
  'Unbekanntes System: {{0}}': 'Unknown system: {{0}}',
  'Der Transferblocker ist ein dauerhaft aktives Stationssystem':
    'The transfer blocker is a permanently active station system',
  'Transferblocker benötigt ein Energiesystem': 'Transfer blocker requires an energy system',
  'Der Tarnfeld-Generator ist dem Galaktischen Imperium vorbehalten':
    'The cloaking field generator is reserved for the Galactic Empire',
  '{{0}} kann nicht aktiviert werden, solange die Tarnung aktiviert ist':
    '{{0:t}} cannot be activated while the cloak is activated',
  '{{0}}: System {{1}} konnte nicht aktiviert werden, weil die Alarmstufe Grün ist':
    '{{0}}: {{1:t}} could not be activated because the alert level is green',
  'Die Tarnung kann nicht aktiviert werden, {{0}}': 'The cloak cannot be activated {{0:t}}',
  'Matrixsensoren sind ein passives System': 'Matrix sensors are a passive system',
  'Astrometrie-Labor benötigt aktive intakte Kurz- und Langstreckensensoren':
    'Astrometrics laboratory requires active intact short- and long-range sensors',
  'Der Hyperantrieb kann nur außerhalb eines Sternensystems aktiviert werden':
    'The hyperdrive can only be activated outside of a star system',
  'Zur Aktivierung der Nahbereichssensoren wird eine Kolonie benötigt':
    'A colony is required to activate the short-range sensors',
  'Nahbereichssensoren können bei Alarmstufe Rot nicht deaktiviert werden':
    'Short-range sensors cannot be deactivated on red alert',
  'Die Kartographie-Finalisierung wurde wegen der Deaktivierung eines erforderlichen Systems abgebrochen.':
    'Finalizing the cartography was aborted because a required system was deactivated.',
  'weil Alarmstufe Rot ist': 'because of red alert',
  'weil das Feld den Einsatz der Tarnvorrichtung verhindert':
    'because the field prevents the use of the cloaking device',
  'Die Reaktorverteilung muss zwischen 0 und 100 liegen':
    'The reactor distribution must be between 0 and 100',
  'Verteilung: Energie {{0}}% / Hyperantrieb {{1}}% (Übertrag {{2}})':
    'Distribution: energy {{0}}% / hyperdrive {{1}}% (carryover {{2:t}})',
  'Energie {{0}}, Hyperantrieb {{1}}, Batterie {{2}}': 'Energy {{0}}, hyperdrive {{1}}, battery {{2}}',
  'Nicht genügend Crew, um {{0}} zu aktivieren: benötigt {{1}}, vorhanden {{2}}':
    'Not enough crew to activate {{0:t}}: {{1}} required, {{2}} available',
  'Ebene {{0}}': 'Layer {{0}}',
  'Kartenebene nicht gefunden': 'Map layer not found',
  'Ziel außerhalb der Karte. Kartengröße: {{0}}x{{1}}':
    'Destination outside of the map. Map size: {{0}}x{{1}}',
  'Das Ziel-Galaxiefeld existiert nicht': 'The target galaxy field does not exist',
  'Das Ziel-Galaxiefeld ist nicht passierbar': 'The target galaxy field is impassable',
  'Kompatiblen Torpedotyp wählen': 'Choose a compatible torpedo type',
  'Unbekannter Schiffsslot: {{0}}': 'Unknown ship slot: {{0}}',
  '{{0}} passt nicht in {{1}}': '{{0:t}} does not fit into {{1:t}}',
  'Das Schiff ist bereits in einer Flotte': 'The ship is already in a fleet',
  'Zerstörte Schiffe können keiner Flotte beitreten': 'Destroyed ships cannot join a fleet',
  'Das Schiff ist nicht einsatzbereit': 'The ship is not operational',
  'Schiff und Flottenführer müssen sich auf demselben Feld befinden':
    'Ship and fleet leader must be on the same field',
  'Das Schiff ist in keiner Flotte': 'The ship is not in a fleet',
  'Der Flottenführer kann die Flotte nicht verlassen; löse sie auf oder übergib die Führung':
    'The fleet leader cannot leave the fleet; disband it or hand over the leadership',
  'Alarmstufe konnte nicht geändert werden': 'Alert level could not be changed',
  'Dieses System kann nicht flottenweit geschaltet werden':
    'This system cannot be switched for the whole fleet',
  'System konnte nicht geschaltet werden': 'System could not be switched',
  '{{0}}: Es sind maximal {{1}} Crew pro Flotte möglich': '{{0}}: at most {{1}} crew are possible per fleet',
  'Der neue Flottenführer ist kein Mitglied': 'The new fleet leader is not a member',
  'Flottenname': 'Fleet name',
  'Die {{0}} von Spieler {{1}} hat {{2}} {{3}} bei {{4}} gescannt.':
    'The {{0}} of player {{1}} scanned {{2:t}} {{3}} at {{4}}.',
  'deine Station': 'your station',
  'dein Schiff': 'your ship',
  'Bojen-Text muss 1 bis 60 Zeichen enthalten': 'Buoy text must be 1 to 60 characters long',
  'Schiff kann derzeit keine Boje setzen': 'Ship cannot place a buoy at the moment',
  'Keine nutzbare Torpedorampe vorhanden': 'No usable torpedo launcher available',
  'Maximal 16 aktive Bojen erlaubt': 'At most 16 active buoys allowed',
  'Keine Sondenboje geladen': 'No probe buoy loaded',
  'Schilde und Tarnung müssen deaktiviert sein': 'Shields and cloak must be deactivated',
  'Der Hyperantrieb muss deaktiviert sein': 'The hyperdrive must be deactivated',
  'Schiff kann derzeit keine Boje aufnehmen': 'Ship cannot pick up a buoy at the moment',
  'Boje nicht gefunden': 'Buoy not found',
  'Boje wurde bereits aufgenommen': 'Buoy has already been picked up',
  'Deine Boje "{{0}}" wurde von Schiff #{{1}} aufgenommen.':
    'Your buoy "{{0}}" was picked up by ship #{{1}}.',
  'Eigene Kolonie kann nicht angegriffen werden': 'You cannot attack your own colony',
  'Kolonie ist nicht feindlich': 'Colony is not hostile',
  'System {{0}}': 'System {{0}}',
  'Nahbereichssensoren sind nicht aktiv': 'Short-range sensors are not active',
  'Aktuelle Galaxieebene nicht gefunden': 'Current galaxy layer not found',
  'Kartographie der Region {{0}} abgeschlossen': 'Cartography of the region {{0:t}} completed',
  'Die Kartographie der Region {{0}} wurde erfolgreich abgeschlossen.':
    'The cartography of the region {{0:t}} was completed successfully.',
  '{{0}} wurde fertiggestellt.': '{{0}} was completed.',
  'Der Bau von {{0}} wurde wegen unzureichender angedockter Arbeitsdroiden pausiert.':
    'The construction of {{0}} was paused because not enough Work Droids are docked.',
  'Wegen Energiemangels abgeschaltet: {{0}}.': 'Switched off because of a lack of energy: {{0:t}}.',
  'Die Lebenserhaltung der {{0}} ist ausgefallen. {{1}} Crewmitglieder haben das Schiff in Rettungskapseln verlassen.':
    'The life support of the {{0}} has failed. {{1}} crew members left the ship in escape pods.',
  'Die Kartographie-Finalisierung wurde abgebrochen, weil das Schiff die Voraussetzungen nicht mehr erfüllt.':
    'Finalizing the cartography was aborted because the ship no longer meets the requirements.',
  'Kartographie eines Sternensystems abgeschlossen': 'Cartography of a star system completed',
  'Die Systemkartographie wurde erfolgreich abgeschlossen.':
    'The system cartography was completed successfully.',
  '{{0}} Ansehen erhalten für die Entdeckung des Stationsrumpfs „{{1}}“':
    'Received {{0}} prestige for discovering the station hull “{{1:t}}”',
  'In Wurmlöchern können keine Stationen errichtet werden': 'No stations can be built in wormholes',
  'In diesem Sektor kann keine Station errichtet werden': 'No station can be built in this sector',
  'Hier ist bereits eine Station errichtet': 'A station has already been built here',
  'Stationsklassen sind nicht verfügbar': 'Station classes are not available',
  'Dieses Konstrukt kann {{0}} errichtet werden': 'This construct can be built {{0:t}}',
  'Es können nur {{0}} Konstrukte errichtet werden': 'Only {{0}} constructs can be built',
  'Es werden {{0}} Arbeitsdroiden im Lager benötigt': '{{0}} Work Droids are required in storage',
  '{{0}} {{1}} werden benötigt': '{{0}} {{1:t}} are required',
  'Es wird insgesamt {{0}} Energie für den Start der {{1}} Arbeitsdroiden benötigt':
    'A total of {{0}} energy is required to launch the {{1}} Work Droids',
  'Nicht genügend Crew für den Start der {{0}} Arbeitsdroiden vorhanden, benötigt wird {{1}}':
    'Not enough crew to launch the {{0}} Work Droids, {{1}} required',
  'Stationsklasse gehört nicht zur eigenen Fraktion': 'Station class does not belong to your faction',
  'Stationsklasse ist nicht verfügbar': 'Station class is not available',
  'Diese Station kann {{0}} errichtet werden': 'This station can be built {{0:t}}',
  'An diesem Ort befindet sich bereits ein Handelsposten': 'There is already a trading post at this location',
  'Nicht genügend Arbeitsdroiden angedockt': 'Not enough Work Droids docked',
  'Nicht genügend {{0}} geladen': 'Not enough {{0:t}} loaded',
  '{{0}} im Bau': '{{0:t}} under construction',
  'Station ist nicht im Bau': 'Station is not under construction',
  'Konstrukt nicht gefunden': 'Construct not found',
  'Spezialmodul ist für diese Station nicht verfügbar': 'Special module is not available for this station',
  'überall': 'anywhere',
  'nur über einem System': 'only above a system',
  'nur innerhalb eines Systems': 'only inside a system',
  'nur außerhalb eines Systems': 'only outside of a system',
  'Schiff muss betriebsbereit sein': 'Ship must be operational',
  'Die Shuttle-Rampe ist zerstört': 'The shuttle ramp is destroyed',
  'Diese Station kann keine Schiffe reparieren': 'This station cannot repair ships',
  'Die Station hat nicht genug Crew': 'The station does not have enough crew',
  'Das Schiff kann nicht repariert werden': 'The ship cannot be repaired',
  'Das Schiff wird bereits repariert': 'The ship is already being repaired',
  'Das Schiff kartographiert derzeit und kann daher nicht repariert werden':
    'The ship is currently charting and therefore cannot be repaired',
  'Die {{0}} wurde bei {{1}} in die Reparaturwarteschlange aufgenommen.':
    'The {{0}} was added to the repair queue at {{1}}.',
  'Die {{0}} wird bei {{1}} repariert. Voraussichtliche Fertigstellung: {{2}}':
    'The {{0}} is being repaired at {{1}}. Estimated completion: {{2}}',
  'Das Schiff wurde zur Reparaturwarteschlange hinzugefügt': 'The ship was added to the repair queue',
  'Das Schiff wird repariert. Voraussichtliche Fertigstellung: {{0}}':
    'The ship is being repaired. Estimated completion: {{0}}',
  'Keine Reparatur für dieses Schiff': 'No repair for this ship',
  'Die Reparatur der {{0}} wurde abgebrochen.': 'The repair of the {{0}} was cancelled.',
  'Die Reparatur der {{0}} wurde abgebrochen': 'The repair of the {{0}} was cancelled',
  'Die Reparaturwarteschlange ist leer': 'The repair queue is empty',
  'Die Reparaturwarteschlange wurde reaktiviert': 'The repair queue was reactivated',
  'Die Station wird bereits repariert.': 'The station is already being repaired.',
  'Die Station ist nicht beschädigt': 'The station is not damaged',
  'Die Station wird repariert. Fertigstellung in {{0}} Ticks.':
    'The station is being repaired. Completion in {{0}} ticks.',
  'Die Reparatur der {{0}} wurde fertiggestellt.': 'The repair of the {{0}} was completed.',
  'Auf {{0}} fehlen Ersatzteile oder Systemkomponenten für die Reparatur der {{1}}. Die Warteschlange wurde angehalten.':
    '{{0}} lacks spare parts or system components for the repair of the {{1}}. The queue was stopped.',
  'Die Reparatur der {{0}} wurde bei {{1}} fertiggestellt.':
    'The repair of the {{0}} was completed at {{1}}.',
  'Zum Demontieren muss die Station unbemannt sein': 'The station must have no crew to be dismantled',
  'Station ist nicht bereit': 'Station is not ready',
  'Der Bestätigungscode war fehlerhaft': 'The confirmation code was incorrect',
  'Konstrukt wurde entfernt.': 'Construct was removed.',
  'Die Demontage hat begonnen und kann nicht abgebrochen werden.':
    'The dismantling has begun and cannot be aborted.',
  'Demontage pausiert: Station ist bemannt.': 'Dismantling paused: station is crewed.',
  'Demontage pausiert: {{0}}/{{1}} einsatzfähige Arbeitsdroiden angedockt.':
    'Dismantling paused: {{0}}/{{1}} operational Work Droids docked.',
  'Demontage abgeschlossen. {{0}}': 'Dismantling completed. {{0:t}}',
  'Module an {{0}}: {{1}}.': 'Modules to {{0}}: {{1:t}}.',
  'Keine Module zurückgegeben.': 'No modules returned.',
  'Diese Station kann keine Schiffe verwalten': 'This station cannot manage ships',
  'Die Station {{0}} versorgt die {{1}}: {{2}}': 'The station {{0}} supplies the {{1}}: {{2:t}}',
  'Shuttle-Management nicht verfügbar': 'Shuttle management not available',
  'Die automatische Ladung der Ersatzbatterie ist nun {{0}}':
    'Automatic charging of the backup battery is now {{0:t}}',
  'Nicht genug Waren im Stationslager': 'Not enough goods in the station storage',
  'In dieser Raumwerft wird bereits ein Schiff gebaut':
    'A ship is already being built in this Space Shipyard',
  'Diese Station ist keine Raumwerft': 'This station is not a Space Shipyard',
  'Diese Raumwerft wurde zerstört': 'This Space Shipyard was destroyed',
  'Sensorphalanx nicht gefunden': 'Sensor Phalanx not found',
  'Nicht genug Crew des Stationsbesitzers': 'Not enough crew of the station owner',
  'Keine fremde Crew an Bord': 'No foreign crew aboard',
  'Fremde Crew ist nur an einer Sensorphalanx mit Kooperationsuplink möglich':
    'Foreign crew is only possible at a Sensor Phalanx with a cooperation uplink',
  'Das Ziel verfügt über keinen intakten Kooperationsuplink': 'The target has no intact cooperation uplink',
  'Benötigte Andockerlaubnis wurde verweigert': 'Required docking permission was denied',
  'Pro fremdem Spieler ist ein Crewmitglied zugelassen': 'One crew member is allowed per foreign player',
  'Die drei Fremdspielerplätze sind belegt': 'The three places for other players are taken',
  'Crew kann von diesem fremden Schiff nicht abgezogen werden':
    'Crew cannot be withdrawn from this foreign ship',
  'Keine eigene Crew zum Transfer vorhanden': 'No own crew available for transfer',
  'Kooperationsuplink benötigt ein Energiesystem': 'Cooperation uplink requires an energy system',
  'Die {{0}} ist in Sektor {{1}} in den Kern einer Sonne geflogen und verglüht':
    'The {{0}} flew into the core of a sun in sector {{1}} and burned up',
  'Sonnenenergie: Hyperantrieb +{{0}}, Reaktor +{{1}}.': 'Solar energy: hyperdrive +{{0}}, reactor +{{1}}.',
  'befindet sich in der Korona einer Sonne.': 'is in the corona of a sun.',
  'Sonnenkorona': 'Solar corona',
  'Der auf die {{0}} gerichtete Traktorstrahl wurde in Sektor {{1}} deaktiviert':
    'The tractor beam aimed at the {{0}} was deactivated in sector {{1}}',
  'Du besitzt bereits einen Bauplan mit dieser Konfiguration':
    'You already have a build plan with this configuration',
  'Der Bauplan dieses Deals ist nicht mehr verfügbar': 'The build plan of this deal is no longer available',
  'Die Menge muss eine positive ganze Zahl sein': 'The amount must be a positive whole number',
  'Diese Ware kann nicht verladen werden': 'This good cannot be loaded',
  'Nicht genügend Waren in der Kolonie': 'Not enough goods in the colony',
  'Nicht genügend Lagerraum': 'Not enough storage space',
  'Es können maximal {{0}} Siedler aufgenommen werden': 'At most {{0}} settlers can be taken aboard',
  'Es können maximal {{0}} Siedler abgesetzt werden': 'At most {{0}} settlers can be dropped off',
  'Nur Personenfähren können Siedler transportieren': 'Only passenger shuttles can transport settlers',
  'Nicht genügend Fracht an Bord': 'Not enough cargo aboard',
  'Nicht genügend Lagerkapazität in der Kolonie': 'Not enough storage capacity in the colony',
  'Nicht genug Torpedos geladen': 'Not enough torpedoes loaded',
  'Ungültige Bergungsmenge': 'Invalid salvage amount',
  'Schiff oder Wrack nicht gefunden': 'Ship or wreck not found',
  'Bergung nicht möglich': 'Salvage not possible',
  'Nicht genügend bergbare Fracht': 'Not enough salvageable cargo',
  'Ungültige Waren oder Mengen': 'Invalid goods or amounts',
  'Wracklager ist nicht zugänglich': 'Wreck storage is not accessible',
  'Im Hyperraum können keine Waren entsorgt werden': 'Goods cannot be disposed of in hyperspace',
  '{{0}} Siedler entsorgt': '{{0}} settlers disposed of',
  'Ansehensverlust: {{0}}': 'Loss of prestige: {{0}}',
  'Es wurden keine Waren entsorgt.': 'No goods were disposed of.',
  'Das Lager des Wracks ist nicht zugänglich': 'The wreck\'s storage is not accessible',
  'Von diesem Schiff kannst du nichts holen': 'You cannot take anything from this ship',
  'Beide Schiffe müssen im Raum stehen': 'Both ships must be in space',
  'Schiffe müssen sich auf demselben Feld befinden': 'Ships must be on the same field',
  'Keine Schiffe ausgewählt': 'No ships selected',
  'Schiff doppelt ausgewählt': 'Ship selected twice',
  'Das Schiff befindet sich nicht auf einem Galaxiefeld': 'The ship is not on a galaxy field',
  'Wurmloch nicht verfügbar': 'Wormhole not available',
  'Das Schiff gehört dir nicht': 'The ship does not belong to you',
  'Die Schiffe müssen sich auf demselben Feld befinden': 'The ships must be on the same field',
  'Schiffsmodule nicht geladen': 'Ship modules not loaded',
  'Du hast keine Berechtigung um in das Wurmloch einzufliegen':
    'You do not have permission to enter the wormhole',
  'Du hast keine Berechtigung um das Wurmloch zu verlassen':
    'You do not have permission to leave the wormhole',
  'Ungültige Aktivierungsenergie': 'Invalid activation energy',
  'Kein passierbares Ziel': 'No passable destination',
  'Das Zielfeld ist nicht passierbar': 'The target field is impassable',
  'Nur das Flaggschiff der Flotte kann fliegen': 'Only the fleet\'s flagship can fly',
  'Traktorziel nicht gefunden': 'Tractor target not found',
  'Wurmloch durchflogen': 'Passed through the wormhole',
  'Passagezustand ist gesperrt; bitte erneut versuchen': 'Passage state is locked; please try again',
  'Für dieses Ziel existiert bereits eine Regel': 'There is already a rule for this target',
  'Wurmloch nicht gefunden': 'Wormhole not found',

  // starmap
  '{{0}} Ansehen erhalten für die Entdeckung des Planetentyps „{{1}}“':
    'Received {{0}} prestige for discovering the planet type “{{1:t}}”',
  'Unbekannter Einsatz': 'Unknown mission',
  'Keine Kriegsfraktion': 'Not a war faction',
  'Kein gültiges Frontziel': 'Not a valid front target',
  'Einsatz bereits gewertet oder Tageslimit erreicht': 'Mission already counted or daily limit reached',
  '{{0}} Ansehen erhalten für den Datenbankeintrag des Sternensystems „{{1}}“':
    'Received {{0}} prestige for the database entry of the star system “{{1}}”',
  'Unbekanntes Schiff': 'Unknown ship',
  'Du kennst jetzt ein Frontsystem im Galaktischen Bürgerkrieg. Im Lagezentrum siehst du die militärische Lage. Unter „Einsätze“ findest du deine Aufträge und einen kurzen Rundgang.':
    'You now know a front system in the Galactic Civil War. The Situation Room shows you the military situation. Under “Missions” you will find your orders and a short tour.',
  'Ziel nicht verfügbar': 'Target not available',
  'Einsatz bereits angenommen': 'Mission already accepted',
  'Versorgung derzeit nicht verfügbar': 'Supply currently not available',
  'Mit deinen angenommenen Aufträgen wärst du über {{0}} Punkten am Tag':
    'With your accepted orders you would exceed {{0}} points per day',
  'Im System ist kein Platz für ein Ziel': 'There is no room for a target in the system',
  'Kein offener Einsatz': 'No open mission',
  'Das Ziel ist verloren. Der Auftrag verfällt um 03:00 Uhr.':
    'The target is lost. The order expires at 03:00.',
  'Dieses Schiff nimmt keine Lieferung an': 'This ship does not accept deliveries',
  'Dieses Schiff nimmt nur {{0}} an': 'This ship only accepts {{0:t}}',
  'Es fehlen nur noch {{0}} {{1}}': 'Only {{0}} {{1:t}} are still missing',
  'Tageslimit deiner Fraktion in diesem System erreicht':
    'Your faction\'s daily limit in this system is reached',
  'Einsatz abgelaufen': 'Mission expired',
  '{{0}} Ansehen erhalten für einen Einsatz im Galaktischen Bürgerkrieg ({{1}})':
    'Received {{0}} prestige for a mission in the Galactic Civil War ({{1:t}})',
  '{{0}} {{1}} vollständig erkundet': '{{0}} {{1:t}} fully explored',
  'Ebenen': 'layers',
  'Ebene nicht gefunden': 'Layer not found',
  'Blauer Riese': 'Blue Giant',
  'Gelber Riese': 'Yellow Giant',
  'Orangener Riese': 'Orange Giant',
  'Roter Riese': 'Red Giant',
  'Blauer Überriese': 'Blue Supergiant',
  'Gelber Überriese': 'Yellow Supergiant',
  'Orangener Überriese': 'Orange Supergiant',
  'Roter Überriese': 'Red Supergiant',
  'Blauer Zwerg': 'Blue Dwarf',
  'Gelber Zwerg': 'Yellow Dwarf',
  'Orangener Zwerg': 'Orange Dwarf',
  'Roter Zwerg': 'Red Dwarf',
  'Schwarzes Loch ZO': 'Black Hole ZO',
  'Schwarzes Loch ZR': 'Black Hole ZR',
  'Schwarzes Loch ZL': 'Black Hole ZL',
  'Schwarzes Loch': 'Black Hole',
  'Neutronenstern': 'Neutron Star',
  'Asteroiden-System': 'Asteroid System',
  'Seltenes Tiefraum-System': 'Rare Deep Space System',
  'Binärsystem {{0}} - {{1}}': 'Binary System {{0:t}} - {{1:t}}',
  '{{0}} Ansehen erhalten für die Entdeckung des Sternensystemtyps „{{1}}“':
    'Received {{0}} prestige for discovering the star system type “{{1:t}}”',

  // statistics
  'Spieler': 'Players',
  'Aktiv (24 h)': 'Active (24 h)',
  'Urlaub': 'Vacation',
  'Spieler je Fraktion': 'Players per faction',
  'Entdeckte Systeme': 'Discovered systems',
  'Systementdeckungen': 'System discoveries',
  'Holonet': 'HoloNet',
  'Beiträge': 'Posts',
  'Kommentare': 'Comments',
  'Geflogene Felder (24 h)': 'Fields flown (24 h)',
  'Felder': 'Fields',
  'Kampf': 'Combat',
  'Gefechte': 'Battles',
  'Zerstörte Schiffe': 'Destroyed ships',
  'Privatnachrichten': 'Private messages',
  'Schiffe nach Fraktion': 'Ships by faction',
  'Kolonien nach Fraktion': 'Colonies by faction',

  // tick
  'Die Flotte {{0}} enthielt keine Schiffe und wurde aufgelöst.':
    'The fleet {{0}} contained no ships and was disbanded.',
  'Die Flotte {{0}} überschritt das Limit von {{1}} Crew pro Flotte und wurde aufgelöst. Die Schiffe bleiben einzeln erhalten.':
    'The fleet {{0}} exceeded the limit of {{1}} crew per fleet and was disbanded. The ships are kept individually.',
  'Du bist jetzt seit {{0}} Tagen in der Galaxis unterwegs. Deine Fraktion gestattet dir noch 30 Tage, neue Kolonien in der Noobzone {{1}} zu gründen. Halte schon einmal Ausschau nach Kolonien in anderen Sektoren. Deine bestehenden Kolonien bleiben natürlich erhalten, solange du sie nicht aufgibst.':
    'You have now been traveling the galaxy for {{0}} days. Your faction allows you another 30 days to found new colonies in the beginner zone {{1}}. Start looking for colonies in other sectors. Your existing colonies are of course kept as long as you do not abandon them.',
  'Du kannst ab sofort keine neuen Kolonien mehr in der Noobzone {{0}} gründen. Deine bestehenden Kolonien bleiben erhalten, bis du sie aufgibst.':
    'From now on you can no longer found new colonies in the beginner zone {{0}}. Your existing colonies are kept until you abandon them.',
  'Die Umrüstung von {{0}} wurde abgeschlossen.': 'The refit of {{0}} was completed.',
  '{{0}} Crewmitglieder haben wegen Überschreitung des globalen Crewlimits ihren Dienst quittiert.':
    '{{0}} crew members quit their service because the global crew limit was exceeded.',
  'Die Kolonie gehört keinem Spieler': 'The colony does not belong to any player',
  '{{0}} Ansehen erhalten für Platz {{1}} unter den Vielfliegern':
    'Received {{0}} prestige for place {{1}} among the frequent flyers',

  // trade
  'Handelsposten und Kurs müssen angegeben sein': 'Trading post and rate must be specified',
  'NPCs können dieses Angebot nicht annehmen': 'NPCs cannot accept this offer',
  'Kurs nicht gefunden - es konnte nicht {{0}} werden': 'Rate not found - nothing could be {{0:t}}',
  'Diese Ware wird im Basishandel nicht angeboten - es konnte nicht {{0}} werden':
    'This good is not offered in basic trade - nothing could be {{0:t}}',
  'Du benötigst eine gültige Lizenz an einem NPC-Handelsposten dieses Netzes':
    'You need a valid license at an NPC trading post of this network',
  'Kurs wurde zwischenzeitlich aktualisiert - es konnte nicht {{0}} werden':
    'The rate was updated in the meantime - nothing could be {{0:t}}',
  'Dein Warenkonto auf diesem Handelsposten ist überfüllt - es konnte nicht {{0}} werden':
    'Your goods account at this trading post is overfull - nothing could be {{0:t}}',
  'Dein Warenkonto verfügt über keine Credits - es konnte nicht gekauft werden':
    'Your goods account has no Credits - nothing could be bought',
  'Dein Warenkonto verfügt nicht über ausreichend Waren - es konnte nicht verkauft werden':
    'Your goods account does not have enough goods - nothing could be sold',
  'Die Waren wurden gekauft': 'The goods were bought',
  'Die Waren wurden verkauft': 'The goods were sold',
  'Die Auktion ist nicht mehr verfügbar': 'The auction is no longer available',
  'Kein Hutten-Posten': 'Not a Hutt post',
  'Ungültiges Gebot': 'Invalid bid',
  'NPCs können nicht mitbieten': 'NPCs cannot bid',
  'Das Gebot muss höher als das aktuelle Gebot sein': 'The bid must be higher than the current bid',
  '-{{0}} Ansehen: Gebot im Droiden-Handel': '-{{0}} prestige: bid in the droid trade',
  '{{0}} Ansehen: Du wurdest im Droiden-Handel überboten':
    '{{0}} prestige: you were outbid in the droid trade',
  'Du wurdest im Droiden-Handel bei {{0}} überboten. Dein Gebot von {{1}} {{2}} wurde dir zurückerstattet.':
    'You were outbid for {{0}} in the droid trade. Your bid of {{1}} {{2:t}} was refunded.',
  'Dein Gebot wurde auf {{0}} {{1}} erhöht': 'Your bid was raised to {{0}} {{1:t}}',
  'Du bist mit {{0}} {{1}} aktuell Meistbietender': 'You are currently the highest bidder with {{0}} {{1:t}}',
  'Du hast im Droiden-Handel {{0}} ersteigert. Der Droide wartet am Handelsposten "{{1}}" auf dich: Ein Schiff vor Ort kann ihn über das Handelsmenü an Bord holen.':
    'You won {{0}} in the droid trade. The droid is waiting for you at the trading post "{{1}}": a ship on site can bring it aboard through the trade menu.',
  'Willst du nicht dein Glück beim Sabacc versuchen? Oder hast du etwa Angst, ein paar Credits zu verlieren? Sei kein feiger Gungan und zeig ein bisschen Mut! Setz dich zu uns an den Tisch und misch die Karten. Wer weiß, vielleicht ist das Glück ja auf deiner Seite! Die erste Runde geht auf mich!':
    'Don\'t you want to try your luck at Sabacc? Or are you afraid of losing a few Credits? Don\'t be a cowardly Gungan, show a little courage! Sit down at our table and shuffle the cards. Who knows, maybe luck is on your side! The first round is on me!',
  'Verlassener Handelsposten': 'Abandoned Trading Post',
  'Dieser Handelsposten wurde verlassen. Handel ist nicht mehr möglich.':
    'This trading post was abandoned. Trading is no longer possible.',
  'Deine Crew am Handelsposten "{{0}}" hat den zerstörten Posten in Rettungskapseln verlassen.':
    'Your crew at the trading post "{{0}}" left the destroyed post in escape pods.',
  'Deine Crew am Handelsposten "{{0}}" ist mit dem zerstörten Posten verstorben.':
    'Your crew at the trading post "{{0}}" died with the destroyed post.',
  'Der Handelsposten "{{0}}" bei {{1}} wurde zerstört. Deine Waren und Angebote dort sind verloren.':
    'The trading post "{{0}}" at {{1}} was destroyed. Your goods and offers there are lost.',
  'Der Handelsposten in Sektor {{0}} wurde verlassen.': 'The trading post in sector {{0}} was abandoned.',
  'Der Handelsposten "{{0}}" bei den Koordinaten {{1}} wurde verlassen. Du solltest deine Waren hier schleunigst abholen, sonst gehen sie verloren.':
    'The trading post "{{0}}" at the coordinates {{1}} was abandoned. You should collect your goods here as soon as possible, otherwise they will be lost.',
  'des Imperiums': 'of the Empire',
  'die Allianz': 'the Rebel Alliance',
  'der Allianz': 'of the Rebel Alliance',
  'Du konntest die Geisel aus den Händen des Kopfgeldjägers befreien? Bring sie zu uns, der Dank {{0}} ist dir gewiss.':
    'You were able to free the hostage from the bounty hunter? Bring them to us, the gratitude {{0:t}} is yours.',
  'Du hast eine interessante Geisel befreit? Ich habe einen Vorschlag für dich: Was bringt einem Ansehen, wenn man Credits haben kann? Bring mir die Geisel und ich werde dich gut dafür bezahlen. Seien wir ehrlich - du kennst den gefrorenen Ziegelstein nicht und es wird niemanden weiter interessieren.':
    'You have freed an interesting hostage? I have a proposal for you: what good is prestige when you can have Credits? Bring me the hostage and I will pay you well. Let\'s be honest - you do not know that frozen brick, and nobody else will care.',
  '{{0}} Ansehen': '{{0}} prestige',
  '{{0}} Credits und {{1}} Hutten-Punkte': '{{0}} Credits and {{1}} Hutt Points',
  'NPCs können keine Gefangenen übergeben': 'NPCs cannot hand over prisoners',
  'Dieser Posten nimmt von dir keine Gefangenen an': 'This post does not accept prisoners from you',
  'Handelslizenz für diesen Handelsposten erforderlich': 'Trade license for this trading post required',
  'Du hast keinen Gefangenen in deinem Warenkonto auf diesem Handelsposten':
    'You have no prisoner in your goods account at this trading post',
  'Für die Befreiung der Geisel hast du {{0}} Ansehen erhalten':
    'You received {{0}} prestige for freeing the hostage',
  'Gefangener wurde an {{0}} übergeben.': 'Prisoner was handed over to {{0:t}}.',
  'Gefangener wurde an die Hutten übergeben.\nDie {{0}} Credits warten auf dich am Handelsposten \'{{1}}\'. Dazu erhältst du {{2}} Hutten-Punkte.':
    'Prisoner was handed over to the Hutts.\nThe {{0}} Credits are waiting for you at the trading post \'{{1}}\'. You also receive {{2}} Hutt Points.',
  'Handelsposten nicht gefunden': 'Trading post not found',
  'Dein Warenkonto an diesem Posten ist voll': 'Your goods account at this post is full',
  'Keine Waren zum Transferieren vorhanden': 'No goods available to transfer',
  '{{0}} ist nicht handelbar': '{{0:t}} is not tradable',
  '{{0}} ist nicht im Frachtraum': '{{0:t}} is not in the cargo hold',
  '{{0}} kann nicht verladen werden': '{{0:t}} cannot be loaded',
  '{{0}} ist nicht im Warenkonto': '{{0:t}} is not in the goods account',
  '{{0}}: gekürzt auf {{1}}, {{2}} ist voll': '{{0:t}}: reduced to {{1}}, {{2:t}} is full',
  '{{0}}: {{1}} ist voll': '{{0:t}}: {{1:t}} is full',
  'Es wurden keine Waren zum Transferieren ausgewählt': 'No goods were selected for transfer',
  'Ware und Menge müssen positive Ganzzahlen sein': 'Good and amount must be positive whole numbers',
  'Das Angebot ist nicht mehr verfügbar': 'The offer is no longer available',
  '-{{0}} Ansehen: Eingebüßt durch Setzen eines Erstgebots bei einer Auktion des Hutten-Kartells':
    '-{{0}} prestige: spent by placing the first bid in a Hutt Cartel auction',
  '-{{0}} Ansehen: Eingebüßt durch Erhöhen deines Maximalgebots bei einer Auktion des Hutten-Kartells':
    '-{{0}} prestige: spent by raising your maximum bid in a Hutt Cartel auction',
  '-{{0}} Ansehen: Eingebüßt bei einer Auktion des Hutten-Kartells':
    '-{{0}} prestige: spent in a Hutt Cartel auction',
  '{{0}} Ansehen: Du wurdest bei einer Auktion des Hutten-Kartells überboten und hast dein Ansehen zurück erhalten':
    '{{0}} prestige: you were outbid in a Hutt Cartel auction and got your prestige back',
  'Zu geringe Anzahl ausgewählt': 'Selected number too low',
  'Die Auktion ist bereits beendet': 'The auction has already ended',
  'Du hast das erste Gebot abgegeben. Dein Maximalgebot liegt bei {{0}}':
    'You placed the first bid. Your maximum bid is {{0}}',
  'Dein neues Maximalgebot muss über deinem bisherigen Maximalgebot liegen':
    'Your new maximum bid must be higher than your previous maximum bid',
  'Dein Maximalgebot wurde auf {{0}} erhöht': 'Your maximum bid was raised to {{0}}',
  'Ein Spieler hat auf eine Auktion des Hutten-Kartells geboten, aber dein Maximalgebot nicht überschritten. Dein Höchstgebot liegt nun bei {{0}} {{1}}':
    'A player bid in a Hutt Cartel auction but did not exceed your maximum bid. Your highest bid is now {{0}} {{1:t}}',
  'Dein Maximalgebot hat nicht ausgereicht. Höchstgebot liegt nun bei {{0}}':
    'Your maximum bid was not sufficient. The highest bid is now {{0}}',
  'Du wurdest bei einer Auktion des Hutten-Kartells von {{0}} überboten und hast {{1}} {{2}} zurück bekommen. Das aktuelle Gebot liegt bei: {{3}} {{4}}':
    'You were outbid by {{0}} in a Hutt Cartel auction and got {{1}} {{2:t}} back. The current bid is: {{3}} {{4:t}}',
  'Gebot wurde auf {{0}} erhöht. Dein Maximalgebot liegt bei {{1}}. Du bist nun Meistbietender!':
    'Bid was raised to {{0}}. Your maximum bid is {{1}}. You are now the highest bidder!',
  'Du hast diese Auktion nicht gewonnen': 'You did not win this auction',
  'Der Gewinn wurde bereits abgeholt': 'The prize has already been collected',
  'Die Auktion läuft noch': 'The auction is still running',
  'Zu dieser Auktion liegt kein Gebot vor': 'There is no bid for this auction',
  '{{0}} Ansehen: Du hast Ansehen bei einer Auktion zurückerhalten, weil dein Maximalgebot über dem Höchstgebot lag':
    '{{0}} prestige: you got prestige back from an auction because your maximum bid was above the highest bid',
  'Dir wurden {{0}} {{1}} gutgeschrieben': 'You were credited {{0}} {{1:t}}',
  'Du hast {{0}} {{1}} erhalten': 'You received {{0}} {{1:t}}',
  'Du hast dein Schiff erhalten': 'You received your ship',
  'Du hast deinen Bauplan erhalten': 'You received your build plan',
  'An diesem Handelsposten wartet keine Crew auf dich': 'No crew is waiting for you at this trading post',
  'Zum Bergen der Crew wird {{0}} Energie benötigt': 'Recovering the crew requires {{0}} energy',
  '{{0}} Crewmitglieder kamen an Bord{{1}}': '{{0}} crew members came aboard{{1:t}}',
  ', {{0}} haben keinen Platz mehr': ', {{0}} have no room left',
  'Das Hutten-Kartell bietet neue Deals an. Du findest sie im Handel unter „Hutten-Deals“.':
    'The Hutt Cartel is offering new deals. You will find them on the trade page under “Hutt Deals”.',
  'Es steht für diese Transaktion nicht genügend Platz in deinem Warenkonto zur Verfügung':
    'There is not enough space in your goods account for this transaction',
  'Dein Warenkonto auf diesem Handelsposten ist voll': 'Your goods account at this trading post is full',
  'Spieler #{{0}}': 'Player #{{0}}',
  'Du hast nicht genügend Ansehen': 'You do not have enough prestige',
  'Nicht genügend {{0}} auf diesem Handelsposten vorhanden':
    'Not enough {{0:t}} available at this trading post',
  '-{{0}} Ansehen: Eingebüßt beim Deal des Hutten-Kartells': '-{{0}} prestige: spent on a Hutt Cartel deal',
  'Der Deal wurde {{0}} mal angenommen': 'The deal was accepted {{0}} times',
  'Rumpf #{{0}}': 'Hull #{{0}}',
  'NPCs können keine Schiffe kaufen': 'NPCs cannot buy ships',
  'Diese Versorgungsstelle verkauft nur an die eigene Fraktion':
    'This supply depot only sells to its own faction',
  'Fraktionshandelsposten nicht gefunden': 'Faction trading post not found',
  'Dieses Schiff wird hier nicht angeboten': 'This ship is not offered here',
  'Dieses Schiff ist noch nicht erhältlich': 'This ship is not available yet',
  'Du hast nicht genügend Credits auf diesem Handelsposten':
    'You do not have enough Credits at this trading post',
  'Dieses Schiff ist derzeit nicht verfügbar': 'This ship is currently not available',
  '-{{0}} Ansehen: {{1}} am Handelsposten {{2}} gekauft':
    '-{{0}} prestige: {{1:t}} bought at the trading post {{2}}',
  '{{0}} liegt als Rumpf in deinem Warenkonto am Handelsposten': '{{0:t}} is stored as a hull in your goods account at the trading post',
  '{{0}} wurde am Handelsposten bereitgestellt': '{{0:t}} was delivered to the trading post',
  'Deine Lizenz am Handelsposten {{0}} ist abgelaufen.{{1}}':
    'Your license at the trading post {{0}} has expired.{{1:t}}',
  'Deine Lizenz am Handelsposten {{0}} läuft in weniger als {{1}} {{2}} ab.{{3}}':
    'Your license at the trading post {{0}} expires in less than {{1}} {{2:t}}.{{3:t}}',
  'Tagen': 'days',
  '\nEine neue Lizenz für {{0}} Tage kostet aktuell {{1}} {{2}}.':
    '\nA new license for {{0}} days currently costs {{1}} {{2:t}}.',
  'Lizenzen werden über das Handelsmenü eines eigenen Schiffs am Posten gekauft':
    'Licenses are bought through the trade menu of one of your ships at the post',
  'Dieser Handelsposten vergibt keine Lizenzen': 'This trading post does not issue licenses',
  'Du besitzt bereits eine gültige Lizenz für diesen Handelsposten':
    'You already have a valid license for this trading post',
  'Keine Zahlquelle mit ausreichendem Bestand': 'No payment source with sufficient stock',
  'Das Schiff befindet sich nicht am Handelsposten': 'The ship is not at the trading post',
  '{{0}} hat am {{1}} eine Handelslizenz gekauft.': '{{0}} bought a trade license at {{1}}.',
  'Du besitzt keine Lizenz für diesen Handelsposten': 'You do not have a license for this trading post',
  'Warenkonto muss eine gültige ID haben': 'Goods account must have a valid ID',
  '{{0}} hat am {{1}} eine Handelslizenz verlängert.': '{{0}} renewed a trade license at {{1}}.',
  'Das Zahlschiff gehört nicht dir': 'The paying ship does not belong to you',
  'Das Zahlschiff befindet sich nicht am Handelsposten': 'The paying ship is not at the trading post',
  'Nicht genügend Waren im Frachtraum': 'Not enough goods in the cargo hold',
  'Warenkonto nicht gefunden': 'Goods account not found',
  'Das Warenkonto liegt in einem anderen Handelsnetz': 'The goods account is in another trade network',
  'Nicht genügend Waren auf dem Handelskonto': 'Not enough goods in the trade account',
  'Unbekannte Zahlart': 'Unknown payment method',
  'Schiff muss eine gültige ID haben': 'Ship must have a valid ID',
  'Zahlschiff muss eine gültige ID haben': 'Paying ship must have a valid ID',
  'Ware ist nicht handelbar': 'Good is not tradable',
  'Nur Lizenzinhaber sehen die ausgestellten Lizenzen': 'Only license holders can see the issued licenses',
  'Ware muss eine gültige ID haben': 'Good must have a valid ID',
  'Menge muss eine positive Ganzzahl sein': 'Amount must be a positive whole number',
  'Lizenzdauer muss zwischen 1 und 365 Tagen liegen': 'License duration must be between 1 and 365 days',
  'Um Sabacc-Karten zu kaufen, wird eine Handelslizenz beim Hutten-Kartell benötigt':
    'A trade license from the Hutt Cartel is required to buy Sabacc cards',
  'Sauber gespielt! Das Glück war heute wohl auf deiner Seite. Herzlichen Glückwunsch zum Sieg! – Behalte das Gewinnerblatt gut, wer weiß, wozu es einmal noch gut ist!':
    'Well played! Luck was on your side today. Congratulations on your victory! – Keep the winning hand safe, who knows what it may be good for one day!',
  'Tja, heute war die Macht wohl nicht mit dir! Dein Glück hat dich leider im Stich gelassen. Aber keine Sorge, auch die besten Sabacc-Spieler verlieren mal. Vielleicht läuft es beim nächsten Mal besser!':
    'Well, the Force was not with you today! Unfortunately your luck has deserted you. But do not worry, even the best Sabacc players lose sometimes. Maybe it will go better next time!',
  'Anzahl muss eine positive ganze Zahl sein': 'Number must be a positive whole number',
  'NPCs können keine Karten kaufen': 'NPCs cannot buy cards',
  'Nicht genügend Credits auf diesem Handelsposten vorhanden':
    'Not enough Credits available at this trading post',
  '{{0}} Sabacc-Karte(n) wurde gekauft': '{{0}} Sabacc card(s) bought',
  'Der Handelsposten des Hutten-Kartells fehlt': 'The Hutt Cartel\'s trading post is missing',
  '{{0}} Ansehen erhalten für den Erwerb von {{1}} Karten im letzten Sabacc-Turnier':
    'Received {{0}} prestige for buying {{1}} cards in the last Sabacc tournament',
  'Du hast {{0}} Credits beim Sabacc gewonnen.\nEs waren {{1}} Karten im Spiel.\nDer Gewinn wartet auf dich am Handelsposten \'{{2}}\'':
    'You won {{0}} Credits at Sabacc.\n{{1}} cards were in play.\nYour prize is waiting for you at the trading post \'{{2}}\'',
  '{{0}} hat {{1}} Credits beim Sabacc gewonnen.\nEs waren {{2}} Karten im Spiel.\nViel Glück beim nächsten Mal!':
    '{{0}} won {{1}} Credits at Sabacc.\n{{2}} cards were in play.\nGood luck next time!',
  'Fraktion nicht gefunden': 'Faction not found',
  'Sabacc-Gewinn ({{0}})': 'Sabacc prize ({{0}})',
  'Als zusätzlicher Sabacc-Gewinn wurde dir ein Schiff der {{0}}-Klasse am Handelsposten \'{{1}}\' überstellt.':
    'As an additional Sabacc prize, a ship of the {{0:t}} class was transferred to you at the trading post \'{{1}}\'.',
  'Du hast ein Gratiskarte für den aktuellen Sabacc-Zeitraum erhalten. Möge das Glück mit dir sein!':
    'You received a free card for the current Sabacc period. May luck be with you!',
  'Zielposten und Ware müssen angegeben sein': 'Target post and good must be specified',
  'Menge muss eine positive ganze Zahl sein': 'Amount must be a positive whole number',
  'Quell- und Zielposten müssen verschieden sein': 'Source and target post must be different',
  'Zielposten nicht gefunden': 'Target post not found',
  'Du benötigst eine gültige Lizenz am Quellposten': 'You need a valid license at the source post',
  'Der Zielposten liegt in einem anderen Handelsnetz': 'The target post is in another trade network',
  'Du benötigst eine gültige Lizenz am Zielposten': 'You need a valid license at the target post',
  'Du hast an diesem Posten derzeit keine freie Transferkapazität':
    'You have no free transfer capacity at this post at the moment',
  'Am Zielposten ist kein freier Lagerplatz mehr vorhanden':
    'There is no free storage space left at the target post',
  'Es wurde {{0}} {{1}} zum {{2}} transferiert': '{{0}} {{1:t}} transferred to {{2}}',
  'Imperiales Versorgungsnetz': 'Imperial Supply Network',
  'Versorgungsnetz der Rebellenallianz': 'Rebel Alliance Supply Network',
  'Hutten-Handelsnetz': 'Hutt Trade Network',
  'Handelsnetz von {{0}}': 'Trade network of {{0}}',
  'Handelsnetz {{0}}': 'Trade network {{0}}',
  'Deine folgenden Angebote wurden gelöscht und der Inhalt wieder deinen lagernden Waren zugeschrieben.':
    'Your following offers were deleted and their contents returned to your stored goods.',
  'Handelsposten #{{0}}': 'Trading post #{{0}}',
  'Die Anzahl muss mindestens 1 sein': 'The number must be at least 1',
  'NPC-Konten können keine Angebote annehmen': 'NPC accounts cannot accept offers',
  'Eigene Angebote können nicht angenommen werden': 'You cannot accept your own offers',
  '{{0}} hat dein Angebot {{1}}-mal angenommen: Am {{2}} wurden insgesamt {{3}} {{4}} gegen {{5}} {{6}} getauscht.':
    '{{0}} accepted your offer {{1}} times: at {{2}}, a total of {{3}} {{4:t}} was traded for {{5}} {{6:t}}.',
  'Das Angebot wurde {{0}} mal angenommen': 'The offer was accepted {{0}} times',
  'An NPC-Handelsposten müssen Credits angeboten oder verlangt werden':
    'At NPC trading posts, Credits must be offered or requested',
  'Du hast auf diesem Handelsposten bereits ein vergleichbares Angebot':
    'You already have a comparable offer at this trading post',
  'Dein Warenkonto auf diesem Handelsposten ist überfüllt - Angebot kann nicht erstellt werden':
    'Your goods account at this trading post is overfull - offer cannot be created',
  'Waren zum Erstellen des Angebots nicht gefunden': 'Goods for creating the offer not found',
  'Das Angebot wurde erstellt (Anzahl auf {{0}} gekürzt)':
    'The offer was created (quantity reduced to {{0}})',
  'Das Angebot wurde erstellt': 'The offer was created',
  'Angebot nicht gefunden': 'Offer not found',
  'Das Angebot gehört nicht dir': 'The offer does not belong to you',
  'Das Angebot wurde gelöscht': 'The offer was deleted',
  'Waren müssen gültige IDs haben': 'Goods must have valid IDs',
  'Es wurde keine angebotene Menge angegeben': 'No offered amount was given',
  'Es wurde keine verlangte Menge angegeben': 'No requested amount was given',
  'Es wurde keine Anzahl an Angeboten angegeben': 'No number of offers was given',
  'Es sind höchstens {{0}} Angebote auf einmal möglich': 'At most {{0}} offers are possible at once',
  'Diese Ware kann nicht gehandelt werden': 'This good cannot be traded',
  '{{0}} Ansehen erhalten für die Entdeckung des Handelspostens „{{1}}“':
    'Received {{0}} prestige for discovering the trading post “{{1}}”',
  'Name oder Beschreibung angeben': 'Enter a name or description',
  'Der Name muss {{0}} bis {{1}} Zeichen lang sein': 'The name must be {{0}} to {{1}} characters long',
  'Die Beschreibung muss ein Text sein': 'The description must be text',
  'Die Beschreibung darf höchstens {{0}} Zeichen lang sein':
    'The description must not be longer than {{0}} characters',
  'Der Handelsposten ist deaktiviert': 'The trading post is deactivated',
  'Das Schiff gehört nicht dir': 'The ship does not belong to you',
  'Das Schiff muss am Handelsposten angedockt sein': 'The ship must be docked at the trading post',
  'Der Hyperantrieb ist aktiv': 'The hyperdrive is active',
  'Die Tarnung ist aktiv': 'The cloak is active',
  'Die Nachricht ist leer': 'The message is empty',
  'Du schreibst zu schnell. Bitte warte einen Moment': 'You are writing too quickly. Please wait a moment',
  'Du benötigst eine gültige Lizenz in diesem Handelsnetz': 'You need a valid license in this trade network',
  'Du hast nicht genügend Ansehen, benötigt: {{0}}': 'You do not have enough prestige, required: {{0}}',
  'Nicht genügend Platz auf dem Handelskonto': 'Not enough space in the trade account',

  // tutorial
  'Dein Kommandozentrum': 'Your Command Center',
  'Das Maindesk ist deine Startseite. Hier siehst du, was gerade läuft und wo du gebraucht wirst.':
    'The Maindesk is your start page. It shows what is currently running and where you are needed.',
  'Erste Schritte': 'First Steps',
  'Diese Liste führt dich durch den Anfang. Jeder Punkt hakt sich von selbst ab, sobald du ihn im Spiel erledigt hast. Ein Klick bringt dich an die richtige Stelle.':
    'This list guides you through the beginning. Every item checks itself off as soon as you have done it in the game. A click takes you to the right place.',
  'Deine Kolonien': 'Your Colonies',
  'Hier siehst du Energie und Lager jeder Kolonie. Ein Klick öffnet sie.':
    'Here you see the energy and storage of every colony. A click opens it.',
  'Laufende Prozesse': 'Running Processes',
  'Bau, Forschung und Schiffsbau brauchen Zeit. Hier verfolgst du ihren Fortschritt. Du musst nicht online bleiben, alles läuft weiter.':
    'Construction, research and shipbuilding take time. Here you follow their progress. You do not have to stay online, everything keeps running.',
  'Der Haupttick': 'The Main Tick',
  'Mehrmals am Tag rechnet das Spiel einen Haupttick. Dann produzieren deine Kolonien und deine Forschung kommt voran. Am Computer zeigt die Uhr unten links, wann der nächste kommt.':
    'Several times a day the game calculates a main tick. Your colonies then produce and your research advances. On a computer, the clock at the bottom left shows when the next one is due.',
  'Deine Grenzen': 'Your Limits',
  'Diese Limits bestimmen, wie viele Kolonien und wie viel Crew du haben kannst. Forschung und gut versorgte Kolonien erhöhen sie.':
    'These limits determine how many colonies and how much crew you can have. Research and well-supplied colonies raise them.',
  'Navigation': 'Navigation',
  'Von hier erreichst du alle Bereiche. Das Fragezeichen oben startet auf jeder erklärten Seite das passende Tutorial.':
    'From here you reach every area. The question mark at the top starts the matching tutorial on every page that has one.',
  'Kolonie öffnen': 'Open a Colony',
  'Hier stehen alle deine Kolonien. Wähle eine aus, dann geht es auf ihrer Oberfläche weiter.':
    'All your colonies are listed here. Choose one to continue on its surface.',
  'Orbit, Oberfläche, Untergrund': 'Orbit, Surface, Underground',
  'Jedes Kästchen ist ein Feld. Wähle eines, um zu sehen, was dort steht und was du damit tun kannst. Nicht jedes Gebäude passt auf jedes Feld.':
    'Every box is a field. Choose one to see what is there and what you can do with it. Not every building fits on every field.',
  'Die Koloniebereiche': 'The Colony Areas',
  'Über diese Reiter wechselst du zwischen Informationen, Baumenü, Sozialem, Gebäudeschaltung und Einstellungen.':
    'These tabs switch between information, build menu, social, building control and settings.',
  'Gebäude auswählen': 'Choose a Building',
  'Öffne das Baumenü. Bauen kostet Waren und Energie. Für den Anfang zählen drei Dinge: Energie, Wohnraum und Grundversorgung.':
    'Open the build menu. Building costs goods and energy. Three things matter at the start: energy, housing and basic supplies.',
  'Ersten Bauauftrag starten': 'Start Your First Construction',
  'Wähle im Baumenü ein Gebäude. Die passenden Felder werden markiert. Ein Klick auf eines davon startet den Bau.':
    'Choose a building in the build menu. The suitable fields are marked. A click on one of them starts construction.',
  'Energiebilanz': 'Energy Balance',
  'Links steht dein Vorrat, rechts die Änderung pro Tick. Ist sie rot, verbrauchst du mehr, als du erzeugst. Reicht die Energie nicht, schaltet der Tick Gebäude ab.':
    'The left value is your reserve, the right one the change per tick. If it is red, you use more than you generate. When energy runs out, the tick shuts buildings down.',
  'Lagerbilanz': 'Storage Balance',
  'Hier liegen deine Waren mit ihrer Änderung pro Tick. Ist das Lager voll, geht neuer Ertrag verloren. Dann hilft ein weiteres Lager oder ein Frachtflug.':
    'Your goods are stored here with their change per tick. Once the storage is full, new yield is lost. Another storage building or a cargo flight helps.',
  'Bevölkerung': 'Population',
  'Die meisten Gebäude brauchen Arbeiter. Neue Einwohner kommen, wenn Wohnraum frei ist, die Grundversorgung reicht und die Einwanderung erlaubt ist. Du findest die Werte unter „Informationen“.':
    'Most buildings need workers. New inhabitants arrive when housing is free, basic supplies are sufficient and immigration is allowed. You find the values under “Information”.',
  'Soziales und Crew': 'Social and Crew',
  'Unter „Soziales“ siehst du, wie viel Crew deine Kolonien hervorbringen, und bildest sie aus. Ohne genug Crew fliegt kein Schiff.':
    'Under “Social” you see how much crew your colonies produce, and you train it. No ship flies without enough crew.',
  'Gebäudeschaltung': 'Building Control',
  'Wird Energie oder eine Ware knapp, schaltest du hier einzelne Gebäude ab. So entscheidest du selbst, was weiterläuft, und nicht der Tick. Beschädigte Gebäude reparierst du ebenfalls hier.':
    'If energy or a good runs short, you switch off individual buildings here. That way you decide what keeps running, not the tick. You also repair damaged buildings here.',
  'Kolonie einstellen': 'Configure the Colony',
  'In den Einstellungen gibst du deiner Kolonie einen Namen, begrenzt die Bevölkerung und erlaubst oder sperrst die Einwanderung.':
    'In the settings you name your colony, limit its population, and allow or block immigration.',
  'Verfügbare Forschung': 'Available Research',
  'Forschung schaltet Gebäude, Schiffe und neue Kolonien frei. Wähle einen Eintrag, um mehr zu erfahren.':
    'Research unlocks buildings, ships and new colonies. Choose an entry to learn more.',
  'Forschungsdetails': 'Research Details',
  'Hier siehst du Kosten und Voraussetzungen. Frühe Forschung kostet Waren wie Doonium, spätere braucht Forschungspunkte aus einem Forschungszentrum.':
    'Here you see costs and requirements. Early research costs goods such as Doonium, later research needs research points from a research center.',
  'Forschung starten': 'Start Research',
  'Starte eine Forschung. Sie kommt mit jedem Haupttick voran. Fehlt die nötige Ware, pausiert sie, bis wieder genug da ist.':
    'Start a research. It advances with every main tick. If the required good is missing, it pauses until there is enough again.',
  'Ein Ziel setzen': 'Set a Goal',
  'Ist etwas noch gesperrt, öffne es und wähle „Als Ziel setzen“. Fehlende Voraussetzungen werden dann automatisch eingeplant.':
    'If something is still locked, open it and choose “Set as goal”. Missing requirements are then planned automatically.',
  'Forschungswarteschlange': 'Research Queue',
  'Hier stehen die laufende und die wartenden Forschungen. Sie starten nacheinander, auch wenn du nicht online bist.':
    'The running and the waiting research are listed here. They start one after another, even when you are not online.',
  'Deine Schiffe': 'Your Ships',
  'Hier stehen alle deine Schiffe. Zu deiner ersten Kolonie hast du eines geschenkt bekommen. Es wartet dort im Orbit.':
    'All your ships are listed here. You were given one with your first colony. It is waiting there in orbit.',
  'Schiff öffnen': 'Open a Ship',
  'Wähle ein Schiff, um es zu steuern. In der Schiffsansicht startet dann ein eigenes Tutorial.':
    'Choose a ship to control it. The ship view then starts its own tutorial.',
  'Flotten': 'Fleets',
  'Schiffe auf demselben Feld kannst du zu einer Flotte zusammenfassen. Der Flottenführer bewegt dann alle gemeinsam.':
    'You can combine ships on the same field into a fleet. The fleet leader then moves all of them together.',
  'Zustand des Schiffs': 'Condition of the Ship',
  'Oben siehst du Hülle, Schilde, Energie und Crew. Sinkt die Hülle auf null, ist das Schiff zerstört.':
    'At the top you see hull, shields, energy and crew. If the hull drops to zero, the ship is destroyed.',
  'Systeme schalten': 'Switch Systems',
  'Antriebe, Sensoren, Schilde und Waffen schaltest du einzeln. Aktive Systeme verbrauchen Energie. Schalte nur ein, was du gerade brauchst.':
    'You switch drives, sensors, shields and weapons individually. Active systems use energy. Only switch on what you need right now.',
  'Reaktor und Antrieb': 'Reactor and Drive',
  'Der Reaktor braucht Brennstoff. Lade ihn rechtzeitig nach. Die Reaktorverteilung legt fest, wie viel Leistung in die Energie und wie viel in den Hyperantrieb geht.':
    'The reactor needs fuel. Refill it in good time. The reactor distribution sets how much power goes into energy and how much into the hyperdrive.',
  'Langstreckensensoren': 'Long-Range Sensors',
  'Schalte die Langstreckensensoren (LSS) ein, um die Umgebung zu sehen. Ohne sie kannst du nur ein Feld weit blind fliegen.':
    'Switch on the long-range sensors (LRS) to see your surroundings. Without them you can only fly blind, one field at a time.',
  'Losfliegen': 'Take Off',
  'Klicke auf ein Feld in gerader Linie. Das Schiff fliegt sofort los. Im System fliegst du mit dem Sublichtantrieb, zwischen den Systemen mit dem Hyperantrieb.':
    'Click a field in a straight line. The ship takes off at once. Within a system you use the sublight drive, between systems the hyperdrive.',
  'Das aktuelle Feld': 'The Current Field',
  'Hier steht, wo du bist und was du dort tun kannst: in ein System einfliegen, ein Feld scannen, kartographieren oder Waren mit einer Kolonie austauschen.':
    'This shows where you are and what you can do there: enter a system, scan a field, chart it or exchange goods with a colony.',
  'Nahbereichssensoren': 'Short-Range Sensors',
  'Die Nahbereichssensoren (NBS) zeigen, wer auf deinem Feld ist. Von hier scannst du andere Schiffe, übergibst Fracht, dockst an oder greifst an.':
    'The short-range sensors (SRS) show who is on your field. From here you scan other ships, hand over cargo, dock or attack.',
  'Frachtraum': 'Cargo Hold',
  'Das hat dein Schiff geladen. Zum Be- und Entladen muss das Ziel auf demselben Feld sein.':
    'This is what your ship carries. To load and unload, the target has to be on the same field.',
  'Andocken': 'Docking',
  'An Stationen kannst du andocken, wenn ihr Besitzer es erlaubt. Zum Weiterfliegen dockst du wieder ab.':
    'You can dock at stations if their owner allows it. Undock again to fly on.',
  'Alarmstufe und Kampf': 'Alert Level and Combat',
  'Grün: Schilde und Waffen sind aus. Bei Gelb schalten sich die Nahbereichssensoren ein. Erst im Kampf versucht das Schiff, Schilde und Strahlenwaffen zu aktivieren. Rot: Es reagiert auf alle, die keine Freunde sind. Vorsicht, Rot kann einen Kampf auslösen.':
    'Green: shields and weapons are off. Yellow turns on short-range sensors. In combat, the ship attempts to activate shields and energy weapons. Red: it reacts to everyone who is not a friend. Careful, red can start a battle.',
  'Schnellzugriff': 'Quick Access',
  'Hier findest du Karte, Kommunikation, Reparatur und den Sparmodus. Parkst du ein Schiff länger, spart „Energieverbrauch minimieren“ viel Energie.':
    'Here you find the map, communication, repairs and the power-saving mode. If you park a ship for longer, “Minimize energy consumption” saves a lot of energy.',
  'Kartenebenen': 'Map Layers',
  'Die Galaxis besteht aus mehreren Ebenen. Hier wechselst du zwischen denen, die du schon kennst.':
    'The galaxy consists of several layers. Here you switch between those you already know.',
  'Sternenkarte bewegen': 'Move the Star Map',
  'Ziehe die Karte, zoome hinein oder heraus und blende Einträge ein oder aus.':
    'Drag the map, zoom in or out, and show or hide entries.',
  'Erkunden': 'Explore',
  'Unbekannte Felder deckst du mit deinen Schiffen auf. Was ihre Langstreckensensoren unterwegs erfassen, erscheint danach auf dieser Karte.':
    'You uncover unknown fields with your ships. Whatever their long-range sensors pick up on the way appears on this map afterwards.',
  'Systeme kartographieren': 'Chart Systems',
  'Wähle ein System, um Einzelheiten zu sehen. Vollständig bekannt wird es erst durch Kartographie. Dafür braucht dein Schiff ein aktives Astrometrie-Labor. Fliege alle Messpunkte an und finalisiere die Kartographie dann im Schiff.':
    'Choose a system to see details. It only becomes fully known through cartography. Your ship needs an active astrometrics laboratory for that. Fly to all measuring points, then finalize the cartography on board.',
  'Galaktischer Bürgerkrieg': 'Galactic Civil War',
  'Imperium und Rebellenallianz kämpfen um wichtige Systeme. Kennst du eines davon, erscheint „Einsätze“ in der Navigation. Dort gibt es einen eigenen Rundgang.':
    'The Empire and the Rebel Alliance fight for important systems. Once you know one of them, “Missions” appears in the navigation. It has its own tour.',
  'Kartenlegende': 'Map Legend',
  'Die Legende erklärt alle Symbole.': 'The legend explains all symbols.',
  'Deine Nachrichtenordner': 'Your Message Folders',
  'Post von Spielern und Berichte deiner Schiffe, Kolonien und deines Handels landen in eigenen Ordnern. Bei einem Angriff findest du den Bericht hier.':
    'Mail from players and reports from your ships, colonies and trade go into separate folders. After an attack you find the report here.',
  'Nachricht verfassen': 'Compose message',
  'Wähle einen Empfänger und schreibe deinen Text. Du kannst andere Spieler auch direkt über ihr Profil oder ihr Schiff anschreiben.':
    'Choose a recipient and write your text. You can also write to other players directly from their profile or ship.',
  'Freund oder Feind': 'Friend or Foe',
  'Als Kontakt kannst du Spieler als Freund oder Feind einstufen. Danach richten sich auch deine Schiffe bei Alarm Gelb und Rot.':
    'You can mark players as friend or foe in your contacts. Your ships follow this at yellow and red alert as well.',
  'Das HoloNet-Archiv': 'The HoloNet Archive',
  'Im HoloNet schreiben Spieler öffentlich: Neuigkeiten, Handel, Rekrutierung und Rollenspiel. Mit Kategorien und Suche findest du, was dich interessiert.':
    'On the HoloNet players write publicly: news, trade, recruitment and roleplay. Categories and search help you find what interests you.',
  'Im HoloNet schreiben': 'Write on the HoloNet',
  'Mit Titel, Kategorie und Text veröffentlichst du einen eigenen Beitrag. Alle Spieler können ihn lesen. Du musst nichts schreiben, um weiterzukommen.':
    'With a title, category and text you publish your own post. All players can read it. You do not have to write anything to continue.',
  'Rollenspiel-Plots': 'Roleplay Plots',
  'Mehrere Beiträge einer Geschichte lassen sich zu einem Plot verbinden. So kannst du eine Handlung von Anfang an lesen oder selbst mitspielen.':
    'Several posts of one story can be linked into a plot. That way you can read a storyline from the beginning or join in yourself.',
  'Der Handel': 'Trade',
  'Hier findest du Angebote, deine Warenkonten, die Versorgungsstelle deiner Fraktion und die Geschäfte des Hutten-Kartells.':
    'Here you find offers, your goods accounts, the supply depot of your faction and the business of the Hutt Cartel.',
  'Handelslizenz': 'Trade License',
  'Zum Handeln brauchst du eine Lizenz. Fliege mit einem Schiff zu einem Handelsposten und kaufe sie dort. Sie gilt für begrenzte Zeit.':
    'You need a license to trade. Fly a ship to a trading post and buy it there. It is valid for a limited time.',
  'Warenkonten': 'Goods Accounts',
  'Gehandelt wird mit Waren, die auf deinem Konto am Handelsposten liegen. Bring sie mit einem Schiff dorthin und hole Gekauftes genauso ab.':
    'You trade with goods in your account at the trading post. Bring them there with a ship and collect purchases the same way.',
  'Eigene Angebote': 'Your Own Offers',
  'Du legst fest, was du gibst und was du dafür willst. Die angebotene Ware wird reserviert, bis jemand annimmt oder du das Angebot zurückziehst.':
    'You set what you give and what you want for it. The offered goods are reserved until someone accepts or you withdraw the offer.',
  'Das Hutten-Kartell': 'The Hutt Cartel',
  'Die Hutten bieten Deals, Droiden und eine Runde Sabacc an. Gebote werden sofort abgebucht. Wirst du überboten, bekommst du sie zurück.':
    'The Hutts offer deals, droids and a round of Sabacc. Bids are charged at once. If you are outbid, you get them back.',
  'Allianzen': 'Alliances',
  'Eine Allianz ist ein Bündnis von Spielern derselben Fraktion. Sie helfen sich beim Aufbau, im Handel und im Kampf.':
    'An alliance is a union of players of the same faction. They help each other with development, trade and combat.',
  'Beitreten': 'Join',
  'Öffne eine offene Allianz deiner Fraktion und bewirb dich. Eine kurze Nachricht an die Leitung hilft dabei.':
    'Open an open alliance of your faction and apply. A short message to its leadership helps.',
  'Gründen und verwalten': 'Found and Manage',
  'Du kannst auch selbst eine Allianz gründen. Als Mitglied findest du hier das Forum und alles, was dein Amt dir erlaubt.':
    'You can also found an alliance yourself. As a member you find the forum here and everything your office allows.',
  'Diplomatie': 'Diplomacy',
  'Allianzen schließen Verträge oder erklären Krieg. Das bestimmt mit, auf wen deine Schiffe bei Alarm reagieren.':
    'Alliances sign treaties or declare war. This also determines who your ships react to on alert.',
  'Deine Entdeckungen': 'Your Discoveries',
  'Die Datenbank sammelt, was du entdeckt hast. Hier siehst du, wie weit du schon bist.':
    'The database collects what you have discovered. Here you see how far you have come.',
  'Nachschlagen': 'Look Things Up',
  'Hier findest du Systeme, Schiffe, Planeten und Waren, dazu Siedler und Ranglisten.':
    'Here you find systems, ships, planets and goods, as well as settlers and rankings.',
  'Neue Einträge': 'New Entries',
  'Neue Einträge bekommst du, wenn du fremde Schiffe scannst, Systeme kartographierst und unbekannte Gebiete bereist.':
    'You gain new entries by scanning other ships, charting systems and travelling to unknown areas.',
  'Deine Stationen': 'Your Stations',
  'Hier stehen deine Stationen mit Zustand, Crew und Andockplätzen. Ein Klick öffnet die Steuerung.':
    'Your stations are listed here with condition, crew and docking spaces. A click opens the controls.',
  'Aufgaben': 'Roles',
  'Jede Station hat eine Rolle: Werften bauen und reparieren Schiffe, Sensorphalangen überwachen den Raum, Depots versorgen andere Schiffe.':
    'Every station has a role: shipyards build and repair ships, sensor phalanxes monitor space, depots supply other ships.',
  'Stationen versorgen': 'Supply Stations',
  'Auch eine Station braucht Energie und Crew. Behalte beides im Blick, denn sie kann nicht wegfliegen.':
    'A station needs energy and crew too. Keep an eye on both, because it cannot fly away.',
  'Ereignisse': 'Events',
  'Hier liest du, was in der Galaxis passiert: Kämpfe, neue Kolonien und Diplomatie.':
    'Here you read what is happening in the galaxy: battles, new colonies and diplomacy.',
  'Ereignisse filtern': 'Filter Events',
  'Grenze die Liste nach Art oder Stichwort ein, um etwas Bestimmtes zu finden.':
    'Narrow the list by type or keyword to find something specific.',
};

/** German for the texts the server words in English. */
export const serverDe: Record<string, string> = {
  'resource #{{0}}': 'Ware #{{0}}',
  'module #{{0}}': 'Modul #{{0}}',
  'unallowed transfer source!': 'Von hier ist kein Transfer erlaubt!',
  'Tutorial step id is required': 'Die Nummer des Tutorialschritts fehlt',
  'Admin access required': 'Nur für Admins',
  'Email address confirmed': 'E-Mail-Adresse bestätigt',
  'Warehouse required': 'Ein Lagerhaus wird benötigt',
  'Excluded by started research': 'Durch eine begonnene Forschung ausgeschlossen',
  'Transfer unavailable': 'Transfer nicht verfügbar',
  'Station hulls require station construction':
    'Stationsrümpfe können nur über den Stationsbau gebaut werden',
  'Crew name contains control characters': 'Der Crewname enthält Steuerzeichen',
  'Sublight drive offline': 'Sublichtantrieb offline',
  'Deep Space': 'Tiefraum',
  'Duplicate module slot: {{0}}': 'Doppelter Modulslot: {{0}}',
  'Select a wormhole': 'Wähle ein Wurmloch',
  'Origin state changed; please retry': 'Der Startpunkt hat sich geändert, bitte erneut versuchen',
  'Destination state changed; please retry': 'Das Ziel hat sich geändert, bitte erneut versuchen',

  // auth
  'Account deletion has been forbidden by admin': 'Die Kontolöschung wurde von einem Admin gesperrt',
  'Username or email already taken': 'Benutzername oder E-Mail-Adresse ist bereits vergeben',
  'Please confirm your email address to activate your account':
    'Bitte bestätige deine E-Mail-Adresse, um deinen Account zu aktivieren',
  'Verification link is invalid or already used':
    'Der Bestätigungslink ist ungültig oder wurde bereits verwendet',
  'Verification link has expired': 'Der Bestätigungslink ist abgelaufen',
  'If an unconfirmed account exists for this address, a new confirmation email was sent':
    'Falls für diese Adresse ein unbestätigter Account existiert, wurde eine neue Bestätigungsmail verschickt',
  'Invalid credentials': 'Die Zugangsdaten sind falsch',
  'Invalid refresh token': 'Deine Anmeldung ist abgelaufen',

  // awards
  'Player {{0}} not found': 'Spieler {{0}} nicht gefunden',

  // colony
  'Building is too damaged to activate': 'Das Gebäude ist zu beschädigt, um es zu aktivieren',
  'Colony not found': 'Kolonie nicht gefunden',
  'Colony is already abandoned': 'Die Kolonie ist bereits aufgegeben',
  'User not found': 'Spieler nicht gefunden',
  'Starter colony cannot be abandoned': 'Die Startkolonie kann nicht aufgegeben werden',
  'Confirmation does not match colony name': 'Die Bestätigung stimmt nicht mit dem Kolonienamen überein',
  'Unknown building': 'Unbekanntes Gebäude',
  'Commodity is required for this mass-action mode': 'Für diese Sammelaktion muss eine Ware gewählt werden',
  'Field not found': 'Feld nicht gefunden',
  'Unknown existing building': 'Unbekanntes vorhandenes Gebäude',
  'Cannot build on a field being terraformed': 'Auf einem Feld im Terraforming kann nicht gebaut werden',
  'Cannot replace headquarters': 'Die Zentrale kann nicht ersetzt werden',
  'Unknown building type': 'Unbekannter Gebäudetyp',
  'Building cannot be placed on this terrain': 'Das Gebäude kann auf diesem Gelände nicht gebaut werden',
  'Research required: {{0}}': 'Forschung erforderlich: {{0}}',
  'Research required for this terrain: {{0}}': 'Forschung für dieses Gelände erforderlich: {{0}}',
  'This building requires an atmosphere, which this planet does not have':
    'Dieses Gebäude braucht eine Atmosphäre, die dieser Planet nicht hat',
  'This building is limited to {{0}} per colony': 'Dieses Gebäude ist auf {{0}} pro Kolonie begrenzt',
  'This building is limited to {{0}} per user': 'Dieses Gebäude ist auf {{0}} pro Spieler begrenzt',
  'Not enough {{0}}: need {{1}}, have {{2}}': 'Nicht genug {{0:t}}: benötigt {{1}}, vorhanden {{2}}',
  'Not enough energy: need {{0}}, have {{1}}': 'Nicht genug Energie: benötigt {{0}}, vorhanden {{1}}',
  'Not enough energy remains after demolishing the existing building':
    'Nach dem Abriss des vorhandenen Gebäudes bleibt nicht genug Energie übrig',
  'No building on this field': 'Auf diesem Feld steht kein Gebäude',
  'Cannot demolish headquarters': 'Die Zentrale kann nicht abgerissen werden',
  'Cannot demolish a building under construction': 'Ein Gebäude im Bau kann nicht abgerissen werden',
  'No completed building on this field': 'Auf diesem Feld steht kein fertiges Gebäude',
  'Building is not damaged': 'Das Gebäude ist nicht beschädigt',
  'Building is not repairable': 'Das Gebäude kann nicht repariert werden',
  'Cannot terraform a field with a building': 'Ein bebautes Feld kann nicht terraformt werden',
  'Field is already being terraformed': 'Das Feld wird bereits terraformt',
  'Cannot terraform a field while its dome is being built':
    'Ein Feld kann nicht terraformt werden, solange seine Kuppel gebaut wird',
  'Invalid terraforming option': 'Ungültige Terraforming-Option',
  'A dome cannot be built on this terrain': 'Auf diesem Gelände kann keine Kuppel gebaut werden',
  'This field already has a dome': 'Dieses Feld hat bereits eine Kuppel',
  'Cannot build a dome on a field being terraformed':
    'Auf einem Feld im Terraforming kann keine Kuppel gebaut werden',
  'This field is not a wreck': 'Auf diesem Feld liegt kein Wrack',
  'This wreck is already repaired': 'Dieses Wrack ist bereits repariert',
  'Invalid building upgrade': 'Ungültiger Gebäudeausbau',
  'Unknown building upgrade target': 'Unbekanntes Ziel für den Gebäudeausbau',
  'Cannot deactivate headquarters': 'Die Zentrale kann nicht deaktiviert werden',
  'Cannot {{0}} while colony is blockaded': 'Während einer Blockade der Kolonie nicht möglich',
  'Not enough crew capacity on colony': 'Nicht genug Crewkapazität auf der Kolonie',
  'Ship does not belong to colony owner': 'Das Schiff gehört nicht dem Kolonieeigentümer',
  'Ship is not in colony orbit': 'Schiff ist nicht im Kolonieorbit',
  'Amount must be positive': 'Die Menge muss positiv sein',
  'Active shield generator required': 'Aktiver Schildgenerator erforderlich',
  'No shield capacity or energy available': 'Keine Schildkapazität oder Energie verfügbar',
  'Colony has no system location': 'Die Kolonie hat keinen Ort im System',
  'Colony has no system field': 'Die Kolonie hat kein Systemfeld',
  'Unknown fabrication item': 'Unbekanntes Fabrikationsobjekt',
  'Fabrication item cannot be produced by this building function':
    'Dieses Gebäude kann das Objekt nicht herstellen',
  'Fabrication item is faction-locked': 'Dieses Objekt ist einer anderen Fraktion vorbehalten',
  'Required fabrication building is not active': 'Das benötigte Fabrikationsgebäude ist nicht aktiv',
  'Fabrication queue not found': 'Fabrikationsauftrag nicht gefunden',
  'Only queued fabrication jobs can be cancelled':
    'Nur wartende Fabrikationsaufträge können storniert werden',
  'Spacecraft not found': 'Raumschiff nicht gefunden',
  'Colony is abandoned': 'Die Kolonie ist aufgegeben',
  'Colony changeable state missing': 'Die Koloniedaten fehlen',
  '{{0}} cannot be built by the active shipyard': '{{0}} kann in der aktiven Werft nicht gebaut werden',
  'Faction has no starter building configured': 'Für die Fraktion ist kein Startgebäude eingerichtet',
  'Population limit must be zero or higher': 'Das Bevölkerungslimit muss mindestens 0 sein',
  'Immigration flag must be boolean': 'Die Einwanderung muss ein- oder ausgeschaltet sein',
  'Colony message must be text': 'Die Kolonienachricht muss ein Text sein',
  'Colony message is too long': 'Die Kolonienachricht ist zu lang',
  'No commodities selected': 'Keine Waren ausgewählt',
  'No valid commodity amounts selected': 'Keine gültigen Warenmengen ausgewählt',
  'No matching storage available': 'Kein passendes Lager verfügbar',
  'Colony name must be text': 'Der Kolonienname muss ein Text sein',
  'Colony name is too short': 'Der Kolonienname ist zu kurz',
  'Colony name is too long': 'Der Kolonienname ist zu lang',
  'Shipyard function required': 'Werftfunktion erforderlich',
  'Selected shipyard function is not active': 'Die gewählte Werftfunktion ist nicht aktiv',
  'This shipyard is already building or retrofitting a ship':
    'Diese Werft baut oder rüstet bereits ein Schiff um',
  '{{0}}: need {{1}} energy, have {{2}}': '{{0:t}}: {{1}} Energie benötigt, {{2}} vorhanden',
  'Missing ship layout for {{0}}': 'Schiffslayout für {{0}} fehlt',
  'Ship already has an active shipyard job': 'Das Schiff hat bereits einen aktiven Werftauftrag',
  'Unknown ship class': 'Unbekannte Schiffsklasse',
  'Ship is not damaged': 'Das Schiff ist nicht beschädigt',
  'Ship retrofit is not possible while the colony is blockaded':
    'Während einer Blockade der Kolonie ist keine Umrüstung möglich',
  'No retrofit changes selected': 'Keine Änderungen für die Umrüstung gewählt',
  'Not enough energy for retrofit': 'Nicht genug Energie für die Umrüstung',
  'Only queued shipyard jobs can be cancelled': 'Nur wartende Werftaufträge können storniert werden',
  'Ship build queue not found': 'Werftauftrag nicht gefunden',
  'Only repair jobs can be reactivated': 'Nur Reparaturjobs können reaktiviert werden',
  'Only paused repair jobs can be reactivated': 'Nur pausierte Reparaturjobs können reaktiviert werden',
  'Ship repair is blocked while colony is blockaded':
    'Während einer Blockade der Kolonie ist keine Reparatur möglich',
  'Repair target no longer exists': 'Das Reparaturziel existiert nicht mehr',
  'Active matching shipyard required': 'Aktive passende Werft erforderlich',
  'No active repair slot available': 'Kein aktiver Reparaturplatz frei',
  'Ship is no longer damaged': 'Das Schiff ist nicht mehr beschädigt',
  'Ship construction is not possible while the colony is blockaded':
    'Während einer Blockade der Kolonie ist kein Schiffbau möglich',
  'Colony needs a completed Shipyard': 'Die Kolonie braucht eine fertige Werft',
  'Ship class is not unlocked': 'Die Schiffsklasse ist nicht freigeschaltet',
  'Not enough energy for construction': 'Nicht genug Energie für den Bau',
  'Colony star system not found': 'Sternensystem der Kolonie nicht gefunden',
  'Buildplan not found': 'Bauplan nicht gefunden',
  'Not enough {{0}} in colony storage': 'Nicht genug {{0:t}} im Kolonielager',
  'Not enough resources in colony storage': 'Nicht genug Rohstoffe im Kolonielager',
  'Subspace telescope required': 'Subraumteleskop erforderlich',
  'Colony star system required': 'Sternensystem der Kolonie erforderlich',
  'Colony layer required': 'Kartenebene der Kolonie erforderlich',
  'Active particle phalanx required': 'Aktive Partikelphalanx erforderlich',
  'Crew training facility required': 'Crew-Ausbildungsgebäude erforderlich',
  'Crew training facility must be active': 'Das Crew-Ausbildungsgebäude muss aktiv sein',
  'No crew can currently be trained': 'Zurzeit kann keine Crew ausgebildet werden',
  'Active airfield required': 'Aktives Landefeld erforderlich',
  'Ship cannot land in hangar': 'Schiff kann nicht im Hangar landen',
  'Not enough colony crew capacity': 'Nicht genug Crewkapazität auf der Kolonie',
  'Not enough colony storage capacity': 'Nicht genug Lagerkapazität auf der Kolonie',
  'Amount must be between 1 and 50': 'Die Menge muss zwischen 1 und 50 liegen',
  'Ship class is not hangar-buildable': 'Diese Schiffsklasse kann nicht im Hangar gebaut werden',
  'Ship class can only be salvaged': 'Diese Schiffsklasse kann nur geborgen werden',
  '20 energy required to disassemble ship': 'Zum Zerlegen des Schiffs werden 20 Energie benötigt',
  '{{0}} cannot be handled by the active shipyard': '{{0}} kann in der aktiven Werft nicht bearbeitet werden',
  'Ship class is not startable from hangar': 'Diese Schiffsklasse kann nicht aus dem Hangar starten',

  // database
  'Settler not found': 'Siedler nicht gefunden',

  // faction
  'Faction not found': 'Fraktion nicht gefunden',

  // holonet
  'Post not found': 'Beitrag nicht gefunden',
  'Comment not found': 'Kommentar nicht gefunden',
  'Value must be 1 or -1': 'Der Wert muss 1 oder -1 sein',
  'Cannot rate own post': 'Eigene Beiträge können nicht bewertet werden',
  'Rating already submitted': 'Du hast bereits bewertet',

  // messaging
  'Message ids must be positive integers': 'Nachrichten-IDs müssen positive ganze Zahlen sein',
  'Unknown message folder': 'Unbekannter Nachrichtenordner',
  'Outbox does not support folder actions': 'Im Postausgang sind keine Ordneraktionen möglich',
  'Message not found': 'Nachricht nicht gefunden',

  // onboarding
  'Only colonizable planets with biome C or E can be claimed as homeworld (STU M, L or O class only if no SWU starter planet is free)':
    'Nur kolonisierbare Planeten mit Biom C oder E können Heimatwelt werden (Klasse M, L oder O nur, wenn kein SWU-Startplanet frei ist)',
  'Faction is already selected': 'Du hast bereits eine Fraktion gewählt',
  'Layer not found': 'Ebene nicht gefunden',
  'System not found': 'System nicht gefunden',
  'Faction must be selected first': 'Du musst zuerst eine Fraktion wählen',
  'Celestial object not found': 'Himmelskörper nicht gefunden',
  'Selected zone is not a valid starter zone (biome C or E only)':
    'Die gewählte Zone ist keine gültige Startzone (nur Biom C oder E)',
  'Onboarding already completed': 'Der Einstieg ist bereits abgeschlossen',
  'Homeworld already claimed': 'Du hast bereits eine Heimatwelt',
  'Celestial object already claimed': 'Der Himmelskörper ist bereits vergeben',
  'Selected system is not in your faction starter zone':
    'Das gewählte System liegt nicht in der Startzone deiner Fraktion',

  // research
  'Technology not found': 'Technologie nicht gefunden',
  'Root research cannot be started manually': 'Die Grundforschung kann nicht von Hand gestartet werden',
  'Already researched': 'Bereits erforscht',
  'Required award not owned': 'Der benötigte Award fehlt',
  'Dependencies not met': 'Die Voraussetzungen sind nicht erfüllt',
  'Already in research queue': 'Bereits in der Forschungswarteschlange',
  'Research queue is full': 'Die Forschungswarteschlange ist voll',
  'Cannot target root research': 'Die Grundforschung kann kein Ziel sein',
  'No prerequisites needed': 'Es sind keine Voraussetzungen nötig',
  'No active research to cancel': 'Keine aktive Forschung zum Abbrechen',

  // settings
  'Note not found': 'Notiz nicht gefunden',
  'Invalid setting key: {{0}}': 'Ungültige Einstellung: {{0}}',
  'Invalid setting value: {{0}}': 'Ungültiger Wert für die Einstellung: {{0}}',
  'Current password is incorrect': 'Das aktuelle Passwort ist falsch',
  'Password must be between 8 and 128 characters': 'Das Passwort muss 8 bis 128 Zeichen lang sein',
  'Password is incorrect': 'Das Passwort ist falsch',
  'Description too long (max 2000)': 'Die Beschreibung ist zu lang (höchstens 2000 Zeichen)',
  'Avatar too large (max ~250KB)': 'Der Avatar ist zu groß (höchstens ca. 250 KB)',
  'Avatar must be a data URL image': 'Der Avatar muss eine Bilddatei sein',
  'Vacation mode is already active': 'Der Urlaubsmodus ist bereits aktiv',
  'Vacation mode is not active': 'Der Urlaubsmodus ist nicht aktiv',
  'Deletion request cannot be revoked': 'Der Löschantrag kann nicht zurückgezogen werden',

  // spacecraft
  '{{0}} colony energy required': '{{0}} Energie auf der Kolonie erforderlich',
  'Duplicate module selection for {{0}}': 'Doppelte Modulauswahl für {{0}}',
  '{{0}} does not fit {{1}}': '{{0}} passt nicht in {{1}}',
  '{{0}} is not allowed for {{1}}': '{{0}} ist für {{1}} nicht erlaubt',
  'Wreck must be on the same field': 'Das Wrack muss auf demselben Feld liegen',

  // starmap
  'Region not found': 'Region nicht gefunden',
  'Layer not known': 'Ebene nicht bekannt',
  'Map-only systems cannot be entered': 'Dieses System kann nicht betreten werden',
  'Wormhole not found': 'Wurmloch nicht gefunden',

  // tutorial
  'Unknown tutorial view': 'Unbekannte Tutorial-Ansicht',
  'Unknown tutorial step': 'Unbekannter Tutorial-Schritt',
  'Tutorial view not found': 'Tutorial-Ansicht nicht gefunden',
  'Tutorials are disabled': 'Tutorials sind abgeschaltet',
};
