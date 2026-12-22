import { abbreviations, words, type LanguageRules } from './rules.ts';

export const en: LanguageRules = {
  abbreviations: abbreviations({
    joins: `
      approx. ca. cf. ch. chap. Dr. e.g. Eq. eq. Eqs. eqs. esp. Fig. fig. Figs. figs. Gen. Gov. Hon.
      i.e. incl. Messrs. Mr. Mrs. Ms. n. nn. p. para. paras. pp. Prof. rel. Rep. resp. Rev. Sen. St. v. viz.
      vol. vols. vs.`,
    mayEnd: `
      al. Bros. Co. Corp. ed. eds. ibid. Inc. Jr. Ltd. op.cit. Sr.
      Ala. Ariz. Ark. Cal. Colo. Conn. Del. Fla. Ga. Ill. Ind. Kan. Ky. La. Mass. Md. Me. Mich.
      Minn. Miss. Mo. Mont. Neb. Nev. Okla. Pa. Tenn. Tex. Va. Vt. Wash. Wis. Wyo.`,
    ends: 'a.m. etc. p.m.',
    number: `
      Ann. Art. art. Arts. arts. No. no. Nos. nos. Sec. sec. Secs. secs. Supp. Jan. Feb. Mar. Apr. Jun. Jul. Aug.
      Sep. Sept. Oct. Nov. Dec.`,
  }),
  starters: words(`
    a after again against all although an and another any are as at because before both but by can
    could did do does during each either every few finally first for from further furthermore had has
    have he hence her here his how however i if in is it its many may moreover most must my neither
    nevertheless next no nobody none nor not nothing now on once one or other our over see several she
    should similarly since so some such than that the their then there therefore these they this
    those though thus to under unlike until was we were what when where whether which while who why
    will with without would yet you your
  `),
};
