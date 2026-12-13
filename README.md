# Planning poseurs — PME menuiserie

Application web (PWA) de planning des interventions de pose.

- **Bureau (PC)** : chantiers, poseurs et absences, planning hebdomadaire par glisser-déposer, charge en poseurs libres heure par heure, détection des conflits.
- **Poseurs (téléphone)** : « Mes interventions » sur 4 semaines, avec itinéraire Maps/Waze et appel du client. Installable sur l'écran d'accueil.

Technique : React + TypeScript (Vite), Supabase (PostgreSQL, comptes, droits par rôle, temps réel).

## Fonctionnement

- Un chantier a une **durée en heures** (temps sur place de l'équipe) et un **nombre de poseurs**.
- Une intervention est **continue** : sa fin est calculée sur les heures ouvrées (horaires et jours dans *Paramètres*, pause exclue).
- Les poseurs peuvent être nommés plus tard : une intervention incomplète reste sur la ligne « À affecter ».
- Ligne « Poseurs libres » : disponibles (actifs, non absents) moins demandés. Rouge si négatif.

## Test rapide sur GitHub Pages

Le workflow `.github/workflows/pages.yml` construit et publie l'appli à chaque push sur `main`.
Adresse : `https://closter.github.io/planning-menuisiers/`

1. Dépôt GitHub → *Settings → Pages* → *Source* : **GitHub Actions**.
2. Onglet *Actions* → « Déploiement GitHub Pages » → *Run workflow* (ou attendre le prochain push).
3. Supabase → *Authentication → URL Configuration* : *Site URL* = `https://closter.github.io/planning-menuisiers/`, *Redirect URLs* += `https://closter.github.io/planning-menuisiers/**`.

## Mise en ligne sur Vercel (≈ 15 min)

La base Supabase est **déjà créée et configurée** (projet `planning-menuiserie`, région Paris).

1. **GitHub** : crée un dépôt privé (ex. `planning-menuiserie`) et pousse ce dossier :
   ```bash
   git init && git add . && git commit -m "Version initiale"
   git branch -M main
   git remote add origin https://github.com/<toi>/planning-menuiserie.git
   git push -u origin main
   ```
2. **Vercel** (gratuit) : *Add New → Project*, importe le dépôt. Framework : Vite (détecté).
   Dans *Environment Variables*, ajoute les deux valeurs de `.env.example` :
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`

   Déploie. Tu obtiens une adresse du type `https://planning-menuiserie.vercel.app`.
3. **Supabase → Authentication → URL Configuration** :
   - *Site URL* : l'adresse Vercel
   - *Redirect URLs* : l'adresse Vercel suivie de `/**`

   Sans ça, les liens de validation d'e-mail renvoient vers `localhost`.
4. **Premier compte** : ouvre l'appli, *Créer un compte*. **Le tout premier compte créé obtient l'accès Bureau.**
5. **Poseurs** : crée leurs fiches avec leur e-mail, puis chacun crée son compte avec **ce même e-mail** depuis son téléphone : l'accès poseur est donné automatiquement. Pour installer : Chrome → menu → *Ajouter à l'écran d'accueil* ; iPhone, Safari → Partager → *Sur l'écran d'accueil*.
6. Les autres personnes du bureau créent leur compte, puis tu leur donnes le rôle *Bureau* dans *Paramètres*.

> La clé `VITE_SUPABASE_ANON_KEY` est une clé publique, faite pour être dans le navigateur. La sécurité repose sur les droits en base (RLS) : un poseur ne peut lire que ses propres interventions, en lecture seule, et un compte inconnu ne voit rien.

### E-mails

Supabase envoie les e-mails de validation avec son serveur de test, limité à quelques envois par heure. Ça suffit pour une dizaine de comptes. Pour un usage durable, branche un SMTP (Brevo, OVH…) dans *Authentication → Emails → SMTP*.

## Développement local

```bash
npm install
cp .env.example .env   # déjà rempli
npm run dev            # http://localhost:5173
npm test               # tests du calcul des créneaux
```

## Passer en auto-hébergé (plus tard)

- Base : Supabase en Docker (`supabase/docker` du dépôt officiel), puis `supabase/schema.sql` et un export/import des données (`pg_dump`).
- Front : `npm run build`, puis servir le dossier `dist/` (nginx, Caddy…) en renvoyant toutes les routes vers `index.html`.
- Changer les deux variables d'environnement.

## Structure

```
src/lib/temps.ts                     calcul des heures ouvrées et des créneaux (testé)
src/pages/Planning.tsx               planning hebdomadaire bureau
src/components/InterventionDialog.tsx création / modification / affectation
src/pages/Chantiers.tsx              chantiers (adresse via l'API Adresse)
src/pages/Poseurs.tsx                poseurs et absences
src/pages/Parametres.tsx             horaires et comptes
src/pages/MesInterventions.tsx       vue mobile poseur
supabase/schema.sql                  schéma complet de la base
```

## Prochaines étapes possibles

- SAV : le type « SAV » existe déjà sur les interventions ; reste à créer les fiches SAV (demande, urgence, lien au chantier d'origine).
- Carte des chantiers de la semaine, temps de trajet.
- Pointage début/fin par les poseurs, photos de fin de chantier.
