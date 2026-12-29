const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateEmail(email) {
  return EMAIL_PATTERN.test(email.trim());
}

export function validateRegistrationForm({ name, email, password }) {
  const errors = {};
  if (name.trim().length < 2 || name.trim().length > 80) {
    errors.name = "Use a name between 2 and 80 characters.";
  }
  if (!validateEmail(email)) {
    errors.email = "Enter a valid email address.";
  }
  const passwordBytes = new TextEncoder().encode(password).length;
  if (password.length < 8 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password) || passwordBytes > 72) {
    errors.password = "Use 8+ characters with a letter and a number.";
  }
  return errors;
}

export function validateLoginForm({ email, password }) {
  const errors = {};
  if (!validateEmail(email)) errors.email = "Enter a valid email address.";
  if (!password) errors.password = "Enter your password.";
  return errors;
}
