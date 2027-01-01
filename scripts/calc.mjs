#!/usr/bin/env node
// bet-stats · 下注原文金额 / 号码分布 / 结算计算器
// 规则来源：下注单计算经验.md（第二版，2026-12 更新）
//
// 用法：
//   node calc.mjs [选项] [文件]
//   cat 下注日志.txt | node calc.mjs --json
//
// 选项：
//   --year 2026          生肖年份（默认 2026 马年）
//   --draw 38            开奖特码；多市场：--draw 澳门=38,香港=12
//   --fee 0.025          手续费率（默认 0，传入才结算）
//   --payout 47          特码赔率（默认 47）
//   --json               输出 JSON
//   --quiet              只输出合计与号码分布
//   -h, --help
//
// 输入按行读取；`=== 第N笔 ===` 会被识别为分组标题。

import { readFileSync } from 'node:fs';
import { argv } from 'node:process';

const ZODIAC = ['鼠', '牛', '虎', '兔', '龙', '蛇', '马', '羊', '猴', '鸡', '狗', '猪'];
const ZODIAC_SET = new Set(ZODIAC);
const ZODIAC_RE = new RegExp(`[${ZODIAC.join('')}]`);

const WAVE = {
  红: [1, 2, 7, 8, 12, 13, 18, 19, 23, 24, 29, 30, 34, 35, 40, 45, 46],
  蓝: [3, 4, 9, 10, 14, 15, 20, 25, 26, 31, 36, 37, 41, 42, 47, 48],
  绿: [5, 6, 11, 16, 17, 21, 22, 27, 28, 32, 33, 38, 39, 43, 44, 49],
};

const ELEMENT = {
  金: [4, 5, 12, 13, 26, 27, 34, 35, 42, 43],
  木: [8, 9, 16, 17, 24, 25, 38, 39, 46, 47],
  水: [1, 14, 15, 22, 23, 30, 31, 44, 45],
  火: [2, 3, 10, 11, 18, 19, 32, 33, 40, 41, 48, 49],
  土: [6, 7, 20, 21, 28, 29, 36, 37],
};

const CFG = {
  year: 2026,
  draw: null,
  fee: null,
  payout: 47,
  json: false,
  quiet: false,
};

function usage() {
  console.log(`用法: node calc.mjs [选项] [文件]

选项:
  --year 2026       生肖年份（默认 2026 马年）
  --draw 38         开奖特码；多市场: --draw 澳门=38,香港=12
  --fee 0.025       手续费率（默认 0，不结算）
  --payout 47       特码赔率（默认 47）
  --json            输出 JSON
  --quiet           只输出合计与号码分布
  -h, --help

输入按行读取；=== 第N笔 === 作为分组标题。`);
}

function parseArgs() {
  const args = argv.slice(2);
  const files = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '-h' || a === '--help') { usage(); process.exit(0); }
    else if (a === '--json') CFG.json = true;
    else if (a === '--quiet') CFG.quiet = true;
    else if (a === '--year') CFG.year = Number(args[++i]);
    else if (a.startsWith('--year=')) CFG.year = Number(a.slice(7));
    else if (a === '--draw') CFG.draw = args[++i];
    else if (a.startsWith('--draw=')) CFG.draw = a.slice(7);
    else if (a === '--fee') CFG.fee = Number(args[++i]);
    else if (a.startsWith('--fee=')) CFG.fee = Number(a.slice(6));
    else if (a === '--payout') CFG.payout = Number(args[++i]);
    else if (a.startsWith('--payout=')) CFG.payout = Number(a.slice(9));
    else if (a === '-') files.push('-');
    else if (a.startsWith('-')) { console.error(`未知选项: ${a}`); process.exit(2); }
    else files.push(a);
  }
  if (!Number.isInteger(CFG.year)) { console.error('--year 需要整数'); process.exit(2); }
  return files;
}

// ---------------------------------------------------------------- 号码集合

