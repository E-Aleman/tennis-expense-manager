import { useEffect, useRef, type ReactNode } from 'react';
import s from './ui.module.css';

interface Props {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}

/** Diálogo modal accesible (elemento <dialog> nativo: foco atrapado y Escape para cerrar). */
export function Modal({ title, onClose, children, footer, wide }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    return () => d?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={wide ? s.dialogWide : s.dialog}
      aria-labelledby="dlg-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div className={s.dialogHead}>
        <h2 id="dlg-title">{title}</h2>
        <button type="button" className={s.iconBtn} onClick={onClose} aria-label="Cerrar">
          ✕
        </button>
      </div>
      <div className={s.dialogBody}>{children}</div>
      {footer && <div className={s.dialogFoot}>{footer}</div>}
    </dialog>
  );
}
