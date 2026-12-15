import { createSignal, Show } from 'solid-js';
import RibbonGroup from './RibbonGroup.jsx';
import AdaptiveGroups from './AdaptiveGroups.jsx';
import RibbonButton from './RibbonButton.jsx';
import RibbonButtonStack from './RibbonButtonStack.jsx';
import SplitButton from './SplitButton.jsx';
import { highlightMode, highlightActive, kiesMarkering, markeringKnop } from '../../../tools/highlight-mode.js';
import { colorPickerValue, lineWidthValue } from '../../stores/ribbonStore.js';
import {
  strokeColor, fmtLineWidth, isLocked, opmaakDoel, opmaakOndersteunt, zetOpmaak,
  hasTextColor, fontSize, setFormatFontSize,
} from '../../stores/formatStore.js';
import PrefComboBox from '../preferences/PrefComboBox.jsx';
import { LETTERGROOTTES, lettergrootteInMm } from './lettergrootte.js';
import { toonGetal } from '../../../core/getal-invoer.js';
import { zetRanddikte } from '../../../annotations/rendering/textbox-layout.js';
import { setTool } from '../../../tools/manager.js';
import { state, getActiveDocument, noPdf } from '../../../core/state.js';
import { isPdfAReadOnly } from '../../../pdf/loader.js';
import { recordClearPage, recordClearAll, recordAdd } from '../../../core/undo-manager.js';
import { hideProperties } from '../../../ui/panels/properties-panel.js';
import { clearSelection } from '../../../core/stores/selection-helpers.js';
import { redrawAnnotations, redrawContinuous } from '../../../annotations/rendering.js';
import {
  highlightIcon, textHighlightIcon, freehandIcon, lineIcon, arrowIcon, polylineIcon,
  rectIcon, ellipseIcon, polygonIcon, cloudIcon, cloudPolylineIcon,
  textAnnotIcon, textboxIcon, noteIcon, fileAttachmentIcon, calloutIcon, linkIcon,
  stampIcon, signatureIcon, digitalSignIcon,
  redactionIcon, applyRedactionsIcon,
  clearPageIcon, clearAllIcon, flattenAllIcon, unflattenAllIcon,
} from '../../data/ribbonIcons.js';

import { useTranslation, language } from '../../../i18n/useTranslation.js';
import { setPickerOpen as setParametricPickerOpen } from '../../stores/parametricSymbolStore.js';
import { savePreferences } from '../../../core/preferences.js';
import { isDynamicScalingEnabled, setDynamicScalingEnabled } from '../../../annotations/dynamic-scaling.js';
import PrefSelect from '../preferences/PrefSelect.jsx';
import { registerTextHighlighter, TEXT_HIGHLIGHTER_TOOL } from '../../../../markset/text-highlighter.js'; // Markset
import { startCloudCallout, isCloudCalloutActive, CLOUD_CALLOUT_HINT } from '../../../../markset/cloud-callout.js'; // Markset

registerTextHighlighter(); // Markset: the Text Highlighter
// Markset: a cloud with a leader to a note box.
const cloudCalloutIcon = `<svg fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 13.5a2.5 2.5 0 0 1 1-4.8 3 3 0 0 1 5.3-1.6 2.6 2.6 0 0 1 4.4 1.7 2.3 2.3 0 0 1-.4 4.6H5a2 2 0 0 1-1.5-.9z"/><path d="M14 13.4l3.5 3.6"/><rect x="15.5" y="17" width="7" height="5" rx=".5"/></svg>`;
// Markset: two section bubbles joined both ways, for Auto Link.
const autoLinkIcon = `<svg fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="16" r="4"/><path d="M2 16h8"/><circle cx="18" cy="8" r="4"/><path d="M14 8h8"/><path d="M8 10.5c0-3 2.5-5 5-5.2"/><path d="M11.5 3.8l1.6 1.5-1.5 1.6"/><path d="M16 13.5c0 3-2.5 5-5 5.2"/><path d="M12.5 20.2l-1.6-1.5 1.5-1.6"/></svg>`;
// Markset: a highlighter pen over a line of text.
const highlightTextIcon = `<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><rect x="2" y="15.5" width="20" height="6" fill="#FFE600" stroke="none" opacity=".75"/><path stroke-width="1.5" stroke-linejoin="round" d="M14.5 3.5l4 4-7 7H7.5v-4z"/><path stroke-width="1.5" d="M7.5 14.5L5 17h4"/><line x1="3" y1="19.5" x2="21" y2="19.5" stroke-width="1.2"/></svg>`;
import { toggleProofreading, PROOFREAD_TOOL } from '../../../tools/proofreading-mode.js';
import { startLink, LINK_TOOL } from '../../../annotations/link/link-maken.js';
import { openDialog } from '../../stores/dialogStore.js';

