-- studyplan 初始版本：课程、学员、学习计划与打卡流水。
-- 金额无关，日期统一用 date（自然日），时区换算留给业务层。

CREATE TABLE users (
  id text PRIMARY KEY,
  name text NOT NULL,
  email text NOT NULL UNIQUE,
  timezone text NOT NULL,
  role text NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'teacher')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE courses (
  id text PRIMARY KEY,
  title text NOT NULL,
  category text NOT NULL,
  lessons integer NOT NULL CHECK (lessons > 0),
  minutes integer NOT NULL CHECK (minutes > 0)
);

CREATE TABLE sessions (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE study_plans (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  daily_minutes integer NOT NULL,
  plan_days integer NOT NULL,
  start_date date NOT NULL,
  active boolean NOT NULL DEFAULT true,
  grace_used boolean NOT NULL DEFAULT false,
  pending_minutes integer,
  pending_effective_date date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX study_plans_user_idx ON study_plans (user_id, active);

CREATE TABLE study_checkins (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan_id text REFERENCES study_plans(id) ON DELETE CASCADE,
  checkin_date date NOT NULL,
  minutes integer NOT NULL,
  source text NOT NULL DEFAULT 'normal' CHECK (source IN ('normal', 'makeup')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX study_checkins_user_date_idx ON study_checkins (user_id, checkin_date);
