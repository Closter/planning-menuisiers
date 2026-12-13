import { BrowserRouter, Navigate, NavLink, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from './auth'
import { supabase } from './lib/supabase'
import Chantiers from './pages/Chantiers'
import Login from './pages/Login'
import MesInterventions from './pages/MesInterventions'
import Parametres from './pages/Parametres'
import Planning from './pages/Planning'
import Poseurs from './pages/Poseurs'

function Coquille() {
  const { session, profil, chargement } = useAuth()

  if (chargement) return <div className="centre">Chargement…</div>
  if (!session) return <Login />

  if (!profil || profil.role === 'aucun') {
    return (
      <div className="centre carte" style={{ maxWidth: 420 }}>
        <h2>Compte en attente</h2>
        <p>
          Votre compte ({session.user.email}) n'est pas encore rattaché. Demandez au bureau de vous ajouter comme
          poseur avec cette adresse e-mail, ou de vous donner l'accès bureau.
        </p>
        <button onClick={() => supabase.auth.signOut()}>Se déconnecter</button>
      </div>
    )
  }

  const bureau = profil.role === 'bureau'

  return (
    <div className="appli">
      <header className="barre">
        <span className="logo">🪚 Planning</span>
        <nav>
          {bureau && (
            <>
              <NavLink to="/planning">Planning</NavLink>
              <NavLink to="/chantiers">Chantiers</NavLink>
              <NavLink to="/poseurs">Poseurs</NavLink>
              <NavLink to="/parametres">Paramètres</NavLink>
            </>
          )}
          {profil.poseur_id && <NavLink to="/mes-interventions">Mes interventions</NavLink>}
        </nav>
        <button className="lien" onClick={() => supabase.auth.signOut()} title={session.user.email ?? ''}>
          Déconnexion
        </button>
      </header>
      <main>
        <Routes>
          {bureau && <Route path="/planning" element={<Planning />} />}
          {bureau && <Route path="/chantiers" element={<Chantiers />} />}
          {bureau && <Route path="/poseurs" element={<Poseurs />} />}
          {bureau && <Route path="/parametres" element={<Parametres />} />}
          <Route path="/mes-interventions" element={<MesInterventions />} />
          <Route path="*" element={<Navigate to={bureau ? '/planning' : '/mes-interventions'} replace />} />
        </Routes>
      </main>
    </div>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter basename={import.meta.env.BASE_URL}>
        <Coquille />
      </BrowserRouter>
    </AuthProvider>
  )
}
