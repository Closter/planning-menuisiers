import { useCallback, useEffect, useMemo, useState, type DragEvent, type ReactNode } from 'react'
import InterventionDialog, { type CibleDialog } from '../components/InterventionDialog'
import { useHoraires } from '../lib/horaires'
import { supabase } from '../lib/supabase'
import {
  ajouterJours,
  calculerCreneau,
  chevauche,
  debutSemaine,
  enMinutes,
  formatDuree,
  heuresOuvrees,
  periodesDuJour,
  prochainInstantOuvre,
  segmentsOuvres,
  type Periode,
} from '../lib/temps'
import { nomPoseur, type Chantier, type Indisponibilite, type Intervention, type Poseur } from '../lib/types'

const H_BARRE = 30 // hauteur d'une barre en px

interface Bloc {
  cle: string
  debut: Date
  fin: Date
  intervention?: Intervention
  indispo?: Indisponibilite
}

/** Répartit les blocs sur des lignes pour éviter les chevauchements visuels */
function enLignes(blocs: Bloc[]): (Bloc & { ligne: number })[] {
  const tries = [...blocs].sort((a, b) => a.debut.getTime() - b.debut.getTime())
  const finsLignes: Date[] = []
  return tries.map((b) => {
    let l = finsLignes.findIndex((f) => f <= b.debut)
    if (l === -1) {
      l = finsLignes.length
      finsLignes.push(b.fin)
    } else finsLignes[l] = b.fin
    return { ...b, ligne: l }
  })
}

