import { APP_NAME } from '@scholion/core';
import type { Plugin } from 'vite';

const PLACEHOLDER = '%APP_NAME%';

const HTML_ESCAPES: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char] ?? char);
}

/** Replaces every `%APP_NAME%` in the page with the product name, escaped for HTML. */
export function injectAppName(html: string, name: string = APP_NAME): string {
  return html.replaceAll(PLACEHOLDER, escapeHtml(name));
}

/** Keeps the product name out of index.html, so that it lives only in `APP_NAME`. */
export function appName(): Plugin {
  return {
    name: 'scholion:app-name',
    transformIndexHtml: (html) => injectAppName(html),
  };
}
