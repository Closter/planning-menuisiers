import { useEffect, useMemo, useState, type FormEvent } from 'react'
import AdresseInput from '../components/AdresseInput'
import Modal from '../components/Modal'
import { supabase } from '../lib/supabase'
import { formatDuree } from '../lib/temps'
import { LIBELLES_STATUT, adresseComplete, type Chantier, type StatutChantier } from '../lib/types'

type Brouillon = Omit<Chantier, 'id' | 'created_at'> & { id?: string }

const VIDE: Brouillon = {
  reference: '',
  client: '',
  telephone_client: '',
  adresse: '',
  code_postal: '',
  ville: '',
  latitude: null,
  longitude: null,
  duree_heures: 8,
  nb_poseurs: 2,
  statut: 'a_planifier',
  notes: '',
}

export default function Chantiers() {
  const [liste, setListe] = useState<Chantier[]>([])
  const [filtre, setFiltre] = useState<'actifs' | StatutChantier | 'tous'>('actifs')
  const [recherche, setRecherche] = useState('')
  const [edition, setEdition] = useState<Brouillon | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)

  async function charger() {
    const { data } = await supabase.from('chantiers').select('*').order('created_at', { ascending: false })
    setListe((data ?? []) as Chantier[])
  }
  useEffect(() => {
    charger()
  }, [])

  const visibles = useMemo(() => {
    const q = recherche.toLowerCase()
    return liste.filter((c) => {
      if (filtre === 'actifs' && (c.statut === 'termine' || c.statut === 'annule')) return false
      if (filtre !== 'actifs' && filtre !== 'tous' && c.statut !== filtre) return false
      if (!q) return true
      return [c.client, c.reference, c.ville, c.adresse].some((v) => v?.toLowerCase().includes(q))
    })
  }, [liste, filtre, recherche])

  async function enregistrer(e: FormEvent) {
    e.preventDefault()
    if (!edition) return
    setErreur(null)
    const { id, ...champs } = edition
    const req = id
      ? supabase.from('chantiers').update({ ...champs, updated_at: new Date().toISOString() }).eq('id', id)
      : supabase.from('chantiers').insert(champs)
    const { error } = await req
    if (error) return setErreur(error.message)
    setEdition(null)
    charger()
  }

  async function supprimer(c: Chantier) {
    if (!confirm(`Supprimer le chantier « ${c.client} » et ses interventions ?`)) return
    await supabase.from('chantiers').delete().eq('id', c.id)
    charger()
  }

  const maj = (p: Partial<Brouillon>) => setEdition((e) => (e ? { ...e, ...p } : e))

  return (
    <div className="page">
      <div className="entete-page">
        <h2>Chantiers</h2>
        <button className="primaire" onClick={() => setEdition({ ...VIDE })}>
          + Nouveau chantier
        </button>
      </div>
      <div className="filtres">
        <input placeholder="Rechercher…" value={recherche} onChange={(e) => setRecherche(e.target.value)} />
        <select value={filtre} onChange={(e) => setFiltre(e.target.value as typeof filtre)}>
          <option value="actifs">En cours et à venir</option>
          {Object.entries(LIBELLES_STATUT).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
          <option value="tous">Tous</option>
        </select>
      </div>
      <table className="tableau">
        <thead>
          <tr>
            <th>Réf.</th>
            <th>Client</th>
            <th>Lieu</th>
            <th>Durée</th>
            <th>Poseurs</th>
            <th>Statut</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {visibles.map((c) => (
            <tr key={c.id}>
              <td>{c.reference}</td>
              <td>
                <strong>{c.client}</strong>
              </td>
              <td>{adresseComplete(c)}</td>
              <td>{formatDuree(Number(c.duree_heures))}</td>
              <td>{c.nb_poseurs}</td>
              <td>
                <span className={'pastille ' + c.statut}>{LIBELLES_STATUT[c.statut]}</span>
              </td>
              <td className="actions">
                <button onClick={() => setEdition({ ...c })}>Modifier</button>
                <button className="danger" onClick={() => supprimer(c)}>
                  Supprimer
                </button>
              </td>
            </tr>
          ))}
          {visibles.length === 0 && (
            <tr>
              <td colSpan={7} className="vide">
                Aucun chantier.
              </td>
            </tr>
          )}
        </tbody>
      </table>

      {edition && (
        <Modal titre={edition.id ? 'Modifier le chantier' : 'Nouveau chantier'} onFermer={() => setEdition(null)}>
          <form className="formulaire" onSubmit={enregistrer}>
            <div className="ligne">
              <label>
                Client *
                <input required value={edition.client} onChange={(e) => maj({ client: e.target.value })} />
              </label>
              <label>
                Référence
                <input value={edition.reference ?? ''} onChange={(e) => maj({ reference: e.target.value })} />
              </label>
            </div>
            <label>
              Téléphone client
              <input
                type="tel"
                value={edition.telephone_client ?? ''}
                onChange={(e) => maj({ telephone_client: e.target.value })}
              />
            </label>
            <label>
              Adresse
              <AdresseInput
                valeur={edition.adresse ?? ''}
                onTexte={(t) => maj({ adresse: t, latitude: null, longitude: null })}
                onChoix={(a) => maj(a)}
              />
            </label>
            <div className="ligne">
              <label>
                Code postal
                <input value={edition.code_postal ?? ''} onChange={(e) => maj({ code_postal: e.target.value })} />
              </label>
              <label>
                Ville
                <input value={edition.ville ?? ''} onChange={(e) => maj({ ville: e.target.value })} />
              </label>
            </div>
            <div className="ligne">
              <label>
                Durée de pose (heures) *
                <input
                  type="number"
                  min={0.5}
                  step={0.5}
                  required
                  value={edition.duree_heures}
                  onChange={(e) => maj({ duree_heures: Number(e.target.value) })}
                />
              </label>
              <label>
                Nombre de poseurs *
                <input
                  type="number"
                  min={1}
                  max={10}
                  required
                  value={edition.nb_poseurs}
                  onChange={(e) => maj({ nb_poseurs: Number(e.target.value) })}
                />
              </label>
            </div>
            <p className="aide">
              La durée correspond au temps sur place de l'équipe (ex. 16 h à 2 poseurs = 2 jours pour l'équipe).
            </p>
            {edition.id && (
              <label>
                Statut
                <select value={edition.statut} onChange={(e) => maj({ statut: e.target.value as StatutChantier })}>
                  {Object.entries(LIBELLES_STATUT).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              Notes
              <textarea rows={3} value={edition.notes ?? ''} onChange={(e) => maj({ notes: e.target.value })} />
            </label>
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
    </div>
  )
}
