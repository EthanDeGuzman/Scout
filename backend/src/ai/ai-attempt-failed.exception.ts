/**
 * One attempt to get an answer from the model failed: the reply was not usable
 * (not valid JSON, failed validation), the request timed out, or Ollama
 * answered with a 5xx. The caller counts it as an attempt for that email. The
 * message is stored on the email as `last_error`, so it must never contain
 * email content.
 */
export class AiAttemptFailedException extends Error {
  constructor(
    message = 'AI output failed validation',
    /**
     * Ollama itself answered with an error (5xx). That often affects every
     * request (out of memory, a crashed runner), so a batch stops after it.
     */
    readonly serverError = false,
  ) {
    super(message);
    this.name = 'AiAttemptFailedException';
  }
}
