const OPEN_MS = 10 * 60 * 1000;
const FAILURE_THRESHOLD = 3;

let failures = 0;
let openUntil = 0;

export function circuitOpen(now = Date.now()): boolean {
  return now < openUntil;
}

export function recordSuccess(): void {
  failures = 0;
}

export function recordFailure(now = Date.now()): void {
  failures += 1;
  if (failures >= FAILURE_THRESHOLD) {
    openUntil = now + OPEN_MS;
    failures = 0;
  }
}

export function resetCircuit(): void {
  failures = 0;
  openUntil = 0;
}
