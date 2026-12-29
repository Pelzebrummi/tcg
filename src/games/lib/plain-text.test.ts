import { expect, test } from 'vitest';
import { plainText } from './plain-text.ts';

test('turns paragraphs into lines and drops the markup', () => {
  expect(plainText('[PLAY] Draw 1.\r\n<br>Then discard 1. <em>(If you can.)</em><br><br/>')).toBe(
    '[PLAY] Draw 1.\nThen discard 1. (If you can.)',
  );
  expect(plainText('<p>One</p><ul><li>Two</li><li>Three</li></ul>')).toBe('One\n• Two\n• Three');
});

test('leaves out what the shop added and the card does not say', () => {
  const html =
    '<span style="color:red">Please Note: This card is serialized.</span><br>\r<br>\nDraw 1.<br><a href="https://example.org/x">Errata</a>';
  expect(plainText(html)).toBe('Draw 1.');
});

test('decodes characters after removing tags, so text cannot become markup', () => {
  expect(plainText('Fish &amp; Chips &#8211; 2 &lt; 3&nbsp;&quot;ok&quot; &#x26;')).toBe('Fish & Chips – 2 < 3 "ok" &');
  expect(plainText('&amp;lt;b&amp;gt;')).toBe('&lt;b&gt;');
  expect(plainText('&unknown; &#99999999;')).toBe('&unknown; &#99999999;');
  expect(plainText('')).toBe('');
});
