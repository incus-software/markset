// Markset: Auto Link. Reads every page of the open set, finds the section and
// detail bubbles (autolink.js) and links each to its partner, both ways, as
// plain PDF links like the ones Revit exports. A bubble that already has a
// link is left alone, so running it again only adds what is missing. One undo
// step.
//
// Adapted from Seed43 (src/links/index.js in https://github.com/Seed-43/PDF43),
// Copyright Seed-43, Apache License 2.0. Changes by Incus Software, 2026: runs
// as a Markset command on the app's own link functions, not as an extension.

import { planLinks } from './autolink.js';

/** Is the point inside one of the rectangles? */
function inside(rects, x, y) {
  return rects.some((r) => x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height);
}

/**
 * The links to add, given the plan and each page's existing links.
 * Pure, so it can be tested. Returns { links, skipped, total }.
 */
export function newLinks(plan, existing) {
  const links = [];
  let skipped = 0;
  for (const l of plan.links) {
    const cx = l.box.x + l.box.width / 2, cy = l.box.y + l.box.height / 2;
    if (inside(existing.get(l.page) || [], cx, cy)) { skipped++; continue; }
    // Open just above and left of the partner bubble; no partner: the whole sheet.
    const t = l.target.box;
    const margin = t ? t.width * 3 : 0;
    links.push({
      page: l.page,
      rect: { ...l.box },
      target: t ? { page: l.target.page, x: Math.max(0, t.x - margin), y: Math.max(0, t.y - margin) } : { page: l.target.page },
    });
  }
  return { links, skipped, total: plan.links.length };
}

/** The message after a run. */
export function summary(r) {
  if (!r.total) {
    return 'No section or detail bubbles found. Auto Link looks for a detail number right above a sheet number of this set '
      + '(5 over A-501), or a reference like 5/A-501, with the sheet numbers read from the title blocks.';
  }
  const parts = [r.made
    ? `${r.made} link${r.made === 1 ? '' : 's'} added between section and detail bubbles.`
    : 'Every section and detail bubble already has a link; nothing added.'];
  if (r.made && r.skipped) parts.push(`${r.skipped} already had a link and were left as they were.`);
  if (r.made) parts.push('Undo removes them in one step. Save to keep them.');
  return parts.join(' ');
}

/** Run Auto Link on the active document and report the result. */
export async function runAutoLink() {
  const [{ getActiveDocument, getPageRotation }, { readPageContentForDocument }, pdfLinks, pm, loader, undo, password, { showMessage }, { updateStatusMessage }] = await Promise.all([
    import('../../js/core/state.js'), import('../../js/plugins/page-access.js'), import('../../js/plugins/pdf-links.js'),
    import('../../js/pdf/page-manager.js'), import('../../js/pdf/loader.js'), import('../../js/core/undo-manager.js'),
    import('../../js/pdf/wachtwoord-pdf.js'), import('../../js/solid/stores/dialogStore.js'), import('../../js/ui/chrome/status-bar.js'),
  ]);
  const doc = getActiveDocument();
  const n = doc?.pdfDoc?.numPages || 0;
  if (!n) return;
  if (loader.isPdfAReadOnly()) { showMessage('This PDF is read-only (PDF/A), so links cannot be added.', 'Auto Link'); return; }
  if (password.heeftBeveiligdeInhoud(doc)) { showMessage('This PDF is protected, so links cannot be added.', 'Auto Link'); return; }
  try {
    const pages = [];
    const existing = new Map();
    for (let p = 1; p <= n; p++) {
      updateStatusMessage(`Auto Link: reading page ${p} of ${n}…`, 10000);
      const rotation = getPageRotation(p);
      const c = await readPageContentForDocument(doc, p, { rotation, extractVectors: null, isCurrent: (d) => getActiveDocument() === d });
      pages.push({ page: p, items: c?.text || [] });
      existing.set(p, await pdfLinks.leesPaginaLinks(doc, p, rotation));
    }
    if (getActiveDocument() !== doc) return;
    const r = newLinks(planLinks(pages), existing);
    if (r.links.length) {
      await pdfLinks.voegPdfLinksToe(r.links, {
        doc, getCachedPdfBytes: loader.getCachedPdfBytes, getCacheKey: pm.getCacheKey, reloadFromBytes: pm.reloadFromBytes,
        recordPageStructure: undo.recordPageStructure, rotatieVan: getPageRotation,
      });
    }
    updateStatusMessage('', 1);
    showMessage(summary({ made: r.links.length, skipped: r.skipped, total: r.total }), 'Auto Link');
  } catch (e) {
    updateStatusMessage('', 1);
    showMessage(`Auto Link could not finish: ${e?.message || e}`, 'Auto Link');
  }
}
