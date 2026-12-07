// Records beside the text (data-model.md, Entities): sources, excerpts, notes, comments and the
// inbox, written by the author of author.ts.
import { LoroList, LoroMap, LoroText } from 'loro-crdt/web';
import type { Author } from './author.ts';
import { insertNode, insertTextRun, rootNode } from './doc.ts';
import { sentenceWords } from './random.ts';

export function addSource(author: Author): boolean {
  const { random, device } = author;
  const id = random.id('src');
  const family = sentenceWords(random, 1).join('');
  const year = random.int(1950, 2026);
  const source = device.doc.getMap('sources').setContainer(id, new LoroMap());
  source.set('id', id);
  source.set('citekey', `${family.toLowerCase()}${String(year)}`);
  source.set('csl', {
    type: random.pick(['book', 'article-journal', 'chapter', 'legal_case']),
    title: sentenceWords(random, random.int(4, 14)).join(' '),
    author: [{ family, given: sentenceWords(random, 1).join('') }],
    issued: { 'date-parts': [[year]] },
    'container-title': sentenceWords(random, 3).join(' '),
    volume: String(random.int(1, 90)),
    page: `${String(random.int(1, 400))}–${String(random.int(401, 900))}`,
    DOI: `10.${String(random.int(1000, 9999))}/${random.id('doi')}`,
  });
  source.set('tags', sentenceWords(random, random.int(0, 3)));
  source.set('readingStatus', random.pick(['unread', 'reading', 'read', 'excerpted']));
  source.set('origin', { kind: random.pick(['doi', 'isbn', 'manual', 'import']) });
  source.set('addedAt', author.now);
  device.shadow.sources.push(id);
  author.commit();
  return true;
}

export function addExcerpt(author: Author): boolean {
  const { random, device } = author;
  if (device.shadow.sources.length === 0) return false;
  const id = random.id('exc');
  const excerpt = device.doc.getMap('excerpts').setContainer(id, new LoroMap());
  excerpt.set('id', id);
  excerpt.set('sourceId', random.pick(device.shadow.sources));
  excerpt.set('kind', random.pick(['quote', 'paraphrase', 'note']));
  author.typeNew(excerpt.setContainer('text', new LoroText()), random.int(15, 80));
  excerpt.set('locator', { label: 'page', value: String(random.int(1, 600)) });
  author.typeNew(excerpt.setContainer('comment', new LoroText()), random.int(0, 15));
  excerpt.set('tags', sentenceWords(random, random.int(0, 2)));
  excerpt.set('createdAt', author.now);
  author.commit();
  return true;
}

export function addNote(author: Author): boolean {
  const { random, device } = author;
  const id = random.id('nte');
  const note = device.doc.getMap('notes').setContainer(id, new LoroMap());
  note.set('id', id);
  author.typeNew(note.setContainer('title', new LoroText()), random.int(2, 6), false);
  note.set('kind', 'note');
  const tags = note.setContainer('tags', new LoroList());
  for (const tag of sentenceWords(random, random.int(0, 3))) tags.push(tag);
  note.set('createdAt', author.now);
  const body = rootNode(device.doc, `note:${id}`);
  const paragraphs = random.int(1, 3);
  for (let index = 0; index < paragraphs; index++) {
    const paragraph = insertNode(body.children, index, 'paragraph', {});
    author.typeNew(insertTextRun(paragraph.children, 0), random.int(20, 70));
  }
  author.commit();
  return true;
}

export function addComment(author: Author): boolean {
  const { random, device } = author;
  if (device.shadow.paragraphs.length === 0) return false;
  const id = random.id('cmt');
  const comment = device.doc.getMap('comments').setContainer(id, new LoroMap());
  comment.set('id', id);
  comment.set('target', random.pick(device.shadow.paragraphs));
  author.typeNew(comment.setContainer('text', new LoroText()), random.int(5, 30));
  comment.set('resolved', false);
  comment.set('createdAt', author.now);
  device.shadow.comments.push(id);
  author.commit();
  return true;
}

export function resolveComment(author: Author): boolean {
  const { random, device } = author;
  if (device.shadow.comments.length === 0) return false;
  const comment = device.doc.getMap('comments').get(random.pick(device.shadow.comments));
  if (!(comment instanceof LoroMap)) return false;
  comment.set('resolved', true);
  author.commit();
  return true;
}

export function addInboxItem(author: Author): boolean {
  const { random, device } = author;
  const inbox = device.doc.getMovableList('inbox');
  const item = inbox.insertContainer(random.int(0, inbox.length), new LoroMap());
  item.set('id', random.id('nte'));
  item.set('kind', random.pick(['inbox', 'parking']));
  author.typeNew(item.setContainer('text', new LoroText()), random.int(5, 25));
  item.set('createdAt', author.now);
  author.commit();
  return true;
}

export function moveInboxItem(author: Author): boolean {
  const inbox = author.device.doc.getMovableList('inbox');
  if (inbox.length < 2) return false;
  inbox.move(author.random.int(0, inbox.length - 1), author.random.int(0, inbox.length - 1));
  author.commit();
  return true;
}

export function removeInboxItem(author: Author): boolean {
  const inbox = author.device.doc.getMovableList('inbox');
  if (inbox.length === 0) return false;
  inbox.delete(author.random.int(0, inbox.length - 1), 1);
  author.commit();
  return true;
}
