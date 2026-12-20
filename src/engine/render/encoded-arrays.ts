// The generated model data modules (src/*-data.ts) hold their arrays as base64 strings.

/** A typed-array constructor (Float32Array, Uint16Array, ...). */
export interface TypedArrayType<A> {
  new (buffer: ArrayBufferLike, byteOffset: number, length: number): A;
  readonly BYTES_PER_ELEMENT: number;
}
/** `Uint8Array.fromBase64`, where the browser has it (2025 and later). */
const nativeDecode = (Uint8Array as { fromBase64?: (encoded: string) => Uint8Array }).fromBase64;
/** The bytes of a base64 string. */
export function decodeBytes(encoded: string): Uint8Array {
  if (nativeDecode) return nativeDecode.call(Uint8Array, encoded);
  // A plain loop: `Uint8Array.from` with a mapping walks the string twenty times slower.
  const binary = atob(encoded),
    bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
  return bytes;
}
/** The typed array whose bytes `encoded` holds. */
export function decodeArray<A>(encoded: string, Type: TypedArrayType<A>): A {
  const bytes = decodeBytes(encoded);
  return new Type(bytes.buffer, bytes.byteOffset, bytes.byteLength / Type.BYTES_PER_ELEMENT);
}
