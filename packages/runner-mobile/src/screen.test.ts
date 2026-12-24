import { describe, expect, it } from 'vitest';
import { draw } from './fake-phone';
import { findControl, findField, findText, fingerprint, labelledText, locatorFor, parseScreen, xpathText } from './screen';

describe('reading an Android screen', () => {
  it('refuses a text that is not a screen', () => {
    expect(() => parseScreen('')).toThrow();
    expect(() => parseScreen('<html></html>')).toThrow();
  });

  it('reads Arabic, entities and nesting', () => {
    const nodes = parseScreen(draw([{ text: 'السعر & <الضريبة> "شامل"', items: [{ says: 'رجوع', tap: true }] }]));
    expect(nodes.map((node) => node.text || node.description)).toEqual(['', 'السعر & <الضريبة> "شامل"', 'رجوع']);
    expect(nodes[2]?.parent).toBe(nodes[1]);
    expect(findText(nodes, 'الضريبة')).toBe(nodes[1]);
  });

  it('presses the text inside a pressable row, and does not see an item without size', () => {
    const nodes = parseScreen(draw([{ type: 'android.widget.LinearLayout', tap: true, items: [{ text: 'Riyadh' }] }, { text: 'Hidden', tap: true, box: [0, 0, 0, 0] }]));
    expect(findControl(nodes, 'riyadh')).toMatchObject({ found: { text: 'Riyadh' } });
    expect(findControl(nodes, 'Hidden')).toEqual({ problem: 'missing' });
    expect(findControl(nodes, 'Riyad')).toEqual({ problem: 'missing' });
  });

  it('writes locators that quote safely and count equal items', () => {
    const nodes = parseScreen(draw([{ text: 'say "hi" \\', tap: true }, { text: 'Same' }, { text: 'Same' }, { type: 'android.widget.EditText', hint: 'Name' }]));
    expect(locatorFor(nodes, nodes[1]!).value).toBe('new UiSelector().className("android.widget.Button").text("say \\"hi\\" \\\\")');
    expect(locatorFor(nodes, nodes[3]!).value).toBe('new UiSelector().className("android.widget.TextView").text("Same").instance(1)');
    const field = findField(nodes, 'name');
    expect('found' in field && locatorFor(nodes, field.found)).toEqual({ strategy: 'native', using: 'xpath', value: '//android.widget.EditText[@hint="Name"]' });
    expect(xpathText(`it's "x"`)).toBe(`concat("it's ", '"', "x", '"', "")`);
  });

  it('joins a label with its value and ignores focus', () => {
    const items = [{ items: [{ text: 'Total:' }, { text: '240 SAR' }] }];
    expect(labelledText(parseScreen(draw(items)), 'Total')?.text).toBe('Total: 240 SAR');
    const xml = draw(items);
    expect(fingerprint(parseScreen(xml.replaceAll('enabled="true"', 'enabled="true" focused="true"')))).toBe(fingerprint(parseScreen(xml)));
  });
});
