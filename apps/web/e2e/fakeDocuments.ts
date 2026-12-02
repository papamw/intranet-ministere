import type { AccessLevel, FileSummary } from '../src/modules/documents/types';

/**
 * Petit « faux serveur » du Partage de données pour tester l'interface : espaces, dossiers, fichiers, versions,
 * corbeille, avec les règles visibles de l'utilisateur simulé (contributeur de la Direction des routes). Le vrai
 * serveur, ses droits et l'antivirus sont testés à part (API et parcours réel).
 */
const ME = { id: 'u-1', name: 'Awa Diop' };
const OTHER = { id: 'u-9', name: 'Moussa Fall' };
const FAMILY: Record<string, FileSummary['family']> = {
  pdf: 'document',
  docx: 'document',
  txt: 'document',
  xlsx: 'spreadsheet',
  pptx: 'presentation',
  csv: 'data',
};

interface Doc extends FileSummary {
  deletedAt: string | null;
  versions: { id: string; version: number; size: number; createdAt: string; by: typeof ME }[];
}
interface Folder {
  id: string;
  spaceId: string;
  parentId: string | null;
  name: string;
  updatedAt: string;
  deletedAt: string | null;
}

export const SPACES = [
  { id: 's-cab', name: 'Cabinet et Secrétariat général', departmentId: 'd-cab', mine: false },
  { id: 's-dr', name: 'Direction des routes', departmentId: 'd-dr', mine: true },
  { id: 's-com', name: 'Espace commun du ministère', departmentId: null, mine: false },
];

