import { noop } from "@tanstack/react-query";
import { api } from "./api.ts";

const COLORS = ["blue", "green", "orange", "violet", "yellow"];
const HASH_MULTIPLIER = 21;

const slots = new Map<string, number>();
let firstLoad = Promise.resolve();
let isPreloading = false;

export function preloadServices() {
  isPreloading = true;
  firstLoad = loadServices()
    .then(noop, noop)
    .finally(() => (isPreloading = false));
}

export function isPreloadingServices() {
  return isPreloading;
}

export async function loadServices() {
  const res = await api.services.$get();
  if (!res.ok) throw new Error(`API responded with ${res.status}`);
  const { services } = await res.json();
  assignColors(services);
  return services;
}

export async function rememberServices(services: string[]) {
  if (hasNew(services)) await firstLoad;
  if (hasNew(services)) await loadServices().catch(noop);
}

function hasNew(services: string[]) {
  return services.some((service) => !slots.has(service));
}

export function forgetServices() {
  slots.clear();
}

export function assignColors(services: string[]) {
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
