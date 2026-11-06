import s from './EmptyPage.module.css';

/** Page vide du gabarit : une seule balise h1 (EA-03), contenu prévu dans une phase ultérieure. */
export function EmptyPage({ title, phase }: { title: string; phase?: number }) {
  return (
    <>
      <div className={s.head}>
        <h1 className={s.title}>{title}</h1>
        <p className={s.sub}>Gabarit vide de la phase 0.</p>
      </div>
      <section className={s.card} aria-label="Contenu à venir">
        {phase ? `Le contenu de cette page sera réalisé en phase ${phase}.` : 'Page introuvable.'}
      </section>
    </>
  );
}
