/**
 * Hutten_daily_Pool: die Aufträge des Hutten-Kartells (siehe DESIGN.md).
 *
 * Reine Daten ohne Abhängigkeit zu anderen Modulen. Neue Aufträge werden einfach am Ende von
 * `HUTTEN_DAILY_POOL` ergänzt; die Ziehung nimmt jeden Eintrag gleich wahrscheinlich.
 */

/** Waren der Familie `Ware_ZEIT_*` (Grafik: `Ware_ZEIT_<name>.png`). */
export type HuttenGood =
  | 'ZEIT_CARGO'
  | 'ZEIT_DATA'
  | 'ZEIT_GONK'
  | 'ZEIT_ROHSPICE'
  | 'ZEIT_SPICE'
  | 'ZEIT_PIRAT';

/** Commodity-IDs der Zeitwaren (game-data/data/commodities/stu-commodity-map.yaml, Bilder assets/commodities/<id>.png). */
export const HUTTEN_GOOD_COMMODITY_IDS: Record<HuttenGood, number> = {
  ZEIT_CARGO: 800000390,
  ZEIT_DATA: 800000391,
  ZEIT_GONK: 800000392,
  ZEIT_ROHSPICE: 800000393,
  ZEIT_SPICE: 800000394,
  ZEIT_PIRAT: 800000395,
};

export type HuttenDifficulty =
  | 'Einfache'
  | 'Schwere'
  | 'Sehr schwere'
  | 'Gefährliche'
  | 'Fragwürdige';
export type HuttenShipHint =
  | 'Frachtschiff'
  | 'Kampfschiff'
  | 'Schweres Kampfschiff';

export interface HuttenReward {
  credits: number;
  prestige: number;
}

export interface HuttenGoodAmount {
  good: HuttenGood;
  amount: number;
}

/** Wie viele Jäger wann auftauchen. */
export interface HuttenChaserSpec {
  /** Anzahl insgesamt (einmal gewürfelt, inklusive). */
  min: number;
  max: number;
  /** Höchstens so viele Jäger gleichzeitig (inklusive Schutzjäger). */
  maxConcurrent: number;
}

/** Szenario eines Auftrags. Die Variante bestimmt, welche Hooks die Integration später braucht. */
export type HuttenScenario =
  | {
      type: 'debris-salvage';
      /** Trümmerfelder im Sektor; in genau einem liegt die Ware. */
      debrisFields: number;
      good: HuttenGood;
    }
  | { type: 'courier'; good: HuttenGood }
  | { type: 'hunt'; targets: number; good: HuttenGood }
  | {
      type: 'smuggle';
      /**
       * Übergaben der Reihe nach. `give`: Ware, die das Hutten-Schiff dem Spieler übergibt; `take`: Ware,
       * die der Spieler dafür abgibt (Tausch). Die nächste Stufe erscheint erst nach der vorigen Übergabe.
       */
      handovers: Array<{ give: HuttenGood; take?: HuttenGood }>;
      chasers: HuttenChaserSpec;
      /** Der Treffpunkt liegt im Fraktionsraum des Gegners. */
      enemyTerritory: true;
    }
  | {
      type: 'sabotage';
      escortFighters: { min: number; max: number };
      reinforcements: { min: number; max: number };
      good: HuttenGood;
    }
  | {
      type: 'escort';
      good: HuttenGood;
      /** Piraten (K-52) insgesamt, in Wellen; die Mindestzahl stammt aus dem ersten Entwurf (2 bis 4). */
      pirates: { min: number; max: number; maxTotal: number };
      /** Nach 2 bis 8 geflogenen Feldern erscheint die erste Welle. */
      firstWaveAfterFields: { min: number; max: number };
    }
  | {
      type: 'distress-signal';
      /** Anzahl Hinweis-Trümmerfelder, bevor der Frachter kommt. */
      hintStages: { min: number; max: number };
      goods: HuttenGood[];
    };

export interface HuttenMissionDef {
  key: string;
  title: string;
  /** `{sector}` wird durch die Sektornummer (1 bis 16, zeilenweise von links oben) ersetzt. */
  description: string;
  difficulty: HuttenDifficulty;
  /** Nur Hinweis im gelben Effekttext, keine Prüfung bei der Annahme. */
  shipHint: HuttenShipHint;
  reward: HuttenReward;
  /** Belohnung nach Zahl der Etappen (Notsignal). Fehlt eine Zahl, gilt `reward`. */
  rewardByStages?: Record<number, HuttenReward>;
  /** Ansehen bei Scheitern (negativ). */
  failurePrestige: number;
  scenario: HuttenScenario;
}

