-- O app nunca usa tabela como anon e nunca precisa de TRUNCATE/TRIGGER/REFERENCES.
-- RLS continua sendo a barreira; isto fecha a segunda porta, inclusive para tabelas futuras.
revoke all on all tables in schema public from anon;
revoke truncate, trigger, references on all tables in schema public from authenticated;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke truncate, trigger, references on tables from authenticated;
