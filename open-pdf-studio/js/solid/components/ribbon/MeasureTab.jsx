// Markset: the Measure tab. Measuring is one of the most used tasks on a
// drawing, so its tools have their own tab instead of sharing the Annotation
// and Drawing tabs: the measuring tools, the drawing scale and quantities.
// The buttons keep the ids they had on those tabs, so keyboard shortcuts set
// for them keep working.
import RibbonGroup from './RibbonGroup.jsx';
import AdaptiveGroups from './AdaptiveGroups.jsx';
import RibbonButton from './RibbonButton.jsx';
import RibbonButtonStack from './RibbonButtonStack.jsx';
import { setTool } from '../../../tools/manager.js';
import { state, getActiveDocument, noPdf } from '../../../core/state.js';
import { isPdfAReadOnly } from '../../../pdf/loader.js';
import { startSpotCoordTool } from '../../../tools/tools/spot-coord-tool.js';
import { createFullPageScaleRegion, invalidateScaleRegionCache } from '../../../annotations/scale-region.js';
import { redrawAnnotations, redrawContinuous } from '../../../annotations/rendering.js';
import { openDialog } from '../../../bridge.js';
import { toggleSchedule, scheduleVisible } from '../../stores/scheduleStore.js';
import { useTranslation } from '../../../i18n/useTranslation.js';
import {
  measureDistanceIcon, measureAreaIcon, measurePerimeterIcon, measureAngleIcon, calibrateIcon,
} from '../../data/ribbonIcons.js';
import { registerMarksetScaleTools, openSetScale, startCalibrate, CALIBRATE_TOOL } from '../../../../markset/scale-tools.js';

registerMarksetScaleTools(); // the Calibrate tool

const setScaleIcon = `<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><rect x="2.5" y="8" width="19" height="8" rx="1" stroke-width="1.5"/><path stroke-width="1.2" d="M6 8v3m3-3v4.5M12 8v3m3-3v4.5M18 8v3"/></svg>`;
// Scale check (#629): a dimension line with a check mark.
const scaleCheckIcon = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M3 9h12M3 6v6M15 6v6"/><path d="M12 18l3 3 6-7" stroke-width="2"/></svg>`;
const scaleRegionIcon = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="4" width="18" height="16" stroke-dasharray="3 2"/><text x="12" y="16" font-size="8" font-weight="bold" text-anchor="middle" fill="currentColor" stroke="none">1:N</text></svg>`;
const scaleRegionPageIcon = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="2" width="20" height="20" stroke-dasharray="2 2"/><text x="12" y="15" font-size="7" font-weight="bold" text-anchor="middle" fill="currentColor" stroke="none">1:N</text></svg>`;
const spotCoordIcon = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 20 L 11 13 M8 20 h8 M12 17 v6"/><circle cx="13" cy="11" r="3.2"/><path d="M13 6.5 v1.5 M13 14 v1.5 M8.5 11 h1.5 M16 11 h1.5"/></svg>`;
const radiusIcon = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="11" cy="13" r="8"/><path d="M11 13 L19 8"/><text x="4" y="8" font-size="8" font-weight="bold" fill="currentColor" stroke="none">R</text></svg>`;
const diameterIcon = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="12" r="8"/><path d="M4 12 H20"/><path d="M8 5 L16 19" stroke-width="1"/></svg>`;
const scheduleIcon = `<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="1.5" stroke-width="1.5"/><line x1="3" y1="8" x2="21" y2="8" stroke-width="1.5"/><line x1="3" y1="13" x2="21" y2="13" stroke-width="1"/><line x1="3" y1="18" x2="21" y2="18" stroke-width="1"/><line x1="9" y1="8" x2="9" y2="21" stroke-width="1"/><line x1="15" y1="8" x2="15" y2="21" stroke-width="1"/></svg>`;

function redraw() {
  if (getActiveDocument()?.viewMode === 'continuous') redrawContinuous();
  else redrawAnnotations();
}

