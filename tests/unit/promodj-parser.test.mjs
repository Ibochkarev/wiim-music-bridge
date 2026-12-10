import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTop100, parseDuration } from '../../src/providers/promodj/catalog-parser.mjs';

const ENTRY = (id, pos, title, user, dur, styles, lossless = false) => `
<div class="entry">
  <a name="${id}" class="no">
    ${pos}
    <span class="diff">+2</span>
  </a>
  <div class="whole">
    <div class="title">
      <a amba="file:${id}" href="https://promodj.com/${user}/mixes/${id}/${title.replace(/[ ,&]+/g, '_')}" class="invert">${title}</a>
    </div>
    <div class="aftertitle">
      <span class="player_standard_tool player_standard_tool__time">${dur}</span>
      <a href="https://promodj.com/download/${id}/${title.replace(/ /g, '%20')}%20%28promodj.com%29.mp3" title="Download">1 546</a>
      ${lossless ? `<a class="player_standard_tool__bitrate_lossless" href="https://promodj.com/source/${id}/${title}.wav">WAV</a>` : ''}
      <span class="player_standard_tool player_standard_tool__styles">${styles}</span>
    </div>
  </div>
</div>`;

const HTML = ENTRY('7677959', 84, 'EDM,Trance&Deep House Mix VDJ (10)', 'dimas726', '136:12', 'Tech Trance, Techno', true) + ENTRY('7836882', 1, 'Distinctive', 'ervtx', '59:59', 'Techno');

test('parses mix entries with metadata', () => {
  const mixes = parseTop100(HTML);
  assert.equal(mixes.length, 2);

  const first = mixes[0];
  assert.equal(first.id, '7677959');
  assert.equal(first.position, 84);
  assert.equal(first.title, 'EDM,Trance&Deep House Mix VDJ (10)');
  assert.equal(first.author, 'dimas726');
  assert.equal(first.durationSec, 136 * 60 + 12);
  assert.match(first.downloadUrl, /^https:\/\/promodj\.com\/download\/7677959\//);
  assert.match(first.losslessUrl, /\.wav$/);
  assert.deepEqual(first.styles, ['Tech Trance', 'Techno']);

  const second = mixes[1];
  assert.equal(second.losslessUrl, null);
  assert.equal(second.durationSec, 3599);
});

test('parses durations', () => {
  assert.equal(parseDuration('136:12'), 8172);
  assert.equal(parseDuration('1:02:03'), 3723);
  assert.equal(parseDuration('59:59'), 3599);
  assert.equal(parseDuration(''), null);
  assert.equal(parseDuration('abc'), null);
});

test('empty HTML yields no mixes', () => {
  assert.deepEqual(parseTop100(''), []);
  assert.deepEqual(parseTop100('<html>nothing</html>'), []);
});
