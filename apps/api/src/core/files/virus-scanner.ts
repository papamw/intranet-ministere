import { connect } from 'node:net';
import type { Readable } from 'node:stream';

export type ScanVerdict = { infected: false } | { infected: true; signature: string };

/** Analyse antivirus d'un flux (EF-34). Lève une erreur si l'analyse n'a pas pu se faire. */
export abstract class VirusScanner {
  abstract scan(data: Readable): Promise<ScanVerdict>;
  abstract ping(): Promise<boolean>;
}

const CHUNK = 64 * 1024;

/**
 * Client du démon ClamAV (`clamd`, protocole `INSTREAM` sur TCP). Le démon n'écoute que sur le réseau interne de
 * Docker (ES-12) ; aucune donnée ne sort du serveur.
 */
export class ClamdScanner extends VirusScanner {
  constructor(
    private readonly host: string,
    private readonly port: number,
    private readonly timeoutMs: number,
  ) {
    super();
  }

  private exchange(write: (send: (b: Buffer) => Promise<void>) => Promise<void>): Promise<string> {
    return new Promise((resolve, reject) => {
      const socket = connect({ host: this.host, port: this.port });
      const chunks: Buffer[] = [];
      let settled = false;
      const fail = (e: Error) => {
        if (settled) return;
        settled = true;
        socket.destroy();
        reject(e);
      };
      socket.setTimeout(this.timeoutMs, () =>
        fail(new Error('ClamAV ne répond pas (délai dépassé).')),
      );
      socket.on('error', (e) => fail(new Error(`ClamAV injoignable : ${e.message}`)));
      socket.on('data', (d) => chunks.push(d));
      socket.on('end', () => {
        if (settled) return;
        settled = true;
        resolve(Buffer.concat(chunks).toString('utf8').replace(/\0/g, '').trim());
      });
      socket.on('connect', () => {
        // Contre-pression : on attend que le tampon se vide plutôt que de charger tout le fichier en mémoire.
        const send = (b: Buffer) =>
          socket.write(b) ? Promise.resolve() : new Promise<void>((r) => socket.once('drain', r));
        write(send).catch(fail);
      });
    });
  }

  async ping(): Promise<boolean> {
    try {
      return (
        (await this.exchange(async (send) => {
          await send(Buffer.from('zPING\0'));
        })) === 'PONG'
      );
    } catch {
      return false;
    }
  }

  async scan(data: Readable): Promise<ScanVerdict> {
    const reply = await this.exchange(async (send) => {
      await send(Buffer.from('zINSTREAM\0'));
      for await (const piece of data) {
        const buf = Buffer.isBuffer(piece) ? piece : Buffer.from(piece as Uint8Array);
        for (let i = 0; i < buf.length; i += CHUNK) {
          const part = buf.subarray(i, i + CHUNK);
          const size = Buffer.alloc(4);
          size.writeUInt32BE(part.length);
          await send(size);
          await send(part);
        }
      }
      await send(Buffer.alloc(4)); // longueur nulle : fin du flux
    });
    return parseReply(reply);
  }
}

/** Réponse de `clamd` : « stream: OK », « stream: <signature> FOUND » ou « … ERROR ». */
export function parseReply(reply: string): ScanVerdict {
  if (/^stream: OK$/.test(reply)) return { infected: false };
  const found = /^stream: (.+) FOUND$/.exec(reply);
  if (found) return { infected: true, signature: found[1]! };
  throw new Error(`Analyse ClamAV impossible : ${reply || 'réponse vide'}`);
}
