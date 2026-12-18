export function timestampIST(date = new Date()): string {
  return new Date(date.getTime() + 330 * 60_000).toISOString().replace('Z', '+05:30');
}
