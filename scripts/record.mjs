#!/usr/bin/env node
// bet-stats · 把收到的下注原文追加到日志（铁律：先落盘，再计算）
// 用法：
//   node record.mjs [--log 文件] [--text "原文"] [--label 备注]
//   echo "猪牛各肖100" | node record.mjs
// 不传 --log 时使用当前目录的「下注日志.txt」。--text 可多次传，会拼成多行。
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

function parseArgs(argv) {
  const out = { log: '下注日志.txt', texts: [], label: '' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--log') out.log = argv[++i];
    else if (a.startsWith('--log=')) out.log = a.slice(6);
    else if (a === '--text') out.texts.push(argv[++i]);
    else if (a.startsWith('--text=')) out.texts.push(a.slice(7));
    else if (a === '--label') out.label = argv[++i];
    else if (a.startsWith('--label=')) out.label = a.slice(8);
    else if (a === '-h' || a === '--help') {
      console.log('用法: node record.mjs [--log 文件] [--text 原文] [--label 备注]');
      process.exit(0);
    } else {
      out.texts.push(a);
    }
  }
  return out;
}

const opts = parseArgs(process.argv.slice(2));
let text = opts.texts.length ? opts.texts.join('\n') : readFileSync(0, 'utf8');
text = text.replace(/\r\n/g, '\n').trim();
if (!text) {
  console.error('没有收到下注原文');
  process.exit(1);
}

const logPath = resolve(opts.log);
const dir = dirname(logPath);
if (!existsSync(dir)) mkdirSync(dir, { recursive: true });

const prior = existsSync(logPath) ? readFileSync(logPath, 'utf8') : '';
const count = (prior.match(/^=+\s*第\s*\d+\s*笔/gmu) || []).length;
const n = count + 1;

const now = new Date();
const pad = (x) => String(x).padStart(2, '0');
const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
const header = `=== 第${n}笔 ${stamp}${opts.label ? ` ${opts.label}` : ''} ===`;

const prefix = prior && !prior.endsWith('\n') ? '\n' : '';
appendFileSync(logPath, `${prefix}${header}\n${text}\n\n`, 'utf8');

console.log(header);
console.log(`已写入: ${logPath}`);
