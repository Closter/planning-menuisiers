import { useEffect, useState, type FormEvent } from 'react'
import { useAuth } from '../auth'
import { useHoraires } from '../lib/horaires'
import { supabase } from '../lib/supabase'
import { formatDuree, formatHeure, heuresParJour, type Horaires } from '../lib/temps'
import type { Profil, Role } from '../lib/types'

const JOURS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim']

export default function Parametres() {
  const [horaires, setHoraires] = useHoraires()
  const [brouillon, setBrouillon] = useState<Horaires | null>(null)
  const [profils, setProfils] = useState<Profil[]>([])
  const [message, setMessage] = useState<string | null>(null)
  const { session } = useAuth()

  const h = brouillon ?? horaires

  async function chargerProfils() {
    const { data } = await supabase.from('profils').select('*').order('created_at')
    setProfils((data ?? []) as Profil[])
  }
  useEffect(() => {
    chargerProfils()
  }, [])

  async function enregistrer(e: FormEvent) {
    e.preventDefault()
    const { error } = await supabase
      .from('parametres')
      .update({ ...h, updated_at: new Date().toISOString() })
      .eq('id', 1)
    if (error) return setMessage(error.message)
    setHoraires(h)
    setBrouillon(null)
    setMessage('Horaires enregistrés. Les nouvelles interventions utiliseront ces horaires.')
  }

  async function changerRole(p: Profil, role: Role) {
    if (p.id === session?.user.id && role !== 'bureau') {
      if (!confirm('Vous allez retirer votre propre accès bureau. Continuer ?')) return
    }
    await supabase.from('profils').update({ role }).eq('id', p.id)
    chargerProfils()
  }

  const maj = (p: Partial<Horaires>) => setBrouillon({ ...h, ...p })

  return (
    <div className="page etroite">
      <h2>Paramètres</h2>
      <form className="carte formulaire" onSubmit={enregistrer}>
        <h3>Horaires de travail</h3>
        <div className="ligne">
          <label>
            Début
            <input type="time" value={formatHeure(h.heure_debut)} onChange={(e) => maj({ heure_debut: e.target.value })} />
          </label>
          <label>
            Début pause
            <input type="time" value={formatHeure(h.pause_debut)} onChange={(e) => maj({ pause_debut: e.target.value })} />
          </label>
          <label>
            Fin pause
            <input type="time" value={formatHeure(h.pause_fin)} onChange={(e) => maj({ pause_fin: e.target.value })} />
          </label>
          <label>
            Fin
            <input type="time" value={formatHeure(h.heure_fin)} onChange={(e) => maj({ heure_fin: e.target.value })} />
          </label>
        </div>
        <div className="jours">
          {JOURS.map((j, i) => (
            <label key={j} className="case">
              <input
                type="checkbox"
                checked={h.jours_ouvres.includes(i + 1)}
                onChange={(e) =>
                  maj({
                    jours_ouvres: e.target.checked
                      ? [...h.jours_ouvres, i + 1].sort()
                      : h.jours_ouvres.filter((x) => x !== i + 1),
                  })
                }
              />
              {j}
            </label>
          ))}
        </div>
        <p className="aide">Soit {formatDuree(heuresParJour(h))} travaillées par jour.</p>
        {message && <p className="info">{message}</p>}
        <div className="boutons">
          <button className="primaire" disabled={!brouillon}>
            Enregistrer
          </button>
        </div>
      </form>

      <div className="carte">
        <h3>Comptes utilisateurs</h3>
        <p className="aide">
          Un poseur obtient son accès automatiquement s'il crée son compte avec l'e-mail saisi dans sa fiche. Donnez
          l'accès « Bureau » aux personnes qui planifient.
        </p>
        <table className="tableau">
          <tbody>
            {profils.map((p) => (
              <tr key={p.id}>
                <td>{p.email}</td>
                <td>
                  <select value={p.role} onChange={(e) => changerRole(p, e.target.value as Role)}>
                    <option value="aucun">Aucun accès</option>
                    <option value="poseur" disabled={!p.poseur_id}>
                      Poseur
                    </option>
                    <option value="bureau">Bureau</option>
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
