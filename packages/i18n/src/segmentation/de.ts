import { abbreviations, words, type LanguageRules } from './rules.ts';

export const de: LanguageRules = {
  abbreviations: abbreviations({
    joins: `
      Abb. Abs. Abschn. allg. Alt. Anl. Anm. ausf. Az. Bd. Bde. Bek. Beschl. betr. BR-Drs. bspw. BT-Drs. bzgl. bzw.
      ca. ders. d.h. d.i. Dr. Drs. einschl. entspr. evtl. Fn. geb. gem. ggf. Gl. grds. habil. hrsg.
      Hrsg. Hs. i.d.F. i.d.R. i.e.S. i.H.v. i.S.d. i.S.v. i.V.m. i.w.S. inkl. insb. insbes. Jg. jur.
      Kap. krit. lit. max. med. min. Nr. Nrn. phil. Prof. Rdn. Rdnr. Rn. Rz. sog. st. St. Tab. Urt.
      usf. vgl. Verf. vs. wg. z.B. z.T. Ziff. zit. zzgl.`,
    mayEnd: 'al. Aufl. Co. ebd. Lit. Mio. Mrd. Rspr. Std. Str. Tsd. u.a. u.U.',
    ends: 'a.F. etc. f. ff. Jh. m.w.N. n.Chr. n.F. o.Ä. u.Ä. u.s.w. usw. v.Chr.',
    number: 'Art. Jan. Feb. Aug. Sept. Okt. Nov. Dez.',
  }),
  starters: words(`
    ab aber alle allein allerdings alles als also am an anders auch auf aus außerdem bei beide beim
    bereits bis da dabei dafür dagegen daher damit danach dann daran darauf daraus darin darum das
    dass davon dazu dem demgegenüber demnach den denn dennoch der des deshalb deswegen die dies diese
    diesem diesen dieser dieses doch dort du durch ebenso ein eine einem einen einer eines einige
    endlich er erst es etwa falls ferner folglich fraglich für gegen gemäß gibt gilt gleichwohl hat
    haben hier hingegen hinter ich ihr ihre im in indem indes insbesondere insofern insoweit ist jede
    jedenfalls jeder jedes jedoch jemand jene jener jenes kann kein keine können laut liegt man manche
    mehrere mein mit muss müssen nach neben nicht nichts niemand noch nun nur ob obwohl oder ohne
    schließlich schon sehr sein seine seit selbst sie siehe sind so sobald sofern soll somit sondern
    soweit statt streitig trotz trotzdem um und unser unter viele vielmehr vom von vor wann war waren
    warum was weder wegen weil weiter welche welcher welches wenn wer weshalb wie wieso wir wird wo
    während zu zudem zuerst zuletzt zum zunächst zur zwar zwischen ähnlich über
  `),
  german: {
    counted: words(`
      Januar Jänner Februar März April Mai Juni Juli August September Oktober November Dezember Jan
      Feb Aug Sept Okt Nov Dez Abschnitt Abteilung Akt Alt Alternative Aufl Auflage Band Bd Buch
      Bundestag Fall Halbsatz Hs Instanz Jahrgang Jahrhundert Jahrtausend Jh Kammer Kap Kapitel
      Klasse Legislaturperiode Lesung Quartal Satz Semester Senat Sitzung Strafkammer Strafsenat
      Szene Teil Wahlperiode Weltkrieg Zivilkammer Zivilsenat
    `),
    articles: words(`
      am beim das dem den der des die ein eine einem einen einer eines im jede jeder jedes vom zum zur
    `),
    courts: words(`
      AG BAG BFH BGH BSG BVerfG BVerwG EGMR EuG EuGH FG KG LG OGH OLG OVG RG RGH VG VGH
    `),
    pinpoints: words('Abs Anm Fn Nr Nrn Rdn Rdnr Rn Rz S'),
  },
};
