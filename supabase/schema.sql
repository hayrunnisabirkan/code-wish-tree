-- =====================================================================
-- Kod Ağacı - Supabase (PostgreSQL) şeması
--
-- Supabase panelinde: SQL Editor -> New query -> bu dosyanın tamamını
-- yapıştır -> Run. Tekrar çalıştırmak güvenlidir (idempotent).
--
-- Güvenlik fikri: Web sayfasındaki anahtar (publishable/anon key) herkese
-- açıktır. Bu yüzden "kim ne yapabilir" kuralını tarayıcıda değil, burada,
-- veritabanında koyuyoruz:
--   * Herkes dilek OKUYABİLİR (moderasyonla gizlenenler ve "gizli dilek"ler hariç).
--   * "Gizli dilek"in metni wishes tablosuna HİÇ yazılmaz: zaman kapsülü
--     seçildiyse kilitli letters tablosunda gönderilene kadar durur,
--     seçilmediyse hiçbir yere kaydedilmez.
--   * Herkes dilek ASABİLİR, ama sadece hang_wish() fonksiyonu üzerinden.
--   * E-posta adresleri ayrı bir tabloda durur ve KİMSE okuyamaz;
--     sadece e-posta gönderen GitHub Actions işi (secret key ile) erişir.
--   * Kimse dilek değiştiremez veya silemez (sadece sen, panelden).
-- =====================================================================

-- 1) Dilekler tablosu (herkese açık) ---------------------------------
create table if not exists public.wishes (
    id          bigint generated always as identity primary key,
    text        text        not null,
    name        text,
    hidden      boolean     not null default false,  -- moderasyon: true yaparsan ağaçtan kalkar
    created_at  timestamptz not null default now(),

    constraint wishes_text_length check (char_length(text) between 2 and 80),
    constraint wishes_name_length check (name is null or char_length(name) between 1 and 20)
);

-- Post-it rengi (sonradan eklendi; eski kurulumlarda da çalışsın diye "if not exists")
alter table public.wishes add column if not exists color text;
do $$
begin
    if not exists (select 1 from pg_constraint where conname = 'wishes_color_valid') then
        alter table public.wishes add constraint wishes_color_valid
            check (color is null or color in ('yellow', 'pink', 'blue', 'green', 'purple', 'orange'));
    end if;
end $$;

-- Gizli dilek (sonradan eklendi): metni ve takma adı bu tabloda tutulmaz.
-- Satır sadece sayaçlar ve sel koruması için vardır; RLS onu kimseye göstermez.
alter table public.wishes add column if not exists private boolean not null default false;
alter table public.wishes alter column text drop not null;
alter table public.wishes drop constraint if exists wishes_text_length;
do $$
begin
    if not exists (select 1 from pg_constraint where conname = 'wishes_text_valid') then
        alter table public.wishes add constraint wishes_text_valid check (
            (private and text is null and name is null)
            or (not private and text is not null and char_length(text) between 2 and 80)
        );
    end if;
end $$;

-- Herkese açık listeyi hızlandıran indeks: sadece görünen dilekler
drop index if exists public.wishes_visible_id_idx;
create index wishes_visible_id_idx on public.wishes (id) where not hidden and not private;

-- Tekrar ve sel kontrolleri "son X dakika" diye sorar; bu indeks olmadan her yeni
-- dilekte bütün tablo taranırdı (tablo büyüdükçe her ekleme yavaşlardı).
create index if not exists wishes_created_at_idx on public.wishes (created_at);

-- 2) Zaman kapsülü: geleceğe gönderilecek e-postalar (GİZLİ) ------------
create table if not exists public.letters (
    id          bigint generated always as identity primary key,
    wish_id     bigint      not null references public.wishes (id) on delete cascade,
    email       text,                 -- gönderimden sonra silinir (null olur)
    deliver_on  date        not null, -- Türkiye saatine göre teslim günü
    status      text        not null default 'pending'
                check (status in ('pending', 'sent', 'failed', 'cancelled')),
    attempts    int         not null default 0,
    last_error  text,
    created_at  timestamptz not null default now(),
    sent_at     timestamptz,

    -- Bekleyen bir mektubun mutlaka adresi olmalı
    constraint letters_pending_has_email check (status <> 'pending' or email is not null)
);

-- Gizli dileğin metni ve takma adı (sadece gizli + zaman kapsülü seçilince dolu).
-- Gönderimden sonra adresle birlikte silinir.
alter table public.letters add column if not exists private_text text;
alter table public.letters add column if not exists private_name text;
do $$
begin
    if not exists (select 1 from pg_constraint where conname = 'letters_private_valid') then
        alter table public.letters add constraint letters_private_valid check (
            (private_text is null or char_length(private_text) between 2 and 80)
            and (private_name is null or char_length(private_name) between 1 and 20)
        );
    end if;
