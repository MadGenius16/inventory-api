// An error caused by the request. Its code and message are sent to the client.
export class ClientError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = 'ClientError';
    this.status = status;
    this.code = code;
  }
}