function buildSets(year) {
  const yearIdx = ((year - 2020) % 12 + 12) % 12; // 0=鼠, 2026=马
  const zodiacNumbers = {};
  for (const z of ZODIAC) zodiacNumbers[z] = [];
  for (let n = 1; n <= 49; n++) {
    const zi = (yearIdx - (n - 1)) % 12;
    zodiacNumbers[ZODIAC[(zi + 12) % 12]].push(n);
  }
  const union = (zodiacs) => [...new Set(zodiacs.flatMap((z) => zodiacNumbers[z]))].sort((a, b) => a - b);
  const digitSum = (n) => String(n).split('').reduce((a, b) => a + Number(b), 0);

  const sets = {
    zodiacNumbers,
    红波: [...WAVE.红],
    蓝波: [...WAVE.蓝],
    绿波: [...WAVE.绿],
    金: [...ELEMENT.金],
    木: [...ELEMENT.木],
    水: [...ELEMENT.水],
    火: [...ELEMENT.火],
    土: [...ELEMENT.土],
    家肖: union(['羊', '鸡', '猪', '牛', '马', '狗']),
    野兽: union(['鼠', '虎', '兔', '龙', '蛇', '猴']),
    大: Array.from({ length: 25 }, (_, i) => 25 + i),
    小: Array.from({ length: 24 }, (_, i) => 1 + i),
    单: Array.from({ length: 49 }, (_, i) => i + 1).filter((n) => n % 2 === 1),
    双: Array.from({ length: 49 }, (_, i) => i + 1).filter((n) => n % 2 === 0),
  };
  // 合单/合双：手册明确「定义不唯一」。这里按「各位数字之和」的奇偶实现。
  for (const w of ['红', '蓝', '绿']) {
    for (const parity of ['单', '双']) {
      sets[w + parity] = WAVE[w].filter((n) => (parity === '单' ? n % 2 === 1 : n % 2 === 0));
    }
  }
  sets.合单 = [];
  sets.合双 = [];
  for (let n = 1; n <= 49; n++) (digitSum(n) % 2 ? sets.合单 : sets.合双).push(n);
  // 大小 × 单双 交集玩法
  for (const size of ['大', '小']) {
    for (const parity of ['单', '双']) {
      const key = size + parity;
      sets[key] = sets[size].filter((n) => (parity === '单' ? n % 2 === 1 : n % 2 === 0));
    }
  }
  return sets;
}

let SETS = buildSets(CFG.year);

function headSet(digit) {
  const out = [];
  for (let n = 1; n <= 49; n++) if (Math.floor(n / 10) === digit) out.push(n);
  return out;
}
function tailSet(digit) {
  const out = [];
  for (let n = 1; n <= 49; n++) if (n % 10 === digit) out.push(n);
  return out;
}

// ---------------------------------------------------------------- 预处理

function normalizeMarket(m) {
  if (!m) return null;
  const t = String(m).trim();
  const hit = t.match(/^(新澳门|老澳门|澳门|香港|澳|港)/u);
  if (!hit) return t;
  return hit[1].includes('澳') ? '澳门' : '香港';
}

