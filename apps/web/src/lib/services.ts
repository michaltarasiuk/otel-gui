const SERVICE_CLASSES = [
  "service-violet",
  "service-green",
  "service-orange",
  "service-blue",
  "service-yellow",
];

// Shared by all pages, so a service keeps its colour when you move between them.
const knownServices = new Set<string>();

export function rememberServices(services: string[]) {
  for (const service of services) knownServices.add(service);
}

export function serviceClass(service: string) {
  const index = [...knownServices].indexOf(service);
  return SERVICE_CLASSES[index % SERVICE_CLASSES.length];
}
