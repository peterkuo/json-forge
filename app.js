'use strict';

const el = id => document.getElementById(id);
const PREFS_KEY = 'json-forge.prefs';
const DRAFT_KEY = 'json-forge.draft';
const LANG_KEY = 'json-forge.language';
const TREE_NODE_CAP = 1500;
const CHILD_BATCH = 100;

const E = JsonForgeEngine;
const language = el('language');
const dialog = document.querySelector('dialog');
const toast = el('toast');
const jsonInput = el('jsonInput');
const lineNumbers = el('lineNumbers');
const workspace = el('workspace');

let toastTimer = 0;
let choice = matchLanguage(new URLSearchParams(location.search).get('lang'));
try { choice ||= matchLanguage(localStorage.getItem(LANG_KEY)); } catch {}

let hasUnsavedEdits = false;
let parseTimer = 0;
let lastResult = null;
let lastQueryResult = null;
let lastTs = '';
let lastYaml = '';
let lastCsv = '';
let undoStack = [];
let expandedPaths = new Set(['$', '$.roaster', '$.orders', '$.orders[0]']);
let treeExpandLimit = new Map();
let activeTab = 'tree';

const defaultPrefs = {
  indent: '2',
  tab: 'tree',
  tsRoot: 'Root',
  tsExport: true,
  tsOptional: false,
  tsReadonly: false,
  csvFlatten: true,
  csvBom: false,
  csvDelim: ',',
  rememberDraft: false
};

function loadPrefs() {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return { ...defaultPrefs };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return { ...defaultPrefs };
    return {
      indent: ['2', '4', 'tab'].includes(parsed.indent) ? parsed.indent : '2',
      tab: ['tree', 'path', 'ts', 'yaml', 'csv'].includes(parsed.tab) ? parsed.tab : 'tree',
      tsRoot: typeof parsed.tsRoot === 'string' ? parsed.tsRoot.slice(0, 48) : 'Root',
      tsExport: parsed.tsExport !== false,
      tsOptional: Boolean(parsed.tsOptional),
      tsReadonly: Boolean(parsed.tsReadonly),
      csvFlatten: parsed.csvFlatten !== false,
      csvBom: Boolean(parsed.csvBom),
      csvDelim: [',', ';', 'tab'].includes(parsed.csvDelim) ? parsed.csvDelim : ',',
      rememberDraft: Boolean(parsed.rememberDraft)
    };
  } catch {
    return { ...defaultPrefs };
  }
}

const prefs = loadPrefs();
function savePrefs() {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch {}
}

function activeLang() {
  return choice || detectLanguage(navigator.languages, navigator.language);
}

function tr(key, vars) {
  const dict = messages[activeLang()] || messages.en;
  let s = dict[key] ?? messages.en[key] ?? key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) s = s.replaceAll('{' + k + '}', String(v));
  }
  return s;
}

function showToast(message, durationMs = 1900) {
  if (!toast) return;
  clearTimeout(toastTimer);
  toast.textContent = String(message ?? '');
  if (typeof toast.showPopover === 'function') {
    try { if (toast.matches(':popover-open')) toast.hidePopover(); } catch {}
    try { toast.showPopover(); } catch {}
  }
  toast.classList.add('show');
  toastTimer = setTimeout(() => {
    toast.classList.remove('show');
    if (typeof toast.hidePopover === 'function') {
      try { if (toast.matches(':popover-open')) toast.hidePopover(); } catch {}
    }
  }, durationMs);
}

async function copyText(text, customMsg) {
  if (!text) return false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      showToast(customMsg || tr('toastCopied'));
      return true;
    }
  } catch {}
  // Fallback for file:// or restricted clipboards
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    if (ok) {
      showToast(customMsg || tr('toastCopied'));
      return true;
    }
  } catch {}
  showToast(tr('toastCopyFail'), 2400);
  return false;
}

