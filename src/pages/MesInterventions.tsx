import { useEffect, useState } from 'react'
import { useAuth } from '../auth'
import { useHoraires } from '../lib/horaires'
import { supabase } from '../lib/supabase'
import { segmentsOuvres } from '../lib/temps'
import { adresseComplete, type Intervention } from '../lib/types'

const fmtJour = (d: Date) => d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
const fmtH = (d: Date) => d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })

interface Ligne {
  intervention: Intervention
  debut: Date
  fin: Date
  jourN: number
  joursTotal: number
}

export default function MesInterventions() {
  const { profil } = useAuth()
  const [horaires] = useHoraires()
  const [interventions, setInterventions] = useState<Intervention[]>([])
  const [chargement, setChargement] = useState(true)

  useEffect(() => {
    if (!profil?.poseur_id) return
    const debut = new Date()
    debut.setHours(0, 0, 0, 0)
    const fin = new Date(debut)
    fin.setDate(fin.getDate() + 28)
    const charger = () =>
      supabase
        .from('interventions')
        .select('*, chantier:chantiers(*), affectations!inner(poseur_id)')
        .eq('affectations.poseur_id', profil.poseur_id)
        .gte('fin', debut.toISOString())
        .lte('debut', fin.toISOString())
        .order('debut')
        .then(({ data }) => {
          setInterventions((data ?? []) as Intervention[])
          setChargement(false)
        })
    charger()
    const canal = supabase
      .channel('mes-interventions')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'interventions' }, charger)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'affectations' }, charger)
      .subscribe()
    return () => {
      supabase.removeChannel(canal)
    }
  }, [profil?.poseur_id])

  if (!profil?.poseur_id) return <div className="page">Aucune fiche poseur liée à ce compte.</div>

  // Une ligne par jour travaillé de chaque intervention
  const parJour = new Map<string, Ligne[]>()
  const aujourdHui = new Date()
  aujourdHui.setHours(0, 0, 0, 0)
  for (const it of interventions) {
    const segs = segmentsOuvres(new Date(it.debut), new Date(it.fin), horaires)
    const jours = new Map<string, { debut: Date; fin: Date }>()
    for (const s of segs) {
      const k = s.debut.toDateString()
      const j = jours.get(k)
      if (j) j.fin = s.fin
      else jours.set(k, { debut: s.debut, fin: s.fin })
    }
    const liste = [...jours.values()]
    liste.forEach((j, idx) => {
      if (j.fin < aujourdHui) return
      const k = j.debut.toDateString()
      const arr = parJour.get(k) ?? []
      arr.push({ intervention: it, debut: j.debut, fin: j.fin, jourN: idx + 1, joursTotal: liste.length })
      parJour.set(k, arr)
    })
  }
  const jours = [...parJour.entries()].sort((a, b) => a[1][0].debut.getTime() - b[1][0].debut.getTime())

  return (
    <div className="page mobile">
      <h2>Mes interventions</h2>
      {chargement && <p>Chargement…</p>}
      {!chargement && jours.length === 0 && <p className="vide">Rien de prévu sur les 4 prochaines semaines.</p>}
      {jours.map(([k, lignes]) => (
        <section key={k}>
          <h3 className="jour">{fmtJour(lignes[0].debut)}</h3>
          {lignes.map((l) => {
            const c = l.intervention.chantier!
            const adr = adresseComplete(c)
            const dest = c.latitude != null ? `${c.latitude},${c.longitude}` : adr
            return (
              <article key={l.intervention.id + k} className="carte inter">
                <div className="inter-heure">
                  {fmtH(l.debut)} – {fmtH(l.fin)}
                  {l.joursTotal > 1 && (
                    <span className="petit">
                      {' '}
                      · jour {l.jourN}/{l.joursTotal}
                    </span>
                  )}
                  {l.intervention.type === 'sav' && <span className="pastille sav">SAV</span>}
                </div>
                <div className="inter-client">{c.client}</div>
                {adr && <div className="petit">{adr}</div>}
                {(c.notes || l.intervention.notes) && (
                  <p className="notes">{[c.notes, l.intervention.notes].filter(Boolean).join('\n')}</p>
                )}
                <div className="inter-actions">
                  {adr && (
                    <>
                      <a
                        className="bouton"
                        href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(dest)}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        🗺️ Maps
                      </a>
                      <a
                        className="bouton"
                        href={
                          c.latitude != null
                            ? `https://waze.com/ul?ll=${c.latitude},${c.longitude}&navigate=yes`
                            : `https://waze.com/ul?q=${encodeURIComponent(adr)}&navigate=yes`
                        }
                        target="_blank"
                        rel="noreferrer"
                      >
                        🚗 Waze
                      </a>
                    </>
                  )}
                  {c.telephone_client && (
                    <a className="bouton" href={`tel:${c.telephone_client.replace(/\s/g, '')}`}>
                      📞 Client
                    </a>
                  )}
                </div>
              </article>
            )
          })}
        </section>
      ))}
    </div>
  )
}
