export function promisify(fn: (...a: unknown[]) => void) {
  return (...args: unknown[]) => new Promise((resolve, reject) => fn(...args, (err: unknown, v: unknown) => (err ? reject(err) : resolve(v))));
}
export default { promisify };