function downloadBlob(content, filename, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.setAttribute('href', url);
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast(tr('toastDownloaded', { name: filename }));
}

function pushUndo(prevText) {
  if (undoStack[undoStack.length - 1] === prevText) return;
  if (prevText.length > 2_000_000) return; // guard memory on huge files
  undoStack.push(prevText);
  if (undoStack.length > 20) undoStack.shift();
  el('undoBtn').disabled = false;
}

function setInputValue(nextText, recordUndo = false) {
  if (recordUndo) pushUndo(jsonInput.value);
  jsonInput.value = nextText;
  syncHasUnsaved();
  saveDraftIfEnabled();
  updateGutter();
  parseAndRender();
}

function syncHasUnsaved() {
  hasUnsavedEdits = jsonInput.value !== E.DEFAULT_SAMPLE && jsonInput.value.trim().length > 0;
}

function saveDraftIfEnabled() {
  try {
    if (prefs.rememberDraft) {
      if (jsonInput.value.length <= 1_500_000) localStorage.setItem(DRAFT_KEY, jsonInput.value);
    } else {
      localStorage.removeItem(DRAFT_KEY);
    }
  } catch {}
}

// Header version shows Beta label while version.js keeps pure v001.
el('version').textContent = RELEASE + ' · Beta';
language.add(new Option('', 'auto'));
for (const [code, text] of Object.entries(messages)) language.add(new Option(text.name, code));

function translate() {
  const code = activeLang();
  const t = messages[code];
  document.documentElement.lang = code;
  document.documentElement.dir = code === 'ar' ? 'rtl' : 'ltr';
  document.title = t.appTitle;
  const metaDesc = document.querySelector('meta[name="description"]');
  if (metaDesc) metaDesc.setAttribute('content', t.appDesc);
  language.options[0].textContent = t.auto;
  language.value = choice || 'auto';

  for (const id of ['language', 'help', 'close']) el(id).setAttribute('aria-label', t[id]);
  el('indentSelect').setAttribute('aria-label', t.indentLabel);
  el('csvDelim').setAttribute('aria-label', t.csvDelimLabel);
  el('jsonInput').setAttribute('placeholder', t.inputPlaceholder);
  el('jsonInput').setAttribute('aria-label', t.inputLabel);
  el('treeFilter').setAttribute('placeholder', t.treeFilterPlaceholder);
  el('treeFilter').setAttribute('aria-label', t.treeFilterPlaceholder);
  el('pathInput').setAttribute('placeholder', t.pathPlaceholder);
  el('pathInput').setAttribute('aria-label', t.pathLabel);

  for (const node of document.querySelectorAll('[data-text]')) {
    node.textContent = tr(node.dataset.text);
  }
  const fb = el('feedback');
  if (fb) {
    const params = new URLSearchParams({ app: 'json-forge', v: RELEASE, lang: code });
    fb.setAttribute('href', 'https://peterkuo.github.io/webApps/feedback/?' + params.toString());
  }
  if (lastResult) renderStatusAndViews(lastResult);
}

language.onchange = () => {
  choice = matchLanguage(language.value);
  try {
    if (choice) localStorage.setItem(LANG_KEY, choice);
    else localStorage.removeItem(LANG_KEY);
  } catch {}
  if (location.protocol !== 'file:') {
    const url = new URL(location.href);
    url.searchParams.delete('lang');
    history.replaceState(null, '', url);
  }
  translate();
};
window.addEventListener('languagechange', () => { if (!choice) translate(); });
el('help').onclick = () => dialog.showModal();

// ---------- Gutter sync ----------
let lastLineCount = 0;
function updateGutter() {
  const text = jsonInput.value;
  let count = 1;
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 10) count++;
  if (count !== lastLineCount) {
    lastLineCount = count;
    const capped = Math.min(count, 20000);
    const nums = new Array(capped);
    for (let i = 0; i < capped; i++) nums[i] = i + 1;
    lineNumbers.textContent = nums.join('\n') + (count > capped ? '\n…' : '');
  }
  lineNumbers.scrollTop = jsonInput.scrollTop;
}
jsonInput.addEventListener('scroll', () => { lineNumbers.scrollTop = jsonInput.scrollTop; });