const CN_DIGIT = { 零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
const CN_UNIT = { 十: 10, 百: 100, 千: 1000, 万: 10000 };

function chineseToNumber(s) {
  if (!s) return NaN;
  if (/^[零一二三四五六七八九两]+$/.test(s)) {
    let v = 0;
    for (const c of s) v = v * 10 + CN_DIGIT[c];
    return v;
  }
  let total = 0;
  let section = 0;
  let number = 0;
  for (const ch of s) {
    if (ch in CN_DIGIT) {
      number = CN_DIGIT[ch];
    } else if (ch === '万') {
      section = (section + number) * 10000;
      total += section;
      section = 0;
      number = 0;
    } else {
      const unit = CN_UNIT[ch];
      if (unit === undefined) return NaN;
      if (unit === 10) section += (number || 1) * 10;
      else section += (number || 1) * unit;
      number = 0;
    }
  }
  return total + section + number;
}

function preprocess(raw, ctx) {
  let s = String(raw).normalize('NFKC');
  s = s.replace(/免/g, '兔');
  s = s.replace(/兰/g, '蓝');

  // 备注里的「合计 70」→ 记录，并剔除，不参与计算
  s = s.replace(/[（(]\s*(?:合计|总计|合共)\s*[:：]?\s*(\d+(?:\.\d+)?)\s*[）)]/g, (_, d) => {
    ctx.declaredTotal = Number(d);
    return ' ';
  });
  s = s.replace(/(?:合计|总计|合共)\s*[:：]?\s*(\d+(?:\.\d+)?)/g, (_, d) => {
    ctx.declaredTotal = Number(d);
    return ' ';
  });
  let market = null;
  // 括号里的市场名：蛇各数35(香港) / 蛇各数100（澳门）
  s = s.replace(/[（(]\s*(新澳门|老澳门|澳门|香港|澳|港)(?:六合彩)?\s*[）)]/g, (_, x) => {
    if (!market) market = x;
    return ' ';
  });
  s = s.replace(/[（(][^）)]*[）)]/g, ' ');
  s = s.replace(/小计\s*[:：]?\s*\d+(?:\.\d+)?\s*(?:[元块米圆斤蚊钱])?/g, ' ');

  s = s.replace(/^\s*门(?=\d)/, ' ');

  // 市场名（澳门 / 香港）只认行首或行尾
  let m = s.match(/(?:新澳门|老澳门|澳门|香港|澳|港)(?:六合彩)?\s*$/u);
  if (m) { market = m[0].replace(/(?:六合彩)\s*$/u, '').trim() || m[0].trim(); s = s.slice(0, m.index); }
  m = s.match(/^\s*(?:新澳门|老澳门|澳门|香港|澳|港)(?:六合彩)?\s*[:：-]?\s*/u);
  if (m) {
    if (!market) market = m[0].trim();
    s = s.slice(m[0].length);
  }
  ctx.market = market;

  s = s.replace(/[¥￥]/g, '§');
  s = s.replace(/、/g, ',');
  s = s.replace(/[；;]/g, ',');
  s = s.replace(/[。．]/g, '.');
  s = s.replace(/[！!]/g, ' ');
  s = s.replace(/[～~]/g, '-');
  s = s.replace(/[—–]/g, '-');
  s = s.replace(/…/g, ',');

  // 生肖连接符「牛一80」、数字连接符「25一10」
  s = s.replace(/(\d)\s*一\s*(\d)/g, '$1-$2');
  s = s.replace(/([鼠牛虎兔龙蛇马羊猴鸡狗猪])\s*一\s*(?=\d|[零一二三四五六七八九十百千万两])/g, '$1-');
  s = s.replace(/([鼠牛虎兔龙蛇马羊猴鸡狗猪])\s*一\s*(?=[鼠牛虎兔龙蛇马羊猴鸡狗猪])/g, '$1,');

  // 「一个 / 每码 / 每个数」= 各数
  s = s.replace(/每个号码|每个号|每个数|每码|每号|一个数字|一个数|一个块|一个号码|一个号|每个|个数|一个/g, '各数');
  s = s.replace(/各各/g, '各');
  s = s.replace(/包肖/g, '各');
  s = s.replace(/各肖/g, '各');
  s = s.replace(/各码/g, '各数');
  s = s.replace(/各号/g, '各数');
  s = s.replace(/各下(?=\d)/g, '各');
  s = s.replace(/包\s*(?=\d|[零一二三四五六七八九十百千万两])/g, '各');
  s = s.replace(/包(?=[单双大小红蓝绿合家野])/g, '');
  s = s.replace(/各各/g, '各');

  s = s.replace(/五行/g, ' ');
  // 手册明确提到的手写错别字；只收确定无歧义的
  s = s.replace(/免/g, '兔');
  s = s.replace(/合数单/g, '合单');
  s = s.replace(/合数双/g, '合双');
  // 「猴子」= 猴；只处理常见带「子」的生肖写法
  s = s.replace(/猴子/g, '猴');
  // 33买50 → 33-50；37加10元 → 37-10元。其余「买」仍作噪声去掉
  s = s.replace(/(\d)\s*买\s*(?=\d)/g, '$1-');
  s = s.replace(/(\d)\s*加\s*(?=\d)/g, '$1-');
  s = s.replace(/(\d)\s*个\s*(?=[零一二三四五六七八九十百千万两])/g, '$1各');
  s = s.replace(/买/g, '');

  // N岁M / N号M
  s = s.replace(/(\d)\s*[岁號号]\s*(?=\d)/g, '$1-');
  s = s.replace(/[岁號号]/g, ' ');

  // 「37三十元」→「37-三十元」：数字后面紧跟中文金额，先断开
  s = s.replace(/(\d)(?=[零一二三四五六七八九十百千万两]+(?:[元块米圆斤蚊钱]|$|[,.\s]))/g, '$1-');

  // 中文数字 → 阿拉伯数字
  s = s.replace(/[零一二三四五六七八九十百千万两]+/g, (x) => {
    const n = chineseToNumber(x);
    return Number.isNaN(n) ? x : String(n);
  });

  // 4 位数挤压：3839 → 38,39（两侧是分隔符，且后面不是金额单位）
  s = s.replace(/(?<!\d)(\d{2})(\d{2})(?!\d)(?![元块米圆斤蚊钱])/g, (match, a, b, offset, str) => {
    const x = Number(a);
    const y = Number(b);
    if (x < 1 || x > 49 || y < 1 || y > 49) return match;
    const prev = offset === 0 ? '' : str[offset - 1];
    const next = str[offset + match.length] ?? '';
    if (prev && !/[,.\s;:]/.test(prev)) return match;
    if (next && !/[,.\s;:]/.test(next) && next !== '各') return match;
    return `${a},${b}`;
  });

  // 25:10 / N：M → N-M
  s = s.replace(/(\d)\s*:\s*(?=\d)/g, '$1-');

  // 27.5元 / 25，10元 → 27-5元 / 25-10元
  s = s.replace(/(\d{1,2})\s*[.,:]\s*(\d{1,3})\s*(?=[元块米圆斤蚊钱])/g, '$1-$2');

  // 金额单位 → 分句边界
  s = s.replace(/[元块米圆斤蚊钱]/g, '§');

  // 其余点号只做分隔
  s = s.replace(/\./g, ',');

  // 逗号分隔的「N-M」单对（无金额单位）各自成句，避免被并成一张号码表
  s = s.split('§').map((part) => part.split(',').map((seg) => (
    /^\s*(?:[鼠牛虎兔龙蛇马羊猴鸡狗猪]|\d+)\s*-\s*\d+\s*$/.test(seg) ? `${seg}§` : seg
  )).join(',')).join('§');

  // 清理：去掉明显噪声
  s = s.replace(/[【】\[\]{}「」『』"'“”‘’]/g, ' ');
  s = s.replace(/§+/g, '§');
  s = s.replace(/[,\s]+/g, (x) => (x.includes('§') ? x.replace(/[,\s]/g, '') : ','));

  return s.trim();
}

// ---------------------------------------------------------------- 词法 / 语法

const TOKEN_RE = new RegExp(
  [
    '各数', '各', '家肖', '野兽', '合单', '合双',
    '大单', '小单', '大双', '小双',
    '[红蓝绿][单双]',
    '[红蓝绿]{1,3}波',
    '[鼠牛虎兔龙蛇马羊猴鸡狗猪]',
    '[金木水火土]',
    '[单双大小]',
    '\\d+',
    '-',
    '头', '尾',
    '[,.:;()\\/+和及与]',
    '\\s+',
    '.',
  ].join('|'),
  'gu'
);

function tokenize(line) {
  const tokens = [];
  for (const m of line.matchAll(TOKEN_RE)) {
    const raw = m[0];
    const start = m.index;
    const end = start + raw.length;
    if (/^\s+$/.test(raw)) continue;
    if (/^[,.:;()/+和及与]$/.test(raw)) {
      tokens.push({ type: 'sep', raw, start, end });
    } else if (raw === '各' || raw === '各数') {
      tokens.push({ type: 'mod', raw, value: raw === '各数' ? 'perCode' : 'perId', start, end });
    } else if (raw === '-') {
      tokens.push({ type: 'dash', raw, start, end });
    } else if (raw === '头') {
      tokens.push({ type: 'head', raw, start, end });
    } else if (raw === '尾') {
      tokens.push({ type: 'tail', raw, start, end });
    } else if (ZODIAC_SET.has(raw)) {
      tokens.push({ type: 'zodiac', raw, value: raw, start, end });
    } else if (/^[红蓝绿][单双]$/.test(raw)) {
      tokens.push({ type: 'attr', raw, value: raw, start, end });
    } else if (/^[红蓝绿]{1,3}波$/.test(raw)) {
      tokens.push({ type: 'wave', raw, value: [...raw.slice(0, -1)], start, end });
    } else if (['家肖', '野兽', '大', '小', '单', '双', '合单', '合双', '大单', '小单', '大双', '小双'].includes(raw)) {
      tokens.push({ type: 'attr', raw, value: raw, start, end });
    } else if ('金木水火土'.includes(raw) && raw.length === 1) {
      tokens.push({ type: 'element', raw, value: raw, start, end });
    } else if (/^\d+$/.test(raw)) {
      tokens.push({ type: 'num', raw, value: Number(raw), start, end });
    } else {
      tokens.push({ type: 'unknown', raw, start, end });
    }
  }
  return tokens;
}

function isTargetLike(tok) {
  return ['num', 'zodiac', 'wave', 'attr', 'element', 'head', 'tail'].includes(tok.type);
}

function makeTarget(tok, ctx) {
  switch (tok.type) {
    case 'num':
      if (tok.value < 1 || tok.value > 49) {
        ctx.warnings.push(`号码超出 01–49：${tok.raw}`);
        return null;
      }
      return { kind: 'number', label: tok.raw, numbers: [tok.value] };
    case 'zodiac':
      return { kind: 'zodiac', label: tok.value, numbers: SETS.zodiacNumbers[tok.value] };
    case 'wave': {
      const chars = tok.value;
      const numbers = [...new Set(chars.flatMap((c) => WAVE[c]))].sort((a, b) => a - b);
      return { kind: 'wave', label: tok.raw, numbers };
    }
    case 'element':
      return { kind: 'element', label: tok.value, numbers: SETS[tok.value] };
    case 'attr': {
      if (tok.value === '合单' || tok.value === '合双') {
        ctx.warnings.push(`「${tok.value}」定义不唯一：暂按各位数字之和的奇偶计算，请与群规确认`);
      }
      return { kind: 'attr', label: tok.value, numbers: SETS[tok.value] };
    }
    default:
      return null;
  }
}

// 把 token 区间转换成投注目标（处理 N头 / N尾）
function targetsFromTokens(tokens, ctx) {
  const targets = [];
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok.type === 'sep' || tok.type === 'dash' || tok.type === 'unknown') {
      if (tok.type === 'unknown') ctx.warnings.push(`未识别字符「${tok.raw}」`);
      continue;
    }
    if (tok.type === 'mod') continue;
    if (tok.type === 'num') {
      const next = tokens[i + 1];
      if (next && (next.type === 'head' || next.type === 'tail')) {
        if (tok.value < 0 || tok.value > 9) {
          ctx.warnings.push(`${tok.raw}${next.raw} 头尾号无效`);
        } else {
          const nums = next.type === 'head' ? headSet(tok.value) : tailSet(tok.value);
          targets.push({ kind: next.type, label: `${tok.raw}${next.raw}`, numbers: nums });
        }
        i++;
        continue;
      }
    }
    const t = makeTarget(tok, ctx);
    if (t) targets.push(t);
  }
  return targets;
}

