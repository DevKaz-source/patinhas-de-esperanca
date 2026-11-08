# Banco de dados, acesso e arquivos

O projeto usa PostgreSQL do Supabase. As migrations são o schema de produção, com políticas RLS, relacionamentos, restrições, índices, bucket privado, auditoria e funções financeiras. As únicas informações iniciais são o nome provisório e textos genéricos configuráveis em uma campanha **rascunho**. Não há doações, fotos, pessoas, documentos ou diagnósticos de demonstração.

## Configuração no Supabase

1. Crie um projeto Supabase na conta da responsável. Guarde a senha do banco em um gerenciador de senhas.
2. No SQL Editor, execute integralmente todos os arquivos de `supabase/migrations`, nesta ordem: `202611070001_initial.sql`, `202611070002_operations.sql`, `202611070003_hardening.sql` e `202611070004_public_copy.sql`. Execute uma única vez em banco novo. Alternativamente, use a CLI e `supabase db push` após vincular o projeto.
3. Em Authentication, desative novos cadastros públicos. Defina a URL de produção em Site URL. O site não tem cadastro público: somente as contas criadas pela responsável acessam o painel.
4. Crie a conta administrativa no painel Authentication → Users com email real e senha forte. Copie o UUID do usuário e execute o SQL abaixo substituindo o marcador:

```sql
insert into public.admin_users(user_id, role, active)
values ('UUID_REAL_DO_USUARIO'::uuid, 'owner', true)
on conflict(user_id) do update set role=excluded.role, active=true;
```

