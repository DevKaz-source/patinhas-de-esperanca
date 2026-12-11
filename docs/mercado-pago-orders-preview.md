# Checkout Pro Orders — homologação do Patinhas

O modo Orders é selecionado por `MERCADOPAGO_CHECKOUT_API=orders`; sem essa
variável, o fluxo anterior continua inalterado. A implementação desta etapa
recusa ambiente de produção e IDs de order que não sejam de teste. Para tokens
`APP_USR-` (também usados nas credenciais de teste oficiais), verifica antes
da transação se a conta autenticada tem o ID esperado, pertence ao Brasil e
está marcada pelo provedor como `test_user`. Não use credenciais reais para contornar uma eventual rejeição do
sandbox. O schema do banco é reaproveitado: `provider_preference_id` contém o ID
da sessão de checkout, que nesta variante é o ID de Orders. Não há migração.

## Configuração (somente Preview da branch devkaz/patinhas-saneamento)

- Preserve as variáveis existentes do Supabase e o domínio fixo da branch.
- `MERCADOPAGO_CHECKOUT_API=orders` e `MERCADOPAGO_ENVIRONMENT=test`.
- Cadastre como **Sensitive** `MERCADOPAGO_ACCESS_TOKEN` (credencial de teste da
  aplicação Orders) e `MERCADOPAGO_WEBHOOK_SECRET` (assinatura de teste).
- `MERCADOPAGO_COLLECTOR_ID`: ID numérico do vendedor que a API retorna para
  as credenciais utilizadas. Mantenha Pix direto desativado no primeiro teste.
- No Mercado Pago, configure notificações de teste de **Orders** para a rota
  `/api/webhooks/mercadopago` no domínio da homologação. Uma Vercel Preview
  protegida por login não recebe o webhook diretamente: confirme o acesso
  externo do provedor por uma via de homologação autorizada, sem desligar a
  proteção do restante da aplicação e sem expor segredos em links públicos.
- Faça novo deploy de Preview depois de salvar. Use os dados de teste oficiais.

Valide: abrir checkout a partir da tela de doação; retorno pendente não deve
contabilizar doação; pagamento de teste aprovado deve bater recebedor, referência
e valor na consulta do servidor; repetir notificação não deve duplicar saldo;
conciliação deve funcionar sem depender do redirect; verificar reembolso de
teste e reflexo no painel. Confira inclusive recusas/timeout. Um POST de criação
com resultado incerto fica retido para conciliação, sem criar uma segunda order
automaticamente. A consulta de order não fornece taxas líquidas de liquidação;
este modo não está pronto para contabilização em produção.

Fontes: [criar order](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-orders/create-order),
[webhooks Orders](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-orders/notifications),
[status](https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-orders/payment-management/status/order-status)
e [reembolso](https://www.mercadopago.com.br/developers/pt/reference/online-payments/checkout-pro/refund-order/post).

## Receptor isolado de teste

A função `patinhas-orders-test` é hospedada apenas no Supabase de homologação.
Ela não concede acesso à Vercel e não usa o token de pagamento. Recebe apenas
POST de Orders de teste, autentica a assinatura HMAC antes de ler o JSON e grava
somente a order de teste na fila privada. Configure
`PATINHAS_MP_TEST_WEBHOOK_SECRET` nos segredos da função, nunca no repositório.
A ID sintética `ORDTST00000000000000000000000000` permite validar pelo simulador
oficial sem gravar uma order fictícia. A versão Preview continua privada.
O receptor apenas enfileira; a conciliação consulta o provedor de forma
independente. A execução automática da conciliação não é garantida em Preview.

### Confirmação automática da aprovação (somente homologação)

O receptor isolado guarda o webhook antes de tentar atualizar a doação. No
projeto Supabase de homologação, configure `PATINHAS_MP_TEST_ACCESS_TOKEN` e
`PATINHAS_MP_TEST_COLLECTOR_ID` como secrets da Edge Function. Não use
credenciais de produção. Com os dois configurados, a própria função confirma
aprovações integrais, consultando a Orders API com a identidade do vendedor de
teste e conferindo pedido, valor, moeda e doação registrada. Falhas retornam
503 e mantêm o recibo na fila para retentativa. Estados não contemplados ficam
na fila para a rotina de conciliação geral; o simulador continua sem escrever.

Prova de integração: em um novo pedido de teste, não abra a página de retorno.
Confirme que a notificação chegou e que a doação passou de pendente a aprovada
(`live_mode=false`). Não trate o teste local como comprovação do provedor.
