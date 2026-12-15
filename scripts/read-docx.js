#!/usr/bin/env node
// Reads a .docx and writes plain text to .feedback-session/input.txt.
// Headings start with "## ". Highlighted/coloured text (not headings, not hyperlinks)
// is wrapped as [[MARKED: text]]. Margin comments are placed after the text they
// attach to as [[COMMENT by Author on "anchor": comment text]].
// Tracked changes: [[INSERTED: text]] and [[DELETED: text]].
// XML entities are decoded in all text. Double quotes in anchors become single quotes;
// "]]" in comment text becomes "] ]" so the marker always parses.
//
// Usage: node scripts/read-docx.js <docx_path>

const AdmZip = require('adm-zip');
const fs = require('fs');
const path = require('path');

const [,, docxPath] = process.argv;
if (!docxPath) { console.error('Usage: node read-docx.js <docx_path>'); process.exit(1); }

function stripBom(buf) {
  if (buf[0] === 0xEF && buf[1] === 0xBB && buf[2] === 0xBF) return buf.slice(3);
  if (buf[0] === 0xFF && buf[1] === 0xFE) return buf.slice(2);
  if (buf[0] === 0xFE && buf[1] === 0xFF) return buf.slice(2);
  return buf;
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

function xmlText(xml) {
  const re = /<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g;
  let r = ''; let m;
  while ((m = re.exec(xml)) !== null) r += decodeEntities(m[1]);
  return r;
}

function attrVal(xml, attr) {
  const m = xml.match(new RegExp(attr + '="([^"]*)"'));
  return m ? m[1] : null;
}

function isHeading(pXml) {
  const m = pXml.match(/<w:pStyle w:val="([^"]+)"/);
  return m && /Heading[1-9]|Title/i.test(m[1]);
}

// Returns 'note' for coloured text (giver's typed feedback),
// 'highlight' for highlight/shading (giver marking the work), or null.
function markupKind(runXml) {
  if (/<w:highlight/.test(runXml)) return 'highlight';
  const s = runXml.match(/<w:shd[^>]*w:fill="([^"]+)"/);
  if (s && s[1] !== 'auto' && s[1].toUpperCase() !== 'FFFFFF' && s[1] !== '') return 'highlight';
  const c = runXml.match(/<w:color w:val="([^"]+)"/);
  if (c && c[1] !== 'auto' && c[1].toLowerCase() !== '000000') return 'note';
  return null;
}

// Parse word/comments.xml -> { id: { author, text } }
function parseComments(zip) {
  const entry = zip.getEntry('word/comments.xml');
  if (!entry) return {};
  const xml = stripBom(entry.getData()).toString('utf8');
  const map = {};
  const re = /<w:comment\s([^>]*)>([\s\S]*?)<\/w:comment>/g;
  let m;
  while ((m = re.exec(xml)) !== null) {
    const attrs = m[1]; const body = m[2];
    const id = attrVal('<w:comment ' + attrs, 'w:id');
    const author = attrVal('<w:comment ' + attrs, 'w:author') || 'Author';
    const textRe = /<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g;
    let txt = ''; let t;
    while ((t = textRe.exec(body)) !== null) txt += decodeEntities(t[1]);
    if (id !== null) map[id] = { author, text: txt.trim() };
  }
  return map;
}

