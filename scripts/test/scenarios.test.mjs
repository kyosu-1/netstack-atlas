import { test } from "node:test";
import assert from "node:assert/strict";
import { validateScenarios, isReservedExample } from "../lib/scenarios.mjs";

const nodes = [
  { id: "ethernet", edges: [] },
  { id: "ipv4", edges: [{ type: "ridesOn", to: "ethernet" }] },
  { id: "tcp", edges: [{ type: "ridesOn", to: "ipv4" }] },
];

const valid = () => ({
  id: "t",
  title: "テスト",
  summary: "テスト用",
  actors: [{ id: "pc", name: "PC" }, { id: "server", name: "サーバー" }],
  steps: [{
    id: "s1",
    title: "接続",
    nodes: ["tcp"],
    messages: [{ from: "pc", to: "server", label: "SYN" }],
    body: "説明",
    facts: [{ text: "事実", cite: { rfc: 9293, section: "3.5" }, quote: "three-way handshake" }],
    packet: {
      caption: "SYN",
      layers: [
        { node: "ethernet", fields: [{ name: "EtherType", value: "0x0800", meaning: "IPv4", kind: "spec", next: true, cite: { rfc: 894, section: "whole" }, quote: "0800" }] },
        { node: "ipv4", fields: [{ name: "宛先", value: "192.0.2.10", meaning: "サーバー", kind: "example" }] },
        { node: "tcp", fields: [{ name: "宛先ポート", value: "443", meaning: "https", kind: "example" }] },
      ],
    },
  }],
});

const errs = (s) => validateScenarios([s], nodes);

test("accepts a valid minimal scenario", () => {
  assert.deepEqual(errs(valid()), []);
});

test("rejects unknown node", () => {
  const s = valid(); s.steps[0].nodes = ["nope"];
  assert.ok(errs(s).some((e) => e.includes("nope")));
});

test("rejects unknown actor", () => {
  const s = valid(); s.steps[0].messages[0].to = "ghost";
  assert.ok(errs(s).some((e) => e.includes("ghost")));
});

test("rejects spec value without cite", () => {
  const s = valid(); delete s.steps[0].packet.layers[0].fields[0].cite;
  assert.ok(errs(s).some((e) => e.includes("cite")));
});

test("rejects real-world example IPv4", () => {
  const s = valid(); s.steps[0].packet.layers[1].fields[0].value = "8.8.8.8";
  assert.ok(errs(s).some((e) => e.includes("8.8.8.8")));
});

test("rejects layer order that breaks ridesOn", () => {
  const s = valid();
  const [eth, ip, tcp] = s.steps[0].packet.layers;
  s.steps[0].packet.layers = [eth, tcp, ip];
  assert.ok(errs(s).some((e) => e.includes("上に乗")));
});

test("isReservedExample", () => {
  for (const v of ["192.0.2.10", "198.51.100.7", "203.0.113.255", "2001:db8::1", "www.example.com", "example.org", "00:00:5e:00:53:01", "443", "GET /"]) {
    assert.equal(isReservedExample(v), true, v);
  }
  for (const v of ["8.8.8.8", "10.0.0.1", "2606:4700::1111", "google.com", "aa:bb:cc:dd:ee:ff"]) {
    assert.equal(isReservedExample(v), false, v);
  }
});
