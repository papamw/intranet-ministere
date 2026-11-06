import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockApi } from '../../test/mockApi';
import { ApiError, api, setCsrfToken, setUnauthorizedHandler } from './client';

afterEach(() => {
  vi.unstubAllGlobals();
  setCsrfToken(undefined);
  setUnauthorizedHandler(undefined);
});

describe('client API', () => {
  it('joint le jeton CSRF aux requêtes qui modifient des données, pas aux lectures (ES-02)', async () => {
    const calls = mockApi({
      'GET /x': () => ({ body: {} }),
      'POST /x': () => ({ status: 204 }),
      'PATCH /x': () => ({ body: {} }),
    });
    setCsrfToken('jeton-123');
    await api.get('/x');
    await api.post('/x', { a: 1 });
    await api.patch('/x', { a: 1 });
    expect(calls.map((c) => c.headers.get('X-CSRF-Token'))).toEqual([
      null,
      'jeton-123',
      'jeton-123',
    ]);
  });

  it('renvoie une ApiError avec le message du serveur, le code et les erreurs de champ', async () => {
    mockApi({
      'POST /x': () => ({
        status: 400,
        body: {
          message: 'Données invalides',
          code: 'X',
          errors: [{ field: 'newPassword', message: 'Trop court' }],
        },
      }),
    });
    const error = await api.post('/x', {}).catch((e) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 400,
      message: 'Données invalides',
      code: 'X',
      fieldErrors: [{ field: 'newPassword', message: 'Trop court' }],
    });
  });

  it('prévient quand la session a expiré (401), sauf pour les routes qui le demandent', async () => {
    const handler = vi.fn();
    setUnauthorizedHandler(handler);
    mockApi({ 'GET /a': () => ({ status: 401, body: { message: 'Connexion requise.' } }) });
    await api.get('/a').catch(() => undefined);
    expect(handler).toHaveBeenCalledTimes(1);
    await api.get('/a', { handleUnauthorized: false }).catch(() => undefined);
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('signale une coupure réseau par un message clair (statut 0)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fail')));
    const error = (await api.get('/x').catch((e) => e)) as ApiError;
    expect(error).toMatchObject({ status: 0 });
    expect(error.message).toMatch(/joindre le serveur/);
  });
});
