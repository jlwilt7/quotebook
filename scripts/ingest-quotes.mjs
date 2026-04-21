#!/usr/bin/env node
// Parse the 6 quote-book txt files and bulk-upsert them into the `quotes`
// table. Requires the Supabase service-role key (RLS policies let anon READ
// quotes but only service role can WRITE).
//
// Usage:
//   export SUPABASE_URL="https://YOUR-PROJECT-REF.supabase.co"
//   export SUPABASE_SERVICE_ROLE_KEY="eyJ..."
//   node scripts/ingest-quotes.mjs
//
// Flags:
//   --dry-run   parse + print stats without hitting Supabase
//   --wipe      delete existing quotes first (default: append/dedupe)
//   --file <p>  only process a single file (repeatable)

import { readFile, readdir } from 'node:fs/promises';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
// @supabase/supabase-js is imported lazily inside run() so --dry-run works
// with zero dependencies.

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = join(__dirname, '..');

// ── CLI args ─────────────────────────────────────────────────────────────────
const args = process.argv.slice(2);
const DRY_RUN = args.includes('--dry-run');
const WIPE    = args.includes('--wipe');
const onlyFiles = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--file' && args[i + 1]) { onlyFiles.push(args[i + 1]); i++; }
}

// ── Parser (mirrors Quote Book Game.html) ────────────────────────────────────
const BANNED_SPEAKERS = new Set([
  'Random','Other','Event','External','Some','Sone','Prego','Quote','Corrected','Context',
  'Dr','Mr','Mrs','Ms','Referring','Listening','Pretends','Standing','Asked','In','While','Re',
]);

