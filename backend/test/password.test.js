const test = require("node:test");
const assert = require("node:assert/strict");
const { meetsPasswordRequirements } = require("../src/config/password");

test("accepts passwords containing all five required elements", () => {
  assert.equal(meetsPasswordRequirements("Example1!"), true);
  assert.equal(meetsPasswordRequirements("Abcde9@x"), true);
});

test("rejects missing character categories and short passwords", () => {
  for (const password of ["Ab1!", "lowercase1!", "UPPERCASE1!", "Example!!", "Example12", "Example1 ", null]) {
    assert.equal(meetsPasswordRequirements(password), false, String(password));
  }
});
