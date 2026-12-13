import { useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'

export default function Login() {
  const [mode, setMode] = useState<'connexion' | 'inscription' | 'oubli'>('connexion')
  const [email, setEmail] = useState('')
  const [mdp, setMdp] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [envoi, setEnvoi] = useState(false)

  async function valider(e: FormEvent) {
    e.preventDefault()
    setErreur(null)
    setMessage(null)
    setEnvoi(true)
    try {
      if (mode === 'connexion') {
        const { error } = await supabase.auth.signInWithPassword({ email, password: mdp })
        if (error) throw error
      } else if (mode === 'inscription') {
        const { data, error } = await supabase.auth.signUp({
          email,
          password: mdp,
          options: { emailRedirectTo: window.location.origin + import.meta.env.BASE_URL },
        })
        if (error) throw error
        if (!data.session) setMessage('Compte créé. Validez le lien reçu par e-mail, puis connectez-vous.')
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: window.location.origin + import.meta.env.BASE_URL,
        })
        if (error) throw error
        setMessage('E-mail de réinitialisation envoyé.')
      }
    } catch (err) {
      setErreur(err instanceof Error ? traduire(err.message) : String(err))
    } finally {
      setEnvoi(false)
    }
  }

  return (
    <div className="centre">
      <form className="carte login" onSubmit={valider}>
        <h1>🪚 Planning poseurs</h1>
        <label>
          E-mail
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
        </label>
        {mode !== 'oubli' && (
          <label>
            Mot de passe
            <input
              type="password"
              required
              minLength={8}
              value={mdp}
              onChange={(e) => setMdp(e.target.value)}
              autoComplete={mode === 'connexion' ? 'current-password' : 'new-password'}
            />
          </label>
        )}
        {erreur && <p className="erreur">{erreur}</p>}
        {message && <p className="info">{message}</p>}
        <button className="primaire" disabled={envoi}>
          {mode === 'connexion' ? 'Se connecter' : mode === 'inscription' ? 'Créer mon compte' : 'Envoyer le lien'}
        </button>
        <div className="liens">
          {mode !== 'connexion' && (
            <button type="button" className="lien" onClick={() => setMode('connexion')}>
              J'ai déjà un compte
            </button>
          )}
          {mode !== 'inscription' && (
            <button type="button" className="lien" onClick={() => setMode('inscription')}>
              Créer un compte
            </button>
          )}
          {mode === 'connexion' && (
            <button type="button" className="lien" onClick={() => setMode('oubli')}>
              Mot de passe oublié
            </button>
          )}
        </div>
      </form>
    </div>
  )
}

function traduire(m: string): string {
  if (m.includes('Invalid login')) return 'E-mail ou mot de passe incorrect.'
  if (m.includes('Email not confirmed')) return "Adresse e-mail pas encore validée (voir l'e-mail reçu)."
  if (m.includes('already registered')) return 'Un compte existe déjà avec cet e-mail.'
  return m
}
