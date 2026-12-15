#!/usr/bin/env node
// write-docx.js — applies draft.json changes to a copy of the original .docx
// Usage: node scripts/write-docx.js "<original .docx path>"

'use strict';
const AdmZip = require('adm-zip');
const fs = require('fs');
const path = require('path');

const [,, docxPath] = process.argv;
if (!docxPath) { console.error('Usage: node scripts/write-docx.js "<docx path>"'); process.exit(1); }

const SESSION = path.join(__dirname, '..', '.feedback-session');
const draftPath = path.join(SESSION, 'draft.json');

if (!fs.existsSync(draftPath)) { console.error('No draft.json found.'); process.exit(1); }

const draft = JSON.parse(fs.readFileSync(draftPath, 'utf8'));
const changes = draft.changes || [];
const closingLine = draft.closing || '';

// Determine copy path
const dir = path.dirname(docxPath);
const ext = path.extname(docxPath);
const base = path.basename(docxPath, ext);

function findCopyPath() {
  let candidate = path.join(dir, `${base} (revised)${ext}`);
  if (!fs.existsSync(candidate)) return candidate;
  let n = 2;
  while (true) {
    candidate = path.join(dir, `${base} (revised ${n})${ext}`);
    if (!fs.existsSync(candidate)) return candidate;
    n++;
  }
}

const copyPath = findCopyPath();
fs.copyFileSync(docxPath, copyPath);

const zip = new AdmZip(copyPath);

// ── XML helpers ───────────────────────────────────────────────────────────────

