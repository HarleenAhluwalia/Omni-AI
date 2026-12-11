/**
 * Root cause of the scattered single failures in full local runs (a 400
 * coming back as 404 or 501, a missing X-Request-Id header):
 *
 * supertest starts the app with app.listen(0), which on macOS listens on
 * every interface ("::", IPv4 and IPv6), then sends the request to
 * 127.0.0.1 on that port. Other programs (Chrome helpers, the Claude app, a
 * local Python server...) often listen on 127.0.0.1 alone, and macOS lets
 * that more specific listener share the same port - so now and then the
 * request reaches that program instead of the app.
 *
 * Fix: when the app listens on "::", send the request to [::1], which only
 * the app answers in practice. Anywhere else (no IPv6, e.g. some CI
 * machines) keep supertest's original 127.0.0.1. supertest reads the port
 * right after listen(0), so the server itself must keep listening the same
 * synchronous way.
 */
const { Server: TlsServer } = require("tls");
const Test = require("supertest/lib/test");

Test.prototype.serverAddress = function serverAddress(app, path) {
  if (!app.address()) this._server = app.listen(0);

  const { address, port } = app.address();
  const host = address === "::" ? "[::1]" : "127.0.0.1";
  const protocol = app instanceof TlsServer ? "https" : "http";
  return `${protocol}://${host}:${port}${path}`;
};
