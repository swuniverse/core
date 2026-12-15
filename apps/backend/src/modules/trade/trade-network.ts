const TRADE_NETWORK_NAMES: Record<number, string> = {
  800100001: 'Imperiales Versorgungsnetz',
  800100002: 'Versorgungsnetz der Rebellenallianz',
  800100003: 'Hutten-Handelsnetz',
};

/** Player networks are numbered after their owner (tmw-T12a). */
export function tradeNetworkName(networkId: number, ownerName?: string | null): string {
  return ownerName ? `Handelsnetz von ${ownerName}` : TRADE_NETWORK_NAMES[networkId] ?? `Handelsnetz ${networkId}`;
}
