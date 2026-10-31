begin;
select plan(3);

select has_column('public', 'receipts', 'content_sha256', 'receipts tem content_sha256');
select col_type_is('public', 'receipts', 'content_sha256', 'text', 'content_sha256 e text');
select has_index('public', 'receipts', 'receipts_sha_idx', 'content_sha256', 'indice receipts_sha_idx existe');

select * from finish();
rollback;
