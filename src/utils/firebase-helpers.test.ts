import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  clampString,
  sanitizeDocId,
  isValidEmailFormat,
  validateLoginInput,
  validateRegistrationInput,
  validateEmailInput,
  mapFirebaseAuthError,
  getUserInitials,
  formatAccountCreationDate,
  BLUEPRINT_LIMITS,
} from './firebase-helpers';

describe('Firebase Auth & Validation Helpers', () => {
  it('validates email formats accurately', () => {
    assert.equal(isValidEmailFormat('student@stanford.edu'), true);
    assert.equal(isValidEmailFormat('  alex.chen@campus.io  '), true);
    assert.equal(isValidEmailFormat('invalid-email'), false);
    assert.equal(isValidEmailFormat('no-domain@'), false);
  });

  it('validates registration inputs and enforces strong password & matching confirmation', () => {
    assert.equal(
      validateRegistrationInput({
        name: 'Alex Chen',
        email: 'alex@stanford.edu',
        password: 'Password123',
        confirmPassword: 'Password123',
      }).valid,
      true
    );

    const mismatch = validateRegistrationInput({
      name: 'Alex Chen',
      email: 'alex@stanford.edu',
      password: 'Password123',
      confirmPassword: 'Password456',
    });
    assert.equal(mismatch.valid, false);
    assert.match(mismatch.error || '', /do not match/i);

    const weak = validateRegistrationInput({
      name: 'Alex Chen',
      email: 'alex@stanford.edu',
      password: 'short',
      confirmPassword: 'short',
    });
    assert.equal(weak.valid, false);
  });

  it('validates login and reset password email inputs', () => {
    assert.equal(
      validateLoginInput({ email: 'alex@stanford.edu', password: 'Password123' }).valid,
      true
    );
    assert.equal(validateLoginInput({ email: 'bad', password: 'Password123' }).valid, false);
    assert.equal(validateEmailInput('alex@stanford.edu').valid, true);
    assert.equal(validateEmailInput('bad').valid, false);
  });

  it('maps Firebase Auth error codes to clear human messages', () => {
    const duplicate = mapFirebaseAuthError({ code: 'auth/email-already-in-use' });
    assert.equal(duplicate.code, 'auth/email-already-in-use');
    assert.match(duplicate.message, /already exists/i);

    const badCreds = mapFirebaseAuthError({ code: 'auth/invalid-credential' });
    assert.match(badCreds.message, /Incorrect email or password/i);

    const notAllowed = mapFirebaseAuthError({ code: 'auth/operation-not-allowed' });
    assert.match(notAllowed.message, /Firebase Console/i);
  });

  it('sanitizes Firestore document IDs and clamps strings to blueprint bounds', () => {
    const dirtyId = '../../evil$doc id!@#';
    const cleanId = sanitizeDocId(dirtyId);
    assert.match(cleanId, /^[a-zA-Z0-9_-]+$/);
    assert.ok(cleanId.length <= BLUEPRINT_LIMITS.ID_MAX);

    const longString = 'a'.repeat(300);
    assert.equal(clampString(longString, 120).length, 120);
    assert.equal(clampString('  Alex Chen  ', 20, 'Student'), 'Alex Chen');
    assert.equal(clampString('', 120, 'Student'), 'Student');
    assert.equal(clampString('   \t\n ', 120, 'Student'), 'Student');
    assert.equal(clampString('   ', 120), '');
    assert.equal(clampString(undefined, 120, 'Student'), 'Student');
  });

  it('extracts user initials and formats account creation dates cleanly', () => {
    assert.equal(getUserInitials('Alex Chen', 'alex@stanford.edu'), 'AC');
    assert.equal(getUserInitials('', 'maya@stanford.edu'), 'MA');
    assert.match(formatAccountCreationDate('2026-11-12T10:00:00Z'), /2026/);
    assert.equal(formatAccountCreationDate('not-a-date'), 'Recently joined');
  });
});
