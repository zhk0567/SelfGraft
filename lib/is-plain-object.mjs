/** Plain-object predicate (mechanism from external donor is-plain-obj; not a whole-repo copy). */
export function isPlainObject(value) {
  if (typeof value !== 'object' || value === null) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === null || proto === Object.prototype;
}
