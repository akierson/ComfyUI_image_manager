const fs = require('fs');
const path = require('path');

// Routes the page requests on every load that the plain http.server cannot serve.
async function mockStaticAndAuxRoutes(page) {
  await page.route('**/image-manager/js/tiff-pool.js', r => r.fulfill({
    contentType: 'application/javascript',
    body: fs.readFileSync(path.join(__dirname, '..', '..', '..', 'web', 'js', 'tiff-pool.js'), 'utf8'),
  }));
  await page.route('**/image-manager/js/tiff-worker.js', r => r.fulfill({
    contentType: 'application/javascript',
    body: fs.readFileSync(path.join(__dirname, '..', '..', '..', 'web', 'js', 'tiff-worker.js'), 'utf8'),
  }));
  await page.route('**/image-manager/api/merge-notices**', r => r.fulfill({ json: [] }));
  await page.route('**/image-manager/api/tags', r => r.fulfill({ json: [] }));
}

module.exports = { mockStaticAndAuxRoutes };