// Proofreading (#508): lines of text, a struck word (red) and an insert caret (blue).
const proofreadIcon = `<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><line x1="3" y1="5" x2="21" y2="5" stroke-width="1.5"/><line x1="3" y1="11" x2="8" y2="11" stroke-width="1.5"/><line x1="10" y1="11" x2="21" y2="11" stroke-width="1.5"/><line x1="10" y1="11" x2="16" y2="11" stroke="#FF0000" stroke-width="2"/><line x1="3" y1="17" x2="21" y2="17" stroke-width="1.5"/><path d="M6 21.5 L8.5 17.5 L11 21.5" stroke="#0066FF" stroke-width="1.8" stroke-linejoin="round"/></svg>`;

// The comment groups are exported as a standalone fragment so the merged
// "Tekenen & annotatie" tab (AnnotateTab) can compose them alongside the
// drawing groups inside a single AdaptiveGroups container.
export function CommentGroups() {
  const { t } = useTranslation('ribbon');

  // Kleur en breedte (#668) werken op hetzelfde doel als de opmaakwerkbalk:
  // de selectie, anders het volgende object van het actieve gereedschap (of
  // de invoegsessie van symbolen). Zonder doel staan ze uit.
  const kan = (key) => !noPdf() && !isPdfAReadOnly() && !isLocked() && opmaakOndersteunt(key);
  // Lettergrootte (#1370): alleen bij een tekstvak of callout (selectie of
  // actief gereedschap), het doel van de tekstkleur.
  const kanGrootte = () => !noPdf() && !isPdfAReadOnly() && !isLocked() && !!opmaakDoel() && hasTextColor();

  return (
    <>
        {/* Drawing tools (line/arrow/polyline/arc/spline/rect/ellipse/polygon/cloud/cloudPolyline/filledArea/freehand)
            were moved to the dedicated Drawing tab. Comment tab keeps only
            comment-style annotations (highlight, callout, note, stamp, etc.). */}
        {/* Markset: "Markup", not upstream's "Drawing" (the Drawing tab has the drawing tools). */}
        <RibbonGroup label="Markup">
          {/* Markeren (#927): gebied (vak trekken) of tekst (over tekst
              slepen). De hoofdknop gebruikt de laatst gekozen modus en
              wisselt als hij al aan staat; het menu kiest een modus. */}
          <SplitButton
            id="tool-highlight-split"
            dropdownTitle={t('comment.highlightMode')}
            disabled={noPdf() || isPdfAReadOnly()}
            main={
              <RibbonButton id="tool-highlight"
                title={highlightMode() === 'text'
                  ? `${t('comment.textHighlight')}: ${t('comment.textHighlightTitle')}`
                  : t('comment.areaHighlightTitle')}
                icon={highlightMode() === 'text' ? textHighlightIcon : highlightIcon} label={t('comment.highlight')}
                disabled={noPdf() || isPdfAReadOnly()} active={highlightActive()} onClick={markeringKnop} />
            }
          >
            <button class="ribbon-split-btn-menu-item" id="highlight-menu-area"
              title={t('comment.areaHighlightTitle')}
              classList={{ active: highlightMode() === 'area' }}
              onClick={() => kiesMarkering('area')}>
              <span class="ribbon-split-btn-menu-icon" innerHTML={highlightIcon}></span>
              {t('comment.areaHighlight')}
            </button>
            <button class="ribbon-split-btn-menu-item" id="highlight-menu-text"
              title={t('comment.textHighlightTitle')}
              classList={{ active: highlightMode() === 'text' }}
              onClick={() => kiesMarkering('text')}>
              <span class="ribbon-split-btn-menu-icon" innerHTML={textHighlightIcon}></span>
              {t('comment.textHighlight')}
            </button>
          </SplitButton>
          {/* Markset: highlight text and add a note to it (markset/text-highlighter.js) */}
          <RibbonButton id="tool-highlight-text" title="Highlight Text: drag across text or double-click a word, then type a note and press Enter, or press Esc to skip it."
            icon={highlightTextIcon} label="Highlight Text"
            disabled={noPdf() || isPdfAReadOnly()} active={state.currentTool === TEXT_HIGHLIGHTER_TOOL} onClick={() => setTool(TEXT_HIGHLIGHTER_TOOL)} />
          {/* Markset: revision clouds with the other markups (they were in the
              Drawing tab's Annotate group); the ids stay, so shortcuts keep working. */}
          <RibbonButton id="dr-cloud" title={t('comment.cloud')} icon={cloudIcon} label={t('comment.cloud')}
            disabled={noPdf() || isPdfAReadOnly()} active={state.currentTool === 'cloud' && !isCloudCalloutActive()} onClick={() => setTool('cloud')} />
          {/* Markset: a cloud with a callout note attached, for review comments (markset/cloud-callout.js). */}
          <RibbonButton id="tool-cloud-callout" title={CLOUD_CALLOUT_HINT} icon={cloudCalloutIcon} label="Cloud Callout"
            disabled={noPdf() || isPdfAReadOnly()} active={isCloudCalloutActive()} onClick={startCloudCallout} />
          <RibbonButton id="dr-cloud-polyline" title={t('comment.cloudPolyline')} icon={cloudPolylineIcon} label={t('comment.cloudPolyline')}
            disabled={noPdf() || isPdfAReadOnly()} active={state.currentTool === 'cloudPolyline'} onClick={() => setTool('cloudPolyline')} />
        </RibbonGroup>

        <Show when={(state.currentTool === 'cloud' && !isCloudCalloutActive()) || state.currentTool === 'cloudPolyline'}>
          <RibbonGroup label={t('comment.cloud')}>
            <label class="ribbon-checkbox-option">
              <input type="checkbox" checked={state.preferences.cloudAttachNote === true}
                onChange={(e) => { state.preferences.cloudAttachNote = e.currentTarget.checked; savePreferences(); }} />
              <span>{t('drawing.cloudAttachNote')}</span>
            </label>
          </RibbonGroup>
        </Show>

        <RibbonGroup label={t('comment.text')}>
          {/* Markset: plain text, a text box without border or fill that can be moved,
              resized and edited (markset/plain-text.js); upstream's Add Text, which writes
              into the page, stays on the Edit & Combine tab */}
          <RibbonButton id="tool-text" title="Text: click and type, or drag to set the width. Enter starts a new line; move or resize it later like any markup."
            icon={textAnnotIcon} label="Text"
            disabled={noPdf() || isPdfAReadOnly()} active={state.currentTool === 'plainText'} onClick={() => setTool('plainText')} />
          <RibbonButton id="tool-textbox" title={t('comment.textBox')} icon={textboxIcon} label={t('comment.textBox')}
            disabled={noPdf() || isPdfAReadOnly()} active={state.currentTool === 'textbox'} onClick={() => setTool('textbox')} />
          <RibbonButton id="tool-callout" title={t('comment.callout')} icon={calloutIcon} label={t('comment.callout')}
            disabled={noPdf() || isPdfAReadOnly()} active={state.currentTool === 'callout'} onClick={() => setTool('callout')} />
          <RibbonButton id="tool-comment" title={t('comment.note')} icon={noteIcon} label={t('comment.note')}
            disabled={noPdf() || isPdfAReadOnly()} active={state.currentTool === 'comment'} onClick={() => setTool('comment')} />
          <RibbonButton id="tool-file-attachment" title={t('comment.fileAttachmentTitle')} icon={fileAttachmentIcon} label={t('comment.fileAttachment')}
            disabled={noPdf() || isPdfAReadOnly()} active={state.currentTool === 'fileAttachment'} onClick={() => setTool('fileAttachment')} />
          {/* Hyperlink (#953): uit de tekstselectie, anders een vak slepen.
              Het menu opent Batch links (#1324): veel links tegelijk. */}
          <SplitButton
            id="tool-link-split"
            dropdownTitle={t('comment.linkMore')}
            disabled={noPdf() || isPdfAReadOnly()}
            main={
              <RibbonButton id="tool-link" title={t('comment.linkTitle')} icon={linkIcon} label={t('comment.link')}
                disabled={noPdf() || isPdfAReadOnly()} active={state.currentTool === LINK_TOOL} onClick={() => startLink()} />
            }
          >
            <button class="ribbon-split-btn-menu-item" id="link-menu-batch"
              title={t('comment.batchLinksTitle')}
              onClick={() => openDialog('batch-links')}>
              <span class="ribbon-split-btn-menu-icon" innerHTML={linkIcon}></span>
              {t('comment.batchLinks')}
            </button>
          </SplitButton>
          {/* Markset: links every section and detail bubble of a drawing set to its partner (markset/auto-link). */}
          <RibbonButton id="btn-auto-link" title="Auto Link: link every section and detail bubble in this set to the sheet and view it points to, both ways (5 over A-501, or 5/A-501). Bubbles that already have a link are left alone."
            icon={autoLinkIcon} label="Auto Link" disabled={noPdf() || isPdfAReadOnly()}
            onClick={async () => { const { runAutoLink } = await import('../../../../markset/auto-link/run.js'); await runAutoLink(); }} />
        </RibbonGroup>

        <RibbonGroup label={t('proofread.group')}>
          <RibbonButton id="tool-proofread" title={t('proofread.tooltip')} icon={proofreadIcon} label={t('proofread.button')}
            disabled={noPdf() || isPdfAReadOnly()} active={state.currentTool === PROOFREAD_TOOL} onClick={() => toggleProofreading()} />
        </RibbonGroup>

        <RibbonGroup label={t('comment.stamp')}>
          <RibbonButton id="tool-stamp" title={t('comment.stamp')} icon={stampIcon} label={t('comment.stamp')}
            disabled={noPdf() || isPdfAReadOnly()} active={state.currentTool === 'stamp'} onClick={() => setTool('stamp')} />
          <RibbonButton id="tool-signature" title={t('comment.signature')} icon={signatureIcon} label={t('comment.signature')}
            disabled={noPdf() || isPdfAReadOnly()} active={state.currentTool === 'signature'} onClick={() => setTool('signature')} />
          {/* Cryptografisch ondertekenen met een certificaat (#374). Ook bij een
              PDF/A: de handtekening komt in een incrementele toevoeging. */}
          <RibbonButton id="btn-digital-sign" title={t('comment.digitalSignTooltip')} icon={digitalSignIcon} label={t('comment.digitalSign')}
            disabled={noPdf()}
            onClick={async () => {
              const { startDigitaalOndertekenen } = await import('../../../pdf/handtekeningen/ondertekenen.js');
              await startDigitaalOndertekenen();
            }} />
          <RibbonButton id="tool-parametric-symbol" title={t('comment.parametricSymbol')}
            icon={stampIcon} label={t('comment.parametricSymbol')}
            disabled={noPdf() || isPdfAReadOnly()}
            active={state.currentTool === 'parametricSymbol'}
            onClick={() => setParametricPickerOpen(true)} />
        </RibbonGroup>

        <RibbonGroup label={t('comment.redaction')}>
          <RibbonButton id="tool-redaction" title={t('comment.markForRedaction')} icon={redactionIcon} label={t('comment.redact')}
            disabled={noPdf() || isPdfAReadOnly()} active={state.currentTool === 'redaction'} onClick={() => setTool('redaction')} />
          <RibbonButton id="btn-apply-redactions" title={t('comment.applyRedactions')} icon={applyRedactionsIcon} label={t('comment.applyLabel')}
            disabled={noPdf() || isPdfAReadOnly()} iconStyle={{ color: '#dc2626' }}
            onClick={async () => {
              const { applyRedactions } = await import('../../../annotations/redaction.js');
              await applyRedactions();
            }} />
        </RibbonGroup>

        <RibbonGroup label={t('comment.properties')}>
          <RibbonButtonStack>
            <div class="ribbon-input-row">
              <label class="ribbon-input-label">{t('comment.color')}</label>
              <input type="color" id="color-picker" class="ribbon-color-input"
                title={t('comment.propertiesHint')}
                value={opmaakDoel() ? strokeColor() : colorPickerValue()}
                disabled={!kan('strokeColor')}
                onChange={(e) => {
                  const kleur = e.currentTarget.value;
                  zetOpmaak({ strokeColor: kleur }, ann => {
                    ann.strokeColor = kleur;
                    ann.color = kleur;
                    // Een markering kleurt met haar vulling, zoals het
                    // markeergereedschap haar maakt.
                    if (ann.type === 'highlight') ann.fillColor = kleur;
                  });
                }} />
            </div>
            <div class="ribbon-input-row">
              <label class="ribbon-input-label">{t('comment.width')}</label>
              <input type="text" inputmode="decimal" data-getal id="line-width" class="ribbon-input" min="0.1" max="50"
                title={t('comment.propertiesHint')}
                value={opmaakDoel() ? fmtLineWidth() : lineWidthValue()}
                disabled={!kan('lineWidth')}
                onInput={(e) => {
                  const dikte = parseFloat(e.currentTarget.value);
                  if (!Number.isFinite(dikte) || dikte <= 0) return;
                  zetOpmaak({ lineWidth: dikte }, ann => { zetRanddikte(ann, dikte); });
                }} />
            </div>
            <div class="ribbon-input-row" id="comment-font-size"
              title={kanGrootte()
                ? t('format.fontSizeHint', { mm: toonGetal(lettergrootteInMm(fontSize()), language()) })
                : t('comment.fontSizeHint')}>
              <label class="ribbon-input-label">{t('comment.fontSize')}</label>
              <PrefComboBox
                value={() => (kanGrootte() ? fontSize() : '')}
                setValue={setFormatFontSize}
                options={LETTERGROOTTES}
                min={1} max={999} fallback={14} suffix="pt"
                disabled={() => !kanGrootte()}
              />
            </div>
          </RibbonButtonStack>
        </RibbonGroup>

        <RibbonGroup label={t('comment.edit')}>
          <RibbonButtonStack>
            <RibbonButton size="small" id="tool-clear" title={t('comment.clearPageAnnotations')} icon={clearPageIcon} label={t('comment.clearPage')}
              disabled={noPdf() || isPdfAReadOnly()} onClick={async () => {
                let confirmed = false;
                if (window.__TAURI__?.dialog?.ask) {
                  confirmed = await window.__TAURI__.dialog.ask(t('comment.clearPageConfirm'), { title: t('comment.clearPage'), kind: 'warning' });
                } else {
                  confirmed = confirm(t('comment.clearPageConfirm'));
                }
                if (confirmed) {
                  const cpDoc = getActiveDocument();
                  const cpPage = cpDoc ? cpDoc.currentPage : 1;
                  recordClearPage(cpPage, cpDoc?.annotations || []);
                  if (cpDoc) cpDoc.annotations = cpDoc.annotations.filter(a => a.page !== cpPage);
                  clearSelection();
                  hideProperties();
                  if (getActiveDocument()?.viewMode === 'continuous') { redrawContinuous(); } else { redrawAnnotations(); }
                }
              }} />
            <RibbonButton size="small" id="ribbon-clear-all" title={t('comment.clearAllAnnotations')} icon={clearAllIcon} label={t('comment.clearAll')}
              disabled={noPdf() || isPdfAReadOnly()} onClick={async () => {
                const caDoc = getActiveDocument();
                if (!caDoc || caDoc.annotations.length === 0) return;
                const confirmed = await window.__TAURI__?.dialog?.ask(t('comment.clearAllConfirm'), { title: t('comment.clearAll'), kind: 'warning' });
                if (confirmed) {
                  recordClearAll(caDoc.annotations);
                  caDoc.annotations = [];
                  clearSelection();
                  hideProperties();
                  if (getActiveDocument()?.viewMode === 'continuous') { redrawContinuous(); } else { redrawAnnotations(); }
                }
              }} />
          </RibbonButtonStack>
          {/* Alles vlakken / terughalen (#615): in het geopende document, ongedaan te maken. */}
          <RibbonButtonStack>
            <RibbonButton size="small" id="ribbon-flatten-all" title={t('comment.flattenAllTooltip')} icon={flattenAllIcon} label={t('comment.flattenAll')}
              disabled={noPdf() || isPdfAReadOnly()} onClick={() => {
                import('../../../pdf/flatten-all.js').then((m) => m.flattenAllMarkups());
              }} />
            <RibbonButton size="small" id="ribbon-unflatten-all" title={t('comment.unflattenAllTooltip')} icon={unflattenAllIcon} label={t('comment.unflattenAll')}
              disabled={noPdf() || isPdfAReadOnly()} onClick={() => {
                import('../../../pdf/flatten-all.js').then((m) => m.unflattenAllMarkups());
              }} />
          </RibbonButtonStack>
        </RibbonGroup>

        {/* Markset: the measuring tools, the scale and quantities are on the
            Measure tab (MeasureTab.jsx). */}
    </>
  );
}

export default function CommentTab() {
  return (
    <div class="ribbon-content active" id="tab-comment">
      <AdaptiveGroups>
        <CommentGroups />
      </AdaptiveGroups>
    </div>
  );
}