function nextNonSep(tokens, from) {
  for (let i = from; i < tokens.length; i++) {
    if (tokens[i].type !== 'sep') return i;
  }
  return -1;
}

// 解析一个「分句」（已经按金额单位切开，但可能包含多组）
function parsePart(tokens, ctx) {
  const clauses = [];
  let targets = [];
  let mode = null;
  let i = 0;

  const pushClause = (amount, opts = {}) => {
    if (!Number.isFinite(amount)) return;
    clauses.push({
      targets,
      mode: mode || 'perId',
      amount,
      ...opts,
    });
    targets = [];
    mode = null;
  };

  while (i < tokens.length) {
    const tok = tokens[i];
    if (tok.type === 'sep' || tok.type === 'dash') { i++; continue; }
    if (tok.type === 'unknown') {
      ctx.warnings.push(`未识别字符「${tok.raw}」`);
      i++;
      continue;
    }

    if (tok.type === 'mod') {
      mode = tok.value;
      i++;
      const j = nextNonSep(tokens, i);
      if (j !== -1 && tokens[j].type === 'num') {
        // 如果前面还没有任何目标，「各10元.07.06」这类倒装写法无法安全推断
        if (targets.length === 0) {
          ctx.warnings.push(`「${tok.raw}${tokens[j].raw}」前面没有投注目标`);
        }
        pushClause(tokens[j].value);
        i = j + 1;
      } else {
        ctx.warnings.push('「各」后面缺少金额');
      }
      continue;
    }

    if (tok.type === 'num') {
      const j = nextNonSep(tokens, i + 1);
      // N头 / N尾
      if (j !== -1 && (tokens[j].type === 'head' || tokens[j].type === 'tail')) {
        targets.push({
          kind: tokens[j].type,
          label: `${tok.raw}${tokens[j].raw}`,
          numbers: tokens[j].type === 'head' ? headSet(tok.value) : tailSet(tok.value),
        });
        i = j + 1;
        continue;
      }
      // 数字后面直接粘着生肖/属性：这个数字更可能是上一组的金额，例如「牛90马80」
      if (targets.length > 0 && tokens[i + 1] && isTargetLike(tokens[i + 1]) && tok.end === tokens[i + 1].start) {
        pushClause(tok.value);
        i++;
        continue;
      }
      // 超过 49 的数字不可能是号码，只能当金额
      if (targets.length > 0 && tok.value > 49) {
        pushClause(tok.value);
        i++;
        continue;
      }
      // 「牛90,马80」：数字后面（隔着标点也算）又出现生肖/属性，并且后面还有金额
      if (
        targets.length > 0 &&
        j !== -1 &&
        ['zodiac', 'wave', 'attr', 'element'].includes(tokens[j].type) &&
        tokens.slice(j + 1).some((x) => x.type === 'num')
      ) {
        pushClause(tok.value);
        i++;
        continue;
      }
      // 后面紧跟「各」：这是号码目标，不是金额
      if (j !== -1 && tokens[j].type === 'mod') {
        targets.push({ kind: 'number', label: tok.raw, numbers: [tok.value] });
        i++;
        continue;
      }
      // 后面没有内容：作为本组金额
      if (j === -1) {
        if (targets.length === 0) ctx.warnings.push(`只有号码 ${tok.raw}，没有金额`);
        pushClause(tok.value);
        i++;
        continue;
      }
      // 其它情况：当作号码目标
      targets.push({ kind: 'number', label: tok.raw, numbers: [tok.value] });
      i++;
      continue;
    }

    // 生肖 / 波色 / 五行 / 属性
    const t = makeTarget(tok, ctx);
    if (t) targets.push(t);
    i++;
  }

  if (targets.length > 0) {
    ctx.warnings.push('有投注目标但缺少金额');
  }
  return clauses;
}

