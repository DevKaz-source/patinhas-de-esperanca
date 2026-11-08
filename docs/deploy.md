# Publicação e operação

## Sequência de implantação

1. **Preparar contas:** responsável autoriza a arrecadação, mantém o controle do Mercado Pago e cria Supabase/Vercel. Selecione região Supabase próxima da hospedagem; `vercel.json` usa São Paulo (`gru1`). Confirme a elegibilidade do plano escolhido.
2. **Criar banco:** execute todos os arquivos de `supabase/migrations`, em ordem lexicográfica, em projeto novo. Consulte [database.md](database.md). Não altere migrations já aplicadas: novas mudanças devem criar arquivos adicionais. Crie backups e teste a restauração.
3. **Criar administrador:** desative signup público, crie o usuário Auth, autorize o UUID como owner e configure senha forte. Não existe senha administrativa padrão.
4. **Enviar código:** crie um repositório privado e envie os arquivos. `.env.local`, `node_modules` e `.next` devem continuar ignorados. Confirme que o histórico não contém credenciais.
5. **Importar na Vercel:** New Project → Import Git Repository; framework Next.js, diretório raiz, Node.js 22 ou 24, instalação `npm ci`, build `npm run build`. Não configure export estático: o backend precisa de funções Node.js.
6. **Variáveis:** cadastre cada variável de `.env.example` em Settings → Environment Variables. `SUPABASE_SERVICE_ROLE_KEY`, `MERCADOPAGO_ACCESS_TOKEN`, `MERCADOPAGO_WEBHOOK_SECRET` e `CRON_SECRET` ficam somente no servidor. Configure valores diferentes para homologação e produção, usando bancos separados.
7. **Domínio:** conecte o domínio da campanha em Settings → Domains. Configure `NEXT_PUBLIC_SITE_URL` com sua origem HTTPS exata. No Supabase Auth, ajuste Site URL/URLs autorizadas. Redirecione domínios alternativos para o canônico para evitar erros de origem em formulários.
8. **Deploy:** publique com as variáveis. Alterações de `NEXT_PUBLIC_*` exigem novo build. Confira `/`, `/admin/login`, `/privacidade`, `/transparencia`, `/sitemap.xml` e `/robots.txt`.
9. **Pagamentos:** configure o Webhook da aplicação Mercado Pago e execute [payments.md](payments.md). Um Preview protegido por senha pode bloquear notificações; use um domínio de teste acessível ao provedor. Não remova proteções de outras aplicações.
10. **Conteúdo:** entre em `/admin`, preencha história, animal, responsável, contato, meta, custos, taxas, políticas, fotos e documentos reais. Publique uma fotografia autorizada e defina a capa. Prepare documentos com dados desnecessários efetivamente removidos, não apenas cobertos visualmente.
11. **Ativação:** mantenha o site fora da divulgação enquanto realiza a homologação. Após conferir conta recebedora, pagamento e reembolso controlados, selecione Ativa e revise a campanha em celular. Gere o preview de compartilhamento a partir do domínio final.

## Checklist pré-publicação

- [ ] Conteúdo e fotografia representam o animal real, com autorização.
- [ ] Responsável identificada, contato de atendimento e de privacidade funcionando.
- [ ] Diagnóstico e informações médicas conferidos com documentos autorizados.
- [ ] Meta e detalhamento de custos reais; regras de excedente/encerramento preenchidas.
- [ ] Taxas e prazos da conta conferidos e explicados sem prometer saldo bancário.
- [ ] Política de conservação/exclusão revisada pela responsável e procedimento de atendimento definido.
- [ ] Todos os documentos foram inspecionados; comprovantes separados da galeria.
- [ ] Conta recebedora correta; produção e testes usam projetos/credenciais separados.
- [ ] `npm run verify:config -- --production` passa na configuração produtiva.
- [ ] Lint, typecheck, testes e build passam no código publicado.
- [ ] Login autorizado funciona; usuário comum/editor não obtém dados de doadores.
- [ ] Bucket privado; arquivos privados não abrem em janela anônima.
- [ ] RLS e RPCs aplicados; total não pode ser alterado pelo painel.
- [ ] Pix/cartão, pendência, recusa, Webhook repetido e retorno de checkout testados conforme disponibilidade do provedor.
- [ ] Recebimento real de pequeno valor e reembolso conferidos pela responsável.
- [ ] Cron autenticado habilitado e observável; conta do provedor monitorada.
- [ ] HTTPS, domínio canônico, preview social real, robots e sitemap conferidos.
- [ ] Backup/recuperação, recuperação de senha e contatos operacionais definidos.

