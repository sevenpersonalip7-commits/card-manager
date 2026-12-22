// ============================================================================
// 1. 状態管理・マスタ引き当て
// ============================================================================
let currentPage = 'home';
let currentMonth = new Date();
let collapsedCards = {};
let collapsedYears = {};
let isCategoryChartCollapsed = true;
let isHomeMonthlyPickerOpen = false;
let homeMonthlyPickerMode = 'window'; // 'window' (前後6ヶ月) | 'all' (全期間)

let cards = [];
let transactions = [];
let bankAccounts = [];
let recurringPayments = [];
let recurringLogs = [];
let cardBillingLogs = [];
let shops = [];
let categories = [];

let shopById = new Map();
let categoryById = new Map();

function rebuildMasterMaps() {
  shopById = new Map(shops.map((s) => [s.id, s]));
  categoryById = new Map(categories.map((c) => [c.id, c]));
}

const getShopName = (tx) => shopById.get(tx.shop_id)?.name ?? '';
const getCategoryName = (tx) => categoryById.get(tx.category_id)?.name ?? '';

// ============================================================================
// 2. 共通ユーティリティ・文字列正規化・サジェスト・UIチップ
// ============================================================================
const escapeHtml = (str) =>
  String(str ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[c]));

const normalize = (str) =>
  (str ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));

const toTokens = (query) => normalize(query).split(/\s+/).filter(Boolean);

const yesNo = (v) => (v ? 'はい' : 'いいえ');

function formatAmount(num) {
  return Number(num || 0).toLocaleString('ja-JP') + '円';
}

function formatDate(date) {
  const d = new Date(date);
  const days = ['日', '月', '火', '水', '木', '金', '土'];
  return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}(${days[d.getDay()]})`;
}

function formatDateTime(value) {
  if (!value) return '';
  const d = new Date(value);
  if (isNaN(d)) return String(value);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function formatYearMonth(date) {
  return `${date.getFullYear()}年${date.getMonth() + 1}月`;
}

function isSameMonth(date1, date2) {
  return date1.getFullYear() === date2.getFullYear() && date1.getMonth() === date2.getMonth();
}

function getTodayString() {
  return new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().split('T')[0];
}

function calcBillingDate(usedDate, closingDay, billingDay) {
  const [yearStr, monthStr, dayStr] = usedDate.split('-');
  const year = parseInt(yearStr, 10);
  const month = parseInt(monthStr, 10);
  const day = parseInt(dayStr, 10);

  let billingMonth = day > closingDay ? month + 1 : month;
  billingMonth += 1;

  let billingYear = year;
  if (billingMonth > 12) {
    billingYear += Math.floor((billingMonth - 1) / 12);
    billingMonth = ((billingMonth - 1) % 12) + 1;
  }

  const lastDay = new Date(billingYear, billingMonth, 0).getDate();
  return new Date(billingYear, billingMonth - 1, Math.min(billingDay, lastDay));
}

function createBadge(text, bg, color) {
  const badge = document.createElement('span');
  badge.textContent = text;
  badge.style.fontSize = '11px';
  badge.style.background = bg;
  badge.style.color = color;
  badge.style.padding = '2px 6px';
  badge.style.borderRadius = '99px';
  return badge;
}

function createToggleChip({ label, activeLabel, inactiveLabel, checked, danger = false, onChange }) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = danger ? 'toggle-chip toggle-chip--danger' : 'toggle-chip';
  btn.setAttribute('aria-pressed', String(!!checked));

  let state = !!checked;

  const paint = () => {
    btn.setAttribute('aria-pressed', String(state));
    btn.textContent = state ? (activeLabel ?? label) : (inactiveLabel ?? label);
    btn.classList.toggle('is-active', state);
  };

  btn.addEventListener('click', () => {
    state = !state;
    paint();
    if (onChange) onChange(state);
  });

  paint();
  return {
    el: btn,
    getValue: () => state,
    setValue: (v) => { state = !!v; paint(); },
  };
}

function createCardPicker({ cardsList, value, allowAll = false, allLabel = 'すべて', onChange }) {
  const wrap = document.createElement('div');
  wrap.className = 'card-picker';

  let current = value || '';
  const buttons = [];

  const makeCardBtn = (id, title, meta) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'card-picker-btn';
    btn.dataset.cardId = id;

    const top = document.createElement('div');
    top.className = 'card-picker-top';

    const nameSpan = document.createElement('span');
    nameSpan.className = 'card-picker-name';
    nameSpan.textContent = title;

    const checkSpan = document.createElement('span');
    checkSpan.className = 'card-picker-check';
    checkSpan.textContent = '✓';

    top.append(nameSpan, checkSpan);
    btn.appendChild(top);

    if (meta) {
      const sub = document.createElement('div');
      sub.className = 'card-picker-meta';
      sub.textContent = meta;
      btn.appendChild(sub);
    }

    btn.addEventListener('click', () => {
      current = id;
      syncStyles();
      if (onChange) onChange(current);
    });

    buttons.push(btn);
    wrap.appendChild(btn);
  };

  const syncStyles = () => {
    buttons.forEach((btn) => {
      const active = btn.dataset.cardId === current;
      btn.setAttribute('aria-pressed', String(active));
      btn.classList.toggle('is-active', active);
    });
  };

  if (allowAll) {
    makeCardBtn('', allLabel, `${cardsList.length}枚対象`);
  }

  cardsList.forEach((c) => {
    makeCardBtn(c.id, c.name, `${c.brand || ''} 締${c.closing_day}/払${c.billing_day}`);
  });

  syncStyles();

  return {
    el: wrap,
    getValue: () => current,
    setValue: (v) => { current = v || ''; syncStyles(); },
  };
}

function renderDetailRows(container, row, fields) {
  if (!container) return;
  fields.forEach(([label, getValue]) => {
    const dt = document.createElement('dt');
    dt.textContent = label;
    const dd = document.createElement('dd');
    const v = getValue(row);
    dd.textContent = (v === null || v === undefined || v === '') ? '—' : String(v);
    container.append(dt, dd);
  });
}

async function withSaveGuard(btnEl, asyncFn) {
  if (!btnEl) return asyncFn();
  const originalText = btnEl.textContent;
  btnEl.disabled = true;
  btnEl.textContent = '保存中...';
  try {
    await asyncFn();
  } finally {
    btnEl.disabled = false;
    btnEl.textContent = originalText;
  }
}

function showToast(message, type = 'success', callback = null) {
  document.querySelectorAll('.toast').forEach((t) => {
    t.classList.remove('show');
    setTimeout(() => t.remove(), 300);
  });

  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.textContent = message;
  document.body.appendChild(toast);

  setTimeout(() => toast.classList.add('show'), 10);

  toast.addEventListener('click', () => {
    toast.classList.remove('show');
    setTimeout(() => {
      toast.remove();
      if (callback) callback();
    }, 300);
  });

  setTimeout(() => {
    if (toast.parentNode) {
      toast.classList.remove('show');
      setTimeout(() => toast.parentNode && toast.remove(), 300);
    }
  }, 3000);
}

function closeModal() {
  document.querySelectorAll('.modal-overlay').forEach((m) => m.remove());
  document.body.style.overflow = 'auto';
}

function buildCategoryColorMap(txList) {
  const categoryMap = {};
  txList.forEach((tx) => {
    const key = getCategoryName(tx) || '未分類';
    categoryMap[key] = (categoryMap[key] || 0) + tx.amount;
  });
  const sorted = Object.entries(categoryMap).sort((a, b) => b[1] - a[1]);
  const colorMap = {};
  sorted.forEach(([cat], i) => {
    colorMap[cat] = CHART_COLORS[i % CHART_COLORS.length];
  });
  return colorMap;
}

// ============================================================================
// 3. マスタ検索・サジェスト・登録ヘルパー
// ============================================================================
const matchMaster = (master, query) => {
  const tokens = toTokens(query);
  if (tokens.length === 0) return { hit: true, viaKeyword: false };

  const nameN = normalize(master.name);
  if (tokens.every((t) => nameN.includes(t))) return { hit: true, viaKeyword: false };

  const hayN = normalize(`${master.name} ${master.keywords ?? ''}`);
  if (tokens.every((t) => hayN.includes(t))) return { hit: true, viaKeyword: true };

  return { hit: false, viaKeyword: false };
};

const matchingIds = (masters, query, { includeDeleted = false } = {}) =>
  new Set(
    masters
      .filter((m) => (includeDeleted || !m.is_deleted) && matchMaster(m, query).hit)
      .map((m) => m.id)
  );

function setupSuggest({ input, box, getMasters, onInput, onSelect }) {
  if (!input || !box) return;

  const hide = () => {
    box.classList.remove('show');
    box.innerHTML = '';
  };

  const render = (value) => {
    const list = getMasters()
      .filter((m) => !m.is_deleted)
      .map((m) => ({ m, r: matchMaster(m, value) }))
      .filter((x) => x.r.hit)
      .slice(0, 30);

    if (list.length === 0) {
      hide();
      return;
    }

    box.innerHTML = list
      .map(({ m, r }) => {
        const alias = r.viaKeyword && m.keywords
          ? `<small class="suggest-alias">${escapeHtml(m.keywords)}</small>`
          : '';
        return `<div class="suggest-item" data-id="${escapeHtml(m.id)}">${escapeHtml(m.name)}${alias}</div>`;
      })
      .join('');
    box.classList.add('show');
  };

  const handleSelect = (e) => {
    const item = e.target.closest('.suggest-item');
    if (!item) return;
    e.preventDefault();
    const master = getMasters().find((m) => m.id === item.dataset.id);
    if (!master) return;
    hide();
    if (onSelect) onSelect(master);
  };

  box.addEventListener('mousedown', handleSelect);
  box.addEventListener('click', handleSelect);

  input.addEventListener('input', (e) => {
    if (onInput) onInput(e.target.value);
    render(e.target.value);
  });
  input.addEventListener('focus', () => render(input.value));
  input.addEventListener('blur', () => setTimeout(() => box.classList.remove('show'), 200));
}

function findMasterByName(masters, name) {
  const n = normalize(name).trim();
  if (!n) return null;
  const active = masters.filter((m) => !m.is_deleted);
  return (
    active.find((m) => normalize(m.name).trim() === n) ||
    active.find((m) => normalize(m.keywords).split(/[\s,、，]+/).includes(n)) ||
    null
  );
}

async function resolveMasterId(table, masters, name, currentId = null) {
  const trimmed = (name ?? '').trim();
  if (!trimmed) return null;

  if (currentId) {
    const cur = masters.find((m) => m.id === currentId);
    if (cur && normalize(cur.name).trim() === normalize(trimmed).trim()) return cur.id;
  }

  const found = findMasterByName(masters, trimmed);
  if (found) return found.id;

  const cols = 'id, name, keywords, sort_order, is_deleted';
  let { data, error } = await window._db.from(table).insert({ name: trimmed }).select(cols).single();

  if (error && error.code === '23505') {
    ({ data, error } = await window._db
      .from(table).select(cols).eq('name', trimmed).eq('is_deleted', false).single());
  }
  if (error) throw error;

  masters.push(data);
  rebuildMasterMaps();
  return data.id;
}

// ============================================================================
// 4. ナビゲーション・テーマ設定
// ============================================================================
const ALL_NAV_ITEMS = [
  { id: 'home', label: 'ホーム', icon: 'ph-house', required: true },
  { id: 'reserved', label: '予約', icon: 'ph-list-checks' },
  { id: 'search', label: '検索', icon: 'ph-magnifying-glass' },
  { id: 'banks', label: '口座', icon: 'ph-bank' },
  { id: 'recurring', label: '定期', icon: 'ph-arrows-clockwise' },
  { id: 'cards', label: 'カード', icon: 'ph-credit-card' },
  { id: 'bookmarks', label: 'ブクマ', icon: 'ph-bookmark-simple' },
  { id: 'monthly', label: '月別', icon: 'ph-calendar-blank' },
];

const DEFAULT_BOTTOM_NAV_IDS = ['home', 'reserved', 'search', 'banks', 'recurring'];

const ALL_DRAWER_ITEMS = [
  { id: 'home', label: 'ホーム', icon: 'ph-house' },
  { id: 'reserved', label: '予約管理', icon: 'ph-bookmark' },
  { id: 'search', label: '検索（ブクマ含む）', icon: 'ph-magnifying-glass' },
  { id: 'banks', label: '口座管理', icon: 'ph-bank' },
  { id: 'cards', label: 'カード管理', icon: 'ph-credit-card' },
  { id: 'recurring', label: '定期・サブスク', icon: 'ph-arrows-clockwise' },
  { id: 'masters', label: 'マスタ管理', icon: 'ph-tag' },
  { id: 'monthly', label: '月別一覧（旧）', icon: 'ph-calendar-blank' },
  { id: 'bookmarks', label: 'ブックマーク（旧）', icon: 'ph-bookmark' },
  { id: 'deleted', label: '削除済み一覧', icon: 'ph-trash' },
];

const THEME_KEY = 'theme-settings';
const DEFAULT_THEME = {
  mode: 'system',
  primary: '#00e8e0',
  primaryLight: '#76d5d2',
  autoLight: false,
};

function loadTheme() {
  try {
    return { ...DEFAULT_THEME, ...JSON.parse(localStorage.getItem(THEME_KEY)) };
  } catch {
    return { ...DEFAULT_THEME };
  }
}

function saveTheme(t) {
  localStorage.setItem(THEME_KEY, JSON.stringify(t));
}

function mixWithWhite(hex, ratio) {
  const n = parseInt(hex.slice(1), 16);
  const mix = (c) => Math.round(c + (255 - c) * ratio);
  const r = mix((n >> 16) & 255);
  const g = mix((n >> 8) & 255);
  const b = mix(n & 255);
  return '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
}

function isLightColor(hex) {
  const n = parseInt(hex.slice(1), 16);
  const lum = 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
  return lum > 160;
}

function resolveLight(t) {
  return t.autoLight ? mixWithWhite(t.primary, 0.45) : t.primaryLight;
}

function resolveThemeMode(mode) {
  if (mode === 'dark' || mode === 'light') return mode;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function applyTheme(t) {
  const root = document.documentElement;
  const light = resolveLight(t);
  const activeMode = resolveThemeMode(t.mode);

  root.setAttribute('data-theme', activeMode);
  root.style.setProperty('--primary', t.primary);
  root.style.setProperty('--primary-light', light);
  root.style.setProperty('--on-primary', isLightColor(t.primary) ? '#1a1a2e' : '#ffffff');
  root.style.setProperty('--on-primary-light', isLightColor(light) ? '#1a1a2e' : '#ffffff');
}

let themeSettings = loadTheme();
applyTheme(themeSettings);

window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
  if (themeSettings.mode === 'system') applyTheme(themeSettings);
});

function loadNavSettings() {
  try {
    const saved = localStorage.getItem('nav-settings');
    if (saved) {
      const parsed = JSON.parse(saved);
      parsed.bottomNav = parsed.bottomNav || [];
      parsed.drawerNav = parsed.drawerNav || [];
      ALL_NAV_ITEMS.forEach((i) => {
        if (!parsed.bottomNav.some((n) => n.id === i.id)) {
          parsed.bottomNav.push({ id: i.id, visible: DEFAULT_BOTTOM_NAV_IDS.includes(i.id) });
        }
      });
      ALL_DRAWER_ITEMS.forEach((i) => {
        if (!parsed.drawerNav.some((n) => n.id === i.id)) parsed.drawerNav.push({ id: i.id });
      });
      return parsed;
    }
  } catch (e) {
    console.error(e);
  }
  return {
    bottomNav: ALL_NAV_ITEMS.map((i) => ({ id: i.id, visible: DEFAULT_BOTTOM_NAV_IDS.includes(i.id) })),
    drawerNav: ALL_DRAWER_ITEMS.map((i) => ({ id: i.id })),
  };
}

function saveNavSettings(settings) {
  localStorage.setItem('nav-settings', JSON.stringify(settings));
}

let navSettings = loadNavSettings();

// ============================================================================
// 5. 初期化・認証・Service Worker・データロード
// ============================================================================
document.addEventListener('DOMContentLoaded', async () => {
  registerServiceWorker();
  await checkAuth();
});

async function checkAuth() {
  const progress = document.getElementById('progress-bar');
  const setProgress = (pct) => {
    if (progress) progress.style.width = pct + '%';
  };

  const withTimeout = (promise, ms = 10000) => {
    let timer;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('読み込みがタイムアウトしました')), ms);
    });
    return Promise.race([promise.finally(() => clearTimeout(timer)), timeout]);
  };

  fetch('https://api.github.com/repos/sevenpersonalip7-commits/card-manager/commits/main', { cache: 'no-store' })
    .then((r) => r.json())
    .then((data) => {
      const date = new Date(data.commit.committer.date);
      const formatted = `${date.getFullYear()}/${String(date.getMonth() + 1).padStart(2, '0')}/${String(date.getDate()).padStart(2, '0')} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
      sessionStorage.setItem('app-version', data.sha.substring(0, 7));
      sessionStorage.setItem('app-version-date', formatted);
    })
    .catch(() => {});

  try {
    setProgress(50);
    const { data: { session } } = await withTimeout(window._db.auth.getSession());
    setProgress(80);
    if (session) {
      await withTimeout(loadData());
      setProgress(100);
      renderApp();
    } else {
      setProgress(100);
      renderLogin();
    }
  } catch (error) {
    console.error(error);
    showToast('⚠️ エラー：認証チェックに失敗しました', 'warning');
    renderLogin();
  }
}