function parseLine(raw, lineNo) {
  const ctx = { warnings: [], declaredTotal: null, market: null };
  const prepared = preprocess(raw, ctx);
  const parts = prepared.split('§').map((p) => p.trim()).filter(Boolean);
  const clauses = [];
  for (const part of parts) {
    const tokens = tokenize(part);
    // 检查直接相邻的「大/小 + 单/双」组合，手册未定义
    for (let i = 0; i < tokens.length - 1; i++) {
      const a = tokens[i];
      const b = tokens[i + 1];
      if (a.type === 'attr' && b.type === 'attr' && a.end === b.start) {
        const pair = a.raw + b.raw;
        if (/^(大|小)(单|双)$/.test(pair) || /^[红蓝绿](单|双)$/.test(pair)) {
          ctx.warnings.push(`「${pair}」可能是交集玩法，手册未定义，当前按两个独立目标计入`);
        }
      }
    }
    for (const clause of parsePart(tokens, ctx)) clauses.push(clause);
  }

  // 计算
  const stake = new Array(50).fill(0);
  let total = 0;
  const clauseDetails = [];
  for (const clause of clauses) {
    if (clause.targets.length === 0) {
      clauseDetails.push({ ...summarizeClause(clause), total: 0 });
      continue;
    }
    let clauseTotal = 0;
    const partsDetail = [];
    for (const target of clause.targets) {
      const size = target.numbers.length;
      if (clause.mode === 'perCode') {
        const each = clause.amount;
        for (const n of target.numbers) stake[n] += each;
        clauseTotal += each * size;
        partsDetail.push({ label: target.label, mode: '各数', each, size, total: each * size });
      } else {
        const each = size > 0 ? clause.amount / size : 0;
        for (const n of target.numbers) stake[n] += each;
        clauseTotal += clause.amount;
        partsDetail.push({ label: target.label, mode: '各', each, size, total: clause.amount });
      }
    }
    total += clauseTotal;
    clauseDetails.push({ ...summarizeClause(clause), total: clauseTotal, parts: partsDetail });
  }

  return {
    lineNo,
    raw,
    market: ctx.market,
    prepared,
    amount: total,
    clauses: clauseDetails,
    stake,
    warnings: ctx.warnings,
    declaredTotal: ctx.declaredTotal,
  };
}

