// What a client sends with a command (Game.command): parsed JSON, trusted for nothing until a
// check below narrows it. The server keeps the shared rules and the robustness of its inputs
// (docs/trust-model.md): each field is checked where it is read, with these guards.

/** A command's body: every field is unknown until checked. */
export type Received = Readonly<Record<string, unknown>>;

export const isFiniteNumber = (value: unknown): value is number => Number.isFinite(value);

export const isInteger = (value: unknown): value is number => Number.isInteger(value);

/** A non-empty string of at most `maxLength` characters. */
export const isText = (value: unknown, maxLength: number): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= maxLength;

/** `size` finite numbers (a position, a direction, a quaternion). */
export const isVector = (value: unknown, size = 3): value is number[] =>
  Array.isArray(value) && value.length === size && value.every(Number.isFinite);

/** A key of `table` (a weapon, an item, a seat...), never an inherited property. */
export const isKeyOf = <Table extends object>(
  table: Table,
  value: unknown,
): value is keyof Table & string => typeof value === 'string' && Object.hasOwn(table, value);

/** A signed paper: the client sends `true` once the signature is drawn. */
export const isSigned = (value: unknown): value is true => value === true;

/** A finite number, or 0. */
export const amountOf = (value: unknown): number => (isFiniteNumber(value) ? value : 0);

export const isSafeInteger = (value: unknown): value is number => Number.isSafeInteger(value);

/** A client-made id for an order (purchase, construction): replayed requests reuse it. */
export const isRequestToken = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-zA-Z0-9:_-]{8,120}$/.test(value);

/** A placement point: x, y, z and an optional heading, all finite. */
export const isPlacement = (
  value: unknown,
): value is { x: number; y: number; z: number; angle?: number } => {
  if (typeof value !== 'object' || value === null) return false;
  const point = value as Record<string, unknown>;
  return (
    ['x', 'y', 'z'].every((axis) => Number.isFinite(point[axis])) &&
    (point.angle === undefined || Number.isFinite(point.angle))
  );
};
