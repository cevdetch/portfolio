import { parseFragment, type DefaultTreeAdapterTypes } from 'parse5';

// Reading a built site's HTML and XML, shared by the build that writes it and the gates that check it. Only the
// reading is shared: what a page, robots.txt or the sitemap must say is stated by each gate for itself, so a wrong
// rule in the build cannot pass its own check.

type Node = DefaultTreeAdapterTypes.Node;
export type Element = DefaultTreeAdapterTypes.Element;

/** Every element below a node, in document order. */
export function elements(node: Node): Element[] {
  if (!('childNodes' in node)) return [];
  return node.childNodes.flatMap((child) => ('tagName' in child ? [child, ...elements(child)] : []));
}

export function attr(node: Element, name: string): string | undefined {
  return node.attrs.find((item) => item.name === name)?.value;
}

export function text(node: Node): string {
  if ('value' in node) return node.value;
  return 'childNodes' in node ? node.childNodes.map(text).join('') : '';
}

/** The content of every <meta> with this name or property, "" for one without content. */
export function metaValues(nodes: readonly Element[], name: string): string[] {
  return nodes
    .filter(
      (node) =>
        node.tagName === 'meta' &&
        (attr(node, 'name')?.toLowerCase() === name || attr(node, 'property')?.toLowerCase() === name),
    )
    .map((node) => attr(node, 'content') ?? '');
}

/** Every <loc> of a sitemap file, which must have the given root element. */
export function sitemapLocations(xml: string, root: 'sitemapindex' | 'urlset'): string[] {
  const nodes = elements(parseFragment(xml));
  if (!nodes.some((node) => node.tagName === root)) throw new Error(`Expected ${root} XML.`);
  return nodes.filter((node) => node.tagName === 'loc').map(text);
}