function summarizeClause(clause) {
  return {
    amount: clause.amount,
    mode: clause.mode,
    labels: clause.targets.map((t) => t.label),
  };
}

// ---------------------------------------------------------------- 输出

function fmt(n, digits = 4) {
  if (!Number.isFinite(n)) return String(n);
  const s = n.toFixed(digits).replace(/\.?0+$/, '');
  return s === '-0' ? '0' : s;
}

function money(n) {
  return fmt(n, 4);
}

function parseDrawArg(arg) {
  const map = new Map();
  if (!arg) return map;
  if (/^\d+$/.test(String(arg).trim())) {
    map.set('__all__', Number(arg));
    return map;
  }
  for (const piece of String(arg).split(',')) {
    const [k, v] = piece.split('=');
    if (v === undefined) {
      map.set('__all__', Number(k));
    } else {
      map.set(normalizeMarket(k.trim()) || k.trim(), Number(v));
    }
  }
  return map;
}

function danglingNumberTail(raw) {
  if (/^=+/.test(raw)) return false;
  const units = [...raw.matchAll(/[元块米圆斤蚊钱¥￥]/g)];
  const tail = units.length ? raw.slice(units[units.length - 1].index + 1) : raw;
  if (/各/.test(tail)) return false;
  const cleanTail = tail.replace(/^[\s.,。、，:：-]+/, '');
  if (/^(?:[鼠牛虎兔龙蛇马羊猴鸡狗猪]|\d+)\s*[-一]\s*\d+$/.test(cleanTail)) return false;
  // 已是完整投注：生肖+金额 / 包某玩法+金额 / 包含连接符的对照注单
  if (/[鼠牛虎兔龙蛇马羊猴鸡狗猪]\s*[一-]?\s*\d/.test(raw)) return false;
  if (/包[单双大小红蓝绿合]/.test(raw)) return false;
  if (/\d\s*一\s*\d/.test(raw)) return false;
  return /\d/.test(tail) && /\d\s*[.,。、]?\s*$/.test(raw);
}

