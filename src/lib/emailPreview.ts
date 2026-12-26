import brandAssets from "./mail-assets/v1.json";

// Pack the six v1 PNGs with the dashboard. Previewing a file must never contact
// an image host, even when the browser would normally accept a tracking pixel.
const assetBase = "https://api.qualifiedcommercial.com/api/v1/public/mail-assets/v1/";
const images = new Map(Object.entries(brandAssets).map(([name, data]) => [assetBase + name, data]));
const tags = new Set("a address article b blockquote br caption center div em figcaption figure font footer h1 h2 h3 h4 h5 h6 header hr i img li main ol p s section small span strong style sub sup table tbody td tfoot th thead tr u ul".split(" "));
const attributes = new Set("align alt aria-hidden aria-label bgcolor border cellpadding cellspacing class color colspan dir face height id lang media role rowspan size style title valign width".split(" "));
const externalStyle = /url\s*\(|@import|image-set\s*\(|\\|\/\*/i;

/** For a sandboxed srcDoc only. Read stored and personalized HTML in an inert
 * template first. Never add image hosts to the default frame policy. */
export function emailPreview(html: string, allowCampaignImages = false) {
  const template = document.createElement("template");
  template.innerHTML = html;
  const lang = /<html\b[^>]*\blang=["']es["']/i.test(html) ? "es" : "en";
  let hasExternalImages = false;
  for (const node of Array.from(template.content.querySelectorAll("*"))) {
    if (node.namespaceURI !== "http://www.w3.org/1999/xhtml" || !tags.has(node.localName) ||
        (node.localName === "style" && externalStyle.test(node.textContent ?? ""))) {
      node.remove();
      continue;
    }
    const source = node.getAttribute("src") ?? "";
    for (const attr of Array.from(node.attributes)) {
      if (!attributes.has(attr.name) || (attr.name === "style" && externalStyle.test(attr.value))) {
        node.removeAttribute(attr.name);
      }
    }
    if (node.localName === "a") {
      node.setAttribute("role", "link");
      node.setAttribute("aria-disabled", "true");
    }
    if (node.localName === "img") {
      const local = images.get(source);
      if (local) {
        node.setAttribute("src", local);
      } else if (/^https:\/\//i.test(source)) {
        hasExternalImages = true;
        if (allowCampaignImages) node.setAttribute("src", source);
        else node.remove();
      } else {
        node.remove();
      }
    }
  }
  const srcDoc = `<!doctype html><html lang="${lang}"><head>
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:${allowCampaignImages ? " https:" : ""}; base-uri 'none'; form-action 'none'">
    <meta name="referrer" content="no-referrer">
    <style>body{margin:0;font:14px/1.5 Arial,sans-serif;overflow-wrap:anywhere;background:white;color:#172c40}table,img{max-width:100%}a{pointer-events:none}</style>
    </head><body>${template.innerHTML}</body></html>`;
  return { srcDoc, hasExternalImages };
}
