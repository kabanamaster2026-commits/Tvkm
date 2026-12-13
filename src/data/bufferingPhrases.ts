// 1000 frases engraçadas em Português de Portugal (PT-PT) para o ecrã de carregamento (buffering)

const CURATED_PT_PHRASES: string[] = [
  'Está a carregar, tem calma, está quase!',
  'Respira fundo, as pipocas ainda estão quentes!',
  'O nosso hamster do servidor está a pedalar mais depressa, aguenta só um segundo!',
  'A convencer os pixéis a entrarem em fila indiana...',
  'Paciência é uma virtude, e o filme vai compensar!',
  'A esticar a passadeira vermelha para o vídeo entrar!',
  'Calma, isto não é o SNS — já vai atender!',
  'A dar uns toques no router para ver se o vídeo acorda!',
  'Aproveita para ir buscar uma bebida fresca, já começa!',
  'Estamos a negociar com os servidores... eles são teimosos, mas nós ganhamos!',
  'A pentear as legendas para ficarem impecáveis!',
  'Quase lá! Faltam só meia dúzia de bytes preguiçosos!',
  'A aquecer os motores do cinema em casa!',
  'O sinal veio de comboio da Linha de Sintra, mas já está a chegar à estação!',
  'Calma, nem tudo na vida é instantâneo — menos o café expresso!',
  'A alinhar os astros e os quadros por segundo...',
  'Se olhares fixamente para a rodinha, ela gira mais depressa. Ou não.',
  'O vídeo foi ali atar os atacadores e já volta!',
  'A tirar o pó da película cinematográfica...',
  'A sincronizar a banda sonora com a tua boa disposição!',
  'Quase pronto! Mais rápido do que escolher o que jantar à sexta-feira!',
  'A acordar os satélites que estavam na sesta!',
  'Espera só um bocadinho, o realizador ainda está a gritar «Corta!»',
  'A pôr a fibra ótica a correr a 200 à hora!',
  'Já chega, já chega... ouve-se o motor a roncar!',
  'A preparar a sessão sem intervalos chatos!',
  'Se fosse fácil, toda a gente fazia cinema em casa!',
  'Os bits estão a tomar uma bica antes de entrar em cena!',
  'Não mudes de canal, o melhor está mesmo a aparecer!',
  'A fazer alongamentos digitais antes do primeiro plano!',
  'Isto está a ficar tão bom que até o ecrã está nervoso!',
  'A passar a ferro os últimos megabytes...',
  'O filme deu um salto ao café da esquina, mas já está de regresso!',
  'Aguenta firme, comandante do comando!',
  'A dar corda ao projector antigo do cinema São Jorge!',
  'Calma, que Roma e Pavia não se carregaram num segundo!',
  'A verificar se todas as legendas sabem escrever português direito!',
  'Quase a abrir as cortinas... prepara os aplausos!',
  'Os bytes apanharam trânsito na Ponte 25 de Abril, mas já passaram as portagens!',
  'A encher o balde de pipocas virtuais até acima!',
  'Um segundo para os píxeis vestirem o fato de gala!',
  'A desligar as distrações do mundo lá fora... queres mais cinema?',
  'Já cheira a estreia mundial na tua sala!',
  'Põe-te confortável no sofá, a magia vai começar!',
  'A convencer o áudio e a imagem a darem as mãos!',
  'Mais um piscar de olhos e entramos no filme!',
  'Os duendes do streaming estão a limpar a lente da câmara!',
  'Se carregasse mais depressa, partia o comando!',
  'A preparar a iluminação ambiente da tua televisão!',
  'Sem pressas, o protagonista ainda está a fazer a maquilhagem!',
  'Já falta pouco! Mais rápido que uma fila nos Correios!',
  'A sintonizar a frequência certa para uma noite perfeita!',
  'Os servidores estão a dar tudo por tudo — força nisso!',
  'Um instante, estamos a escolher a melhor poltrona para ti!',
  'O vídeo está no último sprint da meta!',
  'Respira, sorri e prepara-te para o espetáculo!',
  'A arrumar a casa antes dos créditos iniciais!',
  'Quase pronto para transformar a sala num cinema IMAX!',
  'Os pixéis estão a fazer a chamada de presença — presentes!',
  'Mais rápido que um pastel de nata a sair do forno!',
  'A ajustar o foco da câmara para não perderes nada!',
  'Está quase! Até a almofada do sofá já se ajeitou!',
  'A empurrar o stream pela ladeira abaixo para ganhar balanço!',
  'Calma, não é preguiça — é preparação artística!',
  'A ligar os cabos imaginários com fita-cola de cinema!',
  'Prepara os óculos, que a nitidez vai chegar em força!',
  'A dar o último lustro aos fotogramas!',
  'O projector aqueceu, a sala escureceu... aí vai disto!',
  'Se esperaresses tanto pelo autocarro já tinhas perdido a paciência, aqui vale a pena!',
  'A reunir o elenco todo dentro da tua televisão!',
  'Já está a cheirar a pipocas doces e salgadas!',
  'Um segundinho, o diretor de fotografia pediu mais contraste!',
  'Os dados vêm de boleia numa gaivota do Tejo, mas já estão à janela!',
  'A polir o som surround para os vizinhos ficarem com inveja!',
  'Está quentinho, acabou de sair da nuvem!',
  'Calma, que o melhor ainda está para começar!',
  'A dar gás à internet para atravessar o Atlântico sem molhar os pés!',
  'Mais rápido que o «já vou!» de domingo de manhã!',
  'O buffer está quase cheio — é só abrir a torneira!',
  'A pedir autorização ao sofá para desligar a realidade!',
  'O cinema chegou à tua morada, só falta assinar a encomenda!',
  'Um instante para alinhar o som com os lábios dos atores!',
  'Os megabytes acabaram de passar a meta volante!',
  'Tão perto que já consigo ouvir a música de abertura!',
  'Não pisques agora que isto vai arrancar em grande!',
  'A dar música aos cabos de rede para trabalharem mais felizes!',
  'Prometemos que ninguém vai estragar o final enquanto carrega!',
  'A medir a temperatura do Wi-Fi... está ótimo, vamos embora!',
  'Só mais um empurrãozinho e já estás dentro da história!',
  'O guarda-roupa está pronto, as luzes estão ligadas... ação quase!',
  'Está a carregar com carinho, à moda portuguesa!',
  'A carregar o talento todo numa só ligação!',
  'Já falta menos tempo do que demora a ferver a água para o chá!',
  'A guardar o teu lugar na primeira fila sem ninguém à frente!',
  'O estagiário bebeu outro café — agora é que isto vai voar!',
  'Os pacotes de vídeo apanharam onda verde nos semáforos!',
  'A carregar os segredos do guião sem dar spoilers!',
  'Prepara-te: 3, 2, 1... quase!',
  'Isto vai arrancar com tanta força que até o comando treme!',
  'A finalizar os últimos pormenores da nossa sessão privada!',
];

