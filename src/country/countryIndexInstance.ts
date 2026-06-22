import { CountryIndex } from "./countryIndex";

const url = chrome.runtime.getURL("build/assets/admin0_countries_simplified.geojson");

export const countryIndex = new CountryIndex(url);