function continuationLine(raw) {
  if (!raw || !raw.trim() || /^=+/.test(raw)) return false;
  return /^\s*[‘'"']?\s*\d/.test(raw) && /各/.test(raw);
}

function isNumberListLine(raw) {
  if (!raw || !raw.trim() || /^=+/.test(raw)) return false;
  let t = raw.normalize('NFKC').trim();
  t = t.replace(/[（(][^）)]*[）)]/g, ' ');
  t = t.replace(/^(?:新澳门|老澳门|澳门|香港|澳|港)(?:六合彩)?\s*/, '');
  t = t.replace(/(?:新澳门|老澳门|澳门|香港|澳|港)(?:六合彩)?\s*$/, '');
  return /^\d{1,2}(?:\s*[.,、，\-/]\s*\d{1,2})*\s*[.,。、，]?$/.test(t);
}

function leadingEachAmount(raw) {
  return /^(?:各数|各)\s*\d/.test(String(raw).normalize('NFKC').trim());
}

function analyzeFile(text) {
  const lines = text.split(/\r?\n/);
  const sections = [];
  let current = { title: null, lines: [], market: null };
  sections.push(current);
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    if (!raw.trim()) continue;
    const m = raw.match(/^=+\s*第\s*(\d+)\s*笔.*=+$/u);
    if (m) {
      if (current.lines.length === 0 && current.title === null) {
        current.title = `第${m[1]}笔`;
      } else {
        current = { title: `第${m[1]}笔`, lines: [], market: null };
        sections.push(current);
      }
      continue;
    }
    // 单独一行的市场名（如消息开头的「香港」）对该笔后续未标注行生效
    const solo = raw.normalize('NFKC').trim();
    if (/^(?:新澳门|老澳门|澳门|香港|澳|港)(?:六合彩)?$/.test(solo)) {
      current.market = normalizeMarket(solo);
      continue;
    }
    // 「澳351」这类期号标题不是下注
    if (/^(?:新澳门|老澳门|澳门|香港|澳|港)(?:六合彩)?\s*\d+\s*(?:期)?$/.test(raw.normalize('NFKC').trim())) continue;
    let merged = raw;
    if (isNumberListLine(raw)) {
      let j = i + 1;
      const extra = [];
      while (j < lines.length && isNumberListLine(lines[j])) { extra.push(lines[j]); j++; }
      if (j < lines.length && leadingEachAmount(lines[j])) {
        merged = [raw, ...extra, lines[j]].join(' ');
        i = j;
      } else if (danglingNumberTail(raw) && i + 1 < lines.length && continuationLine(lines[i + 1])) {
        merged = `${raw} ${lines[i + 1]}`;
        i++;
      }
    } else if (danglingNumberTail(raw) && i + 1 < lines.length && continuationLine(lines[i + 1])) {
      merged = `${raw} ${lines[i + 1]}`;
      i++;
    }
    const result = parseLine(merged, i + 1);
    if (!result.market && current.market) result.market = current.market;
    current.lines.push(result);
  }
  // 删除开头空组
  const filtered = sections.filter((s) => s.lines.length > 0 || s.title);
  return filtered;
}