function stripQuotes(s) {
  return (s || '').trim().replace(/^["'\u201C\u201D]+|["'\u201C\u201D]+$/g, '').trim();
}

function normalizeSpeaker(raw) {
  if (!raw) return null;
  let s = String(raw).trim();
  s = s.replace(/\([^)]*\)/g, '').trim();
  s = s.replace(/\s*\*[^*]*\*\s*/g, '').trim();
  s = s.replace(/\s+(to|about|at|regarding|referring|re:|talking|while|seeing|from)\s.+$/i, '').trim();
  s = s.replace(/[.,;:!?]+$/, '').trim();
  if (/^[A-Za-z]+'s\b/.test(s)) return null;
  const parts = s.split(/\s+/);
  let first = parts[0] || '';
  if (/'s$/.test(first)) return null;
  first = first.replace(/^[^A-Za-z]+|[^A-Za-z]+$/g, '');
  if (!first || first.length < 2) return null;
  if (/^\d/.test(first)) return null;
  const canonical = first.charAt(0).toUpperCase() + first.slice(1).toLowerCase();
  if (BANNED_SPEAKERS.has(canonical)) return null;
  return canonical;
}

function parseEntry(raw) {
  if (!raw) return null;
  const text = raw.replace(/[\u201C\u201D]/g, '"').replace(/[\u2018\u2019]/g, "'");
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  if (!lines.length) return null;

  if (/^quote book/i.test(lines[0])) return null;
  if (/^(event|external|corrected|context)\s*:/i.test(lines[0]) && lines.length === 1) return null;

  const last = lines[lines.length - 1];
  const dashAttr = last.match(/^[-–—]\s*(.+?)\s*$/);
  if (dashAttr && lines.length >= 2) {
    const quote = stripQuotes(lines.slice(0, -1).join(' '));
    const speaker = normalizeSpeaker(dashAttr[1]);
    if (quote && speaker) return { quote, speaker };
  }

  const joined = lines.join(' ').replace(/\s+/g, ' ').trim();

  let m = joined.match(/^"([^"]{5,})"\s*[-–—]?\s*([A-Za-z][^,()"]{1,40}?)\s*$/);
  if (m) {
    const speaker = normalizeSpeaker(m[2]);
    if (speaker) return { quote: m[1].trim(), speaker };
  }

  m = joined.match(/^([A-Za-z][A-Za-z'.\- ]{1,25}?)\s*:\s*"?(.{5,}?)"?\s*$/);
  if (m) {
    const speaker = normalizeSpeaker(m[1]);
    const quote = stripQuotes(m[2]);
    if (speaker && quote && quote.length >= 8) {
      if (!/:\s*"/.test(quote) && !(m[2].split(':').length > 2)) {
        return { quote, speaker };
      }
    }
  }

  m = joined.match(/^(.{8,}?)\s+[-–—]\s*([A-Za-z][A-Za-z'.\- ]{1,30}?)\s*$/);
  if (m) {
    const speaker = normalizeSpeaker(m[2]);
    if (speaker) return { quote: stripQuotes(m[1]), speaker };
  }

  return null;
}

function parseFile(text, source) {
  const rawEntries = text.split(/\n\s*\n+/);
  const entries = [];
  for (const e of rawEntries) {
    const lines = e.split('\n');
    let buf = [];
    const flush = () => { if (buf.join('').trim()) entries.push(buf.join('\n')); buf = []; };
    for (const line of lines) {
      if (buf.length > 0 && /^[A-Z][a-zA-Z]{1,14}(?:\s+[A-Z][a-zA-Z.]*)?\s*:\s*\S/.test(line.trim())) {
        flush();
      }
      buf.push(line);
    }
    flush();
  }
  const out = [];
  for (const e of entries) {
    const parsed = parseEntry(e);
    if (!parsed) continue;
    const q = parsed.quote.replace(/\s+/g, ' ').trim();
    if (q.length < 12 || q.length > 320) continue;
    if (!/[a-zA-Z]{3,}/.test(q)) continue;
    if (/\b[A-Z][a-z]+:\s*["']/.test(q)) continue;
    out.push({ text: q, speaker: parsed.speaker, source });
  }
  return out;
}

// ── Load files ───────────────────────────────────────────────────────────────
async function collectFiles() {
  if (onlyFiles.length) return onlyFiles.map(f => join(REPO_ROOT, f));
  const all = await readdir(REPO_ROOT);
  return all
    .filter(f => /quote.*book.*\.txt$/i.test(f) || /\.txt$/i.test(f) && /quote/i.test(f))
    .map(f => join(REPO_ROOT, f));
}

function cleanTitle(filename) {
  return basename(filename, '.txt').replace(/_\d{6,}.*$/, '').replace(/_/g, ' ').trim();
}

async function parseAll() {
  const files = await collectFiles();
  if (!files.length) throw new Error('no quote-book txt files found in ' + REPO_ROOT);

  const all = [];
  for (const f of files) {
    const text = await readFile(f, 'utf8');
    const parsed = parseFile(text, cleanTitle(f));
    console.log(`  ${basename(f)}: ${parsed.length} quotes`);
    all.push(...parsed);
  }

  // Dedupe on (speaker, text).
  const seen = new Set();
  const unique = [];
  for (const q of all) {
    const key = `${q.speaker}\u0000${q.text.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(q);
  }

  return { all, unique };
}

function summarize(rows) {
  const bySpeaker = new Map();
  for (const r of rows) bySpeaker.set(r.speaker, (bySpeaker.get(r.speaker) || 0) + 1);
  const top = [...bySpeaker.entries()].sort((a, b) => b[1] - a[1]);
  console.log(`\n  total unique: ${rows.length}`);
  console.log(`  speakers:     ${bySpeaker.size}`);
  console.log(`  eligible (≥3): ${top.filter(([, c]) => c >= 3).length}`);
  console.log('\n  top speakers:');
  for (const [s, c] of top.slice(0, 15)) {
    console.log(`    ${s.padEnd(14)} ${c}`);
  }
}

// ── Ingest ───────────────────────────────────────────────────────────────────
async function run() {
  console.log(`\n▸ Parsing quote books from ${REPO_ROOT}`);
  const { all, unique } = await parseAll();
  console.log(`  parsed: ${all.length} raw · ${unique.length} unique`);
  summarize(unique);

  if (DRY_RUN) {
    console.log('\n[dry-run] no DB writes.');
    return;
  }

  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error('\nMissing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY env var. Aborting.');
    process.exit(1);
  }

  const { createClient } = await import('@supabase/supabase-js');
  const supabase = createClient(url, key, { auth: { persistSession: false } });

  if (WIPE) {
    console.log('\n▸ Wiping existing quotes…');
    const { error } = await supabase.from('quotes').delete().gt('id', 0);
    if (error) throw error;
  }

  console.log(`\n▸ Inserting ${unique.length} quotes…`);
  const chunkSize = 500;
  let done = 0;
  for (let i = 0; i < unique.length; i += chunkSize) {
    const batch = unique.slice(i, i + chunkSize);
    const { error } = await supabase.from('quotes').insert(batch);
    if (error) throw error;
    done += batch.length;
    process.stdout.write(`  ${done}/${unique.length}\r`);
  }
  console.log(`\n  done — ${done} rows inserted.`);
}

run().catch(err => {
  console.error('\nFailed:', err.message || err);
  process.exit(1);
});