## Operação financeira

O total apresentado é arrecadação confirmada após reembolsos, e não saldo disponível para saque. Conciliar transações não altera status manualmente: lê novamente o recurso do Mercado Pago. Uma atualização financeira pode refletir atraso de Webhook ou de liberação. Em divergência, consulte a transação e o extrato da conta, confira IDs e ambiente e use a reconciliação administrativa.

O Cron diário processa as doações há mais tempo sem consulta. Aumente frequência/capacidade conforme o volume e observe respostas com falhas. O plano Hobby da Vercel restringe frequência de Cron; horários também podem ter imprecisão. Não prometa confirmação instantânea baseada exclusivamente no agendamento. [Regras oficiais do Cron](https://vercel.com/docs/cron-jobs/manage-cron-jobs).

Para pausar novas doações, selecione **Pausada**. Isso bloqueia novas criações, mas uma cobrança já emitida ainda pode ser paga enquanto válida no provedor; não descarte Webhooks e continue conciliando. **Encerrada** também conserva a prestação de contas. Cancelamento/gestão extraordinária de cobranças já emitidas pode ser feito no painel oficial do Mercado Pago. Não revogue as credenciais enquanto houver cobranças/reembolsos em andamento.

## Custos e capacidade

- **Vercel:** funções, tráfego e execução de tarefas seguem o plano. Uploads limitados a 4 MiB por arquivo para permanecer abaixo do limite de 4,5 MB de requisição. A função de conciliação prevê até 300 s e usa orçamento interno de 220 s; configure Fluid Compute/limite compatível no projeto. [Limites atuais](https://vercel.com/docs/functions/limitations).
- **Supabase:** banco, Auth, armazenamento e tráfego sujeitos a cotas. Free pode pausar projetos de baixa atividade; avalie plano, backups e alertas antes de campanha com divulgação. [Preços](https://supabase.com/pricing) e [pausa de projetos](https://supabase.com/docs/guides/platform/free-project-pausing).
- **Mercado Pago:** taxas e disponibilidade variam pela conta, meio e prazo. Informe as condições reais no painel da campanha. Não há custo inventado ou taxa fixa embutida neste software.
- **Aplicação:** sem serviço adicional de imagens, analytics ou fila paga. Rate limiting usa o PostgreSQL. Painel editorial limitado a 500 registros por categoria; transações têm paginação de 50, CSV de 1.000. Ao crescer, implemente paginação editorial e monitore os limites de consulta do Supabase.

## Privacidade e manutenção

Nenhum rastreador de marketing está incluído. Caso analytics seja adicionado, implemente a avaliação de necessidade e consentimento aplicável antes de ativá-lo. A política publicada reflete a operação implementada e precisa ter responsável/contato/retenção preenchidos; o software não certifica conformidade jurídica.

Os arquivos são privados no bucket. URLs assinadas duram 60 segundos; remoção da publicação impede novos links, mas não revoga retroativamente um link já emitido. A validação e regravação de formatos reduzem riscos de upload; a revisão humana continua necessária para veracidade e ocultação de dados pessoais.

Atualize dependências com revisão do changelog e execute toda a suíte antes de subir. Há um override de `minimatch` no lockfile para a correção de segurança. O lint usa ESLint 9 por compatibilidade com os plugins do Next instalados; revise a migração para a próxima versão quando a matriz de compatibilidade dos plugins permitir.

Logs da aplicação registram códigos/identificadores técnicos sem payloads de doadores. Não habilite logs completos do SDK, do corpo de pagamento ou dos cabeçalhos de autenticação. Use o procedimento de anonimização em `supabase/operations` apenas após verificar o pedido e as obrigações de conservação.