// ---------- Mobile pane switching ----------
function setMobilePane(pane) {
  workspace.dataset.mobilePane = pane;
  const isIn = pane === 'input';
  el('paneBtnInput').classList.toggle('active', isIn);
  el('paneBtnInput').setAttribute('aria-selected', String(isIn));
  el('paneBtnOutput').classList.toggle('active', !isIn);
  el('paneBtnOutput').setAttribute('aria-selected', String(!isIn));
}
el('paneBtnInput').onclick = () => setMobilePane('input');
el('paneBtnOutput').onclick = () => setMobilePane('output');

// ---------- Output tabs ----------
const tabMap = {
  tree: ['tabTree', 'panelTree'],
  path: ['tabPath', 'panelPath'],
  ts: ['tabTs', 'panelTs'],
  yaml: ['tabYaml', 'panelYaml'],
  csv: ['tabCsv', 'panelCsv']
};

function selectTab(name, persist = true) {
  if (!tabMap[name]) name = 'tree';
  activeTab = name;
  for (const [key, [btnId, panelId]] of Object.entries(tabMap)) {
    const active = key === name;
    el(btnId).classList.toggle('active', active);
    el(btnId).setAttribute('aria-selected', String(active));
    el(panelId).hidden = !active;
    el(panelId).classList.toggle('active', active);
  }
  if (persist) {
    prefs.tab = name;
    savePrefs();
  }
  if (lastResult?.ok) renderActiveTab(lastResult.value);
}
for (const key of Object.keys(tabMap)) {
  el(tabMap[key][0]).onclick = () => selectTab(key, true);
}

// ---------- Interactive Tree Renderer (safe DOM, lazy cap) ----------
function nodeMatchesFilter(key, val, needle) {
  if (!needle) return true;
  if (key !== null && String(key).toLowerCase().includes(needle)) return true;
  if (val === null || typeof val !== 'object') return String(val).toLowerCase().includes(needle);
  const stack = [val];
  let visited = 0;
  while (stack.length && visited < 4000) {
    const cur = stack.pop();
    visited++;
    if (cur === null || typeof cur !== 'object') {
      if (String(cur).toLowerCase().includes(needle)) return true;
    } else if (Array.isArray(cur)) {
      for (let i = 0; i < cur.length; i++) stack.push(cur[i]);
    } else {
      for (const k of Object.keys(cur)) {
        if (k.toLowerCase().includes(needle)) return true;
        stack.push(cur[k]);
      }
    }
  }
  return false;
}

