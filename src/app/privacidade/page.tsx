import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { getPublicCampaign } from "@/lib/public-data";
import { SiteHeader, SiteFooter } from "@/components/site-header";
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Política de privacidade",
  alternates: { canonical: "/privacidade" },
};
export default async function Privacidade() {
  const { campaign: c, configured } = await getPublicCampaign();
  const contact = c.privacy_contact || c.contact_email;
  return (
    <>
      <SiteHeader name={c.name} />
      <main id="conteudo" className="article-page">
        <Link
          href="/"
          className="mb-8 inline-flex items-center gap-2 text-xs text-muted-foreground"
        >
          <ArrowLeft size={14} /> Voltar à campanha
        </Link>
        <p className="eyebrow mb-5 text-[#5f744a]">Respeito em cada detalhe</p>
        <h1>Política de privacidade</h1>
        <p>Esta página explica o tratamento de dados no site {c.name}.</p>
        {!configured && (
          <p className="my-6 rounded-xl border border-border bg-secondary p-5 text-sm">
            Campanha em configuração. A identificação da responsável, o contato
            e os prazos de conservação devem ser preenchidos e revisados antes
            da abertura das doações.
          </p>
        )}
        <h2>Quem é responsável</h2>
        <p>
          {c.guardian_name ||
            "A responsável pela campanha será identificada antes da publicação."}
          {contact && (
            <>
              {" "}
              Para assuntos de privacidade:{" "}
              <a className="text-link" href={`mailto:${contact}`}>
                {contact}
              </a>
              .
            </>
          )}
        </p>
        <h2>Dados tratados e finalidades</h2>
        <p>
          Para iniciar e acompanhar uma doação, tratamos o valor, o método
          escolhido, identificadores de transação, datas, status e, quando
          necessário, o e-mail do pagador. O CPF exigido na geração de Pix é
          encaminhado ao Mercado Pago e não é gravado no banco desta aplicação.
          Os dados de cartão são preenchidos exclusivamente no ambiente do
          Mercado Pago.
        </p>
        <p className="mt-3">
          O nome é opcional e só poderá ser apresentado publicamente quando você
          autorizar. A divulgação do valor individual também depende de
          autorização específica. Doações anônimas não exibem o nome do doador
          ao público. O processamento do pagamento ainda exige os dados
          solicitados pelo provedor.
        </p>
        <p className="mt-3">
          As informações financeiras permitem processar a contribuição,
          reconciliar pagamentos, prevenir fraudes, prestar contas e atender
          obrigações aplicáveis. A autorização para publicidade do nome e do
          valor é separada do processamento da doação e pode ser revogada.
        </p>
        <h2>Armazenamento no navegador e segurança</h2>
        <p>
          Guardamos temporariamente na sessão do navegador uma chave aleatória
          para consultar o seu pagamento e evitar cobranças duplicadas. Ela não
          deve ser compartilhada. O painel administrativo utiliza cookies
          necessários à autenticação. O controle de frequência das requisições
          usa identificadores transformados em hash e registros temporários.
        </p>
        <p className="mt-3">
          A aplicação não inclui rastreadores publicitários, pixels de redes
          sociais ou analytics por padrão. Os botões de compartilhamento somente
          abrem o serviço escolhido quando você clica neles. A política do
          serviço externo passa a se aplicar nesse ambiente.
        </p>
        <h2>Com quem os dados são compartilhados</h2>
        <p>
          Mercado Pago processa os pagamentos; Supabase fornece autenticação,
          banco e armazenamento; o provedor de hospedagem executa o site e pode
          manter registros técnicos. A localização de processamento depende das
          regiões e das condições contratadas pela responsável. Esses serviços
          mantêm seus próprios termos e políticas.
        </p>
        <p className="mt-3">
          O acesso administrativo é limitado a usuários autorizados. Informações
          de doadores, chaves privadas e tabelas de transações não são
          disponibilizadas para consulta pública.
        </p>
        <h2>Prazo de conservação e exclusão</h2>
        <p className="whitespace-pre-line">
          {c.privacy_retention ||
            "O prazo específico de conservação e o procedimento de exclusão serão definidos e publicados pela responsável antes da abertura das doações."}
        </p>
        <p className="mt-3">
          Pedidos de exclusão serão avaliados considerando a finalidade do
          tratamento e eventuais obrigações de conservação. Os dados técnicos e
          registros mantidos pelos provedores seguem também suas políticas
          próprias.
        </p>
        <h2>Seus direitos e contato</h2>
        <p>
          Você pode solicitar informações sobre o tratamento, acesso e correção
          dos seus dados, revogação de autorização de publicidade e, quando
          aplicável, exclusão ou anonimização. Entre em contato com a
          responsável, informando o identificador da doação. Não envie números
          de cartão ou senhas. A responsável poderá solicitar informações
          proporcionais para verificar a identidade e proteger os dados.
        </p>
        {contact && (
          <p className="mt-3">
            <a
              className="text-link"
              href={`mailto:${contact}?subject=Solicitação%20sobre%20dados%20pessoais`}
            >
              {contact}
            </a>
          </p>
        )}
        <p className="mt-3">
          Consulte também as orientações da{" "}
          <a
            href="https://www.gov.br/anpd/pt-br/assuntos/titular-de-dados/direito-dos-titulares"
            target="_blank"
            rel="noopener noreferrer"
            className="text-link"
          >
            Autoridade Nacional de Proteção de Dados
          </a>
          .
        </p>
        <h2>Fotografias e documentos</h2>
        <p>
          Fotos e documentos dependem de autorização antes da divulgação. A
          responsável deve ocultar informações pessoais desnecessárias dos
          documentos e revisar cada arquivo. A autorização de publicação pode
          ser retirada no painel, que interrompe novos acessos; links
          temporários já emitidos podem permanecer válidos por alguns minutos.
        </p>
        <h2>Alterações nesta política</h2>
        <p>
          A responsável pode atualizar as informações de tratamento. Mudanças
          que exijam nova autorização deverão ser apresentadas antes do uso dos
          dados para a nova finalidade.
        </p>
      </main>
      <SiteFooter name={c.name} email={c.contact_email} />
    </>
  );
}
