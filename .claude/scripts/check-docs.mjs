#!/usr/bin/env node
// Consistency checks for documentation, sample projects and Claude Code configuration.
// Usage: node .claude/scripts/check-docs.mjs        (no dependencies; exit code 1 on errors)
//
// 1. Relative Markdown links point to existing files; #anchors to existing headings (GitHub slugs).
// 2. IDs such as `blk-7hk2mn9q` in docs/ and fixtures/ use lowercase Crockford base32.
// 3. Sample projects: IDs unique; citations, footnotes, embeds, cross-references, note links and
//    YAML references resolve.
// 4. JSON files in fixtures/ and .claude/ parse; skills and subagents have required front matter;
//    CLAUDE.md stays under 200 lines.

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const IGNORED_DIRS = new Set(['.git', 'node_modules', 'dist', 'target', 'coverage', 'playwright-report', 'test-results', '.turbo']);
const errors = [];
const warnings = [];

function walk(dir, predicate, found = []) {
  for (const name of readdirSync(dir)) {
    if (IGNORED_DIRS.has(name)) continue;
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(full, predicate, found);
    else if (predicate(full)) found.push(full);
  }
  return found;
}

const rel = (file) => path.relative(root, file).split(path.sep).join('/');
const read = (file) => readFileSync(file, 'utf8');

// ---------- Markdown links and anchors ----------