function renderTree(rootValue) {
  const container = el('treeContainer');
  container.replaceChildren();
  const needle = el('treeFilter').value.trim().toLowerCase();
  let renderedCount = 0;

  function makeRow(keyLabel, value, path, depth) {
    if (renderedCount >= TREE_NODE_CAP) return null;
    renderedCount++;
    const li = document.createElement('li');
    li.className = 'tree-node';
    const row = document.createElement('div');
    row.className = 'tree-row';
    const isContainer = value !== null && typeof value === 'object';
    const isArr = Array.isArray(value);
    const keys = isContainer ? (isArr ? value : Object.keys(value)) : null;
    const size = keys ? keys.length : 0;
    const open = isContainer && size > 0 && (needle ? true : expandedPaths.has(path));

    if (isContainer && size > 0) {
      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = 'tree-toggle';
      toggle.textContent = open ? '▾' : '▸';
      toggle.setAttribute('aria-expanded', String(open));
      toggle.setAttribute('aria-label', (open ? tr('collapseAll') : tr('expandAll')) + ' ' + path);
      toggle.onclick = () => {
        if (expandedPaths.has(path)) expandedPaths.delete(path);
        else expandedPaths.add(path);
        renderTree(rootValue);
      };
      row.append(toggle);
    } else {
      const sp = document.createElement('span');
      sp.className = 'tree-spacer';
      row.append(sp);
    }

    const keyBtn = document.createElement('button');
    keyBtn.type = 'button';
    keyBtn.className = 'tree-key';
    keyBtn.textContent = keyLabel;
    keyBtn.title = path;
    keyBtn.onclick = () => copyText(path, tr('toastCopiedPath', { path }));
    row.append(keyBtn);

    const colon = document.createElement('span');
    colon.className = 'tree-colon';
    colon.textContent = ':';
    row.append(colon);

    if (isContainer) {
      const badge = document.createElement('span');
      badge.className = 'tree-badge';
      badge.textContent = isArr ? `[${size}]` : `{${size}}`;
      row.append(badge);
    } else {
      const valSpan = document.createElement('span');
      const kind = value === null ? 'null' : typeof value;
      valSpan.className = 'tree-val ' + kind;
      if (kind === 'string') valSpan.textContent = JSON.stringify(value);
      else valSpan.textContent = String(value);
      row.append(valSpan);
    }

    li.append(row);

    if (open && depth < 40) {
      const ul = document.createElement('ul');
      ul.className = 'tree-children';
      const maxShow = treeExpandLimit.get(path) || CHILD_BATCH;
      const entries = [];
      if (isArr) {
        for (let i = 0; i < value.length; i++) {
          if (!needle || nodeMatchesFilter(i, value[i], needle)) {
            entries.push([String(i), value[i], path + '[' + i + ']']);
          }
        }
      } else {
        for (const k of Object.keys(value)) {
          if (!needle || nodeMatchesFilter(k, value[k], needle)) {
            entries.push([k, value[k], E.formatPathSegment(path, k)]);
          }
        }
      }
      const shown = entries.slice(0, maxShow);
      for (const [label, childVal, childPath] of shown) {
        const nodeEl = makeRow(label, childVal, childPath, depth + 1);
        if (nodeEl) ul.append(nodeEl);
      }
      if (entries.length > shown.length) {
        const moreBtn = document.createElement('button');
        moreBtn.type = 'button';
        moreBtn.className = 'tree-more';
        moreBtn.textContent = tr('treeShowMore', { count: entries.length - shown.length });
        moreBtn.onclick = () => {
          treeExpandLimit.set(path, maxShow + CHILD_BATCH);
          renderTree(rootValue);
        };
        ul.append(moreBtn);
      }
      li.append(ul);
    }
    return li;
  }

  if (needle && !nodeMatchesFilter(null, rootValue, needle)) {
    const empty = document.createElement('div');
    empty.className = 'tree-empty';
    empty.textContent = tr('treeEmpty');
    container.append(empty);
    return;
  }

  const rootUl = document.createElement('ul');
  rootUl.className = 'tree-node';
  const rootEl = makeRow('$', rootValue, '$', 0);
  if (rootEl) rootUl.append(rootEl);
  container.append(rootUl);
}

function collectExpandable(value, path, out, depth = 0) {
  if (depth > 8 || out.size > 400 || value === null || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    if (!value.length) return;
    out.add(path);
    for (let i = 0; i < Math.min(value.length, 60); i++) {
      collectExpandable(value[i], path + '[' + i + ']', out, depth + 1);
    }
  } else {
    const keys = Object.keys(value);
    if (!keys.length) return;
    out.add(path);
    for (const k of keys.slice(0, 60)) {
      collectExpandable(value[k], E.formatPathSegment(path, k), out, depth + 1);
    }
  }
}