// Extract a sequence of tokens from one paragraph xml
function tokenise(pXml) {
  const tokens = [];
  const re = /(<w:commentRangeStart\s[^\/]*\/>|<w:commentRangeEnd\s[^\/]*\/>|<w:ins(?:\s[^>]*)?>[\s\S]*?<\/w:ins>|<w:del(?:\s[^>]*)?>[\s\S]*?<\/w:del>|<w:r(?:\s[^>]*)?>[\s\S]*?<\/w:r>)/g;
  let m;
  while ((m = re.exec(pXml)) !== null) {
    const frag = m[1];
    if (frag.startsWith('<w:commentRangeStart')) {
      tokens.push({ kind: 'cstart', id: attrVal(frag, 'w:id') });
    } else if (frag.startsWith('<w:commentRangeEnd')) {
      tokens.push({ kind: 'cend', id: attrVal(frag, 'w:id') });
    } else if (frag.startsWith('<w:ins')) {
      const inner = /<w:r(?:\s[^>]*)?>[\s\S]*?<\/w:r>/g;
      let r;
      while ((r = inner.exec(frag)) !== null) {
        const t = xmlText(r[0]);
        if (t) tokens.push({ kind: 'ins', text: t });
      }
    } else if (frag.startsWith('<w:del')) {
      const dtRe = /<w:delText(?:\s[^>]*)?>([^<]*)<\/w:delText>/g;
      let d; let dt = '';
      while ((d = dtRe.exec(frag)) !== null) dt += decodeEntities(d[1]);
      if (dt) tokens.push({ kind: 'del', text: dt });
    } else {
      const t = xmlText(frag);
      if (t) tokens.push({ kind: 'run', text: t, markup: markupKind(frag) });
    }
  }
  return tokens;
}

// Build paragraph output string; update openComments in place
function renderPara(tokens, commentMap, openComments) {
  let out = '';
  let markupBuf = '';    // accumulated text for the current markup run
  let markupType = null; // 'note' or 'highlight'

  function flushMarkup() {
    if (markupBuf) {
      const tag = markupType === 'highlight' ? 'HIGHLIGHT' : 'NOTE';
      out += `[[${tag}: ${markupBuf}]]`;
      markupBuf = '';
      markupType = null;
    }
  }

  for (const tok of tokens) {
    if (tok.kind === 'cstart') {
      openComments[tok.id] = { anchor: '', closed: false };
      continue;
    }
    if (tok.kind === 'cend') {
      flushMarkup();
      if (openComments[tok.id] && commentMap[tok.id]) {
        const { author, text } = commentMap[tok.id];
        // Sanitise anchor: replace double quotes with single quotes
        const anchor = openComments[tok.id].anchor.trim().slice(0, 80).replace(/"/g, "'");
        // Sanitise comment text: replace "]]" with "] ]"
        const safeText = text.replace(/\]\]/g, '] ]');
        out += ` [[COMMENT by ${author} on "${anchor}": ${safeText}]]`;
      }
      delete openComments[tok.id];
      continue;
    }

    const plainText = tok.kind === 'run' ? tok.text : (tok.kind === 'ins' ? tok.text : '');
    for (const id of Object.keys(openComments)) {
      openComments[id].anchor += plainText;
    }

    if (tok.kind === 'run') {
      if (tok.markup) {
        // Flush if switching markup type
        if (markupType && markupType !== tok.markup) flushMarkup();
        markupBuf += tok.text;
        markupType = tok.markup;
      } else {
        flushMarkup();
        out += tok.text;
      }
    } else if (tok.kind === 'ins') {
      flushMarkup();
      out += `[[INSERTED: ${tok.text}]]`;
    } else if (tok.kind === 'del') {
      flushMarkup();
      out += `[[DELETED: ${tok.text}]]`;
    }
  }
  flushMarkup();
  return out;
}

const zip = new AdmZip(docxPath);
const docEntry = zip.getEntry('word/document.xml');
if (!docEntry) { console.error('Not a valid .docx'); process.exit(1); }
const docXml = stripBom(docEntry.getData()).toString('utf8');

const commentMap = parseComments(zip);

const bodyMatch = docXml.match(/<w:body>([\s\S]*)<\/w:body>/);
const bodyXml = bodyMatch ? bodyMatch[1] : docXml;
const paraRe = /<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g;
const paragraphs = [];
let pm;
while ((pm = paraRe.exec(bodyXml)) !== null) paragraphs.push(pm[0]);

const lines = [];
const openComments = {};

for (const p of paragraphs) {
  if (isHeading(p)) {
    const h = xmlText(p).trim();
    if (h) lines.push(`## ${h}`);
    continue;
  }

  const tokens = tokenise(p);
  if (tokens.length === 0) continue;

  const text = renderPara(tokens, commentMap, openComments).trim();
  if (text) lines.push(text);
}

const output = lines.join('\n\n');
const dir = path.join(process.cwd(), '.feedback-session');
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, 'input.txt'), output, 'utf8');
process.stdout.write('Done.\n');
