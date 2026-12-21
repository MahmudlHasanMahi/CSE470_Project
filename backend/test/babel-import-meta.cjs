// Jest runs tests as CommonJS, where `import.meta` does not exist. Some
// @nestjs v12 files use `import.meta.url`; rewrite it to the CommonJS
// equivalent so those files can be compiled for tests. Used by jest.config.js only.
module.exports = function importMetaToCommonJs() {
  return {
    visitor: {
      MetaProperty(path) {
        const { meta, property } = path.node;
        if (meta.name === 'import' && property.name === 'meta') {
          path.replaceWithSourceString(
            '({ url: require("url").pathToFileURL(__filename).href })',
          );
        }
      },
    },
  };
};
