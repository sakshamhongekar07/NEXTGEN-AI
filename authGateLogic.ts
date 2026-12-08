export interface SignInValidationResult {
  valid: boolean;
  email: string;
  displayName: string;
  error?: string;
}

export function validateSignInForm(rawEmail: string, rawPassword: string): SignInValidationResult {
  const email = rawEmail.trim();
  const password = rawPassword;

  if (!email) {
    return {
      valid: false,
      email: '',
      displayName: '',
      error: 'Please enter your email address.',
    };
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    return {
      valid: false,
      email,
      displayName: '',
      error: 'Please enter a valid email address (for example, alex@example.com).',
    };
  }

  if (!password || password.length < 6) {
    return {
      valid: false,
      email,
      displayName: '',
      error: 'Password must be at least 6 characters long.',
    };
  }

  // Do not derive display name from email address (privacy rule)
  return {
    valid: true,
    email,
    displayName: '',
  };
}
