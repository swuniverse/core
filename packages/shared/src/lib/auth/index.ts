import type { Locale } from '../i18n/index.js';

export const VACATION_DELAY_MS = 48 * 60 * 60 * 1000;

export interface VacationState {
  vacationMode: boolean;
  vacationStartedAt: Date | string | null;
}

export function isVacationEffective(
  user: VacationState,
  now: Date = new Date(),
): boolean {
  if (!user.vacationMode || !user.vacationStartedAt) return false;
  return now.getTime() - new Date(user.vacationStartedAt).getTime() > VACATION_DELAY_MS;
}

export interface RegisterDto {
  username: string;
  email: string;
  password: string;
  factionId: number;
  language?: Locale;
}

export interface RegisterResponse {
  message: string;
  email: string;
}

export interface LoginDto {
  username: string;
  password: string;
}

export interface LostPasswordDto {
  login: string;
}

export interface ResetPasswordDto {
  token: string;
  password: string;
}

export interface VerifyEmailDto {
  token: string;
}

export interface UpdateVerificationEmailDto {
  email: string;
}

export enum AccountDeletionMark {
  None = 0,
  Requested = 1,
  Confirmed = 2,
  Forbidden = 3,
  Executed = 4,
}

export interface AuthFeaturesDto {
  passwordReset: boolean;
  emailVerification: boolean;
  accountDeletion: boolean;
}

export interface AuthMessageDto {
  message: string;
}

export interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  user: UserProfile;
  vacationEnded?: boolean;
  defaultView?: string;
}

export interface UserProfile {
  id: number;
  username: string;
  displayName?: string | null;
  displayNameMarkup?: string | null;
  avatar?: string | null;
  email: string;
  emailVerifiedAt?: string | null;
  faction?: Faction | null;
  prestige: number;
  onboardingCompleted?: boolean;
  starterColonyId?: number | null;
  isAdmin?: boolean;
  permissions?: string[];
  createdAt: string;
  deletionMark?: AccountDeletionMark;
  /** STU: the "Stationen" menu entry; delivered by GET /auth/me. */
  hasStationsNavigation?: boolean;
}

export interface JwtPayload {
  sub: number;
  username: string;
  faction?: Faction | null;
  permissions?: string[];
  iat?: number;
  exp?: number;
}

export enum Faction {
  REBEL_ALLIANCE = 'REBEL_ALLIANCE',
  GALACTIC_EMPIRE = 'GALACTIC_EMPIRE',
}

/** Supported interface token palettes. */
export const INTERFACE_COLOR_SCHEMES = ['default', 'contrast', 'faction'] as const;
export type InterfaceColorScheme = typeof INTERFACE_COLOR_SCHEMES[number];

/** Selectable start pages (STU `getFilteredViews`: every module except game, index and notes). */
export const DEFAULT_VIEWS = [
  { key: 'maindesk', label: 'Maindesk (Dashboard)', path: '/' },
  { key: 'colonies', label: 'Kolonien', path: '/colonies' },
  { key: 'spacecraft', label: 'Schiffe', path: '/spacecraft' },
  { key: 'stations', label: 'Stationen', path: '/stations' },
  { key: 'messages', label: 'Nachrichten', path: '/messages' },
  { key: 'holonet', label: 'HoloNet', path: '/holonet' },
  { key: 'research', label: 'Forschung', path: '/research' },
  { key: 'trade', label: 'Handel', path: '/trade' },
  { key: 'alliance', label: 'Allianz', path: '/alliances' },
  { key: 'database', label: 'Datenbank', path: '/database' },
  { key: 'history', label: 'Ereignisse', path: '/events' },
  { key: 'starmap', label: 'Sternenkarte', path: '/starmap' },
  { key: 'settings', label: 'Einstellungen', path: '/settings' },
  { key: 'profile', label: 'Eigenes Profil', path: '/players/:me' },
  { key: 'admin', label: 'Admin', path: '/admin', adminOnly: true },
] as const;
export type DefaultView = typeof DEFAULT_VIEWS[number]['key'];

/** Route of a stored start page; unknown keys fall back to the maindesk. */
export function defaultViewPath(key: string | null | undefined, userId: number): string {
  const view = DEFAULT_VIEWS.find((candidate) => candidate.key === key);
  return view ? view.path.replace(':me', String(userId)) : '/';
}

export * from './player-name.js';
