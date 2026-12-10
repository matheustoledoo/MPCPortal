-- =====================================================================
-- Calculadora de ganho de capital na venda de bens do ativo imobilizado
-- (feita pelo setor Contábil). Os números ficam em `ferramentas_tabelas`,
-- como nas demais calculadoras: o administrador confere e atualiza em
-- Ferramentas → Tabelas e vigências.
-- =====================================================================

insert into public.ferramentas_tabelas (chave, vigencia_inicio, titulo, dados, fonte, fonte_url, observacao, conferido_em) values
('ganho_capital', '2017-01-01', 'Ganho de capital — venda de bens do ativo imobilizado (PJ)',
 '{"faixas_simples": [{"ate": 5000000, "aliquota": 15}, {"ate": 10000000, "aliquota": 17.5}, {"ate": 30000000, "aliquota": 20}, {"ate": null, "aliquota": 22.5}],
   "irpj": 15, "adicional": 10, "limite_adicional_mensal": 20000,
   "csll": [9, 15, 20],
   "depreciacao": [
     {"rotulo": "Veículos de passageiros", "taxa": 20},
     {"rotulo": "Caminhões e veículos de carga", "taxa": 25},
     {"rotulo": "Máquinas e equipamentos", "taxa": 10},
     {"rotulo": "Móveis e utensílios", "taxa": 10},
     {"rotulo": "Computadores e periféricos", "taxa": 20},
     {"rotulo": "Instalações", "taxa": 10},
     {"rotulo": "Edificações", "taxa": 4},
     {"rotulo": "Terrenos (não depreciam)", "taxa": 0}
   ]}',
 'Simples Nacional: Lei nº 13.259/2016, art. 2º, c/c Lei nº 8.981/1995, art. 21, e LC nº 123/2006, art. 13, § 1º, VI · Presumido e Real: Lei nº 9.249/1995, art. 3º; Lei nº 9.430/1996, arts. 4º, 25 e 29; Lei nº 7.689/1988, art. 3º (CSLL) · Venda a prazo no Real: RIR/2018, art. 503 · Taxas de depreciação: IN RFB nº 1.700/2017, Anexo III',
 'https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2016/lei/l13259.htm',
 'Transcrito da calculadora do setor Contábil. Simples: IR progressivo de 15% a 22,5% sobre o ganho, em DARF fora do DAS. Presumido: ganho somado à base do trimestre sem presunção. Adicional de 10% sobre o que passar de R$ 20.000 por mês do período. CSLL de 9% na regra geral; 15% e 20% são as alíquotas específicas do art. 3º da Lei 7.689/1988 (instituições financeiras e equiparadas) — confirme a do cliente.',
 '2026-12-10')
on conflict (chave, vigencia_inicio) do nothing;
