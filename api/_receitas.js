/* Receitas de cena: composições de exemplo feitas só com objetos do catálogo (pecas.js).
   Cada item: [nome, x, y, escala]. A IA copia a ideia e adapta cores e posições.
   Os nomes são validados no teste: se um nome não existir em pecas.js, o teste falha. */
const R = {
  'dinheiro / ganhar': [['sol',560,300,.9],['arranha_ceu_azul',360,1010,1.1],['arranha_ceu_vidro',470,1010,.9],['saco_dinheiro',250,1010,1.7],['maco_dinheiro',470,1010,1.5]],
  'finanças / poupar': [['porquinho',360,1000,1.9],['dinheiro_nota',200,1010,1.1],['grafico_barras',560,1010,1.1],['nuvem_branca',180,300,1]],
  'prejuízo / queda': [['nuvem_escura',360,330,1.5],['grafico_queda',360,1010,1.9]],
  'investimento / bolsa': [['grafico_linha',360,1000,2],['dinheiro_nota',160,1010,1],['bitcoin',560,880,1.2]],
  'negócio / empresa': [['predio_azul',230,1010,1.5],['predio_branca',470,1010,1.2],['aperto_maos',360,820,1.2]],
  'meta / sucesso': [['alvo_meta',360,900,2.2],['trofeu',200,1010,1.3],['estrela_dourado',560,520,1]],
  'ideia / criatividade': [['engrenagem_ideia',360,900,2.4],['estrela_amarelo',180,500,.8],['estrela_amarelo',560,420,.6]],
  'estudo / aprender': [['pilha_livros',250,1010,1.7],['lampada_mesa',520,1010,1.5],['quadro_negro',360,640,1.2]],
  'escola': [['escola',360,1000,1.6],['arvore_redonda',140,1010,1.2],['mochila',580,1010,1.2]],
  'saúde / médico': [['hospital',360,1000,1.6],['cruz_medica',360,420,1.2],['estetoscopio',560,980,1.3]],
  'alimentação saudável': [['maca_vermelha',200,1010,1.6],['cenoura',360,1010,1.7],['brocolos',510,1010,1.6],['salada',360,780,1.4]],
  'exercício': [['haltere',300,1010,1.6],['bola_futebol',500,1010,1.3],['garrafa_azul',140,1010,1.2]],
  'sono / descanso': [['lua_crescente',520,330,1.3],['cama_azul',300,1010,1.8],['estrela_amarelo',160,380,.6]],
  'tecnologia': [['portatil_cinza',300,1000,1.9],['smartphone_azul',520,1010,1.4],['wifi',360,430,1.5]],
  'inteligência artificial': [['robo',360,1010,2],['chip',180,1000,1.2],['nuvem_dados',560,500,1.2]],
  'segurança / privacidade': [['escudo',360,900,2.4],['cadeado_digital',180,1010,1.2],['servidor',560,1010,1.1]],
  'redes sociais / vídeo': [['smartphone_rosa',360,1010,2],['coracao_vermelho',160,640,.8],['polegar_cima',560,700,1],['youtube_generico',360,500,1.1]],
  'viagem': [['aviao_comercial',360,500,1.6],['maleta',200,1010,1.4],['mapa',540,1010,1.3]],
  'natureza / paz': [['sol',560,300,1],['montanha_verde',260,1000,2.4],['lago',460,1010,1.6],['arvore_redonda',140,1010,1.5]],
  'cidade': [['arranha_ceu_azul',200,1010,1],['arranha_ceu_vidro',360,1010,1],['arranha_ceu_cinza',520,1010,1],['carro_amarelo',360,1020,.9]],
  'campo / fazenda': [['sol',560,300,.9],['moinho',230,1010,1.4],['vaca',480,1010,1],['cerca',360,1030,1.2]],
  'clima: chuva': [['nuvem_chuva',360,420,2],['guarda_chuva',360,1010,1.6]],
  'clima: sol': [['sol',360,420,1.8],['palmeira',200,1010,1.5],['onda',520,1010,1.4]],
  'noite / mistério': [['lua_cheia',540,360,1.4],['casa_roxa',260,1010,1.6],['arvore_escura',520,1010,1.4],['estrela_amarelo',160,330,.5]],
  'espaço': [['terra',500,420,1.4],['foguete',260,1010,1.3],['estrela_cadente',300,340,1.2]],
  'ciência': [['frasco_quimico',250,1010,1.6],['atomo',500,860,1.6],['microscopio',360,1010,1.3]],
  'história / antigo': [['castelo',360,1010,1.6],['coroa',360,520,1.2]],
  'fé / esperança': [['igreja',360,1010,1.5],['lua_cheia',540,340,1],['estrela_branco',200,380,.8]],
  'amor / romance': [['coracao_vermelho',360,900,2.4],['flor_rosa_vermelha',180,1010,1.4],['flor_rosa_vermelha',540,1010,1.4]],
  'família / casa': [['casa_amarela',360,1010,1.9],['arvore_redonda',130,1010,1.3],['cao',560,1030,1]],
  'comida / receita': [['pizza_inteira',360,860,1.6],['sopa',200,1010,1.1],['copo_suco_laranja',540,1010,1.2]],
  'festa / celebração': [['bolo',360,1010,1.8],['balao_festa_vermelho',160,640,1],['balao_festa_azul',560,600,1],['presente_verde',540,1010,1.1]],
  'esporte / vitória': [['trofeu',360,1000,2],['medalha_ouro',160,1010,1.2],['bola_futebol',560,1010,1.2]],
  'música': [['guitarra',260,1010,1.6],['notas_duas',520,700,1.3],['microfone_pe',520,1010,1.2]],
  'idiomas / mundo': [['globo_terra',360,1010,2],['balao_fala_azul',200,560,1.1],['balao_fala_verde',520,480,1]],
  'notícia / alerta': [['alerta',360,520,1.8],['megafone',200,1010,1.4],['arranha_ceu_cinza',520,1010,.9]],
  'tempo / prazo': [['relogio_parede',360,800,2.2],['ampulheta',160,1010,1.2],['calendario',560,1010,1.2]]
};
function receitas(pecas) {
  const out = [];
  for (const k of Object.keys(R)) {
    const ok = R[k].filter(p => pecas.has(p[0]) && p[3] > 0);
    if (ok.length) out.push(k + ': ' + ok.map(p => '<peca n="' + p[0] + '" x="' + p[1] + '" y="' + p[2] + '" s="' + p[3] + '"/>').join(' '));
  }
  return out;
}
module.exports = { R, receitas };