function renderLogin() {
  const app = document.getElementById('app');
  const template = document.getElementById('tmpl-login');
  app.replaceChildren();

  const clone = template.content.cloneNode(true);
  const loginBtn = clone.querySelector('#btn-login');
  const passwordInput = clone.querySelector('#login-password');

  if (loginBtn) loginBtn.addEventListener('click', login);
  if (passwordInput) {
    passwordInput.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') login();
    });
  }
  app.appendChild(clone);
}

async function login() {
  const email = document.getElementById('login-email').value.trim();
  const password = document.getElementById('login-password').value;
  const errorEl = document.getElementById('login-error');

  if (!email || !password) {
    if (errorEl) {
      errorEl.textContent = 'メールアドレスとパスワードを入力してください';
      errorEl.style.display = 'block';
    }
    return;
  }

  const { error } = await window._db.auth.signInWithPassword({ email, password });
  if (error) {
    if (errorEl) {
      errorEl.textContent = 'メールアドレスまたはパスワードが違います';
      errorEl.style.display = 'block';
    }
  } else {
    await loadData();
    renderApp();
  }
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;

  navigator.serviceWorker.register('./service-worker.js').then((reg) => {
    reg.addEventListener('updatefound', () => {
      const newWorker = reg.installing;
      newWorker.addEventListener('statechange', () => {
        if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
          showToast('🔄 新バージョンがあります。タップして更新', 'warning', () => {
            newWorker.postMessage('skipWaiting');
            window.location.reload();
          });
        }
      });
    });
  });

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    window.location.reload();
  });
}

async function loadData() {
  try {
    const [
      { data: cardsData, error: cardsError },
      { data: transData, error: transError },
      { data: bankData, error: bankError },
      { data: recurringData, error: recurringError },
      { data: logsData, error: logsError },
      { data: cLogs, error: cLogsError },
      { data: shopsData, error: shopsError },
      { data: catsData, error: catsError },
    ] = await Promise.all([
      window._db.from('cards').select('*').eq('is_deleted', false).order('created_at'),
      window._db.from('transactions').select('*').eq('is_deleted', false).order('used_date'),
      window._db.from('bank_accounts').select('*').eq('is_deleted', false).order('created_at'),
      window._db.from('recurring_payments').select('*').eq('is_deleted', false).order('billing_day'),
      window._db.from('recurring_payment_logs').select('*').order('processed_at', { ascending: false }),
      window._db.from('card_billing_logs').select('*'),
      window._db.from('shops').select('id, name, keywords, sort_order, is_deleted').order('sort_order').order('name'),
      window._db.from('categories').select('id, name, keywords, sort_order, is_deleted').order('sort_order').order('name'),
    ]);

    if (cardsError) throw cardsError;
    if (transError) throw transError;
    if (bankError) throw bankError;
    if (recurringError) throw recurringError;
    if (logsError) throw logsError;
    if (shopsError) throw shopsError;
    if (catsError) throw catsError;

    cards = cardsData || [];
    transactions = transData || [];
    bankAccounts = bankData || [];
    recurringPayments = recurringData || [];
    recurringLogs = logsData || [];
    cardBillingLogs = (!cLogsError && cLogs) ? cLogs : [];
    shops = shopsData || [];
    categories = catsData || [];
    rebuildMasterMaps();

    await syncRecurringCardTransactions(1);
  } catch (e) {
    showToast('⚠️ データの読み込みに失敗しました', 'warning');
    console.error(e);
    cards = [];
    transactions = [];
    bankAccounts = [];
    recurringPayments = [];
    recurringLogs = [];
    cardBillingLogs = [];
    shops = [];
    categories = [];
    rebuildMasterMaps();
  }
}

// ============================================================================
// 6. アプリ枠・ドロワー・ページルーティング
// ============================================================================
function navigate(page) {
  currentPage = page;
  renderApp();
}

function navigateDrawer(page) {
  navigate(page);
}

function renderApp() {
  const app = document.getElementById('app');
  app.replaceChildren();

  const appClone = document.getElementById('tmpl-app').content.cloneNode(true);
  const hamburgerBtn = appClone.getElementById('btn-hamburger');
  const overlay = appClone.getElementById('drawer-overlay');
  const drawer = appClone.getElementById('drawer');
  const checkUpdateBtn = appClone.getElementById('btn-check-update');
  const logoutBtn = appClone.getElementById('btn-logout');

  const setDrawerOpen = (open) => {
    if (!drawer || !overlay) return;
    drawer.style.left = open ? '0px' : '-280px';
    overlay.style.display = open ? 'block' : 'none';
    if (open) {
      window._db.auth.getSession().then(({ data: { session } }) => {
        const emailEl = document.getElementById('drawer-email');
        if (emailEl && session) emailEl.textContent = session.user.email;
      });
      const updatedEl = document.getElementById('last-updated');
      const date = sessionStorage.getItem('app-version-date');
      if (updatedEl && date) updatedEl.textContent = `最終更新：${date}`;
    }
  };

  if (hamburgerBtn) hamburgerBtn.addEventListener('click', () => setDrawerOpen(drawer.style.left !== '0px'));
  if (overlay) overlay.addEventListener('click', () => setDrawerOpen(false));
  if (checkUpdateBtn) checkUpdateBtn.addEventListener('click', checkUpdate);
  if (logoutBtn) logoutBtn.addEventListener('click', logout);

  const drawerNav = appClone.getElementById('drawer-nav');
  const drawerItemTmpl = document.getElementById('tmpl-drawer-item');
  if (drawerNav && drawerItemTmpl) {
    navSettings.drawerNav.forEach((n) => {
      const item = ALL_DRAWER_ITEMS.find((i) => i.id === n.id);
      if (!item) return;
      const clone = drawerItemTmpl.content.cloneNode(true);
      const btn = clone.querySelector('button');
      btn.addEventListener('click', () => {
        setDrawerOpen(false);
        navigateDrawer(item.id);
      });
      if (currentPage === item.id) btn.classList.add('drawer-active');
      clone.querySelector('i').classList.add(item.icon);
      clone.querySelector('.item-label').textContent = item.label;
      drawerNav.appendChild(clone);
    });

    const settingsClone = drawerItemTmpl.content.cloneNode(true);
    const settingsBtn = settingsClone.querySelector('button');
    settingsBtn.addEventListener('click', () => {
      setDrawerOpen(false);
      navigateDrawer('settings');
    });
    if (currentPage === 'settings') settingsBtn.classList.add('drawer-active');
    settingsClone.querySelector('i').classList.add('ph-gear');
    settingsClone.querySelector('.item-label').textContent = 'ナビ設定';
    drawerNav.appendChild(settingsClone);
  }

  const bottomNav = appClone.getElementById('bottom-nav');
  const bottomNavTmpl = document.getElementById('tmpl-bottom-nav-item');
  if (bottomNav && bottomNavTmpl) {
    navSettings.bottomNav.filter((n) => n.visible).forEach((n) => {
      const item = ALL_NAV_ITEMS.find((i) => i.id === n.id);
      if (!item) return;
      const clone = bottomNavTmpl.content.cloneNode(true);
      const btn = clone.querySelector('button');
      btn.addEventListener('click', () => navigate(item.id));
      if (currentPage === item.id) btn.classList.add('active');
      clone.querySelector('i').classList.add(item.icon);
      clone.querySelector('.item-label').textContent = item.label;
      bottomNav.appendChild(clone);
    });
  }

  const fabContainer = appClone.getElementById('fab-container');
  const fabTmpl = document.getElementById('tmpl-fab');
  if (currentPage !== 'cards' && currentPage !== 'masters' && fabContainer && fabTmpl) {
    const fabClone = fabTmpl.content.cloneNode(true);
    const fabBtn = fabClone.querySelector('#btn-fab');
    if (fabBtn) fabBtn.addEventListener('click', () => showTransactionModal(null));
    fabContainer.appendChild(fabClone);
  }

  app.appendChild(appClone);
  renderPage();
}

function renderPage() {
  const el = document.getElementById('main-content');
  if (!el) return;

  const pageMap = {
    home: renderHome,
    monthly: renderMonthly,
    reserved: renderReserved,
    cards: renderCards,
    banks: renderBanks,
    recurring: renderRecurring,
    bookmarks: renderBookmarks,
    search: renderSearch,
    masters: renderMasters,
    'category-detail': renderCategoryDetail,
    deleted: renderDeleted,
    settings: renderNavSettings,
  };

  const content = pageMap[currentPage] ? pageMap[currentPage]() : '';
  if (content instanceof Node) {
    el.replaceChildren(content);
  } else {
    el.innerHTML = content;
  }
}

async function logout() {
  await window._db.auth.signOut();
  renderLogin();
}

