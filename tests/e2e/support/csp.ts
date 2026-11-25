/** Vérification de la CSP et de Trusted Types dans une page de l'extension (ADR-0001). */
import type { Page } from 'puppeteer-core';

/** Tente chaque action interdite par la CSP et Trusted Types (code exécuté dans la page). */
export const CSP_PROBE = `(() => {
  const attempt = (action) => { try { action(); return 'autorisé'; } catch { return 'bloqué'; } };
  return {
    eval: attempt(() => eval('1 + 1')),
    newFunction: attempt(() => new Function('return 1')()),
    innerHTML: attempt(() => { document.createElement('div').innerHTML = '<b>test</b>'; }),
  };
})()`;

/** Une page peut lever n'importe quelle valeur : Puppeteer la transmet comme `unknown`. */
export function describeThrown(value: unknown): string {
  if (value instanceof Error) {
    return value.message;
  }
  return typeof value === 'string' ? value : JSON.stringify(value);
}

/**
 * Évalue une expression comme le ferait le code de la page. Par défaut, le protocole de débogage
 * (donc page.evaluate) exempte eval de la CSP (`allowUnsafeEvalBlockedByCSP: true`) pour que la console
 * DevTools reste utilisable : un test de CSP qui passerait par page.evaluate ne mesurerait rien.
 */
export async function evaluateUnderPageCsp(page: Page, expression: string): Promise<unknown> {
  const session = await page.createCDPSession();
  try {
    const { result, exceptionDetails } = await session.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      allowUnsafeEvalBlockedByCSP: false,
    });
    if (exceptionDetails !== undefined) {
      throw new Error(`Évaluation impossible dans la page : ${exceptionDetails.text}`);
    }
    return result.value;
  } finally {
    await session.detach();
  }
}
