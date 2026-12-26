/* Talking to Goo in the real desktop app (typed here: a test run never listens or touches other apps).
   - "I'm working on…" opens the plan card with the goal filled in
   - a reminder goes through Gloo's own command parser
   - a task with no AI set up says what's needed, and the hands never touched the computer
   - the classic click still opens the plan card where Goo can't listen */
const { test, expect } = require('@playwright/test');
const G = require('./fixtures');

test('talk to Goo: plan, reminder, task without a brain, classic click', async ({}, testInfo) => {
  const { app, page, hooks } = await G.launch(testInfo, { seed: G.profile() });
  try {
    expect(await page.evaluate(() => typeof SW.AgentUI)).toBe('object');
    expect(await page.evaluate(() => window.desk.agentInfo())).toMatchObject({ ears: false, cloud: false });

    // a plan, from a sentence
    await page.evaluate(() => window.desk.agentHear("I'm working on my history essay"));
    await expect(G.card(page)).toBeVisible();
    await expect(G.card(page).locator('input[data-in]')).toHaveValue('my history essay');
    await page.evaluate(() => SW.Cards.hide());

    // Gloo's own command
    await page.evaluate(() => window.desk.agentHear('remind me to drink water in 20 minutes'));
    await expect.poll(() => page.evaluate(() => SW.UI.tasks.list.some((t) => /drink water/i.test(t.text)))).toBe(true);

    // a task: no local AI in a test run, so Goo says it needs its brain; nothing was done to the computer
    await page.evaluate(() => window.desk.agentHear('open my calculus notes'));
    await expect(page.locator('.sw-bubble, .bubble').first()).toContainText(/brain|AI/i, { timeout: 15000 });
    const calls = await hooks((t) => t.calls.filter((c) => c[0] === 'agent'));
    expect(calls).toEqual([]);

    // where Goo can't listen, clicking Goo still opens the plan card
    await page.evaluate(() => SW.Cards.hide());
    await G.clickGloo(page);
    await expect(G.card(page)).toBeVisible();
  } finally {
    await app.close();
  }
});
