import type { DetailPanelContent } from '../types';

/**
 * Which item the panel shows, ignoring data refreshes: a change means a new
 * item (scroll back to the top), the same key means the same item updating.
 */
export function panelItemKey(content: DetailPanelContent): string {
  if (!content) return '';
  switch (content.type) {
    case 'corridor':
      return `corridor:${content.id}`;
    case 'drive':
      return `drive:${content.from?.id ?? ''}~${content.to?.id ?? ''}`;
    case 'nearMe':
      return 'nearMe';
    case 'location':
      return `location:${content.coordinates.lat},${content.coordinates.lng}`;
    case 'alert':
      return `alert:${content.data.properties.id ?? content.data.properties.event}`;
    default:
      return `${content.type}:${content.data.id}`;
  }
}
