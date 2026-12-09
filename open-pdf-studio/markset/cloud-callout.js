// Markset: Cloud Callout, a revision cloud with a callout note attached, for
// review comments. It is the cloud tool with "Attach a note" always on: drag
// the cloud around the change, click where the note goes, type. The note's
// leader is tied to the nearest corner of the cloud (cloud-note-placement.js,
// annotations/cloud-note.js), so it follows when the cloud is moved or resized.
// The mode ends with any other tool choice (setTool in tools/manager.js).
import { state } from '../js/core/state.js';
import { updateStatusMessage } from '../js/ui/chrome/status-bar.js';

export const CLOUD_CALLOUT_HINT = 'Cloud Callout: drag a cloud around the change, then click where the note goes and type. Esc skips the note.';

export const isCloudCalloutActive = () => state.currentTool === 'cloud' && state.cloudCalloutMode === true;

export async function startCloudCallout() {
  const { setTool } = await import('../js/tools/manager.js');
  setTool('cloud');
  if (state.currentTool !== 'cloud') return; // a read-only PDF/A blocks drawing tools
  state.cloudCalloutMode = true;
  updateStatusMessage(CLOUD_CALLOUT_HINT, 6000);
}
