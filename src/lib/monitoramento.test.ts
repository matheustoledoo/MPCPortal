/**
 * Monitoramento: rótulos de telas/módulos, privacidade dos rótulos de clique,
 * leitura do navegador e cálculos de período/expediente usados pelo painel.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  EXPEDIENTE_PADRAO,
  analisarNavegador,
  dentroDoExpediente,
  diaDaSemana,
  diasNoPeriodo,
  formatarDuracao,
  formatarHaQuanto,
  formatarHoraDoDia,
  hojeNoFuso,
  lerPeriodo,
  limparRota,
  limparTitulo,
  listarDias,
  moduloDaRota,
  moduloDaTabela,
  periodoDoPreset,
  presetDoPeriodo,
  rotuloAcaoAuditoria,
  rotuloRota,
  rotuloSeguro,
} from './monitoramento';

test('rótulo da tela: a rota mais específica vence e a query é ignorada', () => {
  assert.equal(rotuloRota('/contabil'), 'Planilha Contábil');
  assert.equal(rotuloRota('/contabil/painel?mes=2026-12'), 'Painel do Contábil');
  assert.equal(rotuloRota('/contabil/empresas/abc'), 'Ficha da empresa (Contábil)');
  assert.equal(rotuloRota('/forum/post/1'), 'Post do fórum');
  assert.equal(rotuloRota('/'), 'Início');
  assert.equal(rotuloRota('/contabilidade'), '/contabilidade');
  assert.equal(moduloDaRota('/controle-legalizacao'), 'Legalização');
  assert.equal(moduloDaRota('/tarefas'), 'Rotina');
  assert.equal(moduloDaRota('/xyz'), 'Outros');
});

test('módulo da tabela da auditoria', () => {
  assert.equal(moduloDaTabela('contabil_valores'), 'Contábil');
  assert.equal(moduloDaTabela('legalizacao_empresas'), 'Legalização');
  assert.equal(moduloDaTabela('legalizacao_dados_administrativos'), 'Planilha ADM (confidencial)');
  assert.equal(moduloDaTabela('legalizacao_processos'), 'Controle Legalização');
  assert.equal(moduloDaTabela('tarefa_comentarios'), 'Tarefas');
  assert.equal(moduloDaTabela('usuario_permissoes'), 'Usuários e permissões');
  assert.equal(moduloDaTabela('profiles'), 'Usuários');
  assert.equal(moduloDaTabela('tabela_nova'), 'tabela_nova');
  assert.equal(rotuloAcaoAuditoria('DELETE'), 'excluiu');
  assert.equal(rotuloAcaoAuditoria('ADMIN_READ'), 'abriu dado confidencial');
});

test('rota sem parâmetros de busca (texto digitado nunca é registrado)', () => {
  assert.equal(limparRota('/contabil', '?mes=2026-12'), '/contabil?mes=2026-12');
  assert.equal(limparRota('/legalizacao', '?q=joao&pagina=2'), '/legalizacao?pagina=2');
  assert.equal(limparRota('/legalizacao', 'busca=x&Termo=y'), '/legalizacao');
  assert.equal(limparRota('/x', ''), '/x');
});

test('rótulo de clique seguro: uma linha, curto e sem documentos/e-mails', () => {
  assert.equal(rotuloSeguro('  Exportar\n  planilha  '), 'Exportar');
  assert.equal(rotuloSeguro('Enviar para joao@empresa.com.br'), 'Enviar para •••@•••');
  assert.equal(rotuloSeguro('CNPJ 12.345.678/0001-90'), 'CNPJ •••');
  assert.equal(rotuloSeguro('CPF 123.456.789-00'), 'CPF •••');
  assert.equal(rotuloSeguro('Dezembro 2026'), 'Dezembro 2026');
  assert.equal(rotuloSeguro('P1'), 'P1');
  assert.equal(rotuloSeguro('x'.repeat(200)).length, 80);
  assert.equal(rotuloSeguro(null), '');
  assert.equal(limparTitulo('Planilha Contábil · PortalMPC'), 'Planilha Contábil');
});

test('navegador e aparelho a partir do user agent', () => {
  const chromeWin = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
  assert.deepEqual(analisarNavegador(chromeWin), { navegador: 'Chrome 131', sistema: 'Windows', dispositivo: 'computador' });
  const edge = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.2903.86';
  assert.equal(analisarNavegador(edge).navegador, 'Edge 131');
  const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
  assert.deepEqual(analisarNavegador(iphone), { navegador: 'Safari 18', sistema: 'iOS', dispositivo: 'celular' });
  const android = 'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
  assert.deepEqual(analisarNavegador(android), { navegador: 'Chrome 131', sistema: 'Android', dispositivo: 'celular' });
  const tablet = 'Mozilla/5.0 (Linux; Android 13; SM-X200) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
  assert.equal(analisarNavegador(tablet).dispositivo, 'tablet');
  const firefoxMac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14.1; rv:133.0) Gecko/20100101 Firefox/133.0';
  assert.deepEqual(analisarNavegador(firefoxMac), { navegador: 'Firefox 133', sistema: 'macOS', dispositivo: 'computador' });
  assert.deepEqual(analisarNavegador(''), { navegador: 'Outro', sistema: 'Outro', dispositivo: 'computador' });
});

test('formatação de duração e horário', () => {
  assert.equal(formatarDuracao(0), '0min');
  assert.equal(formatarDuracao(45), '45s');
  assert.equal(formatarDuracao(60 * 45), '45min');
  assert.equal(formatarDuracao(3600 * 3 + 60 * 5), '3h 05min');
  assert.equal(formatarDuracao(7200), '2h');
  assert.equal(formatarHoraDoDia(8 * 3600 + 12 * 60), '08:12');
  assert.equal(formatarHoraDoDia(null), '—');
  const agora = new Date('2026-12-17T15:00:00Z');
  assert.equal(formatarHaQuanto('2026-12-17T14:59:30Z', agora), 'agora');
  assert.equal(formatarHaQuanto('2026-12-17T14:40:00Z', agora), 'há 20 min');
  assert.equal(formatarHaQuanto('2026-12-17T10:00:00Z', agora), 'há 5 h');
  assert.equal(formatarHaQuanto('2026-12-16T10:00:00Z', agora), 'ontem');
  assert.equal(formatarHaQuanto(null, agora), 'nunca');
});

test('datas no fuso do escritório e períodos', () => {
  // 02:00 UTC do dia 18 ainda é dia 17 em São Paulo.
  assert.equal(hojeNoFuso(new Date('2026-12-18T02:00:00Z')), '2026-12-17');
  assert.equal(diasNoPeriodo('2026-12-01', '2026-12-17'), 17);
  assert.deepEqual(listarDias('2026-12-30', '2027-01-02'), ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
  assert.equal(diaDaSemana('2026-12-17'), 4); // quinta
  assert.equal(diaDaSemana('2026-12-20'), 7); // domingo
  const hoje = '2026-12-17';
  assert.deepEqual(periodoDoPreset('hoje', hoje), { de: hoje, ate: hoje });
  assert.deepEqual(periodoDoPreset('7d', hoje), { de: '2026-12-11', ate: hoje });
  assert.deepEqual(periodoDoPreset('mes', hoje), { de: '2026-12-01', ate: hoje });
  assert.deepEqual(periodoDoPreset('mes_passado', '2026-03-10'), { de: '2026-02-01', ate: '2026-02-28' });
  assert.equal(presetDoPeriodo('2026-12-11', hoje, hoje), '7d');
  assert.equal(presetDoPeriodo('2026-12-02', '2026-12-05', hoje), null);
});

test('período da URL: padrão hoje, nunca futuro, no máximo 366 dias', () => {
  const hoje = '2026-12-17';
  assert.deepEqual(lerPeriodo(null, null, hoje), { de: hoje, ate: hoje });
  assert.deepEqual(lerPeriodo('2026-12-01', '2027-01-10', hoje), { de: '2026-12-01', ate: hoje });
  assert.deepEqual(lerPeriodo('2026-12-20', '2026-12-10', hoje), { de: '2026-12-10', ate: '2026-12-10' });
  assert.deepEqual(lerPeriodo('lixo', '2026-12-10', hoje), { de: '2026-12-10', ate: '2026-12-10' });
  assert.deepEqual(lerPeriodo('lixo', 'lixo', hoje), { de: hoje, ate: hoje });
  assert.equal(diasNoPeriodo(lerPeriodo('2020-01-01', hoje, hoje).de, hoje), 366);
});

test('expediente padrão: seg–sex, 08h–18h', () => {
  assert.equal(dentroDoExpediente(EXPEDIENTE_PADRAO, 1, 8), true);
  assert.equal(dentroDoExpediente(EXPEDIENTE_PADRAO, 5, 17), true);
  assert.equal(dentroDoExpediente(EXPEDIENTE_PADRAO, 5, 18), false);
  assert.equal(dentroDoExpediente(EXPEDIENTE_PADRAO, 3, 7), false);
  assert.equal(dentroDoExpediente(EXPEDIENTE_PADRAO, 6, 10), false);
});

test('agregações do painel e texto do feed', async () => {
  const { totaisDe, seriePorDia, telasDe, modulosDe, faixaDe, trechosDoDia, totaisDoDia, pessoasPorTime, descreverRegistro } = await import('./monitoramento-painel');
  const base = { email: '', role: 'colaborador', ativo: true, cargo: null, ultimo_acesso: null, ultimo_visto: null, online: false, estado: null, rota: null, online_desde: null, dispositivo: null, sessoes: 0, logins: 0, paginas: 0, cliques: 0, erros: 0, falhas: 0, criou: 0, editou: 0, excluiu: 0, exportou: 0, importou: 0, confidencial: 0, acoes: 0, mensagens: 0, posts: 0, tarefas: 0 } as const;
  const pessoas = [
    { ...base, id: 'a', nome: 'Ana', area: 'contabil' as const, ativos: 300, ociosos: 60, fundo: 40, dias: 2, chegada_s: 8 * 3600, saida_s: 17 * 3600, logins: 2, acoes: 10 },
    { ...base, id: 'b', nome: 'Bia', area: 'contabil' as const, ativos: 100, ociosos: 0, fundo: 0, dias: 1, chegada_s: 9 * 3600 + 30 * 60, saida_s: 18 * 3600, acoes: 0 },
    { ...base, id: 'c', nome: 'Caio', area: 'legalizacao' as const, ativos: 0, ociosos: 0, fundo: 0, dias: 0, chegada_s: null, saida_s: null },
  ];
  const t = totaisDe(pessoas);
  assert.equal(t.usaram, 2);
  assert.equal(t.ativos, 400);
  // Chegada ponderada por dias: (8h×2 + 9h30×1)/3 = 8h30.
  assert.equal(t.chegada_s, 8 * 3600 + 30 * 60);
  assert.deepEqual(pessoasPorTime(pessoas, ['legalizacao', 'contabil']).map((g) => [g.time, g.pessoas.length]), [['legalizacao', 1], ['contabil', 2]]);

  const serie = [
    { u: 'a', d: '2026-12-16', a: 100, o: 10, f: 5, p: '08:00', ul: '17:00' },
    { u: 'b', d: '2026-12-16', a: 50, o: 0, f: 0, p: '09:00', ul: '12:00' },
    { u: 'a', d: '2026-12-17', a: 200, o: 50, f: 35, p: '08:00', ul: '17:00' },
  ];
  const s = seriePorDia(serie, ['2026-12-15', '2026-12-16', '2026-12-17'], new Set(['a']));
  assert.deepEqual(s.map((x) => x.a), [0, 100, 200]);
  assert.equal(seriePorDia(serie, ['2026-12-16'])[0].pessoas, 2);

  const telas = telasDe(
    [
      { u: 'a', r: '/contabil', a: 30, m: 40 },
      { u: 'b', r: '/contabil', a: 10, m: 10 },
      { u: 'a', r: '/tarefas', a: 50, m: 60 },
    ],
    [{ u: 'a', r: '/contabil', n: 3 }],
  );
  assert.equal(telas[0].rotulo, 'Tarefas e lembretes');
  assert.deepEqual([telas[1].rotulo, telas[1].ativos, telas[1].visitas, telas[1].pessoas], ['Planilha Contábil', 40, 3, 2]);

  const mods = modulosDe([
    { u: 'a', t: 'contabil_valores', a: 'UPDATE', n: 5 },
    { u: 'a', t: 'contabil_linhas', a: 'INSERT', n: 2 },
    { u: 'b', t: 'legalizacao_empresas', a: 'DELETE', n: 1 },
  ]);
  assert.deepEqual(mods[0], { modulo: 'Contábil', criou: 2, editou: 5, excluiu: 0, outros: 0, total: 7 });

  const f = faixaDe([{ u: 'a', b: 32, e: 3 }, { u: 'b', b: 33, e: 2 }], 'a');
  assert.equal(f.length, 96);
  assert.equal(f[32], 3);
  assert.equal(f[33], 0);

  const mins = [{ i: 480, e: 3 as const }, { i: 481, e: 3 as const }, { i: 482, e: 2 as const }, { i: 490, e: 3 as const }];
  assert.deepEqual(trechosDoDia(mins), [{ ini: 480, fim: 482, e: 3 }, { ini: 482, fim: 483, e: 2 }, { ini: 490, fim: 491, e: 3 }]);
  assert.deepEqual(totaisDoDia(mins), { a: 3, o: 1, f: 0, primeiro: 480, ultimo: 490 });

  assert.equal(descreverRegistro({ tipo: 'pagina', rota: '/contabil/painel', rotulo: 'Painel do Contábil', detalhe: null, acao: null, tabela: null, campos: null }).texto, 'Abriu Painel do Contábil');
  const clique = descreverRegistro({ tipo: 'clique', rota: '/contabil', rotulo: 'Exportar', detalhe: { destino: '/tarefas' }, acao: null, tabela: null, campos: null });
  assert.equal(clique.texto, 'Clicou em “Exportar”');
  assert.equal(clique.complemento, 'em Planilha Contábil → Tarefas e lembretes');
  const dado = descreverRegistro({ tipo: 'dados', rota: null, rotulo: null, detalhe: null, acao: 'DELETE', tabela: 'legalizacao_empresas', campos: null });
  assert.deepEqual([dado.texto, dado.tom], ['Excluiu registro de Legalização', 'erro']);
  assert.equal(descreverRegistro({ tipo: 'dados', rota: null, rotulo: null, detalhe: null, acao: 'UPDATE', tabela: 'contabil_valores', campos: ['valor', 'updated_at'] }).complemento, 'campos: valor');
  assert.equal(descreverRegistro({ tipo: 'dados', rota: null, rotulo: null, detalhe: null, acao: 'UPDATE', tabela: 'profiles', campos: ['ultimo_acesso'] }).texto, 'Registrou o último acesso (faz parte do login)');
  assert.equal(descreverRegistro({ tipo: 'dados', rota: null, rotulo: null, detalhe: null, acao: 'UPDATE', tabela: 'profiles', campos: ['nome', 'ultimo_acesso'] }).texto, 'Editou Usuários');
  assert.equal(descreverRegistro({ tipo: 'login_falhou', rota: null, rotulo: null, detalhe: { email: 'x@y.com', conhecido: false }, acao: null, tabela: null, campos: null }).complemento, 'e-mail que não pertence a nenhum usuário');
});