el('treeFilter').addEventListener('input', () => {
  if (lastResult?.ok) renderTree(lastResult.value);
});
el('expandAllBtn').onclick = () => {
  if (!lastResult?.ok) return;
  expandedPaths = new Set();
  collectExpandable(lastResult.value, '$', expandedPaths);
  renderTree(lastResult.value);
};
el('collapseAllBtn').onclick = () => {
  expandedPaths = new Set(['$']);
  if (lastResult?.ok) renderTree(lastResult.value);
};

// ---------- JSONPath ----------
function initChips() {
  const row = el('pathChips');
  row.replaceChildren();
  for (const expr of E.SAMPLE_CHIPS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'path-chip';
    b.textContent = expr;
    b.onclick = () => {
      el('pathInput').value = expr;
      if (lastResult?.ok) renderPathQuery(lastResult.value);
    };
    row.append(b);
  }
}

function renderPathQuery(rootValue) {
  const expr = el('pathInput').value;
  const meta = el('pathMeta');
  const out = el('pathOutput');
  const list = el('pathList');
  list.replaceChildren();
  const res = E.queryJsonPath(rootValue, expr);
  lastQueryResult = res;
  if (!res.ok) {
    meta.classList.add('err');
    meta.textContent = res.error;
    out.textContent = '';
    return;
  }
  meta.classList.remove('err');
  if (res.count === 0) meta.textContent = tr('pathNoMatch');
  else if (res.count === 1) meta.textContent = tr('pathMatchOne');
  else meta.textContent = tr('pathMatches', { count: res.count });
  if (res.truncated) meta.textContent += ' · ' + tr('pathTruncated', { count: res.count });
  out.textContent = res.count === 0 ? '[]' : JSON.stringify(res.values, null, 2);

  for (const p of res.paths.slice(0, 120)) {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = p;
    b.onclick = () => copyText(p, tr('toastCopiedPath', { path: p }));
    li.append(b);
    list.append(li);
  }
}
el('pathInput').addEventListener('input', () => {
  if (lastResult?.ok) renderPathQuery(lastResult.value);
});
el('copyPathResBtn').onclick = () => {
  copyText(el('pathOutput').textContent);
};
el('savePathResBtn').onclick = () => {
  const txt = el('pathOutput').textContent;
  if (!txt) { showToast(tr('toastNoJson')); return; }
  downloadBlob(txt, 'jsonpath-result.json', 'application/json;charset=utf-8');
};

// ---------- TypeScript / YAML / CSV ----------
function renderTs(rootValue) {
  lastTs = E.jsonToTypeScript(rootValue, {
    rootName: el('tsRootName').value || 'Root',
    exportTypes: el('tsExport').checked,
    optional: el('tsOptional').checked,
    readonly: el('tsReadonly').checked
  });
  el('tsOutput').textContent = lastTs;
}
function renderYaml(rootValue) {
  lastYaml = E.jsonToYaml(rootValue, prefs.indent === '4' ? 4 : 2);
  el('yamlOutput').textContent = lastYaml;
}
function renderCsv(rootValue) {
  const delim = el('csvDelim').value === 'tab' ? '\t' : el('csvDelim').value;
  const res = E.jsonToCsv(rootValue, {
    flatten: el('csvFlatten').checked,
    delimiter: delim
  });
  lastCsv = (el('csvBom').checked ? '\uFEFF' : '') + res.csv;
  el('csvMeta').textContent = tr('csvMeta', {
    path: res.sourcePath,
    rows: res.rowCount,
    cols: res.colCount
  });
  el('csvOutput').textContent = res.csv;
}

