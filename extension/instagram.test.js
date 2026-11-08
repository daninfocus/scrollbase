// Run: node --test extension/instagram.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickVideo, pickThumb, toUpload, shortcodeToId } from './instagram.js';

const v = (width, url) => ({ width, height: width * 1.78, url });
const img = (width, url) => ({ width, height: width, url });

test('pickVideo avoids the ~30 MB top version when a readable smaller one exists', () => {
  // Saved feeds list the largest first; uploading that for every reel is GBs.
  assert.equal(pickVideo([v(1080, 'big'), v(720, 'mid'), v(480, 'small')]), 'mid');
});

test('pickVideo falls back to the largest when all are below OCR-readable width', () => {
  assert.equal(pickVideo([v(360, 'a'), v(480, 'b')]), 'b');
});

test('pickThumb picks a small cover, not the full-size image', () => {
  assert.equal(pickThumb([img(1080, 'full'), img(640, 'med'), img(320, 'thumb'), img(150, 'tiny')]), 'thumb');
});

const reel = {
  code: 'DcBabc', media_type: 2, product_type: 'clips', taken_at: 1760000000,
  user: { username: 'chef' }, caption: { text: 'pasta' },
  video_versions: [v(1080, 'big'), v(720, 'mid')],
  image_versions2: { candidates: [img(1080, 'cover-full'), img(320, 'cover')] },
};

test('toUpload maps a reel to one video plus its cover thumbnail', () => {
  const u = toUpload(reel);
  assert.deepEqual(u.meta, { shortcode: 'DcBabc', media_type: 'reel', author: 'chef', caption: 'pasta', taken_at: 1760000000 });
  assert.equal(u.thumbUrl, 'cover');
  assert.deepEqual(u.files, [{ kind: 'video', url: 'mid' }]);
});

test('toUpload keeps carousel children in post order (backend numbers files in upload order)', () => {
  const u = toUpload({
    code: 'Carou1', media_type: 8, user: { username: 'x' },
    carousel_media: [
      { media_type: 1, image_versions2: { candidates: [img(1080, 'p1')] } },
      { media_type: 2, video_versions: [v(720, 'v2')], image_versions2: { candidates: [img(1080, 'c2')] } },
    ],
  });
  assert.equal(u.meta.media_type, 'carousel');
  assert.deepEqual(u.files.map(f => f.url), ['p1', 'v2']);
  assert.equal(u.thumbUrl, 'p1'); // carousel parent has no cover → first child's image
});

test('toUpload handles posts without a caption', () => {
  const u = toUpload({ ...reel, caption: null });
  assert.equal(u.meta.caption, null);
});

test('toUpload skips unknown media types instead of uploading garbage', () => {
  assert.equal(toUpload({ ...reel, media_type: 99 }), null);
});

test('shortcodeToId decodes base64 positionally so the single-post lookup hits the right media', () => {
  // A wrong id fetches someone else's post (or nothing) when saving what's on screen.
  assert.equal(shortcodeToId('B'), '1');
  assert.equal(shortcodeToId('BA'), '64');
  assert.equal(shortcodeToId('_'), '63');
});

test('shortcodeToId ignores the suffix private posts add after 11 characters', () => {
  assert.equal(shortcodeToId('ABCDEFGHIJKxyz'), shortcodeToId('ABCDEFGHIJK'));
});
