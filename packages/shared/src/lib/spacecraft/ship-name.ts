/** Inline BB-Code tags allowed in ship names. */
export const SHIP_NAME_BB_TAGS = ['b', 'i', 'u', 's', 'color'] as const;

// CSS named colors, excluding contextual CSS keywords such as currentColor.
// This explicit set keeps server validation and BBCode rendering identical.
const BBCODE_NAMED_COLORS = new Set(`
  aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond
  blue blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue
  cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey
  darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon
  darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet
  deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen
  fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew
  hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon
  lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey
  lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey
  lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine
  mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen
  mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite
  navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen
  paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple
  rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell
  sienna silver skyblue slateblue slategray slategrey snow springgreen steelblue tan
  teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen
`.trim().split(/\s+/));

export function normalizeBbCodeColor(value: string | undefined): string | undefined {
  const color = value?.toLowerCase();
  if (color && (/^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/.test(color) || BBCODE_NAMED_COLORS.has(color)))
    return color;
  return undefined;
}

/** Maximum length of the visible ship name (without BB-Code). */
export const SHIP_NAME_MAX_VISIBLE_LENGTH = 40;
/** Maximum length of the stored ship name including BB-Code (column limit). */
export const SHIP_NAME_MAX_RAW_LENGTH = 255;

/** Only the allowed tags count as BB-Code; any other `[text]` stays literal. */
const ANY_TAG = new RegExp(
  `\\[(/?)(${SHIP_NAME_BB_TAGS.join('|')})(?:=([^\\]]*))?\\]`,
  'gi',
);

/** The visible name: allowed BB-Code tags removed, everything else kept. */
export function stripShipNameBbCode(name: string): string {
  return name.replace(ANY_TAG, '');
}

/**
 * Validates a ship name with inline BB-Code.
 * Returns a German error message, or `null` when the name is valid.
 */
export function validateShipName(name: unknown, noun = 'Schiffsname'): string | null {
  if (typeof name !== 'string' || !name.trim())
    return `${noun} darf nicht leer sein`;
  const raw = name.trim();
  if (raw.length > SHIP_NAME_MAX_RAW_LENGTH)
    return `${noun} ist zu lang (Maximum: ${SHIP_NAME_MAX_RAW_LENGTH} Zeichen mit BB-Code)`;
  const open: string[] = [];
  for (const match of raw.matchAll(ANY_TAG)) {
    const closing = match[1] === '/';
    const tag = match[2].toLowerCase();
    if (closing) {
      if (open.pop() !== tag) return `BB-Codes im ${noun} sind nicht korrekt geschlossen`;
    } else {
      if (tag === 'color' && !normalizeBbCodeColor(match[3]))
        return `Ungültige Farbe im ${noun}`;
      open.push(tag);
    }
  }
  if (open.length) return `BB-Codes im ${noun} sind nicht korrekt geschlossen`;
  const visible = stripShipNameBbCode(raw).trim();
  if (!visible) return `${noun} darf nicht nur aus BB-Codes bestehen`;
  if (visible.length > SHIP_NAME_MAX_VISIBLE_LENGTH)
    return `${noun} ist zu lang (Maximum: ${SHIP_NAME_MAX_VISIBLE_LENGTH} sichtbare Zeichen)`;
  return null;
}
