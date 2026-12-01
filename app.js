const localKeys = {
    data: 'estuary-v1',
    displayMode: 'estuary-display-mode',
    firebaseConfig: 'estuary-firebase-config',
    pkce: 'estuary-pkce',
    rollingAverage: 'estuary-rolling-average',
    theme: 'estuary-theme',
  },
  legacyPrefix = ['cream', 'corn'].join('-');
Object.entries(localKeys).forEach(([name, newKey]) => {
  const oldKey =
    name === 'data'
      ? `${legacyPrefix}-v1`
      : `${legacyPrefix}-${name === 'firebaseConfig' ? 'firebase-config' : name === 'displayMode' ? 'display-mode' : name}`;
  const oldValue = localStorage.getItem(oldKey);
  if (localStorage.getItem(newKey) === null && oldValue !== null) localStorage.setItem(newKey, oldValue);
  if (oldValue !== null) localStorage.removeItem(oldKey);
});
const key = localKeys.data,
  monthLabels = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ],
  round = n => EstuaryFinance.dollars(EstuaryFinance.cents(n)),
  maskDigits = value => String(value).replace(/\d/g, '9'),
  num = x => (Number.isFinite(Number(x)) ? round(x) : 0);
const currencyFormatter = new Intl.NumberFormat('en-US', {style:'currency',currency:'USD',maximumFractionDigits:2});
let displayMode = localStorage.getItem(localKeys.displayMode) === 'on',
  historyFilter = '',
  historyKind = '',
  historyMonth = '',
  historyMonthsShown = 3,
  historyRevealFrom = null,
  money = n => {
    const value = currencyFormatter.format(round(n));
    return displayMode ? maskDigits(value) : value;
  };
const investmentAccountTypes = ['IRA', '401k', 'Brokerage', 'Savings'];
const defaultInvestmentAccounts = [
  { id: 'ira', name: 'IRA', type: 'IRA', annualGoal: 0, currentTotal: 0, archived: false },
  { id: '401k-1', name: '401(k) 1', type: '401k', yearlyContribution: 0, currentTotal: 0, archived: false },
  { id: '401k-2', name: '401(k) 2', type: '401k', yearlyContribution: 0, currentTotal: 0, archived: false },
  {
    id: 'brokerage',
    name: 'Brokerage · VOO',
    type: 'Brokerage',
    annualGoal: 0,
    currentTotal: 0,
    archived: false,
  },
];
const starter = {
  months: [
    ['2026-01', 'January 2026'],
    ['2026-02', 'February 2026'],
    ['2026-03', 'March 2026'],
    ['2026-04', 'April 2026'],
  ].map(([id, label]) => ({
    id,
    label,
    water: 0,
    electricity: 0,
    gas: 0,
    groceries: 0,
    spending: 0,
    cashOffset: 0,
    notes: '',
  })),
  entries: [],
  extraIncome: [],
  todos: [],
  investments: [],
  investmentBalances: [],
  accounts: [],
  settings: {
    monthlyIncome: 0,
    fixedExpenses: 0,
    kevinMortgage: 0,
    foodShare: 50,
    meganR1: 0,
    meganR2: 0,
    investmentAccounts: defaultInvestmentAccounts.map(account => ({ ...account })),
  },
  dropbox: { appKey: '', filePath: '/Budget.xlsx', accessToken: '', name: '', revision: '', rowMap: {} },
};
const safeText = (value, maxLength) =>
    String(value ?? '')
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
      .slice(0, maxLength),
  monthIdPattern = /^(?:19|20|21)\d{2}-(?:0[1-9]|1[0-2])$/,
  safeMonthId = value => (monthIdPattern.test(String(value || '')) ? String(value) : ''),
  safeId = (value, prefix = 'item') => {
    const id = String(value || '');
    return /^[A-Za-z0-9_-]{1,128}$/.test(id) ? id : `${prefix}-${crypto.randomUUID()}`;
  },
  safeDateTime = value => {
    const text = String(value || '');
    return text.length <= 40 && Number.isFinite(Date.parse(text))
      ? new Date(text).toISOString()
      : new Date().toISOString();
  },
  safeNumber = (value, min = -10000000, max = 10000000) => Math.max(min, Math.min(max, num(value)));
const safeDateId = value => {
  const text = String(value || '');
  if (!/^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/.test(text)) return '';
  const parsed = new Date(`${text}T12:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === text ? text : '';
};
function normalizeMonthRecord(value, fallbackId = '') {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const id = safeMonthId(value.id) || safeMonthId(fallbackId);
  if (!id) return null;
  const monthIndex = Number(id.slice(5, 7)) - 1,
    record = {
      id,
      label: `${monthLabels[monthIndex]} ${id.slice(0, 4)}`,
      water: safeNumber(value.water),
      electricity: safeNumber(value.electricity),
      gas: safeNumber(value.gas),
      groceries: safeNumber(value.groceries),
      spending: safeNumber(value.spending),
      cashOffset: safeNumber(value.cashOffset),
      notes: safeText(value.notes, 500),
    };
  if (value.savedLocked !== undefined && value.savedLocked !== null && value.savedLocked !== '')
    record.savedLocked = safeNumber(value.savedLocked);
  if (value.savedLockedAt) record.savedLockedAt = safeDateTime(value.savedLockedAt);
  if (typeof value.ledgerComplete === 'boolean' || value.ledgerComplete === null) record.ledgerComplete = value.ledgerComplete;
  if (value.costBasis && typeof value.costBasis === 'object') record.costBasis = {
    fixedExpenses:safeNumber(value.costBasis.fixedExpenses), kevinMortgage:safeNumber(value.costBasis.kevinMortgage),
    foodShare:safeNumber(value.costBasis.foodShare,0,100), meganR1:safeNumber(value.costBasis.meganR1), meganR2:safeNumber(value.costBasis.meganR2)
  };
  if (value.incomePaycheck != null && Number.isFinite(Number(value.incomePaycheck)))
    record.incomePaycheck = safeNumber(value.incomePaycheck, 0);
  return record;
}
function normalizeExpenseRecord(value, fallbackId = '') {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const month = safeMonthId(value.month),
    types = ['Spending', 'Water', 'Electricity', 'Gas', 'Groceries'];
  if (!month || !types.includes(value.type)) return null;
  const legacyDining =
      value.category === 'Restaurants' || (value.category === 'Shopping' && value.subcategory === 'Dining'),
    category = legacyDining ? 'Dining' : value.category,
    categories = ['Groceries', 'Dining', 'Shopping'],
    subcategories = ['', 'Entertainment', 'Travel', 'Health', 'Pets', 'Misc'];
  const entry = {
    id: safeId(value.id || fallbackId, 'expense'),
    type: value.type,
    month,
    original: safeNumber(value.original, 0),
    modifier: safeNumber(value.modifier, 0.9, 1),
    final: safeNumber(value.final, 0),
    comment: safeText(value.comment, 500),
    createdAt: safeDateTime(value.createdAt),
  };
  if (categories.includes(category)) entry.category = category;
  if (legacyDining) entry.subcategory = '';
  else if (subcategories.includes(value.subcategory)) entry.subcategory = value.subcategory;
  if (value.updatedAt) entry.updatedAt = safeDateTime(value.updatedAt);
  return entry;
}
function normalizeExtraIncomeRecord(value, fallbackId = '') {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const month = safeMonthId(value.month),
    categories = ['Signup Bonus', 'Gift', 'Misc'];
  if (!month || !categories.includes(value.category)) return null;
  const entry = {
    id: safeId(value.id || fallbackId, 'income'),
    month,
    amount: safeNumber(value.amount, 0),
    category: value.category,
    description: safeText(value.description, 300),
    createdAt: safeDateTime(value.createdAt),
  };
  if (value.updatedAt) entry.updatedAt = safeDateTime(value.updatedAt);
  return entry.amount > 0 ? entry : null;
}
const estuaryTodoPrefix = 'estuary-todo-';
const isEstuaryTodoId = id => /^estuary-todo-[A-Za-z0-9_-]{1,100}$/.test(String(id || ''));
function normalizeTodoValue(value, fallbackId = '') {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const text = safeText(value.text, 1000).trim();
  if (!text) return null;
  return {
    id: safeId(value.id || fallbackId, 'todo'),
    text,
    completed: value.completed === true,
    deleted: value.deleted === true,
    createdAt: safeDateTime(value.createdAt),
    updatedAt: safeDateTime(value.updatedAt || value.createdAt),
    pendingSync: value.pendingSync === true,
  };
}
function normalizeTodoRecord(value, fallbackId = '') {
  // The Firebase project has hosted other apps. Never treat their notes as budget reminders.
  if (!isEstuaryTodoId(value?.id || fallbackId)) return null;
  return normalizeTodoValue(value, fallbackId);
}
const investmentFlowTypes=['Your contribution','Employer contribution','Withdrawal','Transfer in','Transfer out'];
const investmentFlow=EstuaryLedger.investmentFlow,investmentReturns=EstuaryLedger.investmentReturns;
function normalizeInvestmentRecord(value, fallbackId = '') {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const date = safeDateId(value.date),
    accountId = /^[A-Za-z0-9_-]{1,128}$/.test(String(value.accountId || '')) ? String(value.accountId) : '';
  if (!date || !accountId || !investmentFlowTypes.includes(value.contributionType)) return null;
  const entry = {
    id: safeId(value.id || fallbackId, 'investment'),
    accountId,
    date,
    amount: safeNumber(value.amount, 0),
    contributionType: value.contributionType,
    description: safeText(value.description, 300),
    createdAt: safeDateTime(value.createdAt),
  };
  if (value.updatedAt) entry.updatedAt = safeDateTime(value.updatedAt);
  return entry.amount > 0 ? entry : null;
}
function normalizeInvestmentBalanceRecord(value, fallbackId = '') {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const date = safeDateId(value.date),
    accountId = /^[A-Za-z0-9_-]{1,128}$/.test(String(value.accountId || '')) ? String(value.accountId) : '',
    hasTotal = value.total !== undefined && value.total !== null && value.total !== '';
  if (!date || !accountId || !hasTotal) return null;
  const entry = {
    id: safeId(value.id || fallbackId || `${accountId}-${date}`, 'balance'),
    accountId,
    date,
    total: safeNumber(value.total, 0),
    createdAt: safeDateTime(value.createdAt),
  };
  if (value.updatedAt) entry.updatedAt = safeDateTime(value.updatedAt);
  return entry;
}
function sanitizeAccountSvgMarkup(value) {
  const text = String(value || '').trim();
  if (!text || new TextEncoder().encode(text).length > 100000) return '';
  const documentNode = new DOMParser().parseFromString(text, 'image/svg+xml'),
    root = documentNode.documentElement;
  if (root.localName !== 'svg' || documentNode.querySelector('parsererror')) return '';
  const allowed = new Set([
    'svg',
    'g',
    'path',
    'rect',
    'circle',
    'ellipse',
    'line',
    'polyline',
    'polygon',
    'text',
    'tspan',
    'defs',
    'linearGradient',
    'radialGradient',
    'stop',
    'clipPath',
    'mask',
    'filter',
    'feGaussianBlur',
    'feOffset',
    'feBlend',
    'feColorMatrix',
    'feFlood',
    'feComposite',
    'title',
    'desc',
  ]);
  [...root.querySelectorAll('*')].forEach(element => {
    if (!allowed.has(element.localName)) {
      element.remove();
      return;
    }
    [...element.attributes].forEach(attribute => {
      const name = attribute.name.toLowerCase(),
        content = attribute.value.toLowerCase(),
        unsafeUrl = /url\((?!\s*['"]?#)/i.test(attribute.value);
      if (
        name.startsWith('on') ||
        name === 'href' ||
        name === 'xlink:href' ||
        content.includes('javascript:') ||
        content.includes('@import') ||
        content.includes('expression(') ||
        unsafeUrl
      )
        element.removeAttribute(attribute.name);
    });
  });
  [...root.attributes].forEach(attribute => {
    const name = attribute.name.toLowerCase(),
      content = attribute.value.toLowerCase();
    if (
      name.startsWith('on') ||
      name === 'href' ||
      name === 'xlink:href' ||
      content.includes('javascript:') ||
      content.includes('@import') ||
      content.includes('expression(') ||
      /url\((?!\s*['"]?#)/i.test(attribute.value)
    )
      root.removeAttribute(attribute.name);
  });
  root.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  const cleaned = new XMLSerializer().serializeToString(root);
  return new TextEncoder().encode(cleaned).length <= 100000 ? cleaned : '';
}
function normalizeAccountRecord(value, fallbackId = '') {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const kinds = ['Credit Card', 'Bank Account'],
    statuses = ['Active', 'Closed'],
    name = safeText(value.name, 80).trim();
  if (!name || !kinds.includes(value.kind)) return null;
  const record = {
    id: safeId(value.id || fallbackId, 'account'),
    kind: value.kind,
    name,
    use: safeText(value.use, 500).trim(),
    signupBonus: safeText(value.signupBonus, 1000).trim(),
    status: statuses.includes(value.status) ? value.status : 'Active',
    imageSvg: sanitizeAccountSvgMarkup(value.imageSvg),
    createdAt: safeDateTime(value.createdAt),
  };
  if (value.updatedAt) record.updatedAt = safeDateTime(value.updatedAt);
  return record;
}
function normalizeInvestmentAccount(value, fallback = {}) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const id = safeId(value.id || fallback.id, 'investment-account'),
    name = safeText(value.name || fallback.name || 'Investment account', 60).trim(),
    inferred = String(value.id || value.name || '')
      .toLowerCase()
      .includes('401')
      ? '401k'
      : String(value.id || value.name || '')
            .toLowerCase()
            .includes('broker') ||
          String(value.name || '')
            .toLowerCase()
            .includes('voo')
        ? 'Brokerage'
        : String(value.id || value.name || '')
              .toLowerCase()
              .includes('saving')
          ? 'Savings'
          : 'IRA',
    type = investmentAccountTypes.includes(value.type) ? value.type : inferred;
  if (!name) return null;
  return {
    id,
    name,
    type,
    annualGoal:
      type === 'IRA' || type === 'Brokerage' ? safeNumber(value.annualGoal ?? fallback.annualGoal, 0) : 0,
    yearlyContribution:
      type === '401k'
        ? safeNumber(value.yearlyContribution ?? value.annualGoal ?? fallback.yearlyContribution, 0)
        : 0,
    currentTotal: safeNumber(value.currentTotal ?? fallback.currentTotal, 0),
    archived: value.archived === true,
    createdAt: safeDateTime(value.createdAt || fallback.createdAt),
  };
}
function normalizePlanning(value){
  const source=value&&typeof value==='object'?value:{};
  const unique=(rows,fn)=>[...new Map((Array.isArray(rows)?rows:[]).map(fn).filter(Boolean).map(r=>[r.id,r])).values()];
  return {
    assets:unique(source.assets,r=>r&&safeText(r.name,100).trim()?{id:safeId(r.id,'asset'),name:safeText(r.name,100),kind:r.kind==='liability'?'liability':'asset',balance:safeNumber(r.balance,0,1000000000),updatedAt:safeDateId(r.updatedAt)}:null),
    snapshots:unique(source.snapshots,r=>r&&safeDateId(r.date)?{id:safeDateId(r.date),date:safeDateId(r.date),investments:safeNumber(r.investments,0,1000000000),assets:safeNumber(r.assets,0,1000000000),liabilities:safeNumber(r.liabilities,0,1000000000)}:null).sort((a,b)=>a.date.localeCompare(b.date)),
    planned:unique(source.planned,r=>r&&safeDateId(r.date)&&safeText(r.name,100).trim()?{id:safeId(r.id,'plan'),name:safeText(r.name,100),date:safeDateId(r.date),target:safeNumber(r.target,0,1000000000),allocated:safeNumber(r.allocated,0,1000000000),category:r.category==='travel'?'travel':'other',completed:r.completed===true}:null),
    projection:source.projection&&typeof source.projection==='object'?{starting:safeNumber(source.projection.starting,0,1000000000),monthly:safeNumber(source.projection.monthly,-1000000,1000000),annual:Math.max(-20,Math.min(30,num(source.projection.annual))),inflation:Math.max(0,Math.min(15,num(source.projection.inflation))),targetYear:Math.max(1900,Math.min(9999,Math.trunc(num(source.projection.targetYear)||new Date().getFullYear()+Math.max(1,Math.min(60,Math.trunc(num(source.projection.years)||20)))))),includePlans:source.projection.includePlans!==false}:null,
    analysis:EstuaryProjection.normalize(source.analysis),
    adjustments:source.adjustments&&typeof source.adjustments==='object'?Object.fromEntries(Object.entries(source.adjustments).filter(([k,v])=>safeMonthId(k)&&typeof v==='string').map(([k,v])=>[k,safeText(v,500)])):{}
  };
}
function normalizeSettings(value) {
  const source = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const meganMortgage = safeNumber(source.meganR1 ?? starter.settings.meganR1);
  const legacyKevinMortgage = safeNumber(source.kevinMortgage ?? starter.settings.kevinMortgage, 0);
  const mortgagePayment = safeNumber(source.mortgagePayment ?? round(legacyKevinMortgage + meganMortgage), 0);
  const settings = {
    monthlyIncome: safeNumber(source.monthlyIncome ?? starter.settings.monthlyIncome, 0),
    fixedExpenses: safeNumber(source.fixedExpenses ?? starter.settings.fixedExpenses, 0),
    mortgagePayment,
    kevinMortgage: round(mortgagePayment - meganMortgage),
    foodShare: safeNumber(source.foodShare ?? starter.settings.foodShare, 0, 100),
    meganR1: meganMortgage,
    meganR2: safeNumber(source.meganR2 ?? starter.settings.meganR2),
    financeNotes: safeText(source.financeNotes, 5000),
    financeNotes2: safeText(source.financeNotes2, 5000),
    financeNotes3: safeText(source.financeNotes3, 5000),
    financeNotes4: safeText(source.financeNotes4, 5000),
  };
  settings.historicTravel = {};
  for (const [year, record] of Object.entries(source.historicTravel || {})) {
    if (/^(19|20|21)\d{2}$/.test(year) && record && Number.isFinite(Number(record.total)) && Number(record.total) >= 0)
      settings.historicTravel[year] = {total: safeNumber(record.total, 0), months: Math.max(1, Math.min(12, Math.trunc(Number(record.months) || 12)))};
  }
  settings.planning = normalizePlanning(source.planning);
  if (Array.isArray(source.fixedExpenseItems))
    settings.fixedExpenseItems = source.fixedExpenseItems
      .filter(item => item && typeof item === 'object' && !Array.isArray(item))
      .map(item => ({
        id: safeId(item.id, 'fixed'),
        label: safeText(item.label || 'Expense', 80),
        amount: safeNumber(item.amount),
      }));
  if (Array.isArray(source.incomeLevels))
    settings.incomeLevels = source.incomeLevels
      .filter(item => item && typeof item === 'object' && !Array.isArray(item) && safeMonthId(item.start))
      .map(item => ({
        id: safeId(item.id, 'income'),
        start: safeMonthId(item.start),
        end: safeMonthId(item.end),
        paycheck: safeNumber(item.paycheck, 0),
      }));
  const accountSource =
    Array.isArray(source.investmentAccounts) && source.investmentAccounts.length
      ? source.investmentAccounts
      : defaultInvestmentAccounts;
  const seen = new Set();
  settings.investmentAccounts = accountSource
    .map((item, index) => normalizeInvestmentAccount(item, defaultInvestmentAccounts[index] || {}))
    .filter(account => account && !seen.has(account.id) && seen.add(account.id));
  if (typeof source.incomeHistoryLocked === 'boolean')
    settings.incomeHistoryLocked = source.incomeHistoryLocked;
  if (safeMonthId(source.meganReminderSeen))
    settings.meganReminderSeen = safeMonthId(source.meganReminderSeen);
  return settings;
}
function normalizeAppData(value) {
  const source = value && typeof value === 'object' && !Array.isArray(value) ? value : {},
    months = Array.isArray(source.months)
      ? source.months
          .map(month => normalizeMonthRecord(month))
          .filter(Boolean)
      : [],
    settings = normalizeSettings(source.settings),
    rawInvestments = Array.isArray(source.investments) ? source.investments : [],
    investments = rawInvestments.map(entry => normalizeInvestmentRecord(entry)).filter(Boolean),
    balanceMap = new Map();
  if (Array.isArray(source.investmentBalances))
    source.investmentBalances.forEach(value => {
      const entry = normalizeInvestmentBalanceRecord(value);
      if (entry) balanceMap.set(`${entry.accountId}|${entry.date}`, entry);
    });
  rawInvestments.forEach(value => {
    if (value?.currentTotal === undefined || value?.currentTotal === null || value?.currentTotal === '')
      return;
    const entry = normalizeInvestmentBalanceRecord({
      id: `${value.accountId}-${value.date}`,
      accountId: value.accountId,
      date: value.date,
      total: value.currentTotal,
      createdAt: value.createdAt,
      updatedAt: value.updatedAt,
    });
    if (entry) {
      const key = `${entry.accountId}|${entry.date}`;
      if (!balanceMap.has(key)) balanceMap.set(key, entry);
    }
  });
  /* Legacy undated totals remain available as undated fallback values. Never manufacture a dated valuation. */
  /*
  const today = EstuaryFinance.dateKey(new Date());
  settings.investmentAccounts.forEach(account => {
    if (
      num(account.currentTotal) <= 0 ||
      [...balanceMap.values()].some(entry => entry.accountId === account.id)
    )
      return;
    const entry = normalizeInvestmentBalanceRecord({
      id: `${account.id}-${today}`,
      accountId: account.id,
      date: today,
      total: account.currentTotal,
      createdAt: new Date().toISOString(),
    });
    if (entry) balanceMap.set(`${entry.accountId}|${entry.date}`, entry);
  });
  */
  return {
    months,
    entries: Array.isArray(source.entries)
      ? source.entries
          .map(entry => normalizeExpenseRecord(entry))
          .filter(Boolean)
      : [],
    extraIncome: Array.isArray(source.extraIncome)
      ? source.extraIncome
          .map(entry => normalizeExtraIncomeRecord(entry))
          .filter(Boolean)
      : [],
    todos: Array.isArray(source.todos)
      ? source.todos.map(entry => normalizeTodoRecord(entry)).filter(Boolean)
      : [],
    // Keep ambiguous pre-isolation notes recoverable in encrypted backups, but never display or sync them.
    legacyHistoryTodos: [
      ...(Array.isArray(source.legacyHistoryTodos) ? source.legacyHistoryTodos : []),
      ...(Array.isArray(source.todos) ? source.todos.filter(entry => !isEstuaryTodoId(entry?.id)) : []),
    ].map(entry => normalizeTodoValue(entry)).filter(Boolean)
      .map(entry => ({ ...entry, pendingSync: false })),
    investments,
    investmentBalances: [...balanceMap.values()],

    accounts: Array.isArray(source.accounts)
      ? source.accounts
          .map(entry => normalizeAccountRecord(entry))
          .filter(Boolean)
      : [],
    settings,
  };
}
let storedData = EstuaryStore.current?.data || null;
let data = normalizeAppData(storedData || starter);
const currentYear = new Date().getFullYear();
function ensureYear(year) {
  for (let i = 0; i < 12; i++) {
    const id = `${year}-${String(i + 1).padStart(2, '0')}`;
    if (!data.months.some(month => month.id === id))
      data.months.push({
        id,
        label: `${monthLabels[i]} ${year}`,
        water: 0,
        electricity: 0,
        gas: 0,
        groceries: 0,
        spending: 0,
        cashOffset: 0,
        notes: '',
      });
  }
}
ensureYear(currentYear);
ensureYear(currentYear + 1);
data.months.sort((a, b) => a.id.localeCompare(b.id));
let active = data.months.find(month => month.id.startsWith(String(currentYear)))?.id || data.months.at(-1).id,
  selectedYear = String(currentYear);
let localSaveFailed = false, pendingPersist = null;
function persistFinanceNow(){
  if(!financialOwner())return Promise.resolve(false);
  if(pendingPersist)return pendingPersist;
  const owner=firebaseUser.uid;
  pendingPersist=Promise.resolve().then(()=>{
    pendingPersist=null;
    if(!financialOwner()||firebaseUser.uid!==owner)throw Error('Account changed before durable write');
    return EstuaryStore.persist({data,queue:financialQueue,audit:financialAuditLog,baselines:[...remoteBaselines.entries()],confirmed:[...baselineCollections]},financialQueue.length===0&&!data.todos.some(r=>r.pendingSync)&&confirmedFinanceRefs.size===10);
  }).then(()=>{localSaveFailed=false;return true;}).catch(error=>{
    localSaveFailed=true;console.error('Local save failed',error);financialStatus();
    const notice=document.getElementById('notice');if(notice){notice.textContent='Private storage write failed. Keep this app open and export a backup.';notice.classList.remove('hidden');}return false;
  });
  return pendingPersist;
}
const save=()=>persistFinanceNow();

// Motion is skipped entirely when the device asks for reduced motion.
const motionOK = () => !matchMedia('(prefers-reduced-motion: reduce)').matches;
// Replays a section's entrance animations (charts drawing in, bars filling) for a moment.
function playEntrance(section) {
  if (!section || !motionOK()) return;
  section.classList.remove('animate-in');
  void section.offsetWidth;
  section.classList.add('animate-in');
  clearTimeout(section.entranceTimer);
  section.entranceTimer = setTimeout(() => section.classList.remove('animate-in'), 1200);
}
// Remembers each row's contents so a redraw can briefly highlight rows that were just added or edited.
const changeTracker = { seen: new Map(), changedAt: new Map(), primed: new Set() };
function trackChanges(scope, items, key, signature) {
  const primed = changeTracker.primed.has(scope);
  items.forEach(item => {
    const id = `${scope}:${key(item)}`,
      next = signature(item);
    if (primed && changeTracker.seen.get(id) !== next) changeTracker.changedAt.set(id, performance.now());
    changeTracker.seen.set(id, next);
  });
  changeTracker.primed.add(scope);
}
// Attributes for a recently changed row; the negative delay lets a redraw continue the highlight.
function changeHighlight(scope, id) {
  const at = changeTracker.changedAt.get(`${scope}:${id}`),
    age = at === undefined ? Infinity : performance.now() - at;
  return age < 1500 && motionOK() ? ` data-changed style="--changed-delay:${-Math.round(age)}ms"` : '';
}
// Collapses a list row, then redraws; the data has already changed, so a redraw mid-way is harmless.
function collapseThenRender(row) {
  if (!row || !motionOK() || !row.animate) return render();
  const height = row.getBoundingClientRect().height;
  row
    .animate(
      [
        { height: `${height}px`, opacity: 1 },
        { height: '0px', opacity: 0, paddingTop: 0, paddingBottom: 0, marginTop: 0, borderWidth: 0 },
      ],
      { duration: 200, easing: 'cubic-bezier(0.3, 0, 0.8, 0.15)' },
    )
    .finished.then(render, render);
}

// Emphasise a figure in prose as good (green) or bad (warm) news; plain <b> stays neutral.
const tone = (html, good) => `<b class="${good ? 'good' : 'bad'}">${html}</b>`;

// render() redraws the app from `data`. Each feature hooks into it rather than wrapping it:
// - beforeRender(step) runs before drawing, newest step first; a step returning false skips the render.
// - afterRender(step) runs once the core view is drawn, in the order the steps were registered.
let renderingFinance=false,renderTotals=new WeakMap(),renderLedgerIndex=null;
const tabVisible=name=>!document.getElementById(name)?.classList.contains('hidden');
const beforeRenderSteps = [];
const afterRenderSteps = [];
const beforeRender = step => beforeRenderSteps.unshift(step);
const afterRender = step => afterRenderSteps.push(step);
function render() {
  for (const step of beforeRenderSteps) if (step() === false) return;
  renderingFinance=true;renderTotals=new WeakMap();renderLedgerIndex=null;
  try{renderCore();for(const step of afterRenderSteps)step();}finally{renderingFinance=false;renderTotals=new WeakMap();renderLedgerIndex=null;}
}

function renderCore() {
  const m = data.months.find(x => x.id === active),
    today = new Date(),
    calendarYear = today.getFullYear(),
    isJanuary = today.getMonth() === 0,
    savingsYear = isJanuary ? calendarYear - 1 : calendarYear,
    completedMonthCount = isJanuary ? 12 : today.getMonth(),
    savedMonths = data.months.filter(
      x =>
        monthHasData(x) && Number(x.id.slice(0, 4)) === savingsYear &&
        (isJanuary || Number(x.id.slice(5, 7)) <= completedMonthCount),
    ),
    previousYear = savingsYear - 1,
    previousSavedMonths = data.months.filter(x => monthHasData(x) && Number(x.id.slice(0, 4)) === previousYear),
    savedTotal = savedMonths.reduce((sum, x) => sum + total(x).saved, 0),
    savedAverage = savedMonths.length ? savedTotal / savedMonths.length : 0,
    previousTotal = previousSavedMonths.reduce((sum, x) => sum + total(x).saved, 0),
    previousAverage = previousSavedMonths.length ? previousTotal / previousSavedMonths.length : 0,
    periodLabel = isJanuary ? 'Last Year' : 'This Year',
    comparisonLabel = isJanuary ? String(previousYear) : 'Last year';
  const pickerMarkup=data.months.map(x=>`<option value="${x.id}">${x.label}</option>`).join('');
  if(monthPicker.innerHTML!==pickerMarkup)monthPicker.innerHTML=pickerMarkup;
  monthPicker.value=active;
  if(expenseMonth.innerHTML!==pickerMarkup){const prior=expenseMonth.value;expenseMonth.innerHTML=pickerMarkup;expenseMonth.value=prior||active;}
  if(!document.querySelector('#expenseDialog[open]'))expenseMonth.value=active;
  metrics.innerHTML = `<article class="metric orange"><p>Spent This Month</p><strong>${money(m.spending)}</strong></article><article class="metric violet"><p>Groceries This Month</p><strong>${money(m.groceries)}</strong></article><article class="metric green"><p>Avg Saved ${periodLabel}</p><strong>${money(savedAverage)}</strong><span>${comparisonLabel}: ${money(previousAverage)}</span></article><article class="metric"><p>Total Saved ${periodLabel}</p><strong>${money(savedTotal)}</strong><span>${comparisonLabel}: ${money(previousTotal)}</span></article>`;
  const years = [...new Set(data.months.map(x => x.id.slice(0, 4)))].sort((a, b) => Number(b) - Number(a));
  if (!years.includes(selectedYear))
    selectedYear = years.includes(String(currentYear)) ? String(currentYear) : years[0];
  yearTimeline.innerHTML = years
    .map(itemYear => {
      const group = data.months.filter(x => x.id.startsWith(itemYear)),
        totalSaved = Math.round(group.filter(x=>monthHasData(x)&&x.id<currentMonthKey()).reduce((sum, x) => sum + total(x).saved, 0));
      return `<button class="${itemYear === selectedYear ? 'selected' : ''}" data-year-tab="${itemYear}"><strong>${itemYear}</strong><span>Total saved ${money(totalSaved)}</span></button>`;
    })
    .join('');
  if(tabVisible('months')&&!document.activeElement?.matches('.utility-input'))monthlyYearTable.innerHTML=monthTable(data.months.filter(x=>x.id.startsWith(selectedYear)));
  document
    .querySelectorAll('[data-setting]')
    .forEach(i => {if(i!==document.activeElement)i.value=round(data.settings[i.dataset.setting]);});
  const configInput = document.getElementById('firebaseConfig');
  if (configInput && document.activeElement !== configInput)
    configInput.value =
      localStorage.getItem(localKeys.firebaseConfig) || JSON.stringify(builtInFirebaseConfig, null, 2);
}
monthPicker.onchange = e => {
  active = e.target.value;
  render();
};
document.addEventListener('change', e => {
  const el = e.target;
  if (el.dataset.setting) {
    data.settings[el.dataset.setting] = num(el.value);
    if (el.dataset.setting === 'mortgagePayment' || el.dataset.setting === 'meganR1')
      data.settings.kevinMortgage = round(num(data.settings.mortgagePayment) - num(data.settings.meganR1));
    save();
    syncSettings();
    render();
  }
});
const builtInFirebaseConfig = {
    apiKey: 'AIzaSyAmBvHoVCBm7mbOx_v9wPQeq-FwQ0F59eo',
    authDomain: 'cream-corn-8e8ea.firebaseapp.com',
    projectId: 'cream-corn-8e8ea',
    storageBucket: 'cream-corn-8e8ea.firebasestorage.app',
    messagingSenderId: '323631470609',
    appId: '1:323631470609:web:f1547cb37954e4fa0bb9b0',
  },
  ownerUid = 'R9klEiIEcsMZBrJwn12BaScJE8J2';
let firebaseClient = null,
  firebaseUser = null,
  firebaseUnsubscribers = [],
  clearPrivateDataAfterAuthChange = false,
  firebaseSettingsReady = false,
  firebaseMonthsReady = false,
  firebaseMonthsConfirmed = false,
  firebaseEntriesConfirmed = false;
const firebaseStatusMessage = message => {
  const el = document.getElementById('firebaseStatus');
  if (el) el.textContent = message;
};
const cleanMonth = month => normalizeMonthRecord(month);
const freshMonth = id => {
  const monthNumber = Number(id.slice(5, 7)) - 1;
  return {
    id,
    label: `${monthLabels[monthNumber]} ${id.slice(0, 4)}`,
    water: 0,
    electricity: 0,
    gas: 0,
    groceries: 0,
    spending: 0,
    cashOffset: 0,
    notes: '',
  };
};
const firebasePath = collectionName => ['users', firebaseUser.uid, collectionName];
const financeNotesKeys = ['financeNotes', 'financeNotes2', 'financeNotes3', 'financeNotes4'];
const financeNotesValues = source =>
  financeNotesKeys.map(key => safeText(source?.[key], 5000));
const hasFinanceNotes = values => values.some(value => String(value || '').trim());
const setFinanceNotesValues = values => {
  financeNotesKeys.forEach((key, index) => {
    data.settings[key] = safeText(values[index], 5000);
  });
};
let latestLocalSettingsUpdate = 0,
  latestLocalInvestmentSettingsUpdate = 0,
  latestLocalFinanceNotesUpdate = 0,
  lastSavedFinanceNotes = financeNotesValues(data.settings);
let generalSettingsBaseline = null;
const settingsTimestamp = value => {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : Date.parse(value) || 0;
};
const investmentSettingsScore = accounts =>
  accounts.length * 100 +
  accounts.reduce((score, account, index) => {
    const original = defaultInvestmentAccounts[index];
    return (
      score +
      (!original ||
      account.id !== original.id ||
      account.name !== original.name ||
      account.type !== original.type
        ? 1
        : 0)
    );
  }, 0);
async function syncSettings() {
  if (!firebaseClient || !firebaseUser) return;
  latestLocalSettingsUpdate = Date.now();
  const {
    investmentAccounts,
    financeNotes: ignoredFinanceNotes,
    financeNotes2: ignoredFinanceNotes2,
    financeNotes3: ignoredFinanceNotes3,
    financeNotes4: ignoredFinanceNotes4,
    ...generalSettings
  } = data.settings;
  try {
    if(financialReady){
      const prior=generalSettingsBaseline;
      // Preserve a premature edit in the outbox. An unverified remote baseline fails closed.
      if(prior&&['fixedExpenses','kevinMortgage','foodShare','meganR1','meganR2'].some(k=>num(prior[k])!==num(generalSettings[k]))){
        for(const month of data.months){
          if(month.id>=currentMonthKey()||month.costBasis||month.savedLocked!=null||!monthHasData(month))continue;
          month.costBasis={fixedExpenses:num(prior.fixedExpenses),kevinMortgage:num(prior.kevinMortgage),foodShare:num(prior.foodShare),meganR1:num(prior.meganR1),meganR2:num(prior.meganR2)};
          syncMonth(month,['costBasis']);
        }
        save();
      }
      const changes=Object.fromEntries(Object.entries(generalSettings).filter(([k,v])=>!prior||JSON.stringify(prior[k])!==JSON.stringify(v)));
      if(!Object.keys(changes).length)return true;
      generalSettingsBaseline=JSON.parse(JSON.stringify(generalSettings));
      return enqueueFinancial({kind:'settingsPatch',collection:'budget',id:'settings',value:{settings:changes,updatedAt:latestLocalSettingsUpdate}});
    }
    await firebaseClient.setDoc(
      firebaseClient.doc(firebaseClient.db, ...firebasePath('budget'), 'settings'),
      { settings: generalSettings, updatedAt: latestLocalSettingsUpdate },
      { merge: true },
    );
  } catch (error) {
    console.error(error);
    firebaseStatusMessage('Could not sync Settings. Your local changes are still saved here.');
  }
}
async function syncFinanceNotes() {
  if (!firebaseClient || !firebaseUser) return false;
  latestLocalFinanceNotesUpdate = Date.now();
  const notes = financeNotesValues(data.settings);
  try {
    if(financialReady){await queueRecord('budget','financeNotes',{notes,updatedAt:latestLocalFinanceNotesUpdate},true);lastSavedFinanceNotes=[...notes];return !financialQueue.length;}
    await firebaseClient.setDoc(
      firebaseClient.doc(firebaseClient.db, ...firebasePath('budget'), 'financeNotes'),
      { notes, updatedAt: latestLocalFinanceNotesUpdate },
      { merge: true },
    );
    lastSavedFinanceNotes = [...notes];
    return true;
  } catch (error) {
    console.error(error);
    firebaseStatusMessage('Could not sync Finance Notes. Your local notes are still saved here.');
    return false;
  }
}
// Legacy split-document migration is create-if-absent and never overwrites another client's record.
async function loadOrCreateBudgetRecord(id,make){
  const fb=firebaseClient,uid=firebaseUser.uid,ref=fb.doc(fb.db,'users',uid,'budget',id);
  const initial=await fb.getDoc(ref);
  if(initial.metadata.fromCache||initial.metadata.hasPendingWrites)throw Error('Budget record not server confirmed');
  if(initial.exists())return initial.data();
  const legacyRef=fb.doc(fb.db,'users',uid,'budget','settings');
  return fb.runTransaction(fb.db,async tx=>{
    const target=await tx.get(ref);if(target.exists())return target.data();
    const legacy=await tx.get(legacyRef),value=make(legacy.exists()?legacy.data()?.settings:null);
    if(firebaseUser?.uid!==uid)throw Error('Account changed during settings migration');
    tx.set(ref,value);return value;
  });
}
async function loadFinanceNotes(){
  if(!financialOwner())return;
  const local=financeNotesValues(data.settings);
  const remote=await loadOrCreateBudgetRecord('financeNotes',legacy=>{const notes=financeNotesValues(legacy);return {notes:hasFinanceNotes(notes)?notes:local,updatedAt:Date.now()};});
  if(!Array.isArray(remote.notes))throw Error('Invalid remote finance notes; local data retained');
  const notes=remote.notes.slice(0,4).map(value=>safeText(value,5000));while(notes.length<4)notes.push('');
  setFinanceNotesValues(notes);latestLocalFinanceNotesUpdate=settingsTimestamp(remote.updatedAt);lastSavedFinanceNotes=[...notes];save();
}

async function syncInvestmentSettings() {
  if (!firebaseClient || !firebaseUser) return;
  latestLocalInvestmentSettingsUpdate = Date.now();
  try {
    if(financialReady)return queueRecord('budget','investmentSettings',{investmentAccounts:data.settings.investmentAccounts.map(account=>({...account})),updatedAt:latestLocalInvestmentSettingsUpdate});
    await firebaseClient.setDoc(
      firebaseClient.doc(firebaseClient.db, ...firebasePath('budget'), 'investmentSettings'),
      {
        investmentAccounts: data.settings.investmentAccounts.map(account => ({ ...account })),
        updatedAt: latestLocalInvestmentSettingsUpdate,
      },
    );
  } catch (error) {
    console.error(error);
    firebaseStatusMessage('Could not sync Investment Settings. Your local changes are still saved here.');
  }
}
async function loadInvestmentSettings(){
  if(!financialOwner())return;
  const localAccounts=normalizeSettings({investmentAccounts:data.settings.investmentAccounts}).investmentAccounts;
  const remote=await loadOrCreateBudgetRecord('investmentSettings',legacy=>{
    const raw=legacy?.investmentAccounts,legacyAccounts=Array.isArray(raw)&&raw.length?normalizeSettings({investmentAccounts:raw}).investmentAccounts:[];
    return {investmentAccounts:investmentSettingsScore(localAccounts)>=investmentSettingsScore(legacyAccounts)?localAccounts:legacyAccounts,updatedAt:Date.now()};
  });
  if(!Array.isArray(remote.investmentAccounts)||EstuaryFinance.invalidMoneyFields(remote).length)throw Error('Invalid remote investment settings; local data retained');
  data.settings.investmentAccounts=normalizeSettings({investmentAccounts:remote.investmentAccounts}).investmentAccounts;
  latestLocalInvestmentSettingsUpdate=settingsTimestamp(remote.updatedAt);save();
}

const syncGeneralSettingsOnly = syncSettings;
syncSettings = async () => syncGeneralSettingsOnly();
// Durable mutation queue. Ledger writes derive deltas from the server's previous
// record, not from a stale local month; each record and all affected months
// are committed in one transaction. Replaying a completed operation is harmless.
const financialQueueKey = 'estuary-financial-queue-v1';
let financialQueue = EstuaryStore.current?.queue || [];
let financialAuditLog=EstuaryStore.current?.audit||[];
const remoteBaselines=new Map(EstuaryStore.current?.baselines||[]),baselineCollections=new Set(EstuaryStore.current?.confirmed||[]);
let conflictMessage='',initialImportError='';
const auditOperation=(op,status)=>{financialAuditLog.push({operation:op.operationId||'',collection:op.collection||'months',record:op.id,kind:op.kind,status,date:new Date().toISOString()});if(financialAuditLog.length>3000)financialAuditLog=financialAuditLog.slice(-3000);};

let financialDraining = false, financialFailed = false, financialReady = false, restoringFinance = false;
const confirmedFinanceRefs=new Set(), failedFinanceRefs=new Set();
const financialOwner = () => firebaseClient && firebaseUser?.uid === ownerUid;
function financialQueueSave(){return persistFinanceNow();}
function financialStatus(){
  const el=document.getElementById('financialSyncStatus');
  if(!el)return;
  const retry=document.getElementById('retryFinancialSync');
  if(retry)retry.classList.toggle('hidden',!financialFailed||!financialQueue.length);
  el.textContent=localSaveFailed?'Local save failed · export a backup':financialFailed?(conflictMessage||'Sync needs attention')+' · '+financialQueue.length+' pending':financialQueue.length?(navigator.onLine?'Syncing':'Offline · saved locally')+' · '+financialQueue.length+' pending':failedFinanceRefs.size?'Cloud sync needs attention · '+failedFinanceRefs.size+' collections':financialReady&&confirmedFinanceRefs.size===10&&!data.todos.some(r=>r.pendingSync)?'All financial changes synced':'Connecting · '+confirmedFinanceRefs.size+'/10 sources';
}
function enqueueFinancial(op){
  if(!financialOwner())return Promise.resolve(false);
  const record={...JSON.parse(JSON.stringify(op)),uid:firebaseUser.uid,operationId:crypto.randomUUID()};
  const collection=record.collection||'months',path=collection+'/'+record.id;
  if(record.kind!=='cashOffset'&&baselineCollections.has(collection)){
    let expected=remoteBaselines.get(path)||null;
    for(const queued of financialQueue.filter(o=>(o.collection||'months')===collection&&o.id===record.id))expected=predictedRecord(expected,queued);
    record.expected=expected;
  }
  financialQueue.push(record);auditOperation(record,'queued');
  financialQueueSave();financialStatus();
  return drainFinancialQueue();
}
const ledgerContribution=EstuaryLedger.ledgerContribution,ledgerDeltas=EstuaryLedger.ledgerDeltas;
const canonical=v=>v===undefined?'undefined':JSON.stringify(v,(_,value)=>value&&typeof value==='object'&&!Array.isArray(value)?Object.fromEntries(Object.keys(value).sort().map(k=>[k,value[k]])):value);
const equalRecord=(a,b)=>canonical(a)===canonical(b);
function mergeFields(a,b){if(!b||typeof b!=='object'||Array.isArray(b))return b;const out={...(a&&typeof a==='object'&&!Array.isArray(a)?a:{})};for(const [k,v] of Object.entries(b))out[k]=mergeFields(out[k],v);return out;}
function sameFields(a,b,patch){if(!patch||typeof patch!=='object'||Array.isArray(patch))return equalRecord(a,b);return Object.keys(patch).filter(k=>k!=='updatedAt').every(k=>sameFields(a?.[k],b?.[k],patch[k]));}
function settingsMatch(a,b,patch){return Object.keys(patch?.settings||{}).every(k=>equalRecord(a?.settings?.[k],b?.settings?.[k]));}
function applySettingsPatch(old,patch){return {...(old||{}),settings:{...(old?.settings||{}),...patch.settings},updatedAt:patch.updatedAt};}
function predictedRecord(old,op){if(op.kind==='settingsPatch')return applySettingsPatch(old,op.value);if(op.kind==='delete'||(op.kind==='ledger'&&!op.value))return null;if(op.kind==='monthPatch'||(op.kind==='set'&&op.merge))return mergeFields(old,op.value);if(op.kind==='cashOffset')return old;return op.value;}
function assertExpected(op,actual,normalize){
 if(!Object.hasOwn(op,'expected')){if(actual===null)return;const error=Error('An edit has no verified remote baseline; pending changes retained for review.');error.name='FinanceConflict';throw error;}
 const expected=op.expected;
 const eq=(a,b)=>normalize?equalRecord(a?normalize(a,op.id):null,b?normalize(b,op.id):null):equalRecord(a,b);
 const merged=op.kind==='monthPatch'||(op.kind==='set'&&op.merge);
 if(op.kind==='settingsPatch'?settingsMatch(actual,expected,op.value):merged?sameFields(actual,expected,op.value):eq(actual,expected))return;
 const error=Error('Remote record changed after your edit. Pending changes retained; export a backup and review on the other device.');error.name='FinanceConflict';throw error;
}
async function commitFinancial(op){
  const fb=firebaseClient,uid=op.uid,ref=(collection,id)=>fb.doc(fb.db,'users',uid,collection,id);
  if(op.kind==='settingsPatch')return fb.runTransaction(fb.db,async tx=>{
    if(op.collection!=='budget'||op.id!=='settings'||!op.value?.settings)throw Error('Invalid settings operation');
    const target=ref(op.collection,op.id),snap=await tx.get(target),actual=snap.exists()?snap.data():null;
    if(actual&&settingsMatch(actual,op.value,op.value))return actual;
    assertExpected(op,actual);const desired=applySettingsPatch(actual,op.value);tx.set(target,desired);return desired;
  });
  if(op.kind==='set'||op.kind==='delete')return fb.runTransaction(fb.db,async tx=>{
    const target=ref(op.collection,op.id),snap=await tx.get(target),actual=snap.exists()?snap.data():null;
    const desired=op.kind==='delete'?null:op.value;
    if(op.kind==='set'&&op.merge?actual&&sameFields(actual,desired,desired):equalRecord(actual,desired))return actual;
    assertExpected(op,actual);
    if(op.kind==='delete'){tx.delete(target);return null;}
    tx.set(target,op.value,{merge:!!op.merge});return op.merge?mergeFields(actual,op.value):op.value;
  });
  if(op.kind==='cashOffset')return fb.runTransaction(fb.db,async tx=>{
    const target=ref('months',op.id),snap=await tx.get(target),raw=snap.exists()?snap.data():freshMonth(op.id);
    const ids=Array.isArray(raw.estuaryOffsetOperations)?raw.estuaryOffsetOperations:[];
    if(ids.includes(op.operationId))return raw;
    const value={cashOffset:round(num(raw.cashOffset)+op.amount),estuaryOffsetOperations:[...ids,op.operationId],updatedAt:new Date().toISOString()};const locked=EstuaryLedger.lockedSavingsChange(raw,{cashOffset:EstuaryFinance.cents(op.amount)});if(locked!==null){value.savedLocked=locked;value.savedLockedAt=new Date().toISOString();}
    tx.set(target,value,{merge:true});return mergeFields(raw,value);
  });
  if(op.kind==='monthPatch')return fb.runTransaction(fb.db,async tx=>{
    const target=ref('months',op.id),snap=await tx.get(target);
    const raw=snap.exists()?snap.data():null;
    if(raw&&sameFields(raw,op.value,op.value))return raw;
    assertExpected(op,raw);
    const value={...op.value,updatedAt:new Date().toISOString()};
    if(raw&&!Object.hasOwn(value,'savedLocked')){const fields={};for(const k of ['spending','groceries','water','electricity','gas','cashOffset'])if(Object.hasOwn(value,k))fields[k]=EstuaryFinance.cents(value[k])-EstuaryFinance.cents(raw[k]);if(Object.keys(fields).length){const lock=EstuaryLedger.lockedSavingsChange(raw,fields);if(lock!==null){value.savedLocked=lock;value.savedLockedAt=new Date().toISOString();}}}
    tx.set(target,value,{merge:true});return mergeFields(raw||freshMonth(op.id),value);
  });
  if(op.kind!=='ledger')throw Error('Unknown pending operation');
  return fb.runTransaction(fb.db,async tx=>{
    const target=ref(op.collection,op.id),existing=await tx.get(target);
    const normalize=op.collection==='expenses'?normalizeExpenseRecord:normalizeExtraIncomeRecord;
    const previous=existing.exists()?normalize(existing.data(),op.id):null;
    if(existing.exists()&&!previous)throw Error('Invalid remote transaction');
    const next=op.value?normalize(op.value,op.id):null;
    if(op.value&&!next)throw Error('Invalid local transaction');
    if(equalRecord(previous,next))return existing.exists()?existing.data():null;
    assertExpected(op,existing.exists()?existing.data():null,normalize);
    const deltas=ledgerDeltas(previous,next,op.collection);
    const months=[];
    for(const [id,fields] of deltas){
      const monthRef=ref('months',id),snap=await tx.get(monthRef);
      months.push({monthRef,remote:cleanMonth(snap.exists()?snap.data():freshMonth(id)),fields});
    }
    for(const {monthRef,remote,fields} of months){
      const locked=EstuaryLedger.lockedSavingsChange(remote,fields);
      for(const [field,cents] of Object.entries(fields))remote[field]=round(remote[field]+cents/100);
      if(locked!==null){remote.savedLocked=locked;remote.savedLockedAt=new Date().toISOString();}
      // When historical cost basis is unavailable, retain the lock and flag discrepancy in audit.
      if(!previous&&next&&op.notes&&remote.id===next.month){
        // Merge only the new note line, never overwrite other devices' notes.
        const line=op.notes;
        if(!remote.notes.includes(line))remote.notes=[remote.notes,line].filter(Boolean).join('\n').slice(0,500);
      }
      tx.set(monthRef,{...remote,updatedAt:new Date().toISOString()},{merge:true});
    }
    if(next)tx.set(target,next);else if(existing.exists())tx.delete(target);
    return next;
  });
}
async function drainFinancialQueue(){
  if(financialDraining||!financialReady||!financialOwner()||!navigator.onLine||restoringFinance)return false;
  financialDraining=true;financialFailed=false;conflictMessage='';financialStatus();
  let changed=false;
  try{
    while(financialQueue.length&&financialOwner()&&navigator.onLine){
      const op=financialQueue[0];
      if(op.uid!==firebaseUser.uid)throw Error('Pending changes belong to a different account');
      if(!await financialQueueSave())throw Error('Pending operation is not durably stored');
      const result=await commitFinancial(op);const key=(op.collection||'months')+'/'+op.id;
      if(result===null)remoteBaselines.delete(key);else if(result)remoteBaselines.set(key,result);
      financialQueue.shift();auditOperation(op,'synced');
      if(!await financialQueueSave()){financialQueue.unshift(op);throw Error('Cloud acknowledgement could not be durably stored');}changed=true;
    }
  }catch(error){financialFailed=true;conflictMessage=error.name==='FinanceConflict'?'Conflict: remote edit needs review':'';console.error('Pending financial operation failed',error);firebaseStatusMessage('Financial changes pending. Retry when online.');}
  finally{financialDraining=false;financialStatus();if(changed&&!financialQueue.length&&financialOwner()){subscribeFirebase();syncPendingTodos();}}
  return !financialQueue.length;
}
window.addEventListener('online',drainFinancialQueue);
window.addEventListener('visibilitychange',()=>{if(!document.hidden)drainFinancialQueue();});
function queueLedger(collection,entry,id,notes){
  return enqueueFinancial({kind:'ledger',collection,id:id||entry.id,value:entry||null,notes:notes||''});
}
function queueRecord(collection,id,value,merge=false){return enqueueFinancial({kind:value?'set':'delete',collection,id,value,merge});}
function snapshotBlocked(){return restoringFinance||financialDraining||financialQueue.length>0;}
async function syncMonth(month,fields){
  if(!financialOwner())return;
  // Explicit fields for edits; full snapshots only when seeding a new database.
  if(!Array.isArray(fields))fields=Object.keys(cleanMonth(month));
  const clean=cleanMonth(month),patch=Object.fromEntries(fields.filter(f=>Object.hasOwn(clean,f)).map(f=>[f,clean[f]]));
  return enqueueFinancial({kind:'monthPatch',id:month.id,value:patch});
}
async function addCloudCashOffset(monthId,amount){return enqueueFinancial({kind:'cashOffset',id:monthId,amount:round(amount)});}
async function syncExtraIncomeRecord(entry) {
  if (!firebaseClient || !firebaseUser) return;
  await firebaseClient.setDoc(
    firebaseClient.doc(firebaseClient.db, ...firebasePath('extraIncome'), entry.id),
    entry,
  );
}
async function addCloudExtraIncome(entry){return queueLedger('extraIncome',entry);}
async function updateCloudExtraIncome(previous,entry){return queueLedger('extraIncome',entry);}
async function deleteCloudExtraIncome(entry){return queueLedger('extraIncome',null,entry.id);}
const todoSyncInFlight = new Set();
const todoSyncFailures = new Set();
let firebaseTodosConfirmed = false,
  firebaseTodosListenerFailed = false;
function updateTodoSyncStatus() {
  const status = document.getElementById('todoSyncStatus');
  if (!status) return;
  const pending = data.todos.some(entry => entry.pendingSync);
  let state = 'pending', message = 'Connecting to Firebase…';
  if (!firebaseUser || firebaseUser.uid !== ownerUid) {
    state = 'local';
    message = 'Saved on this device. Sign in to sync with Firebase.';
  } else if (todoSyncFailures.size || firebaseTodosListenerFailed) {
    state = 'error';
    message = 'Could not sync with Firebase. Your notes are still saved on this device.';
  } else if (!navigator.onLine) {
    message = 'Offline. Your notes are saved on this device and will sync when you reconnect.';
  } else if (pending) {
    message = 'Saved on this device. Syncing with Firebase…';
  } else if (firebaseTodosConfirmed) {
    state = 'saved';
    message = 'Saved to Firebase. Changes sync across your devices.';
  }
  status.dataset.state = state;
  status.textContent = message;
}
async function syncTodoRecord(entry) {
  if (!entry || !isEstuaryTodoId(entry.id) || !financialOwner() || restoringFinance || financialQueue.length || todoSyncInFlight.has(entry.id)) return;
  const { pendingSync, ...record } = entry;
  todoSyncInFlight.add(entry.id);
  todoSyncFailures.delete(entry.id);
  updateTodoSyncStatus();
  try {
    if(!await persistFinanceNow())throw Error('To-do not durably saved');
    const fb=firebaseClient,uid=firebaseUser.uid,ref=fb.doc(fb.db,'users',uid,'todos',entry.id),k='todos/'+entry.id,expected=remoteBaselines.get(k)||null;
    const clean=r=>{if(!r)return null;const {pendingSync,...rest}=r;return rest;};
    await fb.runTransaction(fb.db,async tx=>{
      const snap=await tx.get(ref),actual=snap.exists()?snap.data():null;
      if(equalRecord(clean(actual),record))return;
      if(!equalRecord(clean(actual),clean(expected)))throw Error('To-do conflict: remote note changed; local edit retained.');
      tx.set(ref,record);
    });
    if(firebaseUser?.uid!==uid)return;
    remoteBaselines.set(k,record);
    const current = data.todos.find(item => item.id === entry.id);
    if (current && current.updatedAt === entry.updatedAt && current.text === entry.text &&
        current.completed === entry.completed && current.deleted === entry.deleted) {
      current.pendingSync = false;
      save();
    }
  } catch (error) {
    console.error(error);
    todoSyncFailures.add(entry.id);
    firebaseStatusMessage('Could not sync this to-do yet. It remains saved on this device.');
  } finally {
    todoSyncInFlight.delete(entry.id);
    updateTodoSyncStatus();
    const current = data.todos.find(item => item.id === entry.id);
    if (current?.pendingSync && (current.updatedAt !== entry.updatedAt ||
        current.text !== entry.text || current.completed !== entry.completed ||
        current.deleted !== entry.deleted)) syncTodoRecord(current);
  }
}
const syncPendingTodos = () => data.todos.filter(entry => entry.pendingSync).forEach(syncTodoRecord);
window.addEventListener('online', () => {
  syncPendingTodos();
  updateTodoSyncStatus();
});
window.addEventListener('offline', updateTodoSyncStatus);

async function syncInvestmentRecord(entry){return queueRecord('investments',entry.id,entry);}
async function deleteCloudInvestment(id){return queueRecord('investments',id,null);}
async function syncInvestmentBalanceRecord(entry){return queueRecord('investmentBalances',entry.id,entry);}
async function migrateLegacyInvestmentBalanceRecord(entry) {
  if (!firebaseClient || !firebaseUser) return;
  const reference = firebaseClient.doc(firebaseClient.db, ...firebasePath('investmentBalances'), entry.id);
  try {
    await firebaseClient.runTransaction(firebaseClient.db, async transaction => {
      const snapshot = await transaction.get(reference);
      if (!snapshot.exists()) transaction.set(reference, entry);
    });
  } catch (error) {
    console.warn('Could not migrate a legacy investment balance.', error);
  }
}
async function syncAccountRecord(entry){return queueRecord('accounts',entry.id,entry);}
async function deleteCloudAccount(id){return queueRecord('accounts',id,null);}
class InitialImportBlocked extends Error {constructor(message){super(message);this.name='InitialImportBlocked';}}
async function migrateLocalData() {
  const fb=firebaseClient,uid=firebaseUser.uid;
  const ref=(collection,id)=>fb.doc(fb.db,'users',uid,collection,id);
  const read=async collection=>{
    const snapshot=await fb.getDocs(fb.collection(fb.db,'users',uid,collection));
    if(snapshot.metadata.fromCache||snapshot.metadata.hasPendingWrites)throw new InitialImportBlocked('Cloud contents not confirmed; initial import refused.');
    return snapshot;
  };
  let existing;try{existing=await read('months');}catch(error){throw new InitialImportBlocked(error.message);}
  if(!existing.empty)return false;
  try{
    for(const name of ['expenses','extraIncome','investments','investmentBalances','accounts','todos']){
      const snap=await read(name);
      const relevant=snap.docs.filter(d=>name==='todos'?isEstuaryTodoId(d.id):name==='budget'?['settings','financeNotes','investmentSettings'].includes(d.id):true);
      if(relevant.length)throw new InitialImportBlocked('Cloud contains existing '+name+' without month records. Initial import refused; export your local recovery data before reconciling.');
    }
    for(const id of ['settings','financeNotes','investmentSettings']){const snap=await fb.getDoc(ref('budget',id));if(snap.metadata.fromCache||snap.metadata.hasPendingWrites||snap.exists())throw new InitialImportBlocked('Cloud budget settings already exist or cannot be confirmed. Initial import refused; local recovery data retained.');}
    const {investmentAccounts,financeNotes,financeNotes2,financeNotes3,financeNotes4,...general}=data.settings,timestamp=Date.now(),rows=[];
    for(const [collection,records] of [['months',data.months.map(cleanMonth)],['expenses',data.entries],['extraIncome',data.extraIncome],['investments',data.investments],['investmentBalances',data.investmentBalances],['accounts',data.accounts],['todos',data.todos.filter(t=>isEstuaryTodoId(t.id)).map(({pendingSync,...t})=>t)]]){
      for(const value of records)rows.push({collection,id:value.id,value});
    }
    rows.push({collection:'budget',id:'settings',value:{settings:general,updatedAt:timestamp}},{collection:'budget',id:'financeNotes',value:{notes:financeNotesValues(data.settings),updatedAt:timestamp}},{collection:'budget',id:'investmentSettings',value:{investmentAccounts,updatedAt:timestamp}});
    EstuarySeed.validate(rows);
    if(!financialOwner()||firebaseUser.uid!==uid)throw Error('Account changed');
    if(!await persistFinanceNow())throw Error('Could not preserve local data before import');
    await EstuarySeed.seed(rows,{transaction:fn=>fb.runTransaction(fb.db,tx=>fn({
      exists:async(c,id)=>(await tx.get(ref(c,id))).exists(),
      create:(c,id,value)=>tx.set(ref(c,id),value)
    }))});
    if(firebaseUser?.uid!==uid)throw Error('Account changed after initial import');
    return true;
  }catch(error){throw new InitialImportBlocked(error.message);}
}

function stopFirebaseListeners() {
  firebaseUnsubscribers.forEach(stop => stop());
  firebaseUnsubscribers = [];
}
function fourMonthSavedCutoff() {
  const now = new Date(),
    cutoff = new Date(now.getFullYear(), now.getMonth() - 4, 1);
  return `${cutoff.getFullYear()}-${String(cutoff.getMonth() + 1).padStart(2, '0')}`;
}
function maybeLockSavedMonths() {
  if (!firebaseUser || !firebaseSettingsReady || !firebaseMonthsConfirmed || snapshotBlocked()) return false;
  const cutoff = fourMonthSavedCutoff(),
    lockedAt = new Date().toISOString(),
    changed = [],costChanges=[];
  data.months.forEach(month => {
    if(month.id<currentMonthKey()&&monthHasData(month)&&month.savedLocked==null&&!month.costBasis){month.costBasis=monthCostBasis();costChanges.push(month);}
    if (
      month.id <= cutoff &&
      (month.savedLocked === undefined || month.savedLocked === null || month.savedLocked === '')
    ) {
      if (!monthHasData(month)) return;
      if (!month.costBasis) month.costBasis = monthCostBasis();
      month.savedLocked = calculatedMonthValues(month).saved;
      month.savedLockedAt = lockedAt;
      changed.push(month);
    }
  });
  if (!changed.length&&!costChanges.length) return false;
  save();
  const lockedIds=new Set(changed.map(m=>m.id));
  costChanges.filter(m=>!lockedIds.has(m.id)).forEach(m=>syncMonth(m,['costBasis']));
  changed.forEach(month=>syncMonth(month,['savedLocked','savedLockedAt','costBasis']));
  return true;
}
function reconcileCurrentMonthGroceriesFromHistory() {
  if (!firebaseUser || !firebaseMonthsConfirmed || !firebaseEntriesConfirmed || snapshotBlocked()) return false;
  const monthId = currentMonthKey(),
    month = data.months.find(item => item.id === monthId),
    entries = data.entries.filter(entry => entry.month === monthId && entry.type === 'Groceries');
  // Never replace manually entered totals from a partial transaction history.
  if (!month || !entries.length || month.ledgerComplete !== true) return false;
  const historyTotal = round(entries.reduce((sum, entry) => sum + num(entry.final), 0));
  if (Math.abs(num(month.groceries) - historyTotal) < 0.005) return false;
  month.groceries = historyTotal;
  syncMonth(month,['groceries']);
  return true;
}
function subscribeFirebase() {
  stopFirebaseListeners();
  confirmedFinanceRefs.clear();failedFinanceRefs.clear();
  const collectionIndexes=new Map();
  function normalizedCollection(snapshot,name,normalize,sort){
    const existing=collectionIndexes.get(name);
    const map=existing||new Map();
    const changes=existing&&typeof snapshot.docChanges==='function'?snapshot.docChanges():snapshot.docs.map(doc=>({type:'added',doc}));
    if(!changes.length&&existing)return null;
    // A malformed remote record is not a deletion. Keep prior state and visibly fail sync.
    const next=new Map(map);
    for(const change of changes){
      if(change.type==='removed'){next.delete(change.doc.id);continue;}
      const raw=change.doc.data();if(EstuaryFinance.invalidMoneyFields(raw).length)throw Error('Invalid monetary data in '+name+' record '+change.doc.id);const record=normalize(raw,change.doc.id);
      if(!record)throw Error('Invalid '+name+' record: '+change.doc.id);
      next.set(change.doc.id,record);
    }
    collectionIndexes.set(name,next);
    return [...next.values()].sort(sort);
  }
  let frame=0;const scheduleFinanceRender=()=>{if(!frame)frame=requestAnimationFrame(()=>{frame=0;render();});};
  const listen=(ref,options,callback,onError)=>{
    if(typeof options==='function'){onError=callback;callback=options;options={};}
    return firebaseClient.onSnapshot(ref,{...options,includeMetadataChanges:true},snapshot=>{
      const collection=ref.path.split('/').at(Array.isArray(snapshot.docs)?-1:-2),id=ref.path.split('/').at(-1);
      // Baselines must describe the version actually displayed locally, not a newer remote
      // snapshot ignored while the outbox is pending. Otherwise a second edit can overwrite it.
      if(snapshot.metadata.fromCache||snapshot.metadata.hasPendingWrites||snapshotBlocked()){
        confirmedFinanceRefs.delete(ref.path);if(Array.isArray(snapshot.docs))collectionIndexes.delete(collection);financialStatus();return;
      }
      const previous=new Map([...remoteBaselines].filter(([k])=>Array.isArray(snapshot.docs)?k.startsWith(collection+'/'):k===collection+'/'+id)),wasConfirmed=baselineCollections.has(collection);
      try{
        if(Array.isArray(snapshot.docs)){
          for(const k of previous.keys())remoteBaselines.delete(k);
          for(const d of snapshot.docs){
            if(collection==='todos'&&!isEstuaryTodoId(d.id))continue;
            if(collection==='todos'&&data.todos.some(t=>t.id===d.id&&t.pendingSync)){if(previous.has(collection+'/'+d.id))remoteBaselines.set(collection+'/'+d.id,previous.get(collection+'/'+d.id));continue;}
            remoteBaselines.set(collection+'/'+d.id,d.data());
          }
          if(collection==='todos')for(const t of data.todos.filter(t=>t.pendingSync)){const k=collection+'/'+t.id;if(previous.has(k))remoteBaselines.set(k,previous.get(k));}
        }else {if(snapshot.exists())remoteBaselines.set(collection+'/'+id,snapshot.data());else remoteBaselines.delete(collection+'/'+id);}
        baselineCollections.add(collection);confirmedFinanceRefs.add(ref.path);failedFinanceRefs.delete(ref.path);
        callback(snapshot);
      }catch(error){
        for(const k of remoteBaselines.keys())if(Array.isArray(snapshot.docs)?k.startsWith(collection+'/'):k===collection+'/'+id)remoteBaselines.delete(k);
        for(const [k,v] of previous)remoteBaselines.set(k,v);
        if(!wasConfirmed)baselineCollections.delete(collection);
        collectionIndexes.delete(collection);confirmedFinanceRefs.delete(ref.path);failedFinanceRefs.add(ref.path);console.error('Snapshot not applied; previous data retained',error);
      }
      financialStatus();
    },error=>{confirmedFinanceRefs.delete(ref.path);failedFinanceRefs.add(ref.path);financialStatus();if(onError)onError(error);else console.error('Financial listener failed',error);});
  };
  firebaseTodosConfirmed = false;
  firebaseTodosListenerFailed = false;
  updateTodoSyncStatus();
  firebaseSettingsReady = false;
  firebaseMonthsReady = false;
  firebaseMonthsConfirmed = false;
  firebaseEntriesConfirmed = false;
  const settingsRef = firebaseClient.doc(firebaseClient.db, ...firebasePath('budget'), 'settings');
  const financeNotesRef = firebaseClient.doc(firebaseClient.db, ...firebasePath('budget'), 'financeNotes');
  const investmentSettingsRef = firebaseClient.doc(
    firebaseClient.db,
    ...firebasePath('budget'),
    'investmentSettings',
  );
  const monthsRef = firebaseClient.collection(firebaseClient.db, ...firebasePath('months'));
  const entriesRef = firebaseClient.collection(firebaseClient.db, ...firebasePath('expenses'));
  const extraIncomeRef = firebaseClient.collection(firebaseClient.db, ...firebasePath('extraIncome'));
  const todosRef = firebaseClient.collection(firebaseClient.db, ...firebasePath('todos'));
  const investmentsRef = firebaseClient.collection(firebaseClient.db, ...firebasePath('investments'));
  const investmentBalancesRef = firebaseClient.collection(
    firebaseClient.db,
    ...firebasePath('investmentBalances'),
  );
  const accountsRef = firebaseClient.collection(firebaseClient.db, ...firebasePath('accounts'));
  firebaseUnsubscribers.push(
    listen(settingsRef, {includeMetadataChanges:true}, snapshot => {
      if(snapshotBlocked())return;
      if(!snapshot.exists()||!snapshot.data().settings||EstuaryFinance.invalidMoneyFields(snapshot.data()).length)throw Error('Invalid or missing general settings');
      {
        const remote = snapshot.data(),remoteUpdatedAt=settingsTimestamp(remote.updatedAt);
        {
          latestLocalSettingsUpdate = remoteUpdatedAt;
          const {
            investmentAccounts: ignoredLegacyInvestmentAccounts,
            financeNotes: ignoredLegacyFinanceNotes,
            financeNotes2: ignoredLegacyFinanceNotes2,
            financeNotes3: ignoredLegacyFinanceNotes3,
            financeNotes4: ignoredLegacyFinanceNotes4,
            ...remoteGeneralSettings
          } = remote.settings;
          if (!Object.hasOwn(remoteGeneralSettings, 'mortgagePayment'))
            remoteGeneralSettings.mortgagePayment = round(
              num(remoteGeneralSettings.kevinMortgage ?? data.settings.kevinMortgage) +
                num(remoteGeneralSettings.meganR1 ?? data.settings.meganR1),
            );
          data.settings = normalizeSettings({
            ...data.settings,
            ...remoteGeneralSettings,
            investmentAccounts: data.settings.investmentAccounts,
          });
          const {investmentAccounts,financeNotes,financeNotes2,financeNotes3,financeNotes4,...general}=data.settings;
          generalSettingsBaseline=JSON.parse(JSON.stringify(general));
        }
      }
      firebaseSettingsReady = !snapshot.metadata.fromCache;
      maybeLockSavedMonths();
      save();
      scheduleFinanceRender();
    }),
  );
  firebaseUnsubscribers.push(
    listen(financeNotesRef, snapshot => {
      if(snapshotBlocked())return;
      if (!snapshot.exists() || !Array.isArray(snapshot.data().notes)) throw Error('Invalid or missing finance notes');
      const remote = snapshot.data(),
        remoteUpdatedAt = settingsTimestamp(remote.updatedAt);

      const notes = remote.notes.slice(0, 4).map(value => safeText(value, 5000));
      while (notes.length < 4) notes.push('');
      latestLocalFinanceNotesUpdate = remoteUpdatedAt;
      setFinanceNotesValues(notes);
      lastSavedFinanceNotes = [...notes];
      save();
      scheduleFinanceRender();
    }),
  );
  firebaseUnsubscribers.push(
    listen(investmentSettingsRef, snapshot => {
      if(snapshotBlocked())return;
      if (!snapshot.exists() || !Array.isArray(snapshot.data().investmentAccounts)||EstuaryFinance.invalidMoneyFields(snapshot.data()).length) throw Error('Invalid or missing investment settings');
      const remote = snapshot.data(),
        remoteUpdatedAt = settingsTimestamp(remote.updatedAt);
      latestLocalInvestmentSettingsUpdate = remoteUpdatedAt;
      data.settings.investmentAccounts = normalizeSettings({
        investmentAccounts: remote.investmentAccounts,
      }).investmentAccounts;
      save();
      scheduleFinanceRender();
    }),
  );
  firebaseUnsubscribers.push(
    listen(monthsRef, {includeMetadataChanges:true}, snapshot => {
      if(snapshotBlocked())return;
      // A snapshot that is both empty and only from the local cache means Firestore hasn't heard
      // back from the server yet for this collection, not that it's actually empty; applying it
      // would wipe out real data with nothing (see accounts/entries/etc. below for the same guard).
      if (!(snapshot.empty && snapshot.metadata.fromCache)) {
        const merged = new Map(snapshot.metadata.fromCache ? data.months.map(month => [month.id,month]) : []);
        snapshot.docs.forEach(record => {
          const remote = normalizeMonthRecord(record.data(), record.id);
          if (!remote) return;
          merged.set(remote.id, { ...(merged.get(remote.id) || freshMonth(remote.id)), ...remote });
        });
        data.months = [...merged.values()].sort((a, b) => a.id.localeCompare(b.id));
        ensureYear(currentYear);
        ensureYear(currentYear + 1);
      }
      firebaseMonthsReady = true;
      if (!snapshot.metadata.fromCache) firebaseMonthsConfirmed = true;
      maybeLockSavedMonths();
      reconcileCurrentMonthGroceriesFromHistory();
      save();
      scheduleFinanceRender();
    }),
  );
  firebaseUnsubscribers.push(
    listen(entriesRef, {includeMetadataChanges:true}, snapshot => {
      if(snapshotBlocked())return;
      // Skip an empty snapshot that only reflects "nothing cached yet" rather than a confirmed
      // empty collection, so a slow or briefly offline connection can't wipe real expenses.
      if (snapshot.empty && snapshot.metadata.fromCache) return;
      const next=normalizedCollection(snapshot,'expenses',normalizeExpenseRecord,(a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)));
      if(next)data.entries=next;
      if (!snapshot.metadata.fromCache) firebaseEntriesConfirmed = true;
      reconcileCurrentMonthGroceriesFromHistory();
      save();
      scheduleFinanceRender();
    }),
  );
  firebaseUnsubscribers.push(
    listen(extraIncomeRef, snapshot => {
      if(snapshotBlocked())return;
      if (snapshot.empty && snapshot.metadata.fromCache) return;
      const next=normalizedCollection(snapshot,'extraIncome',normalizeExtraIncomeRecord,(a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)));
      if(!next)return;data.extraIncome=next;
      save();
      scheduleFinanceRender();
    }),
  );
  firebaseUnsubscribers.push(
    listen(todosRef, { includeMetadataChanges: true }, snapshot => {
      firebaseTodosConfirmed = !snapshot.metadata.fromCache;
      firebaseTodosListenerFailed = false;
      updateTodoSyncStatus();
      if (snapshot.empty && snapshot.metadata.fromCache) return;
      const merged = new Map(snapshot.docs.filter(record => isEstuaryTodoId(record.id)).map(record => {
        const entry = normalizeTodoRecord({ ...record.data(), id: record.id, pendingSync: false }, record.id);
        return [entry?.id, entry];
      }).filter(([, entry]) => entry));
      // Keep unsynced edits (including deletions) until Firebase has accepted them.
      data.todos.filter(entry => entry.pendingSync).forEach(entry => merged.set(entry.id, entry));
      data.todos = [...merged.values()];
      save();
      renderHistory();
      if (!snapshot.metadata.fromCache) syncPendingTodos();
    }, error => {
      console.error(error);
      firebaseTodosListenerFailed = true;
      updateTodoSyncStatus();
      firebaseStatusMessage('Could not sync To-do. Your notes are still saved on this device.');
    }),
  );
  firebaseUnsubscribers.push(
    listen(investmentsRef, snapshot => {
      if(snapshotBlocked())return;
      if (snapshot.empty && snapshot.metadata.fromCache) return;
      const migrated = [];
      data.investments = snapshot.docs
        .map(record => {
          const raw = record.data();
          if (raw?.currentTotal !== undefined && raw?.currentTotal !== null && raw?.currentTotal !== '') {
            const balance = normalizeInvestmentBalanceRecord({
              id: `${raw.accountId}-${raw.date}`,
              accountId: raw.accountId,
              date: raw.date,
              total: raw.currentTotal,
              createdAt: raw.createdAt,
              updatedAt: raw.updatedAt,
            });
            if (balance) migrated.push(balance);
          }
          return normalizeInvestmentRecord(raw, record.id);
        })
        .filter(Boolean)
        .sort(
          (a, b) =>
            String(b.date).localeCompare(String(a.date)) ||
            String(b.createdAt).localeCompare(String(a.createdAt)),
        );
      migrated.forEach(migrateLegacyInvestmentBalanceRecord);
      save();
      scheduleFinanceRender();
    }),
  );
  firebaseUnsubscribers.push(
    listen(investmentBalancesRef, snapshot => {
      if(snapshotBlocked())return;
      const next=normalizedCollection(snapshot,'investmentBalances',normalizeInvestmentBalanceRecord,(a,b)=>String(a.date).localeCompare(String(b.date)));
      if(!next)return;data.investmentBalances=next;
      save();
      scheduleFinanceRender();
    }),
  );
  firebaseUnsubscribers.push(
    listen(accountsRef, snapshot => {
      if(snapshotBlocked())return;
      // Same guard as above: an empty snapshot that's only from the local cache means Firestore
      // hasn't confirmed this collection's contents with the server yet, not that it's empty.
      // Without this, a slow connection or brief reconnect right after adding an account could
      // wipe it from both memory and localStorage before its write was ever seen.
      if (snapshot.empty && snapshot.metadata.fromCache) return;
      const next=normalizedCollection(snapshot,'accounts',normalizeAccountRecord,(a,b)=>String(a.name).localeCompare(String(b.name)));
      if(!next)return;data.accounts=next;
      save();
      scheduleFinanceRender();
    }),
  );
}
const refreshSavedLocks = () => {
  if (maybeLockSavedMonths()) render();
};
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) refreshSavedLocks();
});
window.setInterval(refreshSavedLocks, 60 * 60 * 1000);
async function clearPrivateLocalData() {
  if(financialQueue.length||data.todos.some(r=>r.pendingSync)||todoSyncInFlight.size)return false;
  await EstuaryStore.clear();financialAuditLog=[];remoteBaselines.clear();baselineCollections.clear();storedData=null;
  data = normalizeAppData(starter);
  ensureYear(currentYear);
  ensureYear(currentYear + 1);
  data.months.sort((a, b) => a.id.localeCompare(b.id));
  active = data.months.find(month => month.id === currentMonthKey())?.id || data.months.at(-1).id;
  selectedYear = String(currentYear);
  latestLocalFinanceNotesUpdate = 0;
  lastSavedFinanceNotes = financeNotesValues(data.settings);
}
async function onFirebaseUser(user) {
  financialReady=false;
  initialImportError='';
  generalSettingsBaseline=null;
  if(storedData?.settings){const {investmentAccounts,financeNotes,financeNotes2,financeNotes3,financeNotes4,...general}=data.settings;generalSettingsBaseline=JSON.parse(JSON.stringify(general));}
  firebaseUser = user;
  firebaseTodosConfirmed = false;
  firebaseTodosListenerFailed = false;
  todoSyncFailures.clear();
  updateTodoSyncStatus();
  if (!user) {
    stopFirebaseListeners();
    if (clearPrivateDataAfterAuthChange) {
      clearPrivateDataAfterAuthChange = false;
      await clearPrivateLocalData();
    }
    firebaseStatusMessage('Firebase connected. Sign in with Google to sync your private budget.');
    return;
  }
  if (user.uid !== ownerUid) {
    stopFirebaseListeners();
    firebaseStatusMessage('This Google account is not authorized for Estuary.');
    // An unrelated sign-in must never erase an owner's recoverable local ledger.
    clearPrivateDataAfterAuthChange = false;
    await firebaseClient.signOut(firebaseClient.auth);
    return;
  }
  firebaseStatusMessage('Syncing as ' + (user.email || 'your Google account') + '…');
  try {
    if(!navigator.onLine&&storedData){financialReady=true;subscribeFirebase();financialStatus();return;}
    const moved = financialQueue.length ? false : await migrateLocalData();
    if(firebaseUser?.uid!==user.uid)return;
    if(!financialQueue.length){await loadFinanceNotes();if(firebaseUser?.uid!==user.uid)return;await loadInvestmentSettings();}
    if(firebaseUser?.uid!==user.uid)return;
    financialReady=true;
    subscribeFirebase();
    syncPendingTodos();
    drainFinancialQueue();
    financialStatus();
    firebaseStatusMessage(
      moved
        ? 'Local budget moved to Firebase and now syncing.'
        : 'Synced as ' + (user.email || 'your Google account') + '.',
    );
  } catch (error) {
    console.error(error);
    firebaseStatusMessage('Firebase connected, but the first sync failed. Check your Firestore rules.');
    if(error.name==='InitialImportBlocked'){initialImportError=error.message;financialReady=false;return;}
    if(storedData&&firebaseUser?.uid===ownerUid&&!navigator.onLine){financialReady=true;subscribeFirebase();financialStatus();}
  }
}
async function connectFirebase() {
  if (!window.EstuaryFirebase) {
    firebaseStatusMessage('Firebase is still loading. Try again in a moment.');
    return;
  }
  if (firebaseClient) return;
  try {
    const input = document.getElementById('firebaseConfig'),
      raw = input?.value.trim() || JSON.stringify(builtInFirebaseConfig),
      config = JSON.parse(raw);
    if (!config.apiKey || !config.authDomain || !config.projectId)
      throw new Error('Missing required configuration');
    localStorage.setItem(localKeys.firebaseConfig, JSON.stringify(config));
    firebaseClient = window.EstuaryFirebase.create(config);
    firebaseClient.onAuthStateChanged(firebaseClient.auth, onFirebaseUser);
    firebaseStatusMessage('Firebase connected. Sign in with Google to start syncing.');
  } catch (error) {
    console.error(error);
    firebaseStatusMessage('Firebase could not start. Reload Estuary and try again.');
  }
}
async function signInFirebase() {
  if (!firebaseClient) {
    await connectFirebase();
    if (!firebaseClient) return;
  }
  try {
    await firebaseClient.signInWithPopup(firebaseClient.auth, new firebaseClient.GoogleAuthProvider());
  } catch (error) {
    console.error(error);
    firebaseStatusMessage(
      'Google sign-in did not finish. Add this GitHub Pages domain to Firebase Authorized domains, then try again.',
    );
  }
}
async function signOutFirebase() {
  if (!firebaseClient) return;
  if(financialQueue.length||financialDraining||todoSyncInFlight.size||restoringFinance||data.todos.some(r=>r.pendingSync)){notifyFinance('Some changes are still pending. Reconnect and sync them before signing out.');return;}
  if(!await persistFinanceNow()){notifyFinance('Local changes could not be saved. Export a backup before signing out.');return;}
  if(!financialReady||confirmedFinanceRefs.size!==10||failedFinanceRefs.size||localSaveFailed){notifyFinance('Finish cloud synchronization before signing out. Your local recovery data has been retained.');return;}
  clearPrivateDataAfterAuthChange = true;
  await firebaseClient.signOut(firebaseClient.auth);
  stopFirebaseListeners();
  firebaseUser = null;
  if (clearPrivateDataAfterAuthChange) {
    clearPrivateDataAfterAuthChange = false;
    await clearPrivateLocalData();
  }
  render();
}
window.addEventListener('firebase-sdk-ready', connectFirebase);
if(window.EstuaryFirebase)queueMicrotask(connectFirebase);
async function addCashOffset(monthId) {
  const amount = num(await financePrompt('Add cash offset','Bulk cash received that should reduce this month’s expenses:',{type:'number',min:'0',step:'.01'}));
  if (amount > 0) {
    data.months.find(x => x.id === monthId).cashOffset += amount;
    save();
    addCloudCashOffset(monthId, amount);
    notice.textContent = money(amount) + ' added as a cash offset.';
    render();
  }
}
const dialog = document.getElementById('expenseDialog');
addExpense.onclick = () => dialog.showModal();
cancelExpense.onclick = () => dialog.close();
function preview() {
  finalAmount.textContent = money(
    num(expenseAmount.value) * Math.max(0.9, Math.min(1, num(expenseModifier.value))),
  );
}
expenseAmount.oninput = preview;
expenseModifier.oninput = preview;
saveExpense.onclick = () => {
  const original = num(expenseAmount.value),
    modifier = Math.max(0.9, Math.min(1, num(expenseModifier.value)));
  if (original <= 0) return (notice.textContent = 'Enter a positive expense amount.');
  const final = Math.round(original * modifier * 100) / 100,
    type = expenseType.value,
    keyName = type.toLowerCase();
  data.months.find(x => x.id === expenseMonth.value)[keyName] += final;
  data.entries.unshift({
    type,
    month: expenseMonth.value,
    original,
    modifier,
    final,
    createdAt: new Date().toISOString(),
  });
  active = expenseMonth.value;
  save();
  dialog.close();
  expenseAmount.value = '';
  notice.textContent = money(final) + ' added to ' + type.toLowerCase() + '.';
  render();
};
document.addEventListener('click', event => {
  const button = event.target.closest('[data-offset-month]');
  if (button) addCashOffset(button.dataset.offsetMonth);
});
const applyTheme = theme => {
  document.documentElement.dataset.theme = theme;
  localStorage.setItem(localKeys.theme, theme);
  document.getElementById('themeToggle').textContent = theme === 'dark' ? 'Light mode' : 'Dark mode';
  // Match the phone's status bar to the app background.
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue('--bg').trim());
};
document.getElementById('themeToggle').onclick = () =>
  applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
applyTheme(localStorage.getItem(localKeys.theme) || 'dark');
document.getElementById('firebaseSignIn').onclick = signInFirebase;
document.getElementById('firebaseSignOut').onclick = signOutFirebase;
render();
document.querySelectorAll('[data-expense-type]').forEach(
  button =>
    (button.onclick = () => {
      expenseType.value = button.dataset.expenseType;
      document
        .querySelectorAll('[data-expense-type]')
        .forEach(item => item.classList.toggle('selected', item === button));
      commentField.classList.toggle('hidden', expenseType.value !== 'Spending');
    }),
);
document.querySelectorAll('[data-expense-modifier]').forEach(
  button =>
    (button.onclick = () => {
      expenseModifier.value = button.dataset.expenseModifier;
      document
        .querySelectorAll('[data-expense-modifier]')
        .forEach(item => item.classList.toggle('selected', item === button));
      preview();
    }),
);
commentField.classList.toggle('hidden', expenseType.value !== 'Spending');
saveExpense.onclick = () => {
  const original = num(expenseAmount.value),
    modifier = Math.max(0.9, Math.min(1, num(expenseModifier.value)));
  if (original <= 0) return (notice.textContent = 'Enter a positive expense amount.');
  const final = round(original * modifier),
    type = expenseType.value,
    keyName = type.toLowerCase(),
    comment = type === 'Spending' ? expenseComment.value.trim() : '';
  data.months.find(x => x.id === expenseMonth.value)[keyName] = round(
    data.months.find(x => x.id === expenseMonth.value)[keyName] + final,
  );
  data.entries.unshift({
    type,
    month: expenseMonth.value,
    original,
    modifier,
    final,
    comment,
    createdAt: new Date().toISOString(),
  });
  active = expenseMonth.value;
  save();
  dialog.close();
  expenseAmount.value = '';
  expenseComment.value = '';
  notice.textContent = money(final) + ' added to ' + type.toLowerCase() + '.';
  render();
};
document.addEventListener('click', event => {
  const tab = event.target.closest('[data-year-tab]');
  if (tab) {
    selectedYear = tab.dataset.yearTab;
    render();
  }
});
saveExpense.onclick = () => {
  const original = num(expenseAmount.value),
    modifier = Math.max(0.9, Math.min(1, num(expenseModifier.value)));
  if (original <= 0) return (notice.textContent = 'Enter a positive expense amount.');
  const final = round(original * modifier),
    type = expenseType.value,
    keyName = type.toLowerCase(),
    comment = type === 'Spending' ? expenseComment.value.trim() : '',
    entry = {
      id: crypto.randomUUID(),
      type,
      month: expenseMonth.value,
      original,
      modifier,
      final,
      comment,
      createdAt: new Date().toISOString(),
    };
  const month = data.months.find(x => x.id === entry.month);
  month[keyName] = round(month[keyName] + final);
  if (original > 200 && comment) appendExpenseCommentToNotes(month, entry);
  data.entries.unshift(entry);
  addCloudExpense(entry, keyName);
  active = entry.month;
  save();
  dialog.close();
  expenseAmount.value = '';
  expenseComment.value = '';
  notice.textContent = money(final) + ' added to ' + type.toLowerCase() + '.';
  render();
};
const renameSetting = (key, label) => {
  const input = document.querySelector(`[data-setting="${key}"]`);
  if (input?.parentNode.firstChild) input.parentNode.firstChild.nodeValue = label;
};
renameSetting('monthlyIncome', 'Kevin monthly income');
renameSetting('kevinMortgage', 'Kevin Mortgage');
renameSetting('meganR1', 'Megan Mortgage');
renameSetting('meganR2', 'Megan Additional');
const appearance = document.createElement('div');
appearance.innerHTML =
  '<p class="eyebrow" style="margin-top:22px">APPEARANCE</p><button class="button ghost" id="themeSettingsToggle"></button>';
document.querySelector('#settings .panel.settings').append(appearance);
const updateThemeButton = () =>
  (themeSettingsToggle.textContent =
    document.documentElement.dataset.theme === 'dark' ? 'Light mode' : 'Dark mode');
updateThemeButton();
themeSettingsToggle.onclick = () => {
  document.getElementById('themeToggle').click();
  updateThemeButton();
};
let chartRange = '2',
  billMetric = 'water',
  showRollingAverage = localStorage.getItem(localKeys.rollingAverage) !== 'off';
const chartSeriesLabel = () => (showRollingAverage ? '3-month rolling average' : 'Monthly values');
function currentMonthKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}
function previousMonthId(monthId) {
  const [year, month] = monthId.split('-').map(Number);
  const date = new Date(year, month - 2, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}
function chartMonths() {
  const completed = data.months.filter(month => month.id === currentMonthKey() || (month.id < currentMonthKey() && monthHasData(month)));
  if (chartRange === 'all') return completed;
  return completed.slice(-Number(chartRange) * 12);
}
beforeRender(() => {
  const current = data.months.find(month => month.id === currentMonthKey());
  if (current) active = current.id;
});
afterRender(() => {if(tabVisible('overview'))renderCharts();});
document.addEventListener('click', event => {
  const rangeButton = event.target.closest('[data-chart-range]');
  const billButton = event.target.closest('[data-bill-series]');
  if (rangeButton) {
    chartRange = rangeButton.dataset.chartRange;
    renderCharts();
  }
  if (billButton) {
    billMetric = billButton.dataset.billSeries;
    renderCharts();
  }
});
chartArea.addEventListener('change', event => {
  if (event.target.id !== 'chartRollingAverage') return;
  const restoreFocus = document.activeElement === event.target;
  showRollingAverage = event.target.checked;
  localStorage.setItem(localKeys.rollingAverage, showRollingAverage ? 'on' : 'off');
  hideChartTooltip();
  renderCharts();
  if (restoreFocus) document.getElementById('chartRollingAverage').focus({ preventScroll: true });
  playEntrance(document.getElementById('overview'));
});
afterRender(() => {if(tabVisible('history'))renderHistory();});
render();
document.getElementById('closeExpense').onclick = () => dialog.close();
function rollingAverage(points,window=3){const id=p=>{const [name,year]=p.label.split(' '),i=monthLabels.indexOf(name);return i<0?null:year+'-'+String(i+1).padStart(2,'0');};return points.map((point,i)=>{let sum=point.value,count=1;for(let j=i-1;j>=0&&count<window;j--){const a=id(points[j]),b=id(points[j+1]);if(a&&b&&EstuaryFinance.monthDistance(a,b)!==1)break;sum+=points[j].value;count++;}return round(sum/count);});}
function renderCharts() {
  const months = chartMonths(),
    series = {
      water: months.map(month => ({ label: month.label, value: month.water })),
      electricity: months.map(month => ({ label: month.label, value: month.electricity })),
      gas: months.map(month => ({ label: month.label, value: month.gas })),
      food: months.map(month => ({ label: month.label, value: month.groceries })),
      spending: months.map(month => ({ label: month.label, value: month.spending })),
      savings: months.map(month => ({ label: month.label, value: total(month).saved })),
    },
    rangeLabel = chartRange === 'all' ? 'All time' : `${chartRange} years`;
  chartArea.innerHTML = `<div class="chart-controls"><h2>Cost over time</h2><div class="chart-options"><div class="chart-tabs">${[
    ['2', '2 yrs'],
    ['5', '5 yrs'],
    ['all', 'All time'],
  ]
    .map(
      ([value, label]) =>
        `<button class="${chartRange === value ? 'selected' : ''}" data-chart-range="${value}">${label}</button>`,
    )
    .join('')}</div><label class="chart-average-toggle"><span>Rolling Average</span><span class="display-switch"><input id="chartRollingAverage" type="checkbox" role="switch"${showRollingAverage ? ' checked' : ''}><i aria-hidden="true"></i></span></label></div></div><div class="chart-grid">${chartCard(
    'Bills',
    series[billMetric],
    '#45b8b0',
    `<div class="bill-tabs">${[
      ['water', 'Water'],
      ['electricity', 'Electricity'],
      ['gas', 'Gas'],
    ]
      .map(
        ([value, label]) =>
          `<button class="${billMetric === value ? 'selected' : ''}" data-bill-series="${value}">${label}</button>`,
      )
      .join('')}</div>`,
  )}${chartCard('Food', series.food, '#e2ad4c')}${chartCard('Spending', series.spending, '#f0845c')}${chartCard('Savings', series.savings, '#b28ad5')}</div><p class="small" style="margin-top:10px">${rangeLabel} · through ${months.at(-1)?.label || 'today'}</p>`;
}
render();
function chartCard(title, points, color, extra = '') {
  const palette = { '#45b8b0': '#35b9b1', '#e2ad4c': '#efb43b', '#f0845c': '#4d96b7', '#b28ad5': '#779fc2' };
  const values = showRollingAverage ? rollingAverage(points) : points.map(point => point.value);
  const latest = points.at(-1);
  const average = points.length ? points.reduce((sum, point) => sum + num(point.value), 0) / points.length : 0;
  return `<article class="chart-card"><div class="chart-card-head"><div><h3>${title}</h3><p class="chart-subtitle">${chartSeriesLabel()}</p></div><div class="chart-card-actions"><span class="chart-average">Avg ${money(average)}</span>${extra}</div></div><p class="chart-value">Latest: ${money(latest?.value || 0)}</p>${chartSvg(points, palette[color] || color, values)}</article>`;
}
let notesMonthId = '';
const notesDialog = document.getElementById('notesDialog'),
  notesText = document.getElementById('notesText'),
  notesCount = document.getElementById('notesCount');
function updateNotesCount() {
  notesCount.textContent = `${notesText.value.length} / 500`;
}
// Monthly Spending is an independently stored balance, not a fresh sum of History.
// Reconcile it without inventing an opening balance or changing financial records.
function spendingBreakdown(month,source=data){return EstuaryLedger.spendingBreakdown(month,source);}
function spendingCalculationHtml(month, source = data) {
  const result = spendingBreakdown(month, source);
  const amount = cents => money(cents / 100);
  const signed = cents => `${cents < 0 ? '−' : '+'}${amount(Math.abs(cents))}`;
  const dateLabel = entry => {
    const date = new Date(entry.createdAt);
    return Number.isFinite(date.getTime())
      ? `Entered ${date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`
      : 'Entry date unavailable';
  };
  const rows = (entries, isIncome) => entries.map(entry => {
    const modifier = num(entry.modifier);
    const calculation = !isIncome && modifier !== 1
      ? `${money(entry.original)} × ${modifier.toFixed(2)} = ${money(entry.final)} (rounded to cents)` : '';
    return `<li><div><b>${escapeHtml(isIncome ? entry.category || 'Extra income' : expenseLabel(entry))}</b>${entry.comment || entry.description ? `<p>${escapeHtml(isIncome ? entry.description : entry.comment)}</p>` : ''}<small>${escapeHtml(dateLabel(entry))}</small>${calculation ? `<small>${escapeHtml(calculation)}</small>` : ''}</div><strong>${isIncome ? '−' : '+'}${money(isIncome ? entry.amount : entry.final)}</strong></li>`;
  }).join('');
  const hasDifference = result.differenceCents !== 0;
  return `<h3>How Spending is calculated</h3>
    <p class="spending-calculation-help">For ${escapeHtml(month.label)}, using the budget month assigned to each entry. Dining, Shopping and Travel count toward Spending; groceries, utilities and fixed bills are separate.</p>
    <div class="spending-equation" aria-label="Spending equation">${amount(result.expenseCents)} − ${amount(result.incomeCents)}${hasDifference ? ` ${signed(result.differenceCents)}` : ''} = <b>${amount(result.displayedCents)}</b></div>
    <dl class="spending-calculation-summary">
      <div><dt>Recorded expenses</dt><dd>${amount(result.expenseCents)}</dd></div>
      <div><dt>Less extra income</dt><dd>−${amount(result.incomeCents)}</dd></div>
      <div><dt>Total explained by History</dt><dd>${amount(result.recordedCents)}</dd></div>
      ${hasDifference ? `<div class="spending-unexplained"><dt>Unexplained difference</dt><dd>${signed(result.differenceCents)}</dd></div>` : ''}
      <div class="spending-calculation-total"><dt>Spending shown in Months</dt><dd>${amount(result.displayedCents)}</dd></div>
    </dl>
    <p class="spending-reconciliation ${hasDifference ? 'has-difference' : ''}">${hasDifference ? `The stored total differs from recorded History by ${amount(Math.abs(result.differenceCents))}. This may be an imported or manually entered amount, missing history, or a sync discrepancy. The available records do not establish its source, so the total cannot be fully verified.` : 'The displayed total matches the recorded expenses minus extra income.'} Based on the data currently loaded; this view does not change any amounts.</p>
    <details class="spending-calculation-items" open><summary>Expenses · ${result.expenses.length} · ${amount(result.expenseCents)}</summary><ul>${rows(result.expenses, false) || '<li>No recorded Spending expenses for this month.</li>'}</ul></details>
    <details class="spending-calculation-items"${result.income.length ? ' open' : ''}><summary>Extra income deducted · ${result.income.length} · ${amount(result.incomeCents)}</summary><ul>${rows(result.income, true) || '<li>No recorded extra income for this month.</li>'}</ul></details>
    ${num(month.cashOffset) ? `<p class="spending-calculation-help">Legacy cash offset: ${money(month.cashOffset)}. This affects Savings through fixed expenses and is not deducted from this Spending figure.</p>` : ''}`;
}
function renderSpendingCalculation(monthId) {
  const month = data.months.find(item => item.id === monthId);
  const panel = document.getElementById('notesExtraIncome');
  if (month && panel) panel.innerHTML = spendingCalculationHtml(month);
}
function appendExpenseCommentToNotes(month, entry) {
  const item = `• ${money(entry.final)} — ${entry.comment}`,
    existing = String(month.notes || '').trim(),
    next = existing ? `${existing}\n${item}` : item;
  if (next.length <= 500) {
    month.notes = next;
    return true;
  }
  notice.textContent = `${money(entry.final)} added to spending, but its comment could not be added to Notes because that field is full.`;
  return false;
}
function openNotes(monthId) {
  const month = data.months.find(item => item.id === monthId);
  if (!month) return;
  notesMonthId = monthId;
  document.getElementById('notesTitle').textContent = `Notes & calculation · ${month.label}`;
  notesText.value = String(month.notes || '').slice(0, 500);
  updateNotesCount();
  notesDialog.showModal();
  notesText.focus({ preventScroll: true });
  notesDialog.scrollTop = 0;
}
notesText.oninput = () => {
  if (notesText.value.length > 500) notesText.value = notesText.value.slice(0, 500);
  updateNotesCount();
};
document.addEventListener('click', event => {
  const button = event.target.closest('[data-notes-month]');
  if (button) openNotes(button.dataset.notesMonth);
});
document.getElementById('cancelNotes').onclick = () => notesDialog.close();
document.getElementById('saveNotes').onclick = () => {
  const month = data.months.find(item => item.id === notesMonthId);
  if (!month) return;
  month.notes = notesText.value.trim().slice(0, 500);
  save();
  syncMonth(month,['notes']);
  notesDialog.close();
  render();
};
function escapeHtml(value) {
  return String(value).replace(
    /[&<>"']/g,
    character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character],
  );
}
function trendPoints(values) {
  const count = values.length;
  if (count < 2) return values.length ? [values[0], values[0]] : [];
  const meanX = (count - 1) / 2,
    meanY = values.reduce((sum, value) => sum + value, 0) / count;
  let numerator = 0,
    denominator = 0;
  values.forEach((value, index) => {
    numerator += (index - meanX) * (value - meanY);
    denominator += (index - meanX) ** 2;
  });
  const slope = denominator ? numerator / denominator : 0,
    intercept = meanY - slope * meanX;
  return [intercept, intercept + slope * (count - 1)];
}
function chartSvg(points, color, values) {
  if (!points.length) return '<div class="chart-empty">No monthly data yet.</div>';
  const width = 520,
    height = 220,
    left = 52,
    right = 16,
    top = 18,
    bottom = 42,
    plotWidth = width - left - right,
    plotHeight = height - top - bottom,
    trend = trendPoints(values),
    min = Math.min(0, ...values, ...trend),
    max = Math.max(0, ...values, ...trend),
    range = max - min || 1,
    x = index => left + (index * plotWidth) / Math.max(points.length - 1, 1),
    y = value => top + ((max - value) * plotHeight) / range,
    yTicks = [max, round((max + min) / 2), min],
    xIndexes = [...new Set([0, Math.floor((points.length - 1) / 2), points.length - 1])],
    path = values
      .map((value, index) => `${index ? 'L' : 'M'} ${x(index).toFixed(1)} ${y(value).toFixed(1)}`)
      .join(' '),
    trendPath = trend.length
      ? `M ${x(0).toFixed(1)} ${y(trend[0]).toFixed(1)} L ${x(points.length - 1).toFixed(1)} ${y(trend[1]).toFixed(1)}`
      : '';
  return `<svg class="chart-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="${chartSeriesLabel()} chart with trend line">${yTicks.map(value => `<g><line class="chart-grid-line" x1="${left}" x2="${width - right}" y1="${y(value)}" y2="${y(value)}"/><text class="chart-axis-label" x="${left - 8}" y="${y(value) + 4}" text-anchor="end">${money(value)}</text></g>`).join('')}<line class="chart-axis" x1="${left}" x2="${width - right}" y1="${height - bottom}" y2="${height - bottom}"/><path d="${trendPath}" fill="none" stroke="${color}" stroke-opacity=".5" stroke-width="3" stroke-dasharray="7 6" stroke-linecap="round"/><path d="${path}" fill="none" stroke="${color}" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round"/>${points.map((point, index) => `<g><circle cx="${x(index)}" cy="${y(values[index])}" r="3.5" fill="${color}"/><circle class="chart-point" data-chart-label="${point.label}" data-chart-value="${money(point.value)}"${showRollingAverage ? ` data-chart-average="${money(values[index])}"` : ''} cx="${x(index)}" cy="${y(values[index])}" r="13" fill="${color}" fill-opacity=".001"/></g>`).join('')}${xIndexes.map(index => `<g><line class="chart-axis" x1="${x(index)}" x2="${x(index)}" y1="${height - bottom}" y2="${height - bottom + 5}"/><text class="chart-axis-label" x="${x(index)}" y="${height - 15}" text-anchor="middle">${points[index].label.split(' ')[0].slice(0, 3)} ${points[index].label.split(' ').at(-1)}</text></g>`).join('')}</svg>`;
}
function savedTone(value) {
  return value > 4000
    ? 'saved-high'
    : value >= 2500
      ? 'saved-mid'
      : value > 0
        ? 'saved-low'
        : 'saved-negative';
}
function monthTable(months) {
  trackChanges(
    'cell',
    data.months.flatMap(month => ['water', 'electricity', 'gas'].map(key => [month, key])),
    ([month, key]) => `${month.id}-${key}`,
    ([month, key]) => round(month[key]),
  );
  return `<div class="table-wrap"><table class="table monthly-table"><thead><tr><th>Month</th><th>Saved</th><th>Spending</th><th>Food</th><th>Water</th><th>Electricity</th><th>Gas</th><th>Megan owes</th><th aria-label="Actions"></th></tr></thead><tbody>${months
    .map(month => {
      const values = total(month),
        label = `${monthLabels[Number(month.id.slice(5, 7)) - 1].slice(0, 3)} '${month.id.slice(2, 4)}`;
      return `<tr data-month="${month.id}"><th>${label}</th><td class="saved ${savedTone(values.saved)} ${values.savedLocked ? 'saved-locked' : ''}" ${values.savedLocked ? `title="Saved was locked on ${new Date(month.savedLockedAt).toLocaleDateString()}"` : ''}>${money(values.saved)}</td><td><div class="spending-cell"><span class="month-value">${money(month.spending)}</span><button class="notes-button ${month.notes ? 'has-notes' : ''}" data-notes-month="${month.id}" aria-label="Edit notes for ${month.label}" title="${month.notes ? 'Edit notes' : 'Add notes'}">▤</button></div></td><td class="month-value">${money(month.groceries)}</td>${['water', 'electricity', 'gas'].map(key => `<td class="${utilityValueMissing(month, key) ? 'utility-missing' : ''}"${changeHighlight('cell', `${month.id}-${key}`)}><input class="utility-input" type="number" inputmode="decimal" min="0" step="0.01" data-month="${month.id}" data-key="${key}" value="${round(month[key]).toFixed(2)}" aria-label="${key[0].toUpperCase() + key.slice(1)} for ${month.label}"></td>`).join('')}<td class="megan">${money(values.megan)}</td><td class="actions"><details><summary aria-label="More actions">•••</summary><div class="action-menu"><button data-offset-month="${month.id}">Add cash offset</button></div></details></td></tr>`;
    })
    .join('')}</tbody></table></div>`;
}
const chartTooltip = document.createElement('div');
chartTooltip.className = 'chart-tooltip';
document.body.append(chartTooltip);
function hideChartTooltip() {
  document.querySelectorAll('.finance-crosshair').forEach(el=>el.remove());
  chartTooltip.classList.remove('visible');
}
function showChartTooltip(point, event) {
  const svg=point.closest('svg'),cx=Number(point.getAttribute('cx')),cy=Number(point.getAttribute('cy'));
  if(svg&&Number.isFinite(cx)&&Number.isFinite(cy)){
    let cross=svg.querySelector('.finance-crosshair');
    if(!cross){cross=document.createElementNS('http://www.w3.org/2000/svg','g');cross.setAttribute('class','finance-crosshair');cross.setAttribute('pointer-events','none');svg.append(cross);}
    const view=svg.viewBox.baseVal;
    cross.innerHTML='<line x1="'+cx+'" x2="'+cx+'" y1="18" y2="'+(view.height-42)+'" stroke="currentColor" stroke-opacity=".38" stroke-dasharray="3 3"/><circle cx="'+cx+'" cy="'+cy+'" r="6" fill="none" stroke="currentColor" stroke-width="1.5"/>';
  }
  const { chartLabel, chartValue, chartAverage } = point.dataset;
  chartTooltip.innerHTML = `<b>${escapeHtml(chartLabel)}</b><span>${escapeHtml(chartValue)}</span>${chartAverage ? `<span>3-month average: ${escapeHtml(chartAverage)}</span>` : ''}`;
  const gap = 14,
    width = chartTooltip.offsetWidth,
    height = chartTooltip.offsetHeight,
    left = Math.min(window.innerWidth - width - 10, Math.max(10, event.clientX + gap)),
    top = Math.min(window.innerHeight - height - 10, Math.max(10, event.clientY - height - gap));
  chartTooltip.style.left = `${left}px`;
  chartTooltip.style.top = `${top}px`;
  chartTooltip.classList.add('visible');
}
document.addEventListener('pointermove', event => {
  const svg=event.target.closest?.('.chart-svg');
  if(!svg){hideChartTooltip();return;}
  const points=[...svg.querySelectorAll('.chart-point')],matrix=svg.getScreenCTM();
  if(!points.length||!matrix){hideChartTooltip();return;}
  const pos=new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix.inverse());
  const point=points.reduce((best,p)=>Math.abs(Number(p.getAttribute('cx'))-pos.x)<Math.abs(Number(best.getAttribute('cx'))-pos.x)?p:best,points[0]);
  showChartTooltip(point,event);
});
document.addEventListener('pointerleave', hideChartTooltip);
function renderMonthlyTimeline() {
  const timeline = document.getElementById('yearTimeline'),
    today = new Date(),
    thisYear = today.getFullYear(),
    years = [...new Set(data.months.map(month => month.id.slice(0, 4)))].sort(
      (a, b) => Number(b) - Number(a),
    );
  if (!timeline) return;
  timeline.innerHTML = years
    .map(year => {
      const yearNumber = Number(year),
        months = data.months.filter(month => month.id.startsWith(year)),
        included =
          yearNumber === thisYear
            ? months.filter(month => Number(month.id.slice(5, 7)) < today.getMonth() + 1)
            : months,
        totalSaved = Math.round(included.filter(monthHasData).reduce((sum, month) => sum + total(month).saved, 0)),
        subline =
          yearNumber > thisYear
            ? ''
            : `${yearNumber === thisYear ? 'Saved so far' : 'Total saved'} ${money(totalSaved)}`;
      const classes = [year === selectedYear ? 'selected' : '', subline ? '' : 'year-future']
        .filter(Boolean)
        .join(' ');
      return `<button class="${classes}" data-year-tab="${year}"><strong>${year}</strong>${subline ? `<span>${subline}</span>` : ''}</button>`;
    })
    .join('');
}
afterRender(() => {if(tabVisible('months'))renderMonthlyTimeline();});
document.getElementById('closeNotes').onclick = () => notesDialog.close();
document.querySelectorAll('dialog').forEach(modal =>
  modal.addEventListener('click', event => {
    if (event.target === modal) modal.close();
  }),
);
const maskedDisplayText=new Map(),maskedDisplayInputs=new Map();
function restoreDisplayText(){
 for(const [node,raw] of maskedDisplayText){if(node.isConnected&&node.nodeValue===maskDigits(raw))node.nodeValue=raw;}
 maskedDisplayText.clear();
 for(const [input,original] of maskedDisplayInputs){if(!input.isConnected)continue;input.type=original.type;input.value=original.value;input.readOnly=original.readOnly;}
 maskedDisplayInputs.clear();
}
function applyDisplayMode() {
  document.documentElement.classList.toggle('display-mode', displayMode);
  if(!displayMode){restoreDisplayText();return;}
  for(const input of document.querySelectorAll('input[type="number"],input[type="date"]')){
    if(maskedDisplayInputs.has(input))continue;
    maskedDisplayInputs.set(input,{type:input.type,value:input.value,readOnly:input.readOnly});
    input.type='text';input.readOnly=true;input.value=maskDigits(input.value);
  }
  // Reversible presentation only: keep original text outside the DOM and restore before the next render.
  const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT,{acceptNode(node){const parent=node.parentElement;return parent&&!['SCRIPT','STYLE','TEXTAREA','OPTION'].includes(parent.tagName)&&/\d/.test(node.nodeValue)?NodeFilter.FILTER_ACCEPT:NodeFilter.FILTER_REJECT;}});
  let node;while((node=walker.nextNode())){
    const raw=maskedDisplayText.get(node);
    if(raw!==undefined&&node.nodeValue===maskDigits(raw))continue;
    maskedDisplayText.set(node,node.nodeValue);node.nodeValue=maskDigits(node.nodeValue);
  }
  for(const node of maskedDisplayText.keys())if(!node.isConnected)maskedDisplayText.delete(node);
  for(const input of maskedDisplayInputs.keys())if(!input.isConnected)maskedDisplayInputs.delete(input);
}
beforeRender(()=>{restoreDisplayText();});

const displayControl = document.createElement('label');
displayControl.className = 'display-mode-control';
displayControl.innerHTML =
  '<span><b>Display Mode</b><small>Obscure numeric data on this device</small></span><span class="display-switch"><input id="displayModeToggle" type="checkbox" aria-label="Toggle Display Mode"><i></i></span>';
document.querySelector('#settings .panel.settings').append(displayControl);
const displayModeToggle = document.getElementById('displayModeToggle');
displayModeToggle.checked = displayMode;
displayModeToggle.onchange = () => {
  restoreDisplayText();
  displayMode = displayModeToggle.checked;
  localStorage.setItem(localKeys.displayMode, displayMode ? 'on' : 'off');
  render();
};
afterRender(() => applyDisplayMode());
let deferredInstallPrompt = null;
const installBanner = document.getElementById('installBanner');
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  deferredInstallPrompt = event;
  installBanner.classList.remove('hidden');
});
document.getElementById('installApp').onclick = async () => {
  if (!deferredInstallPrompt) return;
  deferredInstallPrompt.prompt();
  await deferredInstallPrompt.userChoice;
  deferredInstallPrompt = null;
  installBanner.classList.add('hidden');
};
document.getElementById('dismissInstall').onclick = () => installBanner.classList.add('hidden');
window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null;
  installBanner.classList.add('hidden');
});
render();
function normalizeIncomeLevels() {
  const settings = data.settings,
    legacyPaycheck = round((num(settings.monthlyIncome) * 12) / 26),
    earliest = data.months.at(0)?.id || '';
  if (!Array.isArray(settings.incomeLevels) || !settings.incomeLevels.length)
    settings.incomeLevels = [{ id: 'legacy-income', start: earliest, end: '', paycheck: legacyPaycheck }];
  settings.incomeLevels = settings.incomeLevels.map((level, index) => ({
    id: level.id || `income-${index}`,
    start: String(level.start || ''),
    end: String(level.end || ''),
    paycheck: num(level.paycheck),
  }));
  const legacy = settings.incomeLevels.find(level => level.id === 'legacy-income');
  if (legacy && earliest && !legacy.start) legacy.start = earliest;
  if (!Number.isFinite(Number(settings.monthlyIncome)))
    settings.monthlyIncome = round((legacyPaycheck * 26) / 12);
}
function incomeLevelForMonth(monthId) {
  normalizeIncomeLevels();
  return [...data.settings.incomeLevels]
    .sort((a, b) => String(b.start).localeCompare(String(a.start)))
    .find(level => (!level.start || level.start <= monthId) && (!level.end || level.end >= monthId));
}
function paycheckForMonth(month) {
  if (month.incomePaycheck != null && Number.isFinite(Number(month.incomePaycheck))) return num(month.incomePaycheck);
  return num(incomeLevelForMonth(month.id)?.paycheck) || round((num(data.settings.monthlyIncome) * 12) / 26);
}
function monthlyIncomeForMonth(month) {
  return round((paycheckForMonth(month) * 26) / 12);
}
function monthCostBasis() {
  const {fixedExpenses,kevinMortgage,foodShare,meganR1,meganR2} = data.settings;
  return {fixedExpenses,kevinMortgage,foodShare,meganR1,meganR2};
}
function monthHasData(m) {
  return m.ledgerComplete === true || (m.ledgerComplete !== false && (m.savedLocked != null || [m.water,m.electricity,m.gas,m.groceries,m.spending,m.cashOffset].some(v=>num(v)!==0) || !!m.notes));
}
function calculatedMonthValues(m) {
  const s=m.costBasis||data.settings, sum=EstuaryFinance.sum,
    utilities=sum([m.water,m.electricity,m.gas]),kevinFood=round(m.groceries*s.foodShare/100),
    megan=sum([m.groceries-kevinFood,s.meganR1,s.meganR2]),expenses=sum([s.fixedExpenses,s.kevinMortgage,utilities,kevinFood,-m.cashOffset]),income=monthlyIncomeForMonth(m);
  return {utilities,megan,expenses,income,saved:sum([income,-expenses,-m.spending])};
}
function total(m) {
  if(renderingFinance&&renderTotals.has(m))return renderTotals.get(m);
  const values = calculatedMonthValues(m),
    locked = m.savedLocked !== undefined && m.savedLocked !== null && m.savedLocked !== '';
  const result={ ...values, saved: locked ? num(m.savedLocked) : values.saved, savedLocked: locked };if(renderingFinance)renderTotals.set(m,result);return result;
}
function lockCompletedIncomeMonths() {
  normalizeIncomeLevels();
  if (!data.settings.incomeHistoryLocked) return;
  const current = currentMonthKey(),
    changed = [];
  data.months.forEach(month => {
    if (month.id < current && !Number.isFinite(Number(month.incomePaycheck))) {
      month.incomePaycheck = paycheckForMonth(month);
      changed.push(month);
    }
  });
  if (changed.length) {
    save();
    changed.forEach(month=>syncMonth(month,['incomePaycheck']));
  }
}
function syncLegacyMonthlyIncome() {
  const current = data.months.find(month => month.id === currentMonthKey()) || data.months.at(-1);
  if (current) data.settings.monthlyIncome = monthlyIncomeForMonth(current);
}
function setupIncomeHistory() {
  const legacyInput = document.querySelector('[data-setting="monthlyIncome"]'),
    legacyField = legacyInput?.closest('label');
  if (!legacyField || document.getElementById('incomeHistory')) return;
  const host = document.createElement('section');
  host.id = 'incomeHistory';
  host.className = 'income-history';
  legacyField.replaceWith(host);
  host.addEventListener('change', event => {
    const field = event.target.closest('[data-income-field]');
    if (!field) return;
    const level = data.settings.incomeLevels.find(item => item.id === field.dataset.incomeId);
    if (!level) return;
    level[field.dataset.incomeField] =
      field.dataset.incomeField === 'paycheck' ? num(field.value) : field.value;
    syncLegacyMonthlyIncome();
    save();
    syncSettings();
    render();
  });
  host.addEventListener('click', event => {
    const remove = event.target.closest('[data-remove-income]'),
      add = event.target.closest('#addIncomeLevel'),
      apply = event.target.closest('#applyIncomeHistory');
    if (remove) {
      if (data.settings.incomeLevels.length === 1) return;
      data.settings.incomeLevels = data.settings.incomeLevels.filter(
        level => level.id !== remove.dataset.removeIncome,
      );
      syncLegacyMonthlyIncome();
      save();
      syncSettings();
      render();
    }
    if (add) {
      const current = currentMonthKey();
      data.settings.incomeLevels.push({
        id: `income-${Date.now()}`,
        start: current,
        end: '',
        paycheck: paycheckForMonth({ id: current }),
      });
      save();
      syncSettings();
      render();
    }
    if (apply) {
      const current = currentMonthKey();
      data.months.forEach(month => {
        if (month.id < current)
          month.incomePaycheck = paycheckForMonth({ ...month, incomePaycheck: undefined });
      });
      data.settings.incomeHistoryLocked = true;
      syncLegacyMonthlyIncome();
      save();
      syncSettings();
      data.months.filter(month => month.id < current).forEach(month=>syncMonth(month,['incomePaycheck']));
      render();
      const notice = document.querySelector('.income-history-notice');
      if (notice) notice.textContent = 'Completed months now use the income levels shown above.';
    }
  });
}
function renderIncomeLevels(message = '') {
  setupIncomeHistory();
  const host = document.getElementById('incomeHistory');
  if (!host) return;
  normalizeIncomeLevels();
  const levels = [...data.settings.incomeLevels].sort((a, b) =>
    String(a.start).localeCompare(String(b.start)),
  );
  host.innerHTML = `<p class="eyebrow">INCOME HISTORY</p><h2>Kevin income levels</h2><p class="small">Enter the R7 biweekly paycheck amount. Estuary calculates each month as paycheck × 26 ÷ 12.</p><div class="income-level-head"><span>R7 paycheck</span><span>From</span><span>Through</span><span></span></div><div>${levels.map(level => `<div class="income-level-row"><input type="number" inputmode="decimal" aria-label="R7 paycheck" data-income-field="paycheck" data-income-id="${level.id}" value="${round(level.paycheck)}"><input type="month" aria-label="Income level start month" data-income-field="start" data-income-id="${level.id}" value="${level.start}"><input type="month" aria-label="Income level end month" data-income-field="end" data-income-id="${level.id}" value="${level.end}"><button type="button" class="income-level-remove" data-remove-income="${level.id}" aria-label="Remove income level" ${levels.length === 1 ? 'disabled' : ''}>×</button></div>`).join('')}</div><div class="income-history-actions"><button type="button" class="button ghost" id="addIncomeLevel">+ Add income level</button><button type="button" class="button primary" id="applyIncomeHistory">Apply ranges to completed months</button></div><p class="income-history-notice">${message || 'Completed months stay fixed after they are applied; future completed months lock automatically.'}</p>`;
}
function updateSavingsMetricLabels() {
  const labels = document.querySelectorAll('#metrics .metric p'),
    year = new Date().getFullYear();
  if (labels[2]) labels[2].textContent = `${year} Monthly Savings`;
  if (labels[3]) labels[3].textContent = `${year} Yearly Savings`;
}
afterRender(() => updateSavingsMetricLabels());
beforeRender(() => {
  normalizeIncomeLevels();
  lockCompletedIncomeMonths();
});
afterRender(() => {
  renderIncomeLevels();
  if (displayMode) applyDisplayMode();
});
render();
// Tabs. Each tab change is a history entry, so Android's Back returns to the previous tab.
const tabOrder = [...document.querySelectorAll('.nav-tab')].map(tab => tab.dataset.tab);
let restoringTab = false;
function activateTab(name) {
  document
    .querySelectorAll('.tab')
    .forEach(item => item.classList.toggle('active', item.dataset.tab === name));
  document
    .querySelectorAll('.app > section')
    .forEach(section => section.classList.toggle('hidden', section.id !== name));
  render();
  if(name==='overview')requestAnimationFrame(updateChartControlsSticky);
  playEntrance(document.getElementById(name));
}
// The active tab's indicator is a ::before or ::after bar, depending on the layout.
function navIndicator(tab) {
  for (const pseudo of ['::before', '::after']) {
    const style = getComputedStyle(tab, pseudo);
    if (style.content !== 'none' && style.position === 'absolute' && parseFloat(style.width) > 0)
      return { pseudo, width: parseFloat(style.width) };
  }
  return null;
}
const tabScrollPositions=new Map();
function showTab(name) {
  const from = document.querySelector('.nav-tab.active'),
    to = document.querySelector(`.nav-tab[data-tab="${name}"]`);
  if (!to || from === to) return Promise.resolve();
  if (!restoringTab) history.pushState({ tab: name }, '', `#${name}`);
  const fromRect = from?.getBoundingClientRect(),
    fromIndicator = from && navIndicator(from);
  // The nav updates at once (listeners elsewhere read the active tab); the page content animates.
  document.querySelectorAll('.tab').forEach(item => item.classList.toggle('active', item === to));
  if(from) tabScrollPositions.set(from.dataset.tab,scrollY);
  const update = () => {activateTab(name);window.scrollTo(0,tabScrollPositions.get(name)||0);};
  let done = Promise.resolve();
  if (document.startViewTransition && motionOK()) {
    document.documentElement.dataset.tabDirection =
      tabOrder.indexOf(name) >= tabOrder.indexOf(from?.dataset.tab) ? 'forward' : 'back';
    done = document.startViewTransition(update).updateCallbackDone;
  } else update();
  // Slide the indicator from the old tab to the new one.
  const toIndicator = navIndicator(to);
  if (fromRect && fromIndicator && toIndicator && motionOK() && to.animate) {
    const toRect = to.getBoundingClientRect(),
      dx = fromRect.left + fromRect.width / 2 - (toRect.left + toRect.width / 2);
    to.animate(
      [
        { transform: `translateX(${dx}px) scaleX(${fromIndicator.width / toIndicator.width})` },
        { transform: 'none' },
      ],
      { duration: 300, easing: 'cubic-bezier(0.2, 0, 0, 1)', pseudoElement: toIndicator.pseudo },
    );
  }
  return done;
}
document.querySelectorAll('.tab').forEach(button => (button.onclick = () => showTab(button.dataset.tab)));
window.addEventListener('popstate', event => {
  const button = document.querySelector(`.nav-tab[data-tab="${event.state?.tab || 'overview'}"]`);
  if (!button || button.classList.contains('active')) return;
  // A click keeps the tab-change listeners elsewhere in sync without adding a new history entry.
  restoringTab = true;
  button.click();
  restoringTab = false;
});
// Home-screen shortcuts open the app with ?action=…; it runs once the budget is unlocked.
let launchActionPending = new URLSearchParams(location.search).get('action');
{
  const url = new URL(location.href);
  url.searchParams.delete('action');
  url.hash = '';
  history.replaceState({ tab: 'overview' }, '', url);
}
async function runLaunchAction() {
  const action = launchActionPending;
  launchActionPending = null;
  if(!action){let updateState;try{updateState=JSON.parse(sessionStorage.getItem('estuary-update-state')||'null');sessionStorage.removeItem('estuary-update-state');}catch(_){}if(updateState&&tabOrder.includes(updateState.tab)){if(['1','2','5','all'].includes(updateState.chartRange))chartRange=updateState.chartRange;if(['water','electricity','gas'].includes(updateState.billMetric))billMetric=updateState.billMetric;if(/^\d{4}$/.test(updateState.selectedYear||''))selectedYear=updateState.selectedYear;tabScrollPositions.set(updateState.tab,Number(updateState.scroll)||0);await showTab(updateState.tab);render();window.scrollTo(0,Number(updateState.scroll)||0);return;}}
  if (action === 'add-expense') {
    await showTab('overview');
    document.getElementById('addExpense')?.click();
  } else if (action === 'bills') {
    await showTab('months');
    const cell =
      document.querySelector('.monthly-table td.utility-missing input.utility-input') ||
      document.querySelector(`.monthly-table input.utility-input[data-month="${currentMonthKey()}"]`);
    cell?.scrollIntoView({ block: 'center' });
    cell?.focus();
    cell?.select?.();
  }
}
function updateChartControlsSticky() {
  const controls = document.querySelector('#overview .chart-controls');
  if (!controls) return;
  controls.classList.toggle('is-stuck', window.scrollY > 0 && controls.getBoundingClientRect().top <= 0);
}
window.addEventListener('scroll', updateChartControlsSticky, { passive: true });
window.addEventListener('resize', updateChartControlsSticky);
const stickyChartRender = renderCharts;
renderCharts = () => {
  stickyChartRender();
  requestAnimationFrame(updateChartControlsSticky);
};
requestAnimationFrame(updateChartControlsSticky);
function localDateKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
// History lists entries grouped by the budget month they count toward, newest months first.
function expenseKind(entry) {
  if (['Water', 'Electricity', 'Gas'].includes(entry.type)) return 'Bills';
  if (entry.type === 'Groceries') return 'Groceries';
  return entry.category === 'Dining' ? 'Dining' : 'Shopping';
}
function expenseLabel(entry) {
  const kind = expenseKind(entry);
  if (kind === 'Bills') return entry.type;
  if (kind === 'Shopping' && entry.subcategory) return `Shopping · ${entry.subcategory}`;
  return kind === 'Shopping' && !entry.category ? 'Spending' : kind;
}
function setupHistoryFilter() {
  const history = document.getElementById('history'),
    entries = document.getElementById('historyEntries');
  if (!history || document.getElementById('historyFilters')) return;
  const bar = document.createElement('div');
  bar.id = 'historyFilters';
  bar.className = 'history-filters';
  bar.innerHTML = `<input id="historyFilter" class="history-filter" type="search" placeholder="Search comments" aria-label="Search expense comments"><select id="historyKindFilter" aria-label="Filter by type"><option value="">All types</option>${['Groceries', 'Dining', 'Shopping', 'Bills'].map(kind => `<option>${kind}</option>`).join('')}</select><select id="historyMonthFilter" aria-label="Filter by month"></select>`;
  bar.querySelector('#historyFilter').addEventListener('input', event => {
    historyFilter = event.target.value.trim().toLowerCase();
    renderHistory();
  });
  bar.querySelector('#historyKindFilter').addEventListener('change', event => {
    historyKind = event.target.value;
    renderHistory();
  });
  bar.querySelector('#historyMonthFilter').addEventListener('change', event => {
    historyMonth = event.target.value;
    renderHistory();
  });
  history.insertBefore(bar, entries);
  entries.addEventListener('click', event => {
    if (!event.target.closest('[data-history-more]')) return;
    historyRevealFrom = historyMonthsShown;
    historyMonthsShown += 3;
    renderHistory();
    historyRevealFrom = null;
  });
}
// Renders `items` (each with a `month`) as month groups; `row` renders one item, `amount` gives its value.
const historyRowLimits=new Map(),historyWindowGroups=new Map();
let historyWindowFrame=0;
const windowedHistory=typeof ResizeObserver==='function'&&Boolean(window.EstuaryHistoryWindow);
function scheduleHistoryWindows(){if(historyWindowFrame)return;historyWindowFrame=requestAnimationFrame(()=>{historyWindowFrame=0;refreshHistoryWindows();});}
function refreshHistoryWindows(){
 if(!tabVisible('history')||!windowedHistory)return;
 const viewport=window.innerHeight;
 for(const el of document.querySelectorAll('[data-history-window]')){
  const group=historyWindowGroups.get(el.dataset.historyWindow);
  if(!group||!el.getClientRects().length)continue;
  const rows=el.querySelector('[data-window-rows]'),top=el.querySelector('[data-window-top]'),bottom=el.querySelector('[data-window-bottom]');
  if(!rows||!top||!bottom)continue;
  // Measure the previous window before changing its contents.
  let measured=false;
  for(const node of rows.children){const index=Number(node.dataset.windowIndex),height=node.getBoundingClientRect().height+6;if(height>6&&Math.abs(group.heights[index]-height)>1){group.heights[index]=height;measured=true;}}
  if(measured)group.prefix=EstuaryHistoryWindow.prefix(group.heights);
  const rect=el.getBoundingClientRect(),range=EstuaryHistoryWindow.range(group.prefix,-rect.top,viewport);
  const active=document.activeElement?.closest('[data-window-index]');
  if(active&&rows.contains(active)){const n=Number(active.dataset.windowIndex);if(n<range.start||n>=range.end){el.closest('.history-group')?.querySelector('.history-group-head')?.focus({preventScroll:true});}}
  top.style.height=range.top+'px';bottom.style.height=range.bottom+'px';
  if(group.element===el&&group.start===range.start&&group.end===range.end)continue;
  group.element=el;group.start=range.start;group.end=range.end;
  rows.innerHTML=group.items.slice(range.start,range.end).map(group.row).join('');
  [...rows.children].forEach((node,index)=>{node.dataset.windowIndex=String(range.start+index);node.setAttribute('aria-posinset',String(range.start+index+1));node.setAttribute('aria-setsize',String(group.items.length));});
  if(displayMode)applyDisplayMode();
  if(rows.children.length)scheduleHistoryWindows();
 }
}
window.addEventListener('scroll',scheduleHistoryWindows,{passive:true});window.addEventListener('resize',()=>{for(const group of historyWindowGroups.values()){group.heights.fill(86);group.prefix=EstuaryHistoryWindow.prefix(group.heights);}scheduleHistoryWindows();},{passive:true});
document.addEventListener('click',e=>{const b=e.target.closest('[data-history-row-more]');if(!b)return;const id=b.dataset.historyRowMore;historyRowLimits.set(id,(historyRowLimits.get(id)||100)+100);renderHistory();document.querySelector('[data-history-row-more="'+id+'"]')?.focus({preventScroll:true});});
document.addEventListener('click',e=>{const b=e.target.closest('[data-window-page]');if(!b)return;const el=b.closest('.history-group')?.querySelector('[data-history-window]'),g=el&&historyWindowGroups.get(el.dataset.historyWindow);if(!g)return;const index=b.dataset.windowPage==='first'?0:g.items.length-1;window.scrollTo({top:window.scrollY+el.getBoundingClientRect().top+g.prefix[index]-120,behavior:'auto'});scheduleHistoryWindows();});
function historyGroupRows(monthId,items,row){
 if(!windowedHistory||items.length<=100)return items.slice(0,historyRowLimits.get(monthId)||100).map(row).join('')+(items.length>(historyRowLimits.get(monthId)||100)?'<button type="button" class="button ghost" data-history-row-more="'+monthId+'">Show '+Math.min(100,items.length-(historyRowLimits.get(monthId)||100))+' more entries</button>':'');
 const heights=new Float64Array(items.length);heights.fill(86);historyWindowGroups.set(monthId,{items,row,heights,prefix:EstuaryHistoryWindow.prefix(heights),start:-1,end:-1,element:null});
 scheduleHistoryWindows();
 return '<div class="history-window" data-history-window="'+monthId+'" role="list" aria-label="Transaction history, '+items.length+' entries"><div data-window-top aria-hidden="true" style="height:0px"></div><div data-window-rows></div><div data-window-bottom aria-hidden="true" style="height:'+(items.length*86)+'px"></div></div><div class="toolbar history-window-navigation"><button class="button ghost" data-window-page="first" type="button">First entry</button><button class="button ghost" data-window-page="last" type="button">Last entry</button></div>';
}
function historyGroupsHtml(items, row, amount, emptyText, showAll = false) {
  historyWindowGroups.clear();
  if (!items.length) return `<div class="chart-empty">${emptyText}</div>`;
  const groups = new Map();
  items.forEach(item => {
    if (!groups.has(item.month)) groups.set(item.month, []);
    groups.get(item.month).push(item);
  });
  const monthIds = [...groups.keys()].sort((a, b) => b.localeCompare(a));
  const shown = showAll ? monthIds : monthIds.slice(0, historyMonthsShown);
  const html = shown
    .map((monthId, index) => {
      const monthItems = groups.get(monthId);
      const label = data.months.find(month => month.id === monthId)?.label || monthId;
      const sum = monthItems.reduce((total, item) => total + num(amount(item)), 0);
      return `<section class="history-group${historyRevealFrom !== null && index >= historyRevealFrom ? ' history-group-enter' : ''}"><header class="history-group-head" tabindex="-1"><h3>${label}</h3><span>${monthItems.length} ${monthItems.length === 1 ? 'entry' : 'entries'} · <b>${money(sum)}</b></span></header>${historyGroupRows(monthId,monthItems,row)}</section>`;
    })
    .join('');
  const hidden = monthIds.length - shown.length;
  return hidden > 0
    ? `${html}<button type="button" class="button ghost history-more" data-history-more>Show older months (${hidden} more)</button>`
    : html;
}
function renderHistory() {
  setupHistoryFilter();
  const monthFilter = document.getElementById('historyMonthFilter');
  if (monthFilter) {
    const monthIds = [...new Set(data.entries.map(entry => entry.month))].sort((a, b) => b.localeCompare(a));
    if (historyMonth && !monthIds.includes(historyMonth)) historyMonth = '';
    monthFilter.innerHTML = `<option value="">All months</option>${monthIds.map(id => `<option value="${id}">${data.months.find(month => month.id === id)?.label || id}</option>`).join('')}`;
    monthFilter.value = historyMonth;
  }
  const sorted = data.entries
    .filter(
      entry =>
        (!historyFilter ||
          String(entry.comment || '')
            .toLowerCase()
            .includes(historyFilter)) &&
        (!historyKind || expenseKind(entry) === historyKind) &&
        (!historyMonth || entry.month === historyMonth),
    )
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  trackChanges(
    'expense',
    data.entries,
    entry => entry.id,
    entry =>
      [entry.final, entry.month, entry.type, entry.category, entry.subcategory, entry.comment].join('|'),
  );
  historyCount.textContent = `${sorted.length} expense${sorted.length === 1 ? '' : 's'}`;
  const editIcon =
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 20 4.2-1 10.4-10.4a2.1 2.1 0 0 0-3-3L5.2 16 4 20Z"/><path d="m13.9 7.2 3 3"/></svg>',
    deleteIcon =
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6m4-6v6M9 7l.7-3h4.6L15 7m-8 0 1 13h8l1-13"/></svg>';
  const row = entry => {
    const created = new Date(entry.createdAt),
      date = created.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    return `<article class="history-row"${changeHighlight('expense', entry.id)}><div class="history-row-main"><b>${expenseLabel(entry)}</b>${entry.comment ? `<p class="history-row-comment">${escapeHtml(entry.comment)}</p>` : ''}<time datetime="${created.toISOString()}">Entered ${date}</time></div><b class="history-row-amount">${money(entry.final)}</b><div class="history-actions"><button type="button" class="history-icon-button" data-edit-expense="${entry.id}" aria-label="Edit expense">${editIcon}</button><button type="button" class="history-icon-button history-delete" data-delete-expense="${entry.id}" aria-label="Delete expense">${deleteIcon}</button></div></article>`;
  };
  historyEntries.innerHTML = historyGroupsHtml(
    sorted,
    row,
    entry => entry.final,
    'No matching expenses.',
    Boolean(historyMonth),
  );
}
const expenseEditDialog = document.createElement('dialog');
expenseEditDialog.id = 'expenseEditDialog';
expenseEditDialog.className = 'expense-edit-dialog';
expenseEditDialog.innerHTML =
  '<form class="dialog-inner" id="expenseEditForm"><button type="button" class="dialog-close" id="closeExpenseEdit" aria-label="Close expense editor">×</button><h2>Edit expense</h2><div class="dialog-grid"><label>Amount<input id="expenseEditAmount" type="number" inputmode="decimal" required></label><label>Modifier<input id="expenseEditModifier" type="number" min="0.90" max="1" step="0.01" required></label><label>Type<select id="expenseEditType"><option>Spending</option><option>Water</option><option>Electricity</option><option>Gas</option><option>Groceries</option></select></label><label>Month<select id="expenseEditMonth"></select></label><label class="full-row">Comment<textarea id="expenseEditComment" maxlength="500"></textarea></label></div><div class="toolbar modal-actions"><button type="button" class="button ghost" id="cancelExpenseEdit">Cancel</button><button type="submit" class="button primary">Save</button></div></form>';
document.body.append(expenseEditDialog);
let editingExpenseId = '';
const expenseEditAmount = document.getElementById('expenseEditAmount'),
  expenseEditModifier = document.getElementById('expenseEditModifier'),
  expenseEditType = document.getElementById('expenseEditType'),
  expenseEditMonth = document.getElementById('expenseEditMonth'),
  expenseEditComment = document.getElementById('expenseEditComment');
function syncEditedExpense(entry){return queueLedger('expenses',entry);}
function deleteCloudExpense(id){return queueLedger('expenses',null,id);}
function openExpenseEdit(id) {
  const entry = data.entries.find(item => item.id === id);
  if (!entry) return;
  editingExpenseId = id;
  expenseEditAmount.value = round(entry.original);
  expenseEditModifier.value = round(entry.modifier).toFixed(2);
  expenseEditType.value = entry.type;
  expenseEditMonth.innerHTML = data.months
    .map(month => `<option value="${month.id}">${month.label}</option>`)
    .join('');
  expenseEditMonth.value = entry.month;
  expenseEditComment.value = entry.comment || '';
  expenseEditDialog.showModal();
  expenseEditAmount.focus();
}
document.addEventListener('click', event => {
  const edit = event.target.closest('[data-edit-expense]'),
    remove = event.target.closest('[data-delete-expense]');
  if (edit) openExpenseEdit(edit.dataset.editExpense);
  if (remove) {
    const entry = data.entries.find(item => item.id === remove.dataset.deleteExpense);
    if (!entry || !confirm('Delete this expense?')) return;
    const month = data.months.find(item => item.id === entry.month);
    if (month) month[entry.type.toLowerCase()] = round(month[entry.type.toLowerCase()] - entry.final);
    data.entries = data.entries.filter(item => item.id !== entry.id);
    save();
    deleteCloudExpense(entry.id);
    offerFinanceUndo('Expense deleted',()=>{if(data.entries.some(x=>x.id===entry.id))return;const m=data.months.find(x=>x.id===entry.month);if(!m)return;data.entries.unshift(entry);m[entry.type.toLowerCase()]=round(m[entry.type.toLowerCase()]+entry.final);save();queueLedger('expenses',entry);render();});
    collapseThenRender(remove.closest('.history-row'));
  }
});
document.getElementById('closeExpenseEdit').onclick = () => expenseEditDialog.close();
document.getElementById('cancelExpenseEdit').onclick = () => expenseEditDialog.close();
expenseEditDialog.addEventListener('click', event => {
  if (event.target === expenseEditDialog) expenseEditDialog.close();
});
document.getElementById('expenseEditForm').addEventListener('submit', event => {
  event.preventDefault();
  const entry = data.entries.find(item => item.id === editingExpenseId),
    original = num(expenseEditAmount.value),
    modifier = Math.max(0.9, Math.min(1, num(expenseEditModifier.value))),
    type = expenseEditType.value,
    monthId = expenseEditMonth.value;
  if (!entry || original <= 0) return;
  const oldMonth = data.months.find(item => item.id === entry.month),
    newMonth = data.months.find(item => item.id === monthId),
    oldKey = entry.type.toLowerCase(),
    newKey = type.toLowerCase(),
    final = round(original * modifier);
  if (oldMonth) oldMonth[oldKey] = round(oldMonth[oldKey] - entry.final);
  if (newMonth) newMonth[newKey] = round(newMonth[newKey] + final);
  Object.assign(entry, {
    original,
    modifier,
    type,
    month: monthId,
    final,
    comment: expenseEditComment.value.trim().slice(0, 500),
    updatedAt: new Date().toISOString(),
  });
  save();
    syncEditedExpense(entry);
  expenseEditDialog.close();
  render();
});
const meganReminderBanner = document.createElement('aside');
meganReminderBanner.id = 'meganReminderBanner';
meganReminderBanner.className = 'megan-reminder-banner hidden';
meganReminderBanner.setAttribute('role', 'status');
meganReminderBanner.setAttribute('aria-live', 'polite');
meganReminderBanner.innerHTML =
  '<div class="megan-reminder-copy"><b>Megan owes</b><span id="meganReminderText"></span></div><button type="button" class="megan-reminder-dismiss" id="dismissMeganReminder" aria-label="Dismiss Megan owes reminder"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.2 4.2L19 7"/></svg></button>';
document.querySelector('.top-header')?.before(meganReminderBanner);
function maybeShowMeganReminder() {
  const now = new Date(),
    current = currentMonthKey();
  if (data.settings.meganReminderSeen === current) {
    meganReminderBanner.classList.add('hidden');
    return;
  }
  const previous = new Date(now.getFullYear(), now.getMonth() - 1, 1),
    previousId = `${previous.getFullYear()}-${String(previous.getMonth() + 1).padStart(2, '0')}`,
    month = data.months.find(item => item.id === previousId);
  if (!month) {
    meganReminderBanner.classList.add('hidden');
    return;
  }
  document.getElementById('meganReminderText').textContent =
    `For ${month.label}, Megan owes ${money(total(month).megan)}.`;
  meganReminderBanner.dataset.reminderMonth = current;
  meganReminderBanner.classList.remove('hidden');
}
function dismissMeganReminder() {
  const reminderMonth = meganReminderBanner.dataset.reminderMonth || currentMonthKey();
  data.settings.meganReminderSeen = reminderMonth;
  meganReminderBanner.classList.add('hidden');
  save();
  syncSettings();
}
document.getElementById('dismissMeganReminder').onclick = dismissMeganReminder;
function bytesToBase64(bytes) {
  let binary = '';
  bytes.forEach(byte => (binary += String.fromCharCode(byte)));
  return btoa(binary);
}
function base64ToBytes(value) {
  return Uint8Array.from(atob(value), char => char.charCodeAt(0));
}
async function backupKey(password, salt) {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, [
    'deriveKey',
  ]);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 150000, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}
function setupBackupTools() {
  const panel = document.querySelector('#settings .panel.settings');
  if (!panel || document.getElementById('backupSection')) return;
  const section = document.createElement('section');
  section.id = 'backupSection';
  section.className = 'backup-section';
  section.innerHTML =
    '<p class="eyebrow">BACKUP & RESTORE</p><h2>Your encrypted backup</h2><p class="small">Backups are PIN-protected. Save a copy somewhere independent of this device.</p><p class="small" id="manualBackupStatus" role="status"></p><div class="toolbar"><button class="button ghost" type="button" id="downloadBackup">Download backup</button><button class="button ghost" type="button" id="restoreBackup">Restore backup</button><input id="restoreBackupFile" type="file" accept="application/json,.json" class="hidden"></div>';
  panel.append(section);
  document.getElementById('downloadBackup').onclick = () => void downloadBackup().catch(error=>notifyFinance('Backup failed: '+error.message));
  document.getElementById('restoreBackup').onclick = () =>
    document.getElementById('restoreBackupFile').click();
  document.getElementById('restoreBackupFile').addEventListener('change', restoreBackup);
}
// Portable encrypted file format. Verify by decrypting the actual bytes before reporting success.
async function encodePortableBackup(backupData,password){
  if(!password||!crypto.subtle)throw Error('A password and Web Crypto are required');
  const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
  const key=await backupKey(password,salt),plain=new TextEncoder().encode(JSON.stringify({data:backupData,exportedAt:new Date().toISOString()}));
  const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,plain);
  return JSON.stringify({format:'estuary-encrypted-backup',version:1,kdf:'PBKDF2-SHA-256',iterations:150000,salt:bytesToBase64(salt),iv:bytesToBase64(iv),ciphertext:bytesToBase64(new Uint8Array(cipher))});
}
async function decodePortableBackup(payload,password){
  if(!payload||!['estuary-encrypted-backup',legacyPrefix+'-encrypted-backup'].includes(payload.format)||payload.version!==1||payload.kdf!=='PBKDF2-SHA-256'||payload.iterations!==150000)throw Error('Unsupported encrypted backup format');
  const salt=base64ToBytes(payload.salt),iv=base64ToBytes(payload.iv);
  if(salt.length!==16||iv.length!==12)throw Error('Invalid encrypted backup');
  const key=await backupKey(password,salt),plain=await crypto.subtle.decrypt({name:'AES-GCM',iv},key,base64ToBytes(payload.ciphertext));
  const record=JSON.parse(new TextDecoder().decode(plain));if(!Array.isArray(record.data?.months)||!Array.isArray(record.data?.entries))throw Error('Invalid decrypted ledger');
  return record.data;
}
async function downloadBackup(sourceData) {
  if(!financialOwner())throw Error('Authorized sign-in required');
  const historical=sourceData&&Array.isArray(sourceData.months),uid=firebaseUser.uid;
  if(!crypto.subtle){notifyFinance('This browser cannot create encrypted backups.');return false;}
  const password=await financePrompt('Encrypt backup','Choose a four-digit PIN for this backup. You will need it to restore the file. A longer PIN or passphrase provides stronger protection.',{type:'password',recovery:document.body.classList.contains('auth-locked')&&financialOwner()});
  if(!password||firebaseUser?.uid!==uid)return false;
  const snapshot=structuredClone(historical?sourceData:data),encoded=await encodePortableBackup(snapshot,password);
  if(canonical(await decodePortableBackup(JSON.parse(encoded),password))!==canonical(snapshot))throw Error('Backup verification failed');
  if(!financialOwner()||firebaseUser.uid!==uid)return false;
  const blob=new Blob([encoded],{type:'application/json'}),name=`estuary-backup-${localDateKey()}.json`,file=new File([blob],name,{type:'application/json'});
  const download=()=>{
    if(!financialOwner()||firebaseUser.uid!==uid)return false;
    const url=URL.createObjectURL(blob),link=document.createElement('a');
    link.href=url;link.download=name;document.body.append(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),60000);
    return true;
  };
  const transferred=!document.body.classList.contains('auth-locked')&&matchMedia('(pointer: coarse)').matches&&navigator.canShare?.({files:[file]})
    ?await offerBackupShare(file,download,uid):download();
  // A browser download can be initiated but the final destination is not observable.
  // Only a current-ledger export (not an old recovery snapshot) resets the reminder.
  if(transferred&&!historical&&financialOwner()&&firebaseUser.uid===uid)window.dispatchEvent(new Event('estuary-manual-backup-exported'));
  return Boolean(transferred);
}
async function exportPendingRecovery(){
  if(!financialOwner())throw Error('Authorized sign-in required');
  const current=EstuaryStore.current,ledger=structuredClone(current?.data||data);
  // Preserve raw pre-normalization data if initialization was blocked.
  if(financialReady)Object.assign(ledger,structuredClone(data));
  ledger.estuaryRecovery={version:1,exportedAt:new Date().toISOString(),queue:structuredClone(financialQueue),baselines:structuredClone([...remoteBaselines]),confirmed:[...baselineCollections],audit:structuredClone(financialAuditLog),note:'Recovery evidence only. Normal restore does not replay these queued operations.'};
  return downloadBackup(ledger);
}
function offerBackupShare(file,download,uid){
  return new Promise(resolve=>{
    const dialog=document.createElement('dialog');dialog.id='backupShareDialog';dialog.className='backup-share-dialog';
    dialog.innerHTML='<div class="dialog-inner"><h2>Backup ready</h2><p class="small">Share it to Drive, email or another app, or save it to this device.</p><p class="small" role="status" data-backup-share-status></p><div class="toolbar modal-actions"><button type="button" class="button ghost" data-backup-cancel>Cancel</button><button type="button" class="button ghost" data-backup-download>Download</button><button type="button" class="button primary" data-backup-share>Share</button></div></div>';
    document.body.append(dialog);let transferred=false,busy=false;
    const status=dialog.querySelector('[data-backup-share-status]');
    const finish=value=>{transferred=value;dialog.close();};
    dialog.querySelector('[data-backup-cancel]').onclick=()=>finish(false);
    dialog.querySelector('[data-backup-download]').onclick=()=>{try{finish(download());}catch(error){status.textContent=error.message;}};
    dialog.querySelector('[data-backup-share]').onclick=async()=>{
      if(busy||!financialOwner()||firebaseUser.uid!==uid)return;
      busy=true;for(const b of dialog.querySelectorAll('button'))b.disabled=true;
      try{await navigator.share({files:[file],title:'Estuary backup'});finish(financialOwner()&&firebaseUser.uid===uid);}
      catch(error){if(error.name==='AbortError')finish(false);else{status.textContent='Sharing failed. Choose Download or try again.';}}
      finally{busy=false;for(const b of dialog.querySelectorAll('button'))b.disabled=false;}
    };
    dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
    dialog.addEventListener('close',()=>{dialog.remove();resolve(transferred);},{once:true});dialog.showModal();
  });
}
const mergeRestoredLedger=EstuaryLedger.mergeRestoredLedger;
async function restoreBackup(event) {
  const file=event.target.files?.[0];event.target.value='';
  if(!file)return;
  if(!financialOwner()||!financialReady||confirmedFinanceRefs.size!==10||failedFinanceRefs.size||!navigator.onLine||restoringFinance||financialQueue.length||financialDraining||data.todos.some(r=>r.pendingSync)||todoSyncInFlight.size){notifyFinance('Finish cloud synchronization before restoring.');return;}
  try{
    if(file.size>100*1024*1024)throw Error('Backup too large');
    const payload=JSON.parse(await file.text());
    let restored;
    if(payload.format==='estuary-encrypted-backup'||payload.format===legacyPrefix+'-encrypted-backup'){
      const password=await financePrompt('Unlock backup','Enter the PIN or passphrase you used for this backup.',{type:'password'});if(!password)return;
      restored=await decodePortableBackup(payload,password);
    }else restored=payload.data;
    if(!Array.isArray(restored?.months)||!Array.isArray(restored?.entries))throw Error('Invalid backup');
    for(const k of ['months','entries','extraIncome','investments','investmentBalances','accounts','todos']){const list=restored[k];if(Array.isArray(list)){const ids=list.map(r=>r?.id).filter(Boolean);if(new Set(ids).size!==ids.length)throw Error('Duplicate record IDs in '+k+'; restore canceled');}}
    const invalidFields=EstuaryFinance.invalidMoneyFields(restored);if(invalidFields.length)throw Error('Invalid monetary data in backup: '+invalidFields.slice(0,4).join(', ')+'; no changes made');
    const incoming=normalizeAppData(restored);
    const domains=['months','entries','extraIncome','todos','investments','investmentBalances','accounts'];
    for(const domain of domains){
      if(Array.isArray(restored[domain])&&domain!=='todos'&&incoming[domain].length<restored[domain].length)
        throw Error('Invalid or duplicate '+domain+' records; restore canceled to protect your data');
    }
    const mode=await financePrompt('Restore preview',domains.map(k=>k+': '+incoming[k].length).join(' · ')+'. Merge preserves current settings; replace uses backup settings and removes records absent from it.',{options:[['MERGE','Merge records'],['REPLACE','Replace budget']]});
    if(!['MERGE','REPLACE'].includes(mode))return;
    if(!await financeConfirm('Safety backup','Download a PIN-protected safety backup of the current budget first.'))return;
    if(!financialOwner()||confirmedFinanceRefs.size!==10||failedFinanceRefs.size||snapshotBlocked()||data.todos.some(r=>r.pendingSync)||todoSyncInFlight.size)throw Error('Cloud synchronization must finish before making the safety backup');
    const beforeSafety=canonical(data);
    if(!await downloadBackup())return;
    if(!await financeConfirm('Confirm restore','Proceed with '+mode.toLowerCase()+'? Verify the safety backup has been saved independently.'))return;
    const replace=mode==='REPLACE';
    if(!financialOwner()||!navigator.onLine)throw Error('Sign in and connect to restore safely');
    if(financialQueue.length||financialDraining||data.todos.some(r=>r.pendingSync)||todoSyncInFlight.size||confirmedFinanceRefs.size!==10||failedFinanceRefs.size||canonical(data)!==beforeSafety)throw Error('Budget changed or sync is incomplete; create a fresh safety backup before restoring');
    restoringFinance=true;document.querySelector('main.app').inert=true;stopFirebaseListeners();
    const fb=firebaseClient,uid=firebaseUser.uid;
    const mapping={months:'months',entries:'expenses',extraIncome:'extraIncome',todos:'todos',investments:'investments',investmentBalances:'investmentBalances',accounts:'accounts'};
    const operations=[],remoteData={},remoteBefore=new Map();
    for(const domain of domains){
      const collection=mapping[domain],ref=fb.collection(fb.db,'users',uid,collection);
      const snap=await fb.getDocs(ref);
      if(snap.metadata.fromCache||snap.metadata.hasPendingWrites)throw Error('Cloud data not confirmed');
      const records=new Map(snap.docs.filter(doc=>domain!=='todos'||isEstuaryTodoId(doc.id)).map(doc=>[doc.id,doc.data()]));
      const prior=[...remoteBaselines].filter(([key])=>key.startsWith(collection+'/'));
      if(prior.length!==records.size||prior.some(([key,value])=>!equalRecord(value,records.get(key.slice(collection.length+1)))))throw Error('Cloud records changed since the safety backup; retry after synchronization.');
      remoteData[domain]=[...records.values()];for(const [id,value] of records)remoteBefore.set(collection+'/'+id,value);
      for(const item of incoming[domain]){
        const value=domain==='todos'?{...item,pendingSync:false}:item;
        if(JSON.stringify(records.get(item.id))!==JSON.stringify(value))operations.push({id:item.id,collection,value});
        records.delete(item.id);
      }
      if(replace)for(const id of records.keys())operations.push({id,collection,value:null});
    }
    if(!replace){
      const merged=mergeRestoredLedger(normalizeAppData({...remoteData,settings:incoming.settings}),incoming);
      const oldOps=operations.filter(op=>op.collection!=='months');
      operations.length=0;operations.push(...oldOps);
      const remoteMonths=new Map(remoteData.months.map(m=>[m.id,m]));
      for(const month of merged.months)if(JSON.stringify(remoteMonths.get(month.id))!==JSON.stringify(month))operations.push({collection:'months',id:month.id,value:month});
      incoming.months=merged.months;
    }
    const settingsDocs={};for(const name of ['settings','financeNotes','investmentSettings']){const snap=await fb.getDoc(fb.doc(fb.db,'users',uid,'budget',name));if(snap.metadata.fromCache||snap.metadata.hasPendingWrites)throw Error('Cloud settings not confirmed');settingsDocs[name]=snap.exists()?snap.data():null;if(!equalRecord(settingsDocs[name],remoteBaselines.get('budget/'+name)||null))throw Error('Cloud settings changed since the safety backup; retry after synchronization.');remoteBefore.set('budget/'+name,settingsDocs[name]);}
    if(!replace)incoming.settings=mergeRestoreSettings(incoming.settings,settingsDocs);
    const {investmentAccounts,financeNotes,financeNotes2,financeNotes3,financeNotes4,...general}=incoming.settings;
    const timestamp=Date.now();
    operations.push({collection:'budget',id:'settings',value:{settings:general,updatedAt:timestamp}},{collection:'budget',id:'financeNotes',value:{notes:financeNotesValues(incoming.settings),updatedAt:timestamp}},{collection:'budget',id:'investmentSettings',value:{investmentAccounts,updatedAt:timestamp}});
    // Never split a restore into partially committed batches.
    if(firebaseUser?.uid!==uid)throw Error('Account changed');
    await EstuarySeed.restore(operations,remoteBefore,{transaction:fn=>fb.runTransaction(fb.db,tx=>fn({
      read:async(c,id)=>{const snap=await tx.get(fb.doc(fb.db,'users',uid,c,id));return snap.exists()?snap.data():null;},
      write:(c,id,value)=>{if(firebaseUser?.uid!==uid)throw Error('Account changed');const ref=fb.doc(fb.db,'users',uid,c,id);if(value===null)tx.delete(ref);else tx.set(ref,value);}
    }))});
    if(!financialOwner()||firebaseUser.uid!==uid)throw Error('Restore committed, but session changed. Sign in again to refresh from cloud.');
    if(replace)data=incoming;
    else{
      for(const domain of domains){const records=new Map(data[domain].map(r=>[r.id,r]));incoming[domain].forEach(r=>records.set(r.id,r));data[domain]=[...records.values()];}
      data.settings=incoming.settings;
    }
    ensureYear(currentYear);ensureYear(currentYear+1);data.months.sort((a,b)=>a.id.localeCompare(b.id));
    latestLocalSettingsUpdate=latestLocalFinanceNotesUpdate=latestLocalInvestmentSettingsUpdate=timestamp;
    lastSavedFinanceNotes=financeNotesValues(data.settings);
    active=currentMonthKey();const durable=await persistFinanceNow();render();notifyFinance(durable?'Backup restored to Firebase.':'Backup restored to Firebase, but local storage needs attention. Reload after checking the connection.');
  }catch(error){console.error(error);notifyFinance('Restore failed: '+error.message);}
  finally{if(restoringFinance){restoringFinance=false;document.querySelector('main.app').inert=false;if(financialOwner())subscribeFirebase();}}
}
afterRender(() => {
  setupBackupTools();
  maybeShowMeganReminder();
});
render();
function renderUtilityAlert() {
  const alert = document.getElementById('utilityAlert');
  if (!alert) return;
  const names = { water: 'Water', electricity: 'Electricity', gas: 'Gas' },
    missing = ['water', 'electricity', 'gas']
      .map(key => [key, data.months.filter(month => utilityValueMissing(month, key))])
      .filter(([, months]) => months.length);
  alert.classList.toggle('hidden', !missing.length);
  if (!missing.length) {
    alert.textContent = '';
    return;
  }
  alert.textContent = `Utility values still needed — ${missing.map(([key, months]) => `${names[key]}: ${months.map(month => `${monthLabels[Number(month.id.slice(5, 7)) - 1].slice(0, 3)} '${month.id.slice(2, 4)}`).join(', ')}`).join(' · ')}`;
}
afterRender(() => renderUtilityAlert());
async function addCloudExpense(entry,keyName,notes){
  const line=notes!==undefined?notes.split('\n').at(-1):'';
  return queueLedger('expenses',entry,null,line);
}
saveExpense.onclick = () => {
  const original = num(expenseAmount.value),
    modifier = Math.max(0.9, Math.min(1, num(expenseModifier.value)));
  if (original <= 0) return (notice.textContent = 'Enter a positive expense amount.');
  const final = round(original * modifier),
    type = expenseType.value,
    keyName = type.toLowerCase(),
    comment = type === 'Spending' ? expenseComment.value.trim() : '',
    entry = {
      id: crypto.randomUUID(),
      type,
      month: expenseMonth.value,
      original,
      modifier,
      final,
      comment,
      createdAt: new Date().toISOString(),
    },
    month = data.months.find(item => item.id === entry.month);
  month[keyName] = round(month[keyName] + final);
  const notesChanged = original > 200 && comment ? appendExpenseCommentToNotes(month, entry) : false;
  data.entries.unshift(entry);
  addCloudExpense(entry, keyName, notesChanged ? month.notes : undefined);
  active = entry.month;
  save();
  dialog.close();
  expenseAmount.value = '';
  expenseComment.value = '';
  notice.textContent = money(final) + ' added to ' + type.toLowerCase() + '.';
  render();
};
render();

// Water, electricity and gas are entered directly in the Months table.
document.addEventListener('change', event => {
  const field = event.target;
  if (!field.matches?.('.monthly-table input.utility-input')) return;
  const month = data.months.find(item => item.id === field.dataset.month);
  if (!month) return;
  const text = field.value.trim();
  const value = text === '' ? 0 : Number(text);
  if (!Number.isFinite(value) || value < 0) {
    field.value = round(month[field.dataset.key]).toFixed(2);
    return;
  }
  const prior=month[field.dataset.key],fieldName=field.dataset.key,monthId=month.id,next=round(value);
  month[fieldName]=next;
  save();
  syncMonth(month,[fieldName]);
  if(prior!==next)offerFinanceUndo('Utility amount edited',()=>{const m=data.months.find(x=>x.id===monthId);if(!m||m[fieldName]!==next){notifyFinance('Undo refused because this month changed.');return;}m[fieldName]=prior;save();syncMonth(m,[fieldName]);render();});
  // Redraw after focus has moved so Tab/Enter lands on the next cell in the new table.
  setTimeout(() => {
    const next = document.activeElement?.matches?.('.monthly-table input.utility-input')
      ? [document.activeElement.dataset.month, document.activeElement.dataset.key]
      : null;
    render();
    const target =
      next &&
      document.querySelector(
        `.monthly-table input.utility-input[data-month="${next[0]}"][data-key="${next[1]}"]`,
      );
    if (target) {
      target.focus();
      target.select();
    }
  });
});

function utilityValueMissing(month, key) {
  const now = new Date();
  const cutoffDate = new Date(now.getFullYear(), now.getMonth() + (key === 'water' ? -2 : -1), 1);
  const cutoff = `${cutoffDate.getFullYear()}-${String(cutoffDate.getMonth() + 1).padStart(2, '0')}`;
  return month.id <= cutoff && num(month[key]) === 0;
}

(() => {
  const addDialog = document.getElementById('expenseDialog');
  const expenseGrid = addDialog.querySelector('.dialog-grid');
  const amount = document.getElementById('expenseAmount');
  const storedType = document.getElementById('expenseType');
  const modifier = document.getElementById('expenseModifier');
  const month = document.getElementById('expenseMonth');
  const comment = document.getElementById('expenseComment');
  const final = document.getElementById('finalAmount');
  const oldFinal = final.closest('.final');
  const oldComment = document.getElementById('commentField');

  let category = 'Shopping';
  let subcategory = 'Entertainment';

  const amountLabel = document.createElement('label');
  amountLabel.className = 'expense-amount-field';
  amountLabel.append('Amount', amount);
  const finalLabel = document.createElement('label');
  finalLabel.className = 'expense-final-field';
  finalLabel.append('Final amount', final);
  const typeLabel = document.createElement('label');
  typeLabel.className = 'full-row';
  typeLabel.innerHTML =
    '<span>Type</span><div class="option-grid expense-category-options" id="expenseCategoryOptions"><button type="button" class="choice-option" data-category="Groceries">Groceries</button><button type="button" class="choice-option" data-category="Dining">Dining</button><button type="button" class="choice-option selected" data-category="Shopping">Shopping</button></div><div class="expense-suboptions" id="shoppingSuboptions"><span>Shopping type</span><div class="option-grid shopping-suboptions"><button type="button" class="choice-option selected" data-shopping="Entertainment">Entertainment</button><button type="button" class="choice-option" data-shopping="Travel">Travel</button><button type="button" class="choice-option" data-shopping="Health">Health</button><button type="button" class="choice-option" data-shopping="Pets">Pets</button><button type="button" class="choice-option" data-shopping="Misc">Misc</button></div></div>';
  typeLabel.append(storedType);

  const modifierLabel = document.createElement('label');
  modifierLabel.className = 'full-row';
  modifierLabel.innerHTML =
    '<span>CC modifier</span><div class="option-grid modifier-grid" id="newModifierOptions"><button type="button" class="choice-option" data-new-modifier="0.94">94%</button><button type="button" class="choice-option selected" data-new-modifier="0.95">95%</button><button type="button" class="choice-option" data-new-modifier="0.97">97%</button><button type="button" class="choice-option" data-new-modifier="0.98">98%</button><button type="button" class="choice-option" data-new-modifier="0.99">99%</button><button type="button" class="choice-option" data-new-modifier="1">100%</button></div>';
  modifierLabel.append(modifier);
  oldComment.classList.add('full-row');
  expenseGrid.replaceChildren(
    amountLabel,
    finalLabel,
    typeLabel,
    modifierLabel,
    month.closest('label'),
    oldComment,
  );
  oldFinal?.remove();

  const updateFinal = () => {
    final.textContent = money(num(amount.value) * Math.max(0.9, Math.min(1, num(modifier.value))));
  };
  const updateType = () => {
    const shopping = document.getElementById('shoppingSuboptions');
    shopping.classList.toggle('hidden', category !== 'Shopping');
    storedType.value = category === 'Groceries' ? 'Groceries' : 'Spending';
    oldComment.classList.toggle('hidden', storedType.value !== 'Spending');
  };
  document.getElementById('expenseCategoryOptions').addEventListener('click', event => {
    const choice = event.target.closest('[data-category]');
    if (!choice) return;
    category = choice.dataset.category;
    if (category === 'Shopping') subcategory = 'Entertainment';
    document
      .querySelectorAll('[data-category]')
      .forEach(button => button.classList.toggle('selected', button === choice));
    document
      .querySelectorAll('[data-shopping]')
      .forEach((button, index) => button.classList.toggle('selected', index === 0));
    modifier.value = category === 'Dining' ? '0.97' : '0.95';
    document
      .querySelectorAll('[data-new-modifier]')
      .forEach(button => button.classList.toggle('selected', button.dataset.newModifier === modifier.value));
    updateType();
    updateFinal();
  });
  document.getElementById('shoppingSuboptions').addEventListener('click', event => {
    const choice = event.target.closest('[data-shopping]');
    if (!choice) return;
    subcategory = choice.dataset.shopping;
    document
      .querySelectorAll('[data-shopping]')
      .forEach(button => button.classList.toggle('selected', button === choice));
  });
  document.getElementById('newModifierOptions').addEventListener('click', event => {
    const choice = event.target.closest('[data-new-modifier]');
    if (!choice) return;
    modifier.value = choice.dataset.newModifier;
    document
      .querySelectorAll('[data-new-modifier]')
      .forEach(button => button.classList.toggle('selected', button === choice));
    updateFinal();
  });
  amount.addEventListener('input', updateFinal);
  updateType();
  updateFinal();

  saveExpense.onclick = () => {
    const original = num(amount.value);
    const appliedModifier = Math.max(0.9, Math.min(1, num(modifier.value)));
    if (original <= 0) return (notice.textContent = 'Enter a positive expense amount.');
    const finalAmount = round(original * appliedModifier);
    const type = storedType.value;
    const keyName = type.toLowerCase();
    const entryComment = type === 'Spending' ? comment.value.trim() : '';
    const entry = {
      id: crypto.randomUUID(),
      type,
      category,
      subcategory: category === 'Groceries' || category === 'Dining' ? '' : subcategory,
      month: month.value,
      original,
      modifier: appliedModifier,
      final: finalAmount,
      comment: entryComment,
      createdAt: new Date().toISOString(),
    };
    const targetMonth = data.months.find(item => item.id === entry.month);
    targetMonth[keyName] = round(targetMonth[keyName] + finalAmount);
    const notesChanged =
      original > 200 && entryComment ? appendExpenseCommentToNotes(targetMonth, entry) : false;
    data.entries.unshift(entry);
    addCloudExpense(entry, keyName, notesChanged ? targetMonth.notes : undefined);
    offerRecordUndo('Expense added','expenses',null,entry);
    active = entry.month;
    save();
    addDialog.close();
    amount.value = '';
    comment.value = '';
    notice.textContent = money(finalAmount) + ' added to ' + category.toLowerCase() + '.';
    render();
  };
})();

(() => {
  const categoryBarColors = {
    expenses: '#35b9b1',
    groceries: '#efb43b',
    dining: '#78b575',
    spending: '#4d96b7',
  };

  function categoryBarMonths() {
    return data.months
      .filter(month => month.id <= currentMonthKey())
      .slice(-12)
      .map(month => {
        const dining = round(
          data.entries
            .filter(
              entry =>
                entry.month === month.id && entry.category === 'Shopping' && entry.subcategory === 'Dining',
            )
            .reduce((sum, entry) => sum + num(entry.final), 0),
        );
        return {
          ...month,
          expenses: round(
            Math.max(
              0,
              num(data.settings.fixedExpenses) +
                num(data.settings.kevinMortgage) +
                num(month.water) +
                num(month.electricity) +
                num(month.gas) -
                num(month.cashOffset),
            ),
          ),
          groceries: num(month.groceries),
          dining,
          spendingOther: round(Math.max(0, num(month.spending) - dining)),
        };
      });
  }

  function categoryBarsSvg(months) {
    if (!months.length) return '<div class="chart-empty">No monthly data yet.</div>';
    const width = 1040,
      height = 360,
      left = 58,
      right = 20,
      top = 22,
      bottom = 56;
    const plotWidth = width - left - right,
      plotHeight = height - top - bottom;
    const maxValue = Math.max(
      1,
      ...months.flatMap(month => [month.expenses, month.groceries + month.dining, month.spendingOther]),
    );
    const tickStep = Math.max(100, Math.ceil(maxValue / 4 / 100) * 100);
    const topTick = tickStep * 4;
    const y = value => top + plotHeight - (value / topTick) * plotHeight;
    const groupWidth = plotWidth / months.length;
    const barWidth = Math.min(20, Math.max(10, groupWidth * 0.22));
    const foodGap = 2;
    const monthLabel = month =>
      `${monthLabels[Number(month.id.slice(5, 7)) - 1].slice(0, 3)} '${month.id.slice(2, 4)}`;
    const bars = months
      .map((month, index) => {
        const center = left + groupWidth * index + groupWidth / 2;
        const expenseX = center - barWidth * 1.65;
        const foodX = center - barWidth / 2;
        const spendingX = center + barWidth * 0.65;
        const expenseHeight = Math.max(0, top + plotHeight - y(month.expenses));
        const groceryHeight = Math.max(0, top + plotHeight - y(month.groceries));
        const diningHeight = Math.max(0, top + plotHeight - y(month.dining));
        const spendingHeight = Math.max(0, top + plotHeight - y(month.spendingOther));
        const diningY = y(month.groceries + month.dining);
        const groceryY = y(month.groceries);
        const diningBarHeight = Math.max(0, diningHeight - (month.dining && month.groceries ? foodGap : 0));
        return `<g class="category-bar-group"><rect class="category-bar" x="${expenseX}" y="${y(month.expenses)}" width="${barWidth}" height="${expenseHeight}" fill="${categoryBarColors.expenses}"><title>${month.label}\nExpenses: ${money(month.expenses)}</title></rect><rect class="category-bar" x="${foodX}" y="${groceryY}" width="${barWidth}" height="${groceryHeight}" fill="${categoryBarColors.groceries}"><title>${month.label}\nGroceries: ${money(month.groceries)}</title></rect>${month.dining ? `<rect class="category-bar" x="${foodX}" y="${diningY}" width="${barWidth}" height="${diningBarHeight}" fill="${categoryBarColors.dining}"><title>${month.label}\nDining: ${money(month.dining)}</title></rect>` : ''}<rect class="category-bar" x="${spendingX}" y="${y(month.spendingOther)}" width="${barWidth}" height="${spendingHeight}" fill="${categoryBarColors.spending}"><title>${month.label}\nSpending: ${money(month.spendingOther)}</title></rect><text class="chart-axis-label category-bar-month" x="${center}" y="${height - 20}" text-anchor="middle">${monthLabel(month)}</text></g>`;
      })
      .join('');
    const ticks = [0, 1, 2, 3, 4]
      .map(index => {
        const value = tickStep * index;
        return `<g><line class="chart-grid-line" x1="${left}" x2="${width - right}" y1="${y(value)}" y2="${y(value)}"/><text class="chart-axis-label" x="${left - 10}" y="${y(value) + 4}" text-anchor="end">${money(value)}</text></g>`;
      })
      .join('');
    return `<div class="category-bar-viewport"><svg class="category-bar-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Monthly spending by category, with expenses, dining and groceries, and other spending">${ticks}<line class="chart-axis" x1="${left}" x2="${width - right}" y1="${top + plotHeight}" y2="${top + plotHeight}"/>${bars}</svg></div>`;
  }

  function renderCategoryBars() {
    const oldChart = document.getElementById('categoryBarsChart');
    oldChart?.remove();
    const months = categoryBarMonths();
    const chart = document.createElement('article');
    chart.id = 'categoryBarsChart';
    chart.className = 'chart-card category-bars-chart';
    chart.innerHTML = `<div class="chart-card-head"><div><h3>Spending by category</h3><p class="chart-subtitle">Last 12 months</p></div></div>${categoryBarsSvg(months)}<div class="category-bar-legend"><span><i style="background:${categoryBarColors.expenses}"></i>Expenses</span><span><i style="background:${categoryBarColors.groceries}"></i>Groceries</span><span><i style="background:${categoryBarColors.dining}"></i>Dining</span><span><i style="background:${categoryBarColors.spending}"></i>Spending</span></div>`;
    chartArea.append(chart);
  }

  const baseCategoryBarsRender = renderCharts;
  renderCharts = () => {
    baseCategoryBarsRender();
    renderCategoryBars();
  };
  renderCharts();
})();

(() => {
  const uiIcons = {
    edit: '<svg viewBox="0 0 18 18" aria-hidden="true"><path fill-rule="evenodd" clip-rule="evenodd" d="M13.1439.768845C14.169-.256282 15.8311-.256282 16.8562.768845c1.0251 1.025125 1.0251 2.687185 0 3.712305L5.96405 15.3733c-.38306.3831-.83782.6869-1.33832.8942l-3.0702 1.2716c-.42039.1742-.90427.0779-1.22601-.2439-.321739-.3217-.41798-.8056-.243842-1.226l1.271642-3.0698c.2073-.5004.51113-.9551.89415-1.3381L13.1439.768845Z" fill="currentColor"/></svg>',
    trash:
      '<svg viewBox="0 0 19 22" fill="none" aria-hidden="true"><path d="m11.9904 7.75-.3462 9m-4.7884 0-.34615-9M2.02235 4.54057c1.14643-.17313 2.30614-.30572 3.47765-.39625C6.73744 4.0487 7.98803 4 9.25 4s2.512.0487 3.75.14432c1.1715.09053 2.3312.22312 3.4776.39625.342.05164.6828.1069 1.0224.16572m-1.0224-.33144-1.0678 13.88203C15.3196 19.5948 14.3421 20.5 13.1664 20.5H5.33357c-1.17571 0-2.1532-.9052-2.24337-2.0774L2.02235 4.54057M1 4.70629c.33957-.05882.68037-.11408 1.02235-.16572M13 4.14432v-.91613c0-1.17937-.9107-2.16396-2.0894-2.20167C10.3592 1.00889 9.80565 1 9.25 1c-.55565 0-1.10922.00889-1.66058.02652C6.41065 1.06423 5.5 2.04882 5.5 3.22819v.91613" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    overview:
      '<svg viewBox="0 0 21 20" aria-hidden="true"><path d="M9.96967 1.71967c.29293-.29289.76773-.29289 1.06063 0l8.6894 8.68933c.2929.2929.7677.2929 1.0606 0 .2929-.2929.2929-.76776 0-1.06065L12.091.659009c-.8787-.87868-2.30331-.87868-3.18199.000001L.21967 9.34835c-.292893.29289-.292893.76775 0 1.06065.292893.2929.767767.2929 1.06066 0l8.68934-8.68933Z" fill="currentColor"/><path d="m10.5 3.31066 8.159 8.15904c.0297.0297.0601.0584.091.0861v6.1979c0 1.0355-.8395 1.875-1.875 1.875H13.5c-.4142 0-.75-.3358-.75-.75v-4.5c0-.4142-.3358-.75-.75-.75H9c-.41421 0-.75.3358-.75.75v4.5c0 .4142-.33579.75-.75.75H4.125c-1.03553 0-1.875-.8395-1.875-1.875v-6.1979c.03093-.0277.06127-.0564.09099-.0861L10.5 3.31066Z" fill="currentColor"/></svg>',
    months:
      '<svg viewBox="0 0 20 20" aria-hidden="true"><path fill-rule="evenodd" clip-rule="evenodd" d="M4.5 0c.41421 0 .75.335786.75.75v1.5h9V.75C14.25.335786 14.5858 0 15 0s.75.335786.75.75v1.5h.75c1.6569 0 3 1.34315 3 3V16.5c0 1.6569-1.3431 3-3 3H3c-1.65685 0-3-1.3431-3-3V5.25c0-1.65685 1.34315-3 3-3h.75V.75C3.75.335786 4.08579 0 4.5 0ZM18 9c0-.82843-.6716-1.5-1.5-1.5H3c-.82843 0-1.5.67157-1.5 1.5v7.5c0 .8284.67157 1.5 1.5 1.5h13.5c.8284 0 1.5-.6716 1.5-1.5V9Z" fill="currentColor"/></svg>',
    history:
      '<svg viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M10 4v6h4.5M19 10c0 4.9706-4.0294 9-9 9s-9-4.0294-9-9 4.0294-9 9-9 9 4.0294 9 9Z" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    settings:
      '<svg viewBox="0 0 28 28" aria-hidden="true"><path fill-rule="evenodd" clip-rule="evenodd" d="M12.9132 0c-.5172 0-.9491.394386-.9959.909465l-.3071 3.377875c-.9831.24107-1.9091.6275-2.7539 1.13521L5.92316 2.97826c-.39733-.33111-.98158-.30461-1.3473.06111L3.03892 4.57632c-.36572.36571-.39222.94996-.06112 1.34729l2.4444 2.93328c-.50754.84467-.89385 1.77051-1.13486 2.75331l-3.377875.3071C.394386 11.9641 0 12.396 0 12.9132v2.1736c0 .5172.394385.9491.909464.9959l3.377876.3071c.24107.9831.6275 1.9091 1.13521 2.7539l-2.4444 2.9331c-.33111.3974-.30461.9816.06111 1.3473l1.53695 1.537c.36572.3657.94996.3922 1.34729.0611l2.93328-2.4444c.84467.5075 1.77051.8938 2.75331 1.1349l.3071 3.3778c.0468.5151.4787.9095.9959.9095h2.1736c.5172 0 .9491-.3944.9959-.9095l.3071-3.3778c.9828-.2411 1.9086-.6274 2.7533-1.1349l2.9333 2.4444c.3973.3311.9816.3046 1.3473-.0611l1.5369-1.537c.3657-.3657.3922-.9499.0611-1.3473l-2.4443-2.9331c.5078-.8448.8942-1.7708 1.1353-2.7539l3.3778-.3071c.5151-.0468.9095-.4787.9095-.9959v-2.1736c0-.5172-.3944-.9491-.9095-.9959l-3.3778-.3071c-.2411-.9828-.6275-1.90864-1.1353-2.75331l2.4443-2.93328c.3311-.39733.3046-.98158-.0611-1.34729l-1.5369-1.53695c-.3657-.36572-.95-.39222-1.3473-.06111l-2.9333 2.44429c-.8447-.50771-1.7705-.89414-2.7533-1.13521l-.3071-3.377875C16.0359.394385 15.604 0 15.0868 0h-2.1736ZM14 10c-2.2091 0-4 1.7909-4 4s1.7909 4 4 4 4-1.7909 4-4-1.7909-4-4-4Z" fill="currentColor"/></svg>',
    notes:
      '<svg viewBox="0 0 14 14" aria-hidden="true"><path d="M14 9.87831V1.5C14 .671562 13.3284 0 12.5 0h-11C.671562 0 0 .671562 0 1.5v10.9996c0 .8285.671562 1.5 1.5 1.5h8.37869c.39781 0 .77931-.158 1.06061-.4393l2.6214-2.6213C13.842 10.6577 14 10.2761 14 9.87831ZM10 12.3783V9.99963h2.3787L10 12.3783ZM12.5 1.5v6.99963H9.25c-.41422 0-.75.33578-.75.75v3.24997H1.5V1.5h11Z" fill="currentColor"/></svg>',
  };

  function applySvgIcons() {
    document.querySelectorAll('.nav-tab').forEach(tab => {
      const icon = tab.querySelector('.nav-icon');
      if (icon && uiIcons[tab.dataset.tab]) icon.innerHTML = uiIcons[tab.dataset.tab];
    });
    document.querySelectorAll('.notes-button').forEach(button => {
      button.innerHTML = uiIcons.notes;
    });
    document.querySelectorAll('.history-icon-button[data-edit-expense]').forEach(button => {
      button.innerHTML = uiIcons.edit;
    });
    document.querySelectorAll('.history-icon-button[data-delete-expense]').forEach(button => {
      button.innerHTML = uiIcons.trash;
    });
  }

  const iconsHistoryRender = renderHistory;
  renderHistory = () => {
    iconsHistoryRender();
    applySvgIcons();
  };
  afterRender(applySvgIcons);
  applySvgIcons();
})();

// sw.js is network-first: the latest files load whenever online, and the last copies are used only
// offline, so the app opens without a connection but never serves a stale release while online.
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

(() => {
  const notesSvg =
    '<svg viewBox="0 0 14 14" aria-hidden="true"><path d="M14 9.87831V1.5C14 .671562 13.3284 0 12.5 0h-11C.671562 0 0 .671562 0 1.5v10.9996c0 .8285.671562 1.5 1.5 1.5h8.37869c.39781 0 .77931-.158 1.06061-.4393l2.6214-2.6213C13.842 10.6577 14 10.2761 14 9.87831ZM10 12.3783V9.99963h2.3787L10 12.3783ZM12.5 1.5v6.99963H9.25c-.41422 0-.75.33578-.75.75v3.24997H1.5V1.5h11Z" fill="currentColor"/></svg>';
  const applyMonthNotesIcons = () => {
    document.querySelectorAll('.monthly-table .notes-button').forEach(button => {
      if (button.dataset.notesSvgApplied) return;
      button.innerHTML = notesSvg;
      button.dataset.notesSvgApplied = 'true';
    });
  };

  // Capture this before any legacy handlers so the Notes modal always opens.
  document.addEventListener(
    'click',
    event => {
      const button = event.target.closest?.('.monthly-table [data-notes-month]');
      if (!button) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      openNotes(button.dataset.notesMonth);
    },
    true,
  );

  const monthsSection = document.getElementById('months');
  if (monthsSection) {
    new MutationObserver(applyMonthNotesIcons).observe(monthsSection, { childList: true, subtree: true });
  }
  applyMonthNotesIcons();
})();

(() => {
  const removeLabelText = field => {
    if (!field) return;
    [...field.childNodes].filter(node => node.nodeType === Node.TEXT_NODE).forEach(node => node.remove());
  };
  const amountField = document.querySelector('#expenseDialog .expense-amount-field');
  const finalField = document.querySelector('#expenseDialog .expense-final-field');
  const typeField = document.getElementById('expenseCategoryOptions')?.closest('label');
  const monthField = document.getElementById('expenseMonth')?.closest('label');
  const commentField = document.getElementById('commentField');
  removeLabelText(amountField);
  removeLabelText(monthField);
  removeLabelText(commentField);
  typeField?.querySelector(':scope > span')?.remove();
  document.querySelector('#shoppingSuboptions > span')?.remove();
  const amount = document.getElementById('expenseAmount');
  if (amount) {
    amount.placeholder = '0.00';
    amount.setAttribute('aria-label', 'Amount');
  }
  if (finalField) {
    const text = [...finalField.childNodes].find(node => node.nodeType === Node.TEXT_NODE);
    if (text) text.nodeValue = 'Final amount';
  }
})();

(() => {
  const editDialog = document.getElementById('expenseEditDialog');
  if (!editDialog) return;
  editDialog.innerHTML = `<form class="dialog-inner" id="expenseEditForm"><button type="button" class="dialog-close" id="closeExpenseEdit" aria-label="Close expense editor">×</button><h2>Edit expense</h2><div class="dialog-grid"><label class="expense-amount-field"><input id="expenseEditAmount" inputmode="decimal" placeholder="0.00" aria-label="Amount" required></label><label class="expense-final-field">Final amount<strong id="expenseEditFinal">$0.00</strong></label><label class="full-row"><div class="option-grid expense-category-options" id="expenseEditCategoryOptions"><button type="button" class="choice-option" data-edit-category="Groceries">Groceries</button><button type="button" class="choice-option" data-edit-category="Dining">Dining</button><button type="button" class="choice-option" data-edit-category="Shopping">Shopping</button><button type="button" class="choice-option" data-edit-category="Bills">Bills</button></div><div class="expense-suboptions hidden" id="expenseEditBillSuboptions"><span>Bill type</span><div class="option-grid"><button type="button" class="choice-option" data-edit-bill="Water">Water</button><button type="button" class="choice-option" data-edit-bill="Electricity">Electricity</button><button type="button" class="choice-option" data-edit-bill="Gas">Gas</button></div></div><div class="expense-suboptions" id="expenseEditShoppingSuboptions"><div class="option-grid shopping-suboptions"><button type="button" class="choice-option" data-edit-shopping="Entertainment">Entertainment</button><button type="button" class="choice-option" data-edit-shopping="Travel">Travel</button><button type="button" class="choice-option" data-edit-shopping="Health">Health</button><button type="button" class="choice-option" data-edit-shopping="Pets">Pets</button><button type="button" class="choice-option" data-edit-shopping="Misc">Misc</button></div></div><input id="expenseEditType" type="hidden"></label><label class="full-row"><span>CC modifier</span><div class="option-grid modifier-grid" id="expenseEditModifierOptions"><button type="button" class="choice-option" data-edit-modifier="0.94">94%</button><button type="button" class="choice-option" data-edit-modifier="0.95">95%</button><button type="button" class="choice-option" data-edit-modifier="0.97">97%</button><button type="button" class="choice-option" data-edit-modifier="0.98">98%</button><button type="button" class="choice-option" data-edit-modifier="0.99">99%</button><button type="button" class="choice-option" data-edit-modifier="1">100%</button></div><input id="expenseEditModifier" type="hidden"></label><label class="full-row expense-edit-month-field"><select id="expenseEditMonth" aria-label="Month"></select></label><label class="full-row" id="expenseEditCommentField"><textarea id="expenseEditComment" maxlength="500" placeholder="What was this for?"></textarea></label></div><div class="toolbar modal-actions"><button type="button" class="button ghost" id="cancelExpenseEdit">Cancel</button><button type="submit" class="button primary">Edit expense</button></div></form>`;

  const form = document.getElementById('expenseEditForm');
  const amount = document.getElementById('expenseEditAmount');
  const modifier = document.getElementById('expenseEditModifier');
  const type = document.getElementById('expenseEditType');
  const month = document.getElementById('expenseEditMonth');
  const comment = document.getElementById('expenseEditComment');
  const final = document.getElementById('expenseEditFinal');
  const commentField = document.getElementById('expenseEditCommentField');
  let editingId = '';
  let category = 'Shopping';
  let subcategory = 'Entertainment';

  const autosize = field => {
    field.style.height = '48px';
    field.style.height = `${Math.max(48, field.scrollHeight)}px`;
  };
  const updateFinal = () => {
    final.textContent = money(num(amount.value) * Math.max(0.9, Math.min(1, num(modifier.value))));
  };
  const updateType = () => {
    document.getElementById('expenseEditBillSuboptions').classList.toggle('hidden', category !== 'Bills');
    document
      .getElementById('expenseEditShoppingSuboptions')
      .classList.toggle('hidden', category !== 'Shopping');
    type.value = category === 'Groceries' ? 'Groceries' : category === 'Bills' ? subcategory : 'Spending';
    commentField.classList.toggle('hidden', type.value !== 'Spending');
  };
  const selectButtons = (selector, value) =>
    document
      .querySelectorAll(selector)
      .forEach(button =>
        button.classList.toggle(
          'selected',
          button.dataset.editCategory === value ||
            button.dataset.editBill === value ||
            button.dataset.editShopping === value ||
            button.dataset.editModifier === String(value),
        ),
      );
  const setCategory = (nextCategory, nextSubcategory) => {
    category = nextCategory;
    subcategory =
      nextSubcategory || (category === 'Bills' ? 'Water' : category === 'Shopping' ? 'Entertainment' : '');
    selectButtons('[data-edit-category]', category);
    selectButtons('[data-edit-bill]', category === 'Bills' ? subcategory : '');
    selectButtons('[data-edit-shopping]', category === 'Shopping' ? subcategory : '');
    updateType();
  };
  const loadEntry = entry => {
    editingId = entry.id;
    const inferredCategory =
      entry.category ||
      (entry.type === 'Groceries'
        ? 'Groceries'
        : ['Water', 'Electricity', 'Gas'].includes(entry.type)
          ? 'Bills'
          : 'Shopping');
    const inferredSubcategory =
      entry.subcategory ||
      (inferredCategory === 'Bills' ? entry.type : inferredCategory === 'Shopping' ? 'Entertainment' : '');
    amount.value = round(entry.original);
    modifier.value = round(entry.modifier).toFixed(2);
    month.innerHTML = data.months.map(item => `<option value="${item.id}">${item.label}</option>`).join('');
    month.value = entry.month;
    comment.value = entry.comment || '';
    setCategory(inferredCategory, inferredSubcategory);
    selectButtons('[data-edit-modifier]', Number(modifier.value));
    updateFinal();
    autosize(comment);
    editDialog.showModal();
    amount.focus();
  };

  document.getElementById('expenseEditCategoryOptions').addEventListener('click', event => {
    const button = event.target.closest('[data-edit-category]');
    if (button) setCategory(button.dataset.editCategory);
  });
  document.getElementById('expenseEditBillSuboptions').addEventListener('click', event => {
    const button = event.target.closest('[data-edit-bill]');
    if (button) setCategory('Bills', button.dataset.editBill);
  });
  document.getElementById('expenseEditShoppingSuboptions').addEventListener('click', event => {
    const button = event.target.closest('[data-edit-shopping]');
    if (button) setCategory('Shopping', button.dataset.editShopping);
  });
  document.getElementById('expenseEditModifierOptions').addEventListener('click', event => {
    const button = event.target.closest('[data-edit-modifier]');
    if (!button) return;
    modifier.value = button.dataset.editModifier;
    selectButtons('[data-edit-modifier]', Number(modifier.value));
    updateFinal();
  });
  amount.addEventListener('input', updateFinal);
  comment.addEventListener('input', () => autosize(comment));
  document.getElementById('closeExpenseEdit').onclick = () => editDialog.close();
  document.getElementById('cancelExpenseEdit').onclick = () => editDialog.close();
  editDialog.addEventListener('click', event => {
    if (event.target === editDialog) editDialog.close();
  });
  document.addEventListener(
    'click',
    event => {
      const button = event.target.closest?.('[data-edit-expense]');
      if (!button) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const entry = data.entries.find(item => item.id === button.dataset.editExpense);
      if (entry) loadEntry(entry);
    },
    true,
  );
  form.addEventListener('submit', event => {
    event.preventDefault();
    const entry = data.entries.find(item => item.id === editingId);
    const original = num(amount.value);
    const appliedModifier = Math.max(0.9, Math.min(1, num(modifier.value)));
    if (!entry || original <= 0) return;
    const beforeEdit=structuredClone(entry);
    const oldMonth = data.months.find(item => item.id === entry.month);
    const newMonth = data.months.find(item => item.id === month.value);
    const oldKey = entry.type.toLowerCase();
    const newType = type.value;
    const newKey = newType.toLowerCase();
    const newFinal = round(original * appliedModifier);
    if (oldMonth) oldMonth[oldKey] = round(oldMonth[oldKey] - entry.final);
    if (newMonth) newMonth[newKey] = round(newMonth[newKey] + newFinal);
    Object.assign(entry, {
      original,
      modifier: appliedModifier,
      type: newType,
      category,
      subcategory: category === 'Groceries' || category === 'Dining' ? '' : subcategory,
      month: month.value,
      final: newFinal,
      comment: newType === 'Spending' ? comment.value.trim().slice(0, 500) : '',
      updatedAt: new Date().toISOString(),
    });
    save();
        syncEditedExpense(entry);
    offerRecordUndo('Expense edited','expenses',beforeEdit,entry);
    editDialog.close();
    render();
  });
  document.querySelectorAll('#expenseDialog textarea, #expenseEditDialog textarea').forEach(field => {
    field.addEventListener('input', () => autosize(field));
    autosize(field);
  });
  renderHistory();
})();

(() => {
  const actionEditSvg =
    '<svg viewBox="0 0 21 21" aria-hidden="true"><path d="M20.2312.768845c-1.0252-1.025127-2.6872-1.025127-3.7123 0L15.3617 1.926 19.074 5.63831l1.1572-1.15715c1.0251-1.02513 1.0251-2.68719 0-3.712315Z" fill="currentColor"/><path d="m18.0134 6.69897-3.7124-3.71231L2.15021 15.1375c-.61679.6168-1.07018 1.3775-1.319198 2.2135l-.79978 2.6849c-.07862.2639-.00627.5497.188456.7444.19473.1948.48052.2671.74445.1885l2.68489-.7998c.83597-.249 1.59672-.7024 2.21351-1.3192L18.0134 6.69897Z" fill="currentColor"/></svg>';
  const decorateEditIcons = () =>
    document.querySelectorAll('.history-icon-button[data-edit-expense]').forEach(button => {
      button.innerHTML = actionEditSvg;
    });
  const editedHistoryRender = renderHistory;
  renderHistory = () => {
    editedHistoryRender();
    decorateEditIcons();
  };

  categoryBarMonths = function () {
    return chartMonths().map(month => {
      const dining = round(
        data.entries
          .filter(
            entry =>
              entry.month === month.id && entry.category === 'Shopping' && entry.subcategory === 'Dining',
          )
          .reduce((sum, entry) => sum + num(entry.final), 0),
      );
      return {
        ...month,
        expenses: round(
          Math.max(
            0,
            num(data.settings.fixedExpenses) +
              num(data.settings.kevinMortgage) +
              num(month.water) +
              num(month.electricity) +
              num(month.gas) -
              num(month.cashOffset),
          ),
        ),
        groceries: num(month.groceries),
        dining,
        spendingOther: round(Math.max(0, num(month.spending) - dining)),
      };
    });
  };
  const oneYearChartRender = renderCharts;
  renderCharts = () => {
    oneYearChartRender();
    const tabs = document.querySelector('#chartArea .chart-tabs');
    if (tabs && !tabs.querySelector('[data-chart-range="1"]')) {
      const button = document.createElement('button');
      button.dataset.chartRange = '1';
      button.textContent = '1 yr';
      tabs.prepend(button);
    }
    const oneYearButton = tabs?.querySelector('[data-chart-range="1"]');
    if (oneYearButton) oneYearButton.classList.toggle('selected', chartRange === '1');
    const subtitle = document.querySelector('#categoryBarsChart .chart-subtitle');
    if (subtitle)
      subtitle.textContent =
        chartRange === 'all' ? 'All time' : `${chartRange} year${chartRange === '1' ? '' : 's'}`;
  };
  renderCharts();
  renderHistory();
})();

(() => {
  let authorizedSession = false;
  const gate = document.createElement('main');
  gate.id = 'authGate';
  gate.innerHTML =
    '<section class="auth-card" aria-labelledby="authGateTitle"><h1 id="authGateTitle">Estuary</h1><p>Sign in with your authorized Google account to view your private budget.</p><button class="button primary" id="authGateSignIn">Sign in with Google</button><p id="authGateStatus" aria-live="polite">Checking sign-in…</p></section>';
  document.body.append(gate);

  const gateStatus = message => {
    const status = document.getElementById('authGateStatus');
    if (status) status.textContent = message;
  };
  const lockBudget = message => {
    authorizedSession = false;
    const exportButton=document.getElementById('gateRecoveryExport');if(exportButton)exportButton.hidden=true;
    document.body.classList.add('auth-locked');
    document.querySelectorAll('dialog[open]').forEach(dialog => dialog.close());
    gateStatus(message || 'Sign in with Google to continue.');
  };
  const unlockBudget = () => {
    authorizedSession = true;
    document.body.classList.remove('auth-locked');
  };

  document.getElementById('authGateSignIn').onclick = async () => {
    gateStatus('Opening Google sign-in…');
    await signInFirebase();
  };

  beforeRender(() => {
    if (!authorizedSession) return false;
  });

  const firebaseUserHandler = onFirebaseUser;
  onFirebaseUser = async user => {
    const isOwner = user?.uid === ownerUid;
    if (!isOwner)
      lockBudget(
        user ? 'This Google account is not authorized for Estuary.' : 'Sign in with Google to continue.',
      );
    await firebaseUserHandler(user);
    if (isOwner && firebaseUser?.uid === ownerUid && financialReady) {
      unlockBudget();
      render();
      runLaunchAction();
    } else if(isOwner) {lockBudget(initialImportError||'Initial synchronization failed. Reconnect and reload; your stored data has not been discarded.');if(financialOwner()&&EstuaryStore.current){const gate=document.getElementById('authGate');let exportButton=document.getElementById('gateRecoveryExport');if(!exportButton){exportButton=document.createElement('button');exportButton.id='gateRecoveryExport';exportButton.className='button ghost';exportButton.textContent='Export encrypted recovery data';exportButton.onclick=()=>void exportPendingRecovery().catch(error=>gateStatus(error.message));gate.querySelector('section').append(exportButton);}exportButton.hidden=false;}}
  };

  lockBudget('Checking sign-in…');
})();

(() => {
  const title = document.querySelector('.top-header h1');
  if (title) {
    const brand = document.createElement('div');
    brand.className = 'brand-mark';
    brand.innerHTML = '<img src="app-icon.png?v=9" width="40" height="40" alt="Estuary">';
    title.replaceWith(brand);
  }
  document.querySelector('#expenseEditCategoryOptions [data-edit-category="Bills"]')?.remove();
})();

(() => {
  // Light is the default only for devices that have not explicitly chosen a theme.
  if (!localStorage.getItem(localKeys.theme)) applyTheme('light');

  const categoryPalette = { groceries: '#efb43b', dining: '#78b575', spending: '#4d96b7' };
  const categoryMonths = () =>
    chartMonths().map(month => {
      const dining = round(
        data.entries
          .filter(
            entry =>
              entry.month === month.id && entry.category === 'Shopping' && entry.subcategory === 'Dining',
          )
          .reduce((sum, entry) => sum + num(entry.final), 0),
      );
      return {
        ...month,
        groceries: num(month.groceries),
        dining,
        spendingOther: round(Math.max(0, num(month.spending) - dining)),
      };
    });
  const renderCategoryBarsWithoutExpenses = () => {
    document.getElementById('categoryBarsChart')?.remove();
    const months = categoryMonths();
    const chart = document.createElement('article');
    chart.id = 'categoryBarsChart';
    chart.className = 'chart-card category-bars-chart';
    if (!months.length) {
      chart.innerHTML =
        '<div class="chart-card-head"><div><h3>Spending by category</h3></div></div><div class="chart-empty">No monthly data yet.</div>';
      chartArea.append(chart);
      return;
    }
    const width = 1040,
      height = 360,
      left = 58,
      right = 20,
      top = 22,
      bottom = 56,
      plotWidth = width - left - right,
      plotHeight = height - top - bottom,
      maxValue = Math.max(
        1,
        ...months.flatMap(month => [month.groceries + month.dining, month.spendingOther]),
      ),
      tickStep = Math.max(100, Math.ceil(maxValue / 4 / 100) * 100),
      topTick = tickStep * 4,
      y = value => top + plotHeight - (value / topTick) * plotHeight,
      groupWidth = plotWidth / months.length,
      barWidth = Math.min(28, Math.max(12, groupWidth * 0.3)),
      foodGap = 2,
      monthLabel = month => ({
        name: monthLabels[Number(month.id.slice(5, 7)) - 1].slice(0, 3),
        year: month.id.slice(2, 4),
      });
    const bars = months
      .map((month, index) => {
        const center = left + groupWidth * index + groupWidth / 2,
          foodX = center - barWidth - 3,
          spendingX = center + 3,
          groceryY = y(month.groceries),
          diningY = y(month.groceries + month.dining),
          groceryHeight = Math.max(0, top + plotHeight - groceryY),
          diningHeight = Math.max(0, top + plotHeight - diningY),
          spendingHeight = Math.max(0, top + plotHeight - y(month.spendingOther)),
          diningBarHeight = Math.max(0, diningHeight - (month.dining && month.groceries ? foodGap : 0)),
          label = monthLabel(month);
        return `<g class="category-bar-group"><rect class="category-bar" x="${foodX}" y="${groceryY}" width="${barWidth}" height="${groceryHeight}" fill="${categoryPalette.groceries}"><title>${month.label}\nGroceries: ${money(month.groceries)}</title></rect>${month.dining ? `<rect class="category-bar" x="${foodX}" y="${diningY}" width="${barWidth}" height="${diningBarHeight}" fill="${categoryPalette.dining}"><title>${month.label}\nDining: ${money(month.dining)}</title></rect>` : ''}<rect class="category-bar" x="${spendingX}" y="${y(month.spendingOther)}" width="${barWidth}" height="${spendingHeight}" fill="${categoryPalette.spending}"><title>${month.label}\nSpending: ${money(month.spendingOther)}</title></rect><text class="chart-axis-label category-bar-month" x="${center}" y="${height - 31}" text-anchor="middle"><tspan x="${center}">${label.name}</tspan><tspan x="${center}" dy="13">${label.year}</tspan></text></g>`;
      })
      .join('');
    const ticks = [0, 1, 2, 3, 4]
      .map(index => {
        const value = tickStep * index;
        return `<g><line class="chart-grid-line" x1="${left}" x2="${width - right}" y1="${y(value)}" y2="${y(value)}"/><text class="chart-axis-label" x="${left - 10}" y="${y(value) + 4}" text-anchor="end">${money(value)}</text></g>`;
      })
      .join('');
    chart.innerHTML = `<div class="chart-card-head"><div><h3>Spending by category</h3><p class="chart-subtitle">${chartRange === 'all' ? 'All time' : `${chartRange} year${chartRange === '1' ? '' : 's'}`}</p></div></div><div class="category-bar-viewport"><svg class="category-bar-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Monthly spending by category, with dining and groceries, and other spending">${ticks}<line class="chart-axis" x1="${left}" x2="${width - right}" y1="${top + plotHeight}" y2="${top + plotHeight}"/>${bars}</svg></div><div class="category-bar-legend"><span><i style="background:${categoryPalette.groceries}"></i>Groceries</span><span><i style="background:${categoryPalette.dining}"></i>Dining</span><span><i style="background:${categoryPalette.spending}"></i>Spending</span></div>`;
    chartArea.append(chart);
  };
  const priorChartRender = renderCharts;
  renderCharts = () => {
    priorChartRender();
    renderCategoryBarsWithoutExpenses();
  };

  let fixedItemsNeedSync = false;
  const fixedItemTotal = () =>
    round((data.settings.fixedExpenseItems || []).reduce((sum, item) => sum + num(item.amount), 0));
  const normalizeFixedItems = () => {
    if (!Array.isArray(data.settings.fixedExpenseItems) || !data.settings.fixedExpenseItems.length) {
      data.settings.fixedExpenseItems = [
        {
          id: 'base-fixed-expense',
          label: 'Fixed monthly expenses',
          amount: num(data.settings.fixedExpenses),
        },
      ];
      fixedItemsNeedSync = true;
    }
    data.settings.fixedExpenseItems = data.settings.fixedExpenseItems.map((item, index) => ({
      id: item.id || `fixed-${index}`,
      label: String(item.label || 'Expense'),
      amount: num(item.amount),
    }));
    data.settings.fixedExpenses = fixedItemTotal();
  };
  const setupExpenseSettingsTabs = () => {
    const settingsPanel = document.querySelector('#settings .panel.settings');
    const fixedInput = document.querySelector('[data-setting="fixedExpenses"]');
    if (!settingsPanel || !fixedInput) return;
    let mortgageInput = document.querySelector('[data-setting="mortgagePayment"]');
    if (!mortgageInput) {
      const mortgageField = document.createElement('label');
      mortgageField.append('Mortgage Payment');
      mortgageInput = document.createElement('input');
      mortgageInput.type = 'number';
      mortgageInput.inputMode = 'decimal';
      mortgageInput.dataset.setting = 'mortgagePayment';
      mortgageField.append(mortgageInput);
      fixedInput.closest('label')?.before(mortgageField);
    }
    let financeNotesInputs = [...document.querySelectorAll('[data-finance-notes]')];
    if (!financeNotesInputs.length) {
      const notesField = document.createElement('label');
      notesField.className = 'finance-notes-field';
      notesField.append('Notes');
      const notesGrid = document.createElement('div');
      notesGrid.className = 'finance-notes-grid';
      financeNotesInputs = financeNotesKeys.map((key, index) => {
        const input = document.createElement('textarea');
        input.dataset.financeNotes = String(index);
        input.maxLength = 5000;
        input.placeholder = `Note ${index + 1}`;
        input.setAttribute('aria-label', `Finance note ${index + 1}`);
        input.value = data.settings[key] || '';
        const resizeToContent = () => {
          input.style.height = 'auto';
          input.style.height = `${input.scrollHeight}px`;
        };
        input._resizeToContent = resizeToContent;
        input.addEventListener('input', resizeToContent);
        window.addEventListener('resize', resizeToContent);
        notesGrid.append(input);
        return input;
      });
      notesField.append(notesGrid);
      const notesActions = document.createElement('div');
      notesActions.className = 'finance-notes-actions';
      const notesSaveButton = document.createElement('button');
      notesSaveButton.type = 'button';
      notesSaveButton.className = 'button primary';
      notesSaveButton.textContent = 'Save Notes';
      notesSaveButton.addEventListener('click', async () => {
        const notes = financeNotesInputs.map(input => safeText(input.value, 5000));
        const clearedNotes = notes.filter(
          (note, index) => !String(note).trim() && String(lastSavedFinanceNotes[index] || '').trim(),
        ).length;
        if (
          clearedNotes &&
          !window.confirm(
            clearedNotes === 1
              ? 'Clear this saved Finance Note?'
              : `Clear these ${clearedNotes} saved Finance Notes?`,
          )
        )
          return;
        setFinanceNotesValues(notes);
        save();
        notesSaveButton.disabled = true;
        notesSaveButton.textContent = 'Saving…';
        const synced = await syncFinanceNotes();
        notesSaveButton.textContent = synced || !firebaseUser ? 'Saved' : 'Saved locally';
        window.setTimeout(() => {
          notesSaveButton.disabled = false;
          notesSaveButton.textContent = 'Save Notes';
        }, 1500);
      });
      notesActions.append(notesSaveButton);
      notesField.append(notesActions);
      fixedInput.closest('label')?.before(notesField);
      requestAnimationFrame(() => financeNotesInputs.forEach(input => input._resizeToContent?.()));
    }
    normalizeFixedItems();
    if (fixedItemsNeedSync && firebaseUser && firebaseSettingsReady) {
      save();
      syncSettings();
      fixedItemsNeedSync = false;
    }
    let host = document.getElementById('expenseSettingsTabs');
    if (!host) {
      const fields = ['mortgagePayment', 'meganR1', 'meganR2', 'kevinMortgage', 'fixedExpenses', 'foodShare']
        .map(key => document.querySelector(`[data-setting="${key}"]`)?.closest('label'))
        .filter(Boolean);
      fields.push(financeNotesInputs[0].closest('label'));
      host = document.createElement('section');
      host.id = 'expenseSettingsTabs';
      host.className = 'expense-settings-tabs';
      host.innerHTML =
        '<div class="settings-tab-list" role="tablist"><button type="button" class="settings-tab active" data-expense-settings-tab="one" role="tab" aria-selected="true">Expenses 1</button><button type="button" class="settings-tab" data-expense-settings-tab="two" role="tab" aria-selected="false">Static Values</button></div><div class="settings-tab-panel" data-expense-settings-panel="one"></div><div class="settings-tab-panel" data-expense-settings-panel="two" hidden></div>';
      fields[0]?.before(host);
      const firstPanel = host.querySelector('[data-expense-settings-panel="one"]');
      fields.forEach(field => firstPanel.append(field));
      const kevinInput = document.querySelector('[data-setting="kevinMortgage"]');
      kevinInput.disabled = true;
      kevinInput.setAttribute('aria-describedby', 'kevinMortgageHelp');
      const kevinHelper = document.createElement('p');
      kevinHelper.id = 'kevinMortgageHelp';
      kevinHelper.className = 'small';
      kevinHelper.textContent = 'Calculated as Mortgage Payment minus Megan Mortgage.';
      kevinInput.closest('label').append(kevinHelper);
      fixedInput.disabled = true;
      fixedInput.setAttribute('aria-describedby', 'fixedExpensesHelp');
      const helper = document.createElement('p');
      helper.id = 'fixedExpensesHelp';
      helper.className = 'small';
      helper.textContent = 'Calculated from Static Values.';
      fixedInput.closest('label').append(helper);
      host.addEventListener('click', event => {
        const tab = event.target.closest('[data-expense-settings-tab]');
        if (tab) {
          const choice = tab.dataset.expenseSettingsTab;
          host.querySelectorAll('[data-expense-settings-tab]').forEach(button => {
            const active = button === tab;
            button.classList.toggle('active', active);
            button.setAttribute('aria-selected', String(active));
          });
          host
            .querySelectorAll('[data-expense-settings-panel]')
            .forEach(panel => (panel.hidden = panel.dataset.expenseSettingsPanel !== choice));
          return;
        }
        if (event.target.closest('[data-add-fixed-expense]')) {
          data.settings.fixedExpenseItems.push({
            id: `fixed-${crypto.randomUUID()}`,
            label: 'New expense',
            amount: 0,
          });
          data.settings.fixedExpenses = fixedItemTotal();
          save();
          syncSettings();
          render();
          return;
        }
        const remove = event.target.closest('[data-remove-fixed-expense]');
        if (remove) {
          data.settings.fixedExpenseItems = data.settings.fixedExpenseItems.filter(
            item => item.id !== remove.dataset.removeFixedExpense,
          );
          data.settings.fixedExpenses = fixedItemTotal();
          save();
          syncSettings();
          render();
        }
      });
      host.addEventListener('change', event => {
        const input = event.target.closest('[data-fixed-expense-field]');
        if (!input) return;
        const item = data.settings.fixedExpenseItems.find(entry => entry.id === input.dataset.fixedExpenseId);
        if (!item) return;
        item[input.dataset.fixedExpenseField] =
          input.dataset.fixedExpenseField === 'amount' ? num(input.value) : input.value.trim();
        data.settings.fixedExpenses = fixedItemTotal();
        save();
        syncSettings();
        render();
      });
    }
    mortgageInput.value = round(data.settings.mortgagePayment);
    const kevinInput = document.querySelector('[data-setting="kevinMortgage"]');
    kevinInput.value = round(data.settings.kevinMortgage);
    fixedInput.value = round(data.settings.fixedExpenses);
    financeNotesInputs.forEach((input, index) => {
      if (document.activeElement !== input) input.value = data.settings[financeNotesKeys[index]] || '';
    });
    requestAnimationFrame(() => financeNotesInputs.forEach(input => input._resizeToContent?.()));
    const secondPanel = host.querySelector('[data-expense-settings-panel="two"]');
    secondPanel.innerHTML = `<p class="small">These values add up to Fixed monthly expenses.</p><div class="fixed-expense-items">${data.settings.fixedExpenseItems.map(item => `<div class="fixed-expense-row"><input type="text" aria-label="Expense name" data-fixed-expense-field="label" data-fixed-expense-id="${item.id}" value="${escapeHtml(item.label)}"><input type="number" inputmode="decimal" aria-label="Expense amount" data-fixed-expense-field="amount" data-fixed-expense-id="${item.id}" value="${round(item.amount)}"><button type="button" class="fixed-expense-remove" data-remove-fixed-expense="${item.id}" aria-label="Remove ${escapeHtml(item.label)}" ${data.settings.fixedExpenseItems.length === 1 ? 'disabled' : ''}>×</button></div>`).join('')}</div><div class="fixed-expense-actions"><button type="button" class="button ghost" data-add-fixed-expense>+ Add expense</button></div>`;
  };
  afterRender(setupExpenseSettingsTabs);
  render();
})();

(() => {
  const addButton = document.getElementById('saveExpense');
  const originalAddExpense = addButton?.onclick;
  let expenseFeedback = null;
  let feedbackTimer = 0;
  const feedbackTargets = type =>
    type === 'Spending' ? [0, 2, 3] : type === 'Groceries' ? [1, 2, 3] : [2, 3];
  const renderExpenseFeedback = () => {
    document.querySelectorAll('.metric-expense-delta').forEach(node => node.remove());
    document.querySelectorAll('.metric-value-feedback').forEach(row => {
      const value = row.querySelector(':scope > strong');
      if (value) row.replaceWith(value);
    });
    if (!expenseFeedback || Date.now() >= expenseFeedback.expires) return;
    const cards = [...document.querySelectorAll('#metrics .metric')];
    feedbackTargets(expenseFeedback.type).forEach(index => {
      const value = cards[index]?.querySelector('strong');
      if (!value) return;
      const row = document.createElement('div');
      row.className = 'metric-value-feedback';
      value.before(row);
      row.append(value);
      const delta = document.createElement('span');
      const increases = index < 2;
      delta.className = 'metric-expense-delta';
      delta.setAttribute('aria-hidden', 'true');
      delta.textContent = `${increases ? '↑' : '↓'} ${money(expenseFeedback.amount)}`;
      row.append(delta);
    });
  };
  if (addButton && originalAddExpense)
    addButton.onclick = event => {
      const original = num(document.getElementById('expenseAmount')?.value);
      const modifier = Math.max(0.9, Math.min(1, num(document.getElementById('expenseModifier')?.value)));
      const amount = round(original * modifier);
      const type = document.getElementById('expenseType')?.value;
      originalAddExpense.call(addButton, event);
      if (original <= 0 || !['Spending', 'Groceries', 'Water', 'Electricity', 'Gas'].includes(type)) return;
      expenseFeedback = { amount, type, expires: Date.now() + 4500 };
      window.clearTimeout(feedbackTimer);
      renderExpenseFeedback();
      feedbackTimer = window.setTimeout(() => {
        expenseFeedback = null;
        renderExpenseFeedback();
      }, 4500);
    };
  afterRender(() => {
    renderExpenseFeedback();
    if (displayMode) applyDisplayMode();
  });
})();

(() => {
  let gradientNumber = 0;
  const smoothSvgPath = coordinates => {
    if (!coordinates.length) return '';
    if (coordinates.length === 1) return `M ${coordinates[0].x.toFixed(1)} ${coordinates[0].y.toFixed(1)}`;
    let path = `M ${coordinates[0].x.toFixed(1)} ${coordinates[0].y.toFixed(1)}`;
    for (let index = 0; index < coordinates.length - 1; index++) {
      const p0 = coordinates[index - 1] || coordinates[index];
      const p1 = coordinates[index];
      const p2 = coordinates[index + 1];
      const p3 = coordinates[index + 2] || p2;
      const low = Math.min(p1.y, p2.y),
        high = Math.max(p1.y, p2.y);
      const cp1x = p1.x + (p2.x - p0.x) / 6;
      const cp1y = Math.max(low, Math.min(high, p1.y + (p2.y - p0.y) / 6));
      const cp2x = p2.x - (p3.x - p1.x) / 6;
      const cp2y = Math.max(low, Math.min(high, p2.y - (p3.y - p1.y) / 6));
      path += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
    }
    return path;
  };

  chartSvg = (points, color, values) => {
    if (!points.length) return '<div class="chart-empty">No monthly data yet.</div>';
    const width = 520,
      height = 220,
      left = 52,
      right = 16,
      top = 18,
      bottom = 42;
    const plotWidth = width - left - right,
      plotHeight = height - top - bottom;
    const trend = trendPoints(values);
    const min = Math.min(0, ...values, ...trend),
      max = Math.max(0, ...values, ...trend),
      range = max - min || 1;
    const x = index => left + (index * plotWidth) / Math.max(points.length - 1, 1);
    const y = value => top + ((max - value) * plotHeight) / range;
    const yTicks = [max, round((max + min) / 2), min];
    const xIndexes = [...new Set([0, Math.floor((points.length - 1) / 2), points.length - 1])];
    const coordinates = values.map((value, index) => ({ x: x(index), y: y(value) }));
    const linePath = smoothSvgPath(coordinates);
    const baseline = height - bottom;
    const areaPath = `${linePath} L ${coordinates.at(-1).x.toFixed(1)} ${baseline} L ${coordinates[0].x.toFixed(1)} ${baseline} Z`;
    const trendPath = trend.length
      ? `M ${x(0).toFixed(1)} ${y(trend[0]).toFixed(1)} L ${x(points.length - 1).toFixed(1)} ${y(trend[1]).toFixed(1)}`
      : '';
    const gradientId = `chart-gradient-${++gradientNumber}`;
    return `<svg class="chart-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="${chartSeriesLabel()} chart with trend line"><defs><linearGradient id="${gradientId}" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${color}" stop-opacity=".18"/><stop offset="55%" stop-color="${color}" stop-opacity=".07"/><stop offset="100%" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>${yTicks.map(value => `<g><line class="chart-grid-line" x1="${left}" x2="${width - right}" y1="${y(value)}" y2="${y(value)}"/><text class="chart-axis-label" x="${left - 8}" y="${y(value) + 4}" text-anchor="end">${money(value)}</text></g>`).join('')}<path class="chart-gradient-area" d="${areaPath}" fill="url(#${gradientId})"/><line class="chart-axis" x1="${left}" x2="${width - right}" y1="${baseline}" y2="${baseline}"/><path d="${trendPath}" fill="none" stroke="${color}" stroke-opacity=".5" stroke-width="3" stroke-dasharray="7 6" stroke-linecap="round"/><path class="chart-line" pathLength="1" d="${linePath}" fill="none" stroke="${color}" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round"/>${points.map((point, index) => `<g><circle cx="${x(index)}" cy="${y(values[index])}" r="3.5" fill="${color}"/><circle class="chart-point" data-chart-label="${escapeHtml(point.label)}" data-chart-value="${money(point.value)}"${showRollingAverage ? ` data-chart-average="${money(values[index])}"` : ''} cx="${x(index)}" cy="${y(values[index])}" r="13" fill="${color}" fill-opacity=".001"/></g>`).join('')}${xIndexes.map(index => `<g><line class="chart-axis" x1="${x(index)}" x2="${x(index)}" y1="${baseline}" y2="${baseline + 5}"/><text class="chart-axis-label" x="${x(index)}" y="${height - 15}" text-anchor="middle">${points[index].label.split(' ')[0].slice(0, 3)} ${points[index].label.split(' ').at(-1)}</text></g>`).join('')}</svg>`;
  };
  render();
})();

(() => {
  const panelHeading = (eyebrow, title, description = '') => {
    const heading = document.createElement('div');
    heading.className = 'settings-panel-heading';
    heading.innerHTML = `<p class="eyebrow">${eyebrow}</p><h2>${title}</h2>${description ? `<p class="small">${description}</p>` : ''}`;
    return heading;
  };
  const refreshSyncPanel = () => {
    const signedIn = firebaseUser?.uid === ownerUid;
    document.getElementById('firebaseSignIn')?.classList.toggle('hidden', signedIn);
    document.getElementById('firebaseSignOut')?.classList.toggle('hidden', !signedIn);
  };
  const organizeSettingsPanels = () => {
    const settings = document.getElementById('settings');
    const stack = settings?.querySelector(':scope > .grid');
    const budget = stack?.querySelector('.panel.settings');
    const sync = document.getElementById('firebaseStatus')?.closest('.panel');
    if (!stack || !budget || !sync) return;
    stack.classList.add('settings-panel-stack');
    budget.classList.add('settings-budget');
    const budgetTitle = budget.querySelector(':scope > h2');
    if (budgetTitle) budgetTitle.textContent = 'Budget Settings';
    sync.classList.add('settings-sync');
    const syncEyebrow = sync.querySelector('.eyebrow');
    const syncTitle = sync.querySelector('h2');
    const syncDescription = sync.querySelector('.small:not(#firebaseStatus)');
    if (syncEyebrow) syncEyebrow.textContent = 'SYNC';
    if (syncTitle) syncTitle.textContent = 'Sync';
    if (syncDescription)
      syncDescription.textContent =
        'Sign in with your authorized Google account to keep Estuary in sync across your devices.';

    let display = document.getElementById('displaySettingsPanel');
    if (!display) {
      display = document.createElement('article');
      display.id = 'displaySettingsPanel';
      display.className = 'panel settings-display';
      display.append(panelHeading('DISPLAY', 'Display'));
    }
    const appearance = document.getElementById('themeSettingsToggle')?.closest('div');
    const displayMode = document.querySelector('.display-mode-control');
    if (appearance) display.append(appearance);
    if (displayMode) display.append(displayMode);

    let backup = document.getElementById('backupSettingsPanel');
    if (!backup) {
      backup = document.createElement('article');
      backup.id = 'backupSettingsPanel';
      backup.className = 'panel settings-backup';
      backup.append(
        panelHeading(
          'BACKUP & RESTORE',
          'Backup & Restore',
          'Download an encrypted backup or restore one when needed.',
        ),
      );
    }
    const backupTools = document.getElementById('backupSection');
    if (backupTools) backup.append(backupTools);

    const expenseTabs = document.getElementById('expenseSettingsTabs');
    const incomeHistory = document.getElementById('incomeHistory');
    if (expenseTabs && incomeHistory) {
      let divider = budget.querySelector('.budget-settings-divider');
      if (!divider) {
        divider = document.createElement('hr');
        divider.className = 'budget-settings-divider';
      }
      budget.append(expenseTabs, divider, incomeHistory);
    }
    stack.replaceChildren(display, sync, backup, budget);
    refreshSyncPanel();
  };
  afterRender(organizeSettingsPanels);
  const settingsUserHandler = onFirebaseUser;
  onFirebaseUser = async user => {
    await settingsUserHandler(user);
    organizeSettingsPanels();
  };
  organizeSettingsPanels();
})();

(() => {
  renderIncomeLevels = (message = '') => {
    setupIncomeHistory();
    const host = document.getElementById('incomeHistory');
    if (!host) return;
    normalizeIncomeLevels();
    const levels = [...data.settings.incomeLevels].sort((a, b) =>
      String(b.start).localeCompare(String(a.start)),
    );
    host.innerHTML = `<p class="eyebrow">INCOME HISTORY</p><h2>Kevin income levels</h2><div class="income-level-head"><span>Biweekly Paycheck Amount</span><span>From</span><span>Through</span><span></span></div><div>${levels
      .map((level, index) => {
        const current = index === 0;
        return `<div class="income-level-row"><input type="number" inputmode="decimal" aria-label="Biweekly Paycheck Amount" data-income-field="paycheck" data-income-id="${level.id}" value="${round(level.paycheck)}"><input type="month" aria-label="Income level start month" data-income-field="start" data-income-id="${level.id}" value="${level.start}">${current ? '<input class="income-level-current" type="text" aria-label="Income level end month" value="Current" readonly>' : `<input type="month" aria-label="Income level end month" data-income-field="end" data-income-id="${level.id}" value="${level.end}">`}<button type="button" class="income-level-remove" data-remove-income="${level.id}" aria-label="Remove income level" ${levels.length === 1 ? 'disabled' : ''}>×</button></div>`;
      })
      .join(
        '',
      )}</div><div class="income-history-actions"><button type="button" class="button ghost" id="addIncomeLevel" data-income-level-bound="true">+ Add income level</button><button type="button" class="button primary" id="applyIncomeHistory">Apply ranges to completed months</button></div><p class="income-history-notice">${message || 'Completed months stay fixed after they are applied; future completed months lock automatically.'}</p>`;
  };

  document.addEventListener(
    'click',
    event => {
      const add = event.target.closest('#addIncomeLevel');
      if (!add || add.dataset.incomeLevelBound) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      normalizeIncomeLevels();
      const start = currentMonthKey();
      const current = [...data.settings.incomeLevels].sort((a, b) =>
        String(b.start).localeCompare(String(a.start)),
      )[0];
      if (current && !current.end) current.end = previousMonthId(start);
      data.settings.incomeLevels.push({
        id: `income-${Date.now()}`,
        start,
        end: '',
        paycheck: paycheckForMonth({ id: start, incomePaycheck: undefined }),
      });
      syncLegacyMonthlyIncome();
      save();
      syncSettings();
      render();
    },
    true,
  );

  render();
})();

(() => {
  const overview = document.getElementById('overview');
  const metricsNode = document.getElementById('metrics');
  const insights = document.createElement('aside');
  insights.id = 'overviewInsights';
  insights.className = 'overview-insights hidden';
  metricsNode?.before(insights);

  const renderInsights = () => {
    if (!insights) return;
    const current = currentMonthKey();
    const completed = data.months
      .filter(month => month.id < current && monthHasData(month))
      .sort((a, b) => a.id.localeCompare(b.id));
    const latest = completed.at(-1);
    if (!latest) {
      insights.classList.add('hidden');
      return;
    }
    const messages = [];
    const previousThree = completed.slice(-4, -1).filter((m,i,a)=>EstuaryFinance.monthDistance(m.id,latest.id)===a.length-i);
    if (previousThree.length === 3) {
      const average =
        previousThree.reduce((sum, month) => sum + num(month.spending), 0) / previousThree.length;
      const difference = round(num(latest.spending) - average);
      if (Math.abs(difference) >= 1)
        messages.push(
          `Spending in <b>${monthLabels[Number(latest.id.slice(5, 7)) - 1].slice(0, 3)}</b> is ${tone(`${money(Math.abs(difference))} ${difference < 0 ? 'below' : 'above'}`, difference < 0)} your three-month average.`,
        );
    }
    const sameMonthLastYear = data.months.find(
      month => month.id === `${Number(latest.id.slice(0, 4)) - 1}-${latest.id.slice(5)}`,
    );
    if (sameMonthLastYear && monthHasData(sameMonthLastYear) && num(sameMonthLastYear.groceries) > 0) {
      const change = round(
        ((num(latest.groceries) - num(sameMonthLastYear.groceries)) / num(sameMonthLastYear.groceries)) * 100,
      );
      if (change)
        messages.push(
          `Food is ${tone(`${Math.abs(change)}% ${change > 0 ? 'above' : 'below'}`, change < 0)} last ${monthLabels[Number(latest.id.slice(5, 7)) - 1]}.`,
        );
    }
    const year = Number(latest.id.slice(0, 4));
    const cutoff = latest.id.slice(5);
    const savedToDate = data.months
      .filter(month => monthHasData(month)&&month.id.startsWith(`${year}-`) && month.id.slice(5) <= cutoff)
      .reduce((sum, month) => sum + total(month).saved, 0);
    const savedLastYear = data.months
      .filter(month => monthHasData(month)&&month.id.startsWith(`${year - 1}-`) && month.id.slice(5) <= cutoff)
      .reduce((sum, month) => sum + total(month).saved, 0);
    if (savedLastYear || savedToDate) {
      const difference = round(savedToDate - savedLastYear);
      if (difference)
        messages.push(
          `You've saved ${tone(`${money(Math.abs(difference))} ${difference > 0 ? 'more' : 'less'}`, difference > 0)} than this point last year.`,
        );
    }
    insights.innerHTML = messages
      .slice(0, 3)
      .map(message => `<p class="overview-insight">${message}</p>`)
      .join('');
    insights.classList.toggle('hidden', !messages.length);
  };

  afterRender(()=>{if(tabVisible('overview'))renderInsights();});

  window.addIncomeLevel = event => {
    event?.preventDefault();
    event?.stopPropagation();
    normalizeIncomeLevels();
    const start = currentMonthKey();
    const levels = [...data.settings.incomeLevels].sort((a, b) =>
      String(b.start).localeCompare(String(a.start)),
    );
    const current = levels[0];
    if (current && !current.end) {
      current.end = previousMonthId(start);
    }
    data.settings.incomeLevels.push({
      id: `income-${Date.now()}`,
      start,
      end: '',
      paycheck: paycheckForMonth({ id: start, incomePaycheck: undefined }),
    });
    syncLegacyMonthlyIncome();
    save();
    syncSettings();
    render();
    const notice = document.querySelector('.income-history-notice');
    if (notice) notice.textContent = 'New income level added. Set its paycheck amount and start month.';
  };

  const bindIncomeLevelButton = () => {
    const button = document.getElementById('addIncomeLevel');
    if (!button) return;
    button.dataset.incomeLevelBound = 'true';
    button.onclick = window.addIncomeLevel;
  };
  afterRender(bindIncomeLevelButton);
  render();
})();

(() => {
  const installBanner = document.getElementById('installBanner');
  const installButton = document.getElementById('installApp');
  const settingsStack = () => document.querySelector('#settings > .grid');
  const installPanel = document.createElement('article');
  installPanel.id = 'installSettingsPanel';
  installPanel.className = 'panel settings-install';
  installPanel.innerHTML =
    '<p class="eyebrow">INSTALL APP</p><h2>Estuary on this device</h2><p class="small" id="installSettingsStatus">Chrome will make installation available when this device is eligible.</p>';
  if (installBanner) {
    installBanner.classList.remove('hidden');
    installPanel.append(installBanner);
  }
  const placeInstallPanel = () => settingsStack()?.append(installPanel);
  const updateInstallStatus = () => {
    const status = document.getElementById('installSettingsStatus');
    if (!status || !installButton) return;
    const ready = Boolean(deferredInstallPrompt);
    installButton.disabled = !ready;
    status.textContent = ready
      ? 'Install Estuary for faster access from your home screen.'
      : 'Chrome will make installation available when this device is eligible.';
  };
  afterRender(() => {
    placeInstallPanel();
    updateInstallStatus();
  });
  window.addEventListener('beforeinstallprompt', () => {
    placeInstallPanel();
    updateInstallStatus();
  });
  window.addEventListener('appinstalled', () => {
    placeInstallPanel();
    updateInstallStatus();
  });
  const originalInstallClick = installButton?.onclick;
  if (installButton)
    installButton.onclick = async event => {
      await originalInstallClick?.(event);
      placeInstallPanel();
      updateInstallStatus();
    };
  render();
})();

(() => {
  const persistIncomeLevels = () => {
    syncLegacyMonthlyIncome();
    save();
    syncSettings();
    render();
  };

  window.updateIncomeLevel = (event, id, field) => {
    event?.stopPropagation();
    normalizeIncomeLevels();
    const level = data.settings.incomeLevels.find(item => item.id === id);
    if (!level) return;
    level[field] = field === 'paycheck' ? num(event.target.value) : event.target.value;
    persistIncomeLevels();
  };
  window.removeIncomeLevel = (event, id) => {
    event?.preventDefault();
    event?.stopPropagation();
    normalizeIncomeLevels();
    if (data.settings.incomeLevels.length === 1) return;
    data.settings.incomeLevels = data.settings.incomeLevels.filter(item => item.id !== id);
    persistIncomeLevels();
  };
  window.applyIncomeRanges = event => {
    event?.preventDefault();
    event?.stopPropagation();
    const current = currentMonthKey();
    data.months.forEach(month => {
      if (month.id < current)
        month.incomePaycheck = paycheckForMonth({ ...month, incomePaycheck: undefined });
    });
    data.settings.incomeHistoryLocked = true;
    persistIncomeLevels();
    data.months.filter(month => month.id < current).forEach(month=>syncMonth(month,['incomePaycheck']));
    const notice = document.querySelector('.income-history-notice');
    if (notice) notice.textContent = 'Completed months now use the income levels shown above.';
  };
  window.addIncomeLevel = event => {
    event?.preventDefault();
    event?.stopPropagation();
    normalizeIncomeLevels();
    const start = currentMonthKey();
    const current = [...data.settings.incomeLevels].sort((a, b) =>
      String(b.start).localeCompare(String(a.start)),
    )[0];
    if (current && !current.end) current.end = previousMonthId(start);
    data.settings.incomeLevels.push({
      id: `income-${Date.now()}`,
      start,
      end: '',
      paycheck: current ? num(current.paycheck) : round((num(data.settings.monthlyIncome) * 12) / 26),
    });
    persistIncomeLevels();
    const notice = document.querySelector('.income-history-notice');
    if (notice) notice.textContent = 'New income level added. Set its paycheck amount and start month.';
  };

  renderIncomeLevels = (message = '') => {
    setupIncomeHistory();
    const host = document.getElementById('incomeHistory');
    if (!host) return;
    normalizeIncomeLevels();
    const levels = [...data.settings.incomeLevels].sort((a, b) =>
      String(b.start).localeCompare(String(a.start)),
    );
    host.innerHTML = `<p class="eyebrow">INCOME HISTORY</p><h2>Kevin income levels</h2><div class="income-level-head"><span>Biweekly Check Amt</span><span>From</span><span>Through</span><span></span></div><div>${levels
      .map((level, index) => {
        const current = index === 0;
        return `<div class="income-level-row"><label class="income-level-paycheck"><span>Biweekly Check Amt</span><input type="number" inputmode="decimal" aria-label="Biweekly Check Amount" value="${round(level.paycheck)}"></label><div class="income-level-dates"><label><span>From</span><input type="month" aria-label="Income level start month" value="${level.start}"></label>${current ? '<label><span>Through</span><input class="income-level-current" type="text" aria-label="Income level end month" value="Current" readonly></label>' : `<label><span>Through</span><input type="month" aria-label="Income level end month" value="${level.end}"></label>`}</div><button type="button" class="income-level-remove" aria-label="Remove income level" ${levels.length === 1 ? 'disabled' : ''}>×</button></div>`;
      })
      .join(
        '',
      )}</div><div class="income-history-actions"><button type="button" class="button ghost" id="addIncomeLevel" data-income-level-bound="true">+ Add income level</button><button type="button" class="button primary" id="applyIncomeHistory">Apply ranges to completed months</button></div><p class="income-history-notice">${message || 'Completed months stay fixed after they are applied; future completed months lock automatically.'}</p>`;
  };
  render();
})();

(() => {
  const formatIncomeMonth = monthId => (monthId ? `${monthId.slice(5)}/${monthId.slice(0, 4)}` : '');
  const parseIncomeMonth = value => {
    const digits = String(value || '').replace(/\D/g, '');
    if (digits.length !== 6) return '';
    const month = Number(digits.slice(0, 2)),
      year = digits.slice(2);
    return month >= 1 && month <= 12 ? `${year}-${String(month).padStart(2, '0')}` : '';
  };
  window.formatIncomeMonthInput = input => {
    const digits = String(input.value || '')
      .replace(/\D/g, '')
      .slice(0, 6);
    input.value = digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits;
  };
  const incomeTimeline = () => {
    normalizeIncomeLevels();
    const levels = [...data.settings.incomeLevels].sort((a, b) =>
      String(b.start).localeCompare(String(a.start)),
    );
    levels.forEach((level, index) => {
      level.end = index === 0 ? '' : previousMonthId(levels[index - 1].start);
    });
    return levels;
  };
  const persistIncomeTimeline = () => {
    syncLegacyMonthlyIncome();
    save();
    syncSettings();
    render();
  };
  const timelineNotice = text => {
    const notice = document.querySelector('.income-history-notice');
    if (notice) notice.textContent = text;
  };
  window.updateIncomeTimeline = (event, id, field) => {
    event?.stopPropagation();
    const levels = incomeTimeline(),
      index = levels.findIndex(level => level.id === id),
      level = levels[index];
    if (!level) return;
    if (field === 'paycheck') level.paycheck = num(event.target.value);
    else {
      const value = parseIncomeMonth(event.target.value),
        above = levels[index - 1],
        below = levels[index + 1];
      if (!value) {
        render();
        timelineNotice('Enter the month as MM/YYYY.');
        return;
      }
      if ((above && value >= above.start) || (below && value <= below.start)) {
        render();
        timelineNotice('Choose a start month between the adjacent income levels.');
        return;
      }
      level.start = value;
    }
    incomeTimeline();
    persistIncomeTimeline();
  };
  window.addPastIncome = event => {
    event?.preventDefault();
    event?.stopPropagation();
    const levels = incomeTimeline(),
      oldest = levels.at(-1);
    data.settings.incomeLevels.push({
      id: `income-${Date.now()}`,
      start: previousMonthId(oldest.start),
      end: '',
      paycheck: num(oldest.paycheck),
    });
    incomeTimeline();
    persistIncomeTimeline();
    timelineNotice('Past income level added. Set its start month and paycheck amount.');
  };
  window.addIncomeRaise = event => {
    event?.preventDefault();
    event?.stopPropagation();
    const levels = incomeTimeline(),
      current = levels[0],
      start = currentMonthKey();
    if (current && start <= current.start) {
      timelineNotice('The current income level already starts this month.');
      return;
    }
    data.settings.incomeLevels.push({
      id: `income-${Date.now()}`,
      start,
      end: '',
      paycheck: num(current?.paycheck),
    });
    incomeTimeline();
    persistIncomeTimeline();
    timelineNotice('New current income level added. Update its paycheck amount.');
  };
  window.removeIncomeTimeline = (event, id) => {
    event?.preventDefault();
    event?.stopPropagation();
    if (data.settings.incomeLevels.length === 1) return;
    data.settings.incomeLevels = data.settings.incomeLevels.filter(level => level.id !== id);
    incomeTimeline();
    persistIncomeTimeline();
  };
  renderIncomeLevels = (message = '') => {
    setupIncomeHistory();
    const host = document.getElementById('incomeHistory');
    if (!host) return;
    const levels = incomeTimeline();
    host.innerHTML = `<p class="eyebrow">INCOME HISTORY</p><h2>Kevin income levels</h2><div class="income-level-head"><span>Biweekly Check Amt</span><span>From</span><span>Through</span><span></span></div><div>${levels
      .map((level, index) => {
        const current = index === 0;
        return `<div class="income-level-row"><label class="income-level-paycheck"><span>Biweekly Check Amt</span><input type="number" inputmode="decimal" aria-label="Biweekly Check Amount" value="${round(level.paycheck)}" data-income-action="update" data-income-id="${level.id}" data-income-field="paycheck"></label><div class="income-level-dates"><label><span>From</span><input type="text" inputmode="numeric" maxlength="7" placeholder="MM/YYYY" aria-label="Income level start month" value="${formatIncomeMonth(level.start)}" data-income-format="month" data-income-action="update" data-income-id="${level.id}" data-income-field="start"></label><label><span>Through</span><input class="income-level-current" type="text" aria-label="Income level end month" value="${current ? 'Current' : formatIncomeMonth(level.end)}" readonly></label></div><button type="button" class="income-level-remove" aria-label="Remove income level" ${levels.length === 1 ? 'disabled' : ''} data-income-action="remove" data-income-id="${level.id}">×</button></div>`;
      })
      .join(
        '',
      )}</div><div class="income-history-actions"><button type="button" class="button ghost" data-income-action="add-past">+ Add Past Income</button><button type="button" class="button ghost" data-income-action="add-raise">+ Add Raise</button><button type="button" class="button primary" id="applyIncomeHistory" data-income-action="apply">Apply ranges to completed months</button></div><p class="income-history-notice">${message || 'Each Through month is calculated automatically from the income level above.'}</p>`;
  };
  document.addEventListener('input', event => {
    if (event.target.matches('[data-income-format="month"]')) window.formatIncomeMonthInput(event.target);
  });
  document.addEventListener('change', event => {
    const input = event.target.closest('[data-income-action="update"]');
    if (input) window.updateIncomeTimeline(event, input.dataset.incomeId, input.dataset.incomeField);
  });
  document.addEventListener('click', event => {
    const control = event.target.closest('[data-income-action]');
    if (!control || control.matches('input')) return;
    const action = control.dataset.incomeAction;
    if (action === 'remove') window.removeIncomeTimeline(event, control.dataset.incomeId);
    if (action === 'add-past') window.addPastIncome(event);
    if (action === 'add-raise') window.addIncomeRaise(event);
    if (action === 'apply') window.applyIncomeRanges(event);
  });
  render();
})();

(() => {
  const categoryPalette = { groceries: '#efb43b', dining: '#78b575', spending: '#4d96b7', travel: '#779fc2' };
  const categoryMonthsWithTravel = () =>
    chartMonths().map(month => {
      const entryTotal = subcategory =>
        round(
          data.entries
            .filter(
              entry =>
                entry.month === month.id &&
                entry.category === 'Shopping' &&
                entry.subcategory === subcategory,
            )
            .reduce((sum, entry) => sum + num(entry.final), 0),
        );
      const dining = entryTotal('Dining');
      const travel = entryTotal('Travel');
      return {
        ...month,
        groceries: num(month.groceries),
        dining,
        travel,
        spendingOther: round(Math.max(0, num(month.spending) - dining - travel)),
      };
    });
  const renderCategoryBarsWithTravel = () => {
    document.getElementById('categoryBarsChart')?.remove();
    const months = categoryMonthsWithTravel();
    const chart = document.createElement('article');
    chart.id = 'categoryBarsChart';
    chart.className = 'chart-card category-bars-chart';
    const chartAreaEl = document.getElementById('chartArea');
    if (!chartAreaEl) return;
    if (!months.length) {
      chart.innerHTML =
        '<div class="chart-card-head"><div><h3>Spending by category</h3></div></div><div class="chart-empty">No monthly data yet.</div>';
      chartAreaEl.append(chart);
      return;
    }
    const height = 360,
      left = 58,
      right = 20,
      top = 22,
      bottom = 56,
      minGroupWidth = 96;
    const width = Math.max(1040, left + right + months.length * minGroupWidth);
    const plotWidth = width - left - right,
      plotHeight = height - top - bottom;
    const maxValue = Math.max(
      1,
      ...months.flatMap(month => [month.groceries + month.dining, month.spendingOther, month.travel]),
    );
    const tickStep = Math.max(100, Math.ceil(maxValue / 4 / 100) * 100),
      topTick = tickStep * 4;
    const y = value => top + plotHeight - (value / topTick) * plotHeight,
      groupWidth = plotWidth / months.length,
      barWidth = 26,
      gap = 6,
      foodGap = 2;
    const monthLabel = month => ({
      name: monthLabels[Number(month.id.slice(5, 7)) - 1].slice(0, 3),
      year: month.id.slice(2, 4),
    });
    const bars = months
      .map((month, index) => {
        const center = left + groupWidth * index + groupWidth / 2,
          foodX = center - (barWidth * 1.5 + gap),
          spendingX = foodX + barWidth + gap,
          travelX = spendingX + barWidth + gap;
        const groceryY = y(month.groceries),
          diningY = y(month.groceries + month.dining),
          groceryHeight = Math.max(0, top + plotHeight - groceryY),
          diningHeight = Math.max(0, top + plotHeight - diningY),
          spendingHeight = Math.max(0, top + plotHeight - y(month.spendingOther)),
          travelHeight = Math.max(0, top + plotHeight - y(month.travel)),
          diningBarHeight = Math.max(0, diningHeight - (month.dining && month.groceries ? foodGap : 0)),
          label = monthLabel(month);
        return `<g class="category-bar-group"><rect class="category-bar" x="${foodX}" y="${groceryY}" width="${barWidth}" height="${groceryHeight}" fill="${categoryPalette.groceries}"><title>${month.label}\nGroceries: ${money(month.groceries)}</title></rect>${month.dining ? `<rect class="category-bar" x="${foodX}" y="${diningY}" width="${barWidth}" height="${diningBarHeight}" fill="${categoryPalette.dining}"><title>${month.label}\nDining: ${money(month.dining)}</title></rect>` : ''}<rect class="category-bar" x="${spendingX}" y="${y(month.spendingOther)}" width="${barWidth}" height="${spendingHeight}" fill="${categoryPalette.spending}"><title>${month.label}\nSpending: ${money(month.spendingOther)}</title></rect>${month.travel ? `<rect class="category-bar" x="${travelX}" y="${y(month.travel)}" width="${barWidth}" height="${travelHeight}" fill="${categoryPalette.travel}"><title>${month.label}\nTravel: ${money(month.travel)}</title></rect>` : ''}<text class="chart-axis-label category-bar-month" x="${center}" y="${height - 31}" text-anchor="middle"><tspan x="${center}">${label.name}</tspan><tspan x="${center}" dy="13">${label.year}</tspan></text></g>`;
      })
      .join('');
    const ticks = [0, 1, 2, 3, 4]
      .map(index => {
        const value = tickStep * index;
        return `<g><line class="chart-grid-line" x1="${left}" x2="${width - right}" y1="${y(value)}" y2="${y(value)}"/><text class="chart-axis-label" x="${left - 10}" y="${y(value) + 4}" text-anchor="end">${money(value)}</text></g>`;
      })
      .join('');
    chart.innerHTML = `<div class="chart-card-head"><div><h3>Spending by category</h3><p class="chart-subtitle">${chartRange === 'all' ? 'All time' : `${chartRange} year${chartRange === '1' ? '' : 's'}`}</p></div></div><div class="category-bar-viewport"><svg class="category-bar-svg" style="width:${width}px;min-width:${width}px" viewBox="0 0 ${width} ${height}" role="img" aria-label="Monthly spending by category, with dining and groceries, spending, and travel">${ticks}<line class="chart-axis" x1="${left}" x2="${width - right}" y1="${top + plotHeight}" y2="${top + plotHeight}"/>${bars}</svg></div><div class="category-bar-legend"><span><i style="background:${categoryPalette.groceries}"></i>Groceries</span><span><i style="background:${categoryPalette.dining}"></i>Dining</span><span><i style="background:${categoryPalette.spending}"></i>Spending</span><span><i style="background:${categoryPalette.travel}"></i>Travel</span></div>`;
    chartAreaEl.append(chart);
  };
  const previousRenderCharts = renderCharts;
  renderCharts = () => {
    previousRenderCharts();
    renderCategoryBarsWithTravel();
  };
  render();
})();

(() => {
  // GitHub Pages can retain index.html in a browser cache. Check the live
  // page once after load and move older copies onto the current release URL.
  const localRelease = Number(document.querySelector('meta[name="estuary-release"]')?.content || 0);
  const checkForRelease = async () => {
    try {
      const liveUrl = new URL(location.pathname, location.origin);
      liveUrl.searchParams.set('_estuary_release', String(Date.now()));
      const response = await fetch(liveUrl, { cache: 'no-store', credentials: 'same-origin' });
      if (!response.ok) return;
      const html = await response.text();
      const match = html.match(/<meta\s+name=["']estuary-release["']\s+content=["'](\d+)["']/i);
      const remoteRelease = Number(match?.[1] || 0);
      if(remoteRelease>localRelease){
 const banner=document.getElementById('releaseNotice');
 if(banner){banner.classList.remove('hidden');banner.querySelector('button').onclick=async()=>{if(document.querySelector('dialog[open]')||financialQueue.length||financialDraining||data.todos.some(r=>r.pendingSync)){notifyFinance('Finish your current edit and sync before updating.');return;}if(!await persistFinanceNow()){notifyFinance('Local save failed; export a backup before updating.');return;}try{const registration=await navigator.serviceWorker?.getRegistration();if(registration&&navigator.serviceWorker.controller){await registration.update();const getRelease=()=>new Promise(resolve=>{const channel=new MessageChannel();const timer=setTimeout(()=>resolve(0),750);channel.port1.onmessage=e=>{clearTimeout(timer);resolve(Number(e.data)||0);};navigator.serviceWorker.controller?.postMessage('estuary-release',[channel.port2]);});let available=0;for(let i=0;i<8&&available<remoteRelease;i++){available=await getRelease();if(available<remoteRelease)await new Promise(r=>setTimeout(r,500));}if(available<remoteRelease){notifyFinance('Update is not fully cached yet. Try again when the new release is ready.');return;}}sessionStorage.setItem('estuary-update-state',JSON.stringify({tab:document.querySelector('.nav-tab.active')?.dataset.tab,scroll:scrollY,chartRange,billMetric,selectedYear}));const target=new URL(location.href);target.searchParams.set('v',String(remoteRelease));location.replace(target.href);}catch(error){notifyFinance('Could not install the update: '+error.message);}};}
}
    } catch (_) {
      // A failed check should never interrupt normal use of the app.
    }
  };
  window.setTimeout(checkForRelease, 1200);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkForRelease();});
  window.addEventListener('online',checkForRelease);
})();

(() => {
  const billTabs = () =>
    `<div class="bill-tabs">${[
      ['all', 'All'],
      ['water', 'Water'],
      ['electricity', 'Electricity'],
      ['gas', 'Gas'],
    ]
      .map(
        ([value, label]) =>
          `<button class="${billMetric === value ? 'selected' : ''}" data-bill-series="${value}">${label}</button>`,
      )
      .join('')}</div>`;
  const priorBillsRender = renderCharts;
  renderCharts = () => {
    const selectedBillMetric = billMetric;
    // The existing chart renderer expects a named utility series. Render a
    // valid base chart first, then replace Bills when the aggregate is selected.
    if (selectedBillMetric === 'all') billMetric = 'water';
    priorBillsRender();
    billMetric = selectedBillMetric;
    const billsCard = document.querySelector('#chartArea .chart-grid .chart-card');
    if (!billsCard) return;
    if (selectedBillMetric === 'all') {
      const points = chartMonths().map(month => ({
        label: month.label,
        value: round(num(month.water) + num(month.electricity) + num(month.gas)),
      }));
      billsCard.outerHTML = chartCard('Bills', points, '#45b8b0', billTabs());
    } else {
      const tabs = billsCard.querySelector('.bill-tabs');
      if (tabs) tabs.outerHTML = billTabs();
    }
  };
  render();
})();

(() => {
  let historyView = 'expenses';
  const historySection = document.getElementById('history');
  const historyHead = historySection?.querySelector('.history-head');
  const historyEntriesEl = document.getElementById('historyEntries');
  const historyCountEl = document.getElementById('historyCount');
  const todosPanel = document.getElementById('historyTodos');
  const todoEntries = document.getElementById('todoEntries');
  const todoText = document.getElementById('todoText');
  const todoForm = document.getElementById('todoForm');
  const addTodo = document.getElementById('addTodo');
  const todoDialog = document.getElementById('todoDialog');
  const todoEditText = document.getElementById('todoEditText');
  let editingTodoId = '';
  const extraIncomeDialog = document.getElementById('extraIncomeDialog');
  const extraIncomeForm = document.getElementById('extraIncomeForm');
  const extraIncomeAmount = document.getElementById('extraIncomeAmount');
  const extraIncomeMonth = document.getElementById('extraIncomeMonth');
  const extraIncomeCategory = document.getElementById('extraIncomeCategory');
  const extraIncomeDescription = document.getElementById('extraIncomeDescription');
  const extraIncomeDialogTitle = document.getElementById('extraIncomeDialogTitle');
  const extraIncomeDialogDescription = document.getElementById('extraIncomeDialogDescription');
  const saveExtraIncome = document.getElementById('saveExtraIncome');
  const headerAction = document.getElementById('addExpense');
  const openExpenseAction = headerAction?.onclick;
  const priorHistoryRender = renderHistory;
  const priorOpenNotes = openNotes;
  const priorMonthTable = monthTable;
  let editingExtraIncomeId = '';

  const incomeForMonth = monthId => data.extraIncome.filter(entry => entry.month === monthId);
  const mainHistoryIsActive = () => document.querySelector('.nav-tab.active')?.dataset.tab === 'history';
  const setIncomeCategory = category => {
    extraIncomeCategory.value = category;
    document
      .querySelectorAll('[data-extra-income-category]')
      .forEach(button =>
        button.classList.toggle('selected', button.dataset.extraIncomeCategory === category),
      );
  };
  const openExtraIncome = (monthId = currentMonthKey(), entryId = '') => {
    const entry = entryId ? data.extraIncome.find(item => item.id === entryId) : null;
    editingExtraIncomeId = entry?.id || '';
    extraIncomeMonth.innerHTML = data.months
      .map(month => `<option value="${month.id}">${month.label}</option>`)
      .join('');
    const selectedMonth = entry?.month || monthId;
    extraIncomeMonth.value = data.months.some(month => month.id === selectedMonth)
      ? selectedMonth
      : active || data.months.at(-1)?.id || '';
    extraIncomeAmount.value = entry ? round(entry.amount) : '';
    extraIncomeDescription.value = entry?.description || '';
    setIncomeCategory(entry?.category || 'Signup Bonus');
    extraIncomeDialogTitle.textContent = entry ? 'Edit extra income' : 'Add extra income';
    extraIncomeDialogDescription.textContent = entry
      ? 'Changes to the amount or month will automatically update Spending.'
      : 'This amount will be subtracted from Spending for the selected month.';
    saveExtraIncome.textContent = entry ? 'Save changes' : 'Add extra income';
    extraIncomeDialog.showModal();
    requestAnimationFrame(() => extraIncomeAmount.focus());
  };
  const syncHeaderAction = () => {
    if (!headerAction) return;
    const addsIncome = mainHistoryIsActive() && historyView === 'income';
    const addsTodo = mainHistoryIsActive() && historyView === 'todos';
    headerAction.classList.toggle('hidden', addsTodo && !todoText.value.trim());
    headerAction.textContent = addsTodo ? '+ Add to-do' : addsIncome ? '+ Add extra income' : '+ Add expense';
    headerAction.onclick = addsTodo
      ? () => todoForm.requestSubmit()
      : addsIncome ? () => openExtraIncome() : openExpenseAction;
  };
  const setupHistoryTabs = () => {
    if (!historySection || document.getElementById('historyViewControls')) return;
    if (historyHead?.querySelector('h2')) historyHead.querySelector('h2').textContent = 'History';
    const controls = document.createElement('div');
    controls.id = 'historyViewControls';
    controls.className = 'history-view-controls';
    controls.innerHTML =
      '<div class="history-view-tabs" role="tablist" aria-label="History type"><button type="button" class="history-view-tab active" data-history-view="expenses" role="tab" aria-selected="true">Expenses</button><button type="button" class="history-view-tab" data-history-view="income" role="tab" aria-selected="false">Extra Income</button><button type="button" class="history-view-tab" data-history-view="todos" role="tab" aria-selected="false">To-do</button></div>';
    historyHead?.insertAdjacentElement('afterend', controls);
    controls.addEventListener('click', event => {
      const tab = event.target.closest('[data-history-view]');
      if (tab) {
        historyView = tab.dataset.historyView;
        renderHistory();
      }
    });
  };
  const updateHistoryControls = () => {
    document.querySelectorAll('[data-history-view]').forEach(button => {
      const selected = button.dataset.historyView === historyView;
      button.classList.toggle('active', selected);
      button.setAttribute('aria-selected', String(selected));
    });
    document.getElementById('historyFilters')?.classList.toggle('hidden', historyView !== 'expenses');
    historyEntriesEl.classList.toggle('hidden', historyView === 'todos');
    todosPanel.classList.toggle('hidden', historyView !== 'todos');
    updateTodoSyncStatus();
    syncHeaderAction();
  };
  const renderTodos = () => {
    const items = data.todos.filter(entry => !entry.deleted).sort((a, b) =>
      String(b.createdAt).localeCompare(String(a.createdAt)),
    );
    historyCountEl.textContent = `${items.length} to-do${items.length === 1 ? '' : 's'}`;
    const row = entry => `<article class="history-row todo-row"><p class="history-todo-copy">${escapeHtml(entry.text)}</p><div class="history-actions"><button type="button" class="history-icon-button" data-edit-todo="${entry.id}" aria-label="Edit to-do"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 20 4.2-1 10.4-10.4a2.1 2.1 0 0 0-3-3L5.2 16 4 20Z"/><path d="m13.9 7.2 3 3"/></svg></button><button type="button" class="history-icon-button history-delete" data-delete-todo="${entry.id}" aria-label="Delete to-do"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6m4-6v6M9 7l.7-3h4.6L15 7m-8 0 1 13h8l1-13"/></svg></button></div></article>`;
    todoEntries.innerHTML = !items.length
      ? '<p class="empty">No to-dos yet. Add a note above to remember it for later.</p>'
      : items.map(row).join('');
  };
  const saveTodo = (entry, changes = {}) => {
    const updated = normalizeTodoRecord({
      ...entry, ...changes, id: entry.id || `${estuaryTodoPrefix}${crypto.randomUUID()}`,
      updatedAt: new Date().toISOString(), pendingSync: true,
    });
    if (!updated) return false;
    const index = data.todos.findIndex(item => item.id === updated.id);
    if (index < 0) data.todos.unshift(updated);
    else data.todos[index] = updated;
    save();
    syncTodoRecord(updated);
    renderHistory();
    return true;
  };
  const updateTodoAddButton = () => {
    addTodo.classList.toggle('hidden', !todoText.value.trim());
    syncHeaderAction();
  };
  todoText.addEventListener('input', updateTodoAddButton);
  updateTodoAddButton();
  todoForm.addEventListener('submit', event => {
    event.preventDefault();
    if (saveTodo({ text: todoText.value, createdAt: new Date().toISOString() })) {
      todoText.value = '';
      updateTodoAddButton();
      todoText.focus();
    }
  });
  todoEntries.addEventListener('click', event => {
    const edit = event.target.closest('[data-edit-todo]');
    const remove = event.target.closest('[data-delete-todo]');
    if (!edit && !remove) return;
    const entry = data.todos.find(item => item.id === (edit?.dataset.editTodo || remove.dataset.deleteTodo));
    if (!entry || entry.deleted) return;
    if (remove) {
      if (confirm('Delete this to-do?')) saveTodo(entry, { deleted: true });
      return;
    }
    editingTodoId = entry.id;
    todoEditText.value = entry.text;
    todoDialog.showModal();
    todoEditText.focus();
  });
  document.getElementById('closeTodo').onclick = () => todoDialog.close();
  document.getElementById('cancelTodo').onclick = () => todoDialog.close();
  todoDialog.addEventListener('click', event => {
    if (event.target === todoDialog) todoDialog.close();
  });
  document.getElementById('todoEditForm').addEventListener('submit', event => {
    event.preventDefault();
    const entry = data.todos.find(item => item.id === editingTodoId && !item.deleted);
    if (entry && saveTodo(entry, { text: todoEditText.value })) todoDialog.close();
  });
  const renderExtraIncomeHistory = () => {
    const legacyEntries = data.months
      .filter(month => num(month.cashOffset) > 0)
      .map(month => ({
        id: `legacy-${month.id}`,
        month: month.id,
        amount: num(month.cashOffset),
        category: 'Misc',
        createdAt: `${month.id}-01T00:00:00.000Z`,
        legacy: true,
      }));
    const sorted = [...data.extraIncome, ...legacyEntries].sort((a, b) =>
      String(b.createdAt).localeCompare(String(a.createdAt)),
    );
    historyCountEl.textContent = `${sorted.length} entr${sorted.length === 1 ? 'y' : 'ies'}`;
    trackChanges(
      'income',
      data.extraIncome,
      entry => entry.id,
      entry => [entry.amount, entry.month, entry.category, entry.description].join('|'),
    );
    const row = entry => {
      const created = new Date(entry.createdAt);
      const date = entry.legacy
        ? 'Imported total'
        : `Entered ${created.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`;
      const action = entry.legacy
        ? '<span class="history-legacy-label">Read only</span>'
        : `<button type="button" class="history-icon-button" data-edit-extra-income="${entry.id}" aria-label="Edit extra income"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 20 4.2-1 10.4-10.4a2.1 2.1 0 0 0-3-3L5.2 16 4 20Z"/><path d="m13.9 7.2 3 3"/></svg></button><button type="button" class="history-icon-button history-delete" data-delete-extra-income="${entry.id}" aria-label="Delete extra income"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6m4-6v6M9 7l.7-3h4.6L15 7m-8 0 1 13h8l1-13"/></svg></button>`;
      return `<article class="history-row extra-income-row"${changeHighlight('income', entry.id)}><div class="history-row-main"><b>${entry.category}</b>${entry.description ? `<p class="history-row-comment">${escapeHtml(entry.description)}</p>` : ''}<time${entry.legacy ? '' : ` datetime="${created.toISOString()}"`}>${date}</time></div><b class="history-row-amount income">+${money(entry.amount)}</b><div class="history-actions">${action}</div></article>`;
    };
    historyEntriesEl.innerHTML = historyGroupsHtml(
      sorted,
      row,
      entry => entry.amount,
      'Extra income you add will appear here.',
    );
  };

  setupHistoryTabs();
  renderHistory = () => {
    setupHistoryTabs();
    if (historyView === 'expenses') priorHistoryRender();
    else if (historyView === 'income') renderExtraIncomeHistory();
    else renderTodos();
    if (historyHead?.querySelector('h2')) historyHead.querySelector('h2').textContent = 'History';
    updateHistoryControls();
  };
  monthTable = months => priorMonthTable(months).replaceAll('Add cash offset', 'Add extra income');
  addCashOffset = monthId => openExtraIncome(monthId);
  openNotes = monthId => {
    priorOpenNotes(monthId);
    renderSpendingCalculation(monthId);
  };

  document.getElementById('extraIncomeCategories')?.addEventListener('click', event => {
    const button = event.target.closest('[data-extra-income-category]');
    if (button) setIncomeCategory(button.dataset.extraIncomeCategory);
  });
  document.getElementById('closeExtraIncome').onclick = () => extraIncomeDialog.close();
  document.getElementById('cancelExtraIncome').onclick = () => extraIncomeDialog.close();
  extraIncomeDialog.addEventListener('click', event => {
    if (event.target === extraIncomeDialog) extraIncomeDialog.close();
  });
  extraIncomeForm.addEventListener('submit', event => {
    event.preventDefault();
    const amount = num(extraIncomeAmount.value);
    const month = data.months.find(item => item.id === extraIncomeMonth.value);
    if (!(amount > 0) || !month) return;
    const existing = editingExtraIncomeId
      ? data.extraIncome.find(item => item.id === editingExtraIncomeId)
      : null;
    const entry = normalizeExtraIncomeRecord({
      id: existing?.id || crypto.randomUUID(),
      amount,
      month: month.id,
      category: extraIncomeCategory.value,
      description: extraIncomeDescription.value.trim(),
      createdAt: existing?.createdAt || new Date().toISOString(),
      updatedAt: existing ? new Date().toISOString() : undefined,
    });
    if (!entry) return;
    if (existing) {
      const previous = { ...existing };
      const oldMonth = data.months.find(item => item.id === previous.month);
      if (oldMonth) oldMonth.spending = round(oldMonth.spending + previous.amount);
      month.spending = round(month.spending - entry.amount);
      data.extraIncome[data.extraIncome.findIndex(item => item.id === existing.id)] = entry;
      updateCloudExtraIncome(previous, entry);
    } else {
      month.spending = round(month.spending - entry.amount);
      data.extraIncome.unshift(entry);
      addCloudExtraIncome(entry);
    }
    active = month.id;
    historyView = 'income';
    save();
    offerRecordUndo(existing?'Extra income edited':'Extra income added','extraIncome',existing,entry);
    extraIncomeDialog.close();
    notice.textContent = existing
      ? 'Extra income updated.'
      : `${money(entry.amount)} in extra income was subtracted from ${month.label} spending.`;
    render();
  });
  document.addEventListener('click', event => {
    const editButton = event.target.closest?.('[data-edit-extra-income]');
    if (editButton) {
      openExtraIncome(currentMonthKey(), editButton.dataset.editExtraIncome);
      return;
    }
    const button = event.target.closest?.('[data-delete-extra-income]');
    if (!button) return;
    const entry = data.extraIncome.find(item => item.id === button.dataset.deleteExtraIncome);
    if (!entry || !confirm('Delete this extra income entry? Its amount will be added back to Spending.'))
      return;
    const month = data.months.find(item => item.id === entry.month);
    if (month) month.spending = round(month.spending + entry.amount);
    data.extraIncome = data.extraIncome.filter(item => item.id !== entry.id);
    save();
    deleteCloudExtraIncome(entry);
    offerFinanceUndo('Extra income deleted',()=>{if(data.extraIncome.some(x=>x.id===entry.id))return;const m=data.months.find(x=>x.id===entry.month);if(!m)return;data.extraIncome.unshift(entry);m.spending=round(m.spending-entry.amount);save();queueLedger('extraIncome',entry);render();});
    collapseThenRender(button.closest('.history-row'));
  });
  document.addEventListener('click', event => {
    if (event.target.closest?.('.nav-tab')) requestAnimationFrame(syncHeaderAction);
  });
  afterRender(() => {
    document.querySelectorAll('[data-notes-month]').forEach(button => {
      const monthId = button.dataset.notesMonth;
      const hasExtraIncome =
        incomeForMonth(monthId).length > 0 ||
        num(data.months.find(month => month.id === monthId)?.cashOffset) > 0;
      if (hasExtraIncome) button.classList.add('has-notes');
      button.title = 'View spending calculation and notes';
      button.setAttribute('aria-label', `View spending calculation and notes for ${data.months.find(month => month.id === monthId)?.label || monthId}`);
    });
    if (notesDialog.open) renderSpendingCalculation(notesMonthId);
    syncHeaderAction();
  });
  render();
})();

(() => {
  const section = document.getElementById('investments');
  const summary = document.getElementById('investmentSummary');
  const accountGrid = document.getElementById('investmentAccountGrid');
  const entriesHost = document.getElementById('investmentEntries');
  const count = document.getElementById('investmentCount');
  const settingsHost = document.getElementById('investmentAccountSettings');
  const investmentDialog = document.getElementById('investmentDialog');
  const investmentForm = document.getElementById('investmentForm');
  const amountInput = document.getElementById('investmentAmount');
  const dateInput = document.getElementById('investmentDate');
  const accountInput = document.getElementById('investmentAccount');
  const descriptionInput = document.getElementById('investmentDescription');
  const dialogTitle = document.getElementById('investmentDialogTitle');
  const saveButton = document.getElementById('saveInvestment');
  const totalsDialog = document.getElementById('investmentTotalsDialog');
  const totalsForm = document.getElementById('investmentTotalsForm');
  const totalsFields = document.getElementById('investmentTotalFields');
  const accountDialog = document.getElementById('investmentAccountDialog');
  const accountForm = document.getElementById('investmentAccountForm');
  const newAccountName = document.getElementById('newInvestmentAccountName');
  const newAccountType = document.getElementById('newInvestmentAccountType');
  const headerAction = document.getElementById('addExpense');
  const expenseHeaderAction = headerAction?.onclick;
  const editIcon =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 20 4.2-1 10.4-10.4a2.1 2.1 0 0 0-3-3L5.2 16 4 20Z"/><path d="m13.9 7.2 3 3"/></svg>';
  const deleteIcon =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6m4-6v6M9 7l.7-3h4.6L15 7m-8 0 1 13h8l1-13"/></svg>';
  const palette = ['#35b9b1', '#efb43b', '#779fc2', '#f0845c', '#a58bd4', '#66a865', '#d8759d', '#6f91de'];
  let editingInvestmentId = '',
    chartSequence = 0;

  const localToday = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  };
  const colorAt = index => palette[index % palette.length];
  const accountById = id => data.settings.investmentAccounts.find(account => account.id === id);
  const activeAccounts = () => data.settings.investmentAccounts.filter(account => !account.archived);
  const is401k = account => account?.type === '401k';
  const isSavings = account => account?.type === 'Savings';
  const contributions = () =>
    data.investments.filter(entry => entry.contributionType === 'Your contribution' && entry.amount > 0);
  const balances = accountId =>
    data.investmentBalances
      .filter(entry => entry.accountId === accountId)
      .sort(
        (a, b) =>
          String(a.date).localeCompare(String(b.date)) ||
          String(a.updatedAt || a.createdAt).localeCompare(String(b.updatedAt || b.createdAt)),
      );
  const latestBalance = accountId => balances(accountId).at(-1);
  const currentAccountTotal = account => num(latestBalance(account.id)?.total ?? account.currentTotal);
  const inferred401kMonths = year => {
    const now = new Date(),
      current = now.getFullYear(),
      numeric = Number(year);
    return numeric < current ? 12 : numeric > current ? 0 : now.getMonth() + 1;
  };
  const actualContributions=(account,year)=>contributions().filter(e=>e.accountId===account.id&&e.date.startsWith(year));
  const estimated401k=(account,year)=>is401k(account)&&Array.from({length:inferred401kMonths(year)},(_,i)=>year+'-'+String(i+1).padStart(2,'0')).some(m=>!actualContributions(account,year).some(e=>e.date.startsWith(m)));
  const accountYearContribution=(account,year)=>round(contributionPoints(account,year).reduce((n,p)=>n+p.value,0));
  const contributionPoints=(account,year)=>Array.from({length:12},(_,index)=>{
    const month=year+'-'+String(index+1).padStart(2,'0');
    const actual=actualContributions(account,year).filter(e=>e.date.startsWith(month));
    const estimated=is401k(account)&&!actual.length&&index<inferred401kMonths(year);
    const value=isSavings(account)?0:estimated?round(num(account.yearlyContribution)/12):round(actual.reduce((n,e)=>n+e.amount,0));
    return {label:monthLabels[index].slice(0,3)+' '+year,value,estimated};
  });
  const balancePoints = account => {
    const monthly = new Map();
    balances(account.id).forEach(entry => monthly.set(entry.date.slice(0, 7), entry));
    return [...monthly.entries()].map(([month, entry]) => ({
      label: new Date(`${month}-01T12:00:00`).toLocaleDateString('en-US', {
        month: 'short',
        year: 'numeric',
      }),
      value: num(entry.total),
    }));
  };
  const monthsBetween = (from, to) =>
    (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 +
    Number(to.slice(5, 7)) -
    Number(from.slice(5, 7));
  // Market gain for the year: the change in balance minus your own contributions over the same span.
  // Measured from the last balance before 1 January, or the first one this year when there is none.
  const accountGain=(account,year)=>{
    if(isSavings(account))return null;
    const history=balances(account.id),start=year+'-01-01',end=year+'-12-31',latest=history.findLast(e=>e.date<=end),baseline=history.findLast(e=>e.date<start)||history.find(e=>e.date>=start&&e.date<=end);
    if(!latest||!baseline||baseline===latest)return null;
    const period=history.filter(e=>e.date>=baseline.date&&e.date<=latest.date);
    const flows=data.investments.filter(e=>e.accountId===account.id&&e.date>baseline.date&&e.date<=latest.date);
    const estimated=estimated401k(account,year);
    const estimateMonths=contributionPoints(account,year).filter((p,i)=>p.estimated&&year+'-'+String(i+1).padStart(2,'0')>baseline.date.slice(0,7)&&year+'-'+String(i+1).padStart(2,'0')<=latest.date.slice(0,7));
    const netFlow=round(flows.reduce((sum,e)=>sum+investmentFlow(e),0)+estimateMonths.reduce((n,p)=>n+p.value,0));
    const gain=round(latest.total-baseline.total-netFlow);
    const returns=estimated?{xirr:null,twr:null}:investmentReturns(period,flows);
    return {gain,percent:null,...returns,estimated,from:baseline.date,to:latest.date,label:(estimated?'Estimated market gain':'Market gain')+' · '+baseline.date+' to '+latest.date};
  };
  const signedMoney = value => `${value < 0 ? '−' : '+'}${money(Math.abs(value))}`;
  const gainStat = result =>
    result
      ? `<span class="investment-account-stat gain"><span>${result.label}</span><strong class="${result.gain < 0 ? 'bad' : 'good'}">${signedMoney(result.gain)}${result.xirr==null?'':`<small>Annualized XIRR ${result.xirr.toFixed(1)}%</small>`}${result.twr==null?'':`<small>Period TWR ${result.twr.toFixed(1)}%</small>`}</strong></span>`
      : '';
  const axisMoney = value => {
    const absolute = Math.abs(value),
      formatted =
        absolute >= 1000000
          ? `${round(value / 1000000)}M`
          : absolute >= 1000
            ? `${round(value / 1000)}k`
            : String(round(value));
    return displayMode ? maskDigits(`$${formatted}`) : `$${formatted}`;
  };
  const investmentLineChart = (points, color, label, emptyText) => {
    if (!points.length) return `<div class="investment-chart-empty">${emptyText}</div>`;
    const width = 520,
      height = 180,
      left = 48,
      right = 12,
      top = 12,
      bottom = 28,
      plotWidth = width - left - right,
      plotHeight = height - top - bottom,
      max = Math.max(1, ...points.map(point => point.value)),
      x = index => (points.length === 1 ? left : left + (index * plotWidth) / (points.length - 1)),
      y = value => top + ((max - value) * plotHeight) / max,
      path = points
        .map((point, index) => `${index ? 'L' : 'M'} ${x(index).toFixed(1)} ${y(point.value).toFixed(1)}`)
        .join(' '),
      indexes = [...new Set([0, Math.floor((points.length - 1) / 2), points.length - 1])],
      gradientId = `investment-fill-${chartSequence++}`;
    return `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeHtml(label)}"><defs><linearGradient id="${gradientId}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity=".2"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>${[max, max / 2, 0].map(value => `<g><line class="investment-chart-grid" x1="${left}" x2="${width - right}" y1="${y(value)}" y2="${y(value)}"/><text class="investment-chart-axis" x="${left - 7}" y="${y(value) + 4}" text-anchor="end">${axisMoney(value)}</text></g>`).join('')}<path d="${path} L ${x(points.length - 1)} ${height - bottom} L ${x(0)} ${height - bottom} Z" fill="url(#${gradientId})"/><path class="chart-line" pathLength="1" d="${path}" fill="none" stroke="${color}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>${points.map((point, index) => `<circle cx="${x(index)}" cy="${y(point.value)}" r="4" fill="${color}"><title>${escapeHtml(point.label)}: ${money(point.value)}</title></circle>`).join('')}${indexes.map(index => `<text class="investment-chart-axis" x="${x(index)}" y="${height - 8}" text-anchor="middle">${escapeHtml(points[index].label)}</text>`).join('')}</svg>`;
  };
  const investmentBarChart = (points, color, label, emptyText) => {
    if (!points.some(point => point.value > 0))
      return `<div class="investment-chart-empty">${emptyText}</div>`;
    const width = 520,
      height = 180,
      left = 48,
      right = 12,
      top = 12,
      bottom = 28,
      plotWidth = width - left - right,
      plotHeight = height - top - bottom,
      max = Math.max(1, ...points.map(point => point.value)),
      slot = plotWidth / points.length,
      barWidth = Math.max(4, slot * 0.6),
      y = value => top + ((max - value) * plotHeight) / max,
      indexes = [...new Set([0, Math.floor((points.length - 1) / 2), points.length - 1])];
    return `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeHtml(label)}">${[max, max / 2, 0].map(value => `<g><line class="investment-chart-grid" x1="${left}" x2="${width - right}" y1="${y(value)}" y2="${y(value)}"/><text class="investment-chart-axis" x="${left - 7}" y="${y(value) + 4}" text-anchor="end">${axisMoney(value)}</text></g>`).join('')}${points.map((point, index) => (point.value > 0 ? `<rect x="${(left + index * slot + (slot - barWidth) / 2).toFixed(1)}" y="${y(point.value).toFixed(1)}" width="${barWidth.toFixed(1)}" height="${(height - bottom - y(point.value)).toFixed(1)}" rx="3" fill="${color}"><title>${escapeHtml(point.label)}: ${money(point.value)}</title></rect>` : '')).join('')}${indexes.map(index => `<text class="investment-chart-axis" x="${(left + index * slot + slot / 2).toFixed(1)}" y="${height - 8}" text-anchor="middle">${escapeHtml(points[index].label)}</text>`).join('')}</svg>`;
  };
  const pieStyle = (values, colorIndexes = values.map((_, index) => index)) => {
    const total = values.reduce((sum, value) => sum + value, 0);
    if (!total) return 'var(--soft)';
    let start = 0;
    return `conic-gradient(${values
      .map((value, index) => {
        const from = start;
        start += (value / total) * 100;
        return `${colorAt(colorIndexes[index])} ${from}% ${start}%`;
      })
      .join(',')})`;
  };
  const pieCard = (
    title,
    subtitle,
    accounts,
    values,
    colorIndexes = accounts.map((_, index) => index),
    extra = '',
  ) => {
    const total = round(values.reduce((sum, value) => sum + value, 0));
    return `<article class="investment-summary-card"><div><h3>${title}</h3><p>${subtitle}</p>${extra}<div class="investment-legend">${accounts.map((account, index) => `<span><i style="--legend-color:${colorAt(colorIndexes[index])}"></i>${escapeHtml(account.name)} · ${money(values[index])}</span>`).join('')}</div></div><div class="investment-donut" style="--investment-pie:${pieStyle(values, colorIndexes)}" role="img" aria-label="${escapeHtml(title)}: ${money(total)}"><strong class="investment-donut-total">${money(total)}</strong></div></article>`;
  };
  const selectInvestmentAccount = id => {
    accountInput.value = id;
    document
      .querySelectorAll('[data-investment-account]')
      .forEach(button => button.classList.toggle('selected', button.dataset.investmentAccount === id));
  };
  const eligibleContributionAccounts = () => activeAccounts().filter(account => !isSavings(account));
  const renderAccountOptions = () => {
    const host = document.getElementById('investmentAccountOptions'),
      eligible = eligibleContributionAccounts();
    host.innerHTML = eligible
      .map(
        account =>
          `<button type="button" class="choice-option" data-investment-account="${account.id}">${escapeHtml(account.name)}</button>`,
      )
      .join('');
    return eligible;
  };
  const openInvestment = (entryId = '') => {
    const entry = entryId ? data.investments.find(item => item.id === entryId) : null,
      eligible = renderAccountOptions();
    if (!entry && !eligible.length) {
      notifyFinance('Add an active IRA or Brokerage account in Investment Settings first.');
      return;
    }
    editingInvestmentId = entry?.id || '';
    amountInput.value = entry ? round(entry.amount) : '';
    dateInput.value = entry?.date || localToday();
    descriptionInput.value = entry?.description || '';
    document.getElementById('investmentFlowType').value=entry?.contributionType||'Your contribution';
    selectInvestmentAccount(entry?.accountId || eligible[0]?.id || '');
    dialogTitle.textContent = entry ? 'Edit investment' : 'Add investment';
    saveButton.textContent = entry ? 'Save changes' : 'Add investment';
    investmentDialog.showModal();
    requestAnimationFrame(() => amountInput.focus());
  };
  const openTotals = () => {
    const accounts = activeAccounts();
    if (!accounts.length) {
      notifyFinance('Add an investment account first.');
      return;
    }
    totalsFields.innerHTML = accounts
      .map(
        account =>
          `<label><span>${escapeHtml(account.name)}<small>${escapeHtml(account.type)} · ${escapeHtml(latestBalance(account.id)?.date||"No dated balance")} · Previous ${money(currentAccountTotal(account))}</small></span><input type="number" min="0" step="0.01" inputmode="decimal" data-balance-account="${account.id}" placeholder="${round(currentAccountTotal(account))}" aria-label="Current total for ${escapeHtml(account.name)}"></label>`,
      )
      .join('');
    totalsDialog.showModal();
    requestAnimationFrame(() => totalsFields.querySelector('input')?.focus());
  };
  const accountCharts = (account, year, color) => {
    const showContributions = account.type === 'Brokerage';
    return `<div class="investment-account-charts${showContributions ? '' : ' single'}">${showContributions ? `<section class="investment-chart"><h4>Contributions · ${year}</h4><p>Monthly cash contributions</p>${investmentBarChart(contributionPoints(account, year), color, `${account.name} monthly contributions for ${year}`, 'Contributions will appear here.')}</section>` : ''}<section class="investment-chart"><h4>Total amount</h4><p>Entire monthly balance history</p>${investmentLineChart(balancePoints(account), color, `${account.name} total balance over time`, 'Use Update totals to begin this graph.')}</section></div>`;
  };
  const settingsRow = (account, index, total) => {
    const goalField = is401k(account) ? 'yearlyContribution' : 'annualGoal',
      goalLabel = is401k(account) ? 'Yearly Contribution' : 'Yearly Goal',
      goalValue = round(account[goalField]),
      name = escapeHtml(account.name),
      goalControl = isSavings(account)
        ? '<div class="investment-settings-goal-spacer" aria-hidden="true"></div>'
        : `<label>${goalLabel}<input type="number" min="0" step="0.01" inputmode="decimal" value="${goalValue}" data-investment-setting="${goalField}" data-investment-account-id="${account.id}"></label>`;
    return `<div class="investment-settings-row${account.archived ? ' is-archived' : ''}"><label>Account name<input type="text" maxlength="60" value="${name}" data-investment-setting="name" data-investment-account-id="${account.id}"></label><label>Type<select data-investment-setting="type" data-investment-account-id="${account.id}">${investmentAccountTypes.map(type => `<option${account.type === type ? ' selected' : ''}>${type}</option>`).join('')}</select></label>${goalControl}<div class="investment-settings-actions"><button type="button" class="button ghost investment-order-button" data-move-investment-account="${account.id}" data-direction="-1" aria-label="Move ${name} up" title="Move up"${index === 0 ? ' disabled' : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 15 6-6 6 6"/></svg></button><button type="button" class="button ghost investment-order-button" data-move-investment-account="${account.id}" data-direction="1" aria-label="Move ${name} down" title="Move down"${index === total - 1 ? ' disabled' : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button><button type="button" class="button ghost investment-archive-button" data-archive-investment-account="${account.id}">${account.archived ? 'Restore' : 'Archive'}</button></div></div>`;
  };
  const moveInvestmentAccount = (id, direction) => {
    const account = accountById(id);
    if (!account) return;
    const peers = data.settings.investmentAccounts.filter(item => item.archived === account.archived),
      peerIndex = peers.findIndex(item => item.id === id),
      target = peers[peerIndex + direction];
    if (!target) return;
    const from = data.settings.investmentAccounts.findIndex(item => item.id === id),
      to = data.settings.investmentAccounts.findIndex(item => item.id === target.id);
    [data.settings.investmentAccounts[from], data.settings.investmentAccounts[to]] = [
      data.settings.investmentAccounts[to],
      data.settings.investmentAccounts[from],
    ];
    save();
    syncInvestmentSettings();
    render();
  };
  const renderInvestments = () => {
    if (!section) return;
    chartSequence = 0;
    const today = localToday(),
      year = today.slice(0, 4),
      month = today.slice(0, 7),
      accounts = activeAccounts(),
      contributionAccounts = accounts.filter(account => !isSavings(account)),
      contributionValues = contributionAccounts.map(account => accountYearContribution(account, year)),
      contributionColorIndexes = contributionAccounts.map(account => accounts.indexOf(account)),
      balanceValues = accounts.map(currentAccountTotal),
      gains = accounts.map(account => accountGain(account, year)),
      measured = gains.filter(Boolean),
      totalGain = round(measured.reduce((sum, result) => sum + result.gain, 0)),
      gainSummary = measured.length
        ? `<p class="investment-gain-summary">${new Set(measured.map(result => result.label)).size === 1 ? measured[0].label : 'Market gain (different periods)'} <b class="${totalGain < 0 ? 'bad' : 'good'}">${signedMoney(totalGain)}</b></p>`
        : '';
    summary.innerHTML =
      pieCard(
        'Total Portfolio Value',
        'Latest balance update',
        accounts,
        balanceValues,
        undefined,
        gainSummary,
      ) +
      pieCard(
        'Total Added This Year',
        `Cash contributions through ${new Date(`${month}-01T12:00:00`).toLocaleDateString('en-US', { month: 'long' })}`,
        contributionAccounts,
        contributionValues,
        contributionColorIndexes,
      );
    accountGrid.innerHTML = accounts.length
      ? accounts
          .map((account, index) => {
            const yearContribution = accountYearContribution(account, year),
              currentTotal = balanceValues[index],
              goal = is401k(account) ? num(account.yearlyContribution) : num(account.annualGoal),
              progress = goal ? Math.min(100, (yearContribution / goal) * 100) : 0,
              color = colorAt(index),
              secondaryStats =
                goal > 0
                  ? `<span class="investment-account-stat"><span>${estimated401k(account,year)?'Estimated added this year':'Added this year'}</span><strong>${money(yearContribution)}</strong></span><span class="investment-account-stat"><span>${is401k(account) ? 'Yearly contribution' : 'Yearly goal'}</span><strong>${money(goal)}</strong></span>`
                  : '';
            if (isSavings(account))
              return `<article class="investment-account-card investment-savings-card"><div class="investment-account-info"><div class="investment-account-heading"><h3>${escapeHtml(account.name)}</h3><span class="investment-account-type">${escapeHtml(account.type)}</span></div><div class="investment-account-stats"><span class="investment-account-stat balance"><span>Current balance</span><strong>${money(currentTotal)}</strong></span></div></div></article>`;
            return `<article class="investment-account-card"><div class="investment-account-info"><div class="investment-account-heading"><h3>${escapeHtml(account.name)}</h3><span class="investment-account-type">${escapeHtml(account.type)}</span></div><div class="investment-account-stats"><span class="investment-account-stat balance"><span>Current balance</span><strong>${money(currentTotal)}</strong></span>${gainStat(gains[index])}${secondaryStats}</div></div>${goal ? `<div class="investment-progress" aria-label="${Math.round(progress)}% of yearly ${is401k(account) ? 'contribution' : 'goal'}"><i style="width:${progress}%;background:${color}"></i></div><p class="investment-goal-label"><span>${Math.round(progress)}%</span><span>${money(goal)}</span></p>` : ''}${accountCharts(account, year, color)}</article>`;
          })
          .join('')
      : '<div class="chart-empty">Add an investment account in Investment Settings.</div>';
    const sorted = [...data.investments].sort(
      (a, b) =>
        String(b.date).localeCompare(String(a.date)) ||
        String(b.createdAt).localeCompare(String(a.createdAt)),
    );
    count.textContent = `${sorted.length} contribution${sorted.length === 1 ? '' : 's'}`;
    entriesHost.innerHTML = sorted.length
      ? sorted
          .map(entry => {
            const account = accountById(entry.accountId),
              date = new Date(`${entry.date}T12:00:00`).toLocaleDateString('en-US', {
                month: 'short',
                day: 'numeric',
                year: 'numeric',
              });
            return `<article class="history-entry investment-entry"><span class="history-date"><b>${date}</b><time>${escapeHtml(entry.contributionType)}</time></span><span class="history-kind"><b>${escapeHtml(account?.name || 'Archived account')}</b><span>${escapeHtml(account?.type || 'Account')}</span></span><b class="history-final">${money(entry.amount)}</b><div class="history-actions"><button type="button" class="history-icon-button" data-edit-investment="${entry.id}" aria-label="Edit investment">${editIcon}</button><button type="button" class="history-icon-button history-delete" data-delete-investment="${entry.id}" aria-label="Delete investment">${deleteIcon}</button></div>${entry.description ? `<p class="history-comment">${escapeHtml(entry.description)}</p>` : ''}</article>`;
          })
          .join('')
      : '<div class="chart-empty">Investments you add will appear here.</div>';
    const active = data.settings.investmentAccounts.filter(account => !account.archived),
      archived = data.settings.investmentAccounts.filter(account => account.archived),
      renderSettingsRows = accounts =>
        accounts.map((account, index) => settingsRow(account, index, accounts.length)).join('');
    settingsHost.innerHTML =
      renderSettingsRows(active) +
      (archived.length
        ? `<h4 class="investment-archived-heading">Archived</h4>${renderSettingsRows(archived)}`
        : '');
  };
  const syncHeaderAction = () => {
    if (!headerAction) return;
    const activeTab = document.querySelector('.nav-tab.active')?.dataset.tab;
    if (activeTab === 'investments') {
      headerAction.textContent = '+ Add investment';
      headerAction.onclick = () => openInvestment();
    } else if (headerAction.textContent === '+ Add investment') {
      headerAction.textContent = '+ Add expense';
      headerAction.onclick = expenseHeaderAction;
    }
  };

  document.getElementById('investmentAccountOptions')?.addEventListener('click', event => {
    const button = event.target.closest('[data-investment-account]');
    if (button) selectInvestmentAccount(button.dataset.investmentAccount);
  });
  document.getElementById('closeInvestment').onclick = () => investmentDialog.close();
  document.getElementById('cancelInvestment').onclick = () => investmentDialog.close();
  investmentDialog.addEventListener('click', event => {
    if (event.target === investmentDialog) investmentDialog.close();
  });
  investmentForm.addEventListener('submit', event => {
    event.preventDefault();
    const existing = editingInvestmentId
        ? data.investments.find(item => item.id === editingInvestmentId)
        : null,
      entry = normalizeInvestmentRecord({
        id: existing?.id || crypto.randomUUID(),
        accountId: accountInput.value,
        date: dateInput.value,
        amount: num(amountInput.value),
        contributionType: document.getElementById('investmentFlowType').value,
        description: descriptionInput.value.trim(),
        createdAt: existing?.createdAt || new Date().toISOString(),
        updatedAt: existing ? new Date().toISOString() : undefined,
      });
    if (!entry) return;
    if (existing) data.investments[data.investments.findIndex(item => item.id === existing.id)] = entry;
    else data.investments.unshift(entry);
    save();
    syncInvestmentRecord(entry);
    offerRecordUndo(existing?'Investment edited':'Investment added','investments',existing,entry);
    investmentDialog.close();
    render();
  });
  entriesHost.addEventListener('click', event => {
    const edit = event.target.closest('[data-edit-investment]'),
      remove = event.target.closest('[data-delete-investment]');
    if (edit) openInvestment(edit.dataset.editInvestment);
    if (remove) {
      const entry = data.investments.find(item => item.id === remove.dataset.deleteInvestment);
      if (!entry || !confirm('Delete this investment contribution?')) return;
      data.investments = data.investments.filter(item => item.id !== entry.id);
      save();
      deleteCloudInvestment(entry.id);
      offerFinanceUndo('Investment deleted',()=>{if(data.investments.some(x=>x.id===entry.id))return;data.investments.unshift(entry);save();syncInvestmentRecord(entry);render();});
      render();
    }
  });
  document.getElementById('updateInvestmentTotals').onclick = event => {
    event.preventDefault();
    event.stopPropagation();
    openTotals();
  };
  document.getElementById('closeInvestmentTotals').onclick = () => totalsDialog.close();
  document.getElementById('cancelInvestmentTotals').onclick = () => totalsDialog.close();
  totalsDialog.addEventListener('click', event => {
    if (event.target === totalsDialog) totalsDialog.close();
  });
  totalsForm.addEventListener('submit', event => {
    event.preventDefault();
    const date = localToday(),
      now = new Date().toISOString(),
      records = [...totalsFields.querySelectorAll('[data-balance-account]')]
        .map(input => {
          const account = accountById(input.dataset.balanceAccount),
            raw = input.value.trim();
          if(!account || raw === '' || !Number.isFinite(Number(raw))) return null;
          const total = safeNumber(raw, 0),
            existing = data.investmentBalances.find(
              item => item.accountId === account.id && item.date === date,
            );
          return normalizeInvestmentBalanceRecord({
            id: existing?.id || `${account.id}-${date}`,
            accountId: account.id,
            date,
            total,
            createdAt: existing?.createdAt || now,
            updatedAt: existing ? now : undefined,
          });
        })
        .filter(Boolean);
    if(!records.length){totalsDialog.close();return;}
    if(!confirm('Save '+records.length+' explicitly entered balances? Blank accounts will not be changed.'))return;
    records.forEach(record => {
      const index = data.investmentBalances.findIndex(
        item => item.accountId === record.accountId && item.date === record.date,
      );
      if (index >= 0) data.investmentBalances[index] = record;
      else data.investmentBalances.push(record);
      syncInvestmentBalanceRecord(record);
    });
    save();
    totalsDialog.close();
    render();
  });
  document.getElementById('addInvestmentAccount').onclick = () => {
    accountForm.reset();
    newAccountType.value = 'IRA';
    accountDialog.showModal();
    requestAnimationFrame(() => newAccountName.focus());
  };
  document.getElementById('closeInvestmentAccount').onclick = () => accountDialog.close();
  document.getElementById('cancelInvestmentAccount').onclick = () => accountDialog.close();
  accountDialog.addEventListener('click', event => {
    if (event.target === accountDialog) accountDialog.close();
  });
  accountForm.addEventListener('submit', event => {
    event.preventDefault();
    const account = normalizeInvestmentAccount({
      id: `investment-account-${crypto.randomUUID()}`,
      name: newAccountName.value,
      type: newAccountType.value,
      annualGoal: 0,
      yearlyContribution: 0,
      currentTotal: 0,
      archived: false,
      createdAt: new Date().toISOString(),
    });
    if (!account) return;
    data.settings.investmentAccounts.push(account);
    save();
    syncInvestmentSettings();
    accountDialog.close();
    render();
  });
  settingsHost.addEventListener('change', event => {
    const input = event.target.closest('[data-investment-setting]');
    if (!input) return;
    const account = accountById(input.dataset.investmentAccountId);
    if (!account) return;
    const field = input.dataset.investmentSetting;
    if (field === 'name') account.name = safeText(input.value || 'Account', 60).trim() || 'Account';
    else if (field === 'type' && investmentAccountTypes.includes(input.value)) {
      account.type = input.value;
      if (is401k(account)) account.annualGoal = 0;
      else account.yearlyContribution = 0;
      if (isSavings(account)) account.annualGoal = 0;
    } else account[field] = safeNumber(input.value, 0);
    save();
    syncInvestmentSettings();
    render();
  });
  settingsHost.addEventListener('click', event => {
    const move = event.target.closest('[data-move-investment-account]');
    if (move) {
      moveInvestmentAccount(move.dataset.moveInvestmentAccount, Number(move.dataset.direction));
      return;
    }
    const button = event.target.closest('[data-archive-investment-account]');
    if (!button) return;
    const account = accountById(button.dataset.archiveInvestmentAccount);
    if (!account) return;
    if (
      !account.archived &&
      !confirm(`Archive ${account.name}? Its contribution and balance history will be preserved.`)
    )
      return;
    account.archived = !account.archived;
    save();
    syncInvestmentSettings();
    render();
  });
  document.addEventListener('click', event => {
    if (event.target.closest?.('.nav-tab')) requestAnimationFrame(syncHeaderAction);
  });
  afterRender(() => {
    if(tabVisible('investments'))renderInvestments();
    syncHeaderAction();
    if (displayMode) applyDisplayMode();
  });
  renderInvestments();
  syncHeaderAction();
  if (displayMode) applyDisplayMode();
})();

// Travel and Dining are tracked as expense categories from the month Estuary began.
// Earlier travel comes from yearly totals entered by hand, spread evenly across the months they cover.
const trackedCategoryStart = '2026-09';
// Private historical totals are stored in authenticated settings.
const historicTravel = new Proxy({}, {get: (_, year) => data.settings.historicTravel?.[year]});
function historicalTravelForMonth(monthId) {
  const history = historicTravel[monthId.slice(0, 4)];
  const monthNumber = Number(monthId.slice(5, 7));
  if (!history || monthNumber > history.months) return 0;
  const baseCents = Math.floor((history.total * 100) / history.months);
  const cents =
    monthNumber === history.months ? history.total * 100 - baseCents * (history.months - 1) : baseCents;
  return cents / 100;
}
function trackedSpending(monthId,matches){
  if(!renderingFinance)return EstuaryFinance.sum(data.entries.filter(e=>e.month===monthId&&e.type==='Spending'&&matches(e)).map(e=>e.final));
  if(!renderLedgerIndex){renderLedgerIndex=new Map();for(const e of data.entries){if(!renderLedgerIndex.has(e.month))renderLedgerIndex.set(e.month,[]);renderLedgerIndex.get(e.month).push(e);}}
  return EstuaryFinance.sum((renderLedgerIndex.get(monthId)||[]).filter(e=>e.type==='Spending'&&matches(e)).map(e=>e.final));
}
function travelForMonth(monthId) {
  return monthId < trackedCategoryStart
    ? historicalTravelForMonth(monthId)
    : trackedSpending(monthId, entry => entry.subcategory === 'Travel');
}
function diningForMonth(monthId) {
  return monthId < trackedCategoryStart ? 0 : trackedSpending(monthId, entry => entry.category === 'Dining');
}
// Travel for a year, optionally only through a given month ('01'-'12').
function travelYearTotal(year, throughMonth = '12') {
  let total = 0;
  for (let month = 1; month <= Number(throughMonth); month++)
    total += travelForMonth(`${year}-${String(month).padStart(2, '0')}`);
  return round(total);
}

(() => {
  let spendingMetric = 'all';
  const spendingPoints = metric =>
    chartMonths().map(month => {
      let value = num(month.spending);
      if (metric === 'travel') value = travelForMonth(month.id);
      if (metric === 'dining') value = diningForMonth(month.id);
      const year = month.id.slice(0, 4);
      const partialYear = historicTravel[year]?.months < 12 || year === currentMonthKey().slice(0, 4);
      return {
        label: month.label,
        value: round(value),
        secondaryLabel: metric === 'travel' ? `${year} ${partialYear ? 'so far' : 'total'}` : '',
        secondaryValue: metric === 'travel' ? money(travelYearTotal(year)) : '',
      };
    });
  const spendingTabs = () =>
    `<div class="bill-tabs spending-tabs">${[
      ['all', 'All'],
      ['travel', 'Travel'],
      ['dining', 'Dining'],
    ]
      .map(
        ([value, label]) =>
          `<button class="${spendingMetric === value ? 'selected' : ''}" data-spending-series="${value}">${label}</button>`,
      )
      .join('')}</div>`;

  const previousRenderCharts = renderCharts;
  renderCharts = () => {
    previousRenderCharts();
    document.getElementById('categoryBarsChart')?.remove();
    const spendingCard = [...document.querySelectorAll('#chartArea .chart-grid .chart-card')].find(
      card => card.querySelector('h3')?.textContent.trim() === 'Spending',
    );
    if (spendingCard) {
      const points = spendingPoints(spendingMetric);
      spendingCard.outerHTML = chartCard('Spending', points, '#f0845c', spendingTabs());
      if (spendingMetric === 'travel') {
        const replacement = [...document.querySelectorAll('#chartArea .chart-grid .chart-card')].find(
          card => card.querySelector('h3')?.textContent.trim() === 'Spending',
        );
        replacement?.querySelectorAll('.chart-point').forEach((point, index) => {
          point.dataset.chartSecondaryLabel = points[index]?.secondaryLabel || '';
          point.dataset.chartSecondaryValue = points[index]?.secondaryValue || '';
        });
      }
    }
  };
  document.addEventListener('click', event => {
    const button = event.target.closest?.('[data-spending-series]');
    if (!button) return;
    spendingMetric = button.dataset.spendingSeries;
    renderCharts();
  });
  render();
})();

(() => {
  showChartTooltip = (point, event) => {
    const secondaryLabel = point.dataset.chartSecondaryLabel || '3-month average';
    const secondaryValue = point.dataset.chartSecondaryValue || point.dataset.chartAverage;
    chartTooltip.innerHTML = `<b>${escapeHtml(point.dataset.chartLabel)}</b><span>${escapeHtml(point.dataset.chartValue)}</span>${secondaryValue ? `<span>${escapeHtml(secondaryLabel)}: ${escapeHtml(secondaryValue)}</span>` : ''}`;
    const gap = 14,
      width = chartTooltip.offsetWidth,
      height = chartTooltip.offsetHeight;
    const left = Math.min(window.innerWidth - width - 10, Math.max(10, event.clientX + gap));
    const top = Math.min(window.innerHeight - height - 10, Math.max(10, event.clientY - height - gap));
    chartTooltip.style.left = `${left}px`;
    chartTooltip.style.top = `${top}px`;
    chartTooltip.classList.add('visible');
  };

  const insightHost = document.getElementById('overviewInsights');
  let insightSignature = '';
  let selectedInsights = [];
  const shuffled = values => {
    const copy = [...values];
    for (let index = copy.length - 1; index > 0; index--) {
      const swap = Math.floor(Math.random() * (index + 1));
      [copy[index], copy[swap]] = [copy[swap], copy[index]];
    }
    return copy;
  };
  const renderRandomInsights = () => {
    if (!insightHost) return;
    const current = currentMonthKey();
    const completed = data.months
      .filter(month => month.id < current && monthHasData(month))
      .sort((a, b) => a.id.localeCompare(b.id));
    const latest = completed.at(-1);
    if (!latest) {
      insightHost.classList.add('hidden');
      return;
    }
    const messages = [];
    const latestMonthName = monthLabels[Number(latest.id.slice(5, 7)) - 1];
    const [latestYear, latestMonthNumber] = latest.id.split('-').map(Number);
    const priorDate = new Date(latestYear, latestMonthNumber - 2, 1);
    const priorId = `${priorDate.getFullYear()}-${String(priorDate.getMonth() + 1).padStart(2, '0')}`;
    const previous = data.months.find(month => month.id === priorId);
    const shortMonth = month => monthLabels[Number(month.id.slice(5, 7)) - 1].slice(0, 3);
    // Costs are good news when they fall; savings when they rise.
    const addMonthlyChange = (
      label,
      currentValue,
      previousValue,
      { up = 'rose', down = 'fell', higherIsBetter = false } = {},
    ) => {
      const difference = round(num(currentValue) - num(previousValue));
      if (Math.abs(difference) < 1) return;
      messages.push(
        `${label} ${tone(`${difference > 0 ? up : down} ${money(Math.abs(difference))}`, difference > 0 === higherIsBetter)} from ${shortMonth(previous)} to ${shortMonth(latest)}.`,
      );
    };
    if (previous && monthHasData(previous)) {
      addMonthlyChange('Spending', latest.spending, previous.spending);
      if (num(latest.groceries) || num(previous.groceries))
        addMonthlyChange('Groceries', latest.groceries, previous.groceries);
      const latestUtilities = num(latest.water) + num(latest.electricity) + num(latest.gas);
      const previousUtilities = num(previous.water) + num(previous.electricity) + num(previous.gas);
      if (latestUtilities || previousUtilities)
        addMonthlyChange('Your combined utility bills', latestUtilities, previousUtilities);
      addMonthlyChange('Savings', total(latest).saved, total(previous).saved, {
        up: 'improved by',
        down: 'fell by',
        higherIsBetter: true,
      });
      const latestIncome = num(total(latest).income),
        previousIncome = num(total(previous).income);
      if (latestIncome > 0 && previousIncome > 0) {
        const latestRate = round((total(latest).saved / latestIncome) * 100),
          previousRate = round((total(previous).saved / previousIncome) * 100),
          rateDifference = round(latestRate - previousRate);
        if (Math.abs(rateDifference) >= 1)
          messages.push(
            `Your savings rate was <b>${latestRate}%</b> in ${shortMonth(latest)}, ${tone(`${Math.abs(rateDifference)} points ${rateDifference > 0 ? 'higher' : 'lower'}`, rateDifference > 0)} than ${shortMonth(previous)}.`,
          );
      }
      const entryTotal = (monthId, predicate) =>
        round(
          data.entries
            .filter(entry => entry.month === monthId && entry.type === 'Spending' && predicate(entry))
            .reduce((sum, entry) => sum + num(entry.final), 0),
        );
      const latestDining = entryTotal(latest.id, entry => entry.category === 'Dining'),
        previousDining = entryTotal(previous.id, entry => entry.category === 'Dining');
      if (latestDining || previousDining) addMonthlyChange('Dining', latestDining, previousDining);
      const extraIncomeFor = monthId =>
        round(
          data.extraIncome
            .filter(entry => entry.month === monthId)
            .reduce((sum, entry) => sum + num(entry.amount), 0),
        );
      const latestExtra = extraIncomeFor(latest.id),
        previousExtra = extraIncomeFor(previous.id);
      if (latestExtra || previousExtra) {
        const extraDifference = round(latestExtra - previousExtra);
        if (Math.abs(extraDifference) >= 1)
          messages.push(
            `Extra Income was <b>${money(latestExtra)}</b> in ${shortMonth(latest)}, ${tone(`${money(Math.abs(extraDifference))} ${extraDifference > 0 ? 'more' : 'less'}`, extraDifference > 0)} than ${shortMonth(previous)}.`,
          );
      }
    }
    const previousThree = completed.slice(-4, -1);
    if (previousThree.length === 3) {
      const average = previousThree.reduce((sum, month) => sum + num(month.spending), 0) / 3;
      const difference = round(num(latest.spending) - average);
      if (Math.abs(difference) >= 1)
        messages.push(
          `Spending in <b>${latestMonthName.slice(0, 3)}</b> is ${tone(`${money(Math.abs(difference))} ${difference < 0 ? 'below' : 'above'}`, difference < 0)} your three-month average.`,
        );
    }
    const lastYearMonth = data.months.find(
      month => month.id === `${Number(latest.id.slice(0, 4)) - 1}-${latest.id.slice(5)}`,
    );
    if (lastYearMonth && num(lastYearMonth.spending) > 0) {
      const difference = round(num(latest.spending) - num(lastYearMonth.spending));
      if (Math.abs(difference) >= 1)
        messages.push(
          `You spent ${tone(`${money(Math.abs(difference))} ${difference < 0 ? 'less' : 'more'}`, difference < 0)} than last ${latestMonthName}.`,
        );
    }
    if (lastYearMonth && num(lastYearMonth.groceries) > 0) {
      const change = round(
        ((num(latest.groceries) - num(lastYearMonth.groceries)) / num(lastYearMonth.groceries)) * 100,
      );
      if (change)
        messages.push(
          `Food is ${tone(`${Math.abs(change)}% ${change > 0 ? 'above' : 'below'}`, change < 0)} last ${latestMonthName}.`,
        );
    }
    const year = Number(latest.id.slice(0, 4)),
      cutoff = latest.id.slice(5);
    const thisYear = completed.filter(
      month => month.id.startsWith(`${year}-`) && month.id.slice(5) <= cutoff,
    );
    const savedToDate = thisYear.reduce((sum, month) => sum + total(month).saved, 0);
    const savedLastYear = data.months
      .filter(month => monthHasData(month)&&month.id.startsWith(`${year - 1}-`) && month.id.slice(5) <= cutoff)
      .reduce((sum, month) => sum + total(month).saved, 0);
    const savedDifference = round(savedToDate - savedLastYear);
    if (savedDifference)
      messages.push(
        `You've saved ${tone(`${money(Math.abs(savedDifference))} ${savedDifference > 0 ? 'more' : 'less'}`, savedDifference > 0)} than this point last year.`,
      );
    if (savedToDate)
      messages.push(`You've saved ${tone(money(savedToDate), savedToDate > 0)} so far in ${year}.`);
    const travelToDate = travelYearTotal(year, cutoff);
    const spendingToDate = round(thisYear.reduce((sum, month) => sum + num(month.spending), 0));
    if (travelToDate > 0 && spendingToDate > 0) {
      const travelShare = Math.round((travelToDate / spendingToDate) * 100);
      messages.push(`Travel represents <b>${travelShare}%</b> of Spending so far in ${year}.`);
    }
    if (thisYear.length) {
      const best = [...thisYear].sort((a, b) => total(b).saved - total(a).saved)[0];
      messages.push(
        `<b>${monthLabels[Number(best.id.slice(5, 7)) - 1]}</b> is your strongest savings month this year at ${tone(money(total(best).saved), true)}.`,
      );
    }
    const recent = completed.slice(-12);
    if (recent.length >= 3) {
      const lowest = [...recent].sort((a, b) => num(a.spending) - num(b.spending))[0];
      messages.push(
        `<b>${lowest.label}</b> had your lowest Spending total in the last ${recent.length} months: ${tone(money(lowest.spending), true)}.`,
      );
    }
    let streak = 0;
    for (let index = completed.length - 1; index >= 0 && total(completed[index]).saved > 0; index--) streak++;
    if (streak >= 2)
      messages.push(`You've saved money for ${tone(`${streak} completed months`, true)} in a row.`);
    const activeAccountIds = new Set(
      (data.settings.investmentAccounts || [])
        .filter(account => !account.archived)
        .map(account => account.id),
    );
    const balanceSnapshots = new Map();
    data.investmentBalances.forEach(entry => {
      if (!activeAccountIds.has(entry.accountId)) return;
      if (!balanceSnapshots.has(entry.date))
        balanceSnapshots.set(entry.date, { total: 0, accounts: new Set() });
      const snapshot = balanceSnapshots.get(entry.date);
      snapshot.total += num(entry.total);
      snapshot.accounts.add(entry.accountId);
    });
    const completeSnapshots = [...balanceSnapshots.entries()]
      .filter(([, snapshot]) => activeAccountIds.size && snapshot.accounts.size === activeAccountIds.size)
      .sort(([a], [b]) => a.localeCompare(b));
    if (completeSnapshots.length >= 2) {
      const [previousDate, previousSnapshot] = completeSnapshots.at(-2),
        [latestDate, latestSnapshot] = completeSnapshots.at(-1),
        difference = round(latestSnapshot.total - previousSnapshot.total);
      if (Math.abs(difference) >= 1) {
        const since = new Date(`${previousDate}T12:00:00`).toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
        });
        messages.push(
          `Your portfolio is ${tone(`${money(Math.abs(difference))} ${difference > 0 ? 'higher' : 'lower'}`, difference > 0)} than its ${since} update.`,
        );
      }
    }
    const signature = messages.join('\n');
    if (signature !== insightSignature) {
      insightSignature = signature;
      selectedInsights = shuffled(messages).slice(0, 3);
    }
    insightHost.innerHTML = selectedInsights
      .map(message => `<p class="overview-insight">${message}</p>`)
      .join('');
    insightHost.classList.toggle('hidden', !selectedInsights.length);
  };
  afterRender(() => {
    if(tabVisible('overview'))renderRandomInsights();
    if (displayMode) applyDisplayMode();
  });
  renderRandomInsights();
  if (displayMode) applyDisplayMode();
})();

(() => {
  const updateSavingsLatest = () => {
    const savingsCard = [...document.querySelectorAll('#chartArea .chart-grid .chart-card')].find(
      card => card.querySelector('h3')?.textContent.trim() === 'Savings',
    );
    const lastMonth = data.months.find(month => month.id === previousMonthId(currentMonthKey()));
    const value = savingsCard?.querySelector('.chart-value');
    if (value) value.textContent = `Last month: ${money(lastMonth ? total(lastMonth).saved : 0)}`;
  };
  const previousRenderCharts = renderCharts;
  renderCharts = () => {
    previousRenderCharts();
    updateSavingsLatest();
  };
  render();
})();

(() => {
  const highlightCurrentMonth = () => {
    document
      .querySelectorAll('.monthly-table tr.current-month-row')
      .forEach(row => row.classList.remove('current-month-row'));
    document
      .querySelector(`.monthly-table [data-month="${currentMonthKey()}"]`)
      ?.closest('tr')
      ?.classList.add('current-month-row');
  };
  afterRender(() => {
    highlightCurrentMonth();
    if (displayMode) applyDisplayMode();
  });
  highlightCurrentMonth();
})();

(() => {
  const section = document.getElementById('accounts');
  const content = document.getElementById('accountsContent');
  const dialog = document.getElementById('accountDialog');
  const form = document.getElementById('accountForm');
  const title = document.getElementById('accountDialogTitle');
  const nameInput = document.getElementById('accountName');
  const kindInput = document.getElementById('accountKind');
  const useInput = document.getElementById('accountUse');
  const bonusInput = document.getElementById('accountSignupBonus');
  const statusInput = document.getElementById('accountStatus');
  const imageInput = document.getElementById('accountImageFile');
  const imagePreview = document.getElementById('accountImagePreview');
  const imageStatus = document.getElementById('accountImageStatus');
  const saveButton = document.getElementById('saveAccount');
  const headerAction = document.getElementById('addExpense');
  const defaultHeaderAction = headerAction?.onclick;
  const cardIcon =
    '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2" stroke="currentColor" stroke-width="1.7"/><path d="M3 10h18M7 15h4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>';
  let editingAccountId = '';
  let draftSvg = '';

  const svgUrl = svg => (svg ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` : '');
  const artwork = (account, preview = false) =>
    account?.imageSvg
      ? `<img src="${svgUrl(account.imageSvg)}" alt="${preview ? '' : 'Artwork for ' + escapeHtml(account.name)}">`
      : `<span class="account-placeholder">${cardIcon}</span>`;
  const selectKind = kind => {
    kindInput.value = kind;
    document
      .querySelectorAll('[data-account-kind]')
      .forEach(button => button.classList.toggle('selected', button.dataset.accountKind === kind));
  };
  const renderPreview = () => {
    imagePreview.innerHTML = artwork(
      draftSvg ? { imageSvg: draftSvg, name: nameInput.value || 'Account' } : null,
      true,
    );
    document.getElementById('removeAccountImage').disabled = !draftSvg;
  };
  const openAccount = (id = '') => {
    const account = id ? data.accounts.find(item => item.id === id) : null;
    editingAccountId = account?.id || '';
    draftSvg = account?.imageSvg || '';
    nameInput.value = account?.name || '';
    useInput.value = account?.use || '';
    bonusInput.value = account?.signupBonus || '';
    statusInput.value = account?.status || 'Active';
    selectKind(account?.kind || 'Credit Card');
    title.textContent = account ? 'Edit account' : 'Add account';
    saveButton.textContent = account ? 'Save changes' : 'Add account';
    imageStatus.textContent = 'SVG only · maximum 100 KB';
    renderPreview();
    dialog.showModal();
    requestAnimationFrame(() => nameInput.focus());
  };
  const editIcon =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 20 4.2-1 10.4-10.4a2.1 2.1 0 0 0-3-3L5.2 16 4 20Z"/><path d="m13.9 7.2 3 3"/></svg>';
  const deleteIcon =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6m4-6v6M9 7l.7-3h4.6L15 7m-8 0 1 13h8l1-13"/></svg>';
  const cardMarkup = account =>
    `<article class="account-card"><div class="account-card-art">${artwork(account)}<div class="account-card-actions"><button type="button" class="account-card-action" data-edit-account="${account.id}" aria-label="Edit ${escapeHtml(account.name)}" title="Edit">${editIcon}</button><button type="button" class="account-card-action account-delete" data-delete-account="${account.id}" aria-label="Delete ${escapeHtml(account.name)}" title="Delete">${deleteIcon}</button></div></div><div class="account-card-body"><div class="account-card-title"><h4>${escapeHtml(account.name)}</h4></div>${account.use ? `<p class="account-card-use">${escapeHtml(account.use)}</p>` : ''}${account.signupBonus ? `<div class="account-card-copy"><small>Signup bonus</small><p>${escapeHtml(account.signupBonus)}</p></div>` : ''}</div></article>`;
  const groupMarkup = (kind, label, showHeading = true) => {
    const matching = data.accounts
        .filter(account => account.kind === kind)
        .sort((a, b) => a.name.localeCompare(b.name)),
      active = matching.filter(account => account.status === 'Active'),
      closed = matching.filter(account => account.status === 'Closed');
    return `<section class="accounts-group">${showHeading ? `<div class="accounts-group-head"><h3>${label}</h3><span>${matching.length}</span></div>` : ''}${active.length ? `<div class="accounts-grid">${active.map(cardMarkup).join('')}</div>` : `<div class="accounts-empty">No active ${label.toLowerCase()} yet.</div>`}${closed.length ? `<details class="accounts-closed"><summary>Closed · ${closed.length}</summary><div class="accounts-grid">${closed.map(cardMarkup).join('')}</div></details>` : ''}</section>`;
  };
  const renderAccounts = () => {
    if (content)
      content.innerHTML =
        groupMarkup('Credit Card', 'Credit Cards', false) + groupMarkup('Bank Account', 'Bank Accounts');
  };
  const syncHeaderAction = () => {
    if (!headerAction) return;
    const activeTab = document.querySelector('.nav-tab.active')?.dataset.tab;
    if (activeTab === 'accounts') {
      headerAction.textContent = '+ Add account';
      headerAction.onclick = () => openAccount();
    } else if (headerAction.textContent === '+ Add account') {
      headerAction.textContent = '+ Add expense';
      headerAction.onclick = defaultHeaderAction;
    }
  };

  document.querySelector('.account-kind-options')?.addEventListener('click', event => {
    const button = event.target.closest('[data-account-kind]');
    if (button) selectKind(button.dataset.accountKind);
  });
  imageInput.addEventListener('change', async () => {
    const file = imageInput.files?.[0];
    imageInput.value = '';
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.svg') && file.type !== 'image/svg+xml') {
      imageStatus.textContent = 'Choose an SVG file.';
      return;
    }
    if (file.size > 100000) {
      imageStatus.textContent = 'That SVG is over the 100 KB limit.';
      return;
    }
    const cleaned = sanitizeAccountSvgMarkup(await file.text());
    if (!cleaned) {
      imageStatus.textContent = 'That SVG could not be safely imported.';
      return;
    }
    draftSvg = cleaned;
    imageStatus.textContent = 'SVG cleaned and ready to save.';
    renderPreview();
  });
  document.getElementById('removeAccountImage').onclick = () => {
    draftSvg = '';
    imageStatus.textContent = 'Image removed. Save to apply.';
    renderPreview();
  };
  document.getElementById('closeAccount').onclick = () => dialog.close();
  document.getElementById('cancelAccount').onclick = () => dialog.close();
  dialog.addEventListener('click', event => {
    if (event.target === dialog) dialog.close();
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    const existing = editingAccountId ? data.accounts.find(item => item.id === editingAccountId) : null;
    const account = normalizeAccountRecord({
      id: existing?.id || crypto.randomUUID(),
      kind: kindInput.value,
      name: nameInput.value,
      use: useInput.value,
      signupBonus: bonusInput.value,
      status: statusInput.value,
      imageSvg: draftSvg,
      createdAt: existing?.createdAt || new Date().toISOString(),
      updatedAt: existing ? new Date().toISOString() : undefined,
    });
    if (!account) return;
    if (existing) data.accounts[data.accounts.findIndex(item => item.id === existing.id)] = account;
    else data.accounts.push(account);
    save();
    syncAccountRecord(account);
    offerRecordUndo(existing?'Account edited':'Account added','accounts',existing,account);
    dialog.close();
    render();
  });
  content?.addEventListener('click', event => {
    const edit = event.target.closest('[data-edit-account]'),
      remove = event.target.closest('[data-delete-account]');
    if (edit) {
      openAccount(edit.dataset.editAccount);
      return;
    }
    if (remove) {
      const account = data.accounts.find(item => item.id === remove.dataset.deleteAccount);
      if (!account || !confirm(`Delete ${account.name}?`)) return;
      data.accounts = data.accounts.filter(item => item.id !== account.id);
      save();
      deleteCloudAccount(account.id);
      offerFinanceUndo('Account deleted',()=>{if(!data.accounts.some(a=>a.id===account.id)){data.accounts.push(account);save();syncAccountRecord(account);render();}});
      render();
    }
  });
  document.addEventListener('click', event => {
    if (event.target.closest?.('.nav-tab')) requestAnimationFrame(syncHeaderAction);
  });
  document.addEventListener(
    'change',
    event => {
      if (event.target?.id !== 'restoreBackupFile') return;
      event.stopImmediatePropagation();
      void restoreBackup(event);
    },
    true,
  );
  afterRender(() => {
    if(tabVisible('accounts'))renderAccounts();
    syncHeaderAction();
    if (displayMode) applyDisplayMode();
  });
  renderAccounts();
  syncHeaderAction();
  if (displayMode) applyDisplayMode();
})();

// Overview figures count to their new value when they change (e.g. after adding an expense).
(() => {
  const previous = new Map();
  const parseMoney = text => {
    const value = Number(String(text).replace(/[^0-9.-]/g, ''));
    return Number.isFinite(value) ? value : null;
  };
  let frame = 0;
  afterRender(() => {
    cancelAnimationFrame(frame);
    const changes = [...document.querySelectorAll('#metrics .metric strong')]
      .map((element, index) => {
        const to = parseMoney(element.textContent),
          from = previous.get(index);
        previous.set(index, to);
        return { element, from, to };
      })
      .filter(({ from, to }) => from != null && to != null && Math.abs(to - from) >= 0.01);
    if (
      !changes.length ||
      displayMode ||
      !motionOK() ||
      document.getElementById('overview')?.classList.contains('hidden')
    )
      return;
    const start = performance.now();
    const step = now => {
      const progress = Math.min(1, (now - start) / 900),
        eased = 1 - (1 - progress) ** 3;
      changes.forEach(({ element, from, to }) => (element.textContent = money(from + (to - from) * eased)));
      if (progress < 1) frame = requestAnimationFrame(step);
    };
    step(start);
  });
})();

// Switching a chart's range or series redraws the charts with their draw-in animation.
document.addEventListener('click', event => {
  if (event.target.closest?.('[data-chart-range],[data-bill-series],[data-spending-series]'))
    playEntrance(document.getElementById('overview'));
});

// Phones: the add button slides away while scrolling down and returns when scrolling up.
(() => {
  const fab = document.querySelector('.header-actions'),
    phone = matchMedia('(max-width: 680px)');
  if (!fab) return;
  let lastY = scrollY;
  addEventListener(
    'scroll',
    () => {
      const y = scrollY,
        delta = y - lastY;
      if (Math.abs(delta) < 8) return;
      fab.classList.toggle('fab-hidden', phone.matches && motionOK() && delta > 0 && y > 80);
      lastY = y;
    },
    { passive: true },
  );
  document.addEventListener('click', event => {
    if (event.target.closest?.('.nav-tab')) fab.classList.remove('fab-hidden');
  });
})();

// Dialog fields: the keyboard's Enter key reads Next or Done and moves on to the next field.
(() => {
  const fieldSelector =
    'dialog input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file]):not([type=button])';
  const fieldsIn = dialog =>
    [...dialog.querySelectorAll('input, textarea')].filter(
      field =>
        field.matches(`${fieldSelector}, dialog textarea`) && field.offsetParent !== null && !field.disabled,
    );
  document.addEventListener('focusin', event => {
    const field = event.target;
    if (!field.matches?.(fieldSelector)) return;
    const fields = fieldsIn(field.closest('dialog'));
    field.enterKeyHint = fields.indexOf(field) < fields.length - 1 ? 'next' : 'done';
  });
  document.addEventListener('keydown', event => {
    const field = event.target;
    if (event.key !== 'Enter' || event.isComposing || !field.matches?.(fieldSelector)) return;
    const fields = fieldsIn(field.closest('dialog')),
      next = fields[fields.indexOf(field) + 1];
    if (next) {
      event.preventDefault();
      next.focus();
    } else if (!field.form) field.blur();
  });
})();

/* Financial planning: private, synced settings; snapshots are immutable
   observations (except explicit same-date replacement), not retroactive calculations. */
function latestPortfolioTotal(){
  return round(data.settings.investmentAccounts.reduce((sum,a)=>{
    const latest=data.investmentBalances.filter(b=>b.accountId===a.id).sort((x,y)=>x.date.localeCompare(y.date)||String(x.updatedAt||x.createdAt).localeCompare(String(y.updatedAt||y.createdAt))).at(-1);
    return sum+num(latest?.total??a.currentTotal);
  },0));
}
function planningTotals(p=data.settings.planning){
  return {investments:latestPortfolioTotal(),assets:round(p.assets.filter(a=>a.kind==='asset').reduce((n,a)=>n+a.balance,0)),liabilities:round(p.assets.filter(a=>a.kind==='liability').reduce((n,a)=>n+a.balance,0))};
}
function netWorthOf(s){return round(s.investments+s.assets-s.liabilities);}
const financialProjection=EstuaryLedger.financialProjection;
function financeIntegrityRows(source=data){
  const entries=new Map(),income=new Map(),duplicates=new Set(),seen=new Map();
  for(const entry of source.entries){
    const bucket=entries.get(entry.month)||{spending:0,groceries:0,water:0,electricity:0,gas:0};
    bucket[entry.type.toLowerCase()]+=Math.round(entry.final*100);entries.set(entry.month,bucket);
    const signature=[entry.month,entry.type,entry.final,entry.category,entry.subcategory,entry.comment,String(entry.createdAt).slice(0,10)].join('|');
    if(seen.has(signature))duplicates.add(entry.month);seen.set(signature,entry.id);
  }
  for(const e of source.extraIncome)income.set(e.month,(income.get(e.month)||0)+Math.round(e.amount*100));
  return source.months.filter(m=>m.id<=currentMonthKey()&&monthHasData(m)).map(m=>{
    const e=entries.get(m.id)||{},spending=Math.round(m.spending*100)-(e.spending||0)+(income.get(m.id)||0),groceries=Math.round(m.groceries*100)-(e.groceries||0);
    const utility=['water','electricity','gas'].filter(k=>e[k]&&Math.round(m[k]*100)!==e[k]).map(k=>k);
    return {month:m,spending:spending/100,groceries:groceries/100,utility,duplicate:duplicates.has(m.id),locked:m.savedLocked!=null,adjustment:source.settings.planning?.adjustments?.[m.id]||''};
  }).filter(r=>r.spending||r.groceries||r.duplicate||r.utility.length).sort((a,b)=>b.month.id.localeCompare(a.month.id));
}

function financialAuditDetails(source=data){
  const issues=[],monthIds=new Set(source.months.map(m=>m.id)),accountIds=new Set(source.settings.investmentAccounts.map(a=>a.id));
  const duplicates=(records,key,label)=>{
    const seen=new Set();let count=0;for(const r of records){const id=key(r);if(seen.has(id))count++;seen.add(id);}if(count)issues.push(label+': '+count);
  };
  duplicates(source.months,r=>r.id,'Duplicate month IDs');
  duplicates(source.entries,r=>r.id,'Duplicate expense IDs');
  duplicates(source.extraIncome,r=>r.id,'Duplicate income IDs');
  duplicates(source.extraIncome,r=>[r.month,r.amount,r.category,r.description,String(r.createdAt).slice(0,10)].join('|'),'Possible duplicate income');
  duplicates(source.investmentBalances,r=>r.accountId+'|'+r.date,'Duplicate investment balance dates');
  duplicates(source.investments,r=>r.id,'Duplicate investment record IDs');
  let missingMonths=source.entries.filter(r=>!monthIds.has(r.month)).length+source.extraIncome.filter(r=>!monthIds.has(r.month)).length;
  if(missingMonths)issues.push('Transactions without a monthly record: '+missingMonths);
  const invalid=source.entries.filter(r=>Math.abs(round(r.original*r.modifier)-r.final)>.01).length;
  if(invalid)issues.push('Expenses whose final amount differs from amount × modifier: '+invalid);
  const missingAccounts=source.investments.filter(r=>!accountIds.has(r.accountId)).length+source.investmentBalances.filter(r=>!accountIds.has(r.accountId)).length;
  if(missingAccounts)issues.push('Investment records without a matching account: '+missingAccounts);
  const unconfirmed=source.months.filter(m=>m.id<currentMonthKey()&&!monthHasData(m)).length;
  if(unconfirmed)issues.push('Past incomplete or blank months excluded from savings trends: '+unconfirmed);
  const locked=source.months.filter(m=>m.costBasis&&m.savedLocked!=null&&Math.abs(calculatedMonthValues(m).saved-m.savedLocked)>.01).length;
  if(locked)issues.push('Locked savings differing from available cost-basis calculation: '+locked);
  return issues;
}
function projectionGraph(points,keyName='value'){
  const values=points.map(p=>p[keyName]),low=Math.min(0,...values),high=Math.max(1,...values),span=high-low||1;
  const dates=points.map(p=>Date.parse(p.date)), timed=dates.every(Number.isFinite)&&dates.at(-1)>dates[0];
  const x=i=>30+(timed?(dates[i]-dates[0])/(dates.at(-1)-dates[0]):i/Math.max(1,points.length-1))*540,y=v=>142-(v-low)/span*120;
  const d=values.map((v,i)=>(i?'L':'M')+x(i).toFixed(1)+' '+y(v).toFixed(1)).join(' ');
  return '<svg class="finance-projection-chart" viewBox="0 0 600 170" role="img" aria-label="Projected balance over time">'+[0,.25,.5,.75,1].map(f=>'<line x1="30" x2="570" y1="'+y(low+span*f)+'" y2="'+y(low+span*f)+'" stroke="currentColor" opacity=".12"/>').join('')+'<path d="'+d+'" fill="none" stroke="var(--finance-accent,#35a89b)" stroke-width="3" vector-effect="non-scaling-stroke"/><text x="30" y="162" fill="currentColor" font-size="11">'+escapeHtml(String(points[0].year??points[0].date))+'</text><text x="570" y="162" text-anchor="end" fill="currentColor" font-size="11">'+escapeHtml(String(points.at(-1).year??points.at(-1).date))+'</text></svg>';
}
function persistPlanning(){
  if(!financialOwner())return;
  save();
  latestLocalSettingsUpdate=Date.now();
  queueRecord('budget','settings',{settings:{planning:data.settings.planning,historicTravel:data.settings.historicTravel},updatedAt:latestLocalSettingsUpdate},true);
  render();
}
function financeField(label,name,value,type='text',attrs=''){
  return '<label>'+escapeHtml(label)+'<input name="'+name+'" type="'+type+'" value="'+escapeHtml(value??'')+'" '+attrs+'></label>';
}
function financeEditDialog(title,fields,apply){
  const dialog=document.getElementById('planningDialog');
  dialog.innerHTML='<form class="dialog-inner"><button type="button" class="dialog-close" aria-label="Close">×</button><h2>'+escapeHtml(title)+'</h2><div class="dialog-grid">'+fields+'</div><div class="toolbar modal-actions"><button type="button" class="button ghost" data-plan-cancel>Cancel</button><button type="submit" class="button primary">Save</button></div></form>';
  dialog.querySelector('.dialog-close').onclick=dialog.querySelector('[data-plan-cancel]').onclick=()=>dialog.close();
  dialog.querySelector('form').onsubmit=e=>{e.preventDefault();if(!financialOwner())return;const prior=structuredClone(data.settings.planning),priorTravel=structuredClone(data.settings.historicTravel),values=Object.fromEntries(new FormData(e.target));if(apply(values)===false)return;const next=structuredClone(data.settings.planning),nextTravel=structuredClone(data.settings.historicTravel);dialog.close();persistPlanning();if(title!=='Review month')offerFinanceUndo(title+' saved',()=>{if(!equalRecord(data.settings.planning,next)||!equalRecord(data.settings.historicTravel,nextTravel)){notifyFinance('Undo refused: planning information changed.');return;}data.settings.planning=prior;data.settings.historicTravel=priorTravel;persistPlanning();});};
  dialog.showModal();
}
function renderFinancialPlanning(){
  const host=document.getElementById('planningContent');
  if(!host||!financialOwner()||document.getElementById('planning').classList.contains('hidden'))return;
  const p=data.settings.planning,totals=planningTotals(p),net=netWorthOf(totals);
  const current=p.projection||{starting:totals.investments,monthly:0,annual:5,inflation:2.5,targetYear:new Date().getFullYear()+20,includePlans:true};
  const result=financialProjection(current,p.planned);
  const snapshots=p.snapshots.map(r=>({...r,value:netWorthOf(r)}));
  const assetRows=p.assets.map(a=>'<div class="finance-list-row"><div><b>'+escapeHtml(a.name)+'</b><small>'+escapeHtml(a.kind==='asset'?'Asset':'Liability')+'</small></div><strong>'+money(a.balance)+'</strong><button class="button ghost" data-plan-action="asset" data-id="'+a.id+'">Edit</button><button class="button ghost" data-plan-action="deleteAsset" data-id="'+a.id+'">×</button></div>').join('');
  const plans=[...p.planned].sort((a,b)=>a.date.localeCompare(b.date));
  host.innerHTML='<div class="finance-planning-grid">'+
  '<article class="panel finance-panel"><div class="finance-panel-head"><div><p class="eyebrow">NET WORTH</p><h2>'+money(net)+'</h2><p class="small">Latest recorded investment balances + other assets − liabilities</p></div><button class="button primary" data-plan-action="snapshot">Save snapshot</button></div><div class="finance-kpis"><div><span>Investments</span><strong>'+money(totals.investments)+'</strong></div><div><span>Other assets</span><strong>'+money(totals.assets)+'</strong></div><div><span>Liabilities</span><strong>'+money(totals.liabilities)+'</strong></div></div>'+
  (snapshots.length>=2?projectionGraph(snapshots):'<p class="small">Save dated snapshots to build your net worth history.</p>')+
  '<div class="finance-list">'+assetRows+'</div><button class="button ghost" data-plan-action="asset">+ Add asset or liability</button>'+
  (snapshots.length?'<details><summary>Snapshot history ('+snapshots.length+')</summary>'+[...snapshots].reverse().map(r=>'<div class="finance-list-row"><span>'+r.date+'</span><strong>'+money(r.value)+'</strong><button class="button ghost" data-plan-action="deleteSnapshot" data-id="'+r.id+'">×</button></div>').join('')+'</details>':'')+'</article>'+
  '<article class="panel finance-panel"><div class="finance-panel-head"><div><p class="eyebrow">LONG-TERM PROJECTION</p><h2 id="projectionEnd">'+money(result.value)+'</h2><p class="small">By end of '+current.targetYear+' · hypothetical, not a guarantee</p></div><button class="button ghost" data-plan-action="projection">Edit assumptions</button></div>'+
  '<div class="finance-kpis"><div><span>Inflation adjusted</span><strong>'+money(result.real)+'</strong></div><div><span>Net principal</span><strong>'+money(result.principal)+'</strong></div><div><span>Growth</span><strong>'+money(result.value-result.principal)+'</strong></div></div>'+
  projectionGraph(result.points)+'<p class="small">Starting '+money(current.starting)+' · Monthly '+money(current.monthly)+' · '+current.annual+'% annual return · '+current.inflation+'% inflation</p><p class="small">Planned purchases '+money(result.withdrawals)+' '+(current.includePlans?'deducted from projected balance':'excluded')+'. No taxes or fees. Allocations are progress indicators, not additional cash flows.</p><button class="button ghost" data-plan-action="projectionActual">Use current portfolio and historical savings</button></article>'+
  '<article class="panel finance-panel"><div class="finance-panel-head"><div><p class="eyebrow">PLANNED MAJOR EXPENSES</p><h2>'+money(plans.filter(r=>!r.completed).reduce((n,r)=>n+r.target,0))+'</h2><p class="small">Upcoming planned costs · '+money(plans.filter(r=>!r.completed).reduce((n,r)=>n+Math.max(0,r.target-r.allocated),0))+' still to allocate</p></div><button class="button primary" data-plan-action="plan">+ Add expense</button></div>'+
  (plans.length?plans.map(r=>'<div class="finance-plan-row"><div class="finance-list-row"><div><b>'+escapeHtml(r.name)+'</b><small>'+r.date+(r.completed?' · Completed':'')+'</small></div><strong>'+money(r.target)+'</strong><button class="button ghost" data-plan-action="plan" data-id="'+r.id+'">Edit</button><button class="button ghost" data-plan-action="deletePlan" data-id="'+r.id+'">×</button></div><progress max="'+Math.max(1,r.target)+'" value="'+Math.min(r.target,r.allocated)+'"></progress><p class="small">'+money(r.allocated)+' allocated · '+money(Math.max(0,r.target-r.allocated))+' remaining</p></div>').join(''):'<p class="small">Add future travel, purchases or other major expenses.</p>')+'</article>'+
  '<article class="panel finance-panel"><div class="finance-panel-head"><div><p class="eyebrow">PRIVATE HISTORICAL DATA</p><h2>Historical travel totals</h2><p class="small">Annual amounts from before detailed category tracking. Stored in your private budget, not source code.</p></div><button class="button ghost" data-plan-action="travel">+ Add year</button></div><button class="button ghost" data-plan-action="importTravel">Import private historical travel file</button>'+Object.entries(data.settings.historicTravel||{}).sort().map(([year,r])=>'<div class="finance-list-row"><span>'+year+' · '+r.months+' months</span><strong>'+money(r.total)+'</strong><button class="button ghost" data-plan-action="travel" data-id="'+year+'">Edit</button></div>').join('')+'</article></div>';
  if(displayMode)applyDisplayMode();
}
function initializeFinancialPlanning(){
  const host=document.getElementById('planningContent');
  if(!host)return;
  host.addEventListener('click',e=>{
    const b=e.target.closest('[data-plan-action]');if(!b||!financialOwner()||displayMode)return;
    const p=data.settings.planning,id=b.dataset.id,action=b.dataset.planAction;
    if(action==='asset'){
      const a=p.assets.find(r=>r.id===id)||{name:'',balance:0,kind:'asset'};
      financeEditDialog(id?'Edit asset or liability':'Add asset or liability',financeField('Name','name',a.name,'text','required maxlength="100"')+'<label>Type<select name="kind"><option value="asset" '+(a.kind==='asset'?'selected':'')+'>Asset</option><option value="liability" '+(a.kind==='liability'?'selected':'')+'>Liability</option></select></label>'+financeField('Balance','balance',a.balance,'number','min="0" step=".01" required'),v=>{const r={id:id||crypto.randomUUID(),name:v.name.trim(),kind:v.kind,balance:num(v.balance),updatedAt:localDateKey()};if(!r.name)return false;p.assets=p.assets.filter(x=>x.id!==r.id).concat(r);});
    }else if(action==='deleteAsset'||action==='deletePlan'||action==='deleteSnapshot'){
      if(!confirm('Remove this record?'))return;
      const field=action==='deleteAsset'?'assets':action==='deletePlan'?'planned':'snapshots';
      const removed=p[field].find(r=>r.id===id);p[field]=p[field].filter(r=>r.id!==id);persistPlanning();
      if(removed)offerFinanceUndo('Planning record removed',()=>{const list=data.settings.planning[field];if(!list.some(r=>r.id===removed.id)){list.push(removed);persistPlanning();}});
    }else if(action==='snapshot'){
      const date=localDateKey(),totals=planningTotals(p);
      financeEditDialog('Save net worth snapshot',financeField('Date','date',date,'date','required')+financeField('Investments','investments',totals.investments,'number','min="0" step=".01" required')+financeField('Other assets','assets',totals.assets,'number','min="0" step=".01" required')+financeField('Liabilities','liabilities',totals.liabilities,'number','min="0" step=".01" required'),v=>{if(!safeDateId(v.date))return false;if(p.snapshots.some(r=>r.id===v.date)&&!confirm('Replace the existing snapshot on this date?'))return false;p.snapshots=p.snapshots.filter(r=>r.id!==v.date).concat({id:v.date,date:v.date,investments:num(v.investments),assets:num(v.assets),liabilities:num(v.liabilities)}).sort((a,b)=>a.date.localeCompare(b.date));});
    }else if(action==='plan'){
      const r=p.planned.find(r=>r.id===id)||{name:'',date:localDateKey(),target:0,allocated:0,category:'other',completed:false};
      financeEditDialog(id?'Edit planned expense':'Plan a major expense',financeField('Name','name',r.name,'text','required maxlength="100"')+financeField('Date','date',r.date,'date','required')+financeField('Target cost','target',r.target,'number','min="0" step=".01" required')+financeField('Allocated so far','allocated',r.allocated,'number','min="0" step=".01" required')+'<label>Category<select name="category"><option value="other">Other</option><option value="travel" '+(r.category==='travel'?'selected':'')+'>Travel</option></select></label><label><input type="checkbox" name="completed" '+(r.completed?'checked':'')+'> Completed</label>',v=>{if(!v.name.trim()||!safeDateId(v.date))return false;const next={id:id||crypto.randomUUID(),name:v.name.trim(),date:v.date,target:num(v.target),allocated:num(v.allocated),category:v.category==='travel'?'travel':'other',completed:v.completed==='on'};p.planned=p.planned.filter(x=>x.id!==next.id).concat(next);});
    }else if(action==='projection'||action==='projectionActual'){
      let c=p.projection||{starting:latestPortfolioTotal(),monthly:0,annual:5,inflation:2.5,targetYear:new Date().getFullYear()+20,includePlans:true};
      if(action==='projectionActual'){const months=data.months.filter(m=>m.id<currentMonthKey()&&monthHasData(m)).slice(-12);c={...c,starting:latestPortfolioTotal(),monthly:months.length?round(months.reduce((n,m)=>n+total(m).saved,0)/months.length):0};}
      financeEditDialog('Projection assumptions',financeField('Starting portfolio','starting',c.starting,'number','min="0" step=".01" required')+financeField('Monthly contribution / withdrawal','monthly',c.monthly,'number','step=".01" required')+financeField('Annual return (%)','annual',c.annual,'number','min="-20" max="30" step=".1" required')+financeField('Inflation (%)','inflation',c.inflation,'number','min="0" max="15" step=".1" required')+financeField('Target year','targetYear',c.targetYear,'number','min="'+new Date().getFullYear()+'" max="'+(new Date().getFullYear()+60)+'" step="1" required')+'<label><input type="checkbox" name="includePlans" '+(c.includePlans?'checked':'')+'> Include planned expenses</label>',v=>{p.projection={starting:num(v.starting),monthly:num(v.monthly),annual:num(v.annual),inflation:num(v.inflation),targetYear:Number(v.targetYear),includePlans:v.includePlans==='on'};});
    }else if(action==='importTravel'){
      const input=document.createElement('input');input.type='file';input.accept='.json,application/json';
      input.onchange=async()=>{try{if(!financialOwner())return;const file=input.files[0];if(!file||file.size>100000)return;const imported=JSON.parse(await file.text());if(imported.format!=='estuary-historical-travel'||!imported.historicTravel)throw Error('Invalid private travel file');const clean=normalizeSettings({historicTravel:imported.historicTravel}).historicTravel;if(!Object.keys(clean).length)throw Error('No valid years');if(!confirm('Import '+Object.keys(clean).length+' historical travel totals into your private budget?'))return;data.settings.historicTravel={...data.settings.historicTravel,...clean};persistPlanning();}catch(error){notifyFinance(error.message);}};input.click();
    }else if(action==='travel'){
      const year=id||String(new Date().getFullYear()),r=data.settings.historicTravel[year]||{total:0,months:12};
      financeEditDialog('Historical travel',financeField('Year','year',year,'number','min="1900" max="2199" required')+financeField('Annual total','total',r.total,'number','min="0" step=".01" required')+financeField('Months covered','months',r.months,'number','min="1" max="12" required'),v=>{data.settings.historicTravel[v.year]={total:num(v.total),months:Number(v.months)};});
    }else if(action==='auditMonth'){
      const month=id||currentMonthKey(),m=data.months.find(r=>r.id===month);
      financeEditDialog('Review month',financeField('Month','month',month,'month','required')+'<label>Transaction history<select name="complete"><option value="unknown">Unknown / imported totals</option><option value="yes" '+(m?.ledgerComplete===true?'selected':'')+'>Complete</option><option value="no" '+(m?.ledgerComplete===false?'selected':'')+'>Incomplete / exclude from trends</option></select></label>'+financeField('Adjustment explanation','adjustment',p.adjustments[month]||'','text','maxlength="500"')+'<label><input type="checkbox" name="recalculate"> Recalculate locked savings using available historical cost basis</label>',v=>{const target=data.months.find(r=>r.id===v.month);if(!target){notifyFinance('Month not found');return false;}if(v.recalculate==='on'&&!confirm('Recalculate this historical savings figure? If historical costs are missing, current settings will be used.'))return false;if(v.complete==='unknown')delete target.ledgerComplete;else target.ledgerComplete=v.complete==='yes';p.adjustments[v.month]=v.adjustment;if(v.recalculate==='on'){target.costBasis=target.costBasis||monthCostBasis();target.savedLocked=calculatedMonthValues(target).saved;target.savedLockedAt=new Date().toISOString();}save();const patch=['ledgerComplete','costBasis','savedLocked','savedLockedAt'];if(v.complete==='unknown')target.ledgerComplete=null;syncMonth(target,patch);});
    }
  });
  document.getElementById('retryFinancialSync')?.addEventListener('click',drainFinancialQueue);
  afterRender(()=>{financialStatus();renderFinancialPlanning();});
}
initializeFinancialPlanning();

let financeUndoTimer=0,financeUndoAction=null;
function offerRecordUndo(label,collection,before,after){
 const original=before?structuredClone(before):null,expected=after?structuredClone(after):null,id=(expected||original).id,domain=collection==='expenses'?'entries':collection;
 offerFinanceUndo(label,()=>{
   const list=data[domain],current=list.find(x=>x.id===id)||null;
   if(!equalRecord(current,expected)){notifyFinance('Undo refused: this record has changed since the edit.');return;}
   const ledger=['expenses','extraIncome'].includes(collection);
   if(ledger){
     const deltas=ledgerDeltas(expected,original,collection);
     if([...deltas.keys()].some(month=>!data.months.some(m=>m.id===month))){notifyFinance('Undo refused: a related month is missing.');return;}
     for(const [monthId,fields] of deltas){const m=data.months.find(x=>x.id===monthId),locked=EstuaryLedger.lockedSavingsChange(m,fields);for(const [k,cents] of Object.entries(fields))m[k]=EstuaryFinance.sum([m[k],cents/100]);if(locked!==null)m.savedLocked=locked;}
   }
   data[domain]=list.filter(x=>x.id!==id);if(original)data[domain].push(original);
   if(ledger)queueLedger(collection,original,id);else queueRecord(collection,id,original);
   save();render();notifyFinance('Change undone.'+(collection==='expenses'&&!original?' Any separate month note is retained.':''));
 });
}

function offerFinanceUndo(label,action){
  const toast=document.getElementById('financeUndo');if(!toast)return;
  clearTimeout(financeUndoTimer);financeUndoAction=action;
  toast.querySelector('span').textContent=label;toast.classList.remove('hidden');
  financeUndoTimer=setTimeout(()=>{toast.classList.add('hidden');financeUndoAction=null;},12000);
}
document.getElementById('financeUndoButton')?.addEventListener('click',()=>{
  const action=financeUndoAction;financeUndoAction=null;clearTimeout(financeUndoTimer);
  document.getElementById('financeUndo').classList.add('hidden');if(financialOwner()&&action)action();
});
const overviewVisibilityKey='estuary-overview-visibility';
let overviewVisibility={};
try{overviewVisibility=JSON.parse(localStorage.getItem(overviewVisibilityKey)||'{}')||{};}catch(e){}
function customizeOverview(){
  const controls=document.getElementById('overviewCustomize');if(!controls)return;
  const options=[['metrics','Summary metrics'],['utility','Utility alerts'],['insights','Insights'],['bills','Bills chart'],['food','Food chart'],['spending','Spending chart'],['savings','Savings chart'],['categories','Category chart']];
  controls.innerHTML='<summary>Customize Overview</summary><div class="overview-visibility-grid">'+options.map(([id,label])=>'<label><input type="checkbox" data-overview-option="'+id+'" '+(overviewVisibility[id]!==false?'checked':'')+'> '+label+'</label>').join('')+'</div>';
  controls.addEventListener('change',e=>{const key=e.target.dataset.overviewOption;if(!key)return;overviewVisibility[key]=e.target.checked;localStorage.setItem(overviewVisibilityKey,JSON.stringify(overviewVisibility));applyOverviewVisibility();});
}
function applyOverviewVisibility(){
  const ov=document.getElementById('overview');if(!ov)return;
  const groups=[['metrics','#metrics'],['utility','#utilityAlert'],['insights','.overview-insights,.overview-insight-host']];
  groups.forEach(([key,selector])=>ov.querySelectorAll(selector).forEach(el=>el.classList.toggle('overview-user-hidden',overviewVisibility[key]===false)));
  ov.querySelectorAll('#chartArea .chart-card').forEach(el=>{const heading=el.querySelector('h3')?.textContent.trim().toLowerCase()||'';const key=heading.includes('category')?'categories':heading.includes('bill')?'bills':heading.includes('food')?'food':heading.includes('spending')?'spending':heading.includes('saving')?'savings':'';if(key)el.classList.toggle('overview-user-hidden',overviewVisibility[key]===false);});
}
function renderFinanceLoading(){
  const el=document.getElementById('financeSkeleton');if(!el)return;
  const show=financialOwner()&&!firebaseMonthsConfirmed&&!data.months.some(monthHasData);
  el.classList.toggle('hidden',!show);
  document.getElementById('overview').classList.toggle('finance-is-loading',show);
}
customizeOverview();
afterRender(()=>{applyOverviewVisibility();renderFinanceLoading();});
document.addEventListener('click',e=>{if(e.target.closest('.nav-tab,.chart-tabs,[data-bill-series],[data-spending-series]'))requestAnimationFrame(applyOverviewVisibility);});

function mergeRestoreSettings(incoming,docs){
  const remote=docs.settings?.settings||{},p=remote.planning||{},ip=incoming.planning||{},byId=(a,b)=>[...new Map([...(a||[]),...(b||[])].map(r=>[r.id,r])).values()];
  const combined={...incoming,...remote,historicTravel:{...incoming.historicTravel,...remote.historicTravel},planning:{...ip,...p,assets:byId(ip.assets,p.assets),snapshots:byId(ip.snapshots,p.snapshots),planned:byId(ip.planned,p.planned),adjustments:{...ip.adjustments,...p.adjustments},analysis:{...ip.analysis,...p.analysis,scenarios:byId(ip.analysis?.scenarios,p.analysis?.scenarios)}}};
  if(Array.isArray(docs.investmentSettings?.investmentAccounts))combined.investmentAccounts=byId(incoming.investmentAccounts,docs.investmentSettings.investmentAccounts);
  if(Array.isArray(docs.financeNotes?.notes))financeNotesKeys.forEach((k,i)=>combined[k]=docs.financeNotes.notes[i]??'');
  return normalizeSettings(combined);
}

/* Contextual messages and secure-input dialogs reuse existing UI primitives. */
function notifyFinance(message){
 const open=[...document.querySelectorAll('dialog[open]')].at(-1);
 if(open){let p=open.querySelector('[data-finance-message]');if(!p){p=document.createElement('p');p.dataset.financeMessage='';p.setAttribute('role','alert');p.className='small';(open.querySelector('.dialog-inner')||open).append(p);}p.textContent=String(message);return;}
 const n=document.getElementById('notice');if(n){n.textContent=String(message);n.setAttribute('role','status');n.classList.remove('hidden');}
}
function financePrompt(title,message,options={}){
 return new Promise(resolve=>{
  const dialog=document.createElement('dialog'),form=document.createElement('form');form.className='dialog-inner';if(options.recovery&&financialOwner())dialog.classList.add('authorized-recovery-dialog');
  const heading=document.createElement('h2');heading.textContent=title;const p=document.createElement('p');p.className='small';p.textContent=message;
  const control=options.options?document.createElement('select'):document.createElement('input');
  if(options.options){for(const [value,label] of options.options)control.add(new Option(label,value));}else{control.type=options.type||'text';control.autocomplete=options.type==='password'?'off':'off';if(options.min)control.min=options.min;if(options.step)control.step=options.step;}
  control.required=true;control.setAttribute('aria-label',title);const toolbar=document.createElement('div');toolbar.className='toolbar modal-actions';
  const cancel=document.createElement('button');cancel.type='button';cancel.className='button ghost';cancel.textContent='Cancel';cancel.onclick=()=>dialog.close();
  const ok=document.createElement('button');ok.type='submit';ok.className='button primary';ok.textContent='Continue';toolbar.append(cancel,ok);form.append(heading,p,control,toolbar);dialog.append(form);document.body.append(dialog);
  let result=null;form.onsubmit=e=>{e.preventDefault();result=control.value;control.value='';dialog.close();};dialog.addEventListener('close',()=>{dialog.remove();resolve(result);},{once:true});dialog.showModal();control.focus();
 });
}
const financeConfirm=async(title,message)=>(await financePrompt(title,message,{options:[['yes','Continue']]}))==='yes';


/* Chart drilldown is read-only, based on the underlying month rather than a smoothed series. */
(()=>{
function inspectPoint(target){
 if(!financialOwner()||displayMode)return;
 const card=target.closest('.chart-card'),label=target.dataset.chartLabel||target.querySelector('title')?.textContent?.split('\n')[0];
 const month=data.months.find(m=>m.label===label);if(!month)return;
 const title=card?.querySelector('h3')?.textContent||'Monthly data',text=target.querySelector('title')?.textContent||'';
 const type=text.includes('Groceries:')||/food/i.test(title)?'Groceries':text.includes('Dining:')?'Dining':text.includes('Travel:')?'Travel':/bill/i.test(title)?billMetric[0].toUpperCase()+billMetric.slice(1):/spending/i.test(title)?'Spending':'all';
 const entries=data.entries.filter(e=>e.month===month.id&&(type==='all'||e.type===type||(type==='Dining'&&e.category==='Dining')||(type==='Travel'&&e.subcategory==='Travel')));
 const incomes=(type==='all'||type==='Spending')?data.extraIncome.filter(e=>e.month===month.id):[];
 const d=document.createElement('dialog');d.innerHTML='<div class="dialog-inner"><button type="button" class="dialog-close" aria-label="Close">×</button><h2>'+escapeHtml(month.label+' · '+title)+'</h2><p class="small">Underlying recorded transactions for this month. Rolling averages and imported monthly totals may differ from the entries below.</p><div class="history-list">'+entries.map(e=>'<div class="finance-list-row"><span>'+escapeHtml(expenseLabel(e)+(e.comment?' · '+e.comment:''))+'</span><strong>'+money(e.final)+'</strong></div>').join('')+incomes.map(e=>'<div class="finance-list-row"><span>'+escapeHtml(e.description||e.category||'Extra income')+'</span><strong>−'+money(e.amount)+'</strong></div>').join('')+(!entries.length&&!incomes.length?'<p>No itemized transactions for this selection.</p>':'')+'</div><div class="toolbar"><button type="button" class="button ghost" data-chart-notes>Monthly breakdown</button><button type="button" class="button primary" data-close>Close</button></div></div>';
 document.body.append(d);d.querySelector('.dialog-close').onclick=d.querySelector('[data-close]').onclick=()=>d.close();d.querySelector('[data-chart-notes]').onclick=()=>{d.close();openNotes(month.id);};d.addEventListener('close',()=>d.remove(),{once:true});d.showModal();
}
const selector='#chartArea .chart-point,#chartArea .category-bar';
document.addEventListener('click',e=>{const p=e.target.closest(selector);if(p)inspectPoint(p);});
document.addEventListener('keydown',e=>{const p=e.target.closest?.(selector);if(p&&(e.key==='Enter'||e.key===' ')){e.preventDefault();inspectPoint(p);}});
const decorate=()=>document.querySelectorAll(selector).forEach(p=>{p.setAttribute('tabindex','0');p.setAttribute('role','button');p.setAttribute('aria-label','Inspect monthly transactions');});
afterRender(decorate);new MutationObserver(decorate).observe(document.getElementById('chartArea'),{childList:true,subtree:true});decorate();
})();

// Avoid reconstructing an unchanged chart tree on sync or unrelated rendering.
{
 const draw=renderCharts;let signature='';
 renderCharts=(...args)=>{
   const key=JSON.stringify([chartRange,billMetric,showRollingAverage,displayMode,chartMonths().map(m=>[m.id,m.water,m.electricity,m.gas,m.groceries,m.spending,total(m).saved]),data.entries.map(e=>[e.id,e.month,e.type,e.category,e.subcategory,e.final]),data.settings.historicTravel]);
   if(renderingFinance&&signature===key&&document.querySelector('#chartArea .chart-card'))return;
   draw(...args);signature=key;
 };
}
