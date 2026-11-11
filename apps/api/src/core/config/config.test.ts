import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';

describe('loadConfig (ES-10)', () => {
  const real = 'k7Q2vN9xLw3ZpR8tYb5mC1dHs6JfGaE4uXoV0nBi';
  it('exige une clé de session de 32 caractères en production', () => {
    expect(() => loadConfig({ NODE_ENV: 'production' })).toThrow(/SESSION_SECRET/);
    expect(() => loadConfig({ NODE_ENV: 'production', SESSION_SECRET: 'court' })).toThrow();
    expect(loadConfig({ NODE_ENV: 'production', SESSION_SECRET: real }).sessionSecret).toBe(real);
  });
  it('refuse en production la valeur d’exemple de .env.example', () => {
    expect(() =>
      loadConfig({
        NODE_ENV: 'production',
        SESSION_SECRET: 'change-me-with-at-least-32-characters-0000',
      }),
    ).toThrow(/exemple/);
  });
  it('accepte une clé de développement hors production', () => {
    expect(loadConfig({ NODE_ENV: 'development' }).sessionSecret.length).toBeGreaterThanOrEqual(32);
  });
});
