// Start Vite first, then run node --test forms.test.mjs. All API traffic is mocked.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";

for (const [action, width] of [
  ["login", 1440],
  ["register", 360],
]) {
  test(`${action} and OTP at ${width}px`, async (t) => {
    const browser = await chromium.launch({ channel: "chrome" });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width, height: 810 } });
    page.setDefaultTimeout(5000);
    const field = (name) => page.locator(`input[name="${name}"]`);
    const click = (name) =>
      page.getByRole("button", { name, exact: true }).click();
    const profile = { name: "Mina Roy", email: "mina@example.org" };
    const phone = "9000000001";
    let sent;
    await page.route("**/api/**", (route) => {
      const data = route.request().postDataJSON();
      const reply = (json, status = 200) => route.fulfill({ json, status });
      const account = {
        ...profile,
        phone: sent?.phone,
        role: "Customer",
        lines: [sent?.phone],
      };
      switch (new URL(route.request().url()).pathname) {
        case "/api/session":
          return reply({ user: null });
        case "/api/send":
          sent = data;
          return reply({
            id: "test",
            last: sent.phone.slice(-4),
            expires: Date.now() + 300000,
          });
        case "/api/verify":
          return data.code === "123456" && data.id === "test"
            ? reply(account)
            : reply({ error: "Incorrect code. 2 attempts left." }, 400);
        case "/api/profile":
          return reply({ ...account, ...data });
        default:
          return route.abort();
      }
    });

    await page.goto("http://127.0.0.1:5173");
    await field("phone").fill("12345");
    await click("Send OTP");
    await page.getByText(/Enter a 10-digit Indian/).waitFor();
    assert.equal(sent, undefined);
    if (action === "register") {
      await click("Create account");
      await field("name").fill(" ");
      await field("email").fill("invalid");
      await click("Send OTP");
      await page.getByText(/Enter at least two/).waitFor();
      await page.getByText(/Enter a valid email/).waitFor();
      assert.equal(sent, undefined);
      await field("name").fill(profile.name);
      await field("email").fill(profile.email);
    }
    await field("phone").fill("+91 90000 00001");
    await click("Send OTP");
    await field("code").waitFor();
    assert.deepEqual(sent, {
      action,
      phone,
      ...(action === "register" ? profile : {}),
    });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );

    if (action === "register") {
      await click("Edit number");
      assert.equal(await field("name").inputValue(), profile.name);
      assert.equal(await field("email").inputValue(), profile.email);
      assert.ok(
        (await field("phone").inputValue()).replace(/\D/g, "").endsWith(phone),
      );
      await field("phone").fill("9000000007");
      await click("Send OTP");
      await field("code").waitFor();
      assert.equal(sent.phone, "9000000007");
    }

    await field("code").pressSequentially("111");
    assert.ok(
      await page.getByRole("button", { name: "Verify OTP" }).isDisabled(),
    );
    await field("code").pressSequentially("111");
    await click("Verify OTP");
    await page.getByText(/Incorrect code/i).waitFor();
    await field("code").evaluate((input) => {
      const clipboardData = new DataTransfer();
      clipboardData.setData("text/plain", "123 456");
      input.dispatchEvent(
        new ClipboardEvent("paste", {
          bubbles: true,
          clipboardData,
          cancelable: true,
        }),
      );
    });
    assert.equal(await field("code").inputValue(), "123456");
    await click("Verify OTP");
    await field("name").fill("Mina Sharma");
    await click("Save changes");
    await page.getByRole("heading", { name: "Mina Sharma" }).waitFor();
  });
}