end $$;

create index if not exists letters_due_idx   on public.letters (deliver_on, id) where status = 'pending';
create index if not exists letters_email_idx on public.letters (email)          where status = 'pending';

-- Acil durum anahtarı: saldırı/spam anında dilek asmayı geçici olarak kapatmak için
--   update app_settings set accepting_wishes = false;   -- kapat
--   update app_settings set accepting_wishes = true;    -- aç
create table if not exists public.app_settings (
    id               boolean primary key default true check (id),  -- tek satırlık tablo
    accepting_wishes boolean not null default true
);
insert into public.app_settings default values on conflict (id) do nothing;

-- 3) Engellenen kelimeler (sadece veritabanı okuyabilir) ---------------
--    match = 'contains' -> metnin içinde geçerse engelle (uzun, belirgin kelimeler)
--    match = 'word'     -> sadece tam kelime olarak geçerse engelle (kısa kelimeler)
create table if not exists public.blocked_words (
    word  text primary key,
    match text not null default 'contains' check (match in ('contains', 'word'))
);

insert into public.blocked_words (word, match) values
    ('orospu', 'contains'), ('siktir', 'contains'), ('sikerim', 'contains'),
    ('sikeyim', 'contains'), ('yarrak', 'contains'),
    ('amcik', 'contains'), ('pezevenk', 'contains'), ('kahpe', 'contains'),
    ('yavsak', 'contains'), ('serefsiz', 'contains'), ('gavat', 'contains'),
    ('ibne', 'contains'), ('fuck', 'contains'), ('bitch', 'contains'),
    ('amk', 'word'), ('aq', 'word'), ('mk', 'word'), ('oc', 'word'),
    ('pic', 'word'), ('sikis', 'word'), ('shit', 'word')
    -- Not: 'sik' ve 'sikis' "contains" olamaz; "sık sık", "sıkışmak" gibi
    -- masum kelimeler "i"ye sadeleşince yakalanırdı.
on conflict (word) do update set match = excluded.match;
-- Eski sürümden kalan, masum kelimeleri yakalayan kayıt ("sık sık"):
delete from public.blocked_words where word = 'sik';

-- 4) Kelime filtresi ve ekleme öncesi kontrol --------------------------
-- Metin yasaklı bir kelime içeriyor mu? Hem trigger hem hang_wish() kullanır.
create or replace function public.is_blocked(p_text text)
returns boolean
language plpgsql
stable
security definer          -- blocked_words tablosunu okuyabilmesi için
set search_path = public
as $$
declare
    normalized text;
begin
    if p_text is null then
        return false;
    end if;
    -- Türkçe karakterleri ve "leet" yazımı sadeleştir: "S1kt!r" gibi hileler için
    normalized := lower(translate(p_text, 'İIıŞşĞğÜüÖöÇç013457@$!|', 'iiissgguuooccoieastasii'));
    normalized := btrim(regexp_replace(normalized, '[^a-z]+', ' ', 'g'));  -- harf dışını boşluk yap
    -- "s i k t i r" hilesi: yalnızca TEK HARFLİK parçaları birleştir. Bütün
    -- boşlukları silmek kelimeler arasında sahte eşleşme üretiyordu.
    normalized := regexp_replace(normalized, '\m([a-z])\M (?=[a-z]\M)', '\1', 'g');

    return exists (
        select 1 from public.blocked_words b
        where (b.match = 'contains' and normalized like '%' || b.word || '%')
           or (b.match = 'word' and (' ' || normalized || ' ') like '% ' || b.word || ' %')
    );
end;
$$;

create or replace function public.check_wish()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    if new.private then
        -- Gizli dileğin metni bu tabloya asla yazılmaz
        new.text := null;
        new.name := null;
    else
        -- Fazla boşlukları temizle
        new.text := btrim(regexp_replace(new.text, '\s+', ' ', 'g'));
        new.name := nullif(btrim(regexp_replace(coalesce(new.name, ''), '\s+', ' ', 'g')), '');

        if public.is_blocked(new.text || ' ' || coalesce(new.name, '')) then
            raise exception 'blocked_content' using errcode = 'P0001';
        end if;

        -- Aynı dilek 10 dakika içinde tekrar asılamaz
        if exists (
            select 1 from public.wishes w
            where lower(w.text) = lower(new.text)
              and w.created_at > now() - interval '10 minutes'
        ) then
            raise exception 'duplicate_wish' using errcode = 'P0001';
        end if;
    end if;

    -- Sigorta (circuit breaker): son 10 saniyede 300'den fazla dilek gelirse yavaşla.
    -- Gerçek kullanıcılar için çok yüksek bir sınır (saniyede 30 dilek); amacı bir
    -- script'in veritabanını sınırsız doldurmasını engellemek. Site "busy" hatası
    -- alınca birkaç saniye bekleyip kendiliğinden tekrar dener. Gizli dilekler de sayılır.
    if (select count(*) from public.wishes
        where created_at > now() - interval '10 seconds') >= 300 then
        raise exception 'too_busy' using errcode = 'P0001';
    end if;

    return new;
