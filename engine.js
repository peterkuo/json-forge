'use strict';

// Pure zero-dependency JSON engine: lint, quick-fix, sort, JSONPath, TypeScript, YAML, CSV.
const JsonForgeEngine = (() => {
  const DEFAULT_SAMPLE = JSON.stringify({
    service: 'harbor-roast-api',
    version: '2026.12',
    'x-region': 'apac-east',
    verified: true,
    note: null,
    roaster: {
      name: 'Harbor Roastery',
      city: 'Kaohsiung',
      temp_c: 204.5,
      roasting_note: 'First crack at 08:42.\nRest 5 days before espresso.'
    },
    orders: [
      {
        id: 'ORD-1041',
        customer: { name: 'Lin Wei', email: 'lin@example.org', member: true },
        origin: 'Ethiopia',
        bags: 2,
        price: 18.5,
        status: 'shipped',
        tags: ['light', 'washed']
      },
      {
        id: 'ORD-1042',
        customer: { name: 'Maya Sato', email: 'maya@example.org', member: false },
        origin: 'Colombia',
        bags: 1,
        price: 14.0,
        status: 'roasting',
        tags: ['medium', 'honey']
      },
      {
        id: 'ORD-1043',
        customer: { name: 'Owen Chen', email: 'owen@example.org', member: true },
        origin: 'Taiwan',
        bags: 3,
        price: 29.0,
        status: 'shipped',
        tags: ['single-origin', 'floral'],
        gift_wrap: true
      }
    ]
  }, null, 2);

  const SAMPLE_CHIPS = [
    '$.orders[*].customer.name',
    '$.orders[?(@.price >= 18)].id',
    '$..email',
    '$.orders[0,2].origin',
    '$.orders[?(@.status == "shipped")].bags',
    '$.roaster.temp_c'
  ];

  const TS_RESERVED = new Set([
    'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger', 'default', 'delete',
    'do', 'else', 'enum', 'export', 'extends', 'false', 'finally', 'for', 'function', 'if',
    'import', 'in', 'instanceof', 'new', 'null', 'return', 'super', 'switch', 'this', 'throw',
    'true', 'try', 'typeof', 'var', 'void', 'while', 'with', 'as', 'implements', 'interface',
    'let', 'package', 'private', 'protected', 'public', 'static', 'yield', 'any', 'boolean',
    'number', 'string', 'symbol', 'undefined', 'never', 'unknown', 'object', 'readonly'
  ]);

  const YAML_RESERVED = /^(?:true|false|null|yes|no|on|off|y|n|~)$/i;
  const YAML_NUM_LIKE = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$|^0[xXoObB][0-9a-fA-F_]+$|^[+-]?(?:\.inf|\.nan)$/i;
  const YAML_DATE_LIKE = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;

  function offsetToLineCol(text, offset) {
    const safe = Math.max(0, Math.min(text.length, offset));
    let line = 1;
    let lastNl = -1;
    for (let i = 0; i < safe; i++) {
      if (text.charCodeAt(i) === 10) {
        line++;
        lastNl = i;
      }
    }
    return { line, col: safe - lastNl, offset: safe };
  }

  function lineColToOffset(text, line, col) {
    let curLine = 1;
    let i = 0;
    while (curLine < line && i < text.length) {
      if (text.charCodeAt(i) === 10) curLine++;
      i++;
    }
    return Math.min(text.length, i + Math.max(0, col - 1));
  }

  // Fallback scanner for engines that omit line/col in JSON.parse errors (e.g. older WebKit).
  function scanJsonFirstError(text) {
    let i = 0;
    const len = text.length;
    const ws = () => { while (i < len && (text[i] === ' ' || text[i] === '\t' || text[i] === '\n' || text[i] === '\r')) i++; };
    function parseStr() {
      const start = i++;
      while (i < len) {
        const ch = text.charCodeAt(i);
        if (ch === 34) { i++; return true; }
        if (ch === 92) {
          i++;
          if (i >= len) return start;
          const esc = text[i];
          if (esc === 'u') {
            const hex = text.slice(i + 1, i + 5);
            if (!/^[0-9a-fA-F]{4}$/.test(hex)) return i;
            i += 5;
          } else if ('"\\/bfnrt'.includes(esc)) {
            i++;
          } else {
            return i;
          }
          continue;
        }
        if (ch < 32) return i;
        i++;
      }
      return start;
    }
    function parseNum() {
      const start = i;
      if (text[i] === '-') i++;
      if (text[i] === '0') i++;
      else if (text[i] >= '1' && text[i] <= '9') { while (text[i] >= '0' && text[i] <= '9') i++; }
      else return start;
      if (text[i] === '.') {
        i++;
        if (!(text[i] >= '0' && text[i] <= '9')) return i;
        while (text[i] >= '0' && text[i] <= '9') i++;
      }
      if (text[i] === 'e' || text[i] === 'E') {
        i++;
        if (text[i] === '+' || text[i] === '-') i++;
        if (!(text[i] >= '0' && text[i] <= '9')) return i;
        while (text[i] >= '0' && text[i] <= '9') i++;
      }
      return -1;
    }
    function parseVal(depth) {
      if (depth > 512) return i;
      ws();
      if (i >= len) return i;
      const ch = text[i];
      if (ch === '"') {
        const r = parseStr();
        return r === true ? -1 : r;
      }
      if (ch === '{') {
        i++; ws();
        if (text[i] === '}') { i++; return -1; }
        while (true) {
          ws();
          if (text[i] !== '"') return i;
          const kr = parseStr();
          if (kr !== true) return kr;
          ws();
          if (text[i] !== ':') return i;
          i++;
          const vr = parseVal(depth + 1);
          if (vr !== -1) return vr;
          ws();
          if (text[i] === ',') { i++; continue; }
          if (text[i] === '}') { i++; return -1; }
          return i;
        }
      }
      if (ch === '[') {
        i++; ws();
        if (text[i] === ']') { i++; return -1; }
        while (true) {
          const vr = parseVal(depth + 1);
          if (vr !== -1) return vr;
          ws();
          if (text[i] === ',') { i++; continue; }
          if (text[i] === ']') { i++; return -1; }
          return i;
        }
      }
      if (ch === '-' || (ch >= '0' && ch <= '9')) return parseNum();
      for (const lit of ['true', 'false', 'null']) {
        if (text.startsWith(lit, i)) { i += lit.length; return -1; }
      }
      return i;
    }
    if (text.charCodeAt(0) === 0xfeff) return 0;
    const err = parseVal(0);
    if (err !== -1) return err;
    ws();
    return i < len ? i : 0;
  }

  function buildErrorSnippet(text, line, col) {
    const lines = text.split('\n');
    const rawLine = (lines[line - 1] ?? '').replace(/\r$/, '');
    const maxWindow = 72;
    const idx = Math.max(0, col - 1);
    let start = 0;
    let end = rawLine.length;
    let prefix = '';
    let suffix = '';
    if (rawLine.length > maxWindow) {
      start = Math.max(0, idx - 32);
      end = Math.min(rawLine.length, start + maxWindow);
      if (start > 0) prefix = '…';
      if (end < rawLine.length) suffix = '…';
    }
    const view = prefix + rawLine.slice(start, end) + suffix;
    const caretPos = prefix.length + Math.max(0, idx - start);
    const caret = ' '.repeat(Math.min(caretPos, view.length)) + '^';
    return view + '\n' + caret;
  }

  function locateJsonError(text, rawMessage) {
    const msg = String(rawMessage || 'Invalid JSON');
    let line = 1;
    let col = 1;
    let offset = 0;
    const lc = /line\s+(\d+)\s+column\s+(\d+)/i.exec(msg);
    const pos = /position\s+(\d+)/i.exec(msg);
    if (lc) {
      line = Number(lc[1]);
      col = Number(lc[2]);
      offset = lineColToOffset(text, line, col);
    } else if (pos) {
      offset = Number(pos[1]);
      ({ line, col } = offsetToLineCol(text, offset));
    } else {
      offset = scanJsonFirstError(text);
      ({ line, col } = offsetToLineCol(text, offset));
    }
    return {
      message: msg,
      line,
      col,
      offset,
      snippet: buildErrorSnippet(text, line, col)
    };
  }

  function computeStats(value, text) {
    let nodes = 0;
    let maxDepth = 0;
    let objects = 0;
    let arrays = 0;
    const stack = [{ v: value, d: 1 }];
    while (stack.length && nodes < 200000) {
      const { v, d } = stack.pop();
      nodes++;
      if (d > maxDepth) maxDepth = d;
      if (v && typeof v === 'object') {
        if (Array.isArray(v)) {
          arrays++;
          for (let i = v.length - 1; i >= 0; i--) stack.push({ v: v[i], d: d + 1 });
        } else {
          objects++;
          const keys = Object.keys(v);
          for (let i = keys.length - 1; i >= 0; i--) stack.push({ v: v[keys[i]], d: d + 1 });
        }
      }
    }
    const rootType = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;
    const rootCount = value && typeof value === 'object'
      ? (Array.isArray(value) ? value.length : Object.keys(value).length)
      : 0;
    const bytes = new TextEncoder().encode(text).length;
    const lines = text ? text.split('\n').length : 0;
    return { rootType, rootCount, depth: maxDepth, nodes, objects, arrays, bytes, lines };
  }

  function analyzeJson(text) {
    if (!text || !text.trim()) {
      return { ok: false, empty: true, lines: text ? text.split('\n').length : 0, bytes: 0 };
    }
    try {
      const value = JSON.parse(text);
      return { ok: true, empty: false, value, stats: computeStats(value, text) };
    } catch (err) {
      return {
        ok: false,
        empty: false,
        error: locateJsonError(text, err?.message),
        bytes: new TextEncoder().encode(text).length,
        lines: text.split('\n').length
      };
    }
  }

  function sortObjectKeys(value) {
    if (Array.isArray(value)) return value.map(sortObjectKeys);
    if (value && typeof value === 'object') {
      const out = {};
      for (const k of Object.keys(value).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))) {
        out[k] = sortObjectKeys(value[k]);
      }
      return out;
    }
    return value;
  }

  function resolveIndent(indent) {
    if (indent === 'tab' || indent === '\t') return '\t';
    const n = Number(indent);
    if (n === 4) return 4;
    return 2;
  }

  function formatJson(value, indent = 2, sorted = false) {
    const target = sorted ? sortObjectKeys(value) : value;
    return JSON.stringify(target, null, resolveIndent(indent));
  }

  function minifyJson(value, sorted = false) {
    const target = sorted ? sortObjectKeys(value) : value;
    return JSON.stringify(target);
  }

  // String-aware safe quick-fixer for common hand-edited JSON mistakes.
  function tryQuickFixJson(raw) {
    const changes = [];
    let s = raw;
    if (s.charCodeAt(0) === 0xfeff) {
      s = s.slice(1);
      changes.push('bom');
    }

    let out = '';
    let i = 0;
    const len = s.length;
    let strippedComment = false;
    let fixedSingleQuote = false;
    let escapedControl = false;
    let quotedKey = false;
    let fixedPyLit = false;

    const isIdentStart = c => (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c === '_' || c === '$';
    const isIdentPart = c => isIdentStart(c) || (c >= '0' && c <= '9');

    function lastSignificantChar() {
      for (let k = out.length - 1; k >= 0; k--) {
        const ch = out[k];
        if (ch !== ' ' && ch !== '\t' && ch !== '\n' && ch !== '\r') return ch;
      }
      return '';
    }

    while (i < len) {
      const ch = s[i];
      if (ch === '"') {
        out += '"';
        i++;
        while (i < len) {
          const c = s[i++];
          if (c === '\\') {
            out += c + (s[i++] ?? '');
          } else if (c === '"') {
            out += '"';
            break;
          } else if (c === '\n') {
            out += '\\n';
            escapedControl = true;
          } else if (c === '\r') {
            out += '\\r';
            escapedControl = true;
          } else if (c === '\t') {
            out += '\\t';
            escapedControl = true;
          } else {
            out += c;
          }
        }
        continue;
      }
      if (ch === "'") {
        fixedSingleQuote = true;
        out += '"';
        i++;
        while (i < len) {
          const c = s[i++];
          if (c === '\\') {
            const next = s[i++] ?? '';
            if (next === "'") out += "'";
            else if (next === '"') out += '\\"';
            else out += '\\' + next;
          } else if (c === '"') {
            out += '\\"';
          } else if (c === "'") {
            out += '"';
            break;
          } else if (c === '\n') {
            out += '\\n';
            escapedControl = true;
          } else if (c === '\r') {
            out += '\\r';
            escapedControl = true;
          } else if (c === '\t') {
            out += '\\t';
            escapedControl = true;
          } else {
            out += c;
          }
        }
        continue;
      }
      if (ch === '/' && s[i + 1] === '/') {
        strippedComment = true;
        i += 2;
        while (i < len && s[i] !== '\n') i++;
        continue;
      }
      if (ch === '/' && s[i + 1] === '*') {
        strippedComment = true;
        i += 2;
        while (i < len && !(s[i] === '*' && s[i + 1] === '/')) i++;
        i += 2;
        continue;
      }
      if (isIdentStart(ch)) {
        const start = i;
        while (i < len && isIdentPart(s[i])) i++;
        const word = s.slice(start, i);
        let j = i;
        while (j < len && (s[j] === ' ' || s[j] === '\t' || s[j] === '\r' || s[j] === '\n')) j++;
        const prev = lastSignificantChar();
        if (s[j] === ':' && (prev === '{' || prev === ',')) {
          out += '"' + word + '"';
          quotedKey = true;
        } else if (word === 'True') {
          out += 'true';
          fixedPyLit = true;
        } else if (word === 'False') {
          out += 'false';
          fixedPyLit = true;
        } else if (word === 'None') {
          out += 'null';
          fixedPyLit = true;
        } else {
          out += word;
        }
        continue;
      }
      out += ch;
      i++;
    }

    // Remove trailing commas outside strings.
    let cleaned = '';
    let removedComma = false;
    i = 0;
    while (i < out.length) {
      const ch = out[i];
      if (ch === '"') {
        cleaned += '"';
        i++;
        while (i < out.length) {
          const c = out[i++];
          if (c === '\\') cleaned += c + (out[i++] ?? '');
          else if (c === '"') { cleaned += '"'; break; }
          else cleaned += c;
        }
        continue;
      }
      if (ch === ',') {
        let j = i + 1;
        while (j < out.length && (out[j] === ' ' || out[j] === '\t' || out[j] === '\r' || out[j] === '\n')) j++;
        if (out[j] === '}' || out[j] === ']') {
          removedComma = true;
          i++;
          continue;
        }
      }
      cleaned += ch;
      i++;
    }

    if (strippedComment) changes.push('comments');
    if (fixedSingleQuote) changes.push('quotes');
    if (quotedKey) changes.push('keys');
    if (fixedPyLit) changes.push('python');
    if (removedComma) changes.push('commas');
    if (escapedControl) changes.push('controls');

    try {
      const parsed = JSON.parse(cleaned);
      return {
        ok: true,
        fixed: JSON.stringify(parsed, null, 2),
        value: parsed,
        changes
      };
    } catch (err) {
      return {
        ok: false,
        changes,
        error: locateJsonError(cleaned, err?.message)
      };
    }
  }

  // ---------- Safe JSONPath Parser & Evaluator (Zero eval / Function) ----------
  function formatPathSegment(parent, key) {
    if (typeof key === 'number') return parent + '[' + key + ']';
    if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key)) return parent + '.' + key;
    return parent + '[' + JSON.stringify(key) + ']';
  }

  function parseQuoted(src, pos) {
    const quote = src[pos];
    let i = pos + 1;
    let val = '';
    while (i < src.length) {
      const ch = src[i++];
      if (ch === '\\') {
        if (i >= src.length) throw Error('Unterminated escape in JSONPath');
        const next = src[i++];
        if (next === 'n') val += '\n';
        else if (next === 'r') val += '\r';
        else if (next === 't') val += '\t';
        else if (next === 'u') {
          const hex = src.slice(i, i + 4);
          if (!/^[0-9a-fA-F]{4}$/.test(hex)) throw Error('Invalid unicode escape');
          val += String.fromCharCode(parseInt(hex, 16));
          i += 4;
        } else {
          val += next;
        }
      } else if (ch === quote) {
        return { value: val, next: i };
      } else {
        val += ch;
      }
    }
    throw Error('Unterminated string in JSONPath');
  }

  function tokenizeFilter(expr) {
    const tokens = [];
    let i = 0;
    while (i < expr.length) {
      const ch = expr[i];
      if (/\s/.test(ch)) { i++; continue; }
      if (expr.startsWith('&&', i)) { tokens.push({ t: '&&' }); i += 2; continue; }
      if (expr.startsWith('||', i)) { tokens.push({ t: '||' }); i += 2; continue; }
      if (expr.startsWith('===', i)) { tokens.push({ t: 'op', v: '==' }); i += 3; continue; }
      if (expr.startsWith('!==', i)) { tokens.push({ t: 'op', v: '!=' }); i += 3; continue; }
      if (expr.startsWith('==', i) || expr.startsWith('!=', i) || expr.startsWith('<=', i) || expr.startsWith('>=', i)) {
        tokens.push({ t: 'op', v: expr.slice(i, i + 2) });
        i += 2;
        continue;
      }
      if (ch === '<' || ch === '>') { tokens.push({ t: 'op', v: ch }); i++; continue; }
      if (ch === '!' || ch === '(' || ch === ')') { tokens.push({ t: ch }); i++; continue; }
      if (ch === '"' || ch === "'") {
        const q = parseQuoted(expr, i);
        tokens.push({ t: 'lit', v: q.value });
        i = q.next;
        continue;
      }
      if (ch === '@' || ch === '$') {
        const root = ch;
        i++;
        const steps = [];
        while (i < expr.length) {
          if (expr[i] === '.') {
            i++;
            const start = i;
            while (i < expr.length && /[A-Za-z0-9_$-]/.test(expr[i])) i++;
            if (i === start) throw Error('Expected property name after dot in filter');
            steps.push(expr.slice(start, i));
          } else if (expr[i] === '[') {
            i++;
            while (i < expr.length && /\s/.test(expr[i])) i++;
            if (expr[i] === '"' || expr[i] === "'") {
              const q = parseQuoted(expr, i);
              steps.push(q.value);
              i = q.next;
            } else {
              const start = i;
              while (i < expr.length && expr[i] !== ']') i++;
              const rawIdx = expr.slice(start, i).trim();
              if (!/^-?\d+$/.test(rawIdx)) throw Error('Invalid filter index: ' + rawIdx);
              steps.push(Number(rawIdx));
            }
            while (i < expr.length && /\s/.test(expr[i])) i++;
            if (expr[i] !== ']') throw Error('Unclosed bracket in filter');
            i++;
          } else break;
        }
        tokens.push({ t: 'ref', root, steps });
        continue;
      }
      const numMatch = /^-?\d+(?:\.\d+)?/.exec(expr.slice(i));
      if (numMatch) {
        tokens.push({ t: 'lit', v: Number(numMatch[0]) });
        i += numMatch[0].length;
        continue;
      }
      const kwMatch = /^(?:true|false|null)\b/.exec(expr.slice(i));
      if (kwMatch) {
        const kw = kwMatch[0];
        tokens.push({ t: 'lit', v: kw === 'true' ? true : kw === 'false' ? false : null });
        i += kw.length;
        continue;
      }
      throw Error('Unexpected token in filter near: ' + expr.slice(i, i + 12));
    }
    return tokens;
  }

  function compileFilter(expr) {
    const tokens = tokenizeFilter(expr);
    let p = 0;
    const peek = () => tokens[p];
    const take = () => tokens[p++];

    function parseOr() {
      let left = parseAnd();
      while (peek()?.t === '||') {
        take();
        const right = parseAnd();
        const a = left, b = right;
        left = (item, root) => a(item, root) || b(item, root);
      }
      return left;
    }
    function parseAnd() {
      let left = parseNot();
      while (peek()?.t === '&&') {
        take();
        const right = parseNot();
        const a = left, b = right;
        left = (item, root) => a(item, root) && b(item, root);
      }
      return left;
    }
    function parseNot() {
      if (peek()?.t === '!') {
        take();
        const inner = parseNot();
        return (item, root) => !inner(item, root);
      }
      return parseCmp();
    }
    function resolveRef(node, item, root) {
      let cur = node.root === '$' ? root : item;
      let exists = true;
      for (const step of node.steps) {
        if (cur === null || cur === undefined || typeof cur !== 'object') {
          if (step === 'length' && typeof cur === 'string') {
            cur = cur.length;
            continue;
          }
          return { exists: false, value: undefined };
        }
        if (Array.isArray(cur)) {
          if (step === 'length') {
            cur = cur.length;
          } else if (typeof step === 'number') {
            const idx = step < 0 ? cur.length + step : step;
            if (idx < 0 || idx >= cur.length) return { exists: false, value: undefined };
            cur = cur[idx];
          } else {
            return { exists: false, value: undefined };
          }
        } else if (Object.hasOwn(cur, step)) {
          cur = cur[step];
        } else {
          return { exists: false, value: undefined };
        }
      }
      return { exists, value: cur };
    }
    function parseAtom() {
      const tok = peek();
      if (!tok) throw Error('Unexpected end of filter');
      if (tok.t === '(') {
        take();
        const inner = parseOr();
        if (take()?.t !== ')') throw Error('Unclosed parenthesis in filter');
        return { kind: 'bool', fn: inner };
      }
      if (tok.t === 'ref' || tok.t === 'lit') {
        take();
        return { kind: 'val', tok };
      }
      throw Error('Unexpected filter token');
    }
    function evalVal(atom, item, root) {
      if (atom.tok.t === 'lit') return { exists: true, value: atom.tok.v };
      return resolveRef(atom.tok, item, root);
    }
    function parseCmp() {
      const left = parseAtom();
      if (left.kind === 'bool') return left.fn;
      if (peek()?.t === 'op') {
        const op = take().v;
        const right = parseAtom();
        if (right.kind !== 'val') throw Error('Expected value after ' + op);
        return (item, root) => {
          const lv = evalVal(left, item, root);
          const rv = evalVal(right, item, root);
          if (!lv.exists || !rv.exists) return op === '!=' && lv.exists !== rv.exists;
          const a = lv.value, b = rv.value;
          switch (op) {
            case '==': return a === b;
            case '!=': return a !== b;
            case '<': return typeof a === typeof b && a < b;
            case '<=': return typeof a === typeof b && a <= b;
            case '>': return typeof a === typeof b && a > b;
            case '>=': return typeof a === typeof b && a >= b;
            default: return false;
          }
        };
      }
      return (item, root) => {
        const res = evalVal(left, item, root);
        return res.exists && res.value !== false && res.value !== null && res.value !== 0 && res.value !== '';
      };
    }

    const fn = parseOr();
    if (p !== tokens.length) throw Error('Unexpected trailing syntax in filter');
    return fn;
  }

  function parseJsonPath(expr) {
    const input = expr.trim();
    if (!input) throw Error('Enter a JSONPath expression (e.g. $.orders[*].id)');
    let i = 0;
    if (input[i] === '$') i++;
    else if (input[i] !== '.' && input[i] !== '[') {
      // Allow shorthand like orders[0].id
      const dotPrep = '$.' + input;
      return parseJsonPath(dotPrep);
    }
    const segments = [];
    while (i < input.length) {
      let recursive = false;
      if (input[i] === '.') {
        if (input[i + 1] === '.') {
          recursive = true;
          i += 2;
        } else {
          i++;
        }
        if (i >= input.length) throw Error('Trailing dot in JSONPath');
        if (input[i] === '*') {
          segments.push({ type: 'wildcard', recursive });
          i++;
          continue;
        }
        if (input[i] === '[') {
          if (!recursive) throw Error('Unexpected "[" after "."');
          // fall through to bracket parser with recursive=true
        } else {
          const start = i;
          while (i < input.length && input[i] !== '.' && input[i] !== '[') i++;
          const key = input.slice(start, i).trim();
          if (!key) throw Error('Empty property segment');
          segments.push({ type: 'key', key, recursive });
          continue;
        }
      }
      if (input[i] === '[') {
        i++;
        while (i < input.length && /\s/.test(input[i])) i++;
        if (input[i] === '*' && input.slice(i + 1).trimStart().startsWith(']')) {
          segments.push({ type: 'wildcard', recursive });
          i = input.indexOf(']', i) + 1;
          continue;
        }
        if (input.startsWith('?(', i)) {
          i += 2;
          let depth = 1;
          const start = i;
          while (i < input.length && depth > 0) {
            const c = input[i];
            if (c === '"' || c === "'") {
              i = parseQuoted(input, i).next;
              continue;
            }
            if (c === '(') depth++;
            else if (c === ')') depth--;
            i++;
          }
          if (depth !== 0) throw Error('Unclosed filter expression');
          const filterExpr = input.slice(start, i - 1);
          while (i < input.length && /\s/.test(input[i])) i++;
          if (input[i] !== ']') throw Error('Expected "]" after filter');
          i++;
          segments.push({ type: 'filter', fn: compileFilter(filterExpr), recursive });
          continue;
        }
        if (input[i] === '"' || input[i] === "'") {
          const keys = [];
          while (i < input.length) {
            const q = parseQuoted(input, i);
            keys.push(q.value);
            i = q.next;
            while (i < input.length && /\s/.test(input[i])) i++;
            if (input[i] === ',') {
              i++;
              while (i < input.length && /\s/.test(input[i])) i++;
              continue;
            }
            if (input[i] === ']') { i++; break; }
            throw Error('Expected "," or "]" in bracket selector');
          }
          segments.push({ type: 'keys', keys, recursive });
          continue;
        }
        const close = input.indexOf(']', i);
        if (close === -1) throw Error('Unclosed "[" in JSONPath');
        const inner = input.slice(i, close).trim();
        i = close + 1;
        if (/^-?\d*:-?\d*(?::-?\d*)?$/.test(inner) && inner.includes(':')) {
          const parts = inner.split(':');
          segments.push({
            type: 'slice',
            start: parts[0] === '' ? null : Number(parts[0]),
            end: parts[1] === '' ? null : Number(parts[1]),
            step: parts[2] === '' || parts[2] === undefined ? 1 : Number(parts[2]),
            recursive
          });
          if (segments.at(-1).step === 0) throw Error('Slice step cannot be 0');
          continue;
        }
        if (/^-?\d+(?:\s*,\s*-?\d+)*$/.test(inner)) {
          segments.push({
            type: 'indices',
            indices: inner.split(',').map(n => Number(n.trim())),
            recursive
          });
          continue;
        }
        throw Error('Unsupported bracket selector: [' + inner + ']');
      }
      throw Error('Unexpected character "' + input[i] + '" in JSONPath');
    }
    return segments;
  }

  function expandRecursive(node, path, out, limit) {
    out.push({ value: node, path });
    if (out.length >= limit || node === null || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (let i = 0; i < node.length && out.length < limit; i++) {
        expandRecursive(node[i], path + '[' + i + ']', out, limit);
      }
    } else {
      for (const k of Object.keys(node)) {
        if (out.length >= limit) break;
        expandRecursive(node[k], formatPathSegment(path, k), out, limit);
      }
    }
  }

  function queryJsonPath(root, expr, limit = 5000) {
    let segments;
    try {
      segments = parseJsonPath(expr);
    } catch (err) {
      return { ok: false, error: err.message, values: [], paths: [], count: 0, truncated: false };
    }
    let current = [{ value: root, path: '$' }];
    let truncated = false;
    for (const seg of segments) {
      let candidates = current;
      if (seg.recursive) {
        candidates = [];
        for (const item of current) {
          expandRecursive(item.value, item.path, candidates, limit);
          if (candidates.length >= limit) { truncated = true; break; }
        }
      }
      const next = [];
      for (const { value, path } of candidates) {
        if (next.length >= limit) { truncated = true; break; }
        if (value === null || typeof value !== 'object') continue;
        if (seg.type === 'key') {
          if (!Array.isArray(value) && Object.hasOwn(value, seg.key)) {
            next.push({ value: value[seg.key], path: formatPathSegment(path, seg.key) });
          }
        } else if (seg.type === 'keys') {
          if (!Array.isArray(value)) {
            for (const k of seg.keys) {
              if (Object.hasOwn(value, k)) {
                next.push({ value: value[k], path: formatPathSegment(path, k) });
              }
            }
          }
        } else if (seg.type === 'wildcard') {
          if (Array.isArray(value)) {
            for (let i = 0; i < value.length && next.length < limit; i++) {
              next.push({ value: value[i], path: path + '[' + i + ']' });
            }
          } else {
            for (const k of Object.keys(value)) {
              if (next.length >= limit) { truncated = true; break; }
              next.push({ value: value[k], path: formatPathSegment(path, k) });
            }
          }
        } else if (seg.type === 'indices') {
          if (Array.isArray(value)) {
            for (const rawIdx of seg.indices) {
              const idx = rawIdx < 0 ? value.length + rawIdx : rawIdx;
              if (idx >= 0 && idx < value.length) {
                next.push({ value: value[idx], path: path + '[' + idx + ']' });
              }
            }
          }
        } else if (seg.type === 'slice') {
          if (Array.isArray(value)) {
            const len = value.length;
            const step = seg.step;
            let start = seg.start === null ? (step > 0 ? 0 : len - 1) : (seg.start < 0 ? len + seg.start : seg.start);
            let end = seg.end === null ? (step > 0 ? len : -1) : (seg.end < 0 ? len + seg.end : seg.end);
            if (step > 0) {
              start = Math.max(0, start);
              end = Math.min(len, end);
              for (let i = start; i < end && next.length < limit; i += step) {
                next.push({ value: value[i], path: path + '[' + i + ']' });
              }
            } else {
              start = Math.min(len - 1, start);
              end = Math.max(-1, end);
              for (let i = start; i > end && next.length < limit; i += step) {
                next.push({ value: value[i], path: path + '[' + i + ']' });
              }
            }
          }
        } else if (seg.type === 'filter') {
          const iter = Array.isArray(value)
            ? value.map((v, idx) => ({ v, p: path + '[' + idx + ']' }))
            : Object.keys(value).map(k => ({ v: value[k], p: formatPathSegment(path, k) }));
          for (const { v, p } of iter) {
            if (next.length >= limit) { truncated = true; break; }
            let matched = false;
            try { matched = Boolean(seg.fn(v, root)); } catch { matched = false; }
            if (matched) next.push({ value: v, path: p });
          }
        }
      }
      current = next;
    }
    return {
      ok: true,
      values: current.map(c => c.value),
      paths: current.map(c => c.path),
      count: current.length,
      truncated
    };
  }

  // ---------- Quicktype-style TypeScript Generator ----------
  function toPascalCase(raw, fallback = 'Root') {
    const parts = String(raw || '').split(/[^A-Za-z0-9]+/).filter(Boolean);
    if (!parts.length) return fallback;
    let name = parts.map(p => p[0].toUpperCase() + p.slice(1)).join('');
    if (/^[0-9]/.test(name)) name = 'T' + name;
    if (TS_RESERVED.has(name.toLowerCase())) name += 'Model';
    return name;
  }

  function formatTsProp(key) {
    if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key)) return key;
    return JSON.stringify(key);
  }

  function singularizeHint(key) {
    const s = String(key || '').trim();
    if (/ies$/i.test(s) && s.length > 3) return s.slice(0, -3) + 'y';
    if (/ses$/i.test(s) && s.length > 3) return s.slice(0, -2);
    if (/s$/i.test(s) && s.length > 2 && !/ss$/i.test(s)) return s.slice(0, -1);
    return s + 'Item';
  }

  function jsonToTypeScript(rootValue, options = {}) {
    const rootName = toPascalCase(options.rootName || 'Root', 'Root');
    const exp = options.exportTypes !== false ? 'export ' : '';
    const forceOpt = Boolean(options.optional);
    const readonlyPrefix = options.readonly ? 'readonly ' : '';
    const defs = [];
    const signatureToName = new Map();
    const usedNames = new Set();

    function uniqueName(hint) {
      const base = toPascalCase(hint, 'Item');
      if (!usedNames.has(base)) { usedNames.add(base); return base; }
      let n = 2;
      while (usedNames.has(base + n)) n++;
      const name = base + n;
      usedNames.add(name);
      return name;
    }

    function mergeObjectSchemas(objects, hint) {
      const total = objects.length;
      const keyStats = new Map();
      for (const obj of objects) {
        for (const k of Object.keys(obj)) {
          let entry = keyStats.get(k);
          if (!entry) {
            entry = { count: 0, values: [] };
            keyStats.set(k, entry);
          }
          entry.count++;
          entry.values.push(obj[k]);
        }
      }
      const fields = [];
      for (const [key, entry] of keyStats.entries()) {
        const optional = forceOpt || entry.count < total;
        const typeStr = inferUnion(entry.values, key);
        fields.push({ key, optional, typeStr });
      }
      const sig = fields.map(f => `${f.key}${f.optional ? '?' : ''}:${f.typeStr}`).join(';');
      if (signatureToName.has(sig)) return signatureToName.get(sig);
      const name = uniqueName(hint);
      signatureToName.set(sig, name);
      const body = fields.length
        ? fields.map(f => `  ${readonlyPrefix}${formatTsProp(f.key)}${f.optional ? '?' : ''}: ${f.typeStr};`).join('\n')
        : '';
      defs.push({ name, code: body ? `${exp}interface ${name} {\n${body}\n}` : `${exp}interface ${name} {}` });
      return name;
    }

    function inferUnion(values, hint) {
      if (!values.length) return 'unknown';
      const prims = new Set();
      const objects = [];
      const arrayItems = [];
      let hasNull = false;
      for (const v of values) {
        if (v === null) hasNull = true;
        else if (Array.isArray(v)) {
          for (const item of v) arrayItems.push(item);
          if (v.length === 0) prims.add('__empty_arr__');
        } else if (typeof v === 'object') {
          objects.push(v);
        } else {
          prims.add(typeof v);
        }
      }
      const types = [];
      if (prims.has('string')) types.push('string');
      if (prims.has('number')) types.push('number');
      if (prims.has('boolean')) types.push('boolean');
      if (objects.length) types.push(mergeObjectSchemas(objects, hint));
      if (arrayItems.length) {
        const elType = inferUnion(arrayItems, singularizeHint(hint));
        const wrapped = elType.includes(' | ') ? `(${elType})` : elType;
        types.push(options.readonly ? `readonly ${wrapped}[]` : `${wrapped}[]`);
      } else if (prims.has('__empty_arr__')) {
        types.push(options.readonly ? 'readonly unknown[]' : 'unknown[]');
      }
      if (hasNull) types.push('null');
      return types.length ? types.join(' | ') : 'unknown';
    }

    const rootType = inferUnion([rootValue], rootName);
    const rootIsInterface = defs.some(d => d.name === rootName);
    const lines = [];
    // Emit root first when it is an interface, followed by referenced types.
    const ordered = defs.slice().reverse();
    if (!rootIsInterface) {
      lines.push(`${exp}type ${rootName} = ${rootType};`);
    }
    for (const d of ordered) {
      lines.push(d.code);
    }
    return lines.join('\n\n');
  }

  // ---------- Pure YAML Emitter ----------
  function yamlQuote(str) {
    return '"' + str
      .replaceAll('\\', '\\\\')
      .replaceAll('"', '\\"')
      .replaceAll('\b', '\\b')
      .replaceAll('\f', '\\f')
      .replaceAll('\n', '\\n')
      .replaceAll('\r', '\\r')
      .replaceAll('\t', '\\t')
      .replace(/[\x00-\x08\x0b\x0e-\x1f\x7f]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')) + '"';
  }

  function needsYamlQuote(str) {
    if (str === '') return true;
    if (str.trim() !== str) return true;
    if (YAML_RESERVED.test(str) || YAML_NUM_LIKE.test(str) || YAML_DATE_LIKE.test(str)) return true;
    if (/^[-?:,\[\]{}#&*!|>'"%@`]/.test(str)) return true;
    if (/:\s|:\s*$|\s#/.test(str)) return true;
    if (/[\x00-\x1f\x7f]/.test(str)) return true;
    return false;
  }

  function formatYamlKey(key) {
    if (/^[A-Za-z_][A-Za-z0-9_-]*$/.test(key) && !YAML_RESERVED.test(key)) return key;
    return yamlQuote(key);
  }

  function jsonToYaml(value, indentStep = 2) {
    function emit(v, level, inList) {
      const pad = ' '.repeat(level * indentStep);
      if (v === null || v === undefined) return 'null';
      if (typeof v === 'boolean') return v ? 'true' : 'false';
      if (typeof v === 'number') return Number.isFinite(v) ? String(v) : 'null';
      if (typeof v === 'string') {
        if (v.includes('\n') && !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(v) && !v.includes('\r')) {
          const chomp = v.endsWith('\n') ? '|' : '|-';
          const trimmed = v.endsWith('\n') ? v.slice(0, -1) : v;
          const bodyPad = ' '.repeat((level + 1) * indentStep);
          return chomp + '\n' + trimmed.split('\n').map(l => l === '' ? '' : bodyPad + l).join('\n');
        }
        return needsYamlQuote(v) ? yamlQuote(v) : v;
      }
      if (Array.isArray(v)) {
        if (!v.length) return '[]';
        return v.map(item => {
          const isComplex = item !== null && typeof item === 'object' &&
            ((Array.isArray(item) && item.length > 0) || (!Array.isArray(item) && Object.keys(item).length > 0));
          const rendered = emit(item, level + 1, true);
          if (isComplex) {
            const firstPad = ' '.repeat((level + 1) * indentStep);
            const stripped = rendered.startsWith(firstPad) ? rendered.slice(firstPad.length) : rendered;
            return pad + '- ' + stripped;
          }
          return pad + '- ' + rendered;
        }).join('\n');
      }
      const keys = Object.keys(v);
      if (!keys.length) return '{}';
      return keys.map(k => {
        const val = v[k];
        const kStr = formatYamlKey(k);
        const isContainer = val !== null && typeof val === 'object' &&
          ((Array.isArray(val) && val.length > 0) || (!Array.isArray(val) && Object.keys(val).length > 0));
        if (isContainer) {
          return pad + kStr + ':\n' + emit(val, level + 1, false);
        }
        return pad + kStr + ': ' + emit(val, level, false);
      }).join('\n');
    }
    void 0;
    return emit(value, 0, false);
  }

  // ---------- RFC 4180 CSV Emitter ----------
  function flattenForCsv(obj, prefix = '', depth = 0, out = {}) {
    if (obj === null || typeof obj !== 'object' || Array.isArray(obj) || depth > 4) {
      out[prefix || 'value'] = obj;
      return out;
    }
    const keys = Object.keys(obj);
    if (!keys.length && prefix) {
      out[prefix] = '{}';
      return out;
    }
    for (const k of keys) {
      const nextKey = prefix ? prefix + '.' + k : k;
      const val = obj[k];
      if (val !== null && typeof val === 'object' && !Array.isArray(val) && depth < 4) {
        flattenForCsv(val, nextKey, depth + 1, out);
      } else {
        out[nextKey] = val;
      }
    }
    return out;
  }

  function findCsvSource(root) {
    if (Array.isArray(root)) return { rows: root, sourcePath: '$' };
    if (root && typeof root === 'object') {
      for (const k of Object.keys(root)) {
        const v = root[k];
        if (Array.isArray(v) && v.length > 0 && v.some(x => x && typeof x === 'object' && !Array.isArray(x))) {
          return { rows: v, sourcePath: formatPathSegment('$', k) };
        }
      }
      return { rows: [root], sourcePath: '$' };
    }
    return { rows: [{ value: root }], sourcePath: '$' };
  }

  function escapeCsvCell(raw, delimiter) {
    let s;
    if (raw === null || raw === undefined) s = '';
    else if (typeof raw === 'object') s = JSON.stringify(raw);
    else s = String(raw);
    if (s.includes('"') || s.includes('\n') || s.includes('\r') || s.includes(delimiter)) {
      return '"' + s.replaceAll('"', '""') + '"';
    }
    return s;
  }

  function jsonToCsv(root, options = {}) {
    const delimiter = options.delimiter === ';' ? ';' : options.delimiter === '\t' ? '\t' : ',';
    const flatten = options.flatten !== false;
    const { rows, sourcePath } = findCsvSource(root);
    const normalized = rows.map(item => {
      if (item !== null && typeof item === 'object' && !Array.isArray(item)) {
        return flatten ? flattenForCsv(item) : item;
      }
      return { value: item };
    });
    const colSet = new Set();
    for (const r of normalized) for (const k of Object.keys(r)) colSet.add(k);
    const cols = [...colSet];
    const header = cols.map(c => escapeCsvCell(c, delimiter)).join(delimiter);
    const body = normalized.map(r => cols.map(c => escapeCsvCell(r[c], delimiter)).join(delimiter));
    const csv = cols.length ? [header, ...body].join('\n') : '';
    return {
      csv,
      columns: cols,
      rowCount: normalized.length,
      colCount: cols.length,
      sourcePath
    };
  }

  function formatBytes(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
  }

  return {
    DEFAULT_SAMPLE,
    SAMPLE_CHIPS,
    analyzeJson,
    locateJsonError,
    formatJson,
    minifyJson,
    sortObjectKeys,
    tryQuickFixJson,
    queryJsonPath,
    formatPathSegment,
    jsonToTypeScript,
    jsonToYaml,
    jsonToCsv,
    formatBytes
  };
})();

if (typeof module !== 'undefined') module.exports = JsonForgeEngine;