export function documentsBackend(authenticated: () => boolean) {
  let n = 0;
  const id = (p: string) => `${p}-${++n}`;
  const at = (day: number) => `2026-11-0${day}T09:00:00.000Z`;
  const doc = (name: string, accessLevel: AccessLevel, extra: Partial<Doc> = {}): Doc => {
    const ext = name.split('.').pop()!.toLowerCase();
    const fileId = id('f');
    return {
      id: fileId,
      name,
      extension: ext,
      family: FAMILY[ext] ?? null,
      size: 245_000,
      owner: OTHER,
      updatedAt: at(5),
      accessLevel,
      available: true,
      status: undefined,
      version: 1,
      spaceId: 's-dr',
      folderId: null,
      deletedAt: null,
      versions: [{ id: id('v'), version: 1, size: 245_000, createdAt: at(5), by: OTHER }],
      ...extra,
    };
  };
  const folders: Folder[] = [
    {
      id: 'fo-1',
      spaceId: 's-dr',
      parentId: null,
      name: 'Marchés 2026',
      updatedAt: at(4),
      deletedAt: null,
    },
  ];
  const docs: Doc[] = [
    doc('Procédure de demande d’accès VPN.pdf', 'ministry', { updatedAt: at(6) }),
    doc('Tableau de suivi des projets.xlsx', 'department', { updatedAt: at(3) }),
    doc('Présentation du comité de pilotage.pptx', 'restricted', { updatedAt: at(2) }),
    doc('Export des données de suivi.csv', 'department', { updatedAt: at(1) }),
    doc('Cahier des clauses.docx', 'department', { folderId: 'fo-1' }),
  ];

  const visible = (d: Doc) =>
    !d.deletedAt && (authenticated() ? true : d.accessLevel === 'ministry' && d.available);
  const summary = (d: Doc): FileSummary => ({
    id: d.id,
    name: d.name,
    extension: d.extension,
    family: d.family,
    size: d.size,
    owner: d.owner,
    updatedAt: d.updatedAt,
    accessLevel: d.accessLevel,
    available: d.available,
    status: authenticated() && d.owner.id === ME.id ? d.status : undefined,
    version: d.version,
    spaceId: d.spaceId,
    folderId: d.folderId,
    space: { id: d.spaceId, name: SPACES.find((x) => x.id === d.spaceId)!.name },
  });
  const crumbs = (folderId: string | null) => {
    const out: { id: string; name: string }[] = [];
    let f = folders.find((x) => x.id === folderId);
    while (f) {
      out.unshift({ id: f.id, name: f.name });
      f = folders.find((x) => x.id === f!.parentId);
    }
    return out;
  };
  const spaceOf = (spaceId: string) => {
    const s = SPACES.find((x) => x.id === spaceId)!;
    const canContribute = authenticated() && s.id === 's-dr';
    return {
      ...s,
      common: s.departmentId === null,
      active: true,
      canContribute,
      accessLevels: (s.departmentId
        ? ['ministry', 'department', 'restricted']
        : ['ministry', 'restricted']) as AccessLevel[],
    };
  };
  /** Champs d'un envoi multipart (assez pour ce faux serveur : texte, et nom du fichier). */
  const multipart = (body: string) => {
    const fields: Record<string, string> = {};
    for (const m of body.matchAll(
      /name="([^"]+)"(?:; filename="([^"]*)")?\r\n(?:[^\r\n]+\r\n)*\r\n([\s\S]*?)\r\n--/g,
    )) {
      fields[m[1]!] = m[2] !== undefined ? `__file__${m[2]}` : m[3]!;
    }
    return fields;
  };

  return (
    method: string,
    path: string,
    q: URLSearchParams,
    rawBody: string | null,
  ): [number, unknown] | [200, Buffer, 'file'] | null => {
    const json = () => (rawBody ? JSON.parse(rawBody) : {});
    let m: RegExpExecArray | null;

    if (method === 'GET' && path === '/documents/spaces') {
      return [200, { items: SPACES.map((x) => spaceOf(x.id)) }];
    }
    if ((m = /^\/documents\/spaces\/([^/]+)\/files$/.exec(path))) {
      const space = spaceOf(m[1]!);
      if (method === 'POST') {
        if (!space.canContribute)
          return [403, { message: 'Vous ne pouvez pas déposer dans cet espace.' }];
        const f = multipart(rawBody ?? '');
        const name = (f.file ?? '').replace('__file__', '');
        const folderId = f.folderId || null;
        const ext = name.split('.').pop()!.toLowerCase();
        if (!FAMILY[ext]) return [415, { message: 'Type de fichier non autorisé.' }];
        const existing = docs.find(
          (d) =>
            !d.deletedAt &&
            d.spaceId === space.id &&
            d.folderId === folderId &&
            d.name.toLowerCase() === name.toLowerCase(),
        );
        if (existing) {
          if (f.replace !== 'true') {
            return [
              409,
              { message: 'Un fichier du même nom existe déjà.', existingId: existing.id },
            ];
          }
          const v = existing.versions.length + 1;
          existing.versions.unshift({
            id: id('v'),
            version: v,
            size: 1000,
            createdAt: at(8),
            by: ME,
          });
          existing.status = 'pending';
          return [201, { ...summary(existing), replaced: true }];
        }
        if (!f.accessLevel) return [400, { message: 'Niveau d’accès obligatoire.' }];
        const d = doc(name, f.accessLevel as AccessLevel, {
          owner: ME,
          folderId,
          updatedAt: at(8),
          available: false,
          status: 'pending',
          version: null,
        });
        docs.push(d);
        return [201, summary(d)];
      }
      const folderId = q.get('folderId');
      const type = q.get('type') ?? 'all';
      const sort = q.get('sort') ?? 'updatedAt';
      const dir = q.get('order') === 'asc' ? 1 : -1;
      const key = (d: Doc): string | number =>
        sort === 'name'
          ? d.name.toLowerCase()
          : sort === 'type'
            ? d.extension
            : sort === 'size'
              ? d.size
              : sort === 'owner'
                ? d.owner.name
                : sort === 'access'
                  ? d.accessLevel
                  : d.updatedAt;
      const items = docs
        .filter((d) => visible(d) && d.spaceId === space.id && d.folderId === folderId)
        .filter((d) => type === 'all' || d.family === type)
        .sort((a, b) => {
          const [x, y] = [key(a), key(b)];
          const c =
            typeof x === 'string' && typeof y === 'string'
              ? x.localeCompare(y, 'fr')
              : Number(x) - Number(y);
          return c * dir;
        });
      return [
        200,
        {
          space,
          breadcrumb: crumbs(folderId),
          folders: folders
            .filter((f) => f.spaceId === space.id && f.parentId === folderId && !f.deletedAt)
            .map(({ id: fid, name, updatedAt }) => ({ id: fid, name, updatedAt })),
          items: items.map(summary),
          total: items.length,
          page: 1,
          pageSize: 25,
        },
      ];
    }
    if ((m = /^\/documents\/spaces\/([^/]+)\/folders$/.exec(path)) && method === 'POST') {
      const body = json() as { name: string; parentId: string | null };
      if (
        folders.some((f) => !f.deletedAt && f.parentId === body.parentId && f.name === body.name)
      ) {
        return [409, { message: 'Un dossier du même nom existe déjà ici.' }];
      }
      const f = {
        id: id('fo'),
        spaceId: m[1]!,
        parentId: body.parentId,
        name: body.name,
        updatedAt: at(8),
        deletedAt: null,
      };
      folders.push(f);
      return [201, f];
    }
    if (path === '/documents/recipients') {
      const term = (q.get('q') ?? '').toLowerCase();
      return [
        200,
        {
          users:
            term.length >= 2
              ? [
                  { id: 'u-7', name: 'Fatou Ndiaye', department: 'Direction des transports' },
                ].filter((u) => u.name.toLowerCase().includes(term))
              : [],
          departments: [
            { id: 'd-dr', name: 'Direction des routes' },
            { id: 'd-dt', name: 'Direction des transports' },
          ],
        },
      ];
    }
    if (path === '/documents/mine') {
      const items = docs.filter((d) => d.owner.id === ME.id && !d.deletedAt).map(summary);
      return [200, { items, total: items.length, page: 1, pageSize: 25 }];
    }
    if (path === '/documents/trash') {
      return [
        200,
        {
          retentionDays: 30,
          files: docs
            .filter((d) => d.deletedAt)
            .map((d) => ({
              ...summary(d),
              deletedAt: d.deletedAt,
              purgeAt: '2026-12-09T09:00:00.000Z',
            })),
          folders: folders
            .filter((f) => f.deletedAt)
            .map((f) => ({
              id: f.id,
              name: f.name,
              space: { id: f.spaceId, name: spaceOf(f.spaceId).name },
              deletedAt: f.deletedAt,
              purgeAt: '2026-12-09T09:00:00.000Z',
            })),
        },
      ];
    }
    if ((m = /^\/documents\/files\/([^/]+)\/restore$/.exec(path))) {
      const d = docs.find((x) => x.id === m![1]);
      if (!d) return [404, { message: 'Fichier introuvable.' }];
      d.deletedAt = null;
      return [200, summary(d)];
    }
    if ((m = /^\/documents\/folders\/([^/]+)\/restore$/.exec(path))) {
      const f = folders.find((x) => x.id === m![1])!;
      f.deletedAt = null;
      return [200, f];
    }
    if ((m = /^\/documents\/files\/([^/]+)(?:\/versions\/[^/]+)?\/download$/.exec(path))) {
      const d = docs.find((x) => x.id === m![1]);
      return d && visible(d)
        ? [200, Buffer.from('%PDF-1.4 test'), 'file']
        : [404, { message: 'Fichier introuvable.' }];
    }
    if ((m = /^\/documents\/files\/([^/]+)$/.exec(path))) {
      const d = docs.find((x) => x.id === m![1]);
      if (!d || !visible(d)) return [404, { message: 'Fichier introuvable.' }];
      if (method === 'DELETE') {
        d.deletedAt = at(8);
        return [204, null];
      }
      if (method === 'PATCH') {
        const body = json() as { name?: string; accessLevel?: AccessLevel };
        if (body.name) d.name = body.name;
        if (body.accessLevel) d.accessLevel = body.accessLevel;
      }
      const space = spaceOf(d.spaceId);
      const contribute = space.canContribute;
      const owner = authenticated() && d.owner.id === ME.id;
      return [
        200,
        {
          ...summary(d),
          space: { id: space.id, name: space.name, common: space.common },
          breadcrumb: crumbs(d.folderId),
          versions: d.versions.map((v, i) => ({
            id: v.id,
            version: v.version,
            size: v.size,
            uploadedBy: v.by,
            createdAt: v.createdAt,
            status: d.status === 'pending' && i === 0 ? 'pending' : 'clean',
            current: d.status === 'pending' ? i === 1 : i === 0,
          })),
          restricted: owner ? { users: [], departments: [] } : undefined,
          accessLevels: space.accessLevels,
          abilities: {
            download: d.available,
            rename: contribute,
            move: contribute,
            delete: contribute || owner,
            replace: contribute,
            changeAccess: owner,
          },
        },
      ];
    }
    return null;
  };
}