const FAILURE_PRESTIGE = -50;

/**
 * Trümmerfelder haben keine Signatur und lassen sich nicht orten: Aufträge, die danach suchen lassen
 * (Bergungsauftrag, Der verlorene Droid, Notsignal), zahlen den doppelten Lohn.
 */
export const NO_SIGNATURE_REWARD_FACTOR = 2;

const noSignature = (reward: HuttenReward): HuttenReward => ({
  credits: reward.credits * NO_SIGNATURE_REWARD_FACTOR,
  prestige: reward.prestige * NO_SIGNATURE_REWARD_FACTOR,
});

const SMUGGLE_CHASERS: HuttenChaserSpec = { min: 3, max: 10, maxConcurrent: 10 };

export const HUTTEN_DAILY_POOL: ReadonlyArray<HuttenMissionDef> = [
  {
    key: 'salvage',
    title: 'Bergungsauftrag',
    description:
      'Ein Schiff unserer Organisation ist bei einem Raumgefecht zerstört worden, es hat wertvolle Ladung an Board. Finde es und bring mir die Ladung — eine Belohnung wartet auf dich.\nDas Schiff wurde zuletzt in Sektor {sector} gesehen.',
    difficulty: 'Einfache',
    shipHint: 'Frachtschiff',
    reward: noSignature({ credits: 1, prestige: 0 }),
    failurePrestige: FAILURE_PRESTIGE,
    scenario: { type: 'debris-salvage', debrisFields: 1, good: 'ZEIT_CARGO' },
  },
  {
    key: 'lost-droid',
    title: 'Der verlorene Droid',
    description:
      'Ein Schiff unserer Organisation ist bei einem Raumgefecht zerstört worden, es hat einen Droiden mit wertvollen Informationen an Board. Finde es und bring mir die Ladung — eine Belohnung wartet auf dich.\nDas Schiff wurde zuletzt in Sektor {sector} gesehen.',
    difficulty: 'Einfache',
    shipHint: 'Frachtschiff',
    reward: noSignature({ credits: 1, prestige: 0 }),
    failurePrestige: FAILURE_PRESTIGE,
    scenario: { type: 'debris-salvage', debrisFields: 3, good: 'ZEIT_GONK' },
  },
  {
    key: 'data-courier',
    title: 'Der Datenkurier',
    description:
      'Einer unserer Kontaktleute sitzt auf einem Datenspeicher, der nicht in falsche Hände geraten darf. Hol ihn ab und bring ihn zu mir. Du wirst dafür bezahlt.\nDer Kontakt wartet in Sektor {sector}.',
    difficulty: 'Einfache',
    shipHint: 'Frachtschiff',
    reward: { credits: 1, prestige: 0 },
    failurePrestige: FAILURE_PRESTIGE,
    scenario: { type: 'courier', good: 'ZEIT_DATA' },
  },
  {
    key: 'hunt-pirate',
    title: 'Stelle den Piraten',
    description:
      'Ein Pirat macht unserer Organisation das Leben schwer, bring ihn zur Strecke!\nDas Schiff wurde zuletzt in Sektor {sector} gesehen.',
    difficulty: 'Schwere',
    shipHint: 'Kampfschiff',
    reward: { credits: 1, prestige: 50 },
    failurePrestige: FAILURE_PRESTIGE,
    scenario: { type: 'hunt', targets: 1, good: 'ZEIT_PIRAT' },
  },
  {
    key: 'spice-smuggle',
    title: 'Spice-Schmuggel',
    description:
      'Ich habe einen kleinen Transportauftrag. Triff das Schiff in Sektor {sector} und übernimm die Fracht.',
    difficulty: 'Fragwürdige',
    shipHint: 'Kampfschiff',
    reward: { credits: 2, prestige: 0 },
    failurePrestige: FAILURE_PRESTIGE,
    scenario: {
      type: 'smuggle',
      handovers: [{ give: 'ZEIT_SPICE' }],
      chasers: SMUGGLE_CHASERS,
      enemyTerritory: true,
    },
  },
  {
    key: 'dangerous-spice-smuggle',
    title: 'Gefährlicher Spice-Schmuggel',
    description:
      'Ich habe einen kleinen Transportauftrag. Triff das Schiff in Sektor {sector} und übernimm die Fracht.',
    difficulty: 'Fragwürdige',
    shipHint: 'Schweres Kampfschiff',
    reward: { credits: 3, prestige: 0 },
    failurePrestige: FAILURE_PRESTIGE,
    scenario: {
      type: 'smuggle',
      handovers: [
        { give: 'ZEIT_ROHSPICE' },
        { give: 'ZEIT_SPICE', take: 'ZEIT_ROHSPICE' },
      ],
      chasers: SMUGGLE_CHASERS,
      enemyTerritory: true,
    },
  },
  {
    key: 'sabotage',
    title: 'Sabotage im Fraktionsraum',
    description:
      'Der feindliche Aufklärer in Sektor {sector} deckt unsere Routen auf. Schalte ihn aus und nimm mit, was du in den Trümmern findest. Aber sei vorsichtig, die Aufklärer sind nicht allein.',
    difficulty: 'Gefährliche',
    shipHint: 'Schweres Kampfschiff',
    reward: { credits: 3, prestige: 50 },
    failurePrestige: FAILURE_PRESTIGE,
    scenario: {
      type: 'sabotage',
      escortFighters: { min: 3, max: 5 },
      reinforcements: { min: 2, max: 4 },
      good: 'ZEIT_DATA',
    },
  },
  {
    key: 'escort',
    title: 'Geleitschutz',
    description:
      'Ein Frachter von uns muss durch unsichere Gebiete. Begleite ihn sicher zum Handelsposten. Schaffst du es, zahlen wir gut.\nFliege zu deinem Handelsposten und bringe den Frachter sicher her, er wartet dort bereits auf dich.',
    difficulty: 'Gefährliche',
    shipHint: 'Kampfschiff',
    reward: { credits: 2, prestige: 25 },
    failurePrestige: FAILURE_PRESTIGE,
    scenario: {
      type: 'escort',
      good: 'ZEIT_CARGO',
      pirates: { min: 2, max: 6, maxTotal: 6 },
      firstWaveAfterFields: { min: 2, max: 8 },
    },
  },
  {
    key: 'hunt-pirates',
    title: 'Stelle die Piraten',
    description:
      'Piraten machen unserer Organisation das Leben schwer, bring sie zur Strecke!\nDie Schiffe wurden zuletzt in Sektor {sector} gesehen.',
    difficulty: 'Sehr schwere',
    shipHint: 'Kampfschiff',
    reward: { credits: 3, prestige: 50 },
    failurePrestige: FAILURE_PRESTIGE,
    scenario: { type: 'hunt', targets: 3, good: 'ZEIT_PIRAT' },
  },
  {
    key: 'distress-signal',
    title: 'Notsignal',
    description:
      'Wir haben ein schwaches Notsignal in Sektor {sector} aufgefangen, aber die Quelle ist nicht genau zu orten. Findet den Sender und bring zurück, was er bei sich hat.',
    difficulty: 'Einfache',
    shipHint: 'Frachtschiff',
    reward: noSignature({ credits: 1, prestige: 20 }),
    rewardByStages: {
      2: noSignature({ credits: 1, prestige: 20 }),
      3: noSignature({ credits: 1, prestige: 30 }),
      4: noSignature({ credits: 2, prestige: 40 }),
    },
    failurePrestige: FAILURE_PRESTIGE,
    scenario: {
      type: 'distress-signal',
      hintStages: { min: 2, max: 4 },
      goods: ['ZEIT_CARGO', 'ZEIT_DATA'],
    },
  },
];

/** Szenarien, deren Ablauf schon im Spiel steckt. Nur diese Aufträge werden gezogen. */
export const IMPLEMENTED_SCENARIOS: ReadonlySet<HuttenScenario['type']> = new Set([
  'debris-salvage',
  'courier',
  'hunt',
  'distress-signal',
  'smuggle',
  'escort',
  'sabotage',
]);

/** Der Pool der Tagesziehung: alle Aufträge mit fertigem Szenario. */
export const HUTTEN_ACTIVE_POOL: ReadonlyArray<HuttenMissionDef> =
  HUTTEN_DAILY_POOL.filter((mission) => IMPLEMENTED_SCENARIOS.has(mission.scenario.type));
