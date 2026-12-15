export type GameDataCliOptions = {
  command: 'seed' | 'snapshot' | 'export';
  snapshot?: string;
  output?: string;
  outputDir?: string;
  domain?: string;
};

export function parseGameDataCliOptions(args: string[]): GameDataCliOptions {
  const [command, ...flags] = args;
  if (command !== 'seed' && command !== 'snapshot' && command !== 'export')
    throw new Error(
      'Aufruf: game-data-cli seed [--snapshot=<datei>] | snapshot [--output=<datei>] | export [--domain=<bereich>] [--output-dir=<verzeichnis>]',
    );
  const options: GameDataCliOptions = { command };
  const names: Record<string, keyof Omit<GameDataCliOptions, 'command'>> = {
    '--snapshot': 'snapshot',
    '--output': 'output',
    '--output-dir': 'outputDir',
    '--domain': 'domain',
  };
  const allowed =
    command === 'seed'
      ? ['snapshot']
      : command === 'snapshot'
        ? ['output']
        : ['domain', 'outputDir'];
  for (const flag of flags) {
    const separator = flag.indexOf('=');
    const key = names[flag.slice(0, separator)];
    const value = flag.slice(separator + 1);
    if (separator < 0 || !key || !allowed.includes(key) || !value.trim())
      throw new Error(`Ungültige Option: ${flag}`);
    if (options[key] !== undefined) throw new Error(`Doppelte Option: ${flag}`);
    options[key] = value;
  }
  if (
    options.domain &&
    !['ship_building', 'fabrication', 'commodities', 'trade_torpedoes', 'buildings', 'field_rules', 'upgrades', 'colonies', 'research', 'combat', 'surfaces'].includes(options.domain)
  )
    throw new Error(`Unbekannter Spieldaten-Bereich: ${options.domain}`);
  return options;
}
