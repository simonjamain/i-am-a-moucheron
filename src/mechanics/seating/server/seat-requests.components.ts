// Seat transfer requests (docs/combat-worlds.md#échanges-de-poste): one waits for its signatures
// while `signing` (the requester) or `offered` (the recipient); any other status closes it.

/** The request still waits for a signature. */
export const isOpenRequest = (request: { status: string }): boolean =>
  request.status === 'signing' || request.status === 'offered';
