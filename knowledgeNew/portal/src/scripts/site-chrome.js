// site-chrome.js — 全站顶栏工具：命令面板入口与深浅色切换
// 偏好与阅读页 / 系统总结共用同一份 localStorage

const PREFS_KEY = 'knowledge-learning-assistant-reader-prefs:v1';
const ICON_MOON = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z"/></svg>';
const ICON_SUN = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg>';

function readPrefs() {
  try { return JSON.parse(window.localStorage.getItem(PREFS_KEY)) || {}; } catch { return {}; }
}

function writePrefs(patch) {
  try { window.localStorage.setItem(PREFS_KEY, JSON.stringify({ ...readPrefs(), ...patch })); } catch { /* 隐私模式：本次生效即可 */ }
}

function isDark() {
  const root = document.documentElement;
  return root.dataset.theme === 'dark'
    || (!root.dataset.theme && window.matchMedia('(prefers-color-scheme: dark)').matches);
}

function syncTheme() {
  const dark = isDark();
  document.querySelectorAll('[data-site-theme-toggle]').forEach((btn) => {
    btn.innerHTML = dark ? ICON_SUN : ICON_MOON;
    const label = dark ? '切换浅色模式' : '切换深色模式';
    btn.setAttribute('aria-label', label);
    btn.title = label;
  });
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', dark ? '#1c1d1f' : '#fafaf7');
}

document.addEventListener('click', (e) => {
  const btn = e.target && e.target.closest ? e.target.closest('[data-site-theme-toggle]') : null;
  if (!btn) return;
  const root = document.documentElement;
  root.dataset.theme = isDark() ? 'light' : 'dark';
  writePrefs({ theme: root.dataset.theme });
  syncTheme();
  document.dispatchEvent(new CustomEvent('themechange', { detail: { theme: root.dataset.theme } }));
});

document.addEventListener('themechange', syncTheme);
const mq = window.matchMedia('(prefers-color-scheme: dark)');
const onSystemThemeChange = () => {
  syncTheme();
  document.dispatchEvent(new CustomEvent('themechange'));
};
if (mq.addEventListener) mq.addEventListener('change', onSystemThemeChange);
else if (mq.addListener) mq.addListener(onSystemThemeChange);

syncTheme();

// ---- 微信内右滑：从聊天直接打开的页面，第一次右滑先回知识库首页，再滑一次才退出 ----
// 只在微信内、且当前页是这个标签页的第一条浏览记录时生效；从站内其他页面跳过来的已有上级页面，不处理。
if (/MicroMessenger/i.test(navigator.userAgent) && history.length <= 1 && location.pathname !== '/') {
  // 在当前页后面垫一条记录；右滑退到被垫的那条时，把它替换成首页，这样再右滑就是退出
  history.pushState({ kbHomeGuard: true }, '');
  let guarded = true;
  window.addEventListener('popstate', (e) => {
    if (guarded && !e.state?.kbHomeGuard) {
      guarded = false;
      location.replace('/');
    }
  });
}
