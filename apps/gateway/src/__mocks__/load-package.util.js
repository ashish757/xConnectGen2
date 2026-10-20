const packageCache = new Map();

function loadPackage(packageName, context, loaderFn) {
  const cached = packageCache.get(packageName);
  if (cached) return Promise.resolve(cached);
  try {
    const pkg = loaderFn ? loaderFn() : require(packageName);
    packageCache.set(packageName, pkg);
    return Promise.resolve(pkg);
  } catch (e) {
    return Promise.reject(e);
  }
}

function loadPackageSync(packageName, context, loaderFn) {
  const cached = packageCache.get(packageName);
  if (cached) return cached;
  try {
    const pkg = loaderFn ? loaderFn() : require(packageName);
    packageCache.set(packageName, pkg);
    return pkg;
  } catch (e) {
    throw e;
  }
}

function loadPackageCached(packageName, context) {
  const cached = packageCache.get(packageName);
  if (!cached) return loadPackageSync(packageName, context);
  return cached;
}

function tryLoadPackage(packageName, loaderFn) {
  const cached = packageCache.get(packageName);
  if (cached) return Promise.resolve(cached);
  try {
    const pkg = loaderFn ? loaderFn() : require(packageName);
    packageCache.set(packageName, pkg);
    return Promise.resolve(pkg);
  } catch {
    return Promise.resolve(null);
  }
}

module.exports = {
  loadPackage,
  loadPackageSync,
  loadPackageCached,
  tryLoadPackage,
};