el('tsRootName').addEventListener('input', () => {
  prefs.tsRoot = el('tsRootName').value.slice(0, 48);
  savePrefs();
  if (lastResult?.ok) renderTs(lastResult.value);
});
for (const [id, key] of [['tsExport', 'tsExport'], ['tsOptional', 'tsOptional'], ['tsReadonly', 'tsReadonly']]) {
  el(id).addEventListener('change', () => {
    prefs[key] = el(id).checked;
    savePrefs();
    if (lastResult?.ok) renderTs(lastResult.value);
  });
}
el('csvFlatten').addEventListener('change', () => {
  prefs.csvFlatten = el('csvFlatten').checked;
  savePrefs();
  if (lastResult?.ok) renderCsv(lastResult.value);
});
el('csvBom').addEventListener('change', () => {
  prefs.csvBom = el('csvBom').checked;
  savePrefs();
  if (lastResult?.ok) renderCsv(lastResult.value);
});
el('csvDelim').addEventListener('change', () => {
  prefs.csvDelim = el('csvDelim').value;
  savePrefs();
  if (lastResult?.ok) renderCsv(lastResult.value);
});

el('copyTsBtn').onclick = () => copyText(lastTs);
el('saveTsBtn').onclick = () => lastTs ? downloadBlob(lastTs, 'types.ts', 'text/plain;charset=utf-8') : showToast(tr('toastNoJson'));
el('copyYamlBtn').onclick = () => copyText(lastYaml);
el('saveYamlBtn').onclick = () => lastYaml ? downloadBlob(lastYaml, 'data.yaml', 'text/yaml;charset=utf-8') : showToast(tr('toastNoJson'));
el('copyCsvBtn').onclick = () => copyText(el('csvOutput').textContent);
el('saveCsvBtn').onclick = () => lastCsv ? downloadBlob(lastCsv, 'data.csv', 'text/csv;charset=utf-8') : showToast(tr('toastNoJson'));

function renderActiveTab(value) {
  if (activeTab === 'tree') renderTree(value);
  else if (activeTab === 'path') renderPathQuery(value);
  else if (activeTab === 'ts') renderTs(value);
  else if (activeTab === 'yaml') renderYaml(value);
  else if (activeTab === 'csv') renderCsv(value);
}

// ---------- Core Parse & Status ----------
function renderStatusAndViews(res) {
  const lintBar = el('lintBar');
  const lintIcon = el('lintIcon');
  const lintSummary = el('lintSummary');
  const lintSnippet = el('lintSnippet');
  const jumpBtn = el('jumpErrorBtn');
  const fixBtn = el('quickFixBtn');
  const invalidNotice = el('invalidNotice');
  const dot = el('mobileInputDot');
  const statsEl = el('inputStats');

  if (res.empty) {
    lintBar.className = 'lint-bar empty';
    lintIcon.textContent = '○';
    lintSummary.textContent = tr('emptyStatus');
    lintSnippet.hidden = true;
    jumpBtn.hidden = true;
    fixBtn.hidden = true;
    invalidNotice.hidden = false;
    dot.className = 'status-dot';
    statsEl.textContent = '';
    for (const key of Object.keys(tabMap)) el(tabMap[key][1]).hidden = true;
    return;
  }

  if (res.ok) {
    const s = res.stats;
    lintBar.className = 'lint-bar valid';
    lintIcon.textContent = '✓';
    const rootLabel = s.rootType === 'object'
      ? `${tr('statsRootObject')} (${tr('statsKeys', { count: s.rootCount })})`
      : s.rootType === 'array'
        ? `${tr('statsRootArray')} (${tr('statsItems', { count: s.rootCount })})`
        : tr('statsRootPrimitive');
    lintSummary.textContent = `${tr('validStatus')} · ${rootLabel} · ${tr('statsDepth', { count: s.depth })} · ${tr('statsNodes', { count: s.nodes })}`;
    lintSnippet.hidden = true;
    jumpBtn.hidden = true;
    fixBtn.hidden = true;
    invalidNotice.hidden = true;
    dot.className = 'status-dot ok';
    statsEl.textContent = `${E.formatBytes(s.bytes)} · ${tr('statsLines', { count: s.lines })}`;
    el(tabMap[activeTab][1]).hidden = false;
    renderActiveTab(res.value);
    return;
  }

  const err = res.error;
  lintBar.className = 'lint-bar error';
  lintIcon.textContent = '!';
  lintSummary.textContent = `${tr('errorAt', { line: err.line, col: err.col })} — ${err.message}`;
  lintSnippet.textContent = err.snippet;
  lintSnippet.hidden = false;
  jumpBtn.hidden = false;
  fixBtn.hidden = false;
  invalidNotice.hidden = false;
  dot.className = 'status-dot err';
  statsEl.textContent = `${E.formatBytes(res.bytes)} · ${tr('statsLines', { count: res.lines })}`;
  for (const key of Object.keys(tabMap)) el(tabMap[key][1]).hidden = true;
}

