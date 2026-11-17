// The lightbox is a Vue component in the shell; the legacy page only posts im:lightbox-* messages
// to window.parent. Loaded standalone (/web/index.html) the parent is the page itself, so these
// helpers record those messages. The component itself is covered by frontend/tests/lightbox.test.ts.
async function captureLightboxMessages(page) {
  await page.addInitScript(() => {
    window.__lbMsgs = [];
    window.addEventListener('message', (e) => {
      if (e.data && String(e.data.type).startsWith('im:lightbox')) window.__lbMsgs.push(e.data);
    });
  });
}

async function waitForLightboxOpen(page, uuid) {
  await page.waitForFunction(
    (u) => window.__lbMsgs.some((m) => m.type === 'im:lightbox-open' && (!u || m.uuid === u)),
    uuid,
    { timeout: 5000 },
  );
}

async function lightboxMessages(page) {
  return page.evaluate(() => window.__lbMsgs);
}

module.exports = { captureLightboxMessages, waitForLightboxOpen, lightboxMessages };
