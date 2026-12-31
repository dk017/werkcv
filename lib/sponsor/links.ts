// Where the IND publishes the register. Kept apart from the store so pages and client components can link to
// it without importing server code (database, file system).
export const IND_REGISTER_URL = "https://ind.nl/nl/openbaar-register-erkende-referenten/openbaar-register-arbeid";
export const IND_REGISTER_PAGE_URL_EN = "https://ind.nl/en/public-register-recognised-sponsors/public-register-work";

// The Netherlands Visa Sponsor Checker on the Chrome Web Store.
export const SPONSOR_EXTENSION_STORE_URL: string | null =
  "https://chromewebstore.google.com/detail/netherlands-visa-sponsor/cbfghnlebkbbfhilbdpgikgjgadldhje";
