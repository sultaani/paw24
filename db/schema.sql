-- Pleasant Art World events platform — schema (idempotent)
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS events (
  id serial PRIMARY KEY,
  name text NOT NULL,
  edition text NOT NULL DEFAULT '',
  theme text NOT NULL DEFAULT '',
  tagline text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  about text NOT NULL DEFAULT '',
  event_date date,
  start_time text NOT NULL DEFAULT '10:00',
  end_time text NOT NULL DEFAULT '16:00',
  venue_name text NOT NULL DEFAULT '',
  venue_address text NOT NULL DEFAULT '',
  map_url text NOT NULL DEFAULT '',
  registration_opens_at timestamptz,
  registration_closes_at timestamptz,
  registration_enabled boolean NOT NULL DEFAULT true,
  closed_message text NOT NULL DEFAULT 'Registration is now closed. Thank you for your interest!',
  pending_hold_minutes integer NOT NULL DEFAULT 0,
  currency text NOT NULL DEFAULT 'NGN',
  timezone text NOT NULL DEFAULT 'Africa/Lagos',
  is_current boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS events_one_current ON events (is_current) WHERE is_current;

CREATE TABLE IF NOT EXISTS site_settings (
  key text PRIMARY KEY,
  value text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL DEFAULT 'public',        -- public | receipt
  mime text NOT NULL,
  data bytea NOT NULL,
  width integer,
  height integer,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS activities (
  id serial PRIMARY KEY,
  event_id integer NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  name text NOT NULL,
  slug text NOT NULL,
  short_description text NOT NULL DEFAULT '',
  full_description text NOT NULL DEFAULT '',
  bring_note text NOT NULL DEFAULT '',
  image_url text NOT NULL DEFAULT '',
  price_kobo integer NOT NULL CHECK (price_kobo >= 0),
  capacity integer CHECK (capacity IS NULL OR capacity >= 0),
  show_remaining boolean NOT NULL DEFAULT true,
  sales_start_at timestamptz,
  sales_end_at timestamptz,
  is_active boolean NOT NULL DEFAULT true,
  is_archived boolean NOT NULL DEFAULT false,
  display_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (event_id, slug)
);

CREATE TABLE IF NOT EXISTS carousel_slides (
  id serial PRIMARY KEY,
  event_id integer NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  image_url text NOT NULL,
  alt text NOT NULL DEFAULT '',
  caption text NOT NULL DEFAULT '',
  cta_label text NOT NULL DEFAULT '',
  cta_href text NOT NULL DEFAULT '',
  display_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS faqs (
  id serial PRIMARY KEY,
  event_id integer NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  question text NOT NULL,
  answer text NOT NULL,
  display_order integer NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS admin_users (
  id serial PRIMARY KEY,
  name text NOT NULL,
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  role text NOT NULL DEFAULT 'checkin',      -- super_admin | event_manager | checkin
  extra_permissions text[] NOT NULL DEFAULT '{}',
  is_active boolean NOT NULL DEFAULT true,
  session_version integer NOT NULL DEFAULT 1,
  last_login_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS password_resets (
  id serial PRIMARY KEY,
  user_id integer NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS orders (
  id serial PRIMARY KEY,
  event_id integer NOT NULL REFERENCES events(id),
  reference text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','cancelled')),
  purchaser_name text NOT NULL,
  purchaser_email text NOT NULL DEFAULT '',
  purchaser_phone text NOT NULL,
  total_kobo integer NOT NULL,
  currency text NOT NULL DEFAULT 'NGN',
  source text NOT NULL DEFAULT 'online',     -- online | admin
  payment_method text NOT NULL DEFAULT 'bank_transfer',
  payment_reference text NOT NULL DEFAULT '',
  payment_notes text NOT NULL DEFAULT '',
  amount_received_kobo integer,
  receipt_media_id uuid REFERENCES media(id) ON DELETE SET NULL,
  receipt_uploaded_at timestamptz,
  verified_by integer REFERENCES admin_users(id),
  verified_at timestamptz,
  cancelled_by integer REFERENCES admin_users(id),
  cancelled_at timestamptz,
  cancellation_reason text NOT NULL DEFAULT '',
  idempotency_key text UNIQUE,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS orders_status_idx ON orders (event_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS attendees (
  id serial PRIMARY KEY,
  order_id integer NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  full_name text NOT NULL,
  email text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS attendees_order_idx ON attendees (order_id);

CREATE TABLE IF NOT EXISTS tickets (
  id serial PRIMARY KEY,
  uid uuid NOT NULL UNIQUE,
  event_id integer NOT NULL REFERENCES events(id),
  order_id integer NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  attendee_id integer NOT NULL REFERENCES attendees(id) ON DELETE CASCADE,
  activity_id integer NOT NULL REFERENCES activities(id),
  reference text NOT NULL UNIQUE,
  token_hash text NOT NULL UNIQUE,
  price_kobo integer NOT NULL,
  status text NOT NULL DEFAULT 'awaiting' CHECK (status IN ('awaiting','valid','checked_in','revoked','cancelled')),
  issued_at timestamptz,
  checked_in_at timestamptz,
  checked_in_by integer REFERENCES admin_users(id),
  revoked_at timestamptz,
  revoked_by integer REFERENCES admin_users(id),
  revoke_reason text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (order_id, attendee_id, activity_id)
);
CREATE INDEX IF NOT EXISTS tickets_activity_idx ON tickets (activity_id, status);
CREATE INDEX IF NOT EXISTS tickets_order_idx ON tickets (order_id);

CREATE TABLE IF NOT EXISTS checkins (
  id serial PRIMARY KEY,
  ticket_id integer REFERENCES tickets(id) ON DELETE SET NULL,
  staff_id integer REFERENCES admin_users(id),
  result text NOT NULL,                       -- success | already_used | not_active | revoked | invalid
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS email_log (
  id serial PRIMARY KEY,
  order_id integer REFERENCES orders(id) ON DELETE SET NULL,
  kind text NOT NULL,
  to_email text NOT NULL,
  subject text NOT NULL,
  status text NOT NULL DEFAULT 'queued',      -- queued | sent | failed
  error text NOT NULL DEFAULT '',
  attempts integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz
);
CREATE INDEX IF NOT EXISTS email_log_order_idx ON email_log (order_id, created_at DESC);

CREATE TABLE IF NOT EXISTS audit_log (
  id serial PRIMARY KEY,
  admin_id integer,
  admin_name text NOT NULL DEFAULT '',
  action text NOT NULL,
  entity_type text NOT NULL DEFAULT '',
  entity_id text NOT NULL DEFAULT '',
  details jsonb,
  ip text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS audit_created_idx ON audit_log (created_at DESC);

CREATE TABLE IF NOT EXISTS rate_limits (
  key text NOT NULL,
  window_start bigint NOT NULL,
  hits integer NOT NULL DEFAULT 1,
  PRIMARY KEY (key, window_start)
);

-- ---------------------------------------------------------------- newsletter
CREATE TABLE IF NOT EXISTS subscribers (
  id serial PRIMARY KEY,
  email text NOT NULL,
  name text NOT NULL DEFAULT '',
  whatsapp text NOT NULL DEFAULT '',
  instagram text NOT NULL DEFAULT '',
  source text NOT NULL DEFAULT 'website',            -- website, checkout, import, admin
  tags text[] NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'subscribed' CHECK (status IN ('subscribed','unsubscribed')),
  consent_note text NOT NULL DEFAULT '',
  subscribed_at timestamptz NOT NULL DEFAULT now(),
  unsubscribed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS subscribers_email_uq ON subscribers (lower(email));
CREATE INDEX IF NOT EXISTS subscribers_status_idx ON subscribers (status);

CREATE TABLE IF NOT EXISTS newsletters (
  id serial PRIMARY KEY,
  subject text NOT NULL DEFAULT '',
  preheader text NOT NULL DEFAULT '',
  body text NOT NULL DEFAULT '',
  image_url text NOT NULL DEFAULT '',
  button_label text NOT NULL DEFAULT '',
  button_url text NOT NULL DEFAULT '',
  audience text NOT NULL DEFAULT 'all',              -- all, or tag:<name>
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','sending','sent')),
  created_by integer REFERENCES admin_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  finished_at timestamptz
);

CREATE TABLE IF NOT EXISTS newsletter_recipients (
  id serial PRIMARY KEY,
  newsletter_id integer NOT NULL REFERENCES newsletters(id) ON DELETE CASCADE,
  subscriber_id integer REFERENCES subscribers(id) ON DELETE SET NULL,
  email text NOT NULL,
  name text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','sending','sent','failed','skipped')),
  error text NOT NULL DEFAULT '',
  claimed_at timestamptz,
  sent_at timestamptz,
  UNIQUE (newsletter_id, subscriber_id)
);
CREATE INDEX IF NOT EXISTS newsletter_recipients_queue_idx ON newsletter_recipients (newsletter_id, status);
