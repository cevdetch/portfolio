import { parse, type DefaultTreeAdapterTypes } from 'parse5';
import { attr, elements, metaValues, text } from '../integrations/html-tree.ts';

type Node = DefaultTreeAdapterTypes.Node;

const hidden = new Set(['script', 'style', 'template', 'head']);
function visible(node: Node): string[] {
  if ('tagName' in node && hidden.has(node.tagName)) return [];
  if (node.nodeName === '#text' && 'value' in node) return [node.value];
  return 'childNodes' in node ? node.childNodes.flatMap(visible) : [];
}

export function visibleText(html: string): string {
  return visible(parse(html)).join(' ').replace(/\s+/g, ' ').trim();
}

export function jsonLdBlocks(html: string): string[] {
  return elements(parse(html))
    .filter((node) => node.tagName === 'script' && attr(node, 'type') === 'application/ld+json')
    .map(text);
}

export function metaContents(html: string, name: string): string[] {
  return metaValues(elements(parse(html)), name);
}

export function hrefs(html: string): string[] {
  return elements(parse(html))
    .filter((node) => node.tagName === 'a')
    .flatMap((node) => attr(node, 'href') ?? []);
}
