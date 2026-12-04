// Artwork: assets/awards/<KEY>.png (soc-AUD-12b, see assets/README.md).
export const AWARD_CATALOG = [
  { key: 'RESEARCH_STATIONS', description: 'Stationsforschung abgeschlossen', prestige: 10, isNpc: false, image: '/assets/awards/RESEARCH_STATIONS.png' },
  { key: 'RESEARCH_INTERSTELLAR', description: 'Interstellare Forschung abgeschlossen', prestige: 10, isNpc: false, image: '/assets/awards/RESEARCH_INTERSTELLAR.png' },
  { key: 'DATABASE_COMPLETE', description: 'Eine Datenbankkategorie vervollständigt', prestige: 10, isNpc: false, image: '/assets/awards/DATABASE_COMPLETE.png' },
  // STU database category awards (layered star system awards: database-category-award.ts).
  { key: 'DATABASE_SHIP_HULLS', description: 'Der Spieler hat die Raumfahrt gemeistert', prestige: 25, isNpc: false, image: '/assets/awards/DATABASE_SHIP_HULLS.png' },
  { key: 'DATABASE_PLANET_TYPES', description: 'Der Spieler hat alle Planetentypen entdeckt', prestige: 50, isNpc: false, image: '/assets/awards/DATABASE_PLANET_TYPES.png' },
  { key: 'DATABASE_SYSTEM_TYPES', description: 'Der Spieler hat alle Sternensystemtypen entdeckt', prestige: 75, isNpc: false, image: '/assets/awards/DATABASE_SYSTEM_TYPES.png' },
  { key: 'LAYER_EXPLORED', description: 'Eine Galaxieebene vollständig erkundet', prestige: 20, isNpc: false, image: '/assets/awards/LAYER_EXPLORED.png' },
  { key: 'LOTTERY_WINNER', description: 'Gewinner des Hutten-Sabacc', prestige: 5, isNpc: false, image: '/assets/awards/LOTTERY_WINNER.png' },
  { key: 'RPG_DISTINGUISHED_ROLE', description: 'Herausragende Rolle im Rollenspiel', prestige: 10, isNpc: false, image: '/assets/awards/RPG_DISTINGUISHED_ROLE.png' },
  { key: 'COMMUNITY_HELPER', description: 'Verdienste um die Gemeinschaft', prestige: 10, isNpc: false, image: '/assets/awards/COMMUNITY_HELPER.png' },
  { key: 'REBEL_COMMAND_POS', description: 'Auszeichnung des Oberkommandos der Rebellenallianz', prestige: 5, isNpc: true, image: '/assets/awards/REBEL_COMMAND_POS.png' },
  { key: 'REBEL_COMMAND_NEG', description: 'Rüge des Oberkommandos der Rebellenallianz', prestige: 0, isNpc: true, image: '/assets/awards/REBEL_COMMAND_NEG.png' },
  { key: 'IMPERIAL_COMMAND_POS', description: 'Auszeichnung des Imperialen Oberkommandos', prestige: 5, isNpc: true, image: '/assets/awards/IMPERIAL_COMMAND_POS.png' },
  { key: 'IMPERIAL_COMMAND_NEG', description: 'Rüge des Imperialen Oberkommandos', prestige: 0, isNpc: true, image: '/assets/awards/IMPERIAL_COMMAND_NEG.png' },
  { key: 'HUTT_CARTEL_POS', description: 'Gunst des Hutten-Kartells', prestige: 5, isNpc: true, image: '/assets/awards/HUTT_CARTEL_POS.png' },
  { key: 'HUTT_CARTEL_NEG', description: 'Missgunst des Hutten-Kartells', prestige: 0, isNpc: true, image: '/assets/awards/HUTT_CARTEL_NEG.png' },
] as const;
