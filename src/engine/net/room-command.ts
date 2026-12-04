// How the browser sends a command to its room (src/app/client/connection.ts), as the client's
// modules declare it in their context.

/** Sends a command and resolves with the server's reply; rejects with a `RoomCommandError`. */
export type RoomApi = (path: string, body: object) => Promise<unknown>;
/**
 * Sends a command whose reply is the room's state, applied at once; resolves false when the
 * server refuses it (the player has been told why).
 */
export type RoomAction = (path: string, extra?: object) => Promise<boolean>;
/** A refused command: the server's message for the player and its HTTP-like status. */
export type RoomCommandError = Error & { status?: number };
