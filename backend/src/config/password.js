const PASSWORD_REQUIREMENTS = "Password must contain at least 8 characters, including an uppercase letter, a lowercase letter, a number and a special character.";

function meetsPasswordRequirements(password) {
  return typeof password === "string" &&
    Array.from(password).length >= 8 &&
    /[A-Z]/.test(password) &&
    /[a-z]/.test(password) &&
    /[0-9]/.test(password) &&
    /[\p{P}\p{S}]/u.test(password);
}

module.exports = { PASSWORD_REQUIREMENTS, meetsPasswordRequirements };