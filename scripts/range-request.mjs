export function rangeRequestOptions(url, metaToken) {
  const headers = {
    'User-Agent': 'coolcode.ca/rangeledger (github.com/jsdyer/rangeledger)',
    Accept: 'application/json, text/plain',
  };
  const options = { headers, signal: AbortSignal.timeout(45000) };
  if (url === 'https://api.github.com/meta' && metaToken) {
    headers.Authorization = 'Bearer ' + metaToken;
    options.redirect = 'error';
  }
  return options;
}
