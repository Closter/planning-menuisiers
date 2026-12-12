-- Schéma complet du planning (déjà appliqué sur le projet Supabase « planning-menuiserie »).
-- À rejouer tel quel pour recréer la base ailleurs (autre projet ou Supabase auto-hébergé).

create type role_utilisateur as enum ('aucun', 'poseur', 'bureau');
create type statut_chantier as enum ('a_planifier', 'planifie', 'en_cours', 'termine', 'annule');
create type type_intervention as enum ('pose', 'sav');

create table parametres (
  id int primary key default 1 check (id = 1),
  heure_debut time not null default '08:00',
  pause_debut time not null default '12:00',
  pause_fin time not null default '13:00',
  heure_fin time not null default '17:00',
  jours_ouvres int[] not null default '{1,2,3,4,5}',
  updated_at timestamptz not null default now()
);
insert into parametres (id) values (1);

create table poseurs (
  id uuid primary key default gen_random_uuid(),
  nom text not null,
  prenom text,
  telephone text,
  email text unique,
  couleur text not null default '#3b82f6',
  actif boolean not null default true,
  user_id uuid unique references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table profils (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  nom text,
  role role_utilisateur not null default 'aucun',
  poseur_id uuid references poseurs(id) on delete set null,
  created_at timestamptz not null default now()
);

create table indisponibilites (
  id uuid primary key default gen_random_uuid(),
  poseur_id uuid not null references poseurs(id) on delete cascade,
  debut timestamptz not null,
  fin timestamptz not null,
  motif text not null default 'Congés',
  notes text,
  created_at timestamptz not null default now(),
  check (fin > debut)
);
create index on indisponibilites (poseur_id, debut, fin);

create table chantiers (
  id uuid primary key default gen_random_uuid(),
  reference text,
  client text not null,
  telephone_client text,
  adresse text,
  code_postal text,
  ville text,
  latitude double precision,
  longitude double precision,
  duree_heures numeric(6,2) not null check (duree_heures > 0),
  nb_poseurs int not null default 2 check (nb_poseurs between 1 and 10),
  statut statut_chantier not null default 'a_planifier',
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table interventions (
  id uuid primary key default gen_random_uuid(),
  chantier_id uuid not null references chantiers(id) on delete cascade,
  type type_intervention not null default 'pose',
  debut timestamptz not null,
  fin timestamptz not null,
  nb_poseurs int not null check (nb_poseurs between 1 and 10),
  notes text,
  created_at timestamptz not null default now(),
  check (fin > debut)
);
create index on interventions (debut, fin);
create index on interventions (chantier_id);

create table affectations (
  intervention_id uuid not null references interventions(id) on delete cascade,
  poseur_id uuid not null references poseurs(id) on delete cascade,
  primary key (intervention_id, poseur_id)
);
create index on affectations (poseur_id);

-- Fonctions d'aide pour les droits
create or replace function public.est_bureau() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profils where id = auth.uid() and role = 'bureau');
$$;

create or replace function public.mon_poseur_id() returns uuid
language sql stable security definer set search_path = public as $$
  select poseur_id from profils where id = auth.uid() and role = 'poseur';
$$;

-- Profil créé à l'inscription : 1er compte = bureau, e-mail connu = poseur, sinon aucun accès
create or replace function public.creer_profil() returns trigger
language plpgsql security definer set search_path = public as $$
declare p_id uuid; r role_utilisateur;
begin
  select id into p_id from poseurs where lower(email) = lower(new.email);
  if not exists (select 1 from profils where role = 'bureau') then
    r := 'bureau';
  elsif p_id is not null then
    r := 'poseur';
  else
    r := 'aucun';
  end if;
  insert into profils (id, email, role, poseur_id)
  values (new.id, new.email, r, case when r = 'poseur' then p_id end);
  if r = 'poseur' then
    update poseurs set user_id = new.id where id = p_id;
  end if;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
for each row execute function public.creer_profil();

-- Lien si l'e-mail d'un poseur est saisi après la création de son compte
create or replace function public.lier_poseur_compte() returns trigger
language plpgsql security definer set search_path = public as $$
declare u_id uuid;
begin
  if new.email is not null then
    select id into u_id from auth.users where lower(email) = lower(new.email);
    if u_id is not null then
      new.user_id := u_id;
      update profils set role = 'poseur', poseur_id = new.id where id = u_id and role <> 'bureau';
    end if;
  end if;
  return new;
end $$;
create trigger poseur_lien_compte before insert or update of email on poseurs
for each row execute function public.lier_poseur_compte();

-- Statut du chantier suivant la planification
create or replace function public.maj_statut_chantier() returns trigger
language plpgsql security definer set search_path = public as $$
declare c_id uuid;
begin
  c_id := coalesce(new.chantier_id, old.chantier_id);
  update chantiers set statut = case
      when exists (select 1 from interventions where chantier_id = c_id and type = 'pose') then
        case when statut = 'a_planifier' then 'planifie'::statut_chantier else statut end
      else case when statut = 'planifie' then 'a_planifier'::statut_chantier else statut end
    end,
    updated_at = now()
  where id = c_id;
  return null;
end $$;
create trigger interventions_statut after insert or delete on interventions
for each row execute function public.maj_statut_chantier();

revoke execute on function public.creer_profil() from public, anon, authenticated;
revoke execute on function public.lier_poseur_compte() from public, anon, authenticated;
revoke execute on function public.maj_statut_chantier() from public, anon, authenticated;
revoke execute on function public.est_bureau() from public, anon;
revoke execute on function public.mon_poseur_id() from public, anon;
grant execute on function public.est_bureau() to authenticated;
grant execute on function public.mon_poseur_id() to authenticated;

-- Droits (RLS)
alter table parametres enable row level security;
alter table poseurs enable row level security;
alter table profils enable row level security;
alter table indisponibilites enable row level security;
alter table chantiers enable row level security;
alter table interventions enable row level security;
alter table affectations enable row level security;

create policy bureau_all on parametres for all using (est_bureau()) with check (est_bureau());
create policy bureau_all on poseurs for all using (est_bureau()) with check (est_bureau());
create policy bureau_all on profils for all using (est_bureau()) with check (est_bureau());
create policy bureau_all on indisponibilites for all using (est_bureau()) with check (est_bureau());
create policy bureau_all on chantiers for all using (est_bureau()) with check (est_bureau());
create policy bureau_all on interventions for all using (est_bureau()) with check (est_bureau());
create policy bureau_all on affectations for all using (est_bureau()) with check (est_bureau());

create policy moi_profil on profils for select using (id = auth.uid());

create policy poseur_parametres on parametres for select using (mon_poseur_id() is not null);
create policy poseur_moi on poseurs for select using (id = mon_poseur_id());
create policy poseur_indispo on indisponibilites for select using (poseur_id = mon_poseur_id());
create policy poseur_affectations on affectations for select using (poseur_id = mon_poseur_id());
create policy poseur_interventions on interventions for select using (
  exists (select 1 from affectations a where a.intervention_id = interventions.id and a.poseur_id = mon_poseur_id())
);
create policy poseur_chantiers on chantiers for select using (
  exists (select 1 from interventions i join affectations a on a.intervention_id = i.id
          where i.chantier_id = chantiers.id and a.poseur_id = mon_poseur_id())
);

alter publication supabase_realtime add table chantiers, interventions, affectations, indisponibilites, poseurs;
