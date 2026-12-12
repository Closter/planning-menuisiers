import { useEffect, useState, type FormEvent } from 'react'
import Modal from '../components/Modal'
import { supabase } from '../lib/supabase'
import { nomPoseur, type Indisponibilite, type Poseur } from '../lib/types'

type Brouillon = Omit<Poseur, 'id' | 'user_id'> & { id?: string }
const VIDE: Brouillon = { nom: '', prenom: '', telephone: '', email: '', couleur: '#3b82f6', actif: true }
const MOTIFS = ['Congés', 'Maladie', 'Formation', 'Récupération', 'Autre']

function versLocal(iso: string) {
  const d = new Date(iso)
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}

export default function Poseurs() {
  const [poseurs, setPoseurs] = useState<Poseur[]>([])
  const [indispos, setIndispos] = useState<Indisponibilite[]>([])
  const [edition, setEdition] = useState<Brouillon | null>(null)
  const [absence, setAbsence] = useState<{ poseur: Poseur; debut: string; fin: string; motif: string } | null>(
    null,
  )
  const [erreur, setErreur] = useState<string | null>(null)

  async function charger() {
    const [p, i] = await Promise.all([
      supabase.from('poseurs').select('*').order('nom'),
      supabase
        .from('indisponibilites')
        .select('*')
        .gte('fin', new Date(Date.now() - 30 * 86400000).toISOString())
        .order('debut'),
    ])
    setPoseurs((p.data ?? []) as Poseur[])
    setIndispos((i.data ?? []) as Indisponibilite[])
  }
  useEffect(() => {
    charger()
  }, [])

  async function enregistrer(e: FormEvent) {
    e.preventDefault()
    if (!edition) return
    setErreur(null)
    const { id, ...champs } = edition
    const propre = { ...champs, email: champs.email?.trim() || null }
    const { error } = id
      ? await supabase.from('poseurs').update(propre).eq('id', id)
      : await supabase.from('poseurs').insert(propre)
    if (error) return setErreur(error.message.includes('duplicate') ? 'Cet e-mail est déjà utilisé.' : error.message)
    setEdition(null)
    charger()
  }

  async function ajouterAbsence(e: FormEvent) {
    e.preventDefault()
    if (!absence) return
    setErreur(null)
    const debut = new Date(absence.debut)
    const fin = new Date(absence.fin)
    if (fin <= debut) return setErreur('La fin doit être après le début.')
    const { error } = await supabase.from('indisponibilites').insert({
      poseur_id: absence.poseur.id,
      debut: debut.toISOString(),
      fin: fin.toISOString(),
      motif: absence.motif,
    })
    if (error) return setErreur(error.message)
    setAbsence(null)
    charger()
  }

  async function supprimerAbsence(id: string) {
    await supabase.from('indisponibilites').delete().eq('id', id)
    charger()
  }

  function nouvelleAbsence(p: Poseur) {
    const d = new Date()
    d.setDate(d.getDate() + 1)
    d.setHours(8, 0, 0, 0)
    const f = new Date(d)
    f.setHours(17, 0, 0, 0)
    setErreur(null)
    setAbsence({ poseur: p, debut: versLocal(d.toISOString()), fin: versLocal(f.toISOString()), motif: 'Congés' })
  }

  return (
    <div className="page">
      <div className="entete-page">
        <h2>Poseurs</h2>
        <button className="primaire" onClick={() => setEdition({ ...VIDE })}>
          + Nouveau poseur
        </button>
      </div>
      <div className="grille-cartes">
        {poseurs.map((p) => {
          const abs = indispos.filter((i) => i.poseur_id === p.id)
          return (
            <div key={p.id} className={'carte poseur' + (p.actif ? '' : ' inactif')}>
              <div className="poseur-tete">
                <span className="puce" style={{ background: p.couleur }} />
                <strong>{nomPoseur(p)}</strong>
                {!p.actif && <span className="pastille annule">Inactif</span>}
              </div>
              <div className="petit">
                {p.telephone && <div>📞 {p.telephone}</div>}
                {p.email && <div>✉️ {p.email}</div>}
                <div>{p.user_id ? '✅ Compte appli actif' : "⏳ Pas encore de compte dans l'appli"}</div>
              </div>
              <h4>Absences</h4>
              <ul className="absences">
                {abs.map((a) => (
                  <li key={a.id}>
                    <span>
                      {a.motif} : {new Date(a.debut).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}{' '}
                      → {new Date(a.fin).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}
                    </span>
                    <button className="lien" onClick={() => supprimerAbsence(a.id)} aria-label="Supprimer">
                      ✕
                    </button>
                  </li>
                ))}
                {abs.length === 0 && <li className="vide">Aucune</li>}
              </ul>
              <div className="boutons">
                <button onClick={() => nouvelleAbsence(p)}>+ Absence</button>
                <button onClick={() => setEdition({ ...p })}>Modifier</button>
              </div>
            </div>
          )
        })}
      </div>

      {edition && (
        <Modal titre={edition.id ? 'Modifier le poseur' : 'Nouveau poseur'} onFermer={() => setEdition(null)}>
          <form className="formulaire" onSubmit={enregistrer}>
            <div className="ligne">
              <label>
                Prénom
                <input value={edition.prenom ?? ''} onChange={(e) => setEdition({ ...edition, prenom: e.target.value })} />
              </label>
              <label>
                Nom *
                <input required value={edition.nom} onChange={(e) => setEdition({ ...edition, nom: e.target.value })} />
              </label>
            </div>
            <label>
              Téléphone
              <input
                type="tel"
                value={edition.telephone ?? ''}
                onChange={(e) => setEdition({ ...edition, telephone: e.target.value })}
              />
            </label>
            <label>
              E-mail (sert à se connecter à l'appli)
              <input
                type="email"
                value={edition.email ?? ''}
                onChange={(e) => setEdition({ ...edition, email: e.target.value })}
              />
            </label>
            <div className="ligne">
              <label>
                Couleur
                <input type="color" value={edition.couleur} onChange={(e) => setEdition({ ...edition, couleur: e.target.value })} />
              </label>
              <label className="case">
                <input
                  type="checkbox"
                  checked={edition.actif}
                  onChange={(e) => setEdition({ ...edition, actif: e.target.checked })}
                />
                Actif
              </label>
            </div>
            {erreur && <p className="erreur">{erreur}</p>}
            <div className="boutons">
              <button type="button" onClick={() => setEdition(null)}>
                Annuler
              </button>
              <button className="primaire">Enregistrer</button>
            </div>
          </form>
        </Modal>
      )}

      {absence && (
        <Modal titre={`Absence — ${nomPoseur(absence.poseur)}`} onFermer={() => setAbsence(null)}>
          <form className="formulaire" onSubmit={ajouterAbsence}>
            <label>
              Motif
              <select value={absence.motif} onChange={(e) => setAbsence({ ...absence, motif: e.target.value })}>
                {MOTIFS.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </label>
            <div className="ligne">
              <label>
                Début
                <input
                  type="datetime-local"
                  required
                  value={absence.debut}
                  onChange={(e) => setAbsence({ ...absence, debut: e.target.value })}
                />
              </label>
              <label>
                Fin
                <input
                  type="datetime-local"
                  required
                  value={absence.fin}
                  onChange={(e) => setAbsence({ ...absence, fin: e.target.value })}
                />
              </label>
            </div>
            {erreur && <p className="erreur">{erreur}</p>}
            <div className="boutons">
              <button type="button" onClick={() => setAbsence(null)}>
                Annuler
              </button>
              <button className="primaire">Ajouter</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}
