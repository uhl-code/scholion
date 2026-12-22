import { abbreviations, words, type LanguageRules } from './rules.ts';

export const fr: LanguageRules = {
  abbreviations: abbreviations({
    joins: `
      ann. apr. art. av. c.-à-d. ch. chap. civ. coll. com. crim. Cass. cass. cf. dir. éd. env. éq.
      ex. fasc. fig. M. MM. ms. mss. n. p. p.ex. pp. réf. sect. soc. St. suppl. t. tabl. trad. V. v.
      vol.`,
    mayEnd: 'al. fr. ibid. loc.cit. op.cit. s.',
    ends: 'etc. J.-C.',
    number: 'janv. févr. avr. juill. sept. oct. nov. déc.',
  }),
  starters: words(`
    à afin ainsi alors après au aucun aucune aussi autre aux avant avec c' car ce celle celui cependant
    certains ces cet cette ceux chacun chaque chez comme comment contre d' dans de depuis des donc du
    elle elles en encore enfin ensuite entre est et il ils j' je l' la le les leur leurs lorsque ma
    mais malgré même mes mon n' ne ni nos notre nous nul on or ou où outre par parce pendant personne
    plusieurs pour pourquoi pourtant puis puisque qu' quand que quel quelle qui quoi rien s' sa sans
    selon ses seul si son sous sur ta tandis tous tout toute toutefois toutes très tu un une vers voir
    votre vous y
  `),
};
