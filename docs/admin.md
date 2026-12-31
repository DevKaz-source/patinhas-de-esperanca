# Administração e mídias

O painel `/admin` exige Supabase Auth e uma linha ativa em `admin_users`. O perfil `owner` lê doadores, exporta CSV e solicita conciliação/reembolso; `editor` administra conteúdos, fotos, atualizações e despesas, sem acesso aos dados individuais dos doadores. Contas não cadastradas em `admin_users` são desconectadas ao tentar entrar. Não há cadastro público administrativo.

1. Configure o Supabase e aplique as migrations indicadas em `database.md`.
2. Crie a conta da responsável em Authentication → Users e autorize o UUID conforme o SQL de bootstrap.
3. Entre em `/admin/login` com e-mail e senha.
4. Complete os campos em **Campanha**, especialmente responsável, contato, história, custos, meta, política de excedentes e privacidade.
5. Envie fotografias reais em **Fotos e documentos**. Insira legenda e descrição acessível, confirme autorização, publique e defina a capa.
6. Configure e teste Mercado Pago antes de selecionar o status **Ativa**.
7. Registre despesas com data e comprovantes; publique atualizações do tratamento.

O owner pode editar os títulos e introduções das seções em **Campanha → Textos das seções do site**, sem alterar código. Campos vazios usam os textos padrão. História, diagnóstico autorizado, responsável e demais dados reais continuam nos campos próprios. Links sociais configurados aparecem no rodapé. O cadastro de apoiadores públicos respeita separadamente a autorização de nome e a de valor; não há lista pública de todos os doadores.

Escolha a finalidade **Documentos veterinários ou comprovantes** ao enviar recibos em imagem. PDFs são classificados assim automaticamente. Fotos com essa finalidade não aparecem na galeria do animal nem podem ser capa. A publicação de qualquer documento, inclusive JPEG/PNG/WebP, exige confirmação de revisão dos dados pessoais.

O dashboard e o gráfico somam apenas pagamentos reais (`live_mode=true`). A listagem e o CSV são limitados ao ambiente configurado no servidor; operações de teste exibem **TESTE** e nunca entram nos totais. Não converta uma doação de teste para produção por SQL.

## Arquivos

O bucket `campaign-media` é privado. O público só recebe links assinados de 60 segundos depois de verificar no banco que a campanha e o arquivo estão publicados e autorizados. Arquivos privados só podem ser vistos por administradores autenticados. URLs já assinadas podem continuar válidas pelos 60 segundos restantes após despublicar.

JPEG, PNG e WebP são decodificados com Sharp, limitados a 40 megapixels/12.000 pixels por dimensão, redimensionados até 2.000×2.000 e regravados em WebP sem EXIF. SVGs, animações e conteúdo incompatível com MIME são rejeitados. PDFs são analisados com pdf-lib, limitados a 50 páginas e rejeitados se contiverem ações, JavaScript, anexos, formulários XFA ou links ativos. PDFs são servidos como download. Ambos têm limite de 4 MiB por arquivo para caber no limite de corpo das funções Vercel. O upload não usa o nome original no caminho público.

**A plataforma não oculta dados pessoais automaticamente.** A responsável deve preparar uma versão realmente expurgada/redigida do documento, conferir o conteúdo antes de publicá-lo e confirmar a revisão. Desenhar um retângulo por cima do texto em PDF pode não remover o texto subjacente: exporte uma versão redigida de fato. A validação de formato não substitui revisão humana nem antivírus corporativo.

Cada envio começa privado. Fotos podem ser ordenadas arrastando ou usando as setas acessíveis pelo teclado. Remova vínculos de despesas e atualizações antes de excluir um arquivo; a capa precisa ser substituída antes de removida.

## Financeiro

Filtros por status, ID da doação/ID do pagamento e datas usam o fuso America/Cuiaba (UTC−04:00). A lista tem páginas de 50 registros. O CSV tem páginas de 1.000 registros, seleção explícita quando necessária, UTF-8 com BOM, valores monetários em centavos e proteção contra fórmulas de planilha. A exportação inclui dados privados e deve ser guardada somente pela responsável autorizada.

O gráfico usa agregação no banco, sem truncar o total financeiro. A conciliação consulta o Mercado Pago. A tela de reembolso mostra o pagamento e o valor exato e exige confirmação antes de enviar a operação. A mesma tentativa reutiliza sua chave de idempotência após falhas de rede. Consulte o status no provedor antes de iniciar uma nova tentativa diferente.

Nenhum editor ou responsável pode confirmar pagamentos por edição de campo. As tabelas financeiras são atualizadas apenas pela integração validada no backend. Alterações editoriais, despesas e operações financeiras relevantes são auditadas. Não registre dados sensíveis no campo livre das atualizações ou despesas.

## Limites operacionais

O painel editorial carrega até 500 mídias, 500 atualizações e 500 despesas por campanha, suficiente para a campanha individual prevista. Antes de ultrapassar esse volume, implemente paginação editorial. Doações e CSV já são paginados. A administração usa sessão por cookies, proteção de origem e limites persistidos no banco. A autenticação de dois fatores não está exposta no painel desta versão. Siga a [homologação de segurança](security-hardening.md) antes de habilitar operações financeiras reais.

Documentação oficial consultada: [login com senha](https://supabase.com/docs/reference/javascript/auth-signinwithpassword), [logout](https://supabase.com/docs/reference/javascript/auth-signout), [URLs assinadas e download](https://supabase.com/docs/reference/javascript/file-buckets-createsignedurl), [buckets privados](https://supabase.com/docs/guides/storage/buckets/fundamentals).
