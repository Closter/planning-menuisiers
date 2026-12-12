import type { ReactNode } from 'react'

export default function Modal({
  titre,
  onFermer,
  children,
  large,
}: {
  titre: string
  onFermer: () => void
  children: ReactNode
  large?: boolean
}) {
  return (
    <div className="voile" onMouseDown={(e) => e.target === e.currentTarget && onFermer()}>
      <div className={'modal' + (large ? ' large' : '')} role="dialog" aria-label={titre}>
        <div className="modal-tete">
          <h3>{titre}</h3>
          <button className="lien" onClick={onFermer} aria-label="Fermer">
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}