async function checkUpdate() {
  showToast('🔄 更新を確認しています…', 'warning');
  try {
    const res = await fetch('https://api.github.com/repos/sevenpersonalip7-commits/card-manager/commits/main', { cache: 'no-store' });
    if (!res.ok) throw new Error(`GitHub API エラー: ${res.status}`);
    const data = await res.json();
    if (!data?.sha) throw new Error('SHA取得失敗');

    const latestSha = data.sha.substring(0, 7);
    const currentSha = sessionStorage.getItem('app-version');

    const el = document.getElementById('last-updated');
    if (el) {
      const date = new Date(data.commit.committer.date);
      const formatted = `${date.getFullYear()}/${String(date.getMonth() + 1).padStart(2, '0')}/${String(date.getDate()).padStart(2, '0')} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
      el.innerHTML = `最終更新：${formatted}<br>${latestSha}<br>${escapeHtml(data.commit.message.split('\n')[0])}`;
    }

    if (currentSha === latestSha) {
      showToast('✅ すでに最新版です');
      return;
    }

    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister()));
    }
    const keys = await caches.keys();
    await Promise.all(keys.map((k) => caches.delete(k)));

    sessionStorage.setItem('app-version', latestSha);
    showToast('🎉 最新版に更新しました！リロードします', 'success');
    setTimeout(() => {
      window.location.href = `${window.location.pathname}?t=${Date.now()}`;
    }, 1500);
  } catch (e) {
    console.error('更新確認エラー:', e);
    showToast(`⚠️ 更新確認に失敗しました: ${e.message}`, 'warning');
  }
}

// ============================================================================
// 7. 定期支払い・引き落としログ・カード定期自動起票ロジック
// ============================================================================
const FREQUENCY_LABELS = {
  monthly: '毎月',
  bimonthly: '隔月',
  quarterly: '四半期（3ヶ月ごと）',
  biannual: '年2回（6ヶ月ごと）',
  annual: '年1回',
};

const FREQUENCY_MONTHS = {
  monthly: 1,
  bimonthly: 2,
  quarterly: 3,
  biannual: 6,
  annual: 12,
};

function isRecurringDueThisMonth(payment, targetDate) {
  const start = new Date(payment.start_date);
  const target = new Date(targetDate.getFullYear(), targetDate.getMonth(), 1);
  const startMonth = new Date(start.getFullYear(), start.getMonth(), 1);
  if (target < startMonth) return false;

  const monthDiff = (target.getFullYear() - startMonth.getFullYear()) * 12 + (target.getMonth() - startMonth.getMonth());
  const interval = FREQUENCY_MONTHS[payment.frequency] || 1;
  return monthDiff % interval === 0;
}

function isRecurringProcessed(paymentId, year, month) {
  return recurringLogs.some((log) => log.recurring_payment_id === paymentId && log.target_year === year && log.target_month === month);
}

function isCardBillingProcessed(cardId, year, month) {
  return cardBillingLogs.some((log) => log.card_id === cardId && log.target_year === year && log.target_month === month);
}

function buildRecurringUsedDate(payment, year, month) {
  const lastDay = new Date(year, month, 0).getDate();
  const day = Math.min(Math.max(Number(payment.billing_day) || 1, 1), lastDay);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function hasRecurringTransaction(paymentId, year, month) {
  return transactions.some(
    (tx) =>
      tx.recurring_payment_id === paymentId &&
      Number(tx.recurring_target_year) === year &&
      Number(tx.recurring_target_month) === month
  );
}

async function hasRecurringTransactionInDb(paymentId, year, month) {
  const { count, error } = await window._db
    .from('transactions')
    .select('id', { count: 'exact', head: true })
    .eq('recurring_payment_id', paymentId)
    .eq('recurring_target_year', year)
    .eq('recurring_target_month', month);
  if (error) throw error;
  return (count || 0) > 0;
}

let isSyncingRecurringTx = false;

async function syncRecurringCardTransactions(monthsAhead = 1) {
  if (isSyncingRecurringTx || !window._db) return;
  isSyncingRecurringTx = true;

  try {
    const now = new Date();
    const targets = [];
    for (let offset = 0; offset <= monthsAhead; offset++) {
      const d = new Date(now.getFullYear(), now.getMonth() + offset, 1);
      targets.push({ year: d.getFullYear(), month: d.getMonth() + 1, date: d });
    }

    const inserts = [];
    for (const rp of recurringPayments) {
      if (!rp.is_active || rp.is_deleted || !rp.card_id) continue;
      if (rp.auto_generate === false) continue;

      for (const t of targets) {
        if (!isRecurringDueThisMonth(rp, t.date)) continue;
        if (hasRecurringTransaction(rp.id, t.year, t.month)) continue;
        if (await hasRecurringTransactionInDb(rp.id, t.year, t.month)) continue;

        inserts.push({
          card_id: rp.card_id,
          used_date: buildRecurringUsedDate(rp, t.year, t.month),
          amount: rp.amount,
          shop_id: rp.shop_id || null,
          category_id: rp.category_id || null,
          detail: rp.memo ? `[定期] ${rp.name} / ${rp.memo}` : `[定期] ${rp.name}`,
          is_confirmed: true,
          is_bookmarked: false,
          recurring_payment_id: rp.id,
          recurring_target_year: t.year,
          recurring_target_month: t.month,
        });
      }
    }

    if (inserts.length === 0) return;

    const { error } = await window._db.from('transactions').insert(inserts);
    if (error && error.code !== '23505') throw error;

    const { data: freshTx, error: txErr } = await window._db
      .from('transactions')
      .select('*')
      .eq('is_deleted', false)
      .order('used_date');
    if (!txErr && freshTx) {
      transactions = freshTx;
    }
    showToast(`🔄 定期サブスクを${inserts.length}件自動追加しました`);
  } catch (e) {
    console.error('定期サブスク自動起票エラー:', e);
  } finally {
    isSyncingRecurringTx = false;
  }
}

// ============================================================================
// 8. ホーム画面・月別推移パネル・カテゴリグラフ
// ============================================================================
const CHART_COLORS = [
  '#6ec6cf', '#a78bfa', '#f472b6', '#fb923c',
  '#34d399', '#60a5fa', '#fbbf24', '#e879f9',
  '#4ade80', '#f87171',
];

let homeSortKey = 'dueDate';
let homeSortOrder = 'asc';

function changeMonth(diff) {
  currentMonth = new Date(currentMonth.getFullYear(), currentMonth.getMonth() + diff, 1);
  renderPage();
}

function expandAllCards() {
  cards.forEach((c) => { collapsedCards[c.id] = false; });
  bankAccounts.forEach((b) => { collapsedCards[`account-${b.id}`] = false; });
  renderPage();
}

function collapseAllCards() {
  cards.forEach((c) => { collapsedCards[c.id] = true; });
  bankAccounts.forEach((b) => { collapsedCards[`account-${b.id}`] = true; });
  renderPage();
}

function calcMonthSummary(targetMonth) {
  const cardTotal = transactions.reduce((sum, tx) => {
    const card = cards.find((c) => c.id === tx.card_id);
    if (!card) return sum;
    const billing = calcBillingDate(tx.used_date, card.closing_day, card.billing_day);
    return isSameMonth(billing, targetMonth) ? sum + tx.amount : sum;
  }, 0);

  const monthStart = new Date(targetMonth.getFullYear(), targetMonth.getMonth(), 1);
  const recurringTotal = recurringPayments.reduce((sum, rp) => {
    if (!rp.is_active || rp.is_deleted || rp.card_id) return sum;
    const startMonth = new Date(new Date(rp.start_date).getFullYear(), new Date(rp.start_date).getMonth(), 1);
    if (startMonth <= monthStart && isRecurringDueThisMonth(rp, targetMonth)) {
      return sum + rp.amount;
    }
    return sum;
  }, 0);

  return { date: monthStart, cardTotal, recurringTotal, total: cardTotal + recurringTotal };
}

function buildMonthlyTotalsMap() {
  const monthMap = {};

  transactions.forEach((tx) => {
    const card = cards.find((c) => c.id === tx.card_id);
    if (!card) return;
    const billing = calcBillingDate(tx.used_date, card.closing_day, card.billing_day);
    const key = `${billing.getFullYear()}-${String(billing.getMonth() + 1).padStart(2, '0')}`;
    if (!monthMap[key]) monthMap[key] = { date: billing, cardTotal: 0, recurringTotal: 0 };
    monthMap[key].cardTotal += tx.amount;
  });

  const now = new Date();
  const maxYear = Math.max(now.getFullYear(), currentMonth.getFullYear());
  recurringPayments.forEach((rp) => {
    if (!rp.is_active || rp.is_deleted || rp.card_id) return;
    const start = new Date(rp.start_date);
    for (let y = start.getFullYear(); y <= maxYear; y++) {
      const mStart = y === start.getFullYear() ? start.getMonth() + 1 : 1;
      const mEnd = y === maxYear ? Math.max(now.getMonth() + 1, currentMonth.getMonth() + 1) : 12;
      for (let m = mStart; m <= mEnd; m++) {
        const checkDate = new Date(y, m - 1, 1);
        if (isRecurringDueThisMonth(rp, checkDate)) {
          const key = `${y}-${String(m).padStart(2, '0')}`;
          if (!monthMap[key]) monthMap[key] = { date: checkDate, cardTotal: 0, recurringTotal: 0 };
          monthMap[key].recurringTotal += rp.amount;
        }
      }
    }
  });

  return Object.entries(monthMap)
    .map(([key, val]) => [key, { ...val, total: val.cardTotal + val.recurringTotal }])
    .sort((a, b) => a[0].localeCompare(b[0]));
}

function buildMonthlyWindowEntries(centerDate, backMonths = 6, aheadMonths = 6) {
  const entries = [];
  for (let offset = -backMonths; offset <= aheadMonths; offset++) {
    const d = new Date(centerDate.getFullYear(), centerDate.getMonth() + offset, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    entries.push([key, calcMonthSummary(d)]);
  }
  return entries;
}

function renderHomeMonthlyPickerPanel() {
  const entries = homeMonthlyPickerMode === 'all'
    ? buildMonthlyTotalsMap()
    : buildMonthlyWindowEntries(currentMonth, 6, 6);

  const panel = document.createElement('div');
  panel.className = 'card';
  panel.style.marginTop = '8px';
  panel.style.marginBottom = '12px';
  panel.style.padding = '12px';

  const header = document.createElement('div');
  header.style.display = 'flex';
  header.style.justifyContent = 'space-between';
  header.style.alignItems = 'center';
  header.style.gap = '8px';
  header.style.marginBottom = '8px';
  header.style.flexWrap = 'wrap';

  const title = document.createElement('div');
  title.textContent = homeMonthlyPickerMode === 'all'
    ? '月別引き落とし金額（全期間）'
    : '月別引き落とし金額（前後6ヶ月）';
  title.style.fontWeight = '500';
  title.style.fontSize = '13px';

  const actions = document.createElement('div');
  actions.style.display = 'flex';
  actions.style.gap = '6px';

  const modeBtn = document.createElement('button');
  modeBtn.type = 'button';
  modeBtn.className = 'btn btn-ghost';
  modeBtn.textContent = homeMonthlyPickerMode === 'all' ? '前後6ヶ月' : '全期間';
  modeBtn.style.padding = '4px 8px';
  modeBtn.style.fontSize = '12px';
  modeBtn.addEventListener('click', () => {
    homeMonthlyPickerMode = homeMonthlyPickerMode === 'all' ? 'window' : 'all';
    renderPage();
  });

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'btn btn-ghost';
  closeBtn.textContent = '閉じる';
  closeBtn.style.padding = '4px 8px';
  closeBtn.style.fontSize = '12px';
  closeBtn.addEventListener('click', () => {
    isHomeMonthlyPickerOpen = false;
    renderPage();
  });

  actions.append(modeBtn, closeBtn);
  header.append(title, actions);
  panel.appendChild(header);

  if (entries.length === 0) {
    const empty = document.createElement('div');
    empty.textContent = '月別データがありません';
    empty.style.color = 'var(--text-muted)';
    empty.style.fontSize = '13px';
    panel.appendChild(empty);
    return panel;
  }

  const maxTotal = Math.max(...entries.map(([, v]) => v.total), 1);
  const grid = document.createElement('div');
  grid.style.display = 'flex';
  grid.style.overflowX = 'auto';
  grid.style.gap = '8px';
  grid.style.paddingBottom = '4px';

  let selectedBtn = null;

  entries.forEach(([key, val]) => {
    const [y, m] = key.split('-').map(Number);
    const isSelected = currentMonth.getFullYear() === y && currentMonth.getMonth() + 1 === m;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.style.flex = '0 0 132px';
    btn.style.textAlign = 'left';
    btn.style.padding = '8px 10px';
    btn.style.borderRadius = '10px';
    btn.style.border = isSelected ? '1.5px solid var(--primary)' : '1px solid var(--border, rgba(128,128,128,0.25))';
    btn.style.background = isSelected ? 'var(--surface-muted)' : 'transparent';
    btn.style.color = 'var(--text)';
    btn.style.cursor = 'pointer';

    if (isSelected) selectedBtn = btn;

    const label = document.createElement('div');
    label.textContent = `${y}年${m}月`;
    label.style.fontSize = '12px';
    label.style.color = 'var(--text-muted)';

    const amount = document.createElement('div');
    amount.textContent = formatAmount(val.total);
    amount.style.fontSize = '14px';
    amount.style.fontWeight = '500';
    amount.style.marginTop = '2px';

    const barTrack = document.createElement('div');
    barTrack.style.height = '4px';
    barTrack.style.borderRadius = '99px';
    barTrack.style.background = 'rgba(128,128,128,0.2)';
    barTrack.style.marginTop = '6px';
    barTrack.style.overflow = 'hidden';

    const barFill = document.createElement('div');
    barFill.style.height = '100%';
    barFill.style.width = `${Math.round((val.total / maxTotal) * 100)}%`;
    barFill.style.background = isSelected ? 'var(--primary)' : 'var(--primary-light)';
    barTrack.appendChild(barFill);

    btn.append(label, amount, barTrack);
    btn.addEventListener('click', () => {
      currentMonth = new Date(y, m - 1, 1);
      renderPage();
    });
    grid.appendChild(btn);
  });

  panel.appendChild(grid);

  if (selectedBtn) {
    setTimeout(() => {
      selectedBtn.scrollIntoView({ behavior: 'auto', inline: 'center', block: 'nearest' });
    }, 0);
  }

  return panel;
}

function renderHome() {
  const targetTx = transactions.filter((tx) => {
    const card = cards.find((c) => c.id === tx.card_id);
    if (!card) return false;
    return isSameMonth(calcBillingDate(tx.used_date, card.closing_day, card.billing_day), currentMonth);
  });

  const displayRecurring = recurringPayments.filter((rp) => {
    if (!rp.is_active || rp.is_deleted || rp.card_id) return false;
    const startMonth = new Date(new Date(rp.start_date).getFullYear(), new Date(rp.start_date).getMonth(), 1);
    const currentMonthStart = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), 1);
    return startMonth <= currentMonthStart && isRecurringDueThisMonth(rp, currentMonth);
  });

  const grandTotalAmount = targetTx.reduce((sum, tx) => sum + tx.amount, 0) + displayRecurring.reduce((sum, rp) => sum + rp.amount, 0);
  const confirmedCount = targetTx.filter((tx) => tx.is_confirmed).length;
  const unconfirmedCount = targetTx.length - confirmedCount;
  const categoryColorMap = buildCategoryColorMap(targetTx);

  const accountGroups = bankAccounts.map((account) => {
    const cardGroups = cards
      .filter((c) => c.bank_account_id === account.id)
      .map((card) => {
        const cardTx = targetTx.filter((tx) => tx.card_id === card.id);
        const total = cardTx.reduce((sum, tx) => sum + tx.amount, 0);
        const lastDay = new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 0).getDate();
        const billingDay = Math.min(card.billing_day, lastDay);
        return {
          card,
          transactions: cardTx,
          total,
          billingDate: `${currentMonth.getMonth() + 1}/${billingDay}`,
          rawBillingDate: new Date(currentMonth.getFullYear(), currentMonth.getMonth(), billingDay),
        };
      })
      .filter((g) => g.transactions.length > 0)
      .sort((a, b) => {
        let cmp = 0;
        if (homeSortKey === 'amount') cmp = a.total - b.total;
        else if (homeSortKey === 'dueDate') cmp = a.rawBillingDate - b.rawBillingDate;
        else if (homeSortKey === 'count') cmp = a.transactions.length - b.transactions.length;
        else cmp = a.card.name.localeCompare(b.card.name, 'ja');
        return homeSortOrder === 'asc' ? cmp : -cmp;
      });

    const accountRecurring = displayRecurring.filter((rp) => rp.bank_account_id === account.id);
    const cardsTotal = cardGroups.reduce((sum, g) => sum + g.total, 0);
    const recurringTotal = accountRecurring.reduce((sum, rp) => sum + rp.amount, 0);

    return { account, cardGroups, recurring: accountRecurring, accountTotal: cardsTotal + recurringTotal };
  }).filter((ag) => ag.cardGroups.length > 0 || ag.recurring.length > 0);

  const clone = document.getElementById('tmpl-home').content.cloneNode(true);
  const monthNav = clone.querySelector('.month-nav');
  const monthLabel = clone.querySelector('.month-label');
  monthLabel.textContent = formatYearMonth(currentMonth);
  clone.querySelector('.summary-amount').textContent = formatAmount(grandTotalAmount);
  clone.querySelector('.summary-sub').textContent = `確定 ${confirmedCount}件 ／ 未確定 ${unconfirmedCount}件`;

  clone.querySelector('#btn-prev-month').addEventListener('click', () => changeMonth(-1));
  clone.querySelector('#btn-next-month').addEventListener('click', () => changeMonth(1));

  const pickerBtn = document.createElement('button');
  pickerBtn.type = 'button';
  pickerBtn.className = 'btn btn-ghost';
  pickerBtn.style.padding = '4px 10px';
  pickerBtn.style.fontSize = '12px';
  pickerBtn.textContent = isHomeMonthlyPickerOpen ? '月別を隠す' : '月別一覧';
  pickerBtn.addEventListener('click', () => {
    isHomeMonthlyPickerOpen = !isHomeMonthlyPickerOpen;
    renderPage();
  });
  monthNav.appendChild(pickerBtn);

  let touchStartX = 0;
  monthLabel.addEventListener('touchstart', (e) => { touchStartX = e.touches[0].clientX; }, { passive: true });
  monthLabel.addEventListener('touchend', (e) => {
    const diff = touchStartX - e.changedTouches[0].clientX;
    if (Math.abs(diff) >= 50) changeMonth(diff > 0 ? 1 : -1);
  }, { passive: true });

  const currentBtn = clone.querySelector('#btn-current-month');
  const now = new Date();
  const isThisMonth = isSameMonth(currentMonth, now);
  currentBtn.disabled = isThisMonth;
  currentBtn.style.opacity = isThisMonth ? '0.4' : '1';
  currentBtn.style.cursor = isThisMonth ? 'default' : 'pointer';
  currentBtn.textContent = isThisMonth ? '今月' : '今月へ戻る';
  if (!isThisMonth) {
    currentBtn.addEventListener('click', () => {
      currentMonth = new Date(now.getFullYear(), now.getMonth(), 1);
      renderPage();
    });
  }

  const rootDiv = clone.firstElementChild;
  const summaryCard = rootDiv.querySelector('.card');
  if (isHomeMonthlyPickerOpen) {
    summaryCard.after(renderHomeMonthlyPickerPanel());
  }

  if (accountGroups.length > 0) {
    const toggleButtons = clone.querySelector('.toggle-buttons');
    toggleButtons.style.display = 'flex';
    clone.querySelector('#btn-expand-all').addEventListener('click', expandAllCards);
    clone.querySelector('#btn-collapse-all').addEventListener('click', collapseAllCards);

    const sortSelect = clone.querySelector('#home-sort-key');
    sortSelect.value = homeSortKey;
    sortSelect.addEventListener('change', (e) => {
      homeSortKey = e.target.value;
      renderPage();
    });

    const orderBtn = clone.querySelector('#home-sort-order-btn');
    const orderIcon = clone.querySelector('#home-sort-order-icon');
    const orderText = clone.querySelector('#home-sort-order-text');
    orderIcon.className = homeSortOrder === 'asc' ? 'ph-bold ph-sort-ascending' : 'ph-bold ph-sort-descending';
    orderText.textContent = homeSortOrder === 'asc' ? '昇順' : '降順';
    orderBtn.addEventListener('click', () => {
      homeSortOrder = homeSortOrder === 'asc' ? 'desc' : 'asc';
      renderPage();
    });
  }

  if (targetTx.length > 0) {
    const chartNode = renderCategoryChart(targetTx);
    if (chartNode) clone.querySelector('.chart-container').appendChild(chartNode);
  }

  if (accountGroups.length === 0) {
    clone.querySelector('.no-data').style.display = 'block';
    return clone;
  }

  const groupsContainer = clone.querySelector('.card-groups-container');
  const tmplAccount = document.getElementById('tmpl-account-group');
  const tmplCardGroup = document.getElementById('tmpl-card-group');
  const tmplTx = document.getElementById('tmpl-transaction-item');
  const tmplRecItem = document.getElementById('tmpl-home-recurring-item');

  accountGroups.forEach((ag) => {
    const accountClone = tmplAccount.content.cloneNode(true);
    const accKey = `account-${ag.account.id}`;
    const isAccountCollapsed = collapsedCards[accKey] ?? false;

    const accHeader = accountClone.querySelector('.account-header');
    const accIcon = accountClone.querySelector('.account-header .toggle-icon');
    const accBody = accountClone.querySelector('.account-cards-container');

    accIcon.classList.add(isAccountCollapsed ? 'ph-caret-right' : 'ph-caret-down');
    accBody.style.display = isAccountCollapsed ? 'none' : 'block';
    accountClone.querySelector('.account-name').textContent = `🏦 ${ag.account.name}`;
    accountClone.querySelector('.account-total-amount').textContent = formatAmount(ag.accountTotal);

    accHeader.addEventListener('click', () => {
      const next = !(collapsedCards[accKey] ?? false);
      collapsedCards[accKey] = next;
      accBody.style.display = next ? 'none' : 'block';
      accIcon.classList.toggle('ph-caret-down', !next);
      accIcon.classList.toggle('ph-caret-right', next);
    });

    ag.recurring.forEach((rec) => {
      const recClone = tmplRecItem.content.cloneNode(true);
      recClone.querySelector('.rec-name').textContent = rec.name;
      recClone.querySelector('.rec-meta').textContent = `${rec.billing_day}日 ${FREQUENCY_LABELS[rec.frequency]}`;
      recClone.querySelector('.rec-amount').textContent = formatAmount(rec.amount);
      accBody.appendChild(recClone);
    });

    ag.cardGroups.forEach((g) => {
      const cardGroupClone = tmplCardGroup.content.cloneNode(true);
      const isCollapsed = collapsedCards[g.card.id] ?? true;
      const totalRow = cardGroupClone.querySelector('.card-total-row');
      const icon = cardGroupClone.querySelector('.toggle-icon');
      const groupBody = cardGroupClone.querySelector('.card-group-body');

      icon.classList.add(isCollapsed ? 'ph-caret-right' : 'ph-caret-down');
      groupBody.style.display = isCollapsed ? 'none' : 'block';
      cardGroupClone.querySelector('.card-name').textContent = g.card.name;
      cardGroupClone.querySelector('.card-date').textContent = g.billingDate;
      cardGroupClone.querySelector('.card-count').textContent = `(${g.transactions.length}件)`;
      cardGroupClone.querySelector('.card-total-amount').textContent = formatAmount(g.total);

      totalRow.addEventListener('click', () => {
        const next = !(collapsedCards[g.card.id] ?? true);
        collapsedCards[g.card.id] = next;
        groupBody.style.display = next ? 'none' : 'block';
        icon.classList.toggle('ph-caret-down', !next);
        icon.classList.toggle('ph-caret-right', next);
      });

      window.cardTxSortState = window.cardTxSortState || {};
      const sortState = window.cardTxSortState[g.card.id] || (window.cardTxSortState[g.card.id] = { key: 'usedDate', order: 'desc' });

      const txContainer = cardGroupClone.querySelector('.card-transactions');
      const sortSelect = cardGroupClone.querySelector('.home-tran-sort-key');
      const sortBtn = cardGroupClone.querySelector('.home-tran-sort-order-btn');
      const sortIcon = cardGroupClone.querySelector('.home-tran-sort-order-icon');
      const sortText = cardGroupClone.querySelector('.home-tran-sort-order-text');

      const renderTransactionsList = () => {
        txContainer.innerHTML = '';
        const sortedTx = sortTransactions(g.transactions, sortState.key, sortState.order);
        sortedTx.forEach((tx) => {
          const txClone = tmplTx.content.cloneNode(true);
          txClone.querySelector('.transaction-item').addEventListener('click', () => openEditTransaction(tx.id));
          txClone.querySelector('.shop-name').textContent = getShopName(tx) || '（購入先未設定）';

          const badge = txClone.querySelector('.badge');
          badge.className = `badge ${tx.is_confirmed ? 'badge-confirmed' : 'badge-reserved'}`;
          badge.textContent = tx.is_confirmed ? '確定' : '未確定';

          const catName = getCategoryName(tx);
          const catBadge = txClone.querySelector('.badge-category');
          if (catName) {
            catBadge.textContent = catName;
            catBadge.style.display = 'inline-block';
            catBadge.style.fontSize = '10px';
            catBadge.style.padding = '2px 6px';
            catBadge.style.borderRadius = '4px';
            catBadge.style.marginLeft = '4px';
            catBadge.style.backgroundColor = categoryColorMap[catName] || '#cccccc';
            catBadge.style.color = '#ffffffeb';
          } else {
            catBadge.style.display = 'none';
          }

          txClone.querySelector('.date-category').textContent = formatDate(tx.used_date);
          if (tx.detail) {
            const detailEl = txClone.querySelector('.tx-detail');
            detailEl.textContent = tx.detail.length > 30 ? tx.detail.slice(0, 30) + '…' : tx.detail;
            detailEl.style.display = 'block';
          }
          txClone.querySelector('.transaction-amount').textContent = formatAmount(tx.amount);
          txContainer.appendChild(txClone);
        });
      };

      const syncSortBtn = () => {
        sortIcon.className = sortState.order === 'asc'
          ? 'ph-bold ph-sort-ascending home-tran-sort-order-icon'
          : 'ph-bold ph-sort-descending home-tran-sort-order-icon';
        sortText.textContent = sortState.order === 'asc' ? '昇順' : '降順';
      };

      sortSelect.value = sortState.key;
      sortSelect.addEventListener('change', (e) => {
        sortState.key = e.target.value;
        renderTransactionsList();
      });
      syncSortBtn();
      sortBtn.addEventListener('click', () => {
        sortState.order = sortState.order === 'asc' ? 'desc' : 'asc';
        syncSortBtn();
        renderTransactionsList();
      });

      accBody.appendChild(cardGroupClone);
      renderTransactionsList();
    });

    groupsContainer.appendChild(accountClone);
  });

  return clone;
}

function renderCategoryChart(targetTx) {
  const categoryMap = {};
  targetTx.forEach((tx) => {
    const key = getCategoryName(tx) || '未分類';
    categoryMap[key] = (categoryMap[key] || 0) + tx.amount;
  });

  const sorted = Object.entries(categoryMap).sort((a, b) => b[1] - a[1]);
  const total = sorted.reduce((sum, [, v]) => sum + v, 0);
  if (total === 0) return null;

  const chartClone = document.getElementById('tmpl-category-chart').content.cloneNode(true);
  chartClone.querySelector('#btn-toggle-category-chart').addEventListener('click', () => {
    isCategoryChartCollapsed = !isCategoryChartCollapsed;
    renderPage();
  });
  chartClone.querySelector('.toggle-icon').classList.add(isCategoryChartCollapsed ? 'ph-caret-right' : 'ph-caret-down');
  chartClone.querySelector('.chart-total-amount').textContent = `(カード計) ${formatAmount(total)}`;
  chartClone.querySelector('#category-chart-body').style.display = isCategoryChartCollapsed ? 'none' : 'block';

  const barsContainer = chartClone.querySelector('.bars-container');
  const tmplBar = document.getElementById('tmpl-category-bar');

  sorted.forEach(([label, value], i) => {
    const barClone = tmplBar.content.cloneNode(true);
    const percent = Math.round((value / total) * 100);
    const color = CHART_COLORS[i % CHART_COLORS.length];

    barClone.querySelector('.legend-item').addEventListener('click', () => {
      currentPage = 'category-detail';
      window._categoryDetail = { category: label, month: new Date(currentMonth) };
      renderPage();
    });
    barClone.querySelector('.legend-dot').style.background = color;
    barClone.querySelector('.legend-label').textContent = label;
    barClone.querySelector('.legend-amount').textContent = formatAmount(value);
    barClone.querySelector('.legend-percent').textContent = `${percent}%`;

    const fill = barClone.querySelector('.progress-bar-fill');
    fill.style.background = color;
    fill.style.width = `${percent}%`;
    barsContainer.appendChild(barClone);
  });

  return chartClone;
}

function renderCategoryDetail() {
  const { category, month } = window._categoryDetail;
  const targetTx = transactions.filter((tx) => {
    const card = cards.find((c) => c.id === tx.card_id);
    if (!card) return false;
    const billing = calcBillingDate(tx.used_date, card.closing_day, card.billing_day);
    return isSameMonth(billing, month) && (getCategoryName(tx) || '未分類') === category;
  });

  const clone = document.getElementById('tmpl-category-detail').content.cloneNode(true);
  clone.querySelector('.btn-back').addEventListener('click', () => navigate('home'));
  clone.querySelector('.category-name').textContent = category;
  clone.querySelector('.target-month').textContent = formatYearMonth(month);
  clone.querySelector('.category-total').textContent = formatAmount(targetTx.reduce((s, t) => s + t.amount, 0));

  if (targetTx.length === 0) {
    clone.querySelector('.no-data').style.display = 'block';
    return clone;
  }

  const listContainer = clone.querySelector('.tx-list-container');
  const tmplTx = document.getElementById('tmpl-transaction-item');

  targetTx.forEach((tx) => {
    const card = cards.find((c) => c.id === tx.card_id);
    const txClone = tmplTx.content.cloneNode(true);
    const itemEl = txClone.querySelector('.transaction-item');
    itemEl.classList.add('card');
    itemEl.addEventListener('click', () => openEditTransaction(tx.id));

    txClone.querySelector('.shop-name').textContent = getShopName(tx) || '（購入先未設定）';
    const badge = txClone.querySelector('.badge');
    badge.className = `badge ${tx.is_confirmed ? 'badge-confirmed' : 'badge-reserved'}`;
    badge.textContent = tx.is_confirmed ? '確定' : '未確定';
    txClone.querySelector('.date-category').textContent = `${formatDate(tx.used_date)} ${card?.name || ''}`;
    if (tx.detail) {
      const detailEl = txClone.querySelector('.tx-detail');
      detailEl.textContent = tx.detail.length > 30 ? tx.detail.slice(0, 30) + '…' : tx.detail;
      detailEl.style.display = 'block';
    }
    txClone.querySelector('.transaction-amount').textContent = formatAmount(tx.amount);
    listContainer.appendChild(txClone);
  });

  return clone;
}

// ============================================================================
// 9. 月別一覧・予約管理・ブックマーク・カード管理
// ============================================================================
function renderMonthly() {
  const entries = [...buildMonthlyTotalsMap()].reverse();
  const now = new Date();
  const yearMap = {};

  entries.forEach(([key, val]) => {
    const y = val.date.getFullYear();
    (yearMap[y] = yearMap[y] || []).push([key, val]);
  });

  const years = Object.keys(yearMap).sort((a, b) => b - a);
  const clone = document.getElementById('tmpl-monthly').content.cloneNode(true);

  if (years.length === 0) {
    clone.querySelector('.no-data').style.display = 'block';
    return clone;
  }

  clone.querySelector('.toggle-buttons').style.display = 'flex';
  clone.querySelector('#btn-expand-all-years').addEventListener('click', () => {
    years.forEach((y) => { collapsedYears[y] = false; });
    renderPage();
  });
  clone.querySelector('#btn-collapse-all-years').addEventListener('click', () => {
    years.forEach((y) => { collapsedYears[y] = true; });
    renderPage();
  });

  const yearsContainer = clone.querySelector('.years-container');
  const tmplYear = document.getElementById('tmpl-year-group');
  const tmplMonth = document.getElementById('tmpl-month-item');

  years.forEach((year) => {
    const yearClone = tmplYear.content.cloneNode(true);
    const isCollapsed = collapsedYears[year] ?? (parseInt(year, 10) !== now.getFullYear());
    const yearTotal = yearMap[year].reduce((s, [, v]) => s + v.total, 0);

    yearClone.querySelector('.toggle-icon').classList.add(isCollapsed ? 'ph-caret-right' : 'ph-caret-down');
    yearClone.querySelector('.year-label').textContent = `${year}年`;
    yearClone.querySelector('.year-total-amount').textContent = formatAmount(yearTotal);

    const yearBody = yearClone.querySelector('.year-body');
    yearBody.style.display = isCollapsed ? 'none' : 'block';

    yearClone.querySelector('.year-header').addEventListener('click', () => {
      collapsedYears[year] = !isCollapsed;
      renderPage();
    });

    yearMap[year].forEach(([key, val]) => {
      const mClone = tmplMonth.content.cloneNode(true);
      mClone.querySelector('.month-label').textContent = `${val.date.getMonth() + 1}月 引き落とし`;
      mClone.querySelector('.month-amount').textContent = formatAmount(val.total);
      mClone.querySelector('.month-item').addEventListener('click', () => {
        const [y, m] = key.split('-').map(Number);
        currentMonth = new Date(y, m - 1, 1);
        navigate('home');
      });
      yearBody.appendChild(mClone);
    });

    yearsContainer.appendChild(yearClone);
  });

  return clone;
}

function renderReserved() {
  const reserved = transactions
    .filter((tx) => !tx.is_confirmed)
    .sort((a, b) => new Date(a.used_date) - new Date(b.used_date));

  const clone = document.getElementById('tmpl-reserved').content.cloneNode(true);
  if (reserved.length === 0) {
    clone.querySelector('.no-data').style.display = 'block';
    return clone;
  }

  const listContainer = clone.querySelector('.reserved-list-container');
  const tmplItem = document.getElementById('tmpl-reserved-item');

  reserved.forEach((tx) => {
    const card = cards.find((c) => c.id === tx.card_id);
    const itemClone = tmplItem.content.cloneNode(true);
    itemClone.querySelector('.reserved-header').addEventListener('click', () => openEditTransaction(tx.id));
    itemClone.querySelector('.shop').textContent = getShopName(tx) || '（購入先未設定）';
    itemClone.querySelector('.date-card-category').textContent = `${formatDate(tx.used_date)} ${card?.name || ''} ${getCategoryName(tx)}`;
    itemClone.querySelector('.transaction-amount').textContent = formatAmount(tx.amount);

    if (tx.detail) {
      const detailSection = itemClone.querySelector('.detail-section');
      const detailText = itemClone.querySelector('.detail-text');
      const toggleBtn = itemClone.querySelector('.toggle-detail-btn');
      detailSection.style.display = 'block';
      detailText.textContent = tx.detail;

      if (tx.detail.split('\n').length > 2 || tx.detail.length > 40) {
        toggleBtn.style.display = 'block';
        toggleBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          const expanded = detailText.style.webkitLineClamp === 'unset';
          detailText.style.webkitLineClamp = expanded ? '2' : 'unset';
          detailText.style.overflow = expanded ? 'hidden' : 'visible';
          toggleBtn.querySelector('.toggle-label').innerHTML = expanded
            ? 'もっと見る <i class="ph-bold ph-caret-down"></i>'
            : '閉じる <i class="ph-bold ph-caret-up"></i>';
        });
      }
    }
    listContainer.appendChild(itemClone);
  });

  return clone;
}

function renderBookmarks() {
  const bookmarked = transactions.filter((tx) => tx.is_bookmarked);
  const clone = document.getElementById('tmpl-bookmarks').content.cloneNode(true);

  if (bookmarked.length === 0) {
    clone.querySelector('.no-data').style.display = 'block';
    return clone;
  }

  const listContainer = clone.querySelector('.bookmark-list-container');
  const tmplItem = document.getElementById('tmpl-bookmark-item');

  bookmarked.forEach((tx) => {
    const card = cards.find((c) => c.id === tx.card_id);
    const itemClone = tmplItem.content.cloneNode(true);
    itemClone.querySelector('.shop').textContent = getShopName(tx) || '（購入先未設定）';
    itemClone.querySelector('.date').textContent = `${card?.name || ''} ${getCategoryName(tx)}`;
    itemClone.querySelector('.tx-amount').textContent = formatAmount(tx.amount);

    if (tx.detail) {
      const detailEl = itemClone.querySelector('.tx-detail');
      detailEl.textContent = tx.detail;
      detailEl.style.display = 'block';
    }

    itemClone.querySelector('.btn-edit').addEventListener('click', () => openEditTransaction(tx.id));
    itemClone.querySelector('.btn-reuse').addEventListener('click', () => {
      showTransactionModal({
        ...tx,
        id: null,
        used_date: getTodayString(),
        is_bookmarked: false,
        is_confirmed: false,
        billing_date: null,
        _isReuse: true,
      });
    });

    listContainer.appendChild(itemClone);
  });

  return clone;
}

function renderCards() {
  const clone = document.getElementById('tmpl-cards').content.cloneNode(true);
  clone.querySelector('#btn-add-card').addEventListener('click', () => showCardModal(null));

  const container = clone.querySelector('.card-list-container');
  if (cards.length === 0) {
    clone.querySelector('.no-data').style.display = 'block';
    return clone;
  }

  const tmplItem = document.getElementById('tmpl-card-item');
  cards.forEach((card) => {
    const itemClone = tmplItem.content.cloneNode(true);
    itemClone.querySelector('.card-name').textContent = card.name;
    itemClone.querySelector('.card-meta').textContent = `${card.brand} 締め日:${card.closing_day}日 引き落とし:${card.billing_day}日`;
    itemClone.querySelector('.card-limit').textContent = formatAmount(card.credit_limit);
    itemClone.querySelector('.transaction-item').addEventListener('click', () => showCardModal(card));
    container.appendChild(itemClone);
  });

  return clone;
}

// ============================================================================
// 10. 定期支払い管理（口座引き落とし＋カード払い自動起票）
// ============================================================================
function renderRecurring() {
  const clone = document.getElementById('tmpl-recurring').content.cloneNode(true);
  clone.querySelector('#btn-add-recurring').addEventListener('click', () => showRecurringModal(null));

  if (recurringPayments.length === 0) {
    clone.querySelector('.no-data').style.display = 'block';
    return clone;
  }

  const listContainer = clone.querySelector('.recurring-list-container');
  const tmplItem = document.getElementById('tmpl-recurring-item');
  const today = new Date();

  recurringPayments.forEach((r) => {
    const bank = bankAccounts.find((b) => b.id === r.bank_account_id);
    const card = cards.find((c) => c.id === r.card_id);
    const isCardRec = !!r.card_id;
    const isDue = isRecurringDueThisMonth(r, today);
    const processed = isCardRec
      ? hasRecurringTransaction(r.id, today.getFullYear(), today.getMonth() + 1)
      : isRecurringProcessed(r.id, today.getFullYear(), today.getMonth() + 1);

    const itemClone = tmplItem.content.cloneNode(true);
    itemClone.querySelector('.recurring-card').style.opacity = r.is_active ? '1' : '0.6';
    itemClone.querySelector('.recurring-info').addEventListener('click', () => showRecurringModal(r));
    itemClone.querySelector('.recurring-name').textContent = r.name;
    itemClone.querySelector('.recurring-amount').textContent = formatAmount(r.amount);

    const payLabel = isCardRec ? `💳 ${card?.name || 'カード未設定'}（自動追加）` : (bank?.name || '口座未設定');
    itemClone.querySelector('.recurring-meta').textContent = `${FREQUENCY_LABELS[r.frequency] || ''} ${r.billing_day}日 ${payLabel}`;

    if (r.memo) {
      const memoEl = itemClone.querySelector('.recurring-memo');
      memoEl.textContent = r.memo;
      memoEl.style.display = 'block';
    }

    const badgeContainer = itemClone.querySelector('.badge-status-container');
    if (!r.is_active) {
      badgeContainer.appendChild(createBadge('オフ中', 'var(--surface-muted)', 'var(--text-sub)'));
    } else if (isCardRec) {
      badgeContainer.appendChild(createBadge(processed ? '自動起票済' : '自動起票待ち', 'var(--surface-muted)', 'var(--primary)'));
    } else if (isDue && processed) {
      badgeContainer.appendChild(createBadge('今月処理済', 'var(--success-bg)', 'var(--success)'));
    } else if (isDue && !processed) {
      badgeContainer.appendChild(createBadge('今月未処理', 'var(--danger-bg)', 'var(--danger)'));
    }

    listContainer.appendChild(itemClone);
  });

  return clone;
}

function showRecurringModal(r) {
  const isEdit = !!r;
  const clone = document.getElementById('tmpl-recurring-modal').content.cloneNode(true);
  const tmplOpt = document.getElementById('tmpl-option');

  clone.querySelector('.modal-title').textContent = isEdit ? '定期支払い編集' : '定期支払い追加';
  clone.getElementById('rec-name').value = r?.name || '';
  clone.getElementById('rec-amount').value = r?.amount || '';
  clone.getElementById('rec-day').value = r?.billing_day || '';
  clone.getElementById('rec-start').value = r?.start_date || getTodayString();
  clone.getElementById('rec-memo').value = r?.memo || '';

  const activeCheck = clone.getElementById('rec-active');
  activeCheck.checked = r?.is_active !== false;

  const selectBank = clone.getElementById('rec-bank');
  bankAccounts.forEach((b) => {
    const optClone = tmplOpt.content.cloneNode(true);
    const opt = optClone.querySelector('option');
    opt.value = b.id;
    opt.textContent = b.name;
    if (r?.bank_account_id === b.id) opt.selected = true;
    selectBank.appendChild(optClone);
  });

  const extraWrap = document.createElement('div');
  extraWrap.className = 'mt-8';
  extraWrap.innerHTML = `
    <div class="form-group">
      <label for="rec-card">カード払い（指定すると明細に自動追加）</label>
      <select id="rec-card" class="form-control">
        <option value="">なし（口座引き落とし）</option>
      </select>
    </div>
    <div class="form-group">
      <label for="rec-shop">購入先（自動追加時）</label>
      <input id="rec-shop" type="text" class="form-control" placeholder="例：Netflix, Amazon Prime">
    </div>
    <div class="form-group">
      <label for="rec-category">カテゴリ（自動追加時）</label>
      <input id="rec-category" type="text" class="form-control" placeholder="例：サブスク">
    </div>
    <div id="rec-chips-slot" class="chip-group"></div>
    <input id="rec-auto-generate" type="checkbox" class="hidden">
  `;

  const activeLabel = activeCheck?.closest('label') || activeCheck;
  if (activeLabel && activeLabel.parentNode) {
    activeLabel.parentNode.insertBefore(extraWrap, activeLabel);
    activeCheck.classList.add('hidden');
    activeLabel.classList.add('hidden');
  }

  const selectCard = extraWrap.querySelector('#rec-card');
  cards.forEach((c) => {
    const opt = document.createElement('option');
    opt.value = c.id;
    opt.textContent = c.name;
    if (r?.card_id === c.id) opt.selected = true;
    selectCard.appendChild(opt);
  });

  selectCard.classList.add('hidden');
  const cardPicker = createCardPicker({
    cardsList: cards,
    value: r?.card_id || '',
    allowAll: true,
    allLabel: '口座引き落とし',
    onChange: (cardId) => { selectCard.value = cardId; },
  });
  selectCard.parentNode.insertBefore(cardPicker.el, selectCard.nextSibling);

  extraWrap.querySelector('#rec-shop').value = r?.shop_id ? (shopById.get(r.shop_id)?.name || '') : '';
  extraWrap.querySelector('#rec-category').value = r?.category_id ? (categoryById.get(r.category_id)?.name || '') : '';

  const autoGenCheck = extraWrap.querySelector('#rec-auto-generate');
  autoGenCheck.checked = r?.auto_generate !== false;

  const chipsSlot = extraWrap.querySelector('#rec-chips-slot');
  const activeChip = createToggleChip({
    activeLabel: '✅ 有効（ON）',
    inactiveLabel: '⏸ 停止中（OFF）',
    checked: r?.is_active !== false,
    onChange: (v) => { activeCheck.checked = v; },
  });
  const autoGenChip = createToggleChip({
    activeLabel: '🔄 自動起票 ON',
    inactiveLabel: '🔄 自動起票 OFF',
    checked: r?.auto_generate !== false,
    onChange: (v) => { autoGenCheck.checked = v; },
  });
  chipsSlot.append(activeChip.el, autoGenChip.el);

  const selectFreq = clone.getElementById('rec-frequency');
  Object.entries(FREQUENCY_LABELS).forEach(([val, label]) => {
    const optClone = tmplOpt.content.cloneNode(true);
    const opt = optClone.querySelector('option');
    opt.value = val;
    opt.textContent = label;
    if (r?.frequency === val) opt.selected = true;
    selectFreq.appendChild(optClone);
  });

  const deleteWrap = clone.querySelector('.delete-check');
  const deleteCheck = clone.getElementById('rec-delete');
  if (isEdit && deleteWrap && deleteCheck) {
    deleteWrap.style.display = 'block';
    deleteCheck.checked = false;
    deleteCheck.classList.add('hidden');
    deleteWrap.querySelector('label')?.classList.add('hidden');
    const delChip = createToggleChip({
      activeLabel: '🗑 削除する（保存で削除）',
      inactiveLabel: '🗑 この定期を削除する',
      checked: false,
      danger: true,
      onChange: (v) => { deleteCheck.checked = v; },
    });
    deleteWrap.appendChild(delChip.el);
  }

  clone.querySelector('.btn-save').addEventListener('click', () => saveRecurring(r?.id || null));
  clone.querySelector('#btn-cancel').addEventListener('click', closeModal);

  closeModal();
  document.body.appendChild(clone);
  document.body.style.overflow = 'hidden';
}

async function saveRecurring(id) {
  const btnEl = document.querySelector('.btn-save');
  await withSaveGuard(btnEl, async () => {
    const cur = id ? recurringPayments.find((x) => x.id === id) : null;
    const shopName = document.getElementById('rec-shop')?.value.trim() || '';
    const categoryName = document.getElementById('rec-category')?.value.trim() || '';
    const cardId = document.getElementById('rec-card')?.value || null;
    const bankId = document.getElementById('rec-bank')?.value || null;

    const shop_id = await resolveMasterId('shops', shops, shopName, cur?.shop_id);
    const category_id = await resolveMasterId('categories', categories, categoryName, cur?.category_id);

    const payload = {
      name: document.getElementById('rec-name').value.trim(),
      amount: parseInt(document.getElementById('rec-amount').value, 10),
      bank_account_id: cardId ? null : bankId,
      card_id: cardId,
      shop_id,
      category_id,
      auto_generate: document.getElementById('rec-auto-generate')?.checked !== false,
      billing_day: parseInt(document.getElementById('rec-day').value, 10),
      frequency: document.getElementById('rec-frequency').value,
      start_date: document.getElementById('rec-start').value,
      memo: document.getElementById('rec-memo').value.trim(),
      is_active: document.getElementById('rec-active').checked,
    };
    const is_deleted = document.getElementById('rec-delete')?.checked || false;

    if (!payload.name || Number.isNaN(payload.amount) || !payload.billing_day || !payload.frequency || !payload.start_date) {
      alert('必須項目を入力してください');
      return;
    }

    try {
      if (id) {
        const { error } = await window._db.from('recurring_payments')
          .update({ ...payload, is_deleted, updated_at: new Date() }).eq('id', id);
        if (error) throw error;
      } else {
        const { error } = await window._db.from('recurring_payments').insert(payload);
        if (error) throw error;
      }
      closeModal();
      await loadData();
      renderPage();
      showToast('✅ 保存しました');
    } catch (e) {
      showToast('❌ 保存に失敗しました', 'error');
      console.error(e);
    }
  });
}

// ============================================================================
// 11. 口座管理（過不足・支払予定総額・ソート対応）
// ============================================================================
let bankSortKey = 'balance';
let bankSortOrder = 'desc';

function renderBanks() {
  const today = new Date();
  const currentYear = today.getFullYear();
  const currentMonthNum = today.getMonth() + 1;

  const clone = document.getElementById('tmpl-banks').content.cloneNode(true);
  clone.querySelector('#btn-add-bank').addEventListener('click', () => showBankModal(null));

  const sortSelect = clone.querySelector('#bank-sort-key');
  const sortBtn = clone.querySelector('#bank-sort-order-btn');
  const sortIcon = sortBtn?.querySelector('.home-tran-sort-order-icon');
  const sortText = sortBtn?.querySelector('.home-tran-sort-order-text');

  if (sortSelect) {
    sortSelect.value = bankSortKey;
    sortSelect.addEventListener('change', (e) => {
      bankSortKey = e.target.value;
      renderPage();
    });
  }
  if (sortBtn && sortIcon && sortText) {
    sortIcon.className = bankSortOrder === 'asc' ? 'ph-bold ph-sort-ascending home-tran-sort-order-icon' : 'ph-bold ph-sort-descending home-tran-sort-order-icon';
    sortText.textContent = bankSortOrder === 'asc' ? '昇順' : '降順';
    sortBtn.addEventListener('click', () => {
      bankSortOrder = bankSortOrder === 'asc' ? 'desc' : 'asc';
      renderPage();
    });
  }

  if (bankAccounts.length === 0) {
    clone.querySelector('.no-data').style.display = 'block';
    return clone;
  }

  const bankSummaries = bankAccounts.map((bank) => {
    let totalUnprocessed = 0;
    let totalProcessed = 0;

    const cardBillingData = cards
      .filter((c) => c.bank_account_id === bank.id)
      .map((card) => {
        const amount = transactions
          .filter((tx) => tx.card_id === card.id && isSameMonth(calcBillingDate(tx.used_date, card.closing_day, card.billing_day), today))
          .reduce((sum, tx) => sum + tx.amount, 0);
        const lastDay = new Date(currentYear, currentMonthNum, 0).getDate();
        const billingDay = Math.min(card.billing_day, lastDay);
        const isProcessed = isCardBillingProcessed(card.id, currentYear, currentMonthNum);
        if (isProcessed) totalProcessed += amount;
        else totalUnprocessed += amount;
        return { card, amount, billingDay, isProcessed };
      })
      .sort((a, b) => (a.billingDay - b.billingDay) || (b.amount - a.amount));

    const dueRecurring = recurringPayments
      .filter((r) => r.bank_account_id === bank.id && !r.card_id && isRecurringDueThisMonth(r, today))
      .map((r) => {
        const isProcessed = isRecurringProcessed(r.id, currentYear, currentMonthNum);
        if (r.is_active) {
          if (isProcessed) totalProcessed += r.amount;
          else totalUnprocessed += r.amount;
        }
        return { r, isProcessed };
      });

    const grandTotal = totalUnprocessed + totalProcessed;
    const remaining = bank.balance - totalUnprocessed;
    return { bank, cardBillingData, dueRecurring, totalUnprocessed, totalProcessed, grandTotal, remaining };
  });

  bankSummaries.sort((a, b) => {
    let cmp = 0;
    if (bankSortKey === 'balance') cmp = a.bank.balance - b.bank.balance;
    else if (bankSortKey === 'shortage') cmp = a.remaining - b.remaining;
    else cmp = a.bank.name.localeCompare(b.bank.name, 'ja');
    return bankSortOrder === 'asc' ? cmp : -cmp;
  });

  const listContainer = clone.querySelector('.bank-list-container');
  const tmplCard = document.getElementById('tmpl-bank-card');
  const tmplRecItem = document.getElementById('tmpl-bank-recurring-item');
  const tmplCardItem = document.getElementById('tmpl-bank-card-item');

  bankSummaries.forEach(({ bank, cardBillingData, dueRecurring, totalUnprocessed, totalProcessed, grandTotal, remaining }) => {
    const cardClone = tmplCard.content.cloneNode(true);
    cardClone.querySelector('.bank-name').textContent = bank.name;
    cardClone.querySelector('.bank-balance').textContent = formatAmount(bank.balance);
    cardClone.querySelector('.btn-edit-bank').addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      showBankModal(bank);
    });

    const hasAnyItem = cardBillingData.length > 0 || dueRecurring.length > 0;
    cardClone.querySelector('.no-linked-cards').style.display = hasAnyItem ? 'none' : 'block';

    if (dueRecurring.length > 0) {
      cardClone.querySelector('.recurring-section').style.display = 'block';
      const recList = cardClone.querySelector('.recurring-list');
      dueRecurring.forEach(({ r, isProcessed }) => {
        const recClone = tmplRecItem.content.cloneNode(true);
        recClone.querySelector('.rec-name').textContent = r.name;
        recClone.querySelector('.rec-meta').textContent = `${r.billing_day}日 ${FREQUENCY_LABELS[r.frequency]}`;
        if (!r.is_active) recClone.querySelector('.badge-off').style.display = 'inline';
        if (isProcessed) recClone.querySelector('.badge-processed').style.display = 'inline';

        const amtEl = recClone.querySelector('.rec-amount');
        amtEl.textContent = formatAmount(r.amount);
        amtEl.style.color = (!r.is_active || isProcessed) ? 'var(--text-muted)' : 'var(--text)';

        const btn = recClone.querySelector('.btn-process');
        if (r.is_active && !isProcessed) {
          btn.style.display = 'inline-block';
          btn.addEventListener('click', () => processRecurring(r.id, r.amount, currentYear, currentMonthNum));
        }
        recList.appendChild(recClone);
      });
    }

    if (cardBillingData.length > 0) {
      cardClone.querySelector('.card-billing-section').style.display = 'block';
      const billingList = cardClone.querySelector('.card-billing-list');
      cardBillingData.forEach(({ card, amount, billingDay, isProcessed }) => {
        const itemClone = tmplCardItem.content.cloneNode(true);
        itemClone.querySelector('.card-name').textContent = card.name;
        itemClone.querySelector('.billing-date-text').textContent = `${currentMonthNum}/${String(billingDay).padStart(2, '0')}引き落とし`;
        if (isProcessed) itemClone.querySelector('.badge-card-processed').style.display = 'inline';

        const amtEl = itemClone.querySelector('.billing-amount');
        amtEl.textContent = formatAmount(amount);
        amtEl.style.color = isProcessed ? 'var(--text-muted)' : 'var(--text)';

        const btn = itemClone.querySelector('.btn-process-card');
        if (!isProcessed && amount > 0) {
          btn.style.display = 'inline-block';
          btn.addEventListener('click', () => processCardBilling(card.id, amount, currentYear, currentMonthNum));
        }
        billingList.appendChild(itemClone);
      });
    }

    const summarySection = cardClone.querySelector('.billing-summary-section');
    if (hasAnyItem) {
      summarySection.style.display = 'block';
      cardClone.querySelector('.total-billing-amount').textContent = formatAmount(grandTotal);
      cardClone.querySelector('.unprocessed-billing-amount').textContent = formatAmount(totalUnprocessed);
      cardClone.querySelector('.processed-billing-amount').textContent = formatAmount(totalProcessed);

      const isShort = remaining < 0;
      const statusBox = cardClone.querySelector('.status-box');
      const statusLabel = cardClone.querySelector('.status-label');
      const statusAmount = cardClone.querySelector('.status-amount');

      statusBox.style.background = isShort ? 'var(--danger-bg)' : 'var(--success-bg)';
      statusLabel.textContent = isShort ? '⚠️ 残高不足（未処理基準）' : '✅ 残高充足（未処理基準）';
      statusLabel.style.color = isShort ? 'var(--danger)' : 'var(--success)';
      statusAmount.textContent = `${isShort ? '-' : '+'}${formatAmount(Math.abs(remaining))}`;
      statusAmount.style.color = isShort ? 'var(--danger)' : 'var(--success)';
    }

    listContainer.appendChild(cardClone);
  });

  return clone;
}

function showBankModal(bank) {
  const isEdit = !!bank;
  const clone = document.getElementById('tmpl-bank-modal').content.cloneNode(true);

  clone.querySelector('.modal-title').textContent = isEdit ? '口座編集' : '口座追加';
  clone.querySelector('#bank-name').value = bank?.name || '';
  clone.querySelector('#bank-balance').value = bank?.balance ?? '';

  const deleteWrap = clone.querySelector('.delete-check');
  const deleteCheck = clone.getElementById('bank-delete');
  if (isEdit && deleteWrap && deleteCheck) {
    deleteWrap.style.display = 'block';
    deleteCheck.checked = false;
    deleteCheck.classList.add('hidden');
    deleteWrap.querySelector('label')?.classList.add('hidden');
    const delChip = createToggleChip({
      activeLabel: '🗑 削除する（保存で削除）',
      inactiveLabel: '🗑 この口座を削除する',
      checked: false,
      danger: true,
      onChange: (v) => { deleteCheck.checked = v; },
    });
    deleteWrap.appendChild(delChip.el);
  }

  clone.querySelector('.btn-save').addEventListener('click', () => saveBank(bank?.id || null));
  clone.querySelector('#btn-cancel').addEventListener('click', closeModal);

  closeModal();
  document.body.appendChild(clone);
  document.body.style.overflow = 'hidden';
}

async function saveBank(id) {
  const btnEl = document.querySelector('.btn-save');
  await withSaveGuard(btnEl, async () => {
    const name = document.getElementById('bank-name').value.trim();
    const balance = parseInt(document.getElementById('bank-balance').value, 10);
    const is_deleted = document.getElementById('bank-delete')?.checked || false;

    if (!name || Number.isNaN(balance)) {
      alert('口座名と残高は必須です');
      return;
    }

    try {
      if (id) {
        const { error } = await window._db.from('bank_accounts')
          .update({ name, balance, is_deleted, updated_at: new Date() }).eq('id', id);
        if (error) throw error;
      } else {
        const { error } = await window._db.from('bank_accounts').insert({ name, balance });
        if (error) throw error;
      }
      closeModal();
      await loadData();
      renderPage();
      showToast('✅ 保存しました');
    } catch (e) {
      showToast('❌ 保存に失敗しました', 'error');
      console.error(e);
    }
  });
}

async function processCardBilling(cardId, amount, year, month) {
  const card = cards.find((c) => c.id === cardId);
  const bank = bankAccounts.find((b) => b.id === card?.bank_account_id);
  if (!card || !bank) return;
  if (!confirm(`${card.name} ${year}年${month}月分（${formatAmount(amount)}）の引き落としを処理しますか？\n口座残高からマイナスされます。`)) return;

  try {
    const { error: logError } = await window._db.from('card_billing_logs').insert({ card_id: cardId, target_year: year, target_month: month, amount });
    if (logError) throw logError;
    const { error: bankError } = await window._db.from('bank_accounts').update({ balance: bank.balance - amount, updated_at: new Date() }).eq('id', bank.id);
    if (bankError) throw bankError;

    showToast('✅ 引き落としを処理しました');
    await loadData();
    renderPage();
  } catch (e) {
    showToast('❌ 処理に失敗しました', 'error');
    console.error(e);
  }
}

async function processRecurring(paymentId, amount, year, month) {
  const payment = recurringPayments.find((r) => r.id === paymentId);
  const bank = bankAccounts.find((b) => b.id === payment?.bank_account_id);
  if (!payment || !bank) return;
  if (!confirm(`${payment.name} ${formatAmount(amount)}を処理しますか？\n口座残高からマイナスされます。`)) return;

  try {
    const { error: logError } = await window._db.from('recurring_payment_logs').insert({ recurring_payment_id: paymentId, target_year: year, target_month: month, amount });
    if (logError) throw logError;
    const { error: bankError } = await window._db.from('bank_accounts').update({ balance: bank.balance - amount, updated_at: new Date() }).eq('id', bank.id);
    if (bankError) throw bankError;

    showToast('✅ 処理しました');
    await loadData();
    renderPage();
  } catch (e) {
    showToast('❌ 処理に失敗しました', 'error');
    console.error(e);
  }
}

// ============================================================================
// 12. カード・利用データモーダル
// ============================================================================
const CARD_BRANDS = ['Visa', 'Mastercard', 'JCB', 'American Express', 'Diners Club', 'その他'];

function showCardModal(card) {
  const isEdit = !!card;
  const clone = document.getElementById('tmpl-card-modal').content.cloneNode(true);

  clone.querySelector('.modal-title').textContent = isEdit ? 'カード編集' : 'カード追加';
  clone.querySelector('#card-name').value = card?.name || '';
  clone.querySelector('#card-brand-select').value = card?.brand || '';
  clone.querySelector('#card-closing').value = card?.closing_day || '';
  clone.querySelector('#card-billing').value = card?.billing_day || '';
  clone.querySelector('#card-limit').value = card?.credit_limit || '';

  const brandList = clone.querySelector('#brand-list');
  CARD_BRANDS.forEach((b) => {
    const opt = document.createElement('option');
    opt.value = b;
    brandList.appendChild(opt);
  });

  const selectBank = clone.querySelector('#card-bank');
  bankAccounts.forEach((b) => {
    const opt = document.createElement('option');
    opt.value = b.id;
    opt.textContent = b.name;
    if (card?.bank_account_id === b.id) opt.selected = true;
    selectBank.appendChild(opt);
  });

  const deleteWrap = clone.querySelector('.delete-check');
  const deleteCheck = clone.getElementById('card-delete');
  if (isEdit && deleteWrap && deleteCheck) {
    deleteWrap.style.display = 'block';
    deleteCheck.checked = false;
    deleteCheck.classList.add('hidden');
    deleteWrap.querySelector('label')?.classList.add('hidden');
    const delChip = createToggleChip({
      activeLabel: '🗑 削除する（保存で削除）',
      inactiveLabel: '🗑 このカードを削除する',
      checked: false,
      danger: true,
      onChange: (v) => { deleteCheck.checked = v; },
    });
    deleteWrap.appendChild(delChip.el);
  }

  clone.querySelector('.btn-save').addEventListener('click', () => saveCard(card?.id || ''));
  clone.querySelector('#btn-cancel').addEventListener('click', closeModal);

  closeModal();
  document.body.appendChild(clone);
  document.body.style.overflow = 'hidden';
}

async function saveCard(id) {
  const btnEl = document.querySelector('.btn-save');
  await withSaveGuard(btnEl, async () => {
    const payload = {
      name: document.getElementById('card-name').value.trim(),
      brand: document.getElementById('card-brand-select').value.trim(),
      closing_day: parseInt(document.getElementById('card-closing').value, 10),
      billing_day: parseInt(document.getElementById('card-billing').value, 10),
      credit_limit: parseInt(document.getElementById('card-limit').value, 10),
      bank_account_id: document.getElementById('card-bank')?.value || null,
    };
    const is_deleted = document.getElementById('card-delete')?.checked || false;

    if (!payload.name || !payload.brand || !payload.closing_day || !payload.billing_day || !payload.credit_limit) {
      alert('必須項目を入力してください');
      return;
    }

    try {
      if (id) {
        const { error } = await window._db.from('cards').update({ ...payload, is_deleted, updated_at: new Date() }).eq('id', id);
        if (error) throw error;
      } else {
        const { error } = await window._db.from('cards').insert(payload);
        if (error) throw error;
      }
      closeModal();
      await loadData();
      renderApp();
      showToast('✅ 保存しました');
    } catch (e) {
      showToast('❌ 保存に失敗しました', 'error');
      console.error(e);
    }
  });
}

function openEditTransaction(id) {
  const tx = transactions.find((t) => t.id === id);
  showTransactionModal(tx || null);
}

function showTransactionModal(tx) {
  const tmplModal = document.getElementById('tmpl-tx-modal');
  if (!tmplModal) return;

  const isEdit = !!tx;
  const clone = tmplModal.content.cloneNode(true);
  clone.querySelector('.modal-title').textContent = (isEdit && !tx?._isReuse) ? '利用データ編集' : '利用データ追加';

  const inputDate = clone.querySelector('#tx-date');
  const selectCard = clone.querySelector('#tx-card');
  const inputAmount = clone.querySelector('#tx-amount');
  const inputShop = clone.querySelector('#tx-shop');
  const inputCategory = clone.querySelector('#tx-category');
  const inputDetail = clone.querySelector('#tx-detail');
  const inputBillingDate = clone.querySelector('#tx-billing-date');
  const confirmedCheck = clone.querySelector('#tx-confirmed');
  const bookmarkedCheck = clone.querySelector('#tx-bookmarked');
  const deleteCheck = clone.querySelector('#tx-delete');

  inputDate.value = tx?.used_date || getTodayString();
  inputAmount.value = tx?.amount || '';
  inputShop.value = tx ? getShopName(tx) : '';
  inputCategory.value = tx ? getCategoryName(tx) : '';
  inputDetail.value = tx?.detail || '';
  inputBillingDate.value = tx?.billing_date ? formatDate(tx.billing_date) : '';
  confirmedCheck.checked = !!tx?.is_confirmed;
  bookmarkedCheck.checked = !!tx?.is_bookmarked;
  if (deleteCheck) deleteCheck.checked = false;

  setupSuggest({ input: inputShop, box: clone.querySelector('#shop-suggest'), getMasters: () => shops, onSelect: (m) => { inputShop.value = m.name; } });
  setupSuggest({ input: inputCategory, box: clone.querySelector('#category-suggest'), getMasters: () => categories, onSelect: (m) => { inputCategory.value = m.name; } });

  cards.forEach((c) => {
    const opt = document.createElement('option');
    opt.value = c.id;
    opt.textContent = c.name;
    if (tx?.card_id === c.id) opt.selected = true;
    selectCard.appendChild(opt);
  });

  const updateBillingDate = () => {
    const card = cards.find((c) => c.id === selectCard.value);
    inputBillingDate.value = (card && inputDate.value)
      ? formatDate(calcBillingDate(inputDate.value, card.closing_day, card.billing_day))
      : '';
  };

  if (selectCard && selectCard.parentNode) {
    selectCard.classList.add('hidden');
    const cardPicker = createCardPicker({
      cardsList: cards,
      value: tx?.card_id || cards[0]?.id || '',
      onChange: (cardId) => {
        selectCard.value = cardId;
        updateBillingDate();
      },
    });
    if (!selectCard.value && cards[0]) selectCard.value = cards[0].id;
    selectCard.parentNode.insertBefore(cardPicker.el, selectCard.nextSibling);
  }

  const hideCheckboxRow = (el) => {
    if (!el) return;
    const row = el.closest('.checkbox-row, .form-check, .form-group, label') || el;
    row.classList.add('hidden');
    el.classList.add('hidden');
  };

  const flagBar = document.createElement('div');
  flagBar.className = 'chip-group';

  const confirmedChip = createToggleChip({
    activeLabel: '✅ 確定済み',
    inactiveLabel: '⏳ 未確定',
    checked: !!tx?.is_confirmed,
    onChange: (v) => { confirmedCheck.checked = v; },
  });
  const bookmarkedChip = createToggleChip({
    activeLabel: '🔖 ブクマON',
    inactiveLabel: '🔖 ブクマOFF',
    checked: !!tx?.is_bookmarked,
    onChange: (v) => { bookmarkedCheck.checked = v; },
  });
  flagBar.append(confirmedChip.el, bookmarkedChip.el);

  const anchorRow = confirmedCheck?.closest('.checkbox-row, .form-check, .form-group, label') || confirmedCheck;
  if (anchorRow?.parentNode) {
    anchorRow.parentNode.insertBefore(flagBar, anchorRow);
  }
  hideCheckboxRow(confirmedCheck);
  hideCheckboxRow(bookmarkedCheck);

  const deleteWrap = clone.querySelector('.delete-check');
  if (isEdit && !tx?._isReuse && deleteWrap && deleteCheck) {
    deleteWrap.classList.remove('hidden');
    deleteCheck.classList.add('hidden');
    deleteWrap.querySelector('label')?.classList.add('hidden');
    const deleteChip = createToggleChip({
      activeLabel: '🗑 削除する（保存で削除）',
      inactiveLabel: '🗑 この明細を削除する',
      checked: false,
      danger: true,
      onChange: (v) => { deleteCheck.checked = v; },
    });
    deleteWrap.appendChild(deleteChip.el);
  }

  clone.querySelector('.btn-save').addEventListener('click', () => saveTransaction(tx?.id || ''));
  clone.querySelector('#btn-cancel').addEventListener('click', closeModal);

  selectCard.addEventListener('change', updateBillingDate);
  inputDate.addEventListener('change', updateBillingDate);
  if (selectCard.value) updateBillingDate();

  closeModal();
  document.body.appendChild(clone);
  document.body.style.overflow = 'hidden';
}

async function saveTransaction(id) {
  const btnEl = document.querySelector('.btn-save');
  await withSaveGuard(btnEl, async () => {
    const used_date = document.getElementById('tx-date').value;
    const card_id = document.getElementById('tx-card').value;
    const amount = parseInt(document.getElementById('tx-amount').value, 10);
    const shopName = document.getElementById('tx-shop').value.trim();
    const categoryName = document.getElementById('tx-category').value.trim();
    const detail = document.getElementById('tx-detail').value.trim();
    const is_confirmed = document.getElementById('tx-confirmed').checked;
    const is_bookmarked = document.getElementById('tx-bookmarked').checked;
    const is_deleted = document.getElementById('tx-delete')?.checked || false;

    if (!used_date || !card_id || !amount) {
      alert('利用日、カード、金額は必須です');
      return;
    }

    try {
      const curTx = id ? transactions.find((t) => t.id === id) : null;
      const shop_id = await resolveMasterId('shops', shops, shopName, curTx?.shop_id);
      const category_id = await resolveMasterId('categories', categories, categoryName, curTx?.category_id);
      const payload = { used_date, card_id, amount, shop_id, category_id, detail, is_confirmed, is_bookmarked };

      if (id) {
        const { error } = await window._db.from('transactions').update({ ...payload, is_deleted, updated_at: new Date() }).eq('id', id);
        if (error) throw error;
      } else {
        const { error } = await window._db.from('transactions').insert(payload);
        if (error) throw error;
      }

      closeModal();
      await loadData();
      renderPage();
      showToast('✅ 保存しました');
    } catch (e) {
      showToast('❌ 保存に失敗しました', 'error');
      console.error(e);
    }
  });
}

// ============================================================================
// 13. 検索・ソート共通化
// ============================================================================
let searchState = {
  keyword: '',
  cardId: '',
  category: '',
  shop: '',
  shopId: null,
  categoryId: null,
  tranYearMonth: '',
  yearMonth: '',
  amountMin: '',
  amountMax: '',
  onlyBookmarked: false,
  onlyUnconfirmed: false,
  sortKey: 'created_at',
  sortOrder: 'desc',
};

const SEARCH_TX_FIELDS = [
  ['利用日', (t) => t.used_date],
  ['カード', (t) => cards.find((c) => c.id === t.card_id)?.name || '（カード未設定）'],
  ['金額', (t) => t.amount != null ? formatAmount(t.amount) : ''],
  ['購入先', (t) => getShopName(t)],
  ['カテゴリ', (t) => getCategoryName(t)],
  ['詳細', (t) => t.detail],
  ['引き落とし予定日', (t) => t.billing_date],
  ['予約', (t) => yesNo(t.is_reserved)],
  ['確定済み', (t) => yesNo(t.is_confirmed)],
  ['ブックマーク', (t) => yesNo(t.is_bookmarked)],
  ['削除フラグ', (t) => yesNo(t.is_deleted)],
  ['作成日', (t) => formatDateTime(t.created_at)],
  ['更新日', (t) => formatDateTime(t.updated_at)],
  ['ID', (t) => t.id],
];

function sortTransactions(transactionsArray, sortKey, sortOrder) {
  return [...transactionsArray].sort((a, b) => {
    let valA;
    let valB;
    switch (sortKey) {
      case 'amount':
        valA = Number(a.amount) || 0;
        valB = Number(b.amount) || 0;
        break;
      case 'shop':
      case 'name':
        valA = getShopName(a);
        valB = getShopName(b);
        return sortOrder === 'asc' ? valA.localeCompare(valB, 'ja') : valB.localeCompare(valA, 'ja');
      case 'used_date':
      case 'dueDate':
      case 'usedDate':
        valA = a.used_date ? new Date(a.used_date).getTime() : 0;
        valB = b.used_date ? new Date(b.used_date).getTime() : 0;
        break;
      default:
        valA = a.created_at ? new Date(a.created_at).getTime() : 0;
        valB = b.created_at ? new Date(b.created_at).getTime() : 0;
    }
    return sortOrder === 'asc' ? (valA > valB ? 1 : valA < valB ? -1 : 0) : (valA < valB ? 1 : valA > valB ? -1 : 0);
  });
}

function getSearchResults() {
  const shopIds = (!searchState.shopId && (searchState.shop || '').trim())
    ? matchingIds(shops, searchState.shop, { includeDeleted: true }) : null;
  const categoryIds = (!searchState.categoryId && (searchState.category || '').trim())
    ? matchingIds(categories, searchState.category, { includeDeleted: true }) : null;
  const kwTokens = toTokens(searchState.keyword);

  return transactions.filter((tx) => {
    if (kwTokens.length > 0) {
      const shopM = shopById.get(tx.shop_id);
      const catM = categoryById.get(tx.category_id);
      const hay = normalize([shopM?.name, shopM?.keywords, catM?.name, catM?.keywords, tx.detail].filter(Boolean).join(' '));
      if (!kwTokens.every((t) => hay.includes(t))) return false;
    }
    if (searchState.cardId && tx.card_id !== searchState.cardId) return false;
    if (searchState.categoryId ? tx.category_id !== searchState.categoryId : categoryIds && !categoryIds.has(tx.category_id)) return false;
    if (searchState.shopId ? tx.shop_id !== searchState.shopId : shopIds && !shopIds.has(tx.shop_id)) return false;
    if (searchState.tranYearMonth && (!tx.used_date || !tx.used_date.startsWith(searchState.tranYearMonth))) return false;
    if (searchState.yearMonth && !(tx.billing_date || '').startsWith(searchState.yearMonth)) return false;
    if (searchState.amountMin !== '' && Number(tx.amount) < Number(searchState.amountMin)) return false;
    if (searchState.amountMax !== '' && Number(tx.amount) > Number(searchState.amountMax)) return false;
    if (searchState.onlyBookmarked && !tx.is_bookmarked) return false;
    if (searchState.onlyUnconfirmed && tx.is_confirmed) return false;
    return true;
  });
}

function buildSearchResultList(results, colorMap) {
  const tmplItem = document.getElementById('tmpl-search-item');
  const listContainer = document.createElement('div');
  listContainer.className = 'search-results-list';

  results.forEach((tx) => {
    const itemClone = tmplItem.content.cloneNode(true);
    const card = cards.find((c) => c.id === tx.card_id);
    const itemEl = itemClone.querySelector('.transaction-item');

    itemClone.querySelector('.shop-name').textContent = (getShopName(tx) || '（購入先未設定）') + ' ';
    const badgeEl = itemClone.querySelector('.badge');
    badgeEl.className = `badge ${tx.is_confirmed ? 'badge-confirmed' : 'badge-reserved'}`;
    badgeEl.textContent = tx.is_confirmed ? '確定' : '未確定';

    const catName = getCategoryName(tx);
    const catBadgeEl = itemClone.querySelector('.badge-category');
    if (catName) {
      catBadgeEl.textContent = catName;
      catBadgeEl.style.display = 'inline-block';
      catBadgeEl.style.fontSize = '10px';
      catBadgeEl.style.padding = '2px 6px';
      catBadgeEl.style.borderRadius = '4px';
      catBadgeEl.style.marginLeft = '4px';
      catBadgeEl.style.backgroundColor = colorMap[catName] || '#cccccc';
      catBadgeEl.style.color = '#ffffffeb';
    } else {
      catBadgeEl.style.display = 'none';
    }

    itemClone.querySelector('.date-category').textContent = `${formatDate(tx.used_date)} ${card?.name || ''}`;
    if (tx.detail) {
      const detailEl = itemClone.querySelector('.tx-detail');
      detailEl.textContent = tx.detail.length > 30 ? tx.detail.slice(0, 30) + '…' : tx.detail;
      detailEl.style.display = 'block';
    }

    renderDetailRows(itemClone.querySelector('.search-detail'), tx, SEARCH_TX_FIELDS);
    itemClone.querySelector('.transaction-amount').textContent = formatAmount(tx.amount);
    itemEl.addEventListener('click', () => openEditTransaction(tx.id));
    listContainer.appendChild(itemClone);
  });

  return listContainer;
}

function renderSearch() {
  const sortedResults = sortTransactions(getSearchResults(), searchState.sortKey, searchState.sortOrder);
  const clone = document.getElementById('tmpl-search').content.cloneNode(true);

  const inputKeyword = clone.getElementById('search-keyword');
  const selectCard = clone.getElementById('search-card');
  const inputCategory = clone.getElementById('search-category');
  const inputShop = clone.getElementById('search-shop');
  const inputTranYM = clone.getElementById('search-tranyearmonth');
  const inputYM = clone.getElementById('search-yearmonth');
  const inputMin = clone.getElementById('search-amount-min');
  const inputMax = clone.getElementById('search-amount-max');

  inputKeyword.value = searchState.keyword;
  inputCategory.value = searchState.category;
  inputShop.value = searchState.shop;
  inputTranYM.value = searchState.tranYearMonth;
  inputYM.value = searchState.yearMonth;
  inputMin.value = searchState.amountMin;
  inputMax.value = searchState.amountMax;

  cards.forEach((c) => {
    const opt = document.createElement('option');
    opt.value = c.id;
    opt.textContent = c.name;
    if (searchState.cardId === c.id) opt.selected = true;
    selectCard.appendChild(opt);
  });

  if (selectCard && selectCard.parentNode) {
    selectCard.style.display = 'none';
    const searchCardPicker = createCardPicker({
      cardsList: cards,
      value: searchState.cardId,
      allowAll: true,
      onChange: (cardId) => {
        selectCard.value = cardId;
        searchState.cardId = cardId;
        updateSearch();
      },
    });
    selectCard.parentNode.insertBefore(searchCardPicker.el, selectCard.nextSibling);
  }

  setupSuggest({
    input: inputShop,
    box: clone.getElementById('shop-suggest'),
    getMasters: () => shops,
    onInput: (v) => { searchState.shop = v; searchState.shopId = null; updateSearch(); },
    onSelect: (m) => { inputShop.value = m.name; searchState.shop = m.name; searchState.shopId = m.id; updateSearch(); },
  });
  setupSuggest({
    input: inputCategory,
    box: clone.getElementById('category-suggest'),
    getMasters: () => categories,
    onInput: (v) => { searchState.category = v; searchState.categoryId = null; updateSearch(); },
    onSelect: (m) => { inputCategory.value = m.name; searchState.category = m.name; searchState.categoryId = m.id; updateSearch(); },
  });

  [inputKeyword, selectCard, inputCategory, inputShop, inputTranYM, inputYM, inputMin, inputMax].forEach((el) => {
    el.addEventListener('input', updateSearch);
    el.addEventListener('change', updateSearch);
  });

  const clearBtn = clone.querySelector('#btn-clear-search');
  clearBtn.addEventListener('click', () => {
    searchState = {
      keyword: '', cardId: '', category: '', shop: '', shopId: null, categoryId: null,
      tranYearMonth: '', yearMonth: '', amountMin: '', amountMax: '',
      onlyBookmarked: false, onlyUnconfirmed: false, sortKey: 'created_at', sortOrder: 'desc',
    };
    renderPage();
  });

const chipBar = document.createElement('div');
  chipBar.className = 'chip-group';

  const bmChip = createToggleChip({
    label: '🔖 ブクマのみ',
    checked: searchState.onlyBookmarked,
    onChange: (v) => {
      searchState.onlyBookmarked = v;
      updateSearch();
    },
  });
  const unconfChip = createToggleChip({
    label: '⏳ 未確定のみ',
    checked: searchState.onlyUnconfirmed,
    onChange: (v) => {
      searchState.onlyUnconfirmed = v;
      updateSearch();
    },
  });
  chipBar.append(bmChip.el, unconfChip.el);

  if (clearBtn && clearBtn.parentNode) {
    clearBtn.parentNode.insertBefore(chipBar, clearBtn.nextSibling);
  }

  const sortSelect = clone.getElementById('search-sort-key');
  const sortBtn = clone.getElementById('search-sort-order-btn');
  const sortIcon = clone.getElementById('search-sort-order-icon');
  const sortText = clone.getElementById('search-sort-order-text');

  sortSelect.value = searchState.sortKey;
  sortSelect.addEventListener('change', (e) => { searchState.sortKey = e.target.value; updateSearch(); });
  sortIcon.className = searchState.sortOrder === 'asc' ? 'ph-bold ph-sort-ascending' : 'ph-bold ph-sort-descending';
  sortText.textContent = searchState.sortOrder === 'asc' ? '昇順' : '降順';
  sortBtn.addEventListener('click', () => {
    searchState.sortOrder = searchState.sortOrder === 'asc' ? 'desc' : 'asc';
    renderPage();
  });

  clone.querySelector('.search-count').textContent = `${sortedResults.length}件見つかりました`;
  const resultsEl = clone.getElementById('search-results');
  if (sortedResults.length === 0) {
    clone.querySelector('#search-results .no-data').style.display = 'block';
  } else {
    resultsEl.querySelector('.search-results-list').replaceWith(buildSearchResultList(sortedResults, buildCategoryColorMap(sortedResults)));
  }

  return clone;
}

function updateSearch() {
  searchState.keyword = document.getElementById('search-keyword')?.value || '';
  searchState.cardId = document.getElementById('search-card')?.value || '';
  searchState.category = document.getElementById('search-category')?.value || '';
  searchState.shop = document.getElementById('search-shop')?.value || '';
  searchState.tranYearMonth = document.getElementById('search-tranyearmonth')?.value || '';
  searchState.yearMonth = document.getElementById('search-yearmonth')?.value || '';
  searchState.amountMin = document.getElementById('search-amount-min')?.value || '';
  searchState.amountMax = document.getElementById('search-amount-max')?.value || '';
  searchState.sortKey = document.getElementById('search-sort-key')?.value || searchState.sortKey;

  const sorted = sortTransactions(getSearchResults(), searchState.sortKey, searchState.sortOrder);
  const countEl = document.querySelector('.search-count');
  if (countEl) countEl.textContent = `${sorted.length}件見つかりました`;

  const resultsEl = document.getElementById('search-results');
  if (!resultsEl) return;
  resultsEl.textContent = '';

  if (sorted.length === 0) {
    const noData = document.createElement('div');
    noData.className = 'card text-center no-data';
    noData.textContent = '条件に一致するデータがありません';
    resultsEl.appendChild(noData);
  } else {
    resultsEl.appendChild(buildSearchResultList(sorted, buildCategoryColorMap(sorted)));
  }
}

// ============================================================================
// 14. 削除済み一覧
// ============================================================================
let deletedActiveTab = 'cards';

const DELETED_CARD_FIELDS = [
  ['カード名', (c) => c.name],
  ['ブランド', (c) => c.brand],
  ['締め日', (c) => c.closing_day != null ? `${c.closing_day}日` : ''],
  ['引き落とし日', (c) => c.billing_day != null ? `${c.billing_day}日` : ''],
  ['利用可能枠', (c) => c.credit_limit != null ? formatAmount(c.credit_limit) : ''],
  ['引き落とし口座', (c) => bankAccounts.find((b) => b.id === c.bank_account_id)?.name || c.bank_account_id || '未設定'],
  ['削除フラグ', (c) => yesNo(c.is_deleted)],
  ['作成日', (c) => formatDateTime(c.created_at)],
  ['更新日', (c) => formatDateTime(c.updated_at)],
  ['ID', (c) => c.id],
];

const DELETED_TX_FIELDS = [
  ['利用日', (t) => t.used_date],
  ['カード', (t) => cards.find((c) => c.id === t.card_id)?.name || `（削除済みカード）${t.card_id ?? ''}`],
  ['金額', (t) => t.amount != null ? formatAmount(t.amount) : ''],
  ['購入先', (t) => getShopName(t)],
  ['カテゴリ', (t) => getCategoryName(t)],
  ['詳細', (t) => t.detail],
  ['引き落とし予定日', (t) => t.billing_date],
  ['予約', (t) => yesNo(t.is_reserved)],
  ['確定済み', (t) => yesNo(t.is_confirmed)],
  ['ブックマーク', (t) => yesNo(t.is_bookmarked)],
  ['削除フラグ', (t) => yesNo(t.is_deleted)],
  ['作成日', (t) => formatDateTime(t.created_at)],
  ['更新日', (t) => formatDateTime(t.updated_at)],
  ['ID', (t) => t.id],
];

function renderDeleted() {
  const clone = document.getElementById('tmpl-deleted').content.cloneNode(true);
  clone.querySelector('#btn-show-cards').addEventListener('click', () => showDeletedTab('cards'));
  clone.querySelector('#btn-show-transactions').addEventListener('click', () => showDeletedTab('transactions'));
  setTimeout(() => showDeletedTab(deletedActiveTab), 0);
  return clone;
}

async function showDeletedTab(tab) {
  deletedActiveTab = tab;
  const el = document.getElementById('deleted-list');
  if (!el) return;

  document.getElementById('btn-show-cards').className = tab === 'cards' ? 'btn btn-primary' : 'btn btn-ghost';
  document.getElementById('btn-show-transactions').className = tab === 'transactions' ? 'btn btn-primary' : 'btn btn-ghost';
  el.textContent = '';

  if (tab === 'cards') {
    const { data } = await window._db.from('cards').select('*').eq('is_deleted', true);
    if (!data?.length) {
      const noData = document.createElement('div');
      noData.className = 'card text-center no-data';
      noData.textContent = '削除済みカードはありません';
      el.appendChild(noData);
      return;
    }
    const tmpl = document.getElementById('tmpl-deleted-card-item');
    data.forEach((card) => {
      const itemClone = tmpl.content.cloneNode(true);
      itemClone.querySelector('.card-title').textContent = card.name;
      renderDetailRows(itemClone.querySelector('.deleted-detail'), card, DELETED_CARD_FIELDS);
      itemClone.querySelector('.btn-restore').addEventListener('click', () => restoreCard(card.id));
      itemClone.querySelector('.btn-perm-delete').addEventListener('click', () => permanentDeleteCard(card.id));
      el.appendChild(itemClone);
    });
  } else {
    const { data } = await window._db.from('transactions').select('*').eq('is_deleted', true);
    if (!data?.length) {
      const noData = document.createElement('div');
      noData.className = 'card text-center no-data';
      noData.textContent = '削除済みデータはありません';
      el.appendChild(noData);
      return;
    }
    const tmpl = document.getElementById('tmpl-deleted-tx-item');
    data.forEach((tx) => {
      const itemClone = tmpl.content.cloneNode(true);
      itemClone.querySelector('.card-title').textContent = getShopName(tx) || '（購入先未設定）';
      itemClone.querySelector('.tx-amount').textContent = formatAmount(tx.amount);
      renderDetailRows(itemClone.querySelector('.deleted-detail'), tx, DELETED_TX_FIELDS);
      itemClone.querySelector('.btn-restore').addEventListener('click', () => restoreTransaction(tx.id));
      itemClone.querySelector('.btn-perm-delete').addEventListener('click', () => permanentDeleteTransaction(tx.id));
      el.appendChild(itemClone);
    });
  }
}

async function refreshDeletedView() {
  await loadData();
  await showDeletedTab(deletedActiveTab);
}

async function restoreCard(id) {
  try {
    const { error } = await window._db.from('cards').update({ is_deleted: false, updated_at: new Date() }).eq('id', id);
    if (error) throw error;
    showToast('✅ カードを復元しました');
    await refreshDeletedView();
  } catch (e) {
    showToast('❌ 復元に失敗しました', 'error');
    console.error(e);
  }
}

async function permanentDeleteCard(id) {
  try {
    const { data: card } = await window._db.from('cards').select('name').eq('id', id).single();
    const countOf = async (table) => {
      const { count, error } = await window._db.from(table).select('id', { count: 'exact', head: true }).eq('card_id', id);
      if (error) throw error;
      return count || 0;
    };
    const txCount = await countOf('transactions');
    const logCount = await countOf('card_billing_logs');
    const related = (txCount || logCount) ? `\n紐づく利用データ ${txCount}件・引き落としログ ${logCount}件も一緒に削除されます。` : '';
    if (!confirm(`「${card?.name || 'このカード'}」を完全に削除しますか？${related}\nこの操作は元に戻せません。`)) return;

    for (const table of ['card_billing_logs', 'transactions']) {
      const { error } = await window._db.from(table).delete().eq('card_id', id);
      if (error) throw error;
    }
    const { error } = await window._db.from('cards').delete().eq('id', id);
    if (error) throw error;

    showToast('✅ 完全に削除しました');
    await refreshDeletedView();
  } catch (e) {
    showToast('❌ 削除に失敗しました', 'error');
    console.error(e);
  }
}

async function restoreTransaction(id) {
  try {
    const { error } = await window._db.from('transactions').update({ is_deleted: false, updated_at: new Date() }).eq('id', id);
    if (error) throw error;
    showToast('✅ 利用データを復元しました');
    await refreshDeletedView();
  } catch (e) {
    showToast('❌ 復元に失敗しました', 'error');
    console.error(e);
  }
}

async function permanentDeleteTransaction(id) {
  if (!confirm('この利用データを完全に削除しますか？\nこの操作は元に戻せません。')) return;
  try {
    const { error } = await window._db.from('transactions').delete().eq('id', id);
    if (error) throw error;
    showToast('✅ 完全に削除しました');
    await refreshDeletedView();
  } catch (e) {
    showToast('❌ 削除に失敗しました', 'error');
    console.error(e);
  }
}

// ============================================================================
// 15. マスタ管理
// ============================================================================
let mastersTab = 'shops';
let mastersFilter = '';
let mastersShowDeleted = false;

const MASTER_KINDS = {
  shops: { table: 'shops', label: '購入先', fk: 'shop_id', list: () => shops },
  categories: { table: 'categories', label: 'カテゴリ', fk: 'category_id', list: () => categories },
};

const cleanKeywords = (str) => [...new Set(String(str ?? '').split(/[\s,、，]+/).filter(Boolean))].join(' ');

function renderMasters() {
  const cfg = MASTER_KINDS[mastersTab];
  const clone = document.getElementById('tmpl-masters').content.cloneNode(true);

  const tabShops = clone.querySelector('#btn-masters-shops');
  const tabCats = clone.querySelector('#btn-masters-categories');
  tabShops.className = mastersTab === 'shops' ? 'btn btn-primary' : 'btn btn-ghost';
  tabCats.className = mastersTab === 'categories' ? 'btn btn-primary' : 'btn btn-ghost';
  tabShops.addEventListener('click', () => { mastersTab = 'shops'; mastersFilter = ''; renderPage(); });
  tabCats.addEventListener('click', () => { mastersTab = 'categories'; mastersFilter = ''; renderPage(); });

  const addBtn = clone.querySelector('#btn-add-master');
  addBtn.textContent = `＋ ${cfg.label}を追加`;
  addBtn.addEventListener('click', () => showMasterModal(mastersTab, null));

  const filterInput = clone.querySelector('#masters-filter');
  const showDeletedCheck = clone.querySelector('#masters-show-deleted');
  filterInput.value = mastersFilter;
  showDeletedCheck.checked = mastersShowDeleted;

  const listContainer = clone.querySelector('.master-list-container');
  const noDataEl = clone.querySelector('.no-data');
  const tmplItem = document.getElementById('tmpl-master-item');

  const renderList = () => {
    listContainer.replaceChildren();
    const counts = new Map();
    transactions.forEach((tx) => {
      const id = tx[cfg.fk];
      if (id) counts.set(id, (counts.get(id) || 0) + 1);
    });

    const items = cfg.list()
      .filter((m) => mastersShowDeleted || !m.is_deleted)
      .filter((m) => matchMaster(m, mastersFilter).hit);

    noDataEl.style.display = items.length === 0 ? 'block' : 'none';
    items.forEach((m) => {
      const el = tmplItem.content.cloneNode(true);
      const row = el.querySelector('.master-item');
      el.querySelector('.master-name').textContent = m.name;

      const kwEl = el.querySelector('.master-keywords');
      if (m.keywords) kwEl.textContent = m.keywords;
      else kwEl.style.display = 'none';

      el.querySelector('.master-count').textContent = `${counts.get(m.id) || 0}件`;
      if (m.is_deleted) {
        row.classList.add('master-item-deleted');
        el.querySelector('.master-deleted-badge').style.display = 'inline-flex';
      }
      row.addEventListener('click', () => showMasterModal(mastersTab, m));
      listContainer.appendChild(el);
    });
  };

  filterInput.addEventListener('input', (e) => { mastersFilter = e.target.value; renderList(); });
  showDeletedCheck.addEventListener('change', (e) => { mastersShowDeleted = e.target.checked; renderList(); });
  renderList();
  return clone;
}

function showMasterModal(kind, m) {
  const cfg = MASTER_KINDS[kind];
  const isEdit = !!m;
  const clone = document.getElementById('tmpl-master-modal').content.cloneNode(true);

  clone.querySelector('.modal-title').textContent = `${cfg.label}${isEdit ? '編集' : '追加'}`;
  clone.querySelector('#master-name').value = m?.name || '';
  clone.querySelector('#master-keywords').value = m?.keywords || '';

  if (isEdit) {
    const others = cfg.list().filter((o) => !o.is_deleted && o.id !== m.id);
    if (others.length > 0 && !m.is_deleted) {
      clone.querySelector('.master-merge-group').style.display = 'block';
      const mergeSelect = clone.querySelector('#master-merge');
      others.forEach((o) => {
        const opt = document.createElement('option');
        opt.value = o.id;
        opt.textContent = o.name;
        mergeSelect.appendChild(opt);
      });
    }
    const deleteWrap = clone.querySelector('.delete-check');
    const deleteCheck = clone.getElementById('master-delete');
    if (deleteWrap && deleteCheck) {
      deleteWrap.style.display = 'block';
      deleteCheck.checked = !!m.is_deleted;
      deleteCheck.classList.add('hidden');
      deleteWrap.querySelector('label')?.classList.add('hidden');
      const delChip = createToggleChip({
        activeLabel: m.is_deleted ? '♻️ 削除済み（タップで復元）' : '🗑 削除する（保存で削除）',
        inactiveLabel: `🗑 この${cfg.label}を削除する`,
        checked: !!m.is_deleted,
        danger: true,
        onChange: (v) => { deleteCheck.checked = v; },
      });
      deleteWrap.appendChild(delChip.el);
    }
  }

  clone.querySelector('.btn-save').addEventListener('click', () => saveMaster(kind, m || null));
  clone.querySelector('#btn-cancel').addEventListener('click', closeModal);

  closeModal();
  document.body.appendChild(clone);
  document.body.style.overflow = 'hidden';
}

async function saveMaster(kind, m) {
  const cfg = MASTER_KINDS[kind];
  const btnEl = document.querySelector('.btn-save');

  await withSaveGuard(btnEl, async () => {
    const name = document.getElementById('master-name').value.trim();
    const keywords = cleanKeywords(document.getElementById('master-keywords').value);
    const is_deleted = document.getElementById('master-delete')?.checked || false;
    const mergeId = document.getElementById('master-merge')?.value || '';

    if (!name) {
      alert(`${cfg.label}の名前を入力してください`);
      return;
    }

    if (!is_deleted) {
      const nameN = normalize(name).trim();
      const dup = cfg.list().find((o) => o.id !== m?.id && !o.is_deleted && normalize(o.name).trim() === nameN);
      if (dup) {
        alert(`「${dup.name}」と同じ名前が既に登録されています。\n同じものなら、編集画面の「他のマスタに統合」でまとめられます。`);
        return;
      }
    }

    const target = mergeId ? cfg.list().find((o) => o.id === mergeId) : null;
    if (m && target && !confirm(`「${m.name}」の利用データをすべて「${target.name}」に移して統合しますか？\nこの操作は元に戻せません。`)) return;

    try {
      if (m && target) {
        const { error: txError } = await window._db.from('transactions').update({ [cfg.fk]: target.id, updated_at: new Date() }).eq(cfg.fk, m.id);
        if (txError) throw txError;
        const merged = cleanKeywords(`${target.keywords || ''} ${m.name} ${name} ${keywords}`);
        const { error: tgtError } = await window._db.from(cfg.table).update({ keywords: merged, updated_at: new Date() }).eq('id', target.id);
        if (tgtError) throw tgtError;
        const { error: srcError } = await window._db.from(cfg.table).update({ is_deleted: true, updated_at: new Date() }).eq('id', m.id);
        if (srcError) throw srcError;
      } else if (m) {
        const { error } = await window._db.from(cfg.table).update({ name, keywords, is_deleted, updated_at: new Date() }).eq('id', m.id);
        if (error) throw error;
      } else {
        const { error } = await window._db.from(cfg.table).insert({ name, keywords });
        if (error) throw error;
      }

      closeModal();
      await loadData();
      renderPage();
      showToast(m && target ? `✅ 「${target.name}」に統合しました` : '✅ 保存しました');
    } catch (e) {
      showToast(e?.code === '23505' ? '❌ 同じ名前が既に登録されています' : '❌ 保存に失敗しました', 'error');
      console.error(e);
    }
  });
}

// ============================================================================
// 16. ナビ・テーマ設定画面
// ============================================================================
function renderNavSettings() {
  const tmpl = document.getElementById('tmpl-nav-settings');
  if (!tmpl) return document.createElement('div');
  const clone = tmpl.content.cloneNode(true);

  const elMode = clone.querySelector('#theme-mode');
  const elPrimary = clone.querySelector('#theme-primary');
  const elLight = clone.querySelector('#theme-primary-light');
  const elAuto = clone.querySelector('#theme-auto-light');
  const elReset = clone.querySelector('#btn-reset-theme');

  if (elMode && elPrimary && elLight && elAuto && elReset) {
    const syncUI = () => {
      elMode.value = themeSettings.mode || 'system';
      elPrimary.value = themeSettings.primary;
      elAuto.checked = themeSettings.autoLight;
      elLight.disabled = themeSettings.autoLight;
      elLight.value = resolveLight(themeSettings);
    };
    const commit = () => {
      applyTheme(themeSettings);
      saveTheme(themeSettings);
      syncUI();
    };
    syncUI();

    elMode.addEventListener('change', () => { themeSettings.mode = elMode.value; commit(); });
    elPrimary.addEventListener('input', () => { themeSettings.primary = elPrimary.value; commit(); });
    elLight.addEventListener('input', () => { themeSettings.primaryLight = elLight.value; commit(); });
    elAuto.addEventListener('change', () => { themeSettings.autoLight = elAuto.checked; commit(); });
    elReset.addEventListener('click', () => {
      themeSettings = { ...DEFAULT_THEME };
      commit();
      showToast('✅ 色をリセットしました');
    });
  }

  const bottomList = clone.querySelector('.bottom-nav-list');
  const tmplBottom = document.getElementById('tmpl-nav-setting-bottom-item');
  navSettings.bottomNav.forEach((n, i) => {
    const item = ALL_NAV_ITEMS.find((it) => it.id === n.id);
    if (!item) return;
    const itemClone = tmplBottom.content.cloneNode(true);
    const check = itemClone.querySelector('.nav-visible-check');
    check.checked = !!n.visible;
    check.disabled = !!item.required;
    check.addEventListener('change', () => {
      navSettings.bottomNav[i].visible = !navSettings.bottomNav[i].visible;
      saveNavSettings(navSettings);
      renderApp();
    });
    itemClone.querySelector('.nav-icon').className = `nav-icon ph-bold ${item.icon}`;
    itemClone.querySelector('.nav-label').textContent = item.label;

    const btnUp = itemClone.querySelector('.btn-up');
    const btnDown = itemClone.querySelector('.btn-down');
    btnUp.disabled = i === 0;
    btnDown.disabled = i === navSettings.bottomNav.length - 1;
    btnUp.addEventListener('click', () => moveNavList('bottomNav', i, -1));
    btnDown.addEventListener('click', () => moveNavList('bottomNav', i, 1));
    bottomList.appendChild(itemClone);
  });

  const drawerList = clone.querySelector('.drawer-nav-list');
  const tmplDrawer = document.getElementById('tmpl-drawer-nav-item');
  navSettings.drawerNav.forEach((n, i) => {
    const item = ALL_DRAWER_ITEMS.find((it) => it.id === n.id);
    if (!item) return;
    const itemClone = tmplDrawer.content.cloneNode(true);
    itemClone.querySelector('.nav-icon').className = `nav-icon ph-bold ${item.icon}`;
    itemClone.querySelector('.nav-label').textContent = item.label;

    const btnUp = itemClone.querySelector('.btn-up');
    const btnDown = itemClone.querySelector('.btn-down');
    btnUp.disabled = i === 0;
    btnDown.disabled = i === navSettings.drawerNav.length - 1;
    btnUp.addEventListener('click', () => moveNavList('drawerNav', i, -1));
    btnDown.addEventListener('click', () => moveNavList('drawerNav', i, 1));
    drawerList.appendChild(itemClone);
  });

  clone.querySelector('#btn-reset-nav').addEventListener('click', () => {
    localStorage.removeItem('nav-settings');
    navSettings = loadNavSettings();
    renderApp();
    showToast('✅ ナビ設定をリセットしました');
  });

  return clone;
}

function moveNavList(key, index, direction) {
  const arr = navSettings[key];
  const newIndex = index + direction;
  if (newIndex < 0 || newIndex >= arr.length) return;
  [arr[index], arr[newIndex]] = [arr[newIndex], arr[index]];
  saveNavSettings(navSettings);
  renderApp();
}