const SUJEITOS = [
  'O nosso hamster do servidor',
  'O técnico invisível das pipocas',
  'A equipa dos pixéis',
  'O carteiro da fibra ótica',
  'O operador de câmara virtual',
  'O maestro das legendas',
  'O estagiário do streaming',
  'A brigada dos megabytes',
  'O projector do cinema lá de casa',
  'O satélite mais rápido do bairro',
  'O revisor de português de serviço',
  'O motorista dos pacotes de vídeo',
  'O assistente de realização',
  'O afinador da banda sonora',
  'O porteiro da sala escura',
  'O padeiro das pipocas frescas',
  'O maquinista do expresso digital',
  'O guarda da passadeira vermelha',
  'O diretor de iluminação do sofá',
  'O campeão da velocidade de rede',
];

const ACCOES = [
  'está a dar gás ao sinal',
  'anda a pentear os últimos fotogramas',
  'está a passar a ponte sem portagens',
  'acaba de tomar uma bica rápida',
  'está a alinhar o som e a imagem ao milímetro',
  'anda a varrer a linha para não haver soluços',
  'está a convencer o vídeo a entrar sem bater à porta',
  'acabou de abrir a cortina de veludo',
  'está a aquecer as colunas da sala',
  'anda a empurrar os bytes pela descida abaixo',
  'está a dar o último retoque nas legendas',
  'acaba de carregar o tanque de nitidez',
  'está a apagar as luzes da sala',
  'anda a escolher o melhor ângulo de câmara',
  'está a dar corda ao relógio da estreia',
  'acabou de estacionar a carrinha do cinema',
  'está a dar brilho aos detalhes do ecrã',
  'anda a preparar a entrada triunfal da história',
  'está a testar o tapete vermelho',
  'acaba de assinar a guia de entrega do filme',
];

const FINAIS = [
  '— tem calma, está quase!',
  'para que possas ver tudo sem pausas.',
  'enquanto ajeitas a manta no sofá!',
  'antes mesmo das pipocas arrefecerem!',
  'e já vai arrancar em grande estilo.',
  'num piscar de olhos está no ecrã!',
  'para uma sessão digna de primeira fila.',
  'com todo o conforto que mereces.',
  'sem anúncios chatos pelo meio!',
  '— aguenta só mais dois segundos!',
];

const EXTRA_TEMPLATES: Array<(n: number) => string> = [
  (n) => `Contagem de pixéis afinada: já passaram ${n * 17} mil estrelas prontas a brilhar!`,
  (n) => `Modo cinema nível ${n}: mais aconchego no sofá, menos preocupações!`,
  (n) => `O vídeo apanhou o comboio nº ${100 + n} e já está a travar na tua estação!`,
  (n) => `Pequena pausa técnica nº ${n} só para confirmar que o teu sofá está cómodo!`,
  (n) => `A preparar a pipoca número ${n * 42} com extra sabor a fim de semana!`,
  (n) => `Ligação direta da cabine nº ${n}: as luzes estão prestes a apagar-se!`,
];

function buildExactly1000Phrases(): string[] {
  const unique = new Set<string>();

  for (const phrase of CURATED_PT_PHRASES) {
    unique.add(phrase);
    if (unique.size >= 1000) return Array.from(unique).slice(0, 1000);
  }

  // Combinatorial matrix (20 * 20 * 10 = 4000 natural PT-PT combinations)
  outer: for (let f = 0; f < FINAIS.length; f++) {
    for (let a = 0; a < ACCOES.length; a++) {
      for (let s = 0; s < SUJEITOS.length; s++) {
        const sentence = `${SUJEITOS[s]} ${ACCOES[a]} ${FINAIS[f]}`;
        unique.add(sentence);
        if (unique.size >= 1000) break outer;
      }
    }
  }

  let idx = 1;
  while (unique.size < 1000) {
    for (const fn of EXTRA_TEMPLATES) {
      unique.add(fn(idx++));
      if (unique.size >= 1000) break;
    }
  }

  return Array.from(unique).slice(0, 1000);
}

export const BUFFERING_PHRASES_PT: string[] = buildExactly1000Phrases();
