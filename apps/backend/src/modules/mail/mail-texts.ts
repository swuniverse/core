import type { Locale } from '@swuniverse/shared';

export interface MailTexts {
  subject: string;
  greeting: (username: string) => string;
  /** Leads to the link when the mail has one. */
  intro: string;
  linkLabel?: string;
  closing: string[];
}

interface LocaleMailTexts {
  verification: MailTexts;
  passwordReset: MailTexts;
  accountDeletion: MailTexts;
  welcome: MailTexts;
  privateMessageSubject: (senderName: string) => string;
}

const hallo = (username: string) => `Hallo ${username},`;
const hello = (username: string) => `Hello ${username},`;

export const MAIL_TEXTS: Record<Locale, LocaleMailTexts> = {
  de: {
    verification: {
      subject: 'Bestätige deine E-Mail-Adresse - Star Wars Universe',
      greeting: hallo,
      intro: 'bitte bestätige deine E-Mail-Adresse, um deinen Account zu aktivieren:',
      linkLabel: 'E-Mail-Adresse bestätigen',
      closing: [
        'Der Link ist 24 Stunden gültig.',
        'Falls du dich nicht registriert hast, kannst du diese Mail ignorieren.',
        '',
        'Star Wars Universe',
      ],
    },
    passwordReset: {
      subject: 'Passwort für Star Wars Universe zurücksetzen',
      greeting: hallo,
      intro: 'über diesen Link kannst du dein Passwort zurücksetzen:',
      linkLabel: 'Passwort zurücksetzen',
      closing: ['Der Link ist 24 Stunden gültig und kann nur einmal verwendet werden.'],
    },
    accountDeletion: {
      subject: 'Kontolöschung für Star Wars Universe bestätigen',
      greeting: hallo,
      intro: 'über diesen Link bestätigst du die Löschung deines Kontos:',
      linkLabel: 'Kontolöschung bestätigen',
      closing: ['Der Link ist 48 Stunden gültig und kann nur einmal verwendet werden.'],
    },
    welcome: {
      subject: 'Willkommen bei Star Wars Universe',
      greeting: hallo,
      intro: 'dein Account bei Star Wars Universe ist aktiv.',
      closing: [
        'Beanspruche im Spiel deine Heimatwelt und gründe deine erste Kolonie.',
        '',
        'Viel Erfolg im Outer Rim!',
        'Star Wars Universe',
      ],
    },
    privateMessageSubject: (senderName) => `Neue Privatnachricht von Spieler ${senderName}`,
  },
  en: {
    verification: {
      subject: 'Confirm your email address - Star Wars Universe',
      greeting: hello,
      intro: 'please confirm your email address to activate your account:',
      linkLabel: 'Confirm email address',
      closing: [
        'The link is valid for 24 hours.',
        'If you did not register, you can ignore this email.',
        '',
        'Star Wars Universe',
      ],
    },
    passwordReset: {
      subject: 'Reset your Star Wars Universe password',
      greeting: hello,
      intro: 'use this link to reset your password:',
      linkLabel: 'Reset password',
      closing: ['The link is valid for 24 hours and can be used only once.'],
    },
    accountDeletion: {
      subject: 'Confirm the deletion of your Star Wars Universe account',
      greeting: hello,
      intro: 'use this link to confirm the deletion of your account:',
      linkLabel: 'Confirm account deletion',
      closing: ['The link is valid for 48 hours and can be used only once.'],
    },
    welcome: {
      subject: 'Welcome to Star Wars Universe',
      greeting: hello,
      intro: 'your Star Wars Universe account is active.',
      closing: [
        'Claim your homeworld in the game and found your first colony.',
        '',
        'Good luck in the Outer Rim!',
        'Star Wars Universe',
      ],
    },
    privateMessageSubject: (senderName) => `New private message from player ${senderName}`,
  },
};

type IdleReason = 'REQUESTED' | 'INACTIVE' | 'VACATION' | 'UNVERIFIED';

