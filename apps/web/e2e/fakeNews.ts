import { CATEGORIES, detail, summary } from '../src/modules/news/fixtures';
import type { Action, PostDetail } from '../src/modules/news/types';

/**
 * Petit « faux serveur » du module Actualités pour les tests de l'interface : il applique le circuit de validation
 * assez fidèlement (états, droits de l'utilisateur simulé) pour exercer les écrans. Le vrai serveur est testé à part.
 */
export const ME = 'u-1';
export const OTHER = { id: 'u-9', firstName: 'Moussa', lastName: 'Fall' };

type Post = PostDetail & { authorId: string };

const abilitiesOf = (p: Post): Record<Action, boolean> => {
  const mine = p.authorId === ME;
  return {
    edit: !p.locked && p.status !== 'archived',
    submit: mine && (p.status === 'draft' || p.status === 'rejected'),
    withdraw: mine && p.status === 'submitted',
    publish: !mine && p.status === 'submitted',
    reject: !mine && p.status === 'submitted',
    archive: p.status === 'published',
    restore: p.status === 'archived' && !p.supersededById,
    pin: p.status === 'published',
    correct: p.status === 'published' && !p.supersededById,
    delete: mine && (p.status === 'draft' || p.status === 'rejected'),
  };
};

export function newsBackend() {
  let counter = 0;
  const me = { id: ME, firstName: 'Awa', lastName: 'Diop' };
  const make = (id: string, authorId: string, extra: Partial<PostDetail> = {}): Post => ({
    ...detail(id, { author: authorId === ME ? me : OTHER, ...extra }),
    authorId,
  });
  const posts = new Map<string, Post>(
    [
      make('p-1', OTHER.id, {
        title: 'Mise à jour de la politique d’usage du matériel informatique',
        excerpt: 'Lecture recommandée pour tous les agents.',
      }),
      make('p-2', OTHER.id, {
        title: 'Calendrier de la campagne d’évaluation',
        category: { id: 'c-1', name: 'Notes de service', numbered: true },
        reference: 'N° 12/2026',
        locked: true,
        publishedAt: '2026-11-03T09:00:00.000Z',
      }),
      make('s-1', OTHER.id, {
        title: 'Atelier de sensibilisation à la cybersécurité',
        status: 'submitted',
        publishedAt: null,
        submittedAt: '2026-11-05T08:00:00.000Z',
      }),
      make('d-1', ME, { title: 'Mon brouillon de note', status: 'draft', publishedAt: null }),
    ].map((p) => [p.id, p]),
  );
  type FakeEvent = {
    id: string;
    title: string;
    date: string;
    time: string | null;
    location: string | null;
  };
  const events: FakeEvent[] = [
    {
      id: 'e-1',
      title: 'Comité de pilotage du système d’information',
      date: '2026-11-06',
      time: '10:00',
      location: 'Salle A',
    },
  ];

  const view = (p: Post): PostDetail => {
    const { authorId: _a, ...rest } = p;
    void _a;
    return { ...rest, abilities: abilitiesOf(p) };
  };
  const list = (filter: (p: Post) => boolean) => {
    const items = [...posts.values()]
      .filter(filter)
      .map((p) => summary(p.id, { ...p, abilities: undefined } as never));
    return { items, total: items.length, page: 1, pageSize: 10 };
  };
  const set = (id: string, patch: Partial<Post>) => {
    const next = { ...posts.get(id)!, ...patch };
    posts.set(id, next);
    return next;
  };

  /** Renvoie [statut, corps] pour une route du module, ou `null` si la route n'est pas la sienne. */
  return function handle(
    method: string,
    path: string,
    query: URLSearchParams,
    body: Record<string, unknown> | null,
  ): [number, unknown] | null {
    if (method === 'GET' && path === '/news') {
      const cat = query.get('category');
      return [200, list((p) => p.status === 'published' && (!cat || p.category?.id === cat))];
    }
    if (method === 'GET' && path === '/news/categories') return [200, CATEGORIES];
    if (method === 'GET' && path === '/news/mine')
      return [
        200,
        list(
          (p) => p.authorId === ME && (!query.get('status') || p.status === query.get('status')),
        ),
      ];
    if (method === 'GET' && path === '/news/moderation')
      return [200, list((p) => p.status === (query.get('status') ?? 'submitted'))];
    if (method === 'GET' && path === '/news/events') return [200, { items: events }];
    if (method === 'POST' && path === '/news/events') {
      const ev = {
        id: `e-${events.length + 1}`,
        time: null,
        location: null,
        ...(body as object),
      } as FakeEvent;
      events.push(ev);
      return [201, ev];
    }
    if (method === 'POST' && path === '/news') {
      const id = `new-${++counter}`;
      const post = make(id, ME, {
        title: String(body?.title),
        body: String(body?.body),
        status: 'draft',
        publishedAt: null,
        category: CATEGORIES.items.find((c) => c.id === body?.categoryId) ?? null,
      });
      posts.set(id, post);
      return [201, view(post)];
    }
    const m =
      /^\/news\/([^/]+)(?:\/(submit|withdraw|publish|reject|archive|restore|pin|correct))?$/.exec(
        path,
      );
    if (!m || m[1] === 'events' || m[1] === 'categories') return null;
    const [, id, action] = m;
    const post = posts.get(id!);
    if (!post) return [404, { message: 'Publication introuvable.' }];

    if (method === 'GET' && !action) return [200, view(post)];
    if (method === 'PATCH' && !action)
      return [
        200,
        view(
          set(id!, {
            title: String(body?.title ?? post.title),
            body: String(body?.body ?? post.body),
          }),
        ),
      ];
    if (method === 'DELETE' && !action) {
      posts.delete(id!);
      return [204, null];
    }
    if (method === 'POST' && action) {
      const now = new Date().toISOString();
      switch (action) {
        case 'submit':
          return [200, view(set(id!, { status: 'submitted', submittedAt: now }))];
        case 'withdraw':
          return [200, view(set(id!, { status: 'draft' }))];
        case 'publish':
          return [
            200,
            view(
              set(id!, { status: 'published', publishedAt: now, pinned: Boolean(body?.pinned) }),
            ),
          ];
        case 'reject':
          if (String(body?.reason ?? '').trim().length < 3)
            return [
              400,
              {
                message: 'Données invalides',
                errors: [{ field: 'reason', message: 'Indiquez le motif du refus' }],
              },
            ];
          return [
            200,
            view(set(id!, { status: 'rejected', rejectionReason: String(body?.reason) })),
          ];
        case 'archive':
          return [200, view(set(id!, { status: 'archived', pinned: false }))];
        case 'restore':
          return [200, view(set(id!, { status: 'published' }))];
        case 'pin':
          return [200, view(set(id!, { pinned: Boolean(body?.pinned) }))];
        case 'correct': {
          const v2 = make(`new-${++counter}`, ME, {
            title: post.title,
            body: post.body,
            status: 'draft',
            publishedAt: null,
            version: post.version + 1,
            supersedesId: post.id,
            reference: post.reference,
          });
          posts.set(v2.id, v2);
          return [201, view(v2)];
        }
      }
    }
    return null;
  };
}
