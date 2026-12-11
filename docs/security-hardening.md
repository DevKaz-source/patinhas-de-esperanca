# Fronteiras de segurança e homologação

## Acesso ao banco e a arquivos

- O cliente anônimo tem uma lista de colunas explícita para campanhas, mídia, atualizações, despesas, vínculos e textos públicos. As políticas RLS continuam decidindo **quais linhas** são públicas. Os contatos e nomes usados na página são conteúdo de publicação, não campos para informações privadas.
- A rota de mídia obtém o caminho de objetos públicos por uma função SQL invocável exclusivamente pelo papel `service_role`. A função exige campanha publicada e mídia autorizada; para documentos exige conferência/redação. Para mídia privada, a rota revalida a sessão administrativa e consulta o banco usando o cliente da sessão antes de assinar o link.
- O bucket continua privado. Um link já assinado continua válido por até 60 segundos: despublicar não o revoga. A URL assinada necessariamente contém o caminho; ele não é um segredo e não deve conter nome original, PII ou metadados do documento. Revise de verdade os documentos antes de publicá-los; a triagem do formato não redige conteúdo.
- Os perfis autenticados compartilham o papel SQL `authenticated`; seus privilégios administrativos dependem de RLS e `private.is_admin`. A lista nova é um limite do papel `anon`, não uma redução dos privilégios editoriais. Não permita emissão de contas autenticadas fora do fluxo previsto sem conferir esses acessos. Se for necessário limitar as mesmas colunas a usuários autenticados comuns no futuro, migre ao mesmo tempo as leituras administrativas a uma API dedicada ou RPCs com autorização explícita.
- RPCs de pagamento reservadas ao backend devem permanecer fora das concessões de `PUBLIC`, `anon` e `authenticated`. Funções com privilégios elevados fixam o `search_path` vazio e qualificam tabelas. Não exponha a chave de serviço em variáveis `NEXT_PUBLIC_*`, relatórios ou navegador.

## Listagem financeira e CSV

A API financeira tem acesso apenas de `owner` e a exportação exige registrar a auditoria antes de devolver os dados. A listagem e o CSV agora filtram pelo ambiente do servidor: `MERCADOPAGO_ENVIRONMENT=production` lê operações reais; os demais valores só leem teste. Não há parâmetro que troque o ambiente. O CSV não consulta o objeto de metadados das transações e continua incluindo somente as colunas de exportação documentadas, inclusive nome/e-mail do doador; não compartilhe o arquivo com editores ou no portfólio. A separação de projetos Supabase por ambiente é obrigatória antes de habilitar operações externas. Um filtro na API não isola automaticamente todas as consultas de um proprietário via Data API.

Confirme retenção, anonimização e restauração no sandbox antes da operação. Não registre tokens ou respostas brutas do provedor. Conserve no portfólio somente exemplos fictícios.

## MFA e CSP

1. Antes de doações reais, adicione inscrição e verificação de fator no fluxo do painel com recuperação de conta validada primeiro em sandbox. Exija `aal2` em exportação, devolução e leitura de PII, também no banco para consultas diretas; a confirmação de interface do reembolso não substitui isso. Para reautenticação recente, verifique o horário do último fator no servidor e exija nova verificação se expirado. Teste conta sem fator, sessão `aal1`, fator perdido e recuperação. Não se impôs uma exigência que bloquearia todos os owners existentes sem essa etapa.
2. A CSP atual bloqueia frames e objetos, mas ainda permite scripts inline, necessários ao bootstrap atual. A remoção segura exige nonce por resposta e renderização dinâmica nas rotas escolhidas, ou estratégia de hashes suportada pela versão instalada. Comece em relatório (`Content-Security-Policy-Report-Only`), verifique que hidratação, galeria e painel carregam e remova o fallback inline só depois. Não envie relatórios de CSP com URLs privadas a serviços externos.
3. Em um Supabase de teste, valide os papéis de visitante, autenticado comum, editor e owner e a emissão e expiração de links de mídia com o Storage real. PGlite cobre ACL/RLS das migrations, não o gateway Auth/PostgREST nem Storage hospedado.

Referências: [permissões de coluna do Supabase](https://supabase.com/docs/guides/database/postgres/column-level-security), [RLS e MFA](https://supabase.com/docs/guides/database/postgres/row-level-security), [AAL do Supabase Auth](https://supabase.com/docs/reference/javascript/auth-mfa-getauthenticatorassurancelevel), [CSP no Next.js](https://nextjs.org/docs/app/guides/content-security-policy).
