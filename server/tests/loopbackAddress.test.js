// supertest must send requests to an address only the app's server answers.
const express = require("express");
const request = require("supertest");
const Test = require("supertest/lib/test");

test("requests reach the app", async () => {
  const app = express().get("/ping", (req, res) => res.json({ ok: true }));
  const res = await request(app).get("/ping");
  expect(res.status).toBe(200);
  expect(res.body).toEqual({ ok: true });
});

test("a server listening on every interface is reached over [::1]", () => {
  const fakeServer = { address: () => ({ address: "::", port: 51234 }) };
  expect(Test.prototype.serverAddress.call({}, fakeServer, "/x")).toBe("http://[::1]:51234/x");
});

test("an IPv4-only server keeps 127.0.0.1", () => {
  const fakeServer = { address: () => ({ address: "0.0.0.0", port: 51234 }) };
  expect(Test.prototype.serverAddress.call({}, fakeServer, "/x")).toBe("http://127.0.0.1:51234/x");
});
