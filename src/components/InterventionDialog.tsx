import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { calculerCreneau, formatDuree, heuresOuvrees, type Horaires } from '../lib/temps'
import {
  adresseComplete,
  nomPoseur,
  type Chantier,
  type Indisponibilite,
  type Intervention,
  type Poseur,
  type TypeIntervention,
} from '../lib/types'
import Modal from './Modal'

export interface CibleDialog {
  intervention?: Intervention // existante
  chantier: Chantier
  debut?: Date // pour une nouvelle intervention
}

type Etat = { libre: true } | { libre: false; raison: string }

function versLocal(d: Date) {
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}
const fmt = (d: Date) => d.toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

export default function InterventionDialog({
  cible,
  horaires,
  poseurs,
  onFermer,
  onEnregistre,
}: {
  cible: CibleDialog
  horaires: Horaires
  poseurs: Poseur[]
  onFermer: () => void
  onEnregistre: () => void
}) {
  const it = cible.intervention
  const c = cible.chantier
  const [debut, setDebut] = useState<Date>(() => (it ? new Date(it.debut) : cible.debut ?? new Date()))
  const [duree, setDuree] = useState<number>(() =>
    it ? Math.round(heuresOuvrees(new Date(it.debut), new Date(it.fin), horaires) * 100) / 100 : Number(c.duree_heures),
  )
  const [nb, setNb] = useState(it?.nb_poseurs ?? c.nb_poseurs)
  const [type, setType] = useState<TypeIntervention>(it?.type ?? 'pose')
  const [notes, setNotes] = useState(it?.notes ?? '')
  const [choisis, setChoisis] = useState<string[]>(it?.affectations?.map((a) => a.poseur_id) ?? [])
  const [etats, setEtats] = useState<Record<string, Etat>>({})
  const [erreur, setErreur] = useState<string | null>(null)
  const [envoi, setEnvoi] = useState(false)

  const creneau = useMemo(() => {
    try {
      return calculerCreneau(debut, duree, horaires)
    } catch {
      return null
    }
  }, [debut, duree, horaires])

  // Disponibilité de chaque poseur sur le créneau
  useEffect(() => {
    if (!creneau) return
    let annule = false
    ;(async () => {
      const [inter, indispo] = await Promise.all([
        supabase
          .from('interventions')
          .select('id, debut, fin, chantier:chantiers(client), affectations(poseur_id)')
          .lt('debut', creneau.fin.toISOString())
          .gt('fin', creneau.debut.toISOString()),
        supabase
          .from('indisponibilites')
          .select('*')
          .lt('debut', creneau.fin.toISOString())
          .gt('fin', creneau.debut.toISOString()),
      ])
      if (annule) return
      const res: Record<string, Etat> = {}
      for (const p of poseurs) res[p.id] = { libre: true }
      for (const a of (indispo.data ?? []) as Indisponibilite[]) {
        res[a.poseur_id] = { libre: false, raison: `Absent (${a.motif.toLowerCase()})` }
      }
      type Autre = { id: string; chantier: { client: string } | null; affectations: { poseur_id: string }[] }
      for (const o of (inter.data ?? []) as unknown as Autre[]) {
        if (o.id === it?.id) continue
        for (const a of o.affectations) {
          if (res[a.poseur_id]?.libre !== false) {
            res[a.poseur_id] = { libre: false, raison: `Occupé : ${o.chantier?.client ?? 'autre chantier'}` }
          }
        }
      }
      setEtats(res)
    })()
    return () => {
      annule = true
    }
  }, [creneau?.debut.getTime(), creneau?.fin.getTime(), poseurs, it?.id])

  function basculer(id: string) {
    setChoisis((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]))
  }

  function auto() {
    const libres = poseurs.filter((p) => p.actif && etats[p.id]?.libre !== false).map((p) => p.id)
    const garde = choisis.filter((id) => libres.includes(id))
    const ajout = libres.filter((id) => !garde.includes(id))
    setChoisis([...garde, ...ajout].slice(0, nb))
  }

  async function enregistrer() {
    if (!creneau) return
    setErreur(null)
    setEnvoi(true)
    try {
      const champs = {
        chantier_id: c.id,
        type,
        debut: creneau.debut.toISOString(),
        fin: creneau.fin.toISOString(),
        nb_poseurs: nb,
        notes: notes || null,
      }
      let id = it?.id
      if (id) {
        const { error } = await supabase.from('interventions').update(champs).eq('id', id)
        if (error) throw error
      } else {
        const { data, error } = await supabase.from('interventions').insert(champs).select('id').single()
        if (error) throw error
        id = data.id as string
      }
      const avant = it?.affectations?.map((a) => a.poseur_id) ?? []
      const retirer = avant.filter((p) => !choisis.includes(p))
      const ajouter = choisis.filter((p) => !avant.includes(p))
      if (retirer.length) {
        const { error } = await supabase
          .from('affectations')
          .delete()
          .eq('intervention_id', id)
          .in('poseur_id', retirer)
        if (error) throw error
      }
      if (ajouter.length) {
        const { error } = await supabase
          .from('affectations')
          .insert(ajouter.map((poseur_id) => ({ intervention_id: id, poseur_id })))
        if (error) throw error
      }
      onEnregistre()
    } catch (e) {
      setErreur(e instanceof Error ? e.message : String(e))
    } finally {
      setEnvoi(false)
    }
  }

  async function supprimer() {
    if (!it || !confirm('Retirer cette intervention du planning ?')) return
    await supabase.from('interventions').delete().eq('id', it.id)
    onEnregistre()
  }

  const conflits = choisis.filter((id) => etats[id]?.libre === false)

  return (
    <Modal titre={(it ? 'Intervention — ' : 'Planifier — ') + c.client} onFermer={onFermer} large>
      <div className="dialog-inter">
        <div className="formulaire">
          <p className="petit">
            {adresseComplete(c) || 'Adresse non renseignée'} · prévu {formatDuree(Number(c.duree_heures))} à{' '}
            {c.nb_poseurs} poseur{c.nb_poseurs > 1 ? 's' : ''}
          </p>
          <div className="ligne">
            <label>
              Début
              <input
                type="datetime-local"
                step={1800}
                value={versLocal(debut)}
                onChange={(e) => e.target.value && setDebut(new Date(e.target.value))}
              />
            </label>
            <label>
              Durée (h)
              <input type="number" min={0.5} step={0.5} value={duree} onChange={(e) => setDuree(Number(e.target.value))} />
            </label>
          </div>
          {creneau && (
            <p className="creneau">
              {fmt(creneau.debut)} → {fmt(creneau.fin)}
            </p>
          )}
          <div className="ligne">
            <label>
              Poseurs nécessaires
              <input type="number" min={1} max={10} value={nb} onChange={(e) => setNb(Number(e.target.value))} />
            </label>
            <label>
              Type
              <select value={type} onChange={(e) => setType(e.target.value as TypeIntervention)}>
                <option value="pose">Pose</option>
                <option value="sav">SAV</option>
              </select>
            </label>
          </div>
          <label>
            Notes pour les poseurs
            <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </label>
        </div>

        <div>
          <div className="entete-page">
            <h4>
              Équipe ({choisis.length}/{nb})
            </h4>
            <button type="button" onClick={auto}>
              Affecter auto
            </button>
          </div>
          <p className="aide">Facultatif : vous pouvez planifier sans nommer les poseurs.</p>
          <ul className="choix-poseurs">
            {poseurs
              .filter((p) => p.actif || choisis.includes(p.id))
              .map((p) => {
                const e = etats[p.id]
                return (
                  <li key={p.id} className={e?.libre === false ? 'occupe' : ''}>
                    <label className="case">
                      <input type="checkbox" checked={choisis.includes(p.id)} onChange={() => basculer(p.id)} />
                      <span className="puce" style={{ background: p.couleur }} />
                      {nomPoseur(p)}
                    </label>
                    <span className="petit">{e ? (e.libre ? 'Libre' : e.raison) : '…'}</span>
                  </li>
                )
              })}
          </ul>
          {choisis.length > nb && <p className="alerte">Plus de poseurs affectés que nécessaire.</p>}
          {conflits.length > 0 && <p className="alerte">⚠️ Conflit : un poseur choisi n'est pas disponible.</p>}
        </div>
      </div>
      {erreur && <p className="erreur">{erreur}</p>}
      <div className="boutons">
        {it && (
          <button className="danger" onClick={supprimer} style={{ marginRight: 'auto' }}>
            Retirer du planning
          </button>
        )}
        <button onClick={onFermer}>Annuler</button>
        <button className="primaire" onClick={enregistrer} disabled={envoi || !creneau}>
          Enregistrer
        </button>
      </div>
    </Modal>
  )
}
