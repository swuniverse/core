import { Logger } from '@nestjs/common';
import { MailService } from './mail.service';

describe('MailService password reset mail', () => {
  it('dispatches a reset link without logging or transforming its token', async () => {
    const service = Object.create(MailService.prototype) as MailService;
    const sendMail = jest.spyOn(service, 'sendMail').mockResolvedValue(true);
    const resetUrl = 'https://game.test/reset-password?token=secret-token';

    await service.sendPasswordResetMail(
      'leia@example.test',
      'Leia <Organa>',
      resetUrl,
    );

    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'leia@example.test',
        subject: expect.stringContaining('Passwort'),
        text: expect.stringContaining(resetUrl),
        html: expect.stringContaining(resetUrl),
      }),
    );
    expect(sendMail.mock.calls[0][0].html).toContain('Leia &lt;Organa&gt;');
  });
});

describe('MailService verification mail', () => {
  it('sends a public verification URL with the token in the query string', async () => {
    const service = new MailService({
      get: (key: string) => key === 'PUBLIC_URL' ? 'https://game.test/' : undefined,
    } as never);
    const sendMail = jest.spyOn(service, 'sendMail').mockResolvedValue(true);

    await service.sendVerificationMail('leia@example.test', 'Leia', 'verification-token');

    const mail = sendMail.mock.calls[0][0];
    const expectedUrl = 'https://game.test/verify-email?token=verification-token';
    const href = mail.html?.match(/href="([^"]+)"/)?.[1];
    expect(href).toBe(expectedUrl);
    expect(mail.text).toContain(expectedUrl);

    const parsedUrl = new URL(href!);
    expect(parsedUrl.pathname).toBe('/verify-email');
    expect(parsedUrl.searchParams.get('token')).toBe('verification-token');
  });
});

describe('Private message mail content', () => {
  it('contains the canonical sender subject and the entire plain PM text', async () => {
    const service = Object.create(MailService.prototype) as MailService;
    const send = jest.spyOn(service, 'sendMail').mockResolvedValue(true);
    await service.sendPrivateMessageNotification('han@example.test', 'Leia', 'Hallo Han!\nEine Nachricht.');
    expect(send).toHaveBeenCalledWith({
      to: 'han@example.test', subject: 'Neue Privatnachricht von Spieler Leia', text: 'Hallo Han!\nEine Nachricht.',
    });
  });
});

describe('Mails in English', () => {
  it('writes every account mail in the given language', async () => {
    const service = new MailService({ get: () => undefined } as never);
    const send = jest.spyOn(service, 'sendMail').mockResolvedValue(true);
    await service.sendVerificationMail('a@example.test', 'Leia', 'token', 'en');
    await service.sendPasswordResetMail('a@example.test', 'Leia', 'https://game.test/reset', 'en');
    await service.sendAccountDeletionMail('a@example.test', 'Leia', 'https://game.test/delete', 'en');
    await service.sendWelcomeMail('a@example.test', 'Leia', 'en');
    await service.sendPrivateMessageNotification('a@example.test', 'Leia', 'Text', 'en');
    expect(send.mock.calls.map(([mail]) => mail.subject)).toEqual([
      'Confirm your email address - Star Wars Universe',
      'Reset your Star Wars Universe password',
      'Confirm the deletion of your Star Wars Universe account',
      'Welcome to Star Wars Universe',
      'New private message from player Leia',
    ]);
    expect(send.mock.calls[1][0].text).toContain('Hello Leia,\n\nuse this link to reset your password:\nhttps://game.test/reset');
  });
});

describe('MailService without SMTP', () => {
  afterEach(() => jest.restoreAllMocks());

  it('starts locally and logs complete mail content including action links', async () => {
    const log = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const service = new MailService({ get: () => undefined } as never);
    expect(service.isEnabled()).toBe(false);
    await service.sendPasswordResetMail('leia@example.test', 'Leia', 'http://localhost:5173/reset-password?token=local-token');
    expect(log).toHaveBeenCalledWith(expect.stringContaining('http://localhost:5173/reset-password?token=local-token'));
    expect(log).toHaveBeenCalledWith(expect.stringContaining('leia@example.test'));
  });

  it('reports missing SMTP at production startup and never logs action tokens', async () => {
    const error = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const log = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const service = new MailService({ get: (key: string) => key === 'NODE_ENV' ? 'production' : undefined } as never);
    expect(error).toHaveBeenCalledWith(expect.stringContaining('SMTP not configured'));
    await service.sendVerificationMail('leia@example.test', 'Leia', 'secret-token');
    expect(log).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalledWith(expect.stringContaining('secret-token'));
  });
});
