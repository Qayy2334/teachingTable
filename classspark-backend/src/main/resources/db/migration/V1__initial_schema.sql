-- PostgreSQL 16+; UTF-8. Flyway executes this file automatically on first start.
CREATE TABLE cs_teacher (
  id varchar(80) PRIMARY KEY,
  email varchar(254) NOT NULL UNIQUE,
  password_hash varchar(100) NOT NULL,
  name varchar(30) NOT NULL,
  school varchar(80) NOT NULL DEFAULT '',
  created_at bigint NOT NULL
);
CREATE TABLE cs_session (
  token_hash char(64) PRIMARY KEY,
  teacher_id varchar(80) NOT NULL REFERENCES cs_teacher(id) ON DELETE CASCADE,
  expires_at bigint NOT NULL
);
CREATE INDEX cs_session_expiry ON cs_session(expires_at);
CREATE INDEX cs_session_teacher ON cs_session(teacher_id);
CREATE TABLE cs_workspace (
  teacher_id varchar(80) PRIMARY KEY REFERENCES cs_teacher(id) ON DELETE CASCADE,
  revision bigint NOT NULL DEFAULT 0,
  updated_at bigint NOT NULL
);
CREATE TABLE cs_class (
  teacher_id varchar(80) NOT NULL REFERENCES cs_teacher(id) ON DELETE CASCADE,
  id varchar(80) NOT NULL,
  name varchar(40) NOT NULL,
  payload jsonb NOT NULL,
  PRIMARY KEY (teacher_id,id), UNIQUE (teacher_id,name)
);
CREATE TABLE cs_subject (
  teacher_id varchar(80) NOT NULL REFERENCES cs_teacher(id) ON DELETE CASCADE,
  id varchar(80) NOT NULL,
  payload jsonb NOT NULL,
  PRIMARY KEY (teacher_id,id)
);
CREATE TABLE cs_student (
  teacher_id varchar(80) NOT NULL REFERENCES cs_teacher(id) ON DELETE CASCADE,
  id varchar(80) NOT NULL,
  class_id varchar(80) NOT NULL,
  student_number varchar(40) NOT NULL,
  payload jsonb NOT NULL,
  PRIMARY KEY (teacher_id,id), UNIQUE (teacher_id,class_id,student_number)
);
CREATE INDEX cs_student_class ON cs_student(teacher_id,class_id);
CREATE TABLE cs_bank (
  teacher_id varchar(80) NOT NULL REFERENCES cs_teacher(id) ON DELETE CASCADE,
  id varchar(80) NOT NULL,
  subject_id varchar(80) NOT NULL,
  payload jsonb NOT NULL,
  PRIMARY KEY (teacher_id,id)
);
CREATE TABLE cs_question (
  teacher_id varchar(80) NOT NULL REFERENCES cs_teacher(id) ON DELETE CASCADE,
  bank_id varchar(80) NOT NULL,
  id varchar(80) NOT NULL,
  position integer NOT NULL,
  payload jsonb NOT NULL,
  PRIMARY KEY (teacher_id,bank_id,id)
);
CREATE INDEX cs_question_bank ON cs_question(teacher_id,bank_id,position);
CREATE TABLE cs_quota (
  teacher_id varchar(80) NOT NULL REFERENCES cs_teacher(id) ON DELETE CASCADE,
  class_id varchar(80) NOT NULL,
  subject_id varchar(80) NOT NULL,
  mode varchar(12) NOT NULL CHECK (mode IN ('unlimited','matches','losses')),
  maximum integer NOT NULL CHECK (maximum BETWEEN 1 AND 100),
  PRIMARY KEY (teacher_id,class_id,subject_id)
);
CREATE TABLE cs_seat_plan (
  teacher_id varchar(80) NOT NULL REFERENCES cs_teacher(id) ON DELETE CASCADE,
  class_id varchar(80) NOT NULL,
  payload jsonb NOT NULL,
  PRIMARY KEY (teacher_id,class_id)
);
-- Matches preserve immutable question/student snapshots even if source records change.
CREATE TABLE cs_match (
  teacher_id varchar(80) NOT NULL REFERENCES cs_teacher(id) ON DELETE CASCADE,
  id varchar(80) NOT NULL,
  class_id varchar(80) NOT NULL,
  subject_id varchar(80) NOT NULL,
  status varchar(12) NOT NULL CHECK (status IN ('active','completed','cancelled','revoked')),
  created_at bigint NOT NULL,
  payload jsonb NOT NULL,
  PRIMARY KEY (teacher_id,id)
);
CREATE UNIQUE INDEX cs_match_one_active ON cs_match(teacher_id) WHERE status='active';
CREATE INDEX cs_match_ranking ON cs_match(teacher_id,class_id,subject_id,status,created_at,id);
CREATE TABLE cs_match_event (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  teacher_id varchar(80) NOT NULL REFERENCES cs_teacher(id) ON DELETE CASCADE,
  match_id varchar(80) NOT NULL,
  action varchar(20) NOT NULL,
  reason varchar(500) NOT NULL DEFAULT '',
  created_at bigint NOT NULL
);
CREATE TABLE cs_courseware (
  teacher_id varchar(80) NOT NULL REFERENCES cs_teacher(id) ON DELETE CASCADE,
  id varchar(80) NOT NULL,
  revision varchar(80) NOT NULL,
  updated_at bigint NOT NULL,
  trashed_at bigint,
  payload jsonb NOT NULL,
  PRIMARY KEY (teacher_id,id)
);
CREATE INDEX cs_courseware_listing ON cs_courseware(teacher_id,trashed_at,updated_at);
CREATE TABLE cs_courseware_file (
  teacher_id varchar(80) NOT NULL,
  courseware_id varchar(80) NOT NULL,
  revision varchar(80) NOT NULL,
  storage_key varchar(254) NOT NULL,
  original_name varchar(254) NOT NULL,
  size_bytes bigint NOT NULL CHECK (size_bytes>0),
  kind varchar(4) NOT NULL CHECK (kind IN ('pptx','pdf')),
  page_count integer NOT NULL CHECK (page_count BETWEEN 1 AND 200),
  PRIMARY KEY (teacher_id,courseware_id,revision),
  FOREIGN KEY (teacher_id,courseware_id) REFERENCES cs_courseware(teacher_id,id) ON DELETE CASCADE
);
CREATE TABLE cs_courseware_progress (
  teacher_id varchar(80) NOT NULL,
  courseware_id varchar(80) NOT NULL,
  revision varchar(80) NOT NULL,
  class_id varchar(80) NOT NULL,
  page integer NOT NULL CHECK (page>=0),
  updated_at bigint NOT NULL,
  PRIMARY KEY (teacher_id,courseware_id,revision,class_id),
  FOREIGN KEY (teacher_id,courseware_id) REFERENCES cs_courseware(teacher_id,id) ON DELETE CASCADE
);
