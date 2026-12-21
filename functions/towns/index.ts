/** /towns: the town pages, by county (src/seo/) */
import { htmlResponse } from '../../src/seo/page';
import { renderTownIndex } from '../../src/seo/townPages';

export function onRequestGet(): Response {
  return htmlResponse(renderTownIndex());
}
