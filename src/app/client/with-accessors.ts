/**
 * `state` with the getters of `accessors` added in place: they stay live (read at each access),
 * unlike a spread, which would copy their current values.
 */
export function withAccessors<State extends object, Accessors extends object>(
  state: State,
  accessors: Accessors,
): State & Accessors {
  return Object.defineProperties(state, Object.getOwnPropertyDescriptors(accessors)) as State &
    Accessors;
}
