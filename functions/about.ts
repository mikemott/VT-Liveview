/** /about: data sources, refresh cadence, privacy and contact */
import { htmlResponse } from '../src/seo/page';
import { renderAboutPage } from '../src/seo/aboutPage';

export function onRequestGet(): Response {
  return htmlResponse(renderAboutPage(new Date()));
}
