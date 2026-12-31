const SERVICE_CLASSES = [
  "service-blue",
  "service-green",
  "service-orange",
  "service-violet",
  "service-yellow",
];
// Gives common names such as web, checkout, payments, email and catalog a colour each.
const HASH_MULTIPLIER = 21;

const slots = new Map<string, number>();

/** Call it before drawing services, so that up to five of them never share a colour. */
export function rememberServices(services: string[]) {
  for (const service of services) {
    if (slots.has(service)) continue;
    const taken = new Set(slots.values());
    const free = SERVICE_CLASSES.map(
      (_, step) => (preferredSlot(service) + step) % SERVICE_CLASSES.length,
    ).find((slot) => !taken.has(slot));
    slots.set(service, free ?? preferredSlot(service));
  }
}

export function serviceClass(service: string) {
  return SERVICE_CLASSES[slots.get(service) ?? preferredSlot(service)];
}

/** Depends on the name alone, so the colour stays the same after a reload. */
function preferredSlot(service: string) {
  let hash = 0;
  for (const character of service) {
    hash = (Math.imul(hash, HASH_MULTIPLIER) + (character.codePointAt(0) ?? 0)) >>> 0;
  }
  return hash % SERVICE_CLASSES.length;
}
