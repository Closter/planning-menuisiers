// Calculs sur les heures ouvrées (horaires de l'entreprise).
// Toutes les dates sont manipulées en heure locale du navigateur.

export interface Horaires {
  heure_debut: string // "08:00" ou "08:00:00"
  pause_debut: string
  pause_fin: string
  heure_fin: string
  jours_ouvres: number[] // 1 = lundi ... 7 = dimanche
}

export interface Periode {
  debut: Date
  fin: Date
}

export const HORAIRES_DEFAUT: Horaires = {
  heure_debut: '08:00',
  pause_debut: '12:00',
  pause_fin: '13:00',
  heure_fin: '17:00',
  jours_ouvres: [1, 2, 3, 4, 5],
}

const MS_H = 3600_000

/** "08:30" -> minutes depuis minuit */
export function enMinutes(h: string): number {
  const [hh, mm] = h.split(':').map(Number)
  return hh * 60 + (mm || 0)
}

export function formatHeure(h: string): string {
  return h.slice(0, 5)
}

function aMinute(jour: Date, minutes: number): Date {
  const d = new Date(jour)
  d.setHours(0, 0, 0, 0)
  d.setMinutes(minutes)
  return d
}

/** Jour ISO : 1 = lundi ... 7 = dimanche */
export function jourIso(d: Date): number {
  const j = d.getDay()
  return j === 0 ? 7 : j
}

export function estJourOuvre(d: Date, h: Horaires): boolean {
  return h.jours_ouvres.includes(jourIso(d))
}

/** Périodes travaillées d'un jour (matin, après-midi). Vide si jour non ouvré. */
export function periodesDuJour(jour: Date, h: Horaires): Periode[] {
  if (!estJourOuvre(jour, h)) return []
  const d = enMinutes(h.heure_debut)
  const pd = enMinutes(h.pause_debut)
  const pf = enMinutes(h.pause_fin)
  const f = enMinutes(h.heure_fin)
  const res: Periode[] = []
  if (pd > d && pf < f && pf > pd) {
    res.push({ debut: aMinute(jour, d), fin: aMinute(jour, pd) })
    res.push({ debut: aMinute(jour, pf), fin: aMinute(jour, f) })
  } else {
    res.push({ debut: aMinute(jour, d), fin: aMinute(jour, f) })
  }
  return res
}

/** Heures travaillées par jour ouvré */
export function heuresParJour(h: Horaires): number {
  const p = periodesDuJour(new Date(2024, 0, 1), { ...h, jours_ouvres: [1] })
  return p.reduce((s, x) => s + (x.fin.getTime() - x.debut.getTime()) / MS_H, 0)
}

function jourSuivant(d: Date): Date {
  const n = new Date(d)
  n.setHours(0, 0, 0, 0)
  n.setDate(n.getDate() + 1)
  return n
}

/** Premier instant travaillé >= date */
export function prochainInstantOuvre(date: Date, h: Horaires): Date {
  let jour = new Date(date)
  for (let i = 0; i < 400; i++) {
    for (const p of periodesDuJour(jour, h)) {
      if (date < p.fin) return date > p.debut ? new Date(date) : new Date(p.debut)
    }
    jour = jourSuivant(jour)
    date = jour
  }
  throw new Error('Aucun jour ouvré configuré')
}

/**
 * Calcule le créneau continu d'une intervention : on part de `debut`
 * (recalé sur le prochain instant ouvré) et on consomme `dureeHeures`
 * d'heures ouvrées. Renvoie début recalé et fin.
 */
export function calculerCreneau(debut: Date, dureeHeures: number, h: Horaires): Periode {
  const start = prochainInstantOuvre(debut, h)
  let reste = dureeHeures * MS_H
  let jour = new Date(start)
  let curseur = start
  for (let i = 0; i < 400; i++) {
    for (const p of periodesDuJour(jour, h)) {
      if (p.fin <= curseur) continue
      const from = curseur > p.debut ? curseur : p.debut
      const dispo = p.fin.getTime() - from.getTime()
      if (reste <= dispo) return { debut: start, fin: new Date(from.getTime() + reste) }
      reste -= dispo
    }
    jour = jourSuivant(jour)
    curseur = jour
  }
  throw new Error('Durée trop longue ou aucun jour ouvré')
}

/** Segments travaillés entre deux dates (pour l'affichage et la capacité) */
export function segmentsOuvres(debut: Date, fin: Date, h: Horaires): Periode[] {
  const res: Periode[] = []
  let jour = new Date(debut)
  jour.setHours(0, 0, 0, 0)
  while (jour < fin) {
    for (const p of periodesDuJour(jour, h)) {
      const d = p.debut > debut ? p.debut : debut
      const f = p.fin < fin ? p.fin : fin
      if (f > d) res.push({ debut: d, fin: f })
    }
    jour = jourSuivant(jour)
  }
  return res
}

/** Nombre d'heures ouvrées entre deux dates */
export function heuresOuvrees(debut: Date, fin: Date, h: Horaires): number {
  return segmentsOuvres(debut, fin, h).reduce(
    (s, p) => s + (p.fin.getTime() - p.debut.getTime()) / MS_H,
    0,
  )
}

export function chevauche(a: Periode, b: Periode): boolean {
  return a.debut < b.fin && b.debut < a.fin
}

/** Lundi 00:00 de la semaine contenant d */
export function debutSemaine(d: Date): Date {
  const n = new Date(d)
  n.setHours(0, 0, 0, 0)
  n.setDate(n.getDate() - (jourIso(n) - 1))
  return n
}

export function ajouterJours(d: Date, n: number): Date {
  const r = new Date(d)
  r.setDate(r.getDate() + n)
  return r
}

export function formatDuree(heures: number): string {
  const h = Math.floor(heures)
  const m = Math.round((heures - h) * 60)
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`
}
