import type { TutorialDefinitions } from '@swuniverse/shared';

export const TUTORIAL_DEFINITIONS_TOKEN = 'TUTORIAL_DEFINITIONS';

/** German source texts; the English ones are in the frontend's `locales/server.ts`. */
export const TUTORIAL_DEFINITIONS: TutorialDefinitions = {
  version: 3,
  views: {
    maindesk: [
      {
        id: 'maindesk-header',
        title: 'Dein Kommandozentrum',
        text: 'Das Maindesk ist deine Startseite. Hier siehst du, was gerade läuft und wo du gebraucht wirst.',
        targets: ['maindesk-header'],
      },
      {
        id: 'maindesk-first-steps',
        title: 'Erste Schritte',
        text: 'Diese Liste führt dich durch den Anfang. Jeder Punkt hakt sich von selbst ab, sobald du ihn im Spiel erledigt hast. Ein Klick bringt dich an die richtige Stelle.',
        targets: ['first-steps'],
      },
      {
        id: 'maindesk-colonies',
        title: 'Deine Kolonien',
        text: 'Hier siehst du Energie und Lager jeder Kolonie. Ein Klick öffnet sie.',
        targets: ['maindesk-colonies'],
      },
      {
        id: 'maindesk-processes',
        title: 'Laufende Prozesse',
        text: 'Bau, Forschung und Schiffsbau brauchen Zeit. Hier verfolgst du ihren Fortschritt. Du musst nicht online bleiben, alles läuft weiter.',
        targets: ['maindesk-processes'],
      },
      {
        id: 'maindesk-tick',
        title: 'Der Haupttick',
        text: 'Mehrmals am Tag rechnet das Spiel einen Haupttick. Dann produzieren deine Kolonien und deine Forschung kommt voran. Am Computer zeigt die Uhr unten links, wann der nächste kommt.',
        targets: ['tick-clock'],
      },
      {
        id: 'maindesk-limits',
        title: 'Deine Grenzen',
        text: 'Diese Limits bestimmen, wie viele Kolonien und wie viel Crew du haben kannst. Forschung und gut versorgte Kolonien erhöhen sie.',
        targets: ['maindesk-limits'],
      },
      {
        id: 'maindesk-navigation',
        title: 'Navigation',
        text: 'Von hier erreichst du alle Bereiche. Das Fragezeichen oben startet auf jeder erklärten Seite das passende Tutorial.',
        targets: ['main-navigation'],
      },
    ],
    colony: [
      {
        id: 'colony-overview',
        title: 'Kolonie öffnen',
        text: 'Hier stehen alle deine Kolonien. Wähle eine aus, dann geht es auf ihrer Oberfläche weiter.',
        targets: ['colony-overview'],
      },
      {
        id: 'colony-surface',
        title: 'Orbit, Oberfläche, Untergrund',
        text: 'Jedes Kästchen ist ein Feld. Wähle eines, um zu sehen, was dort steht und was du damit tun kannst. Nicht jedes Gebäude passt auf jedes Feld.',
        targets: ['colony-surface'],
      },
      {
        id: 'colony-tabs',
        title: 'Die Koloniebereiche',
        text: 'Über diese Reiter wechselst du zwischen Informationen, Baumenü, Sozialem, Gebäudeschaltung und Einstellungen.',
        targets: ['colony-tabs'],
      },
      {
        id: 'colony-build-menu',
        title: 'Gebäude auswählen',
        text: 'Öffne das Baumenü. Bauen kostet Waren und Energie. Für den Anfang zählen drei Dinge: Energie, Wohnraum und Grundversorgung.',
        targets: ['colony-build-menu'],
      },
      {
        id: 'colony-build-start',
        title: 'Ersten Bauauftrag starten',
        text: 'Wähle im Baumenü ein Gebäude. Die passenden Felder werden markiert. Ein Klick auf eines davon startet den Bau.',
        targets: ['colony-surface'],
        waitFor: 'colony.build.started',
      },
      {
        id: 'colony-energy',
        title: 'Energiebilanz',
        text: 'Links steht dein Vorrat, rechts die Änderung pro Tick. Ist sie rot, verbrauchst du mehr, als du erzeugst. Reicht die Energie nicht, schaltet der Tick Gebäude ab.',
        targets: ['colony-energy'],
      },
      {
        id: 'colony-storage',
        title: 'Lagerbilanz',
        text: 'Hier liegen deine Waren mit ihrer Änderung pro Tick. Ist das Lager voll, geht neuer Ertrag verloren. Dann hilft ein weiteres Lager oder ein Frachtflug.',
        targets: ['colony-storage'],
      },
      {
        id: 'colony-population',
        title: 'Bevölkerung',
        text: 'Die meisten Gebäude brauchen Arbeiter. Neue Einwohner kommen, wenn Wohnraum frei ist, die Grundversorgung reicht und die Einwanderung erlaubt ist. Du findest die Werte unter „Informationen“.',
        targets: ['colony-population'],
      },
      {
        id: 'colony-social',
        title: 'Soziales und Crew',
        text: 'Unter „Soziales“ siehst du, wie viel Crew deine Kolonien hervorbringen, und bildest sie aus. Ohne genug Crew fliegt kein Schiff.',
        targets: ['colony-social'],
      },
      {
        id: 'colony-building-control',
        title: 'Gebäudeschaltung',
        text: 'Wird Energie oder eine Ware knapp, schaltest du hier einzelne Gebäude ab. So entscheidest du selbst, was weiterläuft, und nicht der Tick. Beschädigte Gebäude reparierst du ebenfalls hier.',
        targets: ['colony-building-control'],
      },
      {
        id: 'colony-settings',
        title: 'Kolonie einstellen',
        text: 'In den Einstellungen gibst du deiner Kolonie einen Namen, begrenzt die Bevölkerung und erlaubst oder sperrst die Einwanderung.',
        targets: ['colony-settings'],
      },
    ],
    research: [
      {
        id: 'research-list',
        title: 'Verfügbare Forschung',
        text: 'Forschung schaltet Gebäude, Schiffe und neue Kolonien frei. Wähle einen Eintrag, um mehr zu erfahren.',
        targets: ['research-list'],
      },
      {
        id: 'research-detail',
        title: 'Forschungsdetails',
        text: 'Hier siehst du Kosten und Voraussetzungen. Frühe Forschung kostet Waren wie Doonium, spätere braucht Forschungspunkte aus einem Forschungszentrum.',
        targets: ['research-detail'],
      },
      {
        id: 'research-start',
        title: 'Forschung starten',
        text: 'Starte eine Forschung. Sie kommt mit jedem Haupttick voran. Fehlt die nötige Ware, pausiert sie, bis wieder genug da ist.',
        targets: ['research-start'],
        waitFor: 'research.started',
      },
      {
        id: 'research-target',
        title: 'Ein Ziel setzen',
        text: 'Ist etwas noch gesperrt, öffne es und wähle „Als Ziel setzen“. Fehlende Voraussetzungen werden dann automatisch eingeplant.',
      },
      {
        id: 'research-queue',
        title: 'Forschungswarteschlange',
        text: 'Hier stehen die laufende und die wartenden Forschungen. Sie starten nacheinander, auch wenn du nicht online bist.',
        targets: ['research-queue'],
      },
    ],
    spacecraft: [
      {
        id: 'spacecraft-list',
        title: 'Deine Schiffe',
        text: 'Hier stehen alle deine Schiffe. Zu deiner ersten Kolonie hast du eines geschenkt bekommen. Es wartet dort im Orbit.',
        targets: ['ship-list'],
      },
      {
        id: 'spacecraft-open',
        title: 'Schiff öffnen',
        text: 'Wähle ein Schiff, um es zu steuern. In der Schiffsansicht startet dann ein eigenes Tutorial.',
        targets: ['ship-list'],
      },
      {
        id: 'spacecraft-fleet',
        title: 'Flotten',
        text: 'Schiffe auf demselben Feld kannst du zu einer Flotte zusammenfassen. Der Flottenführer bewegt dann alle gemeinsam.',
        targets: ['ship-list'],
      },
    ],
    ship: [
      {
        id: 'ship-header',
        title: 'Zustand des Schiffs',
        text: 'Oben siehst du Hülle, Schilde, Energie und Crew. Sinkt die Hülle auf null, ist das Schiff zerstört.',
        targets: ['ship-header'],
      },
      {
        id: 'ship-systems',
        title: 'Systeme schalten',
        text: 'Antriebe, Sensoren, Schilde und Waffen schaltest du einzeln. Aktive Systeme verbrauchen Energie. Schalte nur ein, was du gerade brauchst.',
        targets: ['ship-systems'],
      },
      {
        id: 'ship-reactor',
        title: 'Reaktor und Antrieb',
        text: 'Der Reaktor braucht Brennstoff. Lade ihn rechtzeitig nach. Die Reaktorverteilung legt fest, wie viel Leistung in die Energie und wie viel in den Hyperantrieb geht.',
        targets: ['ship-reactor'],
      },
      {
        id: 'ship-navigation',
        title: 'Langstreckensensoren',
        text: 'Schalte die Langstreckensensoren (LSS) ein, um die Umgebung zu sehen. Ohne sie kannst du nur ein Feld weit blind fliegen.',
        targets: ['ship-navigation'],
      },
      {
        id: 'ship-flight',
        title: 'Losfliegen',
        text: 'Klicke auf ein Feld in gerader Linie. Das Schiff fliegt sofort los. Im System fliegst du mit dem Sublichtantrieb, zwischen den Systemen mit dem Hyperantrieb.',
        targets: ['ship-navigation'],
        waitFor: 'spacecraft.flight.started',
      },
      {
        id: 'ship-field',
        title: 'Das aktuelle Feld',
        text: 'Hier steht, wo du bist und was du dort tun kannst: in ein System einfliegen, ein Feld scannen, kartographieren oder Waren mit einer Kolonie austauschen.',
        targets: ['ship-field'],
      },
      {
        id: 'ship-nearby',
        title: 'Nahbereichssensoren',
        text: 'Die Nahbereichssensoren (NBS) zeigen, wer auf deinem Feld ist. Von hier scannst du andere Schiffe, übergibst Fracht, dockst an oder greifst an.',
        targets: ['ship-nearby'],
      },
      {
        id: 'ship-storage',
        title: 'Frachtraum',
        text: 'Das hat dein Schiff geladen. Zum Be- und Entladen muss das Ziel auf demselben Feld sein.',
        targets: ['ship-storage'],
      },
      {
        id: 'ship-docking',
        title: 'Andocken',
        text: 'An Stationen kannst du andocken, wenn ihr Besitzer es erlaubt. Zum Weiterfliegen dockst du wieder ab.',
        targets: ['ship-docking'],
      },
      {
        id: 'ship-alert',
        title: 'Alarmstufe und Kampf',
        text: 'Grün: Schilde und Waffen sind aus. Bei Gelb schalten sich die Nahbereichssensoren ein. Erst im Kampf versucht das Schiff, Schilde und Strahlenwaffen zu aktivieren. Rot: Es reagiert auf alle, die keine Freunde sind. Vorsicht, Rot kann einen Kampf auslösen.',
        targets: ['ship-alarm'],
      },
      {
        id: 'ship-actions',
        title: 'Schnellzugriff',
        text: 'Hier findest du Karte, Kommunikation, Reparatur und den Sparmodus. Parkst du ein Schiff länger, spart „Energieverbrauch minimieren“ viel Energie.',
        targets: ['ship-actions'],
      },
    ],
    starmap: [
      {
        id: 'starmap-layers',
        title: 'Kartenebenen',
        text: 'Die Galaxis besteht aus mehreren Ebenen. Hier wechselst du zwischen denen, die du schon kennst.',
        targets: ['map-layer'],
      },
      {
        id: 'starmap-navigation',
        title: 'Sternenkarte bewegen',
        text: 'Ziehe die Karte, zoome hinein oder heraus und blende Einträge ein oder aus.',
        targets: ['map-view-controls'],
      },
      {
        id: 'starmap-explore',
        title: 'Erkunden',
        text: 'Unbekannte Felder deckst du mit deinen Schiffen auf. Was ihre Langstreckensensoren unterwegs erfassen, erscheint danach auf dieser Karte.',
      },
      {
        id: 'starmap-systems',
        title: 'Systeme kartographieren',
        text: 'Wähle ein System, um Einzelheiten zu sehen. Vollständig bekannt wird es erst durch Kartographie. Dafür braucht dein Schiff ein aktives Astrometrie-Labor. Fliege alle Messpunkte an und finalisiere die Kartographie dann im Schiff.',
        targets: ['map-system-details'],
      },
      {
        id: 'starmap-front',
        title: 'Galaktischer Bürgerkrieg',
        text: 'Imperium und Rebellenallianz kämpfen um wichtige Systeme. Kennst du eines davon, erscheint „Einsätze“ in der Navigation. Dort gibt es einen eigenen Rundgang.',
      },
      {
        id: 'starmap-legend',
        title: 'Kartenlegende',
        text: 'Die Legende erklärt alle Symbole.',
        targets: ['map-legend'],
      },
    ],
    messages: [
      {
        id: 'messages-folders',
        title: 'Deine Nachrichtenordner',
        text: 'Post von Spielern und Berichte deiner Schiffe, Kolonien und deines Handels landen in eigenen Ordnern. Bei einem Angriff findest du den Bericht hier.',
        targets: ['message-folders'],
      },
      {
        id: 'messages-compose',
        title: 'Nachricht verfassen',
        text: 'Wähle einen Empfänger und schreibe deinen Text. Du kannst andere Spieler auch direkt über ihr Profil oder ihr Schiff anschreiben.',
        targets: ['message-compose'],
      },
      {
        id: 'messages-contacts',
        title: 'Freund oder Feind',
        text: 'Als Kontakt kannst du Spieler als Freund oder Feind einstufen. Danach richten sich auch deine Schiffe bei Alarm Gelb und Rot.',
      },
    ],
    holonet: [
      {
        id: 'holonet-read',
        title: 'Das HoloNet-Archiv',
        text: 'Im HoloNet schreiben Spieler öffentlich: Neuigkeiten, Handel, Rekrutierung und Rollenspiel. Mit Kategorien und Suche findest du, was dich interessiert.',
        targets: ['holonet-archive'],
      },
      {
        id: 'holonet-write',
        title: 'Im HoloNet schreiben',
        text: 'Mit Titel, Kategorie und Text veröffentlichst du einen eigenen Beitrag. Alle Spieler können ihn lesen. Du musst nichts schreiben, um weiterzukommen.',
        targets: ['holonet-compose'],
      },
      {
        id: 'holonet-plots',
        title: 'Rollenspiel-Plots',
        text: 'Mehrere Beiträge einer Geschichte lassen sich zu einem Plot verbinden. So kannst du eine Handlung von Anfang an lesen oder selbst mitspielen.',
      },
    ],
    trade: [
      {
        id: 'trade-tabs',
        title: 'Der Handel',
        text: 'Hier findest du Angebote, deine Warenkonten, die Versorgungsstelle deiner Fraktion und die Geschäfte des Hutten-Kartells.',
        targets: ['trade-tabs'],
      },
      {
        id: 'trade-license',
        title: 'Handelslizenz',
        text: 'Zum Handeln brauchst du eine Lizenz. Fliege mit einem Schiff zu einem Handelsposten und kaufe sie dort. Sie gilt für begrenzte Zeit.',
      },
      {
        id: 'trade-accounts',
        title: 'Warenkonten',
        text: 'Gehandelt wird mit Waren, die auf deinem Konto am Handelsposten liegen. Bring sie mit einem Schiff dorthin und hole Gekauftes genauso ab.',
        targets: ['trade-tabs'],
      },
      {
        id: 'trade-offers',
        title: 'Eigene Angebote',
        text: 'Du legst fest, was du gibst und was du dafür willst. Die angebotene Ware wird reserviert, bis jemand annimmt oder du das Angebot zurückziehst.',
        targets: ['trade-tabs'],
      },
      {
        id: 'trade-hutts',
        title: 'Das Hutten-Kartell',
        text: 'Die Hutten bieten Deals, Droiden und eine Runde Sabacc an. Gebote werden sofort abgebucht. Wirst du überboten, bekommst du sie zurück.',
        targets: ['trade-tabs'],
      },
    ],
    alliances: [
      {
        id: 'alliances-list',
        title: 'Allianzen',
        text: 'Eine Allianz ist ein Bündnis von Spielern derselben Fraktion. Sie helfen sich beim Aufbau, im Handel und im Kampf.',
        targets: ['alliance-list'],
      },
      {
        id: 'alliances-join',
        title: 'Beitreten',
        text: 'Öffne eine offene Allianz deiner Fraktion und bewirb dich. Eine kurze Nachricht an die Leitung hilft dabei.',
        targets: ['alliance-list'],
      },
      {
        id: 'alliances-actions',
        title: 'Gründen und verwalten',
        text: 'Du kannst auch selbst eine Allianz gründen. Als Mitglied findest du hier das Forum und alles, was dein Amt dir erlaubt.',
        targets: ['alliance-actions'],
      },
      {
        id: 'alliances-diplomacy',
        title: 'Diplomatie',
        text: 'Allianzen schließen Verträge oder erklären Krieg. Das bestimmt mit, auf wen deine Schiffe bei Alarm reagieren.',
      },
    ],
    database: [
      {
        id: 'database-progress',
        title: 'Deine Entdeckungen',
        text: 'Die Datenbank sammelt, was du entdeckt hast. Hier siehst du, wie weit du schon bist.',
        targets: ['database-progress'],
      },
      {
        id: 'database-topics',
        title: 'Nachschlagen',
        text: 'Hier findest du Systeme, Schiffe, Planeten und Waren, dazu Siedler und Ranglisten.',
        targets: ['database-topics'],
      },
      {
        id: 'database-discover',
        title: 'Neue Einträge',
        text: 'Neue Einträge bekommst du, wenn du fremde Schiffe scannst, Systeme kartographierst und unbekannte Gebiete bereist.',
      },
    ],
    stations: [
      {
        id: 'stations-list',
        title: 'Deine Stationen',
        text: 'Hier stehen deine Stationen mit Zustand, Crew und Andockplätzen. Ein Klick öffnet die Steuerung.',
        targets: ['station-list'],
      },
      {
        id: 'stations-roles',
        title: 'Aufgaben',
        text: 'Jede Station hat eine Rolle: Werften bauen und reparieren Schiffe, Sensorphalangen überwachen den Raum, Depots versorgen andere Schiffe.',
        targets: ['station-list'],
      },
      {
        id: 'stations-care',
        title: 'Stationen versorgen',
        text: 'Auch eine Station braucht Energie und Crew. Behalte beides im Blick, denn sie kann nicht wegfliegen.',
        targets: ['station-list'],
      },
    ],
    events: [
      {
        id: 'events-list',
        title: 'Ereignisse',
        text: 'Hier liest du, was in der Galaxis passiert: Kämpfe, neue Kolonien und Diplomatie.',
        targets: ['event-list'],
      },
      {
        id: 'events-filter',
        title: 'Ereignisse filtern',
        text: 'Grenze die Liste nach Art oder Stichwort ein, um etwas Bestimmtes zu finden.',
        targets: ['event-filter'],
      },
    ],
  },
};

export function validateTutorialDefinitions<T extends TutorialDefinitions>(
  definitions: T,
): T {
  if (!Number.isInteger(definitions.version) || definitions.version < 1) {
    throw new Error('Tutorial definition version must be a positive integer');
  }

  const globalIds = new Set<string>();
  for (const steps of Object.values(definitions.views)) {
    for (const step of steps) {
      if (globalIds.has(step.id)) {
        throw new Error(`Duplicate tutorial step id "${step.id}"`);
      }
      globalIds.add(step.id);
    }
  }

  return definitions;
}
