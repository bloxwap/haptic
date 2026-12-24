// Verify GitHub Actions OIDC trusted publishing credentials are available.
// Never print or persist credentials.
const requestUrl = process.env.ACTIONS_ID_TOKEN_REQUEST_URL;
const requestToken = process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
if (typeof requestUrl !== 'string' || !requestUrl || typeof requestToken !== 'string' || !requestToken) {
  throw new Error(
    'GitHub Actions OIDC credentials are missing. Publishing requires npm trusted publishing (id-token: write).',
  );
}
console.log('::notice::Publishing with npm trusted publishing (OIDC).');
