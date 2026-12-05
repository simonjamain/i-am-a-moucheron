// The generated model data modules (src/*-data.ts) hold their arrays as base64 strings.

/** A typed-array constructor (Float32Array, Uint16Array, ...). */
export interface TypedArrayType<A> {
  new (buffer: ArrayBufferLike, byteOffset: number, length: number): A;
  readonly BYTES_PER_ELEMENT: number;
}
/** The bytes of a base64 string. */
export function decodeBytes(encoded: string): Uint8Array {
  return Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0));
}
/** The typed array whose bytes `encoded` holds. */
export function decodeArray<A>(encoded: string, Type: TypedArrayType<A>): A {
  const bytes = decodeBytes(encoded);
  return new Type(bytes.buffer, bytes.byteOffset, bytes.byteLength / Type.BYTES_PER_ELEMENT);
}
