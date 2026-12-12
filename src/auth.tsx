import type { Session } from '@supabase/supabase-js'
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { supabase } from './lib/supabase'
import type { Profil } from './lib/types'

interface AuthCtx {
  session: Session | null
  profil: Profil | null
  chargement: boolean
  recharger: () => Promise<void>
}

const Ctx = createContext<AuthCtx>({ session: null, profil: null, chargement: true, recharger: async () => {} })

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profil, setProfil] = useState<Profil | null>(null)
  const [chargement, setChargement] = useState(true)

  async function chargerProfil(s: Session | null) {
    if (!s) {
      setProfil(null)
      setChargement(false)
      return
    }
    const { data } = await supabase.from('profils').select('*').eq('id', s.user.id).maybeSingle()
    setProfil(data as Profil | null)
    setChargement(false)
  }

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      chargerProfil(data.session)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => {
      setSession(s)
      // différé pour éviter un blocage du client pendant le callback
      setTimeout(() => chargerProfil(s), 0)
    })
    return () => sub.subscription.unsubscribe()
  }, [])

  return (
    <Ctx.Provider value={{ session, profil, chargement, recharger: () => chargerProfil(session) }}>
      {children}
    </Ctx.Provider>
  )
}

export const useAuth = () => useContext(Ctx)
