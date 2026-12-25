// PR-4: project data must not leave the organization, so the model endpoint has to
// resolve to loopback or private network addresses only.
import { lookup } from "node:dns/promises";
import { BlockList, isIPv6 } from "node:net";

const local = new BlockList();
local.addSubnet("127.0.0.0", 8);
local.addSubnet("10.0.0.0", 8);
local.addSubnet("172.16.0.0", 12);
local.addSubnet("192.168.0.0", 16);
local.addAddress("::1", "ipv6");
local.addSubnet("fc00::", 7, "ipv6");

export async function assertLocalEndpoint(url) {
  const { protocol, hostname } = new URL(url);
  if (protocol !== "http:" && protocol !== "https:") throw new Error(`model endpoint must be http(s): ${url}`);
  const host = hostname.replace(/^\[|\]$/g, "");
  const addresses = await lookup(host, { all: true });
  if (!addresses.every(({ address }) => local.check(address, isIPv6(address) ? "ipv6" : "ipv4"))) {
    throw new Error(`model endpoint is not on the local network: ${host}`);
  }
}