function escapeXml(s) {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function decodeEntities(s) {
  if (!s) return s;
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(parseInt(n, 10)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
}

function runText(runXml) {
  const re = /<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g;
  let t = ''; let m;
  while ((m = re.exec(runXml)) !== null) t += decodeEntities(m[1]);
  return t;
}

function runRPr(runXml) {
  const m = runXml.match(/<w:rPr>([\s\S]*?)<\/w:rPr>/);
  return m ? `<w:rPr>${m[1]}</w:rPr>` : '';
}

function makeRun(rPr, text) {
  const escaped = escapeXml(text);
  const space = /^\s|\s$/.test(text) ? ' xml:space="preserve"' : '';
  return `<w:r>${rPr}<w:t${space}>${escaped}</w:t></w:r>`;
}

function paraText(pXml) {
  const re = /<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g;
  let t = ''; let m;
  while ((m = re.exec(pXml)) !== null) t += decodeEntities(m[1]);
  return t;
}

function parseRuns(pXml) {
  const runs = [];
  const re = /<w:r(?:\s[^>]*)?>[\s\S]*?<\/w:r>/g;
  let m;
  while ((m = re.exec(pXml)) !== null) {
    runs.push({ xml: m[0], text: runText(m[0]), rPr: runRPr(m[0]) });
  }
  return runs;
}

// Replace targetText in paragraph XML with replacementText (null = remove)
// Returns new paragraph xml, or null if not found
function replaceSpanInPara(pXml, targetText, replacementText) {
  const full = paraText(pXml);
  if (!full.includes(targetText)) return null;

  const runs = parseRuns(pXml);
  let found = false;
  let startRun = -1, endRun = -1, startOff = -1, endOff = -1;

  for (let i = 0; i < runs.length && !found; i++) {
    for (let j = i; j < runs.length && !found; j++) {
      const joined = runs.slice(i, j + 1).map(r => r.text).join('');
      const idx = joined.indexOf(targetText);
      if (idx !== -1) {
        startRun = i; endRun = j;
        startOff = idx;
        endOff = idx + targetText.length;
        found = true;
      }
    }
  }

  if (!found) return null;

  const joinedSpan = runs.slice(startRun, endRun + 1).map(r => r.text).join('');
  const prefix = joinedSpan.slice(0, startOff);
  const suffix = joinedSpan.slice(endOff);

  const firstRPr = runs[startRun].rPr;
  const newRuns = [];
  if (prefix) newRuns.push(makeRun(firstRPr, prefix));
  if (replacementText !== null && replacementText !== '') {
    newRuns.push(makeRun(firstRPr, replacementText));
  }
  if (suffix) newRuns.push(makeRun(firstRPr, suffix));

  const allRunsXml = runs.map(r => r.xml);
  const runsRegion = allRunsXml.slice(startRun, endRun + 1).join('');
  const newRunsXml = newRuns.join('');
  return pXml.replace(runsRegion, newRunsXml);
}

// ── Apply changes ─────────────────────────────────────────────────────────────

const notFound = [];

for (const change of changes) {
  const original = change.original;
  const final = change.final; // empty string means remove
  if (!original) continue;

  let applied = false;

  // Try comments.xml first
  const commentsEntry = zip.getEntry('word/comments.xml');
  if (!applied && commentsEntry) {
    let commXml = commentsEntry.getData().toString('utf8');
    const commentRe = /(<w:comment\s[^>]*>)([\s\S]*?)(<\/w:comment>)/g;
    let newCommXml = commXml.replace(commentRe, (whole, open, body, close) => {
      if (applied) return whole;
      const tRe = /<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g;
      let txt = ''; let t;
      while ((t = tRe.exec(body)) !== null) txt += decodeEntities(t[1]);
      if (!txt.trim().includes(original.trim())) return whole;

      applied = true;
      if (!final) {
        // Remove: clear all w:t content
        const clearedBody = body.replace(/(<w:t(?:\s[^>]*)?>)[^<]*(<\/w:t>)/g, '$1$2');
        return open + clearedBody + close;
      }
      // Replace: put new text in first w:t, clear the rest
      let first = true;
      const newBody = body.replace(/(<w:t(?:\s[^>]*)?>)[^<]*(<\/w:t>)/g, (m, startTag, endTag) => {
        if (first) {
          first = false;
          const space = /^\s|\s$/.test(final) ? ' xml:space="preserve"' : '';
          const baseTag = startTag.replace(/\s+xml:space="[^"]*"/, '');
          const tag = space ? baseTag.replace('>', `${space}>`) : baseTag;
          return `${tag}${escapeXml(final)}${endTag}`;
        }
        return `${startTag}${endTag}`;
      });
      return open + newBody + close;
    });
    if (applied) zip.updateFile('word/comments.xml', Buffer.from(newCommXml, 'utf8'));
  }

  // Try document.xml paragraphs
  if (!applied) {
    const docEntry = zip.getEntry('word/document.xml');
    if (!docEntry) { console.error('word/document.xml not found'); process.exit(1); }
    let docXml = docEntry.getData().toString('utf8');

    const bodyMatch = docXml.match(/(<w:body>)([\s\S]*)(<\/w:body>)/);
    if (!bodyMatch) { console.error('No body in document.xml'); process.exit(1); }
    let bodyXml = bodyMatch[2];

    const paraRe = /(<w:p(?:\s[^>]*)?>)([\s\S]*?)(<\/w:p>)/g;
    bodyXml = bodyXml.replace(paraRe, (whole, open, inner, close) => {
      if (applied) return whole;
      const pText = paraText(whole);
      if (!pText.includes(original)) return whole;

      if (!final) {
        // Remove: if paragraph is entirely this text, delete the paragraph
        if (pText.trim() === original.trim()) { applied = true; return ''; }
        const newPara = replaceSpanInPara(whole, original, '');
        if (newPara !== null) { applied = true; return newPara; }
        return whole;
      }

      const newPara = replaceSpanInPara(whole, original, final);
      if (newPara !== null) { applied = true; return newPara; }
      return whole;
    });

    if (applied) {
      docXml = docXml.replace(/(<w:body>)([\s\S]*)(<\/w:body>)/, `$1${bodyXml}$3`);
      zip.updateFile('word/document.xml', Buffer.from(docXml, 'utf8'));
    }
  }

  if (!applied) notFound.push(original.slice(0, 40));
}

// ── Closing line ──────────────────────────────────────────────────────────────

if (closingLine) {
  const docEntry = zip.getEntry('word/document.xml');
  let docXml = docEntry.getData().toString('utf8');
  const bodyMatch = docXml.match(/(<w:body>)([\s\S]*)(<\/w:body>)/);
  let bodyXml = bodyMatch[2];

  const allParas = [...bodyXml.matchAll(/<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g)];
  let lastRPr = '';
  let lastPPr = '';
  for (let i = allParas.length - 1; i >= 0; i--) {
    const pText = paraText(allParas[i][0]).trim();
    if (pText) {
      const pPrM = allParas[i][0].match(/<w:pPr>([\s\S]*?)<\/w:pPr>/);
      lastPPr = pPrM ? `<w:pPr>${pPrM[1]}</w:pPr>` : '';
      const runsInP = parseRuns(allParas[i][0]);
      if (runsInP.length > 0) lastRPr = runsInP[runsInP.length - 1].rPr;
      break;
    }
  }

  const closingPara = `<w:p>${lastPPr}${makeRun(lastRPr, closingLine)}</w:p>`;
  const sectPrM = bodyXml.match(/<w:sectPr[\s\S]*?<\/w:sectPr>/);
  if (sectPrM) {
    bodyXml = bodyXml.replace(sectPrM[0], closingPara + sectPrM[0]);
  } else {
    bodyXml = bodyXml + closingPara;
  }

  docXml = docXml.replace(/(<w:body>)([\s\S]*)(<\/w:body>)/, `$1${bodyXml}$3`);
  zip.updateFile('word/document.xml', Buffer.from(docXml, 'utf8'));
}

zip.writeZip(copyPath);

console.log(`Done. Saved: ${copyPath}`);
if (notFound.length > 0) {
  console.log(`Not found: ${notFound.join('; ')}`);
}
