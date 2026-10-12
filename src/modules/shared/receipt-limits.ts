/** Receipt upload limits shared by the form (browser) and the server. No Node imports: the client bundles this file. */
export const MAX_RECEIPT_BYTES = 15 * 1024 * 1024;
export const MAX_RECEIPT_FILES = 5;
/** Limite do corpo da requisição (next.config: serverActions.bodySizeLimit), com folga para os outros campos. */
export const MAX_REQUEST_PHOTO_BYTES = 15 * 1024 * 1024;
