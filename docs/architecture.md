# Arquitetura

Uma campanha por implantação. Next.js serve páginas e APIs no mesmo domínio; Supabase mantém PostgreSQL, autenticação e arquivos; Mercado Pago mantém o processamento financeiro. Não há armazenamento de cartões nem repasse intermediário.

```mermaid
flowchart LR
  V[Visitante] --> N[Next.js / Vercel]
  A[Administradora] --> N
  N --> P[PostgreSQL com RLS]
  N --> S[Supabase Storage privado]
  N --> U[Supabase Auth]
  N --> M[Mercado Pago]
  M --> W[Webhook assinado]
  W --> N
```

## Limites de confiança

- Conteúdo público é consultado com chave publishable/anon e RLS. Rascunhos e dados de doadores não são expostos.
- O painel usa sessão Supabase validada no servidor e permissões `owner`/`editor`. A chave de serviço nunca é enviada ao navegador.
- Mutações autenticadas exigem origem esperada e limite de requisições persistido em PostgreSQL. Webhooks e Cron usam autenticação própria.
- Uploads são limitados, validados e reprocessados. O bucket é privado; a rota de mídia verifica publicação ou autorização administrativa antes de gerar uma URL assinada de curta duração.
- Valores monetários são inteiros em centavos. O conteúdo editorial não contém receita manualmente editável.

## Fluxo financeiro

1. O navegador cria uma chave de idempotência e um segredo privado de acompanhamento. O segredo fica em `sessionStorage`; somente seu hash é persistido.
2. O backend valida dados, conta recebedora, ambiente e campanha ativa. Cria a doação e obtém uma cobrança Pix ou preferência de Checkout Pro oficial.
3. O retorno do navegador é apenas navegação. Webhook assinado, consulta privada ou Cron recuperam o pagamento diretamente do provedor.
4. Valor, moeda, conta, ambiente e referência externa precisam corresponder à doação. `apply_provider_payment` grava o estado com bloqueio transacional, ordenação temporal e auditoria.
5. `campaign_totals` soma pagamentos aprovados de produção descontando reembolsos; mediação e chargeback não somam. Taxas são apresentadas separadamente.
6. Reembolsos têm operação idempotente persistida. A receita só muda após nova consulta ao recurso oficial de pagamento.

Pix e Checkout Pro podem ficar indisponíveis por configuração ou capacidade da conta. Nesses casos a interface explica a indisponibilidade; não existe confirmação local substituindo o provedor.

## Dados

| Entidade                        | Finalidade                                                             |
| ------------------------------- | ---------------------------------------------------------------------- |
| `campaigns`                     | Conteúdo, meta, responsável, custos e políticas                        |
| `campaign_media`                | Imagens/documentos, finalidade, revisão, ordem e capa                  |
| `campaign_updates`              | Publicações e fotografia vinculada                                     |
| `expenses`, `expense_documents` | Despesas e comprovantes autorizados                                    |
| `donations`                     | Intenção, consentimentos, ambiente e segredo de acompanhamento em hash |
| `payment_transactions`          | Estado financeiro consultado do Mercado Pago                           |
| `refund_operations`             | Idempotência, reservas e estado separado da devolução                  |
| `payment_webhook_queue`         | IDs de Webhooks autenticados, isolados por ambiente, para retentativa  |
| `admin_users`                   | Lista explícita de usuários autorizados e papéis                       |
| `audit_logs`                    | Histórico editorial, financeiro e de exportação                        |
| `site_settings`                 | Textos públicos e configurações restritas                              |
| `private.rate_limits`           | Limitação de requisições entre instâncias                              |

Os arquivos de `supabase/migrations` são a fonte de verdade para colunas, índices, constraints, funções e políticas. Veja [database.md](database.md) para configuração e [payments.md](payments.md) para detalhes do processador.

## Escopo operacional

Sem credenciais ou conteúdo publicado, o site apresenta um estado de preparação com doações bloqueadas. Falha de consulta produz indisponibilidade explícita. Valores, fotos e documentos de exemplo existem somente nos testes automatizados.

O agendamento diário é uma recuperação adicional de notificações perdidas; o volume pode exigir maior frequência/capacidade. O painel editorial carrega até 500 itens por categoria e o CSV até 1.000 transações por página. A fila de notificações é persistida no PostgreSQL; não há serviço de fila externo, analytics, serviço de email próprio nem dependência adicional paga. Veja [deploy.md](deploy.md) para operação, limites e manutenção.

## Recuperação financeira

Checkout Pro guarda separadamente o lease da criação e o primeiro ponto em que o POST pode ter sido enviado. A verificação do recebedor e a busca de preferências ocorrem antes desse marco. Depois de interrupção em envio incerto, somente uma preferência encontrada pela referência e pelo recebedor pode ser reaproveitada; não se presume que a Preferences API deduplica uma nova criação. Uma falha entre marcar o envio no banco e iniciar o POST também é tratada como incerta.

Reembolsos serializam reservas por pagamento no mesmo advisory lock da conciliação. A decisão subtrai o total já reembolsado confirmado e os pedidos não refletidos. IDs e valores exatos em uma leitura financeira atualizada ou rejeição final comprovada são necessários para liberar a reserva. O estado do pedido não altera o saldo por si só. A conciliação não associa devoluções por semelhança de valor.

Webhooks autenticados guardam só o ID do pagamento, ambiente e metadados da fila antes do HTTP 200. O tratamento imediato após a resposta e a tentativa agendada consultam o recurso oficial; a versão do recibo impede um trabalhador de apagar uma notificação mais recente. Duplicatas de pagamento confirmadas para uma mesma intenção são sinalizadas na auditoria, não descartadas automaticamente do total.
