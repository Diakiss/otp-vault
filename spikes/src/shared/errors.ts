/** Description lisible d'une erreur inconnue, sans jamais propager d'objet non sérialisable. */
export function describeError(error: unknown): string {
  if (error instanceof Error) {
    return `${error.name}: ${error.message}`;
  }
  return typeof error === 'string' ? error : JSON.stringify(error) ?? String(error);
}

/** Garde d'exhaustivité pour les unions discriminées. */
export function assertNever(value: never): never {
  throw new Error(`Cas non géré : ${JSON.stringify(value)}`);
}
