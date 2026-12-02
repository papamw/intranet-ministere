import Link from '@tiptap/extension-link';
import StarterKit from '@tiptap/starter-kit';
import { EditorContent, useEditor } from '@tiptap/react';
import { fr } from '../../i18n/fr';
import ui from '../../core/ui/ui.module.css';
import s from './news.module.css';

const t = fr.news.editor.toolbar;

/** Seuls ces schémas sont acceptés dans un lien ; le serveur assainit de toute façon (ES-04). */
const SAFE_LINK = /^(https?:\/\/|mailto:)/i;

/**
 * Éditeur de texte riche (sous-ensemble sûr : titres, gras, italique, listes, liens, citations).
 * Chargé à la demande. Les styles de ProseMirror ne sont pas injectés (`injectCSS: false`) : la politique de sécurité
 * du contenu interdit les styles en ligne, et le style de l'éditeur est dans la feuille de l'application.
 */
export default function RichTextEditor({
  id,
  value,
  label,
  onChange,
  error,
}: {
  id: string;
  value: string;
  label: string;
  onChange(html: string): void;
  error?: string;
}) {
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
        code: false,
        codeBlock: false,
        horizontalRule: false,
        strike: false,
        hardBreak: { keepMarks: false },
      }),
      Link.configure({
        openOnClick: false,
        autolink: false,
        HTMLAttributes: { rel: 'noopener noreferrer' },
      }),
    ],
    content: value,
    injectCSS: false,
    // La barre d'outils (états « enfoncé ») doit se redessiner à chaque modification ou déplacement du curseur.
    shouldRerenderOnTransaction: true,
    editorProps: {
      attributes: {
        id,
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': label,
        ...(error ? { 'aria-invalid': 'true', 'aria-describedby': `${id}-error` } : {}),
        class: `${s.editable} ${s.prose}`,
      },
    },
    onUpdate: ({ editor: e }) => onChange(e.isEmpty ? '' : e.getHTML()),
  });

  if (!editor) return null;

  const tool = (name: string, pressed: boolean, run: () => void) => (
    <button key={name} type="button" className={s.tool} aria-pressed={pressed} onClick={run}>
      {name}
    </button>
  );

  const setLink = () => {
    const current = editor.getAttributes('link').href as string | undefined;
    const href = window.prompt(t.linkPrompt, current ?? '')?.trim();
    if (href === undefined) return;
    if (href === '') editor.chain().focus().extendMarkRange('link').unsetLink().run();
    else if (SAFE_LINK.test(href))
      editor.chain().focus().extendMarkRange('link').setLink({ href }).run();
  };

  return (
    <div className={s.editorFrame}>
      <div className={s.toolbar} role="toolbar" aria-label={t.label}>
        {tool(t.h2, editor.isActive('heading', { level: 2 }), () =>
          editor.chain().focus().toggleHeading({ level: 2 }).run(),
        )}
        {tool(t.h3, editor.isActive('heading', { level: 3 }), () =>
          editor.chain().focus().toggleHeading({ level: 3 }).run(),
        )}
        {tool(t.bold, editor.isActive('bold'), () => editor.chain().focus().toggleBold().run())}
        {tool(t.italic, editor.isActive('italic'), () =>
          editor.chain().focus().toggleItalic().run(),
        )}
        {tool(t.bulletList, editor.isActive('bulletList'), () =>
          editor.chain().focus().toggleBulletList().run(),
        )}
        {tool(t.orderedList, editor.isActive('orderedList'), () =>
          editor.chain().focus().toggleOrderedList().run(),
        )}
        {tool(t.quote, editor.isActive('blockquote'), () =>
          editor.chain().focus().toggleBlockquote().run(),
        )}
        {tool(t.link, editor.isActive('link'), setLink)}
        {editor.isActive('link') &&
          tool(t.unlink, false, () =>
            editor.chain().focus().extendMarkRange('link').unsetLink().run(),
          )}
      </div>
      <EditorContent editor={editor} />
      {error && (
        <span id={`${id}-error`} className={ui.fieldError}>
          {error}
        </span>
      )}
    </div>
  );
}
