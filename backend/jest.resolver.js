const fs = require('fs');
const path = require('path');

/**
 * Custom Jest resolver that prevents `resolve` from walking above the
 * repository root (e.g. into protected user-profile files on Windows)
 * when resolving imports inside or targeting `../shared/`.
 */
module.exports = (request, options) => {
  const fromShared = options.basedir && options.basedir.replace(/\\/g, '/').includes('/shared');
  if (request.includes('shared/constants/roles') || fromShared) {
    const base = path.resolve(options.basedir, request);
    for (const candidate of [base, `${base}.js`, `${base}.json`]) {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return candidate;
      }
    }
  }
  return options.defaultResolver(request, options);
};
