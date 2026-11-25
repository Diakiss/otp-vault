/**
 * Nom du module WebAssembly du lecteur de QR dans dist/ (ADR-0003, ADR-0012) : la construction l'y copie depuis le
 * paquet zxing-wasm, et la page d'import le charge depuis l'extension elle-même.
 */
export const ZXING_READER_WASM = 'zxing_reader.wasm';