export default function Planning() {
  const [horaires] = useHoraires()
  const [semaine, setSemaine] = useState(() => debutSemaine(new Date()))
  const [poseurs, setPoseurs] = useState<Poseur[]>([])
  const [interventions, setInterventions] = useState<Intervention[]>([])
  const [indispos, setIndispos] = useState<Indisponibilite[]>([])
  const [aPlanifier, setAPlanifier] = useState<Chantier[]>([])
  const [cible, setCible] = useState<CibleDialog | null>(null)
  const [survol, setSurvol] = useState<string | null>(null)

  // Jours affichés = jours ouvrés de la semaine
  const jours = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) => ajouterJours(semaine, i)).filter(
        (d) => periodesDuJour(d, horaires).length > 0,
      ),
    [semaine, horaires],
  )
  const finSemaine = useMemo(() => ajouterJours(semaine, 7), [semaine])
  const minDeb = enMinutes(horaires.heure_debut)
  const minFin = enMinutes(horaires.heure_fin)
  const amplitude = Math.max(minFin - minDeb, 60)

  const charger = useCallback(async () => {
    const [p, i, a, c] = await Promise.all([
      supabase.from('poseurs').select('*').order('nom'),
      supabase
        .from('interventions')
        .select('*, chantier:chantiers(*), affectations(*)')
        .lt('debut', finSemaine.toISOString())
        .gt('fin', semaine.toISOString())
        .order('debut'),
      supabase
        .from('indisponibilites')
        .select('*')
        .lt('debut', finSemaine.toISOString())
        .gt('fin', semaine.toISOString()),
      supabase.from('chantiers').select('*').eq('statut', 'a_planifier').order('created_at'),
    ])
    setPoseurs((p.data ?? []) as Poseur[])
    setInterventions((i.data ?? []) as Intervention[])
    setIndispos((a.data ?? []) as Indisponibilite[])
    setAPlanifier((c.data ?? []) as Chantier[])
  }, [semaine, finSemaine])

  useEffect(() => {
    charger()
  }, [charger])

  // Mise à jour en direct si un autre poste modifie le planning
  useEffect(() => {
    const canal = supabase
      .channel('planning')
      .on('postgres_changes', { event: '*', schema: 'public' }, () => charger())
      .subscribe()
    return () => {
      supabase.removeChannel(canal)
    }
  }, [charger])

  const actifs = poseurs.filter((p) => p.actif)

  // ---- Position horizontale (en %) d'un instant dans la grille ----
  const indexJour = useMemo(() => new Map(jours.map((d, i) => [d.toDateString(), i])), [jours])
  function xPct(d: Date): number | null {
    const i = indexJour.get(d.toDateString())
    if (i === undefined) return null
    const m = d.getHours() * 60 + d.getMinutes()
    const frac = Math.min(Math.max((m - minDeb) / amplitude, 0), 1)
    return ((i + frac) / jours.length) * 100
  }
  /** Découpe un bloc en morceaux par jour (pause incluse dans la barre) */
  function morceaux(debut: Date, fin: Date): { left: number; width: number }[] {
    const parJour = new Map<string, Periode>()
    for (const s of segmentsOuvres(debut, fin, horaires)) {
      const k = s.debut.toDateString()
      const p = parJour.get(k)
      if (p) p.fin = s.fin
      else parJour.set(k, { ...s })
    }
    const res: { left: number; width: number }[] = []
    for (const p of parJour.values()) {
      const l = xPct(p.debut)
      const r = xPct(p.fin)
      if (l !== null && r !== null && r > l) res.push({ left: l, width: r - l })
    }
    return res
  }
  /** Instant correspondant à un clic/dépôt dans une piste */
  function instantDepuis(e: DragEvent<HTMLDivElement>): Date {
    const rect = e.currentTarget.getBoundingClientRect()
    const x = Math.min(Math.max(e.clientX - rect.left, 0), rect.width - 1)
    const pos = (x / rect.width) * jours.length
    const i = Math.floor(pos)
    const minutes = minDeb + Math.round(((pos - i) * amplitude) / 30) * 30 // pas de 30 min
    const d = new Date(jours[i])
    d.setHours(0, minutes, 0, 0)
    return prochainInstantOuvre(d, horaires)
  }

  // ---- Charge : poseurs libres par créneau d'une heure ----
  const charge = useMemo(() => {
    const res: { debut: Date; fin: Date; libres: number; dispo: number; demande: number }[] = []
    for (const j of jours) {
      for (const p of periodesDuJour(j, horaires)) {
        for (let t = p.debut.getTime(); t < p.fin.getTime(); t += 3600_000) {
          const slot = { debut: new Date(t), fin: new Date(Math.min(t + 3600_000, p.fin.getTime())) }
          const dispo = actifs.filter(
            (po) =>
              !indispos.some(
                (a) => a.poseur_id === po.id && chevauche(slot, { debut: new Date(a.debut), fin: new Date(a.fin) }),
              ),
          ).length
          const demande = interventions
            .filter((it) => chevauche(slot, { debut: new Date(it.debut), fin: new Date(it.fin) }))
            .reduce((s, it) => s + it.nb_poseurs, 0)
          res.push({ ...slot, dispo, demande, libres: dispo - demande })
        }
      }
    }
    return res
  }, [jours, horaires, actifs, indispos, interventions])

  // ---- Blocs par ligne ----
  const nonAffectees = interventions.filter((it) => (it.affectations?.length ?? 0) < it.nb_poseurs)
  const blocsPoseur = (p: Poseur): Bloc[] => [
    ...interventions
      .filter((it) => it.affectations?.some((a) => a.poseur_id === p.id))
      .map((it) => ({ cle: it.id, debut: new Date(it.debut), fin: new Date(it.fin), intervention: it })),
    ...indispos
      .filter((a) => a.poseur_id === p.id)
      .map((a) => ({ cle: a.id, debut: new Date(a.debut), fin: new Date(a.fin), indispo: a })),
  ]
  function enConflit(p: Poseur, b: Bloc): boolean {
    return blocsPoseur(p).some((o) => o.cle !== b.cle && chevauche(o, b))
  }

  // ---- Glisser-déposer ----
  async function deposer(e: DragEvent<HTMLDivElement>, poseurCible: string | null) {
    e.preventDefault()
    setSurvol(null)
    const instant = instantDepuis(e)
    const idChantier = e.dataTransfer.getData('chantier')
    const idInter = e.dataTransfer.getData('intervention')
    const depuis = e.dataTransfer.getData('depuis') // id poseur source, ou vide

    if (idChantier) {
      const c = aPlanifier.find((x) => x.id === idChantier)
      if (!c) return
      const cr = calculerCreneau(instant, Number(c.duree_heures), horaires)
      const { data, error } = await supabase
        .from('interventions')
        .insert({ chantier_id: c.id, debut: cr.debut.toISOString(), fin: cr.fin.toISOString(), nb_poseurs: c.nb_poseurs })
        .select('*, chantier:chantiers(*), affectations(*)')
        .single()
      if (error) return alert(error.message)
      if (poseurCible) {
        await supabase.from('affectations').insert({ intervention_id: data.id, poseur_id: poseurCible })
        data.affectations = [{ intervention_id: data.id, poseur_id: poseurCible }]
      }
      await charger()
      setCible({ intervention: data as Intervention, chantier: c })
      return
    }

    if (idInter) {
      const it = interventions.find((x) => x.id === idInter)
      if (!it) return
      const duree = heuresOuvrees(new Date(it.debut), new Date(it.fin), horaires)
      const cr = calculerCreneau(instant, duree, horaires)
      await supabase
        .from('interventions')
        .update({ debut: cr.debut.toISOString(), fin: cr.fin.toISOString() })
        .eq('id', it.id)
      const deja = it.affectations?.some((a) => a.poseur_id === poseurCible)
      if (poseurCible && poseurCible !== depuis && !deja) {
        if (depuis) {
          await supabase.from('affectations').delete().eq('intervention_id', it.id).eq('poseur_id', depuis)
        }
        await supabase.from('affectations').insert({ intervention_id: it.id, poseur_id: poseurCible })
      }
      charger()
    }
  }

  const piste = (cle: string, poseurCible: string | null) => ({
    onDragOver: (e: DragEvent<HTMLDivElement>) => {
      e.preventDefault()
      if (survol !== cle) setSurvol(cle)
    },
    onDragLeave: () => setSurvol((s) => (s === cle ? null : s)),
    onDrop: (e: DragEvent<HTMLDivElement>) => deposer(e, poseurCible),
  })

  function Barre({ b, ligne, poseur }: { b: Bloc; ligne: number; poseur?: Poseur }) {
    const top = 4 + ligne * H_BARRE
    if (b.indispo) {
      return (
        <>
          {morceaux(b.debut, b.fin).map((m, k) => (
            <div
              key={k}
              className="barre-bloc absence"
              style={{ left: `${m.left}%`, width: `${m.width}%`, top }}
              title={`${b.indispo!.motif}`}
            >
              {b.indispo!.motif}
            </div>
          ))}
        </>
      )
    }
    const it = b.intervention!
    const nAff = it.affectations?.length ?? 0
    const conflit = poseur ? enConflit(poseur, b) : false
    const couleur = poseur?.couleur ?? '#64748b'
    const titre = `${it.chantier?.client} — ${it.chantier?.ville ?? ''}\n${b.debut.toLocaleString('fr-FR')} → ${b.fin.toLocaleString('fr-FR')}\n${nAff}/${it.nb_poseurs} poseur(s) affecté(s)`
    return (
      <>
        {morceaux(b.debut, b.fin).map((m, k) => (
          <div
            key={k}
            draggable
            onDragStart={(e) => {
              e.dataTransfer.setData('intervention', it.id)
              e.dataTransfer.setData('depuis', poseur?.id ?? '')
            }}
            onClick={() => it.chantier && setCible({ intervention: it, chantier: it.chantier })}
            className={'barre-bloc' + (conflit ? ' conflit' : '') + (it.type === 'sav' ? ' sav' : '')}
            style={{ left: `${m.left}%`, width: `${m.width}%`, top, background: couleur }}
            title={titre}
          >
            {it.type === 'sav' && 'SAV · '}
            {it.chantier?.client}
            {!poseur && ` (${nAff}/${it.nb_poseurs})`}
          </div>
        ))}
      </>
    )
  }

  function Ligne({ cle, titre, blocs, poseur }: { cle: string; titre: ReactNode; blocs: Bloc[]; poseur?: Poseur }) {
    const placees = enLignes(blocs)
    const n = Math.max(1, ...placees.map((b) => b.ligne + 1))
    return (
      <div className="pl-ligne">
        <div className="pl-titre">{titre}</div>
        <div
          className={'pl-piste' + (survol === cle ? ' survol' : '')}
          style={{ height: n * H_BARRE + 8 }}
          {...piste(cle, poseur?.id ?? null)}
        >
          <Fond />
          {placees.map((b) => (
            <Barre key={b.cle} b={b} ligne={b.ligne} poseur={poseur} />
          ))}
        </div>
      </div>
    )
  }

  function Fond() {
    const pause = {
      left: ((enMinutes(horaires.pause_debut) - minDeb) / amplitude) * 100,
      width: ((enMinutes(horaires.pause_fin) - enMinutes(horaires.pause_debut)) / amplitude) * 100,
    }
    return (
      <div className="pl-fond">
        {jours.map((d) => (
          <div key={d.toDateString()} className="pl-jour-fond">
            {pause.width > 0 && <div className="pl-pause" style={{ left: `${pause.left}%`, width: `${pause.width}%` }} />}
          </div>
        ))}
      </div>
    )
  }

  const heuresRepere: number[] = []
  for (let m = Math.ceil(minDeb / 60) * 60; m < minFin; m += 120) heuresRepere.push(m)

  const libelleSemaine = `Semaine du ${semaine.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}`

  return (
    <div className="planning">
      <aside className="pl-cote">
        <h3>À planifier ({aPlanifier.length})</h3>
        <p className="aide">Glissez un chantier sur le planning, ou cliquez dessus.</p>
        {aPlanifier.map((c) => (
          <div
            key={c.id}
            className="carte-chantier"
            draggable
            onDragStart={(e) => e.dataTransfer.setData('chantier', c.id)}
            onClick={() => setCible({ chantier: c, debut: prochainInstantOuvre(new Date(Math.max(Date.now(), semaine.getTime())), horaires) })}
          >
            <strong>{c.client}</strong>
            <span className="petit">{c.ville ?? ''}</span>
            <span className="petit">
              ⏱ {formatDuree(Number(c.duree_heures))} · 👷 {c.nb_poseurs}
            </span>
          </div>
        ))}
        {aPlanifier.length === 0 && <p className="vide">Tout est planifié 👍</p>}
      </aside>

      <section className="pl-principal">
        <div className="pl-outils">
          <button onClick={() => setSemaine(ajouterJours(semaine, -7))}>◀</button>
          <button onClick={() => setSemaine(debutSemaine(new Date()))}>Aujourd'hui</button>
          <button onClick={() => setSemaine(ajouterJours(semaine, 7))}>▶</button>
          <strong>{libelleSemaine}</strong>
          <input
            type="date"
            onChange={(e) => e.target.value && setSemaine(debutSemaine(new Date(e.target.value + 'T12:00')))}
            title="Aller à une date"
          />
        </div>

        <div className="pl-grille">
          {/* En-tête des jours */}
          <div className="pl-ligne pl-entete">
            <div className="pl-titre" />
            <div className="pl-piste-entete">
              {jours.map((d) => {
                const auj = d.toDateString() === new Date().toDateString()
                return (
                  <div key={d.toDateString()} className={'pl-jour' + (auj ? ' auj' : '')}>
                    <div>{d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })}</div>
                    <div className="pl-heures">
                      {heuresRepere.map((m) => (
                        <span key={m} style={{ left: `${((m - minDeb) / amplitude) * 100}%` }}>
                          {m / 60}h
                        </span>
                      ))}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          {/* Charge */}
          <div className="pl-ligne">
            <div className="pl-titre">
              <strong>Poseurs libres</strong>
            </div>
            <div className="pl-piste charge">
              {charge.map((s) => {
                const l = xPct(s.debut)
                const r = xPct(s.fin)
                if (l === null || r === null) return null
                const cls = s.libres < 0 ? 'neg' : s.libres === 0 ? 'zero' : 'pos'
                return (
                  <div
                    key={s.debut.toISOString()}
                    className={'cellule-charge ' + cls}
                    style={{ left: `${l}%`, width: `${r - l}%` }}
                    title={`${s.debut.getHours()}h : ${s.dispo} disponible(s), ${s.demande} demandé(s)`}
                  >
                    {s.libres}
                  </div>
                )
              })}
            </div>
          </div>

          <Ligne
            cle="na"
            titre={
              <>
                <strong>À affecter</strong>
                <span className="petit">sans nom ou incomplet</span>
              </>
            }
            blocs={nonAffectees.map((it) => ({ cle: it.id, debut: new Date(it.debut), fin: new Date(it.fin), intervention: it }))}
          />

          {actifs.map((p) => (
            <Ligne
              key={p.id}
              cle={p.id}
              poseur={p}
              titre={
                <>
                  <span className="puce" style={{ background: p.couleur }} /> {nomPoseur(p)}
                </>
              }
              blocs={blocsPoseur(p)}
            />
          ))}
          {actifs.length === 0 && <p className="vide">Ajoutez vos poseurs dans l'onglet « Poseurs ».</p>}
        </div>
        <p className="aide">
          Rouge = plus de poseurs demandés que disponibles. Barre rouge sur un poseur = conflit (deux chantiers ou absence
          en même temps). Glissez une barre pour la déplacer ; sur la ligne d'un poseur pour l'affecter.
        </p>
      </section>

      {cible && (
        <InterventionDialog
          cible={cible}
          horaires={horaires}
          poseurs={poseurs}
          onFermer={() => setCible(null)}
          onEnregistre={() => {
            setCible(null)
            charger()
          }}
        />
      )}
    </div>
  )
}
