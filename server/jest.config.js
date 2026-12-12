module.exports = {
  testEnvironment: "node",
  testMatch: ["**/tests/**/*.test.js"],
  verbose: true,
  // Gives each worker its own on-disk auth JSON file (UserRepository in
  // src/config/db.js) so parallel test files never race the same file.
  // See tests/helpers/isolateAuthDbFile.js for why this exists.
  // loopbackAddress: keeps supertest's requests from reaching another local
  // program on the same random port; see tests/helpers/loopbackAddress.js.
  setupFiles: [
    "<rootDir>/tests/helpers/isolateAuthDbFile.js",
    "<rootDir>/tests/helpers/loopbackAddress.js",
  ],
};
