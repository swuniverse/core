import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DEFAULT_LOCALE, type Locale } from '@swuniverse/shared';
import nodemailer, { type Transporter } from 'nodemailer';
import { MAIL_TEXTS, type MailTexts } from './mail-texts';

export interface SendMailInput {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transporter: Transporter | null;
  private readonly from: string;

  constructor(private readonly config: ConfigService) {
    const host = this.config.get<string>('SMTP_HOST');
    const user = this.config.get<string>('SMTP_USER');
    const pass = this.config.get<string>('SMTP_PASS');
    const port = Number(this.config.get<string>('SMTP_PORT') ?? 587);
    const secure = this.config.get<string>('SMTP_SECURE') === 'true';
    const fromName =
      this.config.get<string>('MAIL_FROM_NAME') ?? 'Star Wars Universe';
    const fromEmail =
      this.config.get<string>('MAIL_FROM_EMAIL') ??
      user ??
      'noreply@swuniverse.net';

    this.from = `${fromName} <${fromEmail}>`;
    this.transporter =
      host && user && pass
        ? nodemailer.createTransport({
            host,
            port,
            secure,
            auth: { user, pass },
          })
        : null;

    if (!this.transporter) {
      if (this.config.get<string>('NODE_ENV') === 'production') {
        this.logger.error('SMTP not configured: outbound mail cannot be delivered in production');
      } else {
        this.logger.log('SMTP not configured; outbound mail is written to the local log');
      }
    }
  }

  isEnabled(): boolean {
    return this.transporter !== null;
  }

  async sendMail(input: SendMailInput): Promise<boolean> {
    if (!this.transporter) {
      if (this.config.get<string>('NODE_ENV') !== 'production') {
        this.logger.log(`Mail to ${input.to} — ${input.subject}\n${input.text}`);
      } else {
        this.logger.error(`Cannot send mail to ${input.to}: SMTP not configured`);
      }
      return false;
    }

    try {
      await this.transporter.sendMail({
        from: this.from,
        to: input.to,
        subject: input.subject,
        text: input.text,
        html: input.html,
      });
      return true;
    } catch (error) {
      this.logger.error(
        `Failed to send mail to ${input.to}`,
        error instanceof Error ? error.stack : String(error),
      );
      return false;
    }
  }

  sendVerificationMail(
    to: string,
    username: string,
    token: string,
    locale: Locale = DEFAULT_LOCALE,
  ): Promise<boolean> {
    const baseUrl = (
      this.config.get<string>('PUBLIC_URL') ??
      this.config.get<string>('CORS_ORIGIN') ??
      'http://localhost:5173'
    ).replace(/\/+$/, '');
    const link = `${baseUrl}/verify-email?token=${encodeURIComponent(token)}`;
    return this.sendTexts(to, username, MAIL_TEXTS[locale].verification, link);
  }

  sendPrivateMessageNotification(
    to: string,
    senderName: string,
    text: string,
    locale: Locale = DEFAULT_LOCALE,
  ): Promise<boolean> {
    return this.sendMail({ to, subject: MAIL_TEXTS[locale].privateMessageSubject(senderName), text });
  }

  sendPasswordResetMail(
    to: string,
    username: string,
    resetUrl: string,
    locale: Locale = DEFAULT_LOCALE,
  ): Promise<boolean> {
    return this.sendTexts(to, username, MAIL_TEXTS[locale].passwordReset, resetUrl);
  }

  sendAccountDeletionMail(
    to: string,
    username: string,
    confirmationUrl: string,
    locale: Locale = DEFAULT_LOCALE,
  ): Promise<boolean> {
    return this.sendTexts(to, username, MAIL_TEXTS[locale].accountDeletion, confirmationUrl);
  }

  sendWelcomeMail(to: string, username: string, locale: Locale = DEFAULT_LOCALE): Promise<boolean> {
    return this.sendTexts(to, username, MAIL_TEXTS[locale].welcome);
  }

  private sendTexts(to: string, username: string, texts: MailTexts, link?: string): Promise<boolean> {
    const greeting = texts.greeting(username);
    const text = [greeting, '', texts.intro, ...(link ? [link] : []), '', ...texts.closing].join('\n');
    const html = [
      greeting,
      texts.intro,
      ...(link ? [{ href: link, label: texts.linkLabel ?? link }] : []),
      ...texts.closing.filter(Boolean),
    ]
      .map((part) =>
        typeof part === 'string'
          ? `<p>${this.escapeHtml(part)}</p>`
          : `<p><a href="${this.escapeHtml(part.href)}">${this.escapeHtml(part.label)}</a></p>`,
      )
      .join('\n');
    return this.sendMail({ to, subject: texts.subject, text, html });
  }

  private escapeHtml(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }
}
