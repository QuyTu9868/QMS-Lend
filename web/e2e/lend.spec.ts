/* eslint-disable @typescript-eslint/no-explicit-any */
// Every button, clicked in a real browser with a mock wallet, against a local fork of QMS testnet.
import { test, expect, type Page } from "@playwright/test";

const RPC = "http://127.0.0.1:8546";
const ORACLE = "0x43ef6d5eeEE10F1Ee6a19dc149633411d44CA632";
const VAULT = "0x76E3caA727051Aef1C05a7EFDaf10e08118A6D86";
const user = (n: number) => `0x${"0".repeat(36)}b0b${n}`;

async function rpc(method: string, params: unknown[] = []) {
  const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  const j = (await r.json()) as { result?: any; error?: { message: string; data?: string } };
  if (j.error) throw Object.assign(new Error(j.error.message), { data: j.error.data });
  return j.result;
}
const warp = async (s: number) => {
  await rpc("evm_increaseTime", [s]);
  await rpc("evm_mine");
};
const qms = async (a: string) => Number(BigInt(await rpc("eth_getBalance", [a, "latest"]))) / 1e18;

async function wallet(page: Page, account: string, balance = 1000) {
  await rpc("anvil_impersonateAccount", [account]);
  await rpc("anvil_setBalance", [account, "0x" + (BigInt(balance) * 10n ** 18n).toString(16)]);
  await page.exposeFunction("__rpc", async (method: string, params: unknown[]) => {
    try {
      return { result: await rpc(method, params) };
    } catch (e: any) {
      return { error: e.message, data: e.data };
    }
  });
  await page.addInitScript((account) => {
    const mock: any = { chainId: "0x4c18", rejectNext: false };
    (window as any).__mock = mock;
    (window as any).ethereum = {
      isMetaMask: true,
      on: () => {},
      removeListener: () => {},
      request: async ({ method, params }: { method: string; params?: any[] }) => {
        if (method === "eth_requestAccounts" || method === "eth_accounts") return [account];
        if (method === "eth_chainId") return mock.chainId;
        if (method.startsWith("wallet_")) return null;
        if (method === "eth_sendTransaction") {
          if (mock.rejectNext) {
            mock.rejectNext = false;
            throw Object.assign(new Error("User rejected the request."), { code: 4001 });
          }
          params = [{ ...params![0], from: account }];
        }
        const r = await (window as any).__rpc(method, params || []);
        if (r.error) throw Object.assign(new Error(r.error), { code: 3, data: r.data });
        return r.result;
      },
    };
  }, account);
}

async function open(page: Page, url = "/") {
  await page.goto(url);
  await page.getByRole("button", { name: /Connect/ }).first().click();
  await page.getByText("MetaMask", { exact: true }).first().click();
  await expect(page.getByRole("button", { name: /0x/ })).toBeVisible();
}

const stat = (page: Page, name: string) => page.locator(".stats > div", { hasText: name }).locator("dd");
const amount = (page: Page) => page.getByLabel(/How many/);
const borrowButton = (page: Page) => page.getByRole("button", { name: "Borrow", exact: true });
const status = (page: Page) => page.getByRole("status");

async function borrow(page: Page, value: string) {
  await amount(page).fill(value);
  await borrowButton(page).click();
  await expect(status(page)).toHaveText("Borrow: done");
}

const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on("pageerror", (e) => errors.push(e.message));
});
test.afterEach(() => expect(errors).toEqual([]));

/** Save a fresh checkpoint and let one window pass, so the real price is trusted. */
async function freshPrice() {
  const from = user(0);
  await rpc("anvil_impersonateAccount", [from]);
  await rpc("anvil_setBalance", [from, "0xde0b6b3a7640000"]);
  await warp(1801);
  const hash = await rpc("eth_sendTransaction", [{ from, to: ORACLE, data: "0xa2e62045" }]); // update()
  // wait until it is mined, or the next time jump lands before it
  await expect.poll(() => rpc("eth_getTransactionReceipt", [hash])).not.toBeNull();
  await warp(1801);
}

test("a stale price pauses new loans and says so", async ({ page }) => {
  await warp(3 * 3600);
  await wallet(page, user(1));
  await open(page);
  await expect(page.getByText("new loans are paused")).toBeVisible();
  await amount(page).fill("10");
  await expect(borrowButton(page)).toBeDisabled();
});

test("borrow, pay back, take the deposit home", async ({ page }) => {
  await freshPrice();
  await wallet(page, user(2));
  await open(page);
  await expect(page.getByText("new loans are paused")).toBeHidden();

  await amount(page).fill("10");
  await expect(page.getByText(/You deposit .* QMS/)).toBeVisible();
  await borrowButton(page).click();
  await expect(status(page)).toHaveText("Borrow: done");
  await expect(stat(page, "You owe")).toContainText("10");
  await expect(stat(page, "Health")).toHaveText(/^(199|200|201)%$/);
  expect(await qms(user(2))).toBeLessThan(961);

  await page.getByRole("button", { name: /^Pay back 10/ }).click();
  await expect(status(page)).toHaveText("Pay back: done");
  await page.getByRole("button", { name: /^Take back/ }).click();
  await expect(status(page)).toHaveText("Withdraw: done");
  await expect(stat(page, "Your deposit")).toContainText("0");
  expect(await qms(user(2))).toBeGreaterThan(999.9);
});

