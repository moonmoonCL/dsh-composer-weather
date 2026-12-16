/* Offline harness for dsh-composer-weather. It recreates only the host DOM
 * shape and slot/locale APIs that the plugin uses. It is not part of the
 * shipped plugin, and it never touches a real DSH profile. */
(function () {
  'use strict';

  const params = new URLSearchParams(location.search);
  const state = {
    mode: params.get('mode') === 'blank' ? 'blank' : 'session',
    lang: params.get('lang') === 'en' ? 'en' : 'zh',
    theme: params.get('theme') === 'light' ? 'light' : 'dark',
  };

  // Test/preview convenience only: force the stored weather before the plugin
  // factory runs, so screenshots can target snow or rain deterministically.
  const forcedWeather = params.get('weather');
  if (forcedWeather === 'snow' || forcedWeather === 'rain') {
    try { localStorage.setItem('dsh.composerWeather.v1', forcedWeather); } catch { /* storage may be blocked */ }
  }

  const dictionaries = new Map();
  const cleanups = [];
  const registrations = [];
  let roots = [];
  let disposed = false;

  const ctx = {
    effect(fn, label) {
      const dispose = fn();
      if (typeof dispose === 'function') cleanups.push({ label, dispose });
    },
    locale: {
      register(ns, dicts) {
        dictionaries.set(ns, dicts);
        return () => { dictionaries.delete(ns); };
      },
      bind(ns) {
        return (key) => makeT(ns)(key);
      },
    },
    slots: {
      inject(name, fn) {
        return fn();
      },
      register(descriptor, Component) {
        registrations.push({ ...descriptor, Component });
        return () => {
          const index = registrations.findIndex((entry) => entry.Component === Component && entry.name === descriptor.name);
          if (index >= 0) registrations.splice(index, 1);
        };
      },
    },
  };

  function makeT(ns) {
    return (key) => {
      const dicts = dictionaries.get(ns);
      if (!dicts) return key;
      return (dicts[state.lang] || dicts.en || {})[key] ?? key;
    };
  }

  const captured = window.__ModuleLoader__.captured;
  if (!captured) throw new Error('client.js was not captured by the harness loader');
  const plugin = captured.factory(function requireShim(name) {
    if (name === 'react') return window.React;
    if (name === 'react-dom') return window.ReactDOM;
    throw new Error(`unexpected require(${name})`);
  });
  if (!plugin || typeof plugin.apply !== 'function') throw new Error('client module did not return { apply }');
  plugin.apply(ctx);

  const byName = (name) => registrations.find((entry) => entry.name === name);

  function cardHtml(withAnchor) {
    return `
      <div class="hero-headline" data-harness-hero>探索未至之境</div>
      <section class="transcript">
        <div class="bubble">给输入框加一点细雪或细雨，安静一点，不要抢走输入框的注意力。</div>
        <p>当然。天气只停在输入框上方大约 160px 的地方，是纯氛围动画：不读取草稿，不响应发送，也不会改动主题。</p>
        <p class="lead">在 Plugins → 输入框天气 里可以切换天气。</p>
      </section>
      <div class="composer-seat">
        <div class="card" data-composer-card>
          ${withAnchor ? '<div class="overlayAnchor" data-composer-overlay></div>' : ''}
          <div class="grow"><div class="draft"></div><div class="placeholder">Ask anything, @ to mention, / for actions</div></div>
          <div class="toolbar" data-harness-toolbar>
            <div class="tools"><span class="plus">+</span><span>DeepSeek</span></div>
            <div class="trailing"><span>Auto</span><span class="send">↑</span></div>
          </div>
          <div class="dock" data-harness-dock><span>Context 0%</span></div>
        </div>
      </div>`;
  }

  function unmountRoots() {
    for (const root of roots) {
      try { root.unmount(); } catch { /* already gone */ }
    }
    roots = [];
    const conversation = document.getElementById('conversation-stage');
    const heroFrame = document.getElementById('hero-frame-root');
    const config = document.getElementById('config-root');
    conversation.innerHTML = '';
    heroFrame.innerHTML = '';
    config.innerHTML = '';
  }

  async function nextFrames(count = 2) {
    for (let i = 0; i < count; i += 1) {
      await new Promise((resolve) => requestAnimationFrame(() => resolve()));
    }
  }

  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  async function remount(nextMode, nextLang, nextTheme) {
    if (nextMode === 'session' || nextMode === 'blank') state.mode = nextMode;
    if (nextLang === 'zh' || nextLang === 'en') state.lang = nextLang;
    if (nextTheme === 'dark' || nextTheme === 'light') state.theme = nextTheme;
    unmountRoots();
    document.documentElement.lang = state.lang === 'zh' ? 'zh-CN' : 'en';
    if (state.theme === 'dark') document.body.setAttribute('data-ds-dark-theme', '');
    else document.body.removeAttribute('data-ds-dark-theme');
    document.body.classList.toggle('blank', state.mode === 'blank');
    document.body.classList.toggle('show-config', params.get('config') === '1');

    const conversation = document.getElementById('conversation-stage');
    conversation.innerHTML = cardHtml(state.mode === 'session');

    if (state.mode === 'session') {
      const entry = byName('conversation.input.overlay');
      const anchor = conversation.querySelector('[data-composer-overlay]');
      if (entry && anchor) {
        const root = ReactDOM.createRoot(anchor);
        root.render(React.createElement(entry.Component, { sessionId: 'harness-session' }));
        roots.push(root);
      }
    }

    // Conversation's hero.frame HOC exists only inside the Conversation view;
    // `hero` is true only on the blank home. It wraps the content in real DSH.
    const frameEntry = byName('conversation.hero.frame');
    if (frameEntry) {
      const root = ReactDOM.createRoot(document.getElementById('hero-frame-root'));
      root.render(React.createElement(frameEntry.Component, {
        hero: state.mode === 'blank',
        children: React.createElement('div', { 'data-harness-frame-child': '', hidden: true }, 'conversation body'),
      }));
      roots.push(root);
    }

    const configEntry = byName('plugins.bundle.config');
    if (configEntry) {
      const root = ReactDOM.createRoot(document.getElementById('config-root'));
      root.render(React.createElement(configEntry.Component, { view: 'page', t: makeT(configEntry.locale || 'composer-weather') }));
      roots.push(root);
    }

    await nextFrames(3);
    await wait(160);
  }

  function disposePlugin() {
    if (disposed) return;
    disposed = true;
    for (const { dispose } of cleanups.splice(0).reverse()) {
      try { dispose(); } catch { /* test cleanup */ }
    }
  }

  window.__harness = {
    state,
    registrations,
    dictionaries,
    remount,
    unmountAll: unmountRoots,
    disposePlugin,
    makeT,
    get styleCount() { return document.querySelectorAll('[data-dcw-styles]').length; },
  };

  remount().then(() => { window.__harness.ready = true; });
})();
