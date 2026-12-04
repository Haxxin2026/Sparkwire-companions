/* Load a module the first time something uses it, not at startup. onLoad runs once, right after the require. */
module.exports = function lazy(load, onLoad) {
  let mod = null;
  const get = () => {
    if (!mod) {
      mod = load();
      if (onLoad) onLoad(mod);
    }
    return mod;
  };
  return new Proxy({}, { get: (_t, k) => get()[k] });
};
