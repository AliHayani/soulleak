const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../src/renderer/app.js'), 'utf8').replace(/\r/g, '');

function cut(from, to) {
  const start = source.indexOf(from);
  const end = source.indexOf(to, start);
  assert.ok(start > 0 && end > start, `${from} is still in app.js`);
  return source.slice(start, end);
}

test('a late "load more" answer does not let the next search load the same page twice', async () => {
  let onScroll;
  const requests = [];
  const shown = { classList: { contains: () => false } };
  const context = {
    console,
    state: { currentView: 'discover', searchHasMore: true, searchLoadingMore: false, searchQuery: 'alpha', searchToken: 1, searchOffset: 12, searchResults: [] },
    el: {
      searchResults: shown,
      mainContent: { scrollTop: 900, clientHeight: 100, scrollHeight: 1000, addEventListener: (name, fn) => { onScroll = fn; } }
    },
    fetch: url => new Promise(resolve => requests.push({ url, answer: data => resolve({ json: async () => data }) })),
    prefetchVisibleTracks() {}
  };
  vm.runInNewContext(cut("  if (el.mainContent) {\n    el.mainContent.addEventListener('scroll', async () => {\n      const isSearchShowing", '  var explicitTrackCache'), context);

  const first = onScroll();
  // A new search starts and begins loading its own second page while "alpha" is still waiting.
  Object.assign(context.state, { searchQuery: 'beta', searchToken: 2, searchLoadingMore: false });
  const second = onScroll();
  requests[0].answer({ success: true, tracks: [{ id: 'old' }] });
  await first;
  onScroll();
  assert.strictEqual(requests.filter(r => r.url.includes('q=beta')).length, 1);

  requests[1].answer({ success: true, tracks: [{ id: 'new' }], hasMore: true });
  await second;
  assert.deepStrictEqual(context.state.searchResults.map(t => t.id), ['new']);
  assert.strictEqual(context.state.searchLoadingMore, false);
});

test('a search that gets no answer blames the network, not the app', async () => {
  const shown = [];
  const context = {
    console: { error() {} },
    navigator: { onLine: true },
    document: { getElementById: () => null },
    state: { platform: 'soundcloud', serverPort: 1 },
    el: { searchTracksList: {} },
    clearQueuedStreamPrefetch() {}, switchView() {}, getAdv: () => false, renderM3SearchLoader() {}, showToast() {},
    stopM3SearchLoaderWithError: (container, detail, title) => shown.push({ detail, title }),
    fetch: async () => ({ status: 504, json: async () => ({ success: false, error: 'server timeout' }) })
  };
  vm.runInNewContext(cut('  async function performSearch(query) {', '  if (el.mainContent) {'), context);
  await context.performSearch('song');
  assert.strictEqual(shown.length, 1);
  assert.match(shown[0].title || '', /SoundCloud/);
  assert.match(shown[0].detail, /network may be blocking/);
});