export default function MeasureTab() {
  const { t } = useTranslation('ribbon');
  const ro = () => noPdf() || isPdfAReadOnly();
  const tool = (name) => state.currentTool === name;

  return (
    <div class="ribbon-content active" id="tab-measure">
      <AdaptiveGroups>
        <RibbonGroup label={t('measure.tools')}>
          <RibbonButton id="tool-measure-distance" title={t('measure.measureDistance')} icon={measureDistanceIcon} label={t('measure.distance')}
            disabled={ro()} active={tool('measureDistance')} onClick={() => setTool('measureDistance')} />
          <RibbonButton id="tool-measure-area" title={t('measure.measureArea')} icon={measureAreaIcon} label={t('measure.area')}
            disabled={ro()} active={tool('measureArea')} onClick={() => setTool('measureArea')} />
          <RibbonButton id="tool-measure-perimeter" title={t('measure.measurePerimeter')} icon={measurePerimeterIcon} label={t('measure.perimeter')}
            disabled={ro()} active={tool('measurePerimeter')} onClick={() => setTool('measurePerimeter')} />
          <RibbonButton id="tool-measure-angle" title={t('measure.measureAngle')} icon={measureAngleIcon} label={t('measure.angle')}
            disabled={ro()} active={tool('measureAngle')} onClick={() => setTool('measureAngle')} />
          <RibbonButtonStack>
            {/* Radius: centre, then rim. Diameter: side to side. */}
            <RibbonButton size="small" id="dr-radius" title={t('drawing.radius')} icon={radiusIcon} label={t('drawing.radius')}
              disabled={ro()} active={tool('radius')} onClick={() => setTool('radius')} />
            <RibbonButton size="small" id="dr-diameter" title={t('drawing.diameter')} icon={diameterIcon} label={t('drawing.diameter')}
              disabled={ro()} active={tool('diameter')} onClick={() => setTool('diameter')} />
          </RibbonButtonStack>
          <RibbonButtonStack>
            {/* One click labels the X,Y coordinates of a point; the origin sets their zero point on this sheet. */}
            <RibbonButton size="small" id="dr-spot-coord" title={t('drawing.spotCoord')} icon={spotCoordIcon} label={t('drawing.spotCoord')}
              disabled={ro()} active={tool('spotCoord')} onClick={() => startSpotCoordTool()} />
            <RibbonButton size="small" id="dr-coord-origin" title={t('drawing.coordOrigin')} icon={spotCoordIcon} label={t('drawing.coordOrigin')}
              disabled={ro()} active={tool('coordOrigin')} onClick={() => openDialog('coord-origin', {})} />
          </RibbonButtonStack>
        </RibbonGroup>

        <RibbonGroup label={t('measure.scaleGroup')}>
          <RibbonButton id="btn-markset-set-scale"
            title="Set the drawing scale (e.g. 1/4&quot; = 1'-0&quot;), or read it from the title block"
            icon={setScaleIcon} label="Set Scale"
            disabled={ro()} onClick={openSetScale} />
          <RibbonButton id="btn-markset-calibrate"
            title="Calibrate: click both ends of a dimension you know, then type its length"
            icon={calibrateIcon} label="Calibrate"
            disabled={ro()} active={tool(CALIBRATE_TOOL)} onClick={startCalibrate} />
          <RibbonButtonStack>
            <RibbonButton size="small" id="btn-create-scale-region"
              title={t('comment.scaleRegion')} icon={scaleRegionIcon} label={t('comment.scaleRegion')}
              disabled={ro()} active={tool('scaleRegion')} onClick={() => setTool('scaleRegion')} />
            <RibbonButton size="small" id="btn-create-scale-region-full-page"
              title={t('comment.scaleRegionFullPageTitle')} icon={scaleRegionPageIcon} label={t('comment.scaleRegionFullPage')}
              disabled={ro()}
              onClick={() => {
                const ann = createFullPageScaleRegion();
                if (!ann) return;
                invalidateScaleRegionCache();
                redraw();
                openDialog('scale-region', { annotationId: ann.id, pageNum: ann.page, isNew: true });
              }} />
            {/* Scale check (#629): measure a second known dimension. */}
            <RibbonButton size="small" id="btn-scale-check"
              title={t('measure.scaleCheckTitle')} icon={scaleCheckIcon} label={t('measure.scaleCheck')}
              disabled={ro()} onClick={() => openDialog('scale-check', {})} />
          </RibbonButtonStack>
        </RibbonGroup>

        <RibbonGroup label={t('measure.schedule')}>
          <RibbonButton id="btn-open-schedule"
            title={t('measure.openSchedule')}
            icon={scheduleIcon}
            label={t('measure.takeOff')}
            disabled={noPdf()}
            active={scheduleVisible()}
            onClick={toggleSchedule} />
        </RibbonGroup>
      </AdaptiveGroups>
    </div>
  );
}
