// The characters that every supported browser normalizes in the same way.

/**
 * What Unicode 16 and 17 added. An engine can count a character as assigned while the system
 * library that normalizes for it does not know it, and then it gives other bytes than the rest
 * (seen in WebKit, ADR-0012). For the characters of one version, Unicode promises the same normal
 * form in every later one.
 *
 * A browser test fails as soon as an engine knows a newer version, whose characters then belong
 * here as well.
 */
const NEWER = [
  String.raw`\u088F\u0897\u0C5C\u0CDC\u1ACF-\u1ADD\u1AE0-\u1AEB\u1B4E\u1B4F\u1B7F\u1C89\u1C8A`,
  String.raw`\u20C1\u2427-\u2429\u2B96\u31E4\u31E5\uA7CB-\uA7CF\uA7D2\uA7D4\uA7DA-\uA7DC\uA7F1`,
  String.raw`\uFBC3-\uFBD2\uFD90\uFD91\uFDC8-\uFDCE\u{105C0}-\u{105F3}\u{10940}-\u{10959}`,
  String.raw`\u{10D40}-\u{10D65}\u{10D69}-\u{10D85}\u{10D8E}\u{10D8F}\u{10EC2}-\u{10EC7}`,
  String.raw`\u{10ED0}-\u{10ED8}\u{10EFA}-\u{10EFC}\u{11380}-\u{11389}\u{1138B}\u{1138E}`,
  String.raw`\u{11390}-\u{113B5}\u{113B7}-\u{113C0}\u{113C2}\u{113C5}\u{113C7}-\u{113CA}`,
  String.raw`\u{113CC}-\u{113D5}\u{113D7}\u{113D8}\u{113E1}\u{113E2}\u{116D0}-\u{116E3}`,
  String.raw`\u{11B60}-\u{11B67}\u{11BC0}-\u{11BE1}\u{11BF0}-\u{11BF9}\u{11DB0}-\u{11DDB}`,
  String.raw`\u{11DE0}-\u{11DE9}\u{11F5A}\u{13460}-\u{143FA}\u{16100}-\u{16139}`,
  String.raw`\u{16D40}-\u{16D79}\u{16EA0}-\u{16EB8}\u{16EBB}-\u{16ED3}\u{16FF2}-\u{16FF6}`,
  String.raw`\u{187F8}-\u{187FF}\u{18CFF}\u{18D09}-\u{18D1E}\u{18D80}-\u{18DF2}`,
  String.raw`\u{1CC00}-\u{1CCFC}\u{1CD00}-\u{1CEB3}\u{1CEBA}-\u{1CED0}\u{1CEE0}-\u{1CEF0}`,
  String.raw`\u{1E5D0}-\u{1E5FA}\u{1E5FF}\u{1E6C0}-\u{1E6DE}\u{1E6E0}-\u{1E6F5}\u{1E6FE}`,
  String.raw`\u{1E6FF}\u{1F6D8}\u{1F777}-\u{1F77A}\u{1F8B2}-\u{1F8BB}\u{1F8C0}\u{1F8C1}`,
  String.raw`\u{1F8D0}-\u{1F8D8}\u{1FA54}-\u{1FA57}\u{1FA89}\u{1FA8A}\u{1FA8E}\u{1FA8F}`,
  String.raw`\u{1FABE}\u{1FAC6}\u{1FAC8}\u{1FACD}\u{1FADC}\u{1FADF}\u{1FAE9}\u{1FAEA}\u{1FAEF}`,
  String.raw`\u{1FBCB}-\u{1FBEF}\u{1FBFA}\u{2B73A}-\u{2B73F}\u{2CEA2}-\u{2CEAD}`,
  String.raw`\u{323B0}-\u{33479}`,
];

/** Finds a code point that Unicode 15.1 does not assign. */
// eslint-disable-next-line no-misleading-character-class -- escaped, because each is meant alone
export const NOT_IN_UNICODE_15_1 = new RegExp(String.raw`[\p{Cn}${NEWER.join('')}]`, 'u');