function main() {
  const files = parseArgs();
  let text;
  if (files.length === 0) {
    text = readFileSync(0, 'utf8');
  } else {
    text = files.map((f) => (f === '-' ? readFileSync(0, 'utf8') : readFileSync(f, 'utf8'))).join('\n');
  }

  // 先扫描所有行确定年份/市场并构建集合
  SETS = buildSets(CFG.year);
  const sections = analyzeFile(text);
  const allLines = sections.flatMap((s) => s.lines);
  const draws = parseDrawArg(CFG.draw);

  // 分组（市场）
  const groups = new Map();
  for (const sec of sections) {
    for (const line of sec.lines) {
      const key = normalizeMarket(line.market) || '澳门';
      if (!groups.has(key)) groups.set(key, { market: key, lines: [], stake: new Array(50).fill(0), total: 0, warnings: [] });
      const g = groups.get(key);
      g.lines.push({ section: sec.title, ...line });
      g.total += line.amount;
      for (let n = 1; n <= 49; n++) g.stake[n] += line.stake[n];
      for (const w of line.warnings) g.warnings.push({ lineNo: line.lineNo, w });
    }
  }

  const result = {
    year: CFG.year,
    feeRate: CFG.fee,
    payoutRate: CFG.payout,
    total: allLines.reduce((a, l) => a + l.amount, 0),
    lines: allLines.map((l) => ({
      lineNo: l.lineNo,
      raw: l.raw,
      market: l.market,
      amount: l.amount,
      warnings: l.warnings,
      declaredTotal: l.declaredTotal,
      clauses: l.clauses,
    })),
    groups: [...groups.values()].map((g) => ({
      market: g.market,
      total: g.total,
      stake: g.stake.slice(1),
      warnings: g.warnings,
    })),
    sections: sections.map((s) => ({
      title: s.title,
      total: s.lines.reduce((a, l) => a + l.amount, 0),
    })),
  };

  // 为每个市场附带结算
  for (const g of result.groups) {
    const draw = draws.get(g.market) ?? draws.get('__all__') ?? null;
    if (draw === null) continue;
    const stake = g.stake[draw - 1] ?? 0;
    const payout = stake * CFG.payout;
    const fee = CFG.fee === null ? 0 : Math.round(g.total * CFG.fee);
    g.settlement = {
      draw,
      stake,
      payout,
      fee,
      net: g.total - fee - payout,
    };
  }

  if (CFG.json) {
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  // 人类可读
  const out = [];
  out.push(`年份: ${CFG.year}  ${CFG.year} 年生肖表`);
  for (const sec of sections) {
    if (sec.title) out.push(`\n【${sec.title}】`);
    if (!CFG.quiet) {
      for (const l of sec.lines) {
        const flags = l.warnings.length ? `  ⚠ ${l.warnings.join('；')}` : '';
        out.push(`  ${money(l.amount)}\t${l.raw}${flags}`);
        if (l.declaredTotal !== null) {
          const diff = l.amount - l.declaredTotal;
          out.push(`    （原文合计 ${l.declaredTotal}，计算差 ${diff >= 0 ? '+' : ''}${fmt(diff)}）`);
        }
        for (const c of l.clauses) {
          if (c.total === 0) continue;
          const mode = c.mode === 'perCode' ? '各数' : '各';
          out.push(`    = ${c.labels.join('、')} ${mode}${c.amount} → ${money(c.total)}`);
        }
      }
    }
    out.push(`  小计: ${money(sec.lines.reduce((a, l) => a + l.amount, 0))}`);
  }

  out.push(`\n合计: ${money(result.total)}`);

  for (const g of result.groups) {
    const label = g.market || '未标注市场';
    out.push(`\n【${label}】`);
    out.push(`本金: ${money(g.total)}`);
    if (g.warnings.length) {
      for (const w of g.warnings) out.push(`  ⚠ 第${w.lineNo}行: ${w.w}`);
    }
    // 只显示有金额的号码
    const active = [];
    for (let n = 1; n <= 49; n++) if (Math.abs(g.stake[n - 1]) > 1e-9) active.push(`${String(n).padStart(2, '0')}=${money(g.stake[n - 1])}`);
    out.push(`号码分布: ${active.length ? active.join('  ') : '（无）'}`);
    if (g.settlement) {
      const s = g.settlement;
      out.push(`结算: 开奖 ${String(s.draw).padStart(2, '0')}，押中 ${money(s.stake)}，赔付 ${money(s.payout)}，手续费 ${money(s.fee)}，结算 ${money(s.net)}`);
    }
  }

  console.log(out.join('\n'));
}

main();