function parseAndRender() {
  lastResult = E.analyzeJson(jsonInput.value);
  renderStatusAndViews(lastResult);
}

jsonInput.addEventListener('input', () => {
  syncHasUnsaved();
  saveDraftIfEnabled();
  updateGutter();
  clearTimeout(parseTimer);
  parseTimer = setTimeout(parseAndRender, 90);
});

// ---------- Primary Toolbar Actions ----------
function requireValidJson() {
  const res = E.analyzeJson(jsonInput.value);
  if (res.ok) return res.value;
  lastResult = res;
  renderStatusAndViews(res);
  showToast(tr('toastNoJson'));
  return undefined;
}

el('indentSelect').addEventListener('change', () => {
  prefs.indent = el('indentSelect').value;
  savePrefs();
  if (lastResult?.ok && activeTab === 'yaml') renderYaml(lastResult.value);
});

el('formatBtn').onclick = () => {
  const val = requireValidJson();
  if (val === undefined) return;
  const formatted = E.formatJson(val, prefs.indent, false);
  setInputValue(formatted, true);
  showToast(tr('toastFormatted'));
};

el('minifyBtn').onclick = () => {
  const val = requireValidJson();
  if (val === undefined) return;
  const minified = E.minifyJson(val, false);
  setInputValue(minified, true);
  showToast(tr('toastMinified'));
};

el('sortBtn').onclick = () => {
  const val = requireValidJson();
  if (val === undefined) return;
  const sorted = E.formatJson(val, prefs.indent, true);
  setInputValue(sorted, true);
  showToast(tr('toastSorted'));
};

el('undoBtn').onclick = () => {
  if (!undoStack.length) return;
  const prev = undoStack.pop();
  el('undoBtn').disabled = undoStack.length === 0;
  setInputValue(prev, false);
  showToast(tr('toastRestored'));
};

el('pasteBtn').onclick = async () => {
  try {
    if (!navigator.clipboard?.readText) throw Error('unavailable');
    const txt = await navigator.clipboard.readText();
    if (!txt) return;
    setInputValue(txt, true);
  } catch {
    showToast(tr('toastPasteFail'), 2500);
    jsonInput.focus();
  }
};

el('sampleBtn').onclick = () => {
  setInputValue(E.DEFAULT_SAMPLE, true);
  expandedPaths = new Set(['$', '$.roaster', '$.orders', '$.orders[0]']);
  el('pathInput').value = E.SAMPLE_CHIPS[0];
  showToast(tr('toastSample'));
};

el('copyInputBtn').onclick = () => copyText(jsonInput.value);
el('downloadInputBtn').onclick = () => {
  if (!jsonInput.value.trim()) { showToast(tr('toastNoJson')); return; }
  downloadBlob(jsonInput.value, 'formatted.json', 'application/json;charset=utf-8');
};

el('clearBtn').onclick = () => {
  if (!jsonInput.value) return;
  setInputValue('', true);
  try { localStorage.removeItem(DRAFT_KEY); } catch {}
  showToast(tr('toastCleared'), 2400);
  jsonInput.focus();
};

el('jumpErrorBtn').onclick = () => {
  if (!lastResult || lastResult.ok || lastResult.empty) return;
  const off = lastResult.error.offset;
  jsonInput.focus();
  jsonInput.setSelectionRange(off, Math.min(jsonInput.value.length, off + 1));
  const lineHeight = parseFloat(getComputedStyle(jsonInput).lineHeight) || 21;
  jsonInput.scrollTop = Math.max(0, (lastResult.error.line - 3) * lineHeight);
  lineNumbers.scrollTop = jsonInput.scrollTop;
};

