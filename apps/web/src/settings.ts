import type { Locale } from '@qa/core';
import type { SiteProjectInfo } from '@qa/explorer';
import { t, type StringKey } from './i18n';
import { localApi, type LocalState } from './local';
import { forgetProject, updateProjectInfo } from './session';
import { h } from './ui';

/**
 * Settings of the local app: the websites it keeps, what each one is allowed, the sign-in
 * the user made themselves, and the place prepared for real AI, which is switched off.
 */
export function settingsPage(locale: Locale, remount: () => void): HTMLElement {
  const tr = (key: StringKey, params?: Record<string, string | number>): string => t(locale, key, params);
  const sites = h('div', { class: 'cards', 'data-testid': 'set-sites' }, h('p', { class: 'state' }, '...'));
  const folder = h('span', { class: 'path', dir: 'ltr', 'data-testid': 'set-folder' }, '');
  const note = h('p', { class: 'muted', role: 'status', 'aria-live': 'polite', 'data-testid': 'set-note' }, '');
  const page = h('section', { class: 'page settings', 'data-testid': 'settings' });

  const siteCard = (info: SiteProjectInfo, busy: LocalState['busy']): HTMLElement => {
    const card = h('article', { class: 'card', 'data-testid': 'set-site', 'data-site': info.id });
    const allow = h('input', { type: 'checkbox', id: `writes-${info.id}`, 'data-testid': 'set-writes' });
    allow.checked = info.writes === 'allow';
    allow.addEventListener('change', () => {
      void localApi.changeProject(info.id, { writes: allow.checked ? 'allow' : 'ask' }).then(updateProjectInfo, () => {
        allow.checked = !allow.checked;
      });
    });
    const status = h('p', { class: 'muted', 'data-testid': 'set-session' }, tr(info.hasSession ? 'setSignedIn' : 'setNotSignedIn'));
    const signIn = h('button', { type: 'button', class: 'secondary', 'data-testid': 'set-signin', disabled: busy !== null }, tr('setSignIn'));
    signIn.addEventListener('click', () => {
      signIn.disabled = true;
      void localApi
        .login(info.id, (event) => {
          if (event.type === 'opened') status.textContent = tr('setSignInOpen');
          else if (event.type === 'error') status.textContent = tr('localProblem', { message: event.message });
        })
        .catch(() => {
          status.textContent = tr('localBusy');
        })
        .finally(() => void load());
    });
    const actions = h('div', { class: 'chips' }, signIn);
    if (info.hasSession) {
      const forget = h('button', { type: 'button', class: 'ghost', 'data-testid': 'set-forget' }, tr('setForget'));
      forget.addEventListener('click', () => void localApi.removeSession(info.id).then(() => load()));
      actions.append(forget);
    }
    const remove = h('button', { type: 'button', class: 'ghost', 'data-testid': 'set-remove' }, tr('setRemove'));
    let armed = false;
    remove.addEventListener('click', () => {
      // Asked twice on the page itself: the first press only shows what would be lost.
      if (!armed) {
        armed = true;
        remove.textContent = tr('setRemoveSure', { name: info.name });
        return;
      }
      void localApi.removeProject(info.id).then(
        () => {
          forgetProject(info.id);
          remount();
        },
        () => {
          note.textContent = tr('localBusy');
        },
      );
    });
    card.append(
      h('h3', { dir: 'auto' }, info.name),
      h('p', { class: 'path', dir: 'ltr' }, info.origin),
      h('p', { class: 'muted' }, info.explored ? tr('setPages', { n: info.pages }) : tr('setNotExplored')),
      h('p', {}, allow, ' ', h('label', { for: `writes-${info.id}` }, tr('setWrites'))),
      h('p', { class: 'muted' }, tr('setWritesHint')),
      h('p', { class: 'muted' }, tr('setSignInHint')),
      status,
      actions,
      h('div', { class: 'chips' }, remove),
    );
    return card;
  };

  async function load(): Promise<void> {
    try {
      const state = await localApi.state();
      folder.textContent = state.dataDir;
      // A website whose file cannot be read must not just be missing from the list.
      const damaged = state.damaged.map((one) => h('p', { class: 'state', 'data-testid': 'set-damaged' }, tr(one.file === 'project.json' ? 'setSiteDamaged' : 'setMapDamaged', { id: one.id })));
      const cards = state.projects.map((info) => siteCard(info, state.busy));
      sites.replaceChildren(...cards, ...damaged, ...(cards.length + damaged.length === 0 ? [h('p', { class: 'state', 'data-testid': 'set-none' }, tr('setNoSites'))] : []));
      for (const info of state.projects) updateProjectInfo(info);
    } catch {
      sites.replaceChildren(h('p', { class: 'state', 'data-testid': 'set-gone' }, tr('localGone')));
    }
  }

  const quit = h('button', { type: 'button', class: 'ghost', 'data-testid': 'set-quit' }, tr('setQuit'));
  quit.addEventListener('click', () => {
    quit.disabled = true;
    void localApi.quit().then(
      () => {
        page.replaceChildren(h('h1', {}, tr('setTitle')), h('p', { class: 'state', 'data-testid': 'set-closed' }, tr('setQuitDone')));
      },
      () => {
        quit.disabled = false;
      },
    );
  });

  page.append(
    h('h1', {}, tr('setTitle')),
    h('p', {}, tr('setIntro')),
    h('p', { class: 'muted' }, tr('setFolder'), ' ', folder),
    note,
    h('h2', { class: 'group' }, tr('setSites')),
    sites,
    h('h2', { class: 'group' }, tr('setAi')),
    // One honest card: no button, no switch, nothing that could look like it works.
    h('article', { class: 'card soon', 'data-testid': 'set-ai' }, h('p', {}, h('span', { class: 'pill pending' }, tr('setAiSoon'))), h('p', {}, tr('setAiText'))),
    h('h2', { class: 'group' }, tr('setQuit')),
    h('p', { class: 'muted' }, tr('setQuitHint')),
    h('div', { class: 'chips' }, quit),
  );
  void load();
  return page;
}
