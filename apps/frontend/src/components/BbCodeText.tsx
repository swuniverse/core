import { useState, type ReactNode } from 'react';
import { ALLIANCE_BANNER_URL_PATTERN, SHIP_NAME_BB_TAGS } from '@swuniverse/shared';

export type BbCodeTextProps = {
  text: string | null | undefined;
  className?: string;
  as?: 'div' | 'p' | 'span';
  /** Renders server-rendered `[img]` alliance banner URLs as images. */
  allowBannerImages?: boolean;
  /** Renders validated HTTPS image URLs in player profiles and HoloNet posts. */
  allowExternalImages?: boolean;
  /** Only inline formatting (b, i, u, s, color); other tags stay literal text. */
  inlineOnly?: boolean;
  /** Only these tags are parsed; other tags stay literal text. */
  allowedTags?: readonly string[];
};

/**
 * STU `ColonyMessageBbCodeDefinitionSet`. STU's `[translate]` is left out on
 * purpose: SWU has no translation service, so it stays literal text.
 */
export const COLONY_MESSAGE_BB_TAGS = [
  'b',
  'i',
  'u',
  'h2',
  'h3',
  'quote',
  'color',
  'img',
] as const;

type Tag =
  | 'b'
  | 'i'
  | 'u'
  | 's'
  | 'h2'
  | 'h3'
  | 'quote'
  | 'code'
  | 'url'
  | 'img'
  | 'color'
  | 'translate';

type Part = {
  literal: string;
  node: ReactNode;
};

type Frame = {
  tag: Tag;
  attr: string | undefined;
  startLiteral: string;
  children: Part[];
  translationChildren?: Part[];
  inTranslation?: boolean;
};

const TAG_PATTERN =
  /\[(\/?)(b|i|u|s|h2|h3|quote|code|url|img|color|translate|translation)(?:=([^\]]*))?\]/gi;

function textPart(text: string): Part {
  return { literal: text, node: text };
}

function partsLiteral(parts: Part[]): string {
  let literal = '';
  for (const part of parts) literal += part.literal;
  return literal;
}

function partsNodes(parts: Part[]): ReactNode[] {
  return parts.map((part) => part.node);
}

function isSafeUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function isSafeExternalImageUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return (
      parsed.protocol === 'https:' &&
      /\.(?:png|jpe?g|webp)$/i.test(parsed.pathname)
    );
  } catch {
    return false;
  }
}

const SAFE_NAMED_COLORS = new Set([
  'aqua',
  'black',
  'blue',
  'fuchsia',
  'gray',
  'green',
  'lime',
  'maroon',
  'navy',
  'olive',
  'purple',
  'red',
  'silver',
  'teal',
  'white',
  'yellow',
]);

function safeColor(value: string | undefined): string | undefined {
  if (!value) return undefined;

  const normalized = value.toLowerCase();
  if (/^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/.test(normalized)) return normalized;
  return SAFE_NAMED_COLORS.has(normalized) ? normalized : undefined;
}

function frameChildren(frame: Frame): Part[] {
  if (frame.tag === 'translate' && frame.inTranslation) {
    frame.translationChildren ??= [];
    return frame.translationChildren;
  }
  return frame.children;
}

function appendPart(stack: Frame[], root: Part[], part: Part) {
  const frame = stack.at(-1);
  const parent = frame ? frameChildren(frame) : root;
  parent.push(part);
}

function TranslationText({
  primary,
  translated,
}: {
  primary: ReactNode[];
  translated: ReactNode[];
}) {
  const [showTranslation, setShowTranslation] = useState(false);
  return (
    <button
      type="button"
      onClick={() => setShowTranslation((value) => !value)}
      className="inline cursor-pointer border-0 bg-transparent p-0 text-inherit underline decoration-swu-primary/70 underline-offset-2 hover:text-swu-primary"
      title="Übersetzung anzeigen"
    >
      {showTranslation ? translated : primary}
    </button>
  );
}

