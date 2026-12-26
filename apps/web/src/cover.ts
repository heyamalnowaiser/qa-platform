import type { Locale } from '@qa/core';
import { t } from './i18n';
import { currentProfile, workspace } from './session';
import { h } from './ui';

export interface Covers {
  featureId?: string;
  requirementIds: string[];
}

let serial = 0;

/** Says what a case or a test covers: a feature, and which of its requirements. Changes `value` and calls `changed`. */
export function coverPicker(locale: Locale, value: Covers, changed: () => void): HTMLElement {
  const features = workspace.value.features.filter((f) => f.appId === currentProfile().id);
  const id = `cover-${++serial}`;
  const select = h('select', { id, 'data-testid': 'cover-feature' }, h('option', { value: '' }, t(locale, 'mNoFeature')));
  for (const feature of features) select.append(h('option', { value: feature.id, selected: feature.id === value.featureId }, feature.name));
  const list = h('div', { class: 'cover-list' });
  const draw = (): void => {
    const feature = features.find((f) => f.id === value.featureId);
    if (!feature) return list.replaceChildren();
    if (feature.requirements.length === 0) return list.replaceChildren(h('p', { class: 'muted' }, t(locale, 'mReqNone')));
    const boxes = feature.requirements.map((requirement) => {
      const box = h('input', { type: 'checkbox', checked: value.requirementIds.includes(requirement.id), 'data-testid': 'cover-requirement' });
      box.addEventListener('change', () => {
        value.requirementIds = box.checked ? [...value.requirementIds, requirement.id] : value.requirementIds.filter((r) => r !== requirement.id);
        changed();
      });
      return h('label', { class: 'check' }, box, h('span', {}, ...(requirement.ref ? [h('bdi', {}, requirement.ref), ': '] : []), h('bdi', {}, requirement.text)));
    });
    list.replaceChildren(h('fieldset', {}, h('legend', {}, t(locale, 'mReqs')), ...boxes));
  };
  select.addEventListener('change', () => {
    if (select.value) value.featureId = select.value;
    else delete value.featureId;
    value.requirementIds = [];
    draw();
    changed();
  });
  draw();
  return h('div', { class: 'cover' }, h('div', { class: 'builder-field' }, h('label', { for: id }, t(locale, 'mFeature')), select), list);
}