5. Copie URL do projeto e chave publishable/anon para as variáveis públicas; secret/service-role exclusivamente para a variável backend. O código aceita `NEXT_PUBLIC_SUPABASE_ANON_KEY` ou `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, e `SUPABASE_SERVICE_ROLE_KEY` ou `SUPABASE_SECRET_KEY`. Não coloque valores reais no Git.
6. Confirme que Storage → `campaign-media` está **Private**. A migration cria o bucket com limite de 10 MiB e tipos JPEG, PNG, WebP e PDF. A API faz validações adicionais e reprocessamento antes de persistir.
7. Entre em `/admin/login`, preencha os dados verdadeiros, suba imagens autorizadas e configure a capa. A campanha só aceita `active` depois de informar nome do animal, resumo, história, responsável, contato, meta positiva, custos, destinação, excedentes, taxas, contato/retenção de privacidade e capa pública autorizada da galeria. Os dados obrigatórios também precisam estar preenchidos para publicar a campanha como pausada ou encerrada.

Para um editor de conteúdo, use `role='editor'`. Para revogar um acesso imediatamente: `update public.admin_users set active=false where user_id='UUID_REAL'::uuid;`. A autorização é revalidada em cada operação. Nenhum usuário consegue promover a própria conta pela API pública. Mantenha pelo menos uma conta owner sob controle da responsável; recuperação de senha pode ser realizada pelo painel Supabase enquanto não existir um fluxo de recuperação público configurado.

## Regras de acesso

| Informação                                                     | Público                    | Editor               | Owner                              |
| -------------------------------------------------------------- | -------------------------- | -------------------- | ---------------------------------- |
| Campanha publicada, fotos autorizadas, atualizações publicadas | Leitura                    | Edição               | Edição                             |
| Rascunhos e arquivos privados                                  | Sem acesso                 | Gestão               | Gestão                             |
| Despesas públicas com comprovantes                             | Leitura                    | Gestão com auditoria | Gestão com auditoria               |
| Agregados da campanha                                          | Somente campanha publicada | Leitura              | Leitura                            |
| Email/nome do doador e transações                              | Sem acesso                 | Sem acesso           | Leitura                            |
| Confirmar manualmente receita                                  | Proibido                   | Proibido             | Proibido                           |
| Reconciliar/reembolsar via provedor                            | Proibido                   | Proibido             | API autenticada                    |
| Histórico de auditoria                                         | Sem acesso                 | Sem acesso           | Somente leitura                    |
| Autorizar administradores                                      | Proibido                   | Proibido             | Somente console Supabase confiável |

O cliente autenticado também não pode escrever em `donations`, `payment_transactions` ou `refund_operations`. O backend valida o provedor e usa a chave de serviço. O owner de banco/Supabase tecnicamente tem controle integral do projeto; proteja essa conta com MFA e acesso restrito.

O total público vem exclusivamente de `campaign_totals`: pagamentos `approved`, subtraindo reembolsos; pagamentos recusados, pendentes, cancelados, em mediação ou chargeback não somam receita. O total líquido também considera as taxas informadas pelo provedor. Webhooks repetidos/antigos não sobrescrevem registros novos; a confirmação é atômica e auditada.

Os agregados filtram `donations.live_mode=true` e `payment_transactions.metadata.live_mode=true`, excluindo testes. A função `public_supporters` retorna no máximo 50 apoiadores com consentimento e somente os campos autorizados; o número de doações também respeita `show_donor_count`. `site_settings` publica apenas a chave `public_copy`; as demais configurações permanecem restritas ao owner.

Documentos públicos precisam de autorização e revisão de dados (`redacted`). Despesas públicas precisam de pagamento registrado e comprovante autorizado vinculado. A ocultação de dados pessoais é humana antes do upload; o sistema não promete redigir automaticamente documentos. URLs assinadas do Storage são temporárias: remover a publicação impede novas URLs, mas uma URL já emitida permanece válida até expirar.

## Verificação local

```bash
npm test -- tests/database.test.ts tests/security.test.ts tests/auth.test.ts
```

Os testes de banco executam as migrations **sem alteração** em PostgreSQL real embutido via PGlite. Apenas os schemas externos `auth`/`storage` e os papéis do Supabase são fixtures locais. Verificam RLS, autorização, publicação, comprovantes, auditoria, rate limit, idempotência, ordenação de notificações, reembolso e chargeback. Não validam a API hospedada de Auth/Storage nem conectividade com um projeto real.

Para a pilha Supabase local, instale a CLI oficial e inicie o Docker Desktop; então execute `supabase start` e `supabase db reset` **somente no ambiente local de desenvolvimento**. O reset apaga os dados locais. O arquivo `supabase/config.toml` é a configuração local; ele não altera automaticamente as configurações de um projeto hospedado. Não rode reset em produção.

## Retenção e exclusão

Configure no painel a política de retenção aplicável à operação e um contato de privacidade real. Não existe prazo legal presumido no código. O projeto não exclui comprovantes financeiros automaticamente: a responsável deve avaliar obrigações de retenção antes de atender pedidos. Para anonimizar uma doação após essa avaliação, utilize `supabase/operations/anonymize_donor.sql` em uma sessão administrativa confiável; o script exige o UUID e registra a operação sem apagar valores/transações. Confirme a identidade do solicitante antes de executar. Exclua também cópias/exportações sob controle da responsável quando aplicável. O provedor trata sua própria cópia dos dados conforme as políticas dele.

Faça backups e teste restauração antes de publicar. Habilite alertas de capacidade do projeto. O rate limit usa PostgreSQL e limpa chaves antigas; ele não depende da memória efêmera da Vercel. Em hospedagem fora da Vercel, somente configure `TRUST_PROXY_IP=true` se o proxy sobrescrever `x-real-ip` e impedir acesso direto à origem. Caso contrário, o limitador usa uma chave compartilhada e falha de forma restritiva.

Referências oficiais: [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security), [funções de banco e privilégios](https://supabase.com/docs/guides/database/functions), [Auth SSR com Next.js](https://supabase.com/docs/guides/auth/server-side/creating-a-client?framework=nextjs), [configuração da CLI](https://supabase.com/docs/guides/local-development/cli/config), [headers de IP da Vercel](https://vercel.com/docs/headers/request-headers).
