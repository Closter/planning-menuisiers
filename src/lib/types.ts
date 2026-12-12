export type Role = 'aucun' | 'poseur' | 'bureau'
export type StatutChantier = 'a_planifier' | 'planifie' | 'en_cours' | 'termine' | 'annule'
export type TypeIntervention = 'pose' | 'sav'

export const LIBELLES_STATUT: Record<StatutChantier, string> = {
  a_planifier: 'À planifier',
  planifie: 'Planifié',
  en_cours: 'En cours',
  termine: 'Terminé',
  annule: 'Annulé',
}

export interface Profil {
  id: string
  email: string | null
  nom: string | null
  role: Role
  poseur_id: string | null
}

export interface Poseur {
  id: string
  nom: string
  prenom: string | null
  telephone: string | null
  email: string | null
  couleur: string
  actif: boolean
  user_id: string | null
}

export interface Indisponibilite {
  id: string
  poseur_id: string
  debut: string
  fin: string
  motif: string
  notes: string | null
}

export interface Chantier {
  id: string
  reference: string | null
  client: string
  telephone_client: string | null
  adresse: string | null
  code_postal: string | null
  ville: string | null
  latitude: number | null
  longitude: number | null
  duree_heures: number
  nb_poseurs: number
  statut: StatutChantier
  notes: string | null
  created_at: string
}

export interface Affectation {
  intervention_id: string
  poseur_id: string
}

export interface Intervention {
  id: string
  chantier_id: string
  type: TypeIntervention
  debut: string
  fin: string
  nb_poseurs: number
  notes: string | null
  chantier?: Chantier
  affectations?: Affectation[]
}

export function nomPoseur(p: Pick<Poseur, 'nom' | 'prenom'>): string {
  return [p.prenom, p.nom].filter(Boolean).join(' ')
}

export function adresseComplete(c: Pick<Chantier, 'adresse' | 'code_postal' | 'ville'>): string {
  return [c.adresse, [c.code_postal, c.ville].filter(Boolean).join(' ')].filter(Boolean).join(', ')
}
