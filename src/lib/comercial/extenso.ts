/** Valores e datas por extenso, como os contratos pedem. */

const UNIDADES = ['', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove'];
const DEZENAS = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
const CENTENAS = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos'];
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

/** De 1 a 999. */
function ate999(n: number): string {
  if (n === 100) return 'cem';
  const partes = [CENTENAS[Math.floor(n / 100)]];
  const resto = n % 100;
  if (resto < 20) partes.push(UNIDADES[resto]);
  else partes.push(DEZENAS[Math.floor(resto / 10)], UNIDADES[resto % 10]);
  return partes.filter(Boolean).join(' e ');
}

/** Inteiro positivo por extenso (até 999 milhões). */
export function numeroPorExtenso(n: number): string {
  if (n === 0) return 'zero';
  const milhoes = Math.floor(n / 1_000_000);
  const milhares = Math.floor((n % 1_000_000) / 1000);
  const resto = n % 1000;
  const grupos: { texto: string; valor: number }[] = [];
  if (milhoes) grupos.push({ texto: `${ate999(milhoes)} ${milhoes === 1 ? 'milhão' : 'milhões'}`, valor: milhoes });
  if (milhares) grupos.push({ texto: milhares === 1 ? 'mil' : `${ate999(milhares)} mil`, valor: milhares });
  if (resto) grupos.push({ texto: ate999(resto), valor: resto });
  // "e" antes do último grupo quando ele é menor que cem ou centena cheia: mil e quinhentos, dois mil trezentos e seis.
  return grupos.map((g, i) => {
    if (i === 0) return g.texto;
    const ultimo = i === grupos.length - 1;
    return `${ultimo && (g.valor < 100 || g.valor % 100 === 0) ? ' e ' : ' '}${g.texto}`;
  }).join('');
}

/** 1.234,56 → "mil duzentos e trinta e quatro reais e cinquenta e seis centavos". */
export function reaisPorExtenso(valor: number): string {
  const total = Math.round(Math.abs(valor) * 100);
  const inteiro = Math.floor(total / 100);
  const centavos = total % 100;
  if (inteiro > 999_999_999) return '';
  const partes: string[] = [];
  // "um milhão de reais", mas "um milhão e cem reais".
  if (inteiro) partes.push(`${numeroPorExtenso(inteiro)}${inteiro % 1_000_000 === 0 ? ' de' : ''} ${inteiro === 1 ? 'real' : 'reais'}`);
  if (centavos) partes.push(`${numeroPorExtenso(centavos)} ${centavos === 1 ? 'centavo' : 'centavos'}`);
  return partes.join(' e ') || 'zero real';
}

/** 2026-12-23 → "23 de dezembro de 2026". */
export function dataPorExtenso(iso: string): string {
  const [a, m, d] = iso.slice(0, 10).split('-').map(Number);
  return `${d === 1 ? '1º' : d} de ${MESES[m - 1]} de ${a}`;
}