el('quickFixBtn').onclick = () => {
  const fix = E.tryQuickFixJson(jsonInput.value);
  if (!fix.ok) {
    showToast(tr('toastFixFail'), 2600);
    return;
  }
  const changeLabelMap = {
    bom: 'fixBom',
    comments: 'fixComments',
    quotes: 'fixQuotes',
    keys: 'fixKeys',
    python: 'fixPython',
    commas: 'fixCommas',
    controls: 'fixControls'
  };
  const label = fix.changes.length
    ? fix.changes.map(c => tr(changeLabelMap[c] || c)).join(', ')
    : 'syntax';
  setInputValue(fix.fixed, true);
  showToast(tr('toastFixed', { fixes: label }), 2400);
};

// ---------- File Open & Drag-and-Drop ----------
function loadLocalFile(file) {
  if (!file) return;
  if (file.size > 15 * 1024 * 1024) {
    showToast(tr('toastFileTooBig'), 2800);
  }
  const reader = new FileReader();
  reader.onload = () => {
    setInputValue(String(reader.result || ''), true);
    showToast(tr('toastLoadedFile', { name: file.name }));
  };
  reader.readAsText(file);
}

el('openFileBtn').onclick = () => el('fileInput').click();
el('fileInput').onchange = () => {
  loadLocalFile(el('fileInput').files?.[0]);
  el('fileInput').value = '';
};

const dropZone = el('dropZone');
const dropOverlay = el('dropOverlay');
let dragDepth = 0;
dropZone.addEventListener('dragenter', e => {
  e.preventDefault();
  dragDepth++;
  dropOverlay.hidden = false;
});
dropZone.addEventListener('dragover', e => { e.preventDefault(); });
dropZone.addEventListener('dragleave', () => {
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) dropOverlay.hidden = true;
});
dropZone.addEventListener('drop', e => {
  e.preventDefault();
  dragDepth = 0;
  dropOverlay.hidden = true;
  const file = e.dataTransfer?.files?.[0];
  if (file) loadLocalFile(file);
});

// ---------- Help preferences & Privacy-safe share link ----------
el('rememberDraft').checked = prefs.rememberDraft;
el('rememberDraft').addEventListener('change', () => {
  prefs.rememberDraft = el('rememberDraft').checked;
  savePrefs();
  saveDraftIfEnabled();
});

el('shareAppBtn').onclick = () => {
  const cleanUrl = location.origin === 'https://peterkuo.github.io'
    ? 'https://peterkuo.github.io/json-forge/'
    : (location.protocol === 'file:' ? 'https://peterkuo.github.io/json-forge/' : location.origin + location.pathname);
  copyText(cleanUrl, tr('toastCopied'));
};

// ---------- Initialize UI State ----------
el('indentSelect').value = prefs.indent;
el('tsRootName').value = prefs.tsRoot || 'Root';
el('tsExport').checked = prefs.tsExport;
el('tsOptional').checked = prefs.tsOptional;
el('tsReadonly').checked = prefs.tsReadonly;
el('csvFlatten').checked = prefs.csvFlatten;
el('csvBom').checked = prefs.csvBom;
el('csvDelim').value = prefs.csvDelim;
el('pathInput').value = E.SAMPLE_CHIPS[0];
initChips();

let initialText = E.DEFAULT_SAMPLE;
if (prefs.rememberDraft) {
  try {
    const saved = localStorage.getItem(DRAFT_KEY);
    if (saved !== null) initialText = saved;
  } catch {}
}
jsonInput.value = initialText;
syncHasUnsaved();
updateGutter();
translate();
selectTab(prefs.tab, false);
parseAndRender();
