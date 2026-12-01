export const WIKI_URL = 'https://wiki.swuniverse.net';
export const DISCORD_URL = 'https://discord.com/invite/vvUwR6UZbB';

// SWU has no board of its own; the Discord server is the community forum unless VITE_FORUM_URL names one.
export const FORUM_URL: string = import.meta.env.VITE_FORUM_URL || DISCORD_URL;