function withoutCode(markdown) {
  let fence = null;
  return markdown
    .split('\n')
    .map((line) => {
      const marker = line.match(/^\s*(```+|~~~+)/);
      if (marker) {
        if (!fence) fence = marker[1][0];
        else if (marker[1][0] === fence) fence = null;
        return '';
      }
      if (fence) return '';
      return line.replace(/`[^`]*`/g, (code) => ' '.repeat(code.length));
    })
    .join('\n');
}

function slugify(heading) {
  return heading
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/`/g, '')
    .replace(/(\*\*|__|\*)/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\p{Pc}\- ]/gu, '')
    .replace(/ /g, '-');
}

const anchorCache = new Map();
function anchorsOf(file) {
  if (anchorCache.has(file)) return anchorCache.get(file);
  const anchors = new Set();
  const counts = new Map();
  for (const line of withoutCode(read(file)).split('\n')) {
    const heading = line.match(/^#{1,6}\s+(.+?)\s*#*\s*$/);
    if (!heading) continue;
    const base = slugify(heading[1]);
    const count = counts.get(base) ?? 0;
    counts.set(base, count + 1);
    anchors.add(count === 0 ? base : `${base}-${count}`);
  }
  anchorCache.set(file, anchors);
  return anchors;
}

function checkLinks(file) {
  withoutCode(read(file))
    .split('\n')
    .forEach((line, index) => {
      for (const match of line.matchAll(/!?\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
        const target = match[1];
        if (/^(https?:|mailto:|tel:)/i.test(target)) continue;
        const [targetPath, anchor] = target.split('#');
        const resolved = targetPath ? path.resolve(path.dirname(file), decodeURIComponent(targetPath)) : file;
        const where = `${rel(file)}:${index + 1}`;
        if (!existsSync(resolved)) errors.push(`${where} broken link → ${target}`);
        else if (anchor && resolved.endsWith('.md') && !anchorsOf(resolved).has(anchor)) {
          errors.push(`${where} missing anchor → ${target}`);
        }
      }
    });
}

// ---------- IDs ----------

const PREFIXES = 'prj|sec|blk|par|snt|fnt|src|exc|nte|trm|cmt|snp|var|chg|deb|pos|arg|drv|stp|asm|rec|brd|crd|edg|fig|tbl|eqn|thm|atc|tsn';
const ID_PATTERN = new RegExp(`\\b(${PREFIXES})-([a-z0-9]{8})\\b`, 'g');
const CROCKFORD = /^[0-9abcdefghjkmnpqrstvwxyz]{8}$/;

function checkIdAlphabet(file) {
  read(file)
    .split('\n')
    .forEach((line, index) => {
      for (const match of line.matchAll(ID_PATTERN)) {
        if (!CROCKFORD.test(match[2])) {
          errors.push(`${rel(file)}:${index + 1} ID "${match[0]}" uses letters outside Crockford base32 (no i, l, o, u)`);
        }
      }
    });
}

// ---------- sample projects ----------

const DEFINITIONS = [
  /\^((?:blk|par|exc)-[0-9a-z]{8})\b/g, // block markers
  /\{[^}\n]*?#((?:sec|fig|tbl|eqn|thm)-[0-9a-z]{8})/g, // heading, equation and div attributes
  /^\s*(?:-\s+)?id:\s*['"]?([a-z]{3}-[0-9a-z]{8})['"]?\s*$/gm, // YAML / front matter ids
  /^\[\^(fnt-[0-9a-z]{8})\]:/gm, // footnote definitions
  /"x-scholion-id":\s*"(src-[0-9a-z]{8})"/g, // sources
  /"id":\s*"(prj-[0-9a-z]{8})"|"projectId":\s*"(prj-[0-9a-z]{8})"/g, // manifest
];

function checkSample(dir) {
  const files = walk(dir, (f) => /\.(md|ya?ml|json|canvas)$/.test(f));
  const defined = new Map(); // id → file
  for (const file of files) {
    const text = read(file);
    const inFile = new Set();
    for (const pattern of DEFINITIONS) {
      for (const match of text.matchAll(pattern)) {
        const id = match[1] ?? match[2];
        if (!id) continue;
        if (inFile.has(id)) {
          if (!id.startsWith('sec-')) errors.push(`${rel(file)}: ID ${id} defined twice`);
          continue;
        }
        inFile.add(id);
        if (defined.has(id)) errors.push(`${rel(dir)}: ID ${id} defined in ${defined.get(id)} and ${rel(file)}`);
        else defined.set(id, rel(file));
      }
    }
  }

  const libraryFile = path.join(dir, 'sources', 'library.json');
  const citekeys = new Set();
  if (existsSync(libraryFile)) {
    try {
      for (const item of JSON.parse(read(libraryFile))) citekeys.add(item.id);
    } catch {
      // reported by the JSON check
    }
  }

  for (const file of files) {
    const text = read(file);
    const where = rel(file);
    const isMarkdown = file.endsWith('.md');

    // Citations: Pandoc syntax in Markdown and in YAML strings.
    for (const match of text.matchAll(/(?<![\p{L}\p{N}_.])@([\p{L}\p{N}_][\p{L}\p{N}_:.#$%&\-+?<>~/]*[\p{L}\p{N}_]|[\p{L}\p{N}_])/gu)) {
      if (!citekeys.has(match[1])) errors.push(`${where}: unknown citekey @${match[1]}`);
    }

    // References to IDs that must be defined in this project.
    const references = [
      ...[...text.matchAll(/\[\[#((?:sec|fig|tbl|eqn|thm)-[0-9a-z]{8})\]\]/g)].map((m) => m[1]),
      ...[...text.matchAll(/\[\[(nte-[0-9a-z]{8})\|[^\]]+\]\]/g)].map((m) => m[1]),
      ...[...text.matchAll(/\b(?:positionId|rebuts|refs):\s*\[?([^\]\n]*)\]?/g)].flatMap((m) =>
        [...m[1].matchAll(new RegExp(`\\b(?:${PREFIXES})-[0-9a-z]{8}\\b`, 'g'))].map((x) => x[0]),
      ),
    ];
    for (const id of references) if (!defined.has(id)) errors.push(`${where}: reference to undefined ${id}`);

    // Embeds point to existing object files.
    for (const match of text.matchAll(/!\[\[([^\]|]+)\]\]/g)) {
      const base = path.join(dir, match[1]);
      if (!['', '.yaml', '.canvas', '.md'].some((ext) => existsSync(base + ext))) {
        errors.push(`${where}: embed target missing → ${match[1]}`);
      }
    }

    // Footnotes: every reference has a definition and vice versa.
    if (isMarkdown) {
      const refs = new Set([...text.matchAll(/\[\^(fnt-[0-9a-z]{8})\](?!:)/g)].map((m) => m[1]));
      const defs = new Set([...text.matchAll(/^\[\^(fnt-[0-9a-z]{8})\]:/gm)].map((m) => m[1]));
      for (const id of refs) if (!defs.has(id)) errors.push(`${where}: footnote ${id} has no definition`);
      for (const id of defs) if (!refs.has(id)) errors.push(`${where}: footnote ${id} is never referenced`);
    }
  }

  if (!existsSync(path.join(dir, 'scholion.json'))) errors.push(`${rel(dir)}: scholion.json missing`);
}

// ---------- JSON, skills, agents ----------

function checkJson(file) {
  try {
    JSON.parse(read(file));
  } catch (error) {
    errors.push(`${rel(file)} is not valid JSON: ${error.message}`);
  }
}

function frontMatter(file) {
  const match = read(file).match(/^---\n([\s\S]*?)\n---\n/);
  if (!match) return null;
  const fields = {};
  for (const line of match[1].split('\n')) {
    const field = line.match(/^([A-Za-z-]+):\s*(.*)$/);
    if (field) fields[field[1]] = field[2];
  }
  return fields;
}

function checkClaudeConfig() {
  const skillsDir = path.join(root, '.claude', 'skills');
  if (existsSync(skillsDir)) {
    for (const name of readdirSync(skillsDir)) {
      const file = path.join(skillsDir, name, 'SKILL.md');
      if (!existsSync(file)) {
        errors.push(`.claude/skills/${name} has no SKILL.md`);
        continue;
      }
      const fields = frontMatter(file);
      if (!fields) errors.push(`${rel(file)} has no front matter`);
      else {
        if (fields.name !== name) errors.push(`${rel(file)}: name "${fields.name}" differs from folder "${name}"`);
        if (!fields.description) errors.push(`${rel(file)}: description missing`);
      }
    }
  }
  const agentsDir = path.join(root, '.claude', 'agents');
  if (existsSync(agentsDir)) {
    for (const name of readdirSync(agentsDir).filter((n) => n.endsWith('.md'))) {
      const file = path.join(agentsDir, name);
      const fields = frontMatter(file);
      if (!fields?.name || !fields?.description) errors.push(`${rel(file)}: name and description are required`);
      else if (`${fields.name}.md` !== name) warnings.push(`${rel(file)}: name "${fields.name}" differs from file name`);
    }
  }
  const claudeMd = path.join(root, 'CLAUDE.md');
  if (existsSync(claudeMd)) {
    const lines = read(claudeMd).split('\n').length;
    if (lines > 200) warnings.push(`CLAUDE.md has ${lines} lines; keep it under 200`);
  }
}

// ---------- run ----------

const markdownFiles = walk(root, (f) => f.endsWith('.md'));
markdownFiles.forEach(checkLinks);

for (const dir of ['docs', 'fixtures']) {
  const full = path.join(root, dir);
  if (existsSync(full)) walk(full, (f) => /\.(md|ya?ml|json|canvas)$/.test(f)).forEach(checkIdAlphabet);
}

const samples = path.join(root, 'fixtures', 'samples');
if (existsSync(samples)) {
  for (const name of readdirSync(samples)) {
    const dir = path.join(samples, name);
    if (statSync(dir).isDirectory()) checkSample(dir);
  }
}

for (const dir of ['fixtures', '.claude']) {
  const full = path.join(root, dir);
  if (existsSync(full)) walk(full, (f) => /\.(json|canvas)$/.test(f)).forEach(checkJson);
}

checkClaudeConfig();

for (const warning of warnings) console.log(`warning: ${warning}`);
for (const error of errors) console.log(`error: ${error}`);
console.log(`${markdownFiles.length} Markdown files checked — ${errors.length} error(s), ${warnings.length} warning(s).`);
process.exit(errors.length > 0 ? 1 : 0);
