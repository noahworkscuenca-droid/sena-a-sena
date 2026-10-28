-- Esquema para la parte social. Pegalo en Supabase > SQL Editor y ejecutalo.
-- Antes, activá: Authentication > Sign In / Providers > "Allow anonymous sign-ins".

create table if not exists profiles (
  id uuid primary key references auth.users on delete cascade,
  name text not null check (char_length(name) between 1 and 30),
  friend_code text unique not null,
  xp int not null default 0,
  streak int not null default 0,
  last_active_day date,
  created_at timestamptz not null default now()
);

create table if not exists friendships (
  user_id uuid not null references profiles(id) on delete cascade,
  friend_id uuid not null references profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, friend_id)
);

create table if not exists greetings (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references profiles(id) on delete cascade,
  recipient_id uuid not null references profiles(id) on delete cascade,
  phrase_id text not null,
  sequence jsonb not null,
  seen boolean not null default false,
  reaction text check (reaction in ('entendido', 'no-entendido')),
  created_at timestamptz not null default now()
);
create index if not exists greetings_recipient_idx on greetings (recipient_id, created_at desc);
create index if not exists greetings_sender_idx on greetings (sender_id, created_at desc);

create table if not exists practice_log (
  id bigserial primary key,
  user_id uuid not null references profiles(id) on delete cascade,
  item_id text not null, -- seña, '_leccion', '_repaso:<unidad>' o '_saludo'
  passed boolean not null default false,
  is_challenge boolean not null default false,
  xp int not null default 0,
  day date not null,
  created_at timestamptz not null default now()
);
create index if not exists practice_log_user_day_idx on practice_log (user_id, day);

-- ---------------------------------------------------------------- seguridad (RLS)
alter table profiles enable row level security;
alter table friendships enable row level security;
alter table greetings enable row level security;
alter table practice_log enable row level security;

-- Perfiles: cualquiera con sesión ve nombres y puntos; cada quien crea y edita el suyo.
create policy "perfiles visibles" on profiles for select to authenticated using (true);
create policy "crear mi perfil" on profiles for insert to authenticated with check (id = auth.uid());
create policy "editar mi perfil" on profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
revoke update on profiles from authenticated;
grant update (name, xp, streak, last_active_day) on profiles to authenticated;

-- Amistades: cada quien ve las suyas; se crean solo con la función add_friend.
create policy "mis amistades" on friendships for select to authenticated using (user_id = auth.uid());

create or replace function add_friend(code text) returns text
language plpgsql security definer set search_path = public as $$
declare
  fid uuid;
  fname text;
begin
  select id, name into fid, fname from profiles where friend_code = upper(trim(code));
  if fid is null then raise exception 'No encontré a nadie con ese código.'; end if;
  if fid = auth.uid() then raise exception 'Ese es tu propio código.'; end if;
  insert into friendships (user_id, friend_id) values (auth.uid(), fid), (fid, auth.uid())
  on conflict do nothing;
  return fname;
end $$;
revoke all on function add_friend(text) from public;
grant execute on function add_friend(text) to authenticated;

-- Saludos: solo entre amigos; quien recibe puede marcarlos como vistos y reaccionar.
create policy "ver mis saludos" on greetings for select to authenticated
  using (sender_id = auth.uid() or recipient_id = auth.uid());
create policy "mandar a amigos" on greetings for insert to authenticated
  with check (
    sender_id = auth.uid()
    and exists (select 1 from friendships f where f.user_id = auth.uid() and f.friend_id = recipient_id)
  );
create policy "responder saludo" on greetings for update to authenticated using (recipient_id = auth.uid());
revoke update on greetings from authenticated;
grant update (seen, reaction) on greetings to authenticated;

-- Registro de práctica: cada quien el suyo.
create policy "mi práctica" on practice_log for select to authenticated using (user_id = auth.uid());
create policy "registrar práctica" on practice_log for insert to authenticated with check (user_id = auth.uid());