interface IdleMailTexts {
  greeting: (username: string) => string;
  warning: Record<'unverified' | 'inactive', { subject: (hours: number) => string; lines: (hours: number) => string[] }>;
  closing: Record<IdleReason, { subject: string; line: string }>;
  farewell: string;
  signature: string[];
}

/** Warnings and closing mails of the idle-account maintenance. */
export const IDLE_MAIL_TEXTS: Record<Locale, IdleMailTexts> = {
  de: {
    greeting: hallo,
    warning: {
      unverified: {
        subject: (hours) => `Star Wars Universe – Löschung wegen fehlender Bestätigung in ${hours} Stunden`,
        lines: (hours) => [
          'du hast dich bei Star Wars Universe registriert, deine E-Mail-Adresse aber noch nicht bestätigt.',
          `Bestätigst du sie nicht innerhalb von ${hours} Stunden, wird dein Konto gelöscht.`,
          'Gab es Probleme bei der Registrierung, melde dich gern bei uns.',
        ],
      },
      inactive: {
        subject: (hours) => `Star Wars Universe – Löschung wegen Inaktivität in ${hours} Stunden`,
        lines: (hours) => [
          'du warst längere Zeit nicht mehr in Star Wars Universe unterwegs.',
          `Meldest du dich nicht innerhalb von ${hours} Stunden wieder an, wird dein Konto gelöscht.`,
          'Wir würden uns freuen, dich wiederzusehen!',
        ],
      },
    },
    closing: {
      REQUESTED: {
        subject: 'Star Wars Universe – Löschung deines Kontos',
        line: 'dein Konto wurde wie von dir beantragt gelöscht.',
      },
      INACTIVE: {
        subject: 'Star Wars Universe – Löschung wegen Inaktivität',
        line: 'du warst längere Zeit nicht mehr aktiv, daher wurde dein Konto gelöscht.',
      },
      VACATION: {
        subject: 'Star Wars Universe – Löschung wegen Inaktivität',
        line: 'du warst sehr lange im Urlaubsmodus und nicht mehr aktiv, daher wurde dein Konto gelöscht.',
      },
      UNVERIFIED: {
        subject: 'Star Wars Universe – Löschung wegen fehlender Bestätigung',
        line: 'du hast deine E-Mail-Adresse nicht bestätigt, daher wurde dein Konto gelöscht.',
      },
    },
    farewell: 'Wir würden uns freuen, dich bald wieder bei uns zu sehen!',
    signature: ['Möge die Macht mit dir sein!', 'Das Team von Star Wars Universe'],
  },
  en: {
    greeting: hello,
    warning: {
      unverified: {
        subject: (hours) => `Star Wars Universe – Unconfirmed account will be deleted in ${hours} hours`,
        lines: (hours) => [
          'you registered for Star Wars Universe but have not confirmed your email address yet.',
          `If you do not confirm it within ${hours} hours, your account will be deleted.`,
          'If you had trouble registering, feel free to contact us.',
        ],
      },
      inactive: {
        subject: (hours) => `Star Wars Universe – Inactive account will be deleted in ${hours} hours`,
        lines: (hours) => [
          'you have not visited Star Wars Universe for a long time.',
          `If you do not log in again within ${hours} hours, your account will be deleted.`,
          'We would be happy to see you again!',
        ],
      },
    },
    closing: {
      REQUESTED: {
        subject: 'Star Wars Universe – Your account was deleted',
        line: 'your account was deleted as you requested.',
      },
      INACTIVE: {
        subject: 'Star Wars Universe – Account deleted due to inactivity',
        line: 'you had not been active for a long time, so your account was deleted.',
      },
      VACATION: {
        subject: 'Star Wars Universe – Account deleted due to inactivity',
        line: 'you had been in vacation mode and inactive for a very long time, so your account was deleted.',
      },
      UNVERIFIED: {
        subject: 'Star Wars Universe – Unconfirmed account deleted',
        line: 'you did not confirm your email address, so your account was deleted.',
      },
    },
    farewell: 'We would be happy to see you again soon!',
    signature: ['May the Force be with you!', 'The Star Wars Universe team'],
  },
};
