import { connect, type Socket } from 'node:net';
import { hostname } from 'node:os';
import { connect as connectTls } from 'node:tls';

export type EmailMessage = { to: string; subject: string; text: string };
export type EmailSender = (message: EmailMessage) => Promise<void>;
export type SmtpConfig = { host: string; port: number; user?: string | undefined; password?: string | undefined; from: string };

const TIMEOUT_MS = 15_000;
const oneLine = (value: string) => value.replace(/[\r\n]+/g, ' ').trim();
const addressOf = (value: string) => oneLine(/<([^>]+)>/.exec(value)?.[1] ?? value).replace(/[<>\s]/g, '');
const encoded = (value: string) => (/^[\x20-\x7e]*$/.test(value) ? value : `=?UTF-8?B?${Buffer.from(value, 'utf8').toString('base64')}?=`);
const fromHeader = (value: string) => {
  const name = /^(.*)<[^>]+>\s*$/.exec(oneLine(value))?.[1]?.trim().replace(/^"|"$/g, '');
  return name ? `${encoded(name)} <${addressOf(value)}>` : addressOf(value);
};

/** Reads whole SMTP replies ("250-..." lines up to "250 ...") from a socket. */
function replies(socket: Socket) {
  let buffer = '';
  let lines: string[] = [];
  const ready: string[][] = [];
  let waiting: { resolve(value: string[]): void; reject(error: Error): void } | null = null;
  let failure: Error | null = null;
  const fail = (error: Error) => {
    failure = error;
    waiting?.reject(error);
    waiting = null;
  };
  const onData = (chunk: Buffer) => {
    buffer += chunk.toString('utf8');
    for (let end = buffer.indexOf('\n'); end >= 0; end = buffer.indexOf('\n')) {
      const line = buffer.slice(0, end).replace(/\r$/, '');
      buffer = buffer.slice(end + 1);
      lines.push(line);
      if (/^\d{3}( |$)/.test(line)) {
        if (waiting) {
          waiting.resolve(lines);
          waiting = null;
        } else {
          ready.push(lines);
        }
        lines = [];
      }
    }
  };
  const onClose = () => fail(new Error('The mail server closed the connection.'));
  const onTimeout = () => {
    fail(new Error('The mail server did not answer in time.'));
    socket.destroy();
  };
  socket.on('data', onData).on('error', fail).on('close', onClose).setTimeout(TIMEOUT_MS, onTimeout);
  return {
    next: () =>
      new Promise<string[]>((resolve, reject) => {
        const queued = ready.shift();
        if (queued) {
          resolve(queued);
        } else if (failure) {
          reject(failure);
        } else {
          waiting = { resolve, reject };
        }
      }),
    release: () => {
      socket.off('data', onData).off('error', fail).off('close', onClose).off('timeout', onTimeout);
    },
  };
}

/** A small SMTP client: TLS on port 465, STARTTLS otherwise. A password is never sent without encryption, except to this machine. */
export function smtpSender(config: SmtpConfig): EmailSender {
  return async (message) => {
    const direct = config.port === 465;
    let socket: Socket = direct ? connectTls({ host: config.host, port: config.port, servername: config.host }) : connect({ host: config.host, port: config.port });
    let reader = replies(socket);
    const expect = async (code: string, command?: string) => {
      if (command !== undefined) {
        socket.write(`${command}\r\n`);
      }
      const reply = await reader.next();
      if (!reply.at(-1)!.startsWith(code)) {
        throw new Error(`Mail server: ${reply.at(-1)!.slice(0, 200)}`);
      }
      return reply;
    };
    try {
      await expect('220');
      const greeting = `EHLO ${hostname().replace(/[^\w.-]/g, '') || 'localhost'}`;
      let features = await expect('250', greeting);
      let secure = direct;
      if (!secure && features.some((line) => /STARTTLS/i.test(line))) {
        await expect('220', 'STARTTLS');
        reader.release();
        socket = connectTls({ socket, servername: config.host });
        reader = replies(socket);
        features = await expect('250', greeting);
        secure = true;
      }
      if (config.user && config.password) {
        if (!secure && !['localhost', '127.0.0.1', '::1'].includes(config.host)) {
          throw new Error('The mail server does not offer encryption, so the password was not sent.');
        }
        await expect('235', `AUTH PLAIN ${Buffer.from(`\0${config.user}\0${config.password}`, 'utf8').toString('base64')}`);
      }
      await expect('250', `MAIL FROM:<${addressOf(config.from)}>`);
      await expect('25', `RCPT TO:<${addressOf(message.to)}>`);
      await expect('354', 'DATA');
      const body = Buffer.from(message.text, 'utf8').toString('base64').replace(/(.{76})/g, '$1\r\n');
      const headers = [
        `From: ${fromHeader(config.from)}`,
        `To: ${addressOf(message.to)}`,
        `Subject: ${encoded(oneLine(message.subject))}`,
        `Date: ${new Date().toUTCString().replace('GMT', '+0000')}`,
        'MIME-Version: 1.0',
        'Content-Type: text/plain; charset=utf-8',
        'Content-Transfer-Encoding: base64',
      ];
      await expect('250', `${headers.join('\r\n')}\r\n\r\n${body}\r\n.`);
      socket.write('QUIT\r\n');
    } finally {
      reader.release();
      socket.on('error', () => undefined);
      socket.end();
    }
  };
}
