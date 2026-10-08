-- Membro só entra pelo convite aceito (accept_work_invite, security definer). A policy de insert
-- deixava o dono adicionar qualquer user_id sem consentimento, e a obra aparecia na lista da pessoa.

drop policy work_members_insert on public.work_members;
revoke insert on public.work_members from authenticated;