end;
$$;

drop trigger if exists wishes_check on public.wishes;
create trigger wishes_check
    before insert on public.wishes
    for each row execute function public.check_wish();

-- 5) Dilek asma: sitenin kullandığı TEK yazma kapısı -----------------
--    Dileği ve (istenirse) zaman kapsülü mektubunu tek işlemde (transaction)
--    kaydeder: biri hata verirse ikisi de kaydedilmez.
-- Eski sürüm (6 parametreli) kalırsa API iki fonksiyon arasında kararsız kalır
drop function if exists public.hang_wish(text, text, text, text, date, boolean);

create or replace function public.hang_wish(
    p_text       text,
    p_name       text    default null,
    p_color      text    default null,
    p_email      text    default null,
    p_deliver_on date    default null,
    p_consent    boolean default false,
    p_private    boolean default false
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
    w         public.wishes;
    v_email   text    := nullif(lower(btrim(coalesce(p_email, ''))), '');
    v_today   date    := (now() at time zone 'Europe/Istanbul')::date;
    v_private boolean := coalesce(p_private, false);
    v_text    text    := btrim(regexp_replace(coalesce(p_text, ''), '\s+', ' ', 'g'));
    v_name    text    := nullif(btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')), '');
begin
    if not coalesce((select accepting_wishes from public.app_settings), true) then
        raise exception 'paused' using errcode = 'P0001';
    end if;

    if v_email is not null then
        if char_length(v_email) > 254 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]{2,}$' then
            raise exception 'bad_email' using errcode = 'P0001';
        end if;
        if not coalesce(p_consent, false) then
            raise exception 'consent_required' using errcode = 'P0001';
        end if;
        if p_deliver_on is null or p_deliver_on <= v_today or p_deliver_on > date '2027-12-31' then
            raise exception 'bad_date' using errcode = 'P0001';
        end if;
        -- Bir adrese en fazla 3 bekleyen mektup (başkasının adresini spam'lemeyi zorlaştırır)
        if (select count(*) from public.letters
            where email = v_email and status = 'pending') >= 3 then
            raise exception 'too_many_letters' using errcode = 'P0001';
        end if;
    end if;

    if v_private then
        -- Gizli dilek de aynı uzunluk kurallarına uyar
        if char_length(v_text) not between 2 and 80 or char_length(coalesce(v_name, 'x')) > 20 then
            raise exception 'bad_text' using errcode = 'P0001';
        end if;
        -- E-postayla gönderilecek her metin filtreden geçer (başkasının adresine
        -- kötü söz göndermek için kullanılmasın diye)
        if v_email is not null and public.is_blocked(v_text || ' ' || coalesce(v_name, '')) then
            raise exception 'blocked_content' using errcode = 'P0001';
        end if;
    end if;

    insert into public.wishes (text, name, color, private)
    values (
        case when v_private then null else p_text end,
        case when v_private then null else p_name end,
        p_color,
        v_private
    )
    returning * into w;

    if v_email is not null then
        insert into public.letters (wish_id, email, deliver_on, private_text, private_name)
        values (
            w.id, v_email, p_deliver_on,
            case when v_private then v_text end,
            case when v_private then v_name end
        );
    end if;
    -- Gizli + zaman kapsülü yok: metin hiçbir yere kaydedilmedi.

    -- Dikkat: e-posta adresini ASLA geri döndürmüyoruz
    return json_build_object(
        'id', w.id, 'text', w.text, 'name', w.name, 'color', w.color,
        'created_at', w.created_at, 'letter', v_email is not null, 'private', w.private
    );
end;
$$;

-- Herkese açık sayaç: "📬 X dilek geleceğe yolda" (adres değil, sadece sayı)
create or replace function public.letters_pending_count()
returns bigint
language sql
stable
security definer
set search_path = public
as $$
    select count(*) from public.letters where status = 'pending';
$$;

-- 6) E-posta gönderici için fonksiyonlar (sadece service_role) ---------
--    GitHub Actions her sabah bunları "secret key" ile çağırır.
create or replace function public.due_letters(p_limit int default 100)
returns table (
    letter_id  bigint,
    email      text,
    deliver_on date,
    wish_text  text,
    wish_name  text,
    wish_color text,
    wished_at  timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
begin
    -- Moderasyonla gizlenen dileklerin mektupları asla gönderilmez; adres silinir
    update public.letters l
       set status = 'cancelled', email = null, private_text = null, private_name = null
      from public.wishes w
     where w.id = l.wish_id and l.status = 'pending' and w.hidden;

    return query
        select l.id, l.email, l.deliver_on,
               coalesce(l.private_text, w.text), coalesce(l.private_name, w.name),
               w.color, w.created_at
          from public.letters l
          join public.wishes w on w.id = l.wish_id
         where l.status = 'pending'
           and l.deliver_on <= (now() at time zone 'Europe/Istanbul')::date
         order by l.deliver_on, l.id
         limit greatest(1, least(p_limit, 500));
end;
$$;

create or replace function public.mark_letter(p_id bigint, p_ok boolean, p_error text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
    if p_ok then
        -- Veri minimizasyonu: gönderildi, adrese artık ihtiyacımız yok
        update public.letters
           set status = 'sent', sent_at = now(), email = null,
               private_text = null, private_name = null,
               attempts = attempts + 1, last_error = null
         where id = p_id and status = 'pending';
    else
        -- 5 başarısız denemeden sonra vazgeç ve adresi sil
        update public.letters
           set attempts   = attempts + 1,
               last_error = left(p_error, 500),
               status     = case when attempts + 1 >= 5 then 'failed' else 'pending' end,
               email      = case when attempts + 1 >= 5 then null else email end,
               private_text = case when attempts + 1 >= 5 then null else private_text end,
               private_name = case when attempts + 1 >= 5 then null else private_name end
         where id = p_id and status = 'pending';
    end if;
end;
$$;

-- 7) Satır düzeyinde güvenlik (Row Level Security, RLS) ----------------
alter table public.wishes        enable row level security;
alter table public.letters       enable row level security;  -- politika yok = kimse okuyamaz/yazamaz
alter table public.blocked_words enable row level security;
alter table public.app_settings  enable row level security;

drop policy if exists "Herkes gorunur dilekleri okuyabilir" on public.wishes;
create policy "Herkes gorunur dilekleri okuyabilir"
    on public.wishes for select
    to anon, authenticated
    using (not hidden and not private);

-- Eski sürümdeki doğrudan ekleme politikası artık yok: yazma sadece hang_wish() ile
drop policy if exists "Herkes dilek ekleyebilir" on public.wishes;

-- 8) Yetkiler (en az yetki ilkesi / least privilege) --------------------
-- Supabase yeni tablolara ve fonksiyonlara varsayılan olarak geniş yetki verir;
-- önce hepsini alıp sonra sadece gerekenleri geri veriyoruz.
revoke all on public.wishes        from anon, authenticated;
revoke all on public.letters       from anon, authenticated;
revoke all on public.blocked_words from anon, authenticated;
revoke all on public.app_settings  from anon, authenticated;
grant select on public.wishes to anon, authenticated;

revoke all on function public.hang_wish(text, text, text, text, date, boolean, boolean) from public, anon, authenticated;
revoke all on function public.is_blocked(text)                                from public, anon, authenticated;
revoke all on function public.letters_pending_count()                         from public, anon, authenticated;
revoke all on function public.due_letters(int)                                from public, anon, authenticated;
revoke all on function public.mark_letter(bigint, boolean, text)              from public, anon, authenticated;
revoke all on function public.check_wish()                                    from public, anon, authenticated;

grant execute on function public.hang_wish(text, text, text, text, date, boolean, boolean) to anon, authenticated;
grant execute on function public.letters_pending_count()                         to anon, authenticated;
grant execute on function public.due_letters(int)                                to service_role;
grant execute on function public.mark_letter(bigint, boolean, text)              to service_role;

-- =====================================================================
-- Moderasyon (panelden, SQL Editor'da):
--   select id, text, name, created_at from wishes where not private order by id desc limit 50;
--   update wishes set hidden = true where id = 123;   -- dileği ağaçtan kaldır
--                                                      -- (bekleyen mektubu da iptal olur)
--   insert into blocked_words (word, match) values ('kelime', 'contains');
--
-- Spam saldırısı olursa:
--   update app_settings set accepting_wishes = false;            -- 1) dilek asmayı durdur
--   update wishes set hidden = true                              -- 2) son 15 dakikayı gizle
--    where created_at > now() - interval '15 minutes';
--   update app_settings set accepting_wishes = true;             -- 3) temizledikten sonra aç
--
-- Zaman kapsülü durumu:
--   select status, count(*) from letters group by status;
--   select deliver_on, count(*) from letters where status = 'pending'
--    group by deliver_on order by deliver_on;
-- =====================================================================