test("paying a loan the screen still shows, but the chain does not", async ({ page }) => {
  await freshPrice();
  await wallet(page, user(7));
  await open(page);
  await borrow(page, "10");
  await expect(page.getByRole("button", { name: /^Pay back 10/ })).toBeEnabled();
  // repay(10e18) from somewhere else, like a second tab
  const data = "0x371fd8e6" + (10n * 10n ** 18n).toString(16).padStart(64, "0");
  const hash = await rpc("eth_sendTransaction", [{ from: user(7), to: VAULT, data }]);
  await expect.poll(() => rpc("eth_getTransactionReceipt", [hash])).not.toBeNull();
  await page.getByRole("button", { name: /^Pay back 10/ }).click();
  await expect(status(page)).toContainText("already paid");
  await expect(page.getByRole("button", { name: /^Take back/ })).toBeVisible();
});

test("borrowing twice tops up the deposit", async ({ page }) => {
  await freshPrice();
  await wallet(page, user(3));
  await open(page);
  await borrow(page, "5");
  await borrow(page, "5");
  await expect(stat(page, "You owe")).toContainText("10");
  await expect(stat(page, "Health")).toHaveText(/^(199|200|201)%$/);
});

test("too little QMS, tiny loan, rejected signature, wrong network", async ({ page }) => {
  await freshPrice();
  await wallet(page, user(4), 20);
  await open(page);
  await amount(page).fill("100");
  await expect(page.getByText(/Your wallet has only/)).toBeVisible();
  await expect(borrowButton(page)).toBeDisabled();
  await amount(page).fill("0.5");
  await expect(borrowButton(page)).toBeDisabled();
  await amount(page).fill("1,5");
  await expect(borrowButton(page)).toBeEnabled();
  await amount(page).fill("1,000");
  await expect(page.getByText("Type a number like")).toBeVisible();
  await expect(borrowButton(page)).toBeDisabled();
  await amount(page).fill("abc");
  await expect(borrowButton(page)).toBeDisabled();

  await amount(page).fill("2");
  await page.evaluate(() => ((window as any).__mock.rejectNext = true));
  await borrowButton(page).click();
  await expect(status(page)).toContainText("You rejected the request");
  await expect(stat(page, "You owe")).toContainText("0");

  await page.addInitScript(() => ((window as any).__mock.chainId = "0x1"));
  await page.reload();
  await expect(page.getByRole("button", { name: "Switch to QMS Testnet" })).toBeVisible();
  await amount(page).fill("2");
  await expect(borrowButton(page)).toBeDisabled();
});

test("practice market: crash the price, liquidate, keep the rest", async ({ page }) => {
  await wallet(page, user(5));
  await open(page, "/demo");
  await borrow(page, "10");
  await page.getByRole("button", { name: "Crash price to 0.2" }).click();
  await expect(stat(page, "Health")).toHaveText("80%");
  await expect(page.getByText("Can be liquidated")).toBeVisible();
  await page.getByRole("button", { name: "Liquidate my loan" }).click();
  await expect(status(page)).toHaveText("Liquidate: done");
  await expect(stat(page, "You owe")).toContainText("0");
  // deposit was 40 QMS, at 0.2 the 10 debt + 10% is more than it is worth, so it is all gone
  await expect(stat(page, "Your deposit")).toContainText("0");
  await page.getByRole("button", { name: "Restore price to 0.5" }).click();
  await expect(stat(page, "QMS price")).toContainText("0.5");
});

test("advanced redeem and the public dashboard", async ({ page }) => {
  await freshPrice();
  await wallet(page, user(6));
  await open(page);
  await borrow(page, "10");
  await page.getByText("Advanced: for bots").click();
  await expect(page.getByRole("option", { name: /b0b6 owes 10 \(yours\)/i })).toBeAttached();
  await page.getByLabel("Vault").selectOption(await page.getByRole("option", { name: /\(yours\)/ }).getAttribute("value"));
  await page.getByLabel(/to redeem/).fill("4");
  await page.getByRole("button", { name: "Redeem" }).click();
  await expect(status(page)).toHaveText("Redeem: done");
  await expect(stat(page, "You owe")).toContainText("6");

  await page.getByRole("link", { name: "Dashboard" }).click();
  await expect(page.getByRole("cell", { name: /b0b6/i })).toBeVisible();
});

test("cannot be framed by another site", async ({ request }) => {
  expect((await request.get("/")).headers()["x-frame-options"]).toBe("DENY");
});

test("phone: no sideways scrolling on any page", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  for (const url of ["/", "/demo", "/dashboard", "/docs"]) {
    await page.goto(url);
    await page.waitForTimeout(1500);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), url).toBeLessThanOrEqual(0);
  }
});
