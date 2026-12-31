**Português (Brasil)** · [English](README.en.md)

# Patinhas de Esperança

Plataforma de arrecadação veterinária com Next.js App Router, TypeScript, Tailwind CSS, componentes no padrão shadcn/Radix, Motion, PostgreSQL/Supabase, autenticação administrativa, armazenamento privado e integração oficial Mercado Pago. Preparada para Vercel.

**O código funciona localmente sem credenciais em estado de configuração. Não há doações, diagnósticos, pessoas ou fotografias fictícias. Nenhum pagamento real foi executado nesta entrega.** A publicação da campanha exige preencher os dados verdadeiros e validar os provedores nas contas da responsável.

## Iniciar localmente

Recomendado: Node.js 22 LTS ou 24 LTS e npm. O lockfile fixa as versões instaladas.

```powershell
npm ci
Copy-Item .env.example .env.local
npm run dev
```

Acesse [localhost:3000](http://localhost:3000). O painel está em `/admin`. Para visualizar o site sem integração, deixe as chaves em branco. Para executar o servidor de produção local:

```powershell
npm run build
npm run start
```

## O que foi implementado

- Campanha com história, situação do tratamento, custos, meta, galeria, atualizações, responsável e políticas editáveis.
- Galeria com carrossel, ampliação acessível, legendas, capa, ordem por arraste e alternativa por teclado.
- Imagens JPEG/PNG/WebP validadas e regravadas em WebP sem EXIF. Documentos PDF e comprovantes em imagem separados da galeria, privados até autorização e revisão.
- Seleção de valor, anonimato e consentimentos independentes para nome e valor. Apoiadores públicos somente mediante consentimento.
- Pix individual com QR Code/copia e cola/expiração, quando habilitado na conta; Checkout Pro hospedado para cartão e meios disponíveis no Mercado Pago.
- Webhook com verificação do SDK oficial, consulta ao pagamento, validação de valor/moeda/conta/ambiente/referência e aplicação financeira atômica.
- Idempotência de criação e reembolso; reserva transacional antes de pedir devolução; retomada pela operação original. A confirmação financeira ainda depende de consulta ao provedor.
- Dashboard, gráfico de 30 dias, transações paginadas, filtros, CSV, reconciliação e solicitação de reembolso pelo provedor.
- Supabase Auth, autorização `owner`/`editor`, cookies seguros, RLS, limites persistidos no banco, validação Zod, proteção de origem e auditoria.
- Transparência, privacidade, compartilhamento, metadata/Open Graph com foto real, sitemap, robots, 404, loading, erros e notificações.

O total arrecadado **não é um campo editável**. Ele soma transações aprovadas de produção e desconta reembolsos. Transações em mediação/chargeback não somam. Taxas são mostradas separadamente. Pagamentos de teste ficam fora dos totais públicos e do gráfico, mesmo se credenciais forem trocadas por engano.

## Estrutura

```text
src/app/                       Páginas públicas, painel e Route Handlers
src/app/api/donations/         Criação e acompanhamento privado
src/app/api/webhooks/          Notificações Mercado Pago
src/app/api/admin/             Conteúdo, uploads, CSV, reembolso e conciliação
src/app/api/cron/              Conciliação agendada autenticada
src/components/               Experiência pública, shadcn/Radix e administração
src/lib/payments/             SDK oficial, regras financeiras e idempotência
src/lib/supabase/              Clientes público, autenticado e de serviço
src/lib/admin/                 Validações, upload e consultas administrativas
supabase/migrations/          Schema, RLS, auditoria e funções atômicas
supabase/operations/          Procedimento de anonimização de dados
tests/                        Testes unitários e PostgreSQL embutido
tests/e2e/                    Navegador em desktop e 360px
docs/                         Configuração, operação e homologação
```

## Configurar os serviços

A separação entre conteúdo, dados privados e confirmação financeira está documentada em [Arquitetura](docs/architecture.md).

1. Siga [Banco de dados e Supabase](docs/database.md): crie o projeto, aplique **todas** as migrations em ordem, crie o usuário Auth e autorize seu UUID em `admin_users`.
2. Siga [Pagamentos e homologação](docs/payments.md): conta recebedora autorizada, aplicação, credenciais, Webhook e testes.
3. Preencha `.env.local` conforme [.env.example](.env.example). Nenhum segredo deve ter prefixo `NEXT_PUBLIC_`.
4. Entre no [painel local](http://localhost:3000/admin), complete os campos e publique apenas arquivos verdadeiros autorizados. Veja [Manual administrativo](docs/admin.md).
5. Antes de ativar, confira o [checklist pré-publicação](docs/deploy.md).

`npm run verify:config` verifica presença e formato das variáveis sem imprimir segredos. `npm run verify:config -- --production` também exige ambiente de produção. Esse comando não comprova conectividade nem validade das credenciais.

## Verificações

```powershell
npm run lint
npm run typecheck
npm test
npm run build
npm run test:e2e
npm audit
```

Os testes E2E usam Edge por padrão. Em Linux, instale Chromium (`npx playwright install --with-deps chromium`) e configure `PLAYWRIGHT_CHANNEL=chromium`. Use `PLAYWRIGHT_PORT` para isolar execuções locais e `PLAYWRIGHT_EXECUTABLE_PATH` somente para apontar a um binário Chromium de teste já instalado. Execute os E2E em ambiente **sem credenciais de campanha real**: eles verificam o estado inicial seguro. O Playwright inicia e encerra um servidor de teste quando necessário.

Os testes financeiros de integração usam PostgreSQL embutido (PGlite) e executam todas as migrations sem alterar o SQL. Auth/Storage hospedados e chamadas externas Mercado Pago precisam de homologação real. O SDK de pagamentos é verificado com respostas controladas nos testes, sem movimentar dinheiro. Detalhes e resultados estão em [VALIDACAO.md](docs/VALIDACAO.md). A pipeline Quality usa Node.js 24 LTS e também testa a reserva com duas conexões em PostgreSQL 16 descartável, sem credenciais da campanha.

## Publicar na Vercel

O procedimento completo está em [docs/deploy.md](docs/deploy.md). Em resumo operacional:

1. Crie um repositório privado e envie estes arquivos, preservando `.gitignore`.
2. Importe o repositório na Vercel como **Next.js**, raiz do projeto, Node.js 22 ou 24, install `npm ci`, build `npm run build`.
3. Cadastre as variáveis no painel Vercel; use projetos/credenciais distintos para Preview e Production. Não copie `.env.local` para o Git.
4. Defina o domínio HTTPS final em `NEXT_PUBLIC_SITE_URL`, no Supabase e no Webhook Mercado Pago. Faça novo deploy após mudar variáveis públicas.
5. Complete a homologação e o checklist. Ative a campanha no painel somente quando os dados e o recebimento estiverem corretos.

## Custos e limites

Não foi contratado serviço pago. Verifique os preços e a elegibilidade dos planos nas contas da responsável. Supabase Free tem cotas e pode pausar projetos por baixa atividade; backups e disponibilidade devem ser avaliados. A configuração Vercel inclui um Cron diário, compatível com a restrição de frequência do Hobby; a elegibilidade de uso depende dos termos do plano. Mercado Pago cobra conforme método, prazo e contrato da conta. O software não fixa nem inventa uma taxa.

Uploads são limitados a 4 MiB por arquivo para respeitar o limite de corpo da função Vercel. O painel carrega até 500 itens editoriais de cada tipo; transações são paginadas. Reconciliação agendada processa até 100 doações por padrão, configurável entre 25 e 250, dentro do tempo da função; webhooks e consulta privada são os caminhos imediatos. Aumente a frequência do agendamento se o volume exigir. A documentação detalha esses limites e as verificações pendentes.

Fontes oficiais: [Next.js](https://nextjs.org/docs), [Supabase](https://supabase.com/docs), [SDK Mercado Pago](https://github.com/mercadopago/sdk-nodejs), [limites Vercel](https://vercel.com/docs/functions/limitations), [Cron Vercel](https://vercel.com/docs/cron-jobs/manage-cron-jobs), [planos Supabase](https://supabase.com/pricing).


---
Projeto de portfólio · **Voiden**. Esta branch destina-se à homologação: a integração Orders foi validada em ambiente de teste, sem cobrança real. A ativação de uma campanha real depende de autorização e dos dados verdadeiros. Consulte [homologação Orders](docs/mercado-pago-orders-preview.md).

## Modo de portfólio (pré-lançamento)

Quando `PUBLIC_CAMPAIGN_MODE=portfolio` estiver configurado no ambiente publicado, o site exibe a campanha em preparação sem consultar dados públicos do banco e o POST de criação de doação retorna 503 antes de qualquer chamada financeira. O ambiente Preview de homologação continua independente. A remoção desse modo e a ativação de uma campanha real exigem configuração e autorização específicas; webhooks e acompanhamento de doações existentes não são alterados por esse controle.
