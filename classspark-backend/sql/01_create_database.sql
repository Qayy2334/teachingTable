-- Run as PostgreSQL administrator in psql. Replace the password before execution.
-- This file is for a NEW installation only. Existing instances should reuse their role/database.
CREATE ROLE classspark LOGIN PASSWORD 'CHANGE_THIS_PASSWORD';
CREATE DATABASE classspark OWNER classspark ENCODING 'UTF8';
-- Next connect as classspark to classspark. The application runs Flyway automatically.
-- For manual schema import see README: do not combine manual import with first-run Flyway.
