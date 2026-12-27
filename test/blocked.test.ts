// The load balancer in front of the shop API can block a caller outright: HTTP
// 403 with an HTML page, before the shop sees the login (docs/research.md §3).

import { expect, test } from "vitest";
import { jsonResponse, LOGIN_TOKEN } from "./support/fake-bilka.ts";
import { connect } from "./support/harness.ts";

const withLoginToken = { credentials: { env: { BILKATOGO_LOGIN_TOKEN: LOGIN_TOKEN } } };

test("a blocked shop call isn't taken for a login problem: no new login, no retry", async () => {
  const { callTool, bilka } = await connect(withLoginToken);
  bilka.blockShop();

  const result = await callTool("get_cart");

  expect(result.isError).toBe(true);
  expect(result.text).toMatch(/blocked/i);
  expect(result.text).toContain("HTTP 403");
  expect(result.text).not.toContain("BILKATOGO_LOGIN_TOKEN");
  expect(bilka.calls("gigya.getJWT")).toHaveLength(1);
  expect(bilka.calls("shop.Cart")).toHaveLength(1);
});

test("list_stores, which needs no login, reports the block too", async () => {
  const { callTool, bilka } = await connect();
  bilka.blockShop();

  const result = await callTool("list_stores");

  expect(result.isError).toBe(true);
  expect(result.text).toMatch(/blocked/i);
});

test("a block stops the rest of a batch of cart changes", async () => {
  const { callTool, bilka } = await connect(withLoginToken);
  bilka.blockShop();

  const result = await callTool("set_cart_quantities", {
    items: [
      { product_id: "900101", quantity: 1 },
      { product_id: "900102", quantity: 1 },
    ],
  });

  expect(bilka.calls("shop.ChangeLineCount")).toHaveLength(1);
  const [first, second] = result.json.items;
  expect(first.error).toMatch(/blocked/i);
  expect(first.error).not.toMatch(/check the product id/i);
  expect(second.error).toMatch(/^Not attempted/);
});

test("a 403 with a JSON body from the shop still counts as not logged in", async () => {
  const { callTool, bilka } = await connect(withLoginToken);
  bilka.script("shop.Cart", () => jsonResponse({ msg: "Metoden kræver login" }, 403));

  const result = await callTool("get_cart");

  expect(result.isError).toBe(false);
  expect(bilka.calls("gigya.getJWT")).toHaveLength(2);
});
