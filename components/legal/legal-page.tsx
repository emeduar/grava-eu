import Link from "next/link";

const sections = {
  terms: {
    title: "Termos de uso",
    intro: "Estes termos explicam o uso do Grava Eu, que organiza gravações e arquivos enviados em transcrições, resumos, atas e tarefas.",
    items: [
      ["Conta e segurança", "Mantenha seus dados corretos, proteja sua senha e avise o suporte se suspeitar de acesso indevido. Você responde pelo uso da sua conta e das chaves de API criadas nela."],
      ["Gravações e participantes", "Antes de gravar ou enviar uma conversa, obtenha as autorizações necessárias e informe os participantes sobre a gravação e o uso de transcrição e inteligência artificial."],
      ["Revisão humana", "Transcrições e conteúdos gerados por inteligência artificial podem conter erros. Confira nomes, decisões, prazos e responsabilidades antes de compartilhar ou usar como registro oficial."],
      ["Conteúdo e limites", "Envie somente conteúdo que você pode tratar e compartilhar. Limites de duração, armazenamento e retenção dependem do plano exibido na conta."],
      ["Compartilhamento", "Links públicos são acessíveis por quem recebe o endereço até o vencimento ou revogação. Não compartilhe links com pessoas não autorizadas."],
      ["Encerramento", "Você pode exportar os dados disponíveis e solicitar a exclusão da conta pelo Perfil. O encerramento remove os dados vinculados, sujeito às cópias de segurança e obrigações legais aplicáveis."],
    ],
  },
  privacy: {
    title: "Política de privacidade",
    intro: "Esta política descreve os dados tratados pelo Grava Eu e as opções de controle disponíveis na conta.",
    items: [
      ["Dados tratados", "Dados de cadastro e perfil; arquivos de áudio e vídeo enviados; transcrições, resumos, atas e tarefas; informações de uso, registros de auditoria e dados técnicos necessários para proteger e operar o serviço."],
      ["Localização", "A cidade ou localização só é registrada nas novas gravações quando a opção correspondente está ativada no Perfil. Você pode desligá-la a qualquer momento."],
      ["Finalidades", "Os dados são usados para autenticar a conta, armazenar e organizar conversas, transcrever e gerar documentos quando esses recursos estão configurados, cumprir limites do plano, proteger o serviço e atender solicitações do titular."],
      ["Prestadores", "O serviço usa Supabase para autenticação, banco e armazenamento, Vercel para hospedagem e provedores de transcrição ou inteligência artificial quando esses recursos estão configurados. O áudio pode ser enviado ao provedor necessário para executar o recurso solicitado."],
      ["Retenção e compartilhamento", "O plano Gratuito prevê retenção de áudio por 30 dias; os demais planos podem ter prazos diferentes. Links de compartilhamento mostram seu próprio prazo e podem ser revogados. Registros e documentos seguem disponíveis enquanto a conta e o plano permitirem."],
      ["Seus controles", "No Perfil, você pode exportar os dados da conta e iniciar a exclusão da conta. Revogue links compartilhados e chaves de API que não usa. A localização pode ser desligada no Perfil."],
      ["Gravações e IA", "Avise os participantes antes de gravar. A revisão de conteúdo gerado por IA é responsabilidade de quem decide compartilhá-lo ou usá-lo."],
    ],
  },
} as const;

export function LegalPage({ kind }: { kind: "terms" | "privacy" }) {
  const page = sections[kind];
  return (
    <main className="mx-auto max-w-3xl space-y-6 px-4 py-10 sm:px-6">
      <Link href="/" className="text-primary text-sm underline">Grava Eu</Link>
      <h1 className="text-3xl font-semibold tracking-tight">{page.title}</h1>
      <p className="text-muted-foreground">{page.intro}</p>
      <div className="space-y-5">
        {page.items.map(([title, text]) => <section key={title} className="space-y-1"><h2 className="font-semibold">{title}</h2><p className="text-muted-foreground leading-7">{text}</p></section>)}
      </div>
      <p className="text-muted-foreground border-t pt-4 text-sm">Consulte também a <Link className="text-primary underline" href={kind === "terms" ? "/privacidade" : "/termos"}>{kind === "terms" ? "Política de privacidade" : "os Termos de uso"}</Link>.</p>
    </main>
  );
}
