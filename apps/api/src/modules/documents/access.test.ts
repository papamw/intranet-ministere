import { describe, expect, it } from 'vitest';
import {
  canChangeAccess,
  canContribute,
  canRead,
  levelsFor,
  type AccessLevel,
  type FileRef,
  type Viewer,
} from './access.js';

const READ = ['documents.read'];
const UPLOAD = ['documents.read', 'documents.upload'];
const MANAGE = ['documents.read', 'documents.upload', 'documents.manage'];

const viewer = (id: string, departmentId: string | null, permissions = READ): Viewer => ({
  id,
  departmentId,
  permissions,
});
const file = (accessLevel: AccessLevel, extra: Partial<FileRef> = {}): FileRef => ({
  accessLevel,
  ownerId: 'owner',
  available: true,
  grantUserIds: [],
  grantDepartmentIds: [],
  ...extra,
});

const routes = { departmentId: 'DR' };
const commun = { departmentId: null };

describe('lecture d’un fichier (EF-33, section 2)', () => {
  const agentDR = viewer('a1', 'DR');
  const agentDT = viewer('a2', 'DT');
  const sansDirection = viewer('a3', null);
  const admin = viewer('adm', 'DSSI', MANAGE);

  it.each([
    // [niveau, espace, lecteur, attendu]
    ['ministry', routes, agentDT, true],
    ['ministry', commun, sansDirection, true],
    ['department', routes, agentDR, true],
    ['department', routes, agentDT, false],
    ['department', routes, sansDirection, false],
    ['department', commun, agentDR, false],
    ['restricted', routes, agentDR, false],
    ['department', routes, admin, true],
    ['restricted', routes, admin, true],
  ] as const)('%s dans %o, lecteur %o → %s', (level, space, v, expected) => {
    expect(canRead(v, space, file(level))).toBe(expected);
  });

  it('niveau « Restreint » : agents nommés et agents des directions nommées seulement', () => {
    const f = file('restricted', { grantUserIds: ['a2'], grantDepartmentIds: ['DAC'] });
    expect(canRead(agentDT, routes, f)).toBe(true); // nommé
    expect(canRead(viewer('x', 'DAC'), routes, f)).toBe(true); // direction nommée
    expect(canRead(agentDR, routes, f)).toBe(false); // même direction que l'espace, mais pas nommé
    expect(
      canRead(sansDirection, routes, file('restricted', { grantDepartmentIds: ['DAC'] })),
    ).toBe(false);
  });

  it('le déposant lit toujours son fichier, même en attente d’analyse ou dans un niveau restreint', () => {
    const owner = viewer('owner', 'DT');
    expect(canRead(owner, routes, file('department', { available: false }))).toBe(true);
    expect(canRead(owner, routes, file('restricted'))).toBe(true);
  });

  it('un fichier pas encore sain n’est visible que du déposant et de l’administrateur (EF-34)', () => {
    const f = file('ministry', { available: false });
    expect(canRead(agentDR, routes, f)).toBe(false);
    expect(canRead(admin, routes, f)).toBe(true);
  });
});

describe('dépôt et organisation', () => {
  it('le contributeur dépose dans l’espace de sa direction seulement', () => {
    const c = viewer('c', 'DR', UPLOAD);
    expect(canContribute(c, { departmentId: 'DR', contributorIds: [] })).toBe(true);
    expect(canContribute(c, { departmentId: 'DT', contributorIds: [] })).toBe(false);
  });

  it('l’espace commun : contributeurs désignés et administrateur', () => {
    const c = viewer('c', 'DR', UPLOAD);
    expect(canContribute(c, { departmentId: null, contributorIds: [] })).toBe(false);
    expect(canContribute(c, { departmentId: null, contributorIds: ['c'] })).toBe(true);
    expect(
      canContribute(viewer('adm', null, MANAGE), { departmentId: null, contributorIds: [] }),
    ).toBe(true);
  });

  it('un agent sans droit de dépôt ne dépose nulle part, même désigné', () => {
    const a = viewer('a', 'DR');
    expect(canContribute(a, { departmentId: 'DR', contributorIds: [] })).toBe(false);
    expect(canContribute(a, { departmentId: null, contributorIds: ['a'] })).toBe(false);
  });

  it('le niveau d’accès se change par le déposant ou l’administrateur', () => {
    expect(canChangeAccess(viewer('owner', 'DR', UPLOAD), { ownerId: 'owner' })).toBe(true);
    expect(canChangeAccess(viewer('c', 'DR', UPLOAD), { ownerId: 'owner' })).toBe(false);
    expect(canChangeAccess(viewer('adm', null, MANAGE), { ownerId: 'owner' })).toBe(true);
  });

  it('« Direction » n’est pas proposé dans l’espace commun', () => {
    expect(levelsFor(commun)).toEqual(['ministry', 'restricted']);
    expect(levelsFor(routes)).toEqual(['ministry', 'department', 'restricted']);
  });
});
