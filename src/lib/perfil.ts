/** Campos do Meu perfil usados em mais de uma tela. */

export const MESES_ANIVERSARIO = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
/** Fevereiro aceita 29: o aniversário não tem ano. */
export const DIAS_NO_MES = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/** "MM-DD" → "12 de março" (null se vazio ou fora do formato). */
export function rotuloAniversario(valor: string | null | undefined): string | null {
  const m = /^(\d{2})-(\d{2})$/.exec(valor ?? '');
  if (!m) return null;
  const mes = Number(m[1]);
  const dia = Number(m[2]);
  if (mes < 1 || mes > 12 || dia < 1 || dia > DIAS_NO_MES[mes - 1]) return null;
  return `${dia} de ${MESES_ANIVERSARIO[mes - 1]}`;
}
