import { ValidateBy } from 'class-validator';
import { normalizarFecha } from '../lectura/lector-documentos';

/** Valida AAAA-MM-DD y que el día exista: sin esto, un 31 de febrero llega a la base y responde 500 */
export const EsFecha = () =>
  ValidateBy({
    name: 'esFecha',
    validator: {
      validate: (valor: unknown) => typeof valor === 'string' && normalizarFecha(valor) === valor,
      defaultMessage: (a) => `${a?.property} debe ser una fecha que exista, con formato AAAA-MM-DD`,
    },
  });
