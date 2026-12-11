# Mercado Pago: configuração e homologação

## Integração entregue

O backend usa o SDK oficial `mercadopago` instalado no lockfile. O fluxo hospedado é **Checkout Pro via Preferences API**. O Pix individual usa **Payments API**, que permanece suportada com correções de segurança/estabilidade; a documentação recomenda Orders API para novos recursos. A escolha de Payments mantém o mesmo recurso financeiro consultado pelos pagamentos do Checkout Pro, com reconciliação e reembolsos comuns. A aplicação não usa endpoints de Orders nem mistura seus status com Payments.

Referências oficiais: [Checkout Pro/Preferences](https://www.mercadopago.com.br/developers/pt/reference/online-payments/checkout-pro-preferences/overview), [situação da Payments API](https://www.mercadopago.com.br/developers/pt/docs/checkout-api-payments/overview), [Pix via Payments](https://www.mercadopago.com.br/developers/pt/docs/checkout-api-payments/integration-configuration/integrate-pix).

Mantenha `MERCADOPAGO_PIX_ENABLED=false` até verificar a habilitação da conta para Pix direto. Nesse caso, o checkout hospedado permite cartão e os meios compatíveis oferecidos pelo provedor, inclusive Pix quando disponível; não há QR Code estático ou cobrança simulada como alternativa. Com Pix direto habilitado, o visitante pode escolher QR Code individual no site ou checkout para cartão/carteira. A disponibilidade final pertence ao Mercado Pago.

## Variáveis

| Variável                     | Conteúdo                                                                |
| ---------------------------- | ----------------------------------------------------------------------- |
| `MERCADOPAGO_ACCESS_TOKEN`   | Access Token backend da aplicação/conta correspondente ao ambiente      |
| `MERCADOPAGO_WEBHOOK_SECRET` | Assinatura secreta de Webhooks da aplicação                             |
| `MERCADOPAGO_COLLECTOR_ID`   | ID numérico da conta recebedora autorizada                              |
| `MERCADOPAGO_ENVIRONMENT`    | `test` ou `production`; não inferido pelo prefixo do token              |
| `MERCADOPAGO_PIX_ENABLED`    | `true` somente depois de habilitar e verificar Pix direto               |
| `NEXT_PUBLIC_SITE_URL`       | Origem HTTPS pública final, sem caminho/query, ex.: domínio da campanha |
| `CRON_SECRET`                | Segredo aleatório de pelo menos 32 caracteres                           |
| `RECONCILE_BATCH_SIZE`       | 25–250 registros por execução; padrão 100, limitado também pelo tempo   |

Supabase deve estar configurado com chave de serviço apenas no backend. Não existe chave privada no frontend. A criação consulta `/users/me` pelo SDK e exige que o ID recebedor seja o configurado e a conta seja brasileira (`MLB`). A confirmação também confere `collector_id`, moeda BRL, valor em centavos, ambiente e `external_reference` da doação. Os documentos da conta e sua legitimidade precisam ser conferidos pela responsável.

## Configurar Webhooks

1. No Mercado Pago Developers, entre na conta legitimamente autorizada e crie/selecione a aplicação compatível com Checkout Pro/Payments.
2. Em Webhooks, configure a URL HTTPS `https://SEU-DOMINIO/api/webhooks/mercadopago`, no ambiente correspondente, e selecione **Pagamentos**.
3. Salve, copie a assinatura secreta para `MERCADOPAGO_WEBHOOK_SECRET` no ambiente de hospedagem e faça novo deploy.
4. Confirme acesso público à rota; autenticação de Preview da Vercel pode bloquear chamadas do provedor. Use um domínio de homologação HTTPS acessível, sem conectar dados de produção.
5. Gere um pagamento pela aplicação e verifique no painel do provedor a entrega HTTP 200. Uma simulação com ID inexistente não comprova o fluxo financeiro completo.

A rota requer `x-signature`, `x-request-id` e `data.id` na query, confronta o ID do corpo com o ID assinado e usa `WebhookSignatureValidator` oficial. O timestamp aceita segundos ou milissegundos e janela de 15 minutos. Notificações repetidas/antigas não duplicam receita; o SQL protege contra regressão e associação a outra doação. A rota consulta o recurso oficial antes de aplicar status. Notificações legítimas de outros pagamentos da mesma conta são ignoradas quando não pertencem à campanha. Não use IPN não assinado. [Configuração oficial de Webhooks](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-preferences/payment-notifications).

## Testar sem dinheiro real

1. Use um projeto Supabase **exclusivo de testes**, aplique todas as migrations, configure um domínio HTTPS de homologação e cadastre sua conta administrativa.
2. Use as credenciais de teste oferecidas pela aplicação e uma conta compradora de teste distinta da vendedora. Tokens de teste podem começar com `APP_USR`; o código usa o ambiente explicitamente configurado e valida `live_mode`. Não determine o ambiente pelo prefixo.
3. Configure `MERCADOPAGO_ENVIRONMENT=test`. O site identifica o ambiente. Pagamentos de teste podem ser consultados individualmente e no painel, mas ficam fora dos totais públicos.
4. No checkout hospedado, utilize os cartões e cenários da [documentação oficial de compras de teste](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-preferences/integration-test/test-purchases): aprovação (`APRO`), pendência (`CONT`) e recusa (`OTHE`), conforme as instruções vigentes do provedor. Nunca informe um cartão real em teste.
5. Para Pix, confirme a possibilidade de geração com as credenciais da conta. QR Code gerado não comprova pagamento. Alguns fluxos offline de teste permanecem pendentes; não transfira dinheiro real para um QR de teste. O comportamento da Orders API não deve ser presumido para Payments.
6. Faça os cenários da matriz abaixo. Confira os resultados no painel do Mercado Pago e na aplicação, não apenas a URL de retorno.

Referência de contas: [Contas de teste](https://www.mercadopago.com.br/developers/en/docs/checkout-pro-preferences/test-accounts).

## Matriz de homologação

| Cenário                                                         | Resultado esperado                                                             |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Valor inválido, fracionário em centavos ou fora de R$ 1–100.000 | Rejeição no servidor                                                           |
| Pix criado                                                      | ID próprio, QR/copia e cola do provedor, expiração, status pendente            |
| Mesma solicitação reenviada                                     | Mesmo identificador/cobrança; não criar receita duplicada                      |
| Checkout criado                                                 | Redirecionamento HTTPS oficial; nenhum dado de cartão no site                  |
| Retorno com `status=approved` adulterado                        | Não confirmar sem consulta autorizada ao provedor                              |
| Token de consulta incorreto                                     | Não revelar a doação                                                           |
| Pagamento aprovado                                              | Só confirmar depois de GET ao recurso; valores de teste não somam publicamente |
| Webhook inválido ou corpo/ID divergente                         | HTTP 401, sem alteração financeira                                             |
| Webhook repetido e fora de ordem                                | Uma transação, sem duplicar ou regredir o total                                |
| Webhook indisponível                                            | Conciliação manual, consulta privada ou Cron recuperam status                  |
| Reembolso parcial                                               | Total aprovado reduzido exatamente pelo valor confirmado como reembolsado      |
| Reembolso total/chargeback                                      | Contribuição deixa de compor arrecadação                                       |
| Consentimentos desmarcados                                      | Nenhum nome/valor individual público                                           |

## Conciliação e reembolso

O owner pode reconciliar uma doação no painel e solicitar reembolso integral ou parcial para um pagamento aprovado específico. Em falha de rede, abra **Ver operações pendentes de reembolso** e retome a operação original, inclusive em outro navegador. Se já existe ID de devolução, a retomada faz somente consulta. Um envio sem ID reaproveita a chave original apenas durante a janela conservadora de 15 minutos da aplicação, respeitando a espera entre tentativas. Essa janela não é uma garantia documentada do provedor; valide-a no sandbox. Depois desse prazo, não faça outro reembolso: confira a devolução no provedor, preserve a reserva e encaminhe para conciliação manual. O montante só muda depois de consultar o pagamento no provedor. A aprovação do reembolso pode depender de saldo, prazo e regras da conta. [Reembolsos Checkout Pro](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-preferences/additional-settings/refunds-and-cancellations) e [reembolso Pix](https://www.mercadopago.com.br/developers/pt/docs/checkout-api-payments/payment-management/cancellations-and-refunds/refund-pix).

`GET /api/cron/reconcile` exige `Authorization: Bearer <CRON_SECRET>`. O arquivo Vercel agenda às **08:00 UTC (04:00 em Cuiabá)**, uma vez por dia. Cada execução revisita registros mais antigos no ambiente atual, incluindo aprovados, para recuperar reembolsos/chargebacks. Falhas também avançam na fila para não bloquear os demais. O limite padrão é 100 registros e 220 segundos de orçamento; confira no retorno `reconciled`, `failed`, `refundsUnresolved`, `selected` e `webhooks.oldest_selected_at`. O processamento da fila ocorre antes desse lote; a conciliação de reembolsos consulta IDs conhecidos e não emite POSTs. Se a fila crescer mais rápido que a capacidade, aumente a frequência em um plano/agendador apropriado. Não confie exclusivamente no Cron: monitore falhas de Webhooks e compare com os relatórios da conta.

## Produção

Crie um Supabase de produção vazio, aplique migrations e cadastre **somente conteúdo real**. Use as credenciais produtivas e `MERCADOPAGO_ENVIRONMENT=production`; confira o recebedor. Não migre doações de teste nem execute SQL para promover transações a confirmadas. Mesmo no mesmo banco, a coluna de ambiente e `metadata.live_mode` protegem a agregação, mas a separação física reduz erros operacionais.

A responsável deverá executar uma contribuição real de pequeno valor, verificar o recebimento na conta correta, confirmar o Webhook e fazer um reembolso controlado antes de divulgar. Isso movimenta dinheiro e pode envolver taxas: a execução deve ser feita pela pessoa autorizada. **Essa validação real não foi realizada nesta entrega**, pois as credenciais e contas não foram fornecidas.

## Limitações deliberadas

- A chave privada de acompanhamento fica em `sessionStorage`; outro navegador/dispositivo não acessa automaticamente o status. A responsável pode localizar o ID no painel.
- Se uma criação de preferência tem resposta incerta, o backend busca a preferência existente antes de repetir. Na ausência de confirmação, falha de forma conservadora até resolução/expiração; não cria preferências adicionais automaticamente.
- Não existe coleta de dados de cartão, marketplace, split, repasse oculto nem recibo fiscal.
- Chargebacks são refletidos pela consulta ao pagamento; a apresentação de contestação/documentos ao Mercado Pago é gerenciada no painel oficial da conta.

### Prévia versus operação

Mantenha a prévia inativa e use um projeto Supabase independente, credenciais Mercado Pago de teste e recebedor sandbox, caso essas contas sejam autorizadas. Antes de abrir doações, comprove: tempo entre notificação e HTTP 200, busca da preferência após resposta perdida, reentregas com assinatura e timestamps, leitura do ID da devolução no pagamento, isolamento de Auth/Storage por ambiente e atraso da fila. O evento de auditoria `multiple_approved_payments` pede comparação dos IDs no painel e no provedor; não autoriza devolução automática. Não apague registros nem altere o total à mão. Referências: [Preferences API](https://www.mercadopago.com.br/developers/pt/reference/online-payments/checkout-pro-orders/overview), [idempotência no endpoint de reembolsos](https://www.mercadopago.com.br/developers/pt/reference/online-payments/checkout-pro-preferences/create-refund/post) e [Webhooks](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro/additional-content/notifications/webhooks).
