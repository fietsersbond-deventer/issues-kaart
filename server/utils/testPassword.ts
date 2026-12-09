import { ZxcvbnFactory } from "@zxcvbn-ts/core";
import * as zxcvbnCommonPackage from "@zxcvbn-ts/language-common";
import * as zxcvbnEnPackage from "@zxcvbn-ts/language-en";

const options = {
  dictionary: {
    ...zxcvbnCommonPackage.dictionary,
    ...zxcvbnEnPackage.dictionary,
  },
  graphs: zxcvbnCommonPackage.adjacencyGraphs,
  translations: zxcvbnEnPackage.translations,
};
const zxcvbn = new ZxcvbnFactory(options);

/**
 * zxcvbn wordt veel trager bij lange invoer, en bcrypt gebruikt toch alleen
 * de eerste 72 bytes.
 */
export const MAX_PASSWORD_LENGTH = 128;

export function testPassword(password: string) {
  if (password.length > MAX_PASSWORD_LENGTH) {
    return {
      score: 0,
      feedback: {
        warning: `Wachtwoord is te lang (maximaal ${MAX_PASSWORD_LENGTH} tekens)`,
        suggestions: [],
      },
      minimumScore: 3,
      isStrong: false,
    };
  }

  const result = zxcvbn.check(password);

  return {
    score: result.score,
    feedback: result.feedback,
    minimumScore: 3,
    isStrong: result.score >= 3,
  };
}
