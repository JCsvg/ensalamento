from alembic import op

revision = "001"
down_revision = None


def upgrade():
    op.execute("""
 CREATE EXTENSION IF NOT EXISTS btree_gist;
 CREATE TABLE departments(id serial PRIMARY KEY, name text NOT NULL, code text UNIQUE NOT NULL);
 CREATE TABLE buildings(id serial PRIMARY KEY, name text NOT NULL, code text UNIQUE NOT NULL);
 CREATE TABLE users(
 id serial PRIMARY KEY, name text NOT NULL, email text NOT NULL, password_hash text NOT NULL,
 role text NOT NULL CHECK(role IN ('admin','coordenacao','professor')),
 department_id int REFERENCES departments, active boolean NOT NULL DEFAULT true,
 CHECK(role='admin' OR department_id IS NOT NULL));
 CREATE UNIQUE INDEX email_unique ON users(lower(email));
 CREATE TABLE tokens(digest text PRIMARY KEY, user_id int NOT NULL REFERENCES users ON DELETE CASCADE,
 family text NOT NULL, expires_at timestamptz NOT NULL, used_at timestamptz, revoked_at timestamptz);
 CREATE TABLE rooms(id serial PRIMARY KEY,building_id int NOT NULL REFERENCES buildings,code text NOT NULL,
 capacity int NOT NULL CHECK(capacity>0),kind text NOT NULL CHECK(kind IN ('aula','laboratorio','auditorio')),
 resources text[] NOT NULL,active boolean NOT NULL,UNIQUE(building_id,code));
 CREATE TABLE terms(id serial PRIMARY KEY,name text NOT NULL,starts date NOT NULL,ends date NOT NULL CHECK(ends>starts));
 CREATE TABLE holidays(id serial PRIMARY KEY,term_id int NOT NULL REFERENCES terms,day date NOT NULL,description text NOT NULL, UNIQUE(term_id,day));
 CREATE TABLE courses(id serial PRIMARY KEY,department_id int NOT NULL REFERENCES departments,code text UNIQUE NOT NULL,name text NOT NULL,hours int NOT NULL CHECK(hours>0));
 CREATE TABLE sections(id serial PRIMARY KEY,course_id int NOT NULL REFERENCES courses,term_id int NOT NULL REFERENCES terms,
 code text NOT NULL,teacher_id int NOT NULL REFERENCES users,seats int NOT NULL CHECK(seats>0),
 kind text NOT NULL,resources text[] NOT NULL,UNIQUE(course_id,term_id,code));
 CREATE TABLE slots(id serial PRIMARY KEY,section_id int NOT NULL REFERENCES sections,room_id int NOT NULL REFERENCES rooms,
 weekday int NOT NULL CHECK(weekday BETWEEN 1 AND 6),starts time NOT NULL,ends time NOT NULL CHECK(ends>starts));
 CREATE TABLE occupancies(
 id serial PRIMARY KEY,slot_id int REFERENCES slots,room_id int NOT NULL REFERENCES rooms,
 teacher_id int NOT NULL REFERENCES users,department_id int NOT NULL REFERENCES departments,
 label text NOT NULL,description text NOT NULL DEFAULT '', starts_at timestamptz NOT NULL,ends_at timestamptz NOT NULL CHECK(ends_at>starts_at),
 active boolean NOT NULL DEFAULT true,
 CONSTRAINT room_conflict EXCLUDE USING gist(room_id WITH =,tstzrange(starts_at,ends_at,'[)') WITH &&) WHERE(active),
 CONSTRAINT teacher_conflict EXCLUDE USING gist(teacher_id WITH =,tstzrange(starts_at,ends_at,'[)') WITH &&) WHERE(active));
 CREATE TABLE requests(id serial PRIMARY KEY,user_id int NOT NULL REFERENCES users,proposal jsonb NOT NULL,
 status text NOT NULL DEFAULT 'pendente' CHECK(status IN ('pendente','aprovado','recusado','cancelado','expirado')),
 decided_by int REFERENCES users,reason text);
 CREATE TABLE history(id serial PRIMARY KEY,occupancy_id int NOT NULL REFERENCES occupancies,author_id int NOT NULL REFERENCES users,
 action text NOT NULL,before_state jsonb,after_state jsonb NOT NULL,reason text,created_at timestamptz DEFAULT now());
 """)


def downgrade():
    op.execute(
        "DROP TABLE history, requests, occupancies, slots, sections, courses, holidays, terms, rooms, tokens, users, buildings, departments"
    )
