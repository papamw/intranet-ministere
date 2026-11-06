import { randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import argon2 from 'argon2';

/** Longueur minimale d'un mot de passe (ES-01). */
export const MIN_PASSWORD_LENGTH = 12;

// Paramètres argon2id recommandés par l'OWASP (19 Mio, 2 itérations, 1 voie).
const OPTIONS = { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;

@Injectable()
export class PasswordService {
  private dummyHash?: Promise<string>;

  hash(password: string): Promise<string> {
    return argon2.hash(password, OPTIONS);
  }

  async verify(hash: string, password: string): Promise<boolean> {
    try {
      return await argon2.verify(hash, password);
    } catch {
      return false;
    }
  }

  /** Mot de passe provisoire aléatoire (20 caractères), à communiquer une seule fois (EF-02). */
  generateProvisional(): string {
    return randomBytes(15).toString('base64url');
  }

  /** Dépense le même temps qu'une vérification réelle, pour ne pas révéler qu'un identifiant n'existe pas. */
  async verifyAgainstDummy(password: string): Promise<void> {
    this.dummyHash ??= this.hash('mot-de-passe-factice-pour-temps-constant');
    await this.verify(await this.dummyHash, password);
  }
}