function renderFrame(
  frame: Frame,
  endLiteral: string,
  nextKey: () => string,
  allowBannerImages: boolean,
  allowExternalImages: boolean,
): Part {
  const translationLiteral = frame.translationChildren
    ? `[translation]${partsLiteral(frame.translationChildren)}`
    : '';
  const literal = `${frame.startLiteral}${partsLiteral(frame.children)}${translationLiteral}${endLiteral}`;
  const children = partsNodes(frame.children);

  switch (frame.tag) {
    case 'b':
      return { literal, node: <strong key={nextKey()}>{children}</strong> };
    case 'i':
      return { literal, node: <em key={nextKey()}>{children}</em> };
    case 'u':
      return {
        literal,
        node: (
          <span key={nextKey()} className="underline">
            {children}
          </span>
        ),
      };
    case 's':
      return {
        literal,
        node: (
          <span key={nextKey()} className="line-through">
            {children}
          </span>
        ),
      };
    case 'h2':
      return {
        literal,
        node: (
          <h2 key={nextKey()} className="my-3 text-lg font-bold text-swu-primary">
            {children}
          </h2>
        ),
      };
    case 'h3':
      return {
        literal,
        node: (
          <h3 key={nextKey()} className="my-2 text-base font-bold text-swu-primary">
            {children}
          </h3>
        ),
      };
    case 'quote':
      return {
        literal,
        node: (
          <blockquote
            key={nextKey()}
            className="my-2 border-l-2 border-swu-border/70 pl-3 text-swu-muted/90"
          >
            {children}
          </blockquote>
        ),
      };
    case 'code':
      return {
        literal,
        node: (
          <code
            key={nextKey()}
            className="block whitespace-pre-wrap rounded border border-swu-border/60 bg-swu-bg/70 px-2 py-1 font-mono text-[0.95em] text-swu-primary"
          >
            {partsLiteral(frame.children)}
          </code>
        ),
      };
    case 'url': {
      const href = frame.attr ?? partsLiteral(frame.children).trim();
      if (!isSafeUrl(href)) return textPart(literal);

      return {
        literal,
        node: (
          <a
            key={nextKey()}
            href={href}
            target="_blank"
            rel="noreferrer"
            className="text-swu-accent underline hover:text-swu-primary"
          >
            {children}
          </a>
        ),
      };
    }
    case 'color': {
      const color = safeColor(frame.attr);
      if (!color) return textPart(literal);

      return {
        literal,
        node: (
          <span key={nextKey()} style={{ color }}>
            {children}
          </span>
        ),
      };
    }
    case 'img': {
      const src = partsLiteral(frame.children).trim();
      if (allowBannerImages) {
        if (!ALLIANCE_BANNER_URL_PATTERN.test(src)) return textPart(literal);
        return {
          literal,
          node: (
            <img
              key={nextKey()}
              src={src}
              alt="Allianzbanner"
              className="my-2 h-auto max-w-full"
            />
          ),
        };
      }
      if (!allowExternalImages || !isSafeExternalImageUrl(src)) {
        return textPart(literal);
      }
      return {
        literal,
        node: (
          <img
            key={nextKey()}
            src={src}
            alt=""
            referrerPolicy="no-referrer"
            loading="lazy"
            className="my-2 h-auto max-h-96 max-w-full"
          />
        ),
      };
    }
    case 'translate': {
      const translated = frame.translationChildren;
      if (!translated || translated.length === 0) return textPart(literal);
      return {
        literal,
        node: (
          <TranslationText
            key={nextKey()}
            primary={children}
            translated={partsNodes(translated)}
          />
        ),
      };
    }
  }
}

function parseBbCode(
  text: string,
  allowBannerImages: boolean,
  allowExternalImages: boolean,
  allowedTags?: readonly string[],
): ReactNode[] {
  const root: Part[] = [];
  const stack: Frame[] = [];
  let lastIndex = 0;
  let keyCounter = 0;
  const nextKey = () => `bbcode-${keyCounter++}`;

  TAG_PATTERN.lastIndex = 0;

  for (let match = TAG_PATTERN.exec(text); match; match = TAG_PATTERN.exec(text)) {
    const [token, closingSlash, rawTag, attr] = match;
    const tokenIndex = match.index;

    if (rawTag.toLowerCase() !== 'color' && token.endsWith('=]')) continue;
    if (allowedTags && !allowedTags.includes(rawTag.toLowerCase())) continue;

    if (tokenIndex > lastIndex) {
      appendPart(stack, root, textPart(text.slice(lastIndex, tokenIndex)));
    }

    const rawLowerTag = rawTag.toLowerCase();
    const top = stack.at(-1);

    if (top?.tag === 'code' && !(closingSlash && rawLowerTag === 'code')) {
      appendPart(stack, root, textPart(token));
    } else if (!closingSlash && rawLowerTag === 'translation') {
      if (top?.tag === 'translate') {
        top.inTranslation = true;
        top.translationChildren ??= [];
      } else {
        appendPart(stack, root, textPart(token));
      }
    } else if (rawLowerTag === 'translation') {
      appendPart(stack, root, textPart(token));
    } else {
      const tag = rawLowerTag as Tag;
      if (closingSlash) {
        if (top?.tag === tag) {
          const frame = stack.pop()!;
          appendPart(
            stack,
            root,
            renderFrame(
              frame,
              token,
              nextKey,
              allowBannerImages,
              allowExternalImages,
            ),
          );
        } else {
          appendPart(stack, root, textPart(token));
        }
      } else {
        stack.push({ tag, attr, startLiteral: token, children: [] });
      }
    }

    lastIndex = TAG_PATTERN.lastIndex;
  }

  if (lastIndex < text.length) appendPart(stack, root, textPart(text.slice(lastIndex)));

  while (stack.length > 0) {
    const frame = stack.pop()!;
    const translationLiteral = frame.translationChildren
      ? `[translation]${partsLiteral(frame.translationChildren)}`
      : '';
    appendPart(
      stack,
      root,
      textPart(
        `${frame.startLiteral}${partsLiteral(frame.children)}${translationLiteral}`,
      ),
    );
  }

  return partsNodes(root);
}

export function BbCodeText({
  text,
  className,
  as = 'div',
  allowBannerImages = false,
  allowExternalImages = false,
  inlineOnly = false,
  allowedTags,
}: BbCodeTextProps) {
  const Component = as;

  return (
    <Component className={className}>
      {parseBbCode(
        text ?? '',
        allowBannerImages,
        allowExternalImages,
        inlineOnly ? SHIP_NAME_BB_TAGS : allowedTags,
      )}
    </Component>
  );
}
