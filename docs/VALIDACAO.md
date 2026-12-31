# Relatório de validação — 7 de novembro de 2026

## Resultado local

| Verificação                 | Resultado observado                                                                                                                      |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run lint`              | Aprovado, sem erros                                                                                                                      |
| `npm run typecheck`         | Aprovado, sem erros de TypeScript                                                                                                        |
| `npm test`                  | **127 testes aprovados**, em 11 arquivos                                                                                                 |
| `npm run build`             | Build de produção concluído com Next.js 16.4.5                                                                                           |
| `npm run test:e2e`          | **20 testes aprovados**, desktop e celular de 360 px                                                                                     |
| Acessibilidade automatizada | Nenhuma violação nas regras WCAG A/AA selecionadas pelo axe em `/`, `/transparencia`, `/privacidade` e `/admin/login`, nos dois tamanhos |
| `npm audit`                 | **0 vulnerabilidades reportadas** no momento da consulta                                                                                 |
| `npm run start`             | Servidor de produção iniciado; página principal respondeu **HTTP 200**                                                                   |
| Inspeção visual             | Capturas desktop 1440 px e celular 360 px revisadas; layout sem transbordamento horizontal                                               |
| `npm run verify:config`     | Detectou configuração externa ausente, conforme esperado neste ambiente                                                                  |

Ambiente utilizado: Windows, Node.js **26.7.0**, npm **12.2.0**, Edge/Chromium via Playwright **1.65.0**, Vitest **5.1.0** e PGlite **0.5.15**. Para implantação, a documentação recomenda Node.js 22 ou 24 LTS; essas versões não foram executadas nesta máquina. `package-lock.json` registra as dependências verificadas.

O comando `npm run check` executou lint, typecheck, os 127 testes e build em sequência com saída final zero. O servidor de produção foi iniciado para a conferência e encerrado após a inspeção. Execute `npm run dev` ou `npm run start` para abri-lo novamente.

## O que os testes verificaram

- Valores em centavos, limites, CPF/email quando exigidos, anonimato e consentimentos independentes.
- Criação Pix e Checkout Pro, formatos enviados ao SDK, conta recebedora, referência, ambiente, moeda e valor.
- Aprovação apenas após consulta ao provedor; pendência, recusa, cancelamento, reembolso parcial/integral e chargeback.
- Assinatura de Webhook com o validador oficial instalado; IDs conflitantes, timestamp, assinatura inválida e notificações repetidas.
- Idempotência, proteção contra notificações antigas, refund com o mesmo timestamp e estorno que não restaura receita indevidamente.
- Token privado de consulta, autorização owner/editor, origem de mutações, rate limiting e ausência de dados sensíveis nos erros.
- Validação e gravação de conteúdo, publicação condicionada aos campos reais e impedimento de edição manual do total arrecadado.
- Exportação CSV auditada, separação de teste/produção, proteção contra fórmulas e bloqueio quando a auditoria falha.
- Reprocessamento real de imagens, remoção de metadados, limites e rejeição de arquivos falsificados/PDFs ativos.

Os **17 cenários de banco** executam as **quatro migrations completas** em PostgreSQL embutido via PGlite, incluindo políticas RLS, funções transacionais, índices e restrições. Fixtures fornecem apenas as interfaces externas de Auth/Storage e papéis do Supabase. Foram verificadas permissões anônimas, editor, owner e usuário sem autorização; publicação de comprovantes; auditoria; agregação real; consentimentos; exclusão de pagamentos de teste dos totais públicos.

Os testes de navegador verificam páginas essenciais, estados de configuração, seleção de valores, ausência de aprovação por query string adulterada, cabeçalhos e endpoints protegidos. Um cenário intercepta a API com respostas controladas para conferir a transição visual pendente → aprovado → reembolsado. Essa interceptação existe somente no teste; não há simulador financeiro na aplicação.

## Limites da evidência

**Nenhuma integração externa foi homologada com credenciais reais.** Não foram fornecidas contas, fotografias, documentos ou dados reais da campanha. Não houve movimentação financeira nem publicação na Vercel.

- O SDK oficial Mercado Pago foi integrado e seus contratos foram testados com respostas controladas. Não foram efetuadas chamadas financeiras reais ou compras sandbox na conta da responsável.
- O SQL foi executado localmente; não foi aplicado a um projeto Supabase hospedado. Auth e Storage hospedados não foram acessados.
- Login e páginas administrativas sem configuração foram verificados no navegador. Edição autenticada, upload remoto, reconciliação e reembolso precisam ser testados com as contas configuradas; as regras correspondentes têm testes de API, unidades e SQL.
- A pilha Supabase completa via Docker não foi iniciada, pois o daemon não estava disponível. PGlite não substitui a homologação dos serviços hospedados.
- As verificações de acessibilidade ocorreram no estado inicial, sem conteúdo publicado. Não equivalem a uma certificação de acessibilidade nem cobrem documentos enviados posteriormente.
- Não foi realizada medição de Core Web Vitals em tráfego real, teste de carga, pentest externo ou validação jurídica da política de privacidade.

## Pendências para liberar a campanha

1. Configurar Supabase, aplicar as quatro migrations e cadastrar a administradora autorizada.
2. Preencher as variáveis de [.env.example](../.env.example) com os valores das contas e o domínio HTTPS final.
3. Completar dados, custos, identificação, contato, políticas, fotografias e documentos verdadeiros no painel.
4. Executar a [matriz de homologação de pagamentos](payments.md), inclusive entrega real de Webhook e conferência da conta recebedora.
5. Conferir acesso administrativo, bucket privado, publicação/remoção de arquivos, CSV e fluxo financeiro na hospedagem final.
6. Realizar contribuição real de pequeno valor e reembolso controlado pela responsável, após configurar produção.
7. Concluir o [checklist de publicação](deploy.md), ativar a campanha e então divulgar.

Relatórios locais de ferramentas e capturas ficam em `.qa/` e `playwright-report/`, ignorados pelo Git. Este documento registra os resultados observados, sem incluir segredos ou dados pessoais.


## Revalidação de 31/12/2026 — versão pública em configuração

Na versão pública, atualizadas dependências transitivas compatíveis, sem `--force`, após cinco entradas da auditoria (duas críticas). Checkout limpo, Node 24: npm ci, lint, typecheck, 127 Vitest, build, 20 Playwright/Chromium (desktop e mobile) e auditorias completa e de produção com 0 vulnerabilidades reportadas. Nenhuma configuração financeira, campanha ou integração real foi modificada. A publicação mantém a aplicação em estado seguro de configuração; doações reais continuam pendentes de autorização e homologação dos dados reais.
