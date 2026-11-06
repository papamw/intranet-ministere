import { useEffect } from 'react';
import { fr } from '../i18n/fr';
import s from './EmptyPage.module.css';

/** Page vide : une seule balise h1 (EA-03). Sert de contenu tant qu'un module n'a pas sa propre page. */
export function EmptyPage({ title, text }: { title: string; text: string }) {
  useEffect(() => {
    document.title = `${title} — ${fr.appName}`;
  }, [title]);
  return (
    <>
      <div className={s.head}>
        <h1 className={s.title}>{title}</h1>
      </div>
      <section className={s.card} aria-label={title}>
        {text}
      </section>
    </>
  );
}
