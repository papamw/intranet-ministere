import { useApi } from '../../core/api/useApi';
import ui from '../../core/ui/ui.module.css';
import { fr } from '../../i18n/fr';
import s from './admin.module.css';
import { Loadable } from './Loadable';
import { SectionHead } from './SectionHead';
import type { ModuleState } from './types';

const t = fr.admin.architecture;
const W = 760;
const BOX_W = 138;
const BOX_H = 60;
const GAP = 12;
const PER_ROW = 5;

const stateOf = (m: ModuleState): string =>
  !m.installed
    ? t.notInstalled
    : m.core
      ? t.core
      : m.comingSoon
        ? t.comingSoon
        : m.enabled
          ? t.enabled
          : t.disabled;

/** Coupe un nom en deux lignes au plus, sur un espace. */
function lines(name: string, max = 17): string[] {
  if (name.length <= max) return [name];
  const cut = name.lastIndexOf(' ', max);
  const at = cut > 3 ? cut : max;
  const rest = name.slice(at).trim();
  return [name.slice(0, at).trim(), rest.length > max ? `${rest.slice(0, max - 1)}…` : rest];
}

/** Schéma « Architecture de la plateforme » (EF-66) : généré depuis la table des modules, avec un tableau équivalent. */
export function ArchitectureSection() {
  const modules = useApi<{ items: ModuleState[]; coreVersion?: string }>('/admin/modules');
  return (
    <>
      <SectionHead title={t.title} subtitle={t.subtitle} />
      <Loadable state={modules.state} reload={modules.reload}>
        {({ items, coreVersion }) => {
          const installed = items.filter((m) => m.installed);
          return (
            <>
              <section className={ui.card} aria-labelledby="arch-figure">
                <h2 id="arch-figure" className={ui.cardTitle}>
                  {t.figureTitle}
                </h2>
                {installed.length === 0 ? (
                  <p className={ui.muted}>{t.none}</p>
                ) : (
                  <Figure modules={installed} coreVersion={coreVersion} />
                )}
              </section>
              <section className={ui.card} aria-label={t.table}>
                <div className={ui.tableWrap}>
                  <table className={ui.table}>
                    <caption>{t.table}</caption>
                    <thead>
                      <tr>
                        <th scope="col">{t.module}</th>
                        <th scope="col">{t.row}</th>
                        <th scope="col">{t.version}</th>
                        <th scope="col">{t.state}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {installed.map((m) => (
                        <tr key={m.id}>
                          <th scope="row">{m.name}</th>
                          <td>{m.row === 'main' ? t.main : t.complementary}</td>
                          <td>{m.version}</td>
                          <td>{stateOf(m)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          );
        }}
      </Loadable>
    </>
  );
}

function Figure({ modules, coreVersion }: { modules: ModuleState[]; coreVersion?: string }) {
  const rows = (['main', 'complementary'] as const)
    .map((row) => ({ row, items: modules.filter((m) => m.row === row && !m.core) }))
    .filter((r) => r.items.length > 0);
  // Positionnement : chaque rangée passe à la ligne tous les PER_ROW modules.
  let y = 8;
  const placed: { module: ModuleState; x: number; y: number }[] = [];
  const titles: { text: string; y: number }[] = [];
  for (const { row, items } of rows) {
    titles.push({ text: row === 'main' ? t.main : t.complementary, y: y + 12 });
    y += 24;
    for (let i = 0; i < items.length; i += PER_ROW) {
      const chunk = items.slice(i, i + PER_ROW);
      const total = chunk.length * BOX_W + (chunk.length - 1) * GAP;
      const x0 = (W - total) / 2;
      chunk.forEach((module, k) => placed.push({ module, x: x0 + k * (BOX_W + GAP), y }));
      y += BOX_H + GAP;
    }
    y += 8;
  }
  const coreY = y + 8;
  const coreH = 96;
  const height = coreY + coreH + 8;
  const partW = (W - 40 - 3 * GAP) / 4;

  return (
    <svg
      viewBox={`0 0 ${W} ${height}`}
      className={s.archSvg}
      role="img"
      aria-labelledby="arch-title"
      aria-describedby="arch-desc"
    >
      <title id="arch-title">{t.figureTitle}</title>
      <desc id="arch-desc">{t.figureDesc}</desc>
      {titles.map((r) => (
        <text key={r.text} x={W / 2} y={r.y} textAnchor="middle" className={s.archLabel}>
          {r.text}
        </text>
      ))}
      {placed.map(({ module: m, x, y: top }) => {
        const off = !m.installed || (!m.enabled && !m.comingSoon);
        const cls = m.comingSoon ? s.archSoon : off ? s.archOff : s.archOn;
        const text = lines(m.name);
        return (
          <g key={m.id}>
            {/* Le trait reliant le module au noyau : il ne dépend que de lui. */}
            <line
              x1={x + BOX_W / 2}
              y1={top + BOX_H}
              x2={x + BOX_W / 2}
              y2={coreY}
              className={s.archLink}
            />
            <rect x={x} y={top} width={BOX_W} height={BOX_H} rx={10} className={cls} />
            {text.map((l, i) => (
              <text
                key={l}
                x={x + BOX_W / 2}
                y={top + (text.length === 1 ? 26 : 22) + i * 16}
                textAnchor="middle"
                className={s.archText}
              >
                {l}
              </text>
            ))}
            <text x={x + BOX_W / 2} y={top + BOX_H - 8} textAnchor="middle" className={s.archSmall}>
              {`v${m.version} · ${stateOf(m)}`}
            </text>
          </g>
        );
      })}
      <rect x={4} y={coreY} width={W - 8} height={coreH} rx={12} className={s.archCore} />
      <text x={W / 2} y={coreY + 22} textAnchor="middle" className={s.archCoreTitle}>
        {t.coreTitle(coreVersion ?? '')}
      </text>
      {t.coreParts.map((part, i) => {
        const col = i % 4;
        const rowN = Math.floor(i / 4);
        return (
          <g key={part}>
            <rect
              x={20 + col * (partW + GAP)}
              y={coreY + 34 + rowN * 28}
              width={partW}
              height={22}
              rx={6}
              className={s.archPart}
            />
            <text
              x={20 + col * (partW + GAP) + partW / 2}
              y={coreY + 49 + rowN * 28}
              textAnchor="middle"
              className={s.archPartText}
            >
              {part}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
