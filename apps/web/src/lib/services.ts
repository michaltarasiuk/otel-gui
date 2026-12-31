const COLORS = ["blue", "green", "orange", "violet", "yellow"];
const HASH_MULTIPLIER = 21;

const slots = new Map<string, number>();

export function rememberServices(services: string[]) {
  for (const service of services) {
    if (slots.has(service)) continue;
    const taken = new Set(slots.values());
    const free = COLORS.map((_, step) => (preferredSlot(service) + step) % COLORS.length).find(
      (slot) => !taken.has(slot),
    );
    slots.set(service, free ?? preferredSlot(service));
  }
}

export function serviceClass(service: string) {
  return `service-${COLORS[slots.get(service) ?? preferredSlot(service)]}`;
}

function preferredSlot(service: string) {
  let hash = 0;
  for (const character of service) {
    hash = (Math.imul(hash, HASH_MULTIPLIER) + (character.codePointAt(0) ?? 0)) >>> 0;
  }
  return hash % COLORS.length;
}
