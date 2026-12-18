// Para @Transform() de los DTO: limpian lo que escribió la persona antes de validarlo

/** quita los espacios de los lados; lo que no es texto pasa igual y lo rechaza el validador */
export const recortar = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** recorta cada texto de la lista y quita los vacíos */
export const recortarLista = ({ value }: { value: unknown }) =>
  Array.isArray(value) ? value.map((v) => recortar({ value: v })).filter((v) => v !== '') : value;

/** como recortar, pero '' (campo vacío del formulario) = no enviado */
export const limpiar = ({ value }: { value: unknown }) => {
  const limpio = recortar({ value });
  return limpio === '' ? undefined : limpio;
};
