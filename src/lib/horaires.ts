import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { HORAIRES_DEFAUT, type Horaires } from './temps'

export function useHoraires(): [Horaires, (h: Horaires) => void] {
  const [h, setH] = useState<Horaires>(HORAIRES_DEFAUT)
  useEffect(() => {
    supabase
      .from('parametres')
      .select('heure_debut, pause_debut, pause_fin, heure_fin, jours_ouvres')
      .eq('id', 1)
      .maybeSingle()
      .then(({ data }) => data && setH(data as Horaires))
  }, [])
  return [h, setH]
}